#include "detail.hpp"
#include <iomanip>
#include <numeric>
#include <sstream>

namespace crystal_symmetry {
using namespace detail;
// Fit conventional lengths, angles and orientation without changing the
// supplied primitive indexing. The third layer row is the height unit.
std::optional<crystal> detail::fit_metric(const hamiltonian &h,const group &g,const matrix &u,
                                          double tol,parameters &params) {
  setting f;
  matrix p=g.primitive;
  if(g.dimension==2 && g.system=="Hexagonal" && h.vectors.row(0).dot(h.vectors.row(1))>0) {
    p(1,0)=1;
    f.acute=true;
  }
  matrix raw=p.inverse()*h.vectors;
  vector x=raw.row(0),y=raw.row(1),z=raw.row(2),normal=x.cross(y).normalized();
  auto angle=[](const vector &a,const vector &b) {
    return std::acos(std::clamp(a.normalized().dot(b.normalized()),-1.,1.))*180/std::acos(-1.);
  };
  parameters all={{"a",x.norm()},{"b",y.norm()},{"c",z.norm()},
                  {"alpha",angle(y,z)},{"beta",angle(x,z)},{"gamma",angle(x,y)}};
  params.clear();
  f.orientation.row(0)=x.normalized();
  f.orientation.row(1)=normal.cross(x.normalized());
  f.orientation.row(2)=normal.dot(z)>0?normal:-normal;
  for(const auto &name:g.parameters) params[name]=all.at(name);
  crystal c(g.dimension,g.number,params,f,u);
  if(!c.vectors.isApprox(h.vectors,tol)) return {};
  return c;
}
namespace {
using edge_table=std::map<std::array<int,5>,matrix>;
edge_table edges(const hamiltonian &h) {
  edge_table result;
  for(auto &[b,j]:h.exchanges) {
    std::array<int,5> key{b.a,b.b,b.shift.x(),b.shift.y(),b.shift.z()};
    result.try_emplace(key,matrix::Zero()).first->second+=j;
  }
  for(auto i=result.begin();i!=result.end();)
    if(i->second.isZero(0)) i=result.erase(i); else ++i;
  return result;
}
bool compatible(const crystal &c,const hamiltonian &h,double tol,
                const std::vector<bool> &chosen={}) {
  auto use=[&](int i){return chosen.empty()||chosen[c.sites[i].orbit];};
  auto exchange=edges(h);
  if(!chosen.empty()) {
    // The moment is odd under time reversal. Exchange must be even,
    // including bonds between distinct representations.
    for(int i=0;i<int(c.sites.size());++i) if(use(i)) {
      if(!(h.frames[i]*c.sites[i].time).isApprox(-h.frames[i],tol)) return false;
      if(c.orbits[c.sites[i].orbit].doublet.empty()) {
        matrix g=h.frames[i]*c.spin_axes.transpose();
        if(!g.isApprox(g.transpose(),tol)) return false;
      }
    }
    for(auto &[k,tensor]:exchange) {
      int i=k[0],j=k[1];
      if(use(i)&&use(j)&&!(c.sites[i].time*tensor*c.sites[j].time.transpose()).isApprox(tensor,tol))
        return false;
    }
  }
  for(const auto &op:c.operations) {
    for(int i=0;i<int(c.sites.size());++i) {
      if(!use(i)) continue;
      int j=op.sites[i].site;
      if(!(axial(op.r)*h.frames[i]).isApprox(h.frames[j]*op.spin[i],tol)) return false;
    }
    for(auto &[k,tensor]:exchange) {
      auto [a,b,x,y,z]=k;
      if(!use(a)||!use(b)) continue;
      const auto &i=op.sites[a],&j=op.sites[b];
      index delta=shifts(op.w*vector(x,y,z),c.dimension)+j.shift-i.shift;
      auto t=exchange.find({i.site,j.site,delta.x(),delta.y(),delta.z()});
      if(t==exchange.end()||!t->second.isApprox(op.spin[a]*tensor*op.spin[b].transpose(),tol))
        return false;
    }
  }
  return true;
}
}
crystal recover(const hamiltonian &h,const matrix &u,double tol) {
  return recover_parent(h,u,tol).parent;
}
static void validate(const hamiltonian &h,const matrix &u,double tol,bool ordinary=true) {
  if(!rotation(u)||u.determinant()<0) throw error("spin_axes","Expected right-handed spin axes");
  const int d=h.dimension,n=int(h.positions.size());
  if(!n||(d!=2&&d!=3)||int(h.frames.size())!=n||!h.vectors.allFinite()||
     !h.vectors.fullPivLu().isInvertible()||!(tol>0&&tol<.1))
    throw error("vectors","Invalid explicit model");
  for(int i=0;i<n;++i) {
    matrix g=h.frames[i]*u.transpose();
    if(!h.positions[i].allFinite()||!g.allFinite())
      throw error("sites","Expected finite positions and moment tensors",i);
    if(ordinary&&!g.isApprox(g.transpose(),tol))
      throw error("frames","Ordinary moment tensors must be symmetric in the given spin axes",i);
  }
  for(auto &[b,j]:h.exchanges)
    if(b.a<0||b.a>=n||b.b<0||b.b>=n||!b.shift.tail(3-d).isZero()||!j.allFinite())
      throw error("exchanges","Invalid exchange");
}
crystal detail::recover_candidate(const hamiltonian &h,const matrix &u,double tol,int skip,parameters &params) {
  validate(h,u,tol);
  const int d=h.dimension,n=int(h.positions.size());
  std::vector<crystal> trials;
  std::map<int,parameters> metrics;
  for(int number=1;number<=(d==2?80:230);++number) {
    try {
      auto c=fit_metric(h,catalogue(d,number),u,tol,metrics[number]);
      if(c) trials.push_back(std::move(*c));
    } catch(const error &) { continue; }
  }
  std::sort(trials.begin(),trials.end(),[](const auto &a,const auto &b){
    return std::make_pair(a.operations.size(),a.number)>std::make_pair(b.operations.size(),b.number);
  });
  for(const auto &base:trials) {
    std::vector<vector> origins{vector::Zero()};
    for(const auto &w:base.info().positions) if(w.linear.isZero()&&w.multiplicity<=n*base.info().centering_count)
      for(auto &v:base.expand(seed{w.letter})) {
        vector origin=wrap(h.positions[0]-v.position,d);
        if(std::none_of(origins.begin(),origins.end(),[&](auto &o){return equivalent(o,origin,d);}))
          origins.push_back(origin);
      }
    for(auto &origin:origins) {
      crystal c=base;
      c.frame.origin=origin;
      for(auto &op:c.operations) op.t=wrap(op.t+origin-op.w*origin,d);
      try {
        c.set_orbits(c.identify(h.positions));
        bool same=true;
        for(int i=0;i<n;++i) same &= (c.sites[i].position-h.positions[i]).norm()<=tol;
        if(same&&compatible(c,h,tol) && skip--==0) {
          params=metrics.at(c.number);
          return c;
        }
      } catch(const error &) { continue; }
    }
  }
  throw error("sites","No compatible standard setting in this primitive basis");
}
namespace {
// One representative of each translated source site gives the exchanges
// per chemical cell. Keep all its bonds, even those ending in another copy.
struct reduction {
  hamiltonian h;
  Eigen::Matrix3i transform;
  std::vector<member> sites;
};
reduction fold(const hamiltonian &input,const matrix &basis,double tol,const crystal *fixed=nullptr) {
  const int d=input.dimension;
  reduction out{{d,basis}};
  auto &h=out.h;
  const matrix t=input.vectors*basis.inverse();
  if(!t.allFinite() || t.cwiseAbs().maxCoeff()>1.e8 ||
     (t-t.array().round().matrix()).norm()>tol)
    throw error("vectors","Incommensurate parent lattice");
  out.transform=t.array().round().cast<int>();
  const matrix change=out.transform.transpose().cast<double>();
  const int copies=int(std::round(std::abs(change.determinant())));
  if(copies<1 || input.positions.size()%copies)
    throw error("sites","Incomplete chemical cell");
  std::vector<int> first;
  if(fixed) {
    for(const auto &site:fixed->sites) h.positions.push_back(site.position);
    first.assign(h.positions.size(),-1);
    h.frames.resize(first.size());
  }
  for(int i=0;i<int(input.positions.size());++i) {
    vector x=change*input.positions[i];
    int j=0;
    for(;j<int(first.size());++j) {
      vector v=x-h.positions[j];
      if((basis.transpose()*(v-shifts(v,d).cast<double>())).norm()<tol) break;
    }
    if(j==int(first.size())) {
      if(fixed) throw error("sites","Input site outside the declared crystal",i);
      first.push_back(i);
      h.positions.push_back(out.transform.isIdentity()?x:wrap(x,d));
      h.frames.push_back(input.frames[i]);
    } else if(first[j]<0) {
      first[j]=i;
      h.frames[j]=input.frames[i];
    } else if(!h.frames[j].isApprox(input.frames[i],tol))
      throw error("frames","Translated sites have different moments",i);
    out.sites.push_back({j,shifts(x-h.positions[j],d)});
  }
  if(first.size()*copies!=input.positions.size()||std::find(first.begin(),first.end(),-1)!=first.end())
    throw error("sites","Inconsistent translated basis");
  for(auto &[b,j]:input.exchanges) {
    const auto &a=out.sites[b.a],&z=out.sites[b.b];
    if(first[a.site]!=b.a) continue;
    index shift=shifts(change*b.shift.cast<double>()+(z.shift-a.shift).cast<double>(),d);
    h.exchanges.push_back({{a.site,z.site,shift},j});
  }
  return out;
}

// Match the translations as well as the point operations. For a common
// origin o, (I-W)o = t_observed - t_catalogue modulo lattice translations.
// Three independent scalar rows suffice. Free origin components can be set
// to zero. A layer height is an ordinary equation, never a congruence.
std::vector<vector> origins(const crystal &c,const orbit &group,double tol) {
  const int d=c.dimension;
  matrix inv=c.vectors.transpose().inverse();
  std::vector<std::pair<matrix,vector>> eq;
  matrix a=matrix::Zero();
  vector b=vector::Zero();
  index bound=index::Zero();
  int rank=0;
  auto append=[&](const vector &v,double y,bool periodic) {
    if(rank==3) return;
    if(rank==0 && v.isZero()) return;
    if(rank==1 && vector(a.row(0)).cross(v).isZero()) return;
    if(rank==2 && std::abs(vector(a.row(0)).cross(vector(a.row(1))).dot(v))<.5) return;
    a.row(rank)=v;
    b[rank]=periodic?y-std::round(y):y;
    if(periodic) bound[rank]=int(v.cwiseAbs().sum());
    ++rank;
  };
  for(auto &op:c.operations) {
    auto i=std::find_if(group.operations.begin(),group.operations.end(),
                        [&](auto &m){return (m.rotation-op.r).norm()<tol;});
    if(i==group.operations.end()) return {};
    auto &[w,t]=eq.emplace_back(matrix::Identity()-op.w,inv*i->translation-op.t);
    for(int k=0;k<3;++k) append(w.row(k),t[k],k<d);
  }
  for(int k=0;k<3;++k) append(vector::Unit(k),0.,false);
  const matrix solve=a.inverse();
  std::vector<vector> out;
  for(int i=-bound.x();i<=bound.x();++i)
    for(int j=-bound.y();j<=bound.y();++j)
      for(int k=-bound.z();k<=bound.z();++k) {
        vector o=wrap(solve*(b+vector(i,j,k)),d);
        bool ok=true;
        for(auto &[w,t]:eq) {
          vector v=w*o-t;
          if((v-shifts(v,d).cast<double>()).norm()>tol) {ok=false; break;}
        }
        if(ok&&std::none_of(out.begin(),out.end(),[&](auto &v){return equivalent(o,v,d);}))
          out.push_back(o);
      }
  return out;
}

std::vector<matrix> bases(const hamiltonian &h,const orbit &group) {
  const int d=h.dimension;
  const auto v=lattice_vectors(h.vectors,d);
  std::vector<matrix> result{h.vectors};
  // Congruent choices related by a detected point operation have identical
  // fits, including for screw/glide operations once the origin is solved.
  const double volume=std::abs(h.vectors.determinant());
  const std::vector<vector> height{h.vectors.row(2)};
  for(auto &x:v) for(auto &y:v) for(auto &z:d==2?height:v) {
    matrix m;
    m.row(0)=x; m.row(1)=y; m.row(2)=z;
    // A left-handed conventional frame would exchange enantiomorphic
    // group names even though it reproduces every physical operation.
    if(d==3 && m.determinant()<0) continue;
    if(std::abs(std::abs(m.determinant())-volume)>1.e-8*volume) continue;
    bool known=false;
    for(auto &op:group.operations) {
      matrix image=m*op.rotation.transpose();
      if(std::any_of(result.begin(),result.end(),[&](auto &b){return b.isApprox(image,1.e-10);})){
        known=true; break;
      }
    }
    if(!known) result.push_back(m);
  }
  return result;
}

using signature=std::array<int,14>;
template<typename T> signature point_type(const T &ops) {
  signature count{};
  for(const auto &op:ops) ++count[(op.determinant()<0?7:0)+3+int(std::round(op.trace()))];
  return count;
}

// Only consider settings with the full observed point group.
std::optional<recovered_cell> standardize(const hamiltonian &input,const matrix &u,double tol,
                                          const hamiltonian &p,const orbit &group) {
  const int d=p.dimension;
  std::vector<matrix> point;
  for(auto &m:group.operations) point.push_back(m.rotation);
  auto signature=point_type(point);
  std::vector<int> numbers;
  for(int n=d==2?80:230;n>=1;--n) {
    const auto &g=catalogue(d,n);
    if(g.positions.back().multiplicity!=int(point.size())*g.centering_count) continue;
    crystal prototype(d,n);
    std::vector<matrix> rotations;
    for(auto &op:prototype.operations) rotations.push_back(op.r);
    if(point_type(rotations)==signature) numbers.push_back(n);
  }
  for(auto &basis:bases(p,group)) {
    hamiltonian lattice{d,basis};
    for(int n:numbers) {
      parameters params;
      const auto &g=catalogue(d,n);
      auto c=fit_metric(lattice,g,u,tol,params);
      if(!c) continue;
      for(auto &origin:origins(*c,group,tol)) {
        auto reduced=fold(input,basis,tol);
        auto &h=reduced.h;
        auto f=c->frame;
        f.origin=origin;
        crystal candidate(d,n,params,f,u);
        try {
          candidate.set_orbits(candidate.identify(h.positions));
        } catch(const error &) {continue;}
        bool same=true;
        for(int i=0;i<int(h.positions.size());++i)
          same &= (candidate.sites[i].position-h.positions[i]).norm()<=tol;
        if(same&&compatible(candidate,h,tol))
          return recovered_cell{std::move(candidate),reduced.transform,
                                std::move(reduced.sites),std::move(h)};
      }
    }
  }
  return {};
}
}

static recovered_cell fit_lattice(const hamiltonian &h,const matrix &u,double tol,matrix basis) {
  if(h.dimension==3 && basis.determinant()<0) basis=-basis;
  auto reduced=fold(h,basis,tol);
  auto group=detect_axial(reduced.h,u,tol);
  parameters params;
  auto c=recover_candidate(reduced.h,u,tol,0,params);
  if(c.operations.size()<group.operations.size()) {
    if(auto better=standardize(h,u,tol,reduced.h,group)) return std::move(*better);
  }
  return {std::move(c),reduced.transform,std::move(reduced.sites),std::move(reduced.h)};
}

recovered_cell recover_parent(const hamiltonian &model,const matrix &u,double tol) {
  validate(model,u,tol);
  // Only the Hamiltonian decorations belong to the crystallographic fit.
  // The magnetic order and applied field remain independent model inputs.
  hamiltonian h{model.dimension,model.vectors,model.positions,model.frames,{}, {},model.exchanges};
  return fit_lattice(h,u,tol,chemical_lattice(h,u,tol));
}

namespace {
// Use data invariant under changes of pseudospin basis to fit the
// crystallographic setting. Never assume an axial action on the unknown
// pseudospin. An exact translation must still preserve the actual tensors.
crystal doublet_geometry(const hamiltonian &h,const matrix &u,double tol) {
  hamiltonian geom{h.dimension,h.vectors,h.positions};
  std::vector<matrix> moment;
  for(const auto &f:h.frames) {
    const double scale=f.cwiseAbs().maxCoeff();
    matrix unit=matrix::Zero();
    if(scale) unit=(f/scale).normalized();
    geom.frames.push_back(unit*f.transpose()*u);
    moment.push_back(u.transpose()*unit);
  }
  for(auto &[k,t]:edges(h)) {
    auto [a,b,x,y,z]=k;
    // F_a J_ab F_b^T transforms as an ordinary lab tensor, even when
    // pseudospin and spatial actions differ. Its direction distinguishes
    // settings with the same bond lengths and strengths. The isotropic
    // part keeps a link visible even if both moments annihilate it.
    matrix probe=matrix::Identity()*t.stableNorm()+moment[a]*t*moment[b].transpose();
    geom.exchanges.push_back({{a,b,{x,y,z}},probe});
  }
  return fit_lattice(geom,u,tol,chemical_lattice(h,u,tol)).parent;
}

void check_images(const hamiltonian &input,const recovered_cell &fit,double tol) {
  // A saved declaration is a hint, not a cached Hamiltonian. In particular,
  // a new exchange on just one translated copy must not disappear in fold().
  const auto target=edges(input);
  std::vector<bond> links;
  for(auto &e:fit.primitive.exchanges) links.push_back(e.link);
  hamiltonian expanded;
  for(auto &link:fit.expand(links)) {
    auto i=expanded.exchanges.size()%links.size();
    expanded.exchanges.push_back({link,fit.primitive.exchanges[i].tensor});
  }
  auto all=edges(expanded);
  if(all.size()!=target.size())
    throw error("exchanges","Exchanges do not repeat under the parent translations");
  for(auto &[k,t]:target) {
    auto [a,b,x,y,z]=k;
    auto rev=target.find({b,a,-x,-y,-z});
    if(rev==target.end()||!rev->second.isApprox(t.transpose(),tol))
      throw error("exchanges","Recovery requires paired directed exchanges");
    auto j=all.find(k);
    if(j==all.end()||!j->second.isApprox(t,tol))
      throw error("exchanges","Exchanges do not repeat under the parent translations");
  }
}

struct assignments {
  const recovered_cell &fit;
  double tol;
  std::vector<int> first;
  std::vector<std::vector<std::string>> keys;
  std::vector<int> order;
  std::vector<seed> seeds;
  std::vector<bool> assigned;

  std::string describe(int i) const {
    const auto &w=fit.parent.info().position(seeds[i].letter);
    return "input site "+std::to_string(first[i])+" ("+std::to_string(w.multiplicity)+w.letter+
           ", group "+std::to_string(fit.parent.number)+")";
  }

  assignments(const recovered_cell &r,const doublet_search &opt,double tolerance,bool declared)
      : fit(r),tol(tolerance),seeds(r.parent.orbits) {
    const int n=int(seeds.size());
    first.assign(n,-1);
    assigned.assign(n,false);
    keys.resize(n);
    std::vector<std::optional<std::string>> hints(n);
    auto orbit=[&](int i){return r.parent.sites[r.sites[i].site].orbit;};
    for(int i=0;i<int(r.sites.size());++i) if(first[orbit(i)]<0) first[orbit(i)]=i;
    for(auto &[i,key]:opt.sites) {
      if(i<0||i>=int(r.sites.size())) throw error("doublets","Invalid input site for doublet",i);
      auto &hint=hints[orbit(i)];
      if(hint && *hint!=key)
        throw error("doublets","Conflicting doublets on the orbit of "+describe(orbit(i)),i);
      hint=key;
    }
    for(int i=0;i<n;++i) {
      if(declared&&opt.use_declared&&!hints[i]) hints[i]=seeds[i].doublet;
      const auto &w=r.parent.info().position(seeds[i].letter);
      if(hints[i]&&hints[i]->empty()) keys[i].push_back("");
      else for(const auto &t:w.doublets) {
        if(hints[i] && *hints[i]!=t.key) continue;
        if(opt.kramers && *opt.kramers!=t.kramers) continue;
        keys[i].push_back(t.key);
      }
      if(keys[i].empty()) {
        std::string message="No matching doublet for "+describe(i)+". Catalogue choices";
        for(auto &t:w.doublets) message+=" "+t.key;
        throw error("doublets",message,first[i]);
      }
      seeds[i].doublet.clear();
      order.push_back(i);
    }
    // Prune each orbit on its own before branching on other, possibly
    // uncoupled sites. Cross-orbit constraints are checked below.
    if(n>1) {
      crystal trial=r.parent;
      for(int i:order) {
        assigned[i]=true;
        auto &v=keys[i];
        v.erase(std::remove_if(v.begin(),v.end(),[&](const std::string &key){
          seeds[i].doublet=key;
          trial.set_orbits(seeds);
          return !compatible(trial,r.primitive,tol,assigned);
        }),v.end());
        assigned[i]=false;
        seeds[i].doublet.clear();
      }
      std::stable_sort(order.begin(),order.end(),[&](int i,int j){return keys[i].size()<keys[j].size();});
    }
  }

  // Stop at the first completion of a partial assignment. Test every
  // constraint whose endpoints have already been assigned.
  bool solve(crystal &c,int depth,int forced=-1,const std::string &key={}) {
    if(depth==int(order.size())) return true;
    int i=order[depth];
    for(const auto &choice:keys[i]) {
      if(i==forced && choice!=key) continue;
      seeds[i].doublet=choice;
      assigned[i]=true;
      c.set_orbits(seeds);
      bool ok=compatible(c,fit.primitive,tol,assigned) && solve(c,depth+1,forced,key);
      assigned[i]=false;
      seeds[i].doublet.clear();
      if(ok) return true;
    }
    return false;
  }

  crystal unique() {
    crystal answer=fit.parent;
    if(!solve(answer,0)) {
      std::string message="No compatible doublet assignment in the catalogue axes for ";
      for(int i:order) message+=(i==order.front()?"":", ")+describe(i);
      throw error("doublets",message+". Check moment tensors, exchanges and the spin axes.");
    }
    // A key belongs in the error only if it occurs in a complete solution.
    // This also avoids materializing an exponential list for uncoupled sites.
    std::ostringstream ambiguity,retry;
    std::map<int,std::vector<std::string>> choices;
    int count=0;
    for(int i=0;i<int(seeds.size());++i) {
      std::vector<std::string> possible;
      auto at=std::find(order.begin(),order.end(),i);
      std::iter_swap(order.begin(),at);
      for(auto &key:keys[i]) {
        if(answer.orbits[i].doublet==key) possible.push_back(key);
        else {
          crystal probe=fit.parent;
          if(solve(probe,0,i,key)) possible.push_back(key);
        }
      }
      std::iter_swap(order.begin(),at);
      if(possible.size()>1) {
        ++count;
        choices.emplace(first[i],possible);
        ambiguity<<"\n  "<<describe(i);
        for(auto &label:possible) ambiguity<<"  "<<label;
      }
      if(i) retry<<", ";
      retry<<first[i]<<": ";
      if(answer.orbits[i].doublet.empty()) retry<<"None";
      else retry<<std::quoted(answer.orbits[i].doublet);
    }
    if(count>1) ambiguity<<"\nBonds can restrict which choices work together.";
    if(count) {
      doublet_ambiguity problem("doublets","Ambiguous doublets. Compatible choices by orbit"+ambiguity.str()+
                  "\nSpecify doublets by input site and retry. One compatible assignment is doublets={"+
                  retry.str()+"}.");
      problem.choices=std::move(choices);
      throw problem;
    }
    return answer;
  }
};
}

recovered_cell recover_doublets(const hamiltonian &model,const doublet_search &options,
                                 const matrix &u,double tol,const crystal *geometry) {
  validate(model,u,tol,false);
  hamiltonian h{model.dimension,model.vectors,model.positions,model.frames,{}, {},model.exchanges};
  crystal c=geometry?*geometry:doublet_geometry(h,u,tol);
  if(c.dimension!=h.dimension || !u.isApprox(c.spin_axes,tol))
    throw error("spin_axes","The supplied spin axes disagree with the declared crystal");
  auto reduced=fold(h,c.vectors,tol,&c);
  recovered_cell fit{std::move(c),reduced.transform,std::move(reduced.sites),std::move(reduced.h)};
  check_images(h,fit,tol);
  fit.parent=assignments(fit,options,tol,geometry!=nullptr).unique();
  return fit;
}

void recovered_cell::append(const crystal &updated) {
  const int n=int(primitive.positions.size());
  if(updated.sites.size()<=primitive.positions.size() || !parent.vectors.isApprox(updated.vectors))
    throw error("sites","Expected an additional orbit on the same lattice");
  std::vector<vector> added;
  for(int i=n;i<int(updated.sites.size());++i) added.push_back(updated.sites[i].position);
  auto layout=supercell(parent.dimension,parent.vectors,added,{}, {},transform,int(sites.size()));
  int k=0;
  for(auto &t:layout.translations) for(int i=0;i<int(added.size());++i) {
    index delta=shifts(t.cast<double>()-transform.transpose().cast<double>()*
                       layout.offsets[k++].cast<double>(),parent.dimension);
    sites.push_back({n+i,delta});
  }
  primitive.positions.insert(primitive.positions.end(),added.begin(),added.end());
  parent=updated;
}

std::vector<member> detail::input_order(const recovered_cell &cell,const supercell_data &layout) {
  const auto &[parent,transform,sites,primitive]=cell;
  const int d=parent.dimension;
  const matrix inverse=transform.transpose().cast<double>().inverse();
  const int n=int(primitive.positions.size());
  std::vector<member> images;
  for(auto &t:layout.translations) for(int i=0;i<n;++i) {
    int j=0;
    for(;j<int(sites.size());++j) if(sites[j].site==i) {
      vector x=inverse*(t-sites[j].shift).cast<double>();
      auto shift=shifts(x,d);
      if((x-shift.cast<double>()).norm()<1.e-7) {
        images.push_back({j,shift-layout.offsets[images.size()]});
        break;
      }
    }
    if(j==int(sites.size())) throw error("sites","Incomplete input site mapping");
  }
  return images;
}

std::vector<bond> recovered_cell::expand(const std::vector<bond> &links) const {
  const int d=parent.dimension;
  // Match the generic integer supercell output to the original sites.
  auto layout=supercell(d,parent.vectors,primitive.positions,links,{},transform,int(sites.size()));
  const auto images=detail::input_order(*this,layout);
  for(auto &b:layout.links) {
    auto &a=images[b.a],&z=images[b.b];
    b={a.site,z.site,b.shift+z.shift-a.shift};
  }
  return layout.links;
}
}

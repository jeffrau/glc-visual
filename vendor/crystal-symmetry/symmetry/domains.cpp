#include "detail.hpp"
#include <array>
#include <numeric>
#include <tuple>

namespace crystal_symmetry {
using namespace detail;
void hamiltonian::add_exchange(const bond &b,const matrix &j) {
  exchanges.push_back({b,j});
  if(b.a!=b.b || !b.shift.isZero()) exchanges.push_back({b.reversed(),j.transpose()});
}
namespace {
using key=std::array<int,5>;
key edge(int a,int b,const index &d) { return {a,b,d.x(),d.y(),d.z()}; }

struct search {
  const hamiltonian &h;
  int n,d;
  double tol;
  matrix a,inv;
  std::vector<vector> field;
  std::vector<matrix> inverse;
  std::map<key,matrix> bonds;
  bool singular=false;
  // Recovery specifies a common spin basis even when the moment is singular.
  const matrix *axes;
  const recovered_cell *layout;
  search(const hamiltonian &h,double tol,bool finite=false,const matrix *axes=nullptr,
         const recovered_cell *layout=nullptr) : h(h),n(int(h.positions.size())),d(h.dimension),
      tol(tol),a(h.vectors.transpose()),axes(axes),layout(layout) {
    if(d<(finite?0:1)||d>3||!n||!a.allFinite()||!a.fullPivLu().isInvertible()||
       !(tol>0 && tol<.1)) throw error("vectors","Invalid cell, sites or tolerance");
    inv=a.inverse();
    auto size=[&](auto &v){return v.empty()||int(v.size())==n;};
    if(int(h.frames.size())!=n||!size(h.fields)||!size(h.order)||!size(h.time))
      throw error("sites","Site array sizes differ");
    for(int i=0;i<n;++i) {
      const auto &f=h.frames[i];
      if(!h.positions[i].allFinite()||!f.allFinite()||
         (!h.fields.empty()&&!h.fields[i].allFinite())||
         (!h.order.empty()&&!(std::abs(h.order[i].norm()-1)<1.e-6))||
         (!h.time.empty()&&!rotation(h.time[i]))) throw error("sites","Invalid site data",i);
      for(int j=0;j<i;++j) if(near(h.positions[i]-h.positions[j]))
        throw error("sites","Coincident sites in magnetic cell",i);
      bool regular=f.fullPivLu().isInvertible();
      if(!regular && !axes) singular=true;
      inverse.push_back(regular?matrix(f.inverse()):matrix(matrix::Zero()));
      field.push_back(h.fields.empty()?vector(vector::Zero()):vector(f.transpose()*h.fields[i]));
    }
    if(singular&&!layout&&h.declared.empty())
      throw error("frames","Singular moment frames require explicit domain calculations or declared site actions");
    for(auto &op:h.declared) {
      if(!rotation(op.r)||int(op.spin.size())!=n||int(op.sites.size())!=n)
        throw error("operations","Invalid declared operation");
      for(int i=0;i<n;++i)
        if(!rotation(op.spin[i])||op.spin[i].determinant()<0||op.sites[i].site<0||op.sites[i].site>=n)
          throw error("operations","Invalid site action",i);
    }
    for(auto &[b,j]:h.exchanges) {
      if(b.a<0||b.a>=n||b.b<0||b.b>=n||!b.shift.tail(3-d).isZero()||!j.allFinite())
        throw error("exchanges","Invalid exchange");
      bonds.try_emplace(edge(b.a,b.b,b.shift),matrix::Zero()).first->second+=j;
    }
    for(auto it=bonds.begin();it!=bonds.end();)
      if(it->second.isZero(0.)) it=bonds.erase(it); else ++it;
  }
  bool near(const vector &v) const { return (a*(v-shifts(v,d).cast<double>())).norm()<tol; }
  template<class X,class Y> bool close(const X &x,const Y &y) const {
    return (x-y).norm()<=tol*std::max(x.norm(),y.norm());
  }
  bool locate(const vector &p,member &m) const {
    for(int i=0;i<n;++i) if(near(p-h.positions[i])) {
      m={i,shifts(p-h.positions[i],d)};
      return true;
    }
    return false;
  }
  std::optional<mapping> match(const matrix &r,const vector &t,const operation *declared=nullptr) const {
    matrix w=inv*r*a,o=axial(r);
    mapping map{{r,a*t,{}, {},true,true},{}};
    matrix common;
    if(axes) common=outer(axes->transpose(),o).unaryExpr(&clean);
    // In a recovered magnetic cell, the parent supplies the otherwise
    // ambiguous spin actions. Match both sites modulo chemical translations,
    // even if R takes a magnetic translation to a different sublattice.
    if(singular && layout) {
      const vector shift=layout->transform.transpose().cast<double>()*t;
      const auto &ops=layout->parent.operations;
      auto op=std::find_if(ops.begin(),ops.end(),[&](const operation &v){
        vector delta=shift-v.t;
        return (r-v.r).norm()<tol && (delta-shifts(delta,d).cast<double>()).norm()<tol;
      });
      if(op==ops.end()) return {};
      declared=&*op;
    }
    auto action=[&](int i,int j,matrix &u) {
      if(declared) {
        int source=layout?layout->sites[i].site:i, target=layout?layout->sites[j].site:j;
        if(declared->sites[source].site!=target) return false;
        u=declared->spin[source];
      } else if(axes) u=common;
      else if(!singular) u=inverse[j]*o*h.frames[i];
      else if(i==j&&(r-matrix::Identity()).norm()<tol) u=matrix::Identity();
      else return false;
      if(!close(h.frames[j]*u,o*h.frames[i]) ||
         (u*u.transpose()-matrix::Identity()).norm()>tol || !(u.determinant()>0) ||
         !close(u*field[i],field[j])) return false;
      return h.time.empty()||close(u*h.time[i],h.time[j]*u);
    };
    for(int i=0;i<n;++i) {
      member m;
      matrix u;
      if(!locate(w*h.positions[i]+t,m)||!action(i,m.site,u)) return {};
      map.sites.push_back(m);
      map.spin.push_back(u);
      if(!h.order.empty()) {
        vector spin=u*h.order[i],reference=h.order[m.site];
        map.fixed &= (spin-reference).norm()<tol;
        vector reverse=h.time.empty()?vector(-reference):vector(h.time[m.site]*reference);
        map.opposite &= (spin-reverse).norm()<tol;
      }
    }
    for(auto &[k,j]:bonds) {
      const auto [i,b,x,y,z]=k;
      const auto &first=map.sites[i];
      member second;
      matrix u;
      // A translated endpoint can be a different site of the old magnetic
      // cell, with a different spin frame from the zero-cell endpoint.
      if(!locate(w*(h.positions[b]+vector(x,y,z))+t,second)||!action(b,second.site,u)) return {};
      auto found=bonds.find(edge(first.site,second.site,second.shift-first.shift));
      if(found==bonds.end()||!close(map.spin[i]*j*u.transpose(),found->second)) return {};
    }
    return map;
  }
  std::vector<mapping> translations() const {
    std::vector<mapping> out;
    for(auto &p:h.positions) {
      auto fit=match(matrix::Identity(),p-h.positions.front());
      if(fit) out.push_back(std::move(*fit));
    }
    return out;
  }
  std::optional<mapping> find(const matrix &r,const std::vector<mapping> &translations) const {
    if(!rotation(r)) return {};
    matrix w=inv*r*a;
    if(w.bottomLeftCorner(3-d,d).norm()>tol) return {};
    bool periodic=true;
    for(int i=0;i<d;++i) {
      auto t=std::find_if(translations.begin(),translations.end(),[&](auto &m){
        return near(w.col(i)-inv*m.translation);
      });
      if(t==translations.end()) return {};
      periodic &= t->fixed;
    }
    std::optional<mapping> out;
    std::optional<site_mapping> reverse;
    auto append=[&](std::optional<mapping> m) {
      if(!m) return;
      // Both signs must hold on every translated copy of the cell.
      m->fixed &= periodic;
      m->opposite &= periodic;
      // Keep translation, site images and spin actions together. The first
      // Hamiltonian match need not realize either sign of the ordered state.
      if(m->opposite && !h.order.empty() && !reverse) reverse=*m;
      if(!out || (!out->fixed && (m->fixed || (!out->opposite && m->opposite))))
        out=std::move(m);
    };
    if(singular&&!layout) {
      for(auto &op:h.declared) if((op.r-r).norm()<tol) append(match(r,op.t,&op));
    } else for(const auto &p:h.positions) append(match(r,p-w*h.positions.front()));
    if(out) out->opposite_mapping=std::move(reverse);
    return out;
  }
};

// Row elimination of generators in units of 1/index of the magnetic lattice.
matrix parent(const search &s,const std::vector<mapping> &ts) {
  int n=int(ts.size());
  matrix b=matrix::Identity();
  b.topRows(s.d)*=n;
  for(const auto &t:ts) {
    vector v=(n*s.inv*t.translation).array().round();
    for(int j=0;j<s.d;++j) {
      vector a=b.row(j);
      while(v[j]!=0.) {
        vector r=a-std::trunc(a[j]/v[j])*v;
        a=v; v=r;
      }
      b.row(j)=a[j]<0?-a:a;
    }
  }
  b.topRows(s.d)/=n;
  return b*s.h.vectors;
}
matrix triad(vector a,vector b) {
  a.normalize();
  vector c=a.cross(b).normalized();
  matrix m;
  m.col(0)=a; m.col(1)=c.cross(a); m.col(2)=c;
  return m;
}
}

std::vector<vector> detail::lattice_vectors(const matrix &cell,int d) {
  // Selling reduction. The subset sums include the relevant translations
  // even for skew cells. Two independent images and a sign determine R.
  std::vector<vector> b;
  for(int i=0;i<std::max(2,d);++i) b.push_back(cell.row(i));
  auto shorter=[](const vector &x,const vector &y){return x.squaredNorm()<y.squaredNorm();};
  for(int step=0;;++step) {
    if(step>1024) throw error("vectors","Lattice reduction did not converge");
    std::sort(b.begin(),b.end(),shorter);
    bool changed=false;
    for(int j=1;j<int(b.size());++j) for(int i=j-1;i>=0;--i) {
      double x=b[j].dot(b[i])/b[i].squaredNorm();
      if(std::abs(x)>.5000000001) { b[j]-=std::round(x)*b[i]; changed=true; }
    }
    if(!changed) break;
  }
  if(d<=2 && b[0].dot(b[1])>0) b[1]=-b[1];
  vector sum=vector::Zero();
  for(const auto &v:b) sum+=v;
  b.push_back(-sum);
  if(d==3) for(int step=0;;++step) {
    int p=-1,q=-1;
    for(int i=0;i<4;++i) for(int j=i+1;j<4;++j)
      if(b[i].dot(b[j])>1.e-12*b[i].norm()*b[j].norm()) { p=i;q=j; }
    if(p<0) break;
    if(step>1024) throw error("vectors","Selling reduction did not converge");
    for(int i=0;i<4;++i) if(i!=p&&i!=q) b[i]+=b[p];
    b[p]=-b[p];
  }
  std::vector<vector> normals;
  for(int mask=1;mask<(1<<b.size())-1;++mask) {
    vector v=vector::Zero();
    for(int i=0;i<int(b.size());++i) if(mask&(1<<i)) v+=b[i];
    normals.push_back(v);
  }
  std::sort(normals.begin(),normals.end(),shorter);
  return normals;
}
namespace {
std::vector<matrix> candidates(const matrix &cell,int d) {
  auto normals=lattice_vectors(cell,d);
  vector x=normals.front(),y=vector::Zero();
  for(auto &v:normals) if(x.cross(v).norm()>1.e-9*x.norm()*v.norm()) { y=v;break; }
  matrix base=triad(x,y);
  std::vector<matrix> out{matrix::Identity()};
  for(auto &u:normals) for(auto &v:normals) {
    if(std::abs(u.norm()-x.norm())>1.e-8*x.norm()||std::abs(v.norm()-y.norm())>1.e-8*y.norm()||
       std::abs(u.dot(v)-x.dot(y))>1.e-8*x.norm()*y.norm()) continue;
    matrix target=triad(u,v);
    for(int i=0;i<2;++i) {
      matrix r=(target*base.transpose()).unaryExpr(&clean);
      if(std::none_of(out.begin(),out.end(),[&](auto &s){ return (s-r).norm()<1.e-8; }))
        out.push_back(r);
      target.col(2)*=-1;
    }
  }
  return out;
}
}

// Lift each compatible parent operation by the chemical translations.
// A copy-major supercell keeps the parent index modulo the basis size.
// Retain the declared spin actions, even for rank-deficient moment tensors.
std::vector<operation> detail::supercell_operations(const crystal &c,const matrix &vectors,
                                                    const std::vector<vector> &positions) {
  const int d=c.dimension,ns=int(c.sites.size()),n=int(positions.size());
  if(!ns||!n||n%ns) throw error("positions","Expected whole copies of the parent sites");
  if(!vectors.allFinite()||!vectors.fullPivLu().isInvertible())
    throw error("vectors","Invalid magnetic translations");
  const matrix basis=vectors.transpose(),inv=basis.inverse(),parent=c.vectors.transpose();
  const matrix change=parent.inverse()*basis;
  if((change-change.array().round().matrix()).norm()>1.e-7||
      (d==2&&((change.col(2)-vector::UnitZ()).norm()>1.e-7||
              (change.row(2).transpose()-vector::UnitZ()).norm()>1.e-7))||
      std::abs(std::abs(change.determinant())-n/ns)>1.e-7)
    throw error("vectors","Magnetic cell does not match parent translations");
  for(int i=0;i<n;++i) {
    const vector x=change*positions[i];
    if(!equivalent(x,c.sites[i%ns].position,d)) throw error("positions","Invalid parent site image",i);
    for(int j=i-ns;j>=0;j-=ns)
      if(equivalent(positions[i],positions[j],d)) throw error("positions","Duplicate parent site image",i);
  }
  std::vector<operation> out;
  for(const auto &op:c.operations) {
    const matrix w=(inv*op.r*basis).unaryExpr(&clean);
    if(!preserves_translations(w,d,1.e-7)) continue;
    // Each possible image of site zero fixes the translation modulo
    // magnetic periods. Locate the rest among copies of the mapped site.
    for(int first=op.sites.front().site;first<n;first+=ns) {
      operation lifted{w,op.r,wrap(positions[first]-w*positions[0],d),{},{}};
      for(int i=0;i<n;++i) {
        const vector x=w*positions[i]+lifted.t;
        int j=op.sites[i%ns].site;
        while(j<n&&!equivalent(x,positions[j],d)) j+=ns;
        if(j>=n) throw error("positions","Missing translated site",i);
        lifted.sites.push_back({j,shifts(x-positions[j],d)});
        lifted.spin.push_back(op.spin[i%ns]);
      }
      out.push_back(std::move(lifted));
    }
  }
  return out;
}

// A declared group can be smaller than the accidental metric symmetry.
// Preserve declaration order, including operations with a common rotation.
std::vector<int> detail::declared_operations(const hamiltonian &h,double tol) {
  search s(h,tol,true);
  std::vector<int> indices;
  for(int i=0;i<int(h.declared.size());++i) {
    const auto &op=h.declared[i];
    // A declared operation must map every primitive translation back to
    // this periodic lattice, even if no bond crosses the corresponding face.
    const matrix w=s.inv*op.r*s.a;
    if(preserves_translations(w,s.d,tol) && s.match(op.r,op.t,&op)) indices.push_back(i);
  }
  return indices;
}

bool detail::preserves_cluster(const hamiltonian &h,const matrix &r,double tol) {
  search s(h,tol,true);
  return bool(s.find(r,s.translations()));
}

bool preserves(const hamiltonian &h,const matrix &r,double tol) {
  search s(h,tol);
  return bool(s.find(r,s.translations()));
}

std::vector<mapping> little_group(const hamiltonian &h,const vector &q,double tol) {
  search s(h,tol);
  if(!q.allFinite()) throw error("q","Nonfinite wavevector");
  std::vector<mapping> out;
  auto add=[&](const matrix &r,const operation *op) {
    const matrix w=s.inv*r*s.a;
    if(!preserves_translations(w,s.d,tol)) return;
    // R^T q = q + G. Ignore the nonperiodic components of G.
    const vector change=w.transpose()*q-q;
    if((change-change.array().round().matrix()).head(s.d).norm()>tol) return;
    if(op) {
      if(auto m=s.match(r,op->t,op)) out.push_back(*m);
    } else for(const auto &p:h.positions)
      if(auto m=s.match(r,p-w*h.positions.front())) out.push_back(*m);
  };
  if(!h.declared.empty()) {
    for(const auto &op:h.declared) add(op.r,&op);
  } else {
    for(const auto &r:candidates(h.vectors,s.d)) add(r,nullptr);
  }
  if(out.empty()) throw error("operations","No compatible little group");
  return out;
}

static orbit identify_operations(const search &s) {
  const auto &h=s.h;
  const double tol=s.tol;
  auto ts=s.translations();
  if(ts.empty()) throw error("sites","Missing identity translation");
  orbit out;
  out.zero_field=std::all_of(s.field.begin(),s.field.end(),[](auto &f){return f.isZero(0);});
  out.chemical_vectors=parent(s,ts);
  for(auto &t:ts) out.translations.push_back(t.translation);
  std::vector<matrix> rotations;
  if(s.singular) {
    for(auto &op:s.layout?s.layout->parent.operations:h.declared) rotations.push_back(op.r);
  } else rotations=candidates(out.chemical_vectors,s.d);
  for(auto &r:rotations) {
    if(std::any_of(out.operations.begin(),out.operations.end(),[&](auto &m){return (m.rotation-r).norm()<tol;})) continue;
    auto op=s.find(r,ts);
    if(op) out.operations.push_back(std::move(*op));
  }
  if(out.operations.empty()) throw error("operations","No compatible operations");
  auto preference=[&](const matrix &r) {
    std::array<long,9> order{};
    for(int i=0;i<9;++i) order[i]=std::lround(r(i/3,i%3)*1.e8);
    return std::make_tuple((r-matrix::Identity()).norm()>tol,r.determinant()<0,
                           (r.array() < -tol).count(),-std::lround(r.trace()*1.e8),order);
  };
  std::sort(out.operations.begin(),out.operations.end(),[&](auto &a,auto &b){
    return preference(a.rotation)<preference(b.rotation);
  });
  for(int i=0;i<int(out.operations.size());++i) {
    bool equivalent=false;
    for(int j:out.representatives) {
      matrix relative=out.operations[j].rotation.transpose()*out.operations[i].rotation;
      for(auto &m:out.operations) if(m.fixed && (m.rotation-relative).norm()<tol) equivalent=true;
    }
    if(!equivalent) out.representatives.push_back(i);
  }
  return out;
}

orbit detect(const hamiltonian &h,double tol) {
  return identify_operations(search(h,tol));
}
orbit recovered_cell::detect(hamiltonian h,double tol) const {
  if(h.positions.size()!=sites.size() || h.dimension!=parent.dimension ||
     !h.vectors.isApprox(transform.cast<double>()*parent.vectors,tol))
    throw error("sites","Expected the recovered input cell");
  h.time.clear();
  for(int i=0;i<int(sites.size());++i) {
    const auto &m=sites[i];
    const auto &original=parent.sites.at(m.site);
    vector x=transform.transpose().cast<double>()*h.positions[i];
    if((x-original.position-m.shift.cast<double>()).norm()>tol)
      throw error("sites","Site does not match the recovered parent",i);
    h.time.push_back(original.time);
  }
  return identify_operations(search(h,tol,false,nullptr,this));
}
orbit domain_orbit(const hamiltonian &h,double tol) {
  return detect(h,tol);
}
matrix detail::chemical_lattice(const hamiltonian &h,const matrix &axes,double tol) {
  search s(h,tol,false,&axes);
  auto ts=s.translations();
  if(ts.empty()) throw error("sites","Missing identity translation");
  return parent(s,ts);
}
orbit detail::detect_axial(const hamiltonian &h,const matrix &axes,double tol) {
  return identify_operations(search(h,tol,false,&axes));
}
}

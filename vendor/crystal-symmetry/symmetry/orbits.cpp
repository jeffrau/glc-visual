#include "detail.hpp"
namespace crystal_symmetry {
using namespace detail;
std::vector<site> crystal::expand(const seed &s) const {
  const auto &g=info();
  const auto &w=g.position(s.letter);
  if(!s.xyz.allFinite()) throw error("xyz","Use finite Wyckoff coordinates");
  // Catalogue offsets are multiples of 1/24. Keep these separate from
  // the free coordinates until the primitive image has been formed.
  const wide_vector offset=(24*w.constant).array().round().cast<real>()/24;
  const wide_vector p=frame.origin.cast<real>()+from_conventional.cast<real>()*
      (w.linear.cast<real>()*s.xyz.cast<real>()+offset);
  std::vector<site> points;
  for(const auto &op:operations) {
    const vector image=(op.w.cast<real>()*p+op.t.cast<real>()).cast<double>();
    const vector q=wrap(image,dimension);
    if(std::none_of(points.begin(),points.end(),[&](const site &v){
          return equivalent(q,v.position,dimension); }))
      points.push_back({0,q,shifts(image-q,dimension)});
  }
  if(int(points.size())*g.centering_count!=w.multiplicity)
    throw error("xyz","Reduced multiplicity. Choose the corresponding special Wyckoff position");
  return points;
}

static void map_sites(crystal &c) {
  for(auto &op:c.operations) {
    op.sites.clear();
    op.spin.assign(c.sites.size(),outer(c.spin_axes.transpose(),axial(op.r)).unaryExpr(&clean));
    for(const auto &s:c.sites) {
      vector image=op.w*s.position+op.t;
      int j=0;
      for(;j<int(c.sites.size());++j)
        if(c.sites[j].orbit==s.orbit && equivalent(image,c.sites[j].position,c.dimension)) break;
      if(j==int(c.sites.size())) throw error("sites","Incomplete symmetry orbit",s.orbit);
      op.sites.push_back({j,shifts(image-c.sites[j].position,c.dimension)});
    }
  }
}

void detail::assign_actions(crystal &c) {
  const wide_matrix u=c.spin_axes.cast<real>();
  for(int i=0;i<int(c.orbits.size());++i) {
    const auto &s=c.orbits[i];
    const auto &w=c.info().position(s.letter);
    int ref=0;
    while(c.sites.at(ref).orbit!=i) ++ref;
    const wide_matrix natural=w.axes.cast<real>()*c.frame.orientation.cast<real>();
    wide_matrix axes=s.axes?s.axes->cast<real>().eval():natural;
    if(axes.determinant()<0 && !s.axes) axes.row(1)*=-1;
    if(!rotation(axes.cast<double>())||axes.determinant()<0) throw error("axes","Expected right-handed orthonormal local axes",i);
    std::vector<matrix> carrier(c.sites.size(),matrix::Identity());
    std::vector<double> score(c.sites.size(),-1.);
    for(const auto &op:c.operations) {
      int j=op.sites[ref].site;
      double weight=op.r.diagonal().cwiseAbs().sum();
      if(j!=ref && weight>score[j]+1.e-9) { carrier[j]=axial(op.r); score[j]=weight; }
    }
    const doublet *state=nullptr;
    if(!s.doublet.empty()) {
      for(const auto &t:w.doublets) if(t.key==s.doublet) state=&t;
      if(!state) {
        std::string choices;
        for(const auto &t:w.doublets) choices+=(choices.empty()?"":", ")+t.key;
        throw error("doublet","Unknown doublet for this site. Choose from "+choices,i);
      }
    }
    auto local=[&](int j)->wide_matrix {
      return natural*carrier[j].transpose().cast<real>()*u;
    };
    for(int j=0;j<int(c.sites.size());++j) {
      auto &v=c.sites[j];
      if(v.orbit!=i) continue;
      v.axes=(axes*carrier[j].transpose().cast<real>()).cast<double>().unaryExpr(&clean);
      if(!state) continue;
      v.pseudo=true;
      const wide_matrix a=local(j);
      v.time=(a.transpose()*state->parity.cast<real>().asDiagonal()*a).cast<double>().unaryExpr(&clean);
      for(auto &op:c.operations) {
        const wide_matrix b=local(op.sites[j].site);
        const matrix action=(b*op.spin[j].cast<real>()*a.transpose()).cast<double>();
        int k=0;
        while(k<int(state->operations.size()) && (axial(state->operations[k])-action).norm()>1.e-7) ++k;
        if(k==int(state->operations.size())) throw error("doublet","Incompatible site action",i);
        op.spin[j]=(b.transpose()*state->rotations[k].cast<real>()*a).cast<double>().unaryExpr(&clean);
      }
    }
  }
}

void crystal::set_orbits(const std::vector<seed> &seeds) {
  crystal next=*this;
  next.orbits=seeds;
  std::vector<std::vector<site>> points;
  int total=0;
  for(int i=0;i<int(seeds.size());++i) {
    try { points.push_back(expand(seeds[i])); }
    catch(error &e) { e.item=i; throw; }
    total+=int(points.back().size());
  }
  next.sites.resize(total);
  std::vector<bool> assigned(total);
  int seq=0;
  for(int i=0;i<int(seeds.size());++i) {
    const auto &m=seeds[i].members;
    if(!m.empty() && m.size()!=points[i].size()) throw error("members","Incorrect member count",i);
    for(int k=0;k<int(points[i].size());++k,++seq) {
      const member id=m.empty()?member{seq}:m[k];
      if(id.site<0||id.site>=total||assigned[id.site]||!id.shift.tail(3-dimension).isZero() ||
         id.shift.cast<double>().cwiseAbs().maxCoeff()>1.e8)
        throw error("members","Invalid site index or translation",i);
      auto v=points[i][k];
      v.orbit=i;
      v.position+=id.shift.cast<double>();
      v.offset-=id.shift;
      for(int j=0;j<total;++j) if(assigned[j]&&equivalent(v.position,next.sites[j].position,dimension))
        throw error("sites","Two sites coincide modulo lattice translations",id.site);
      next.sites[id.site]=v;
      assigned[id.site]=true;
    }
  }
  map_sites(next);
  assign_actions(next);
  *this=std::move(next);
}
}

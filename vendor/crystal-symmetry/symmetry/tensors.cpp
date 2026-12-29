#include "detail.hpp"
#include <Eigen/QR>
namespace crystal_symmetry {
using namespace detail;

wide_matrix detail::transport(const matrix &left,const wide_matrix &j,const matrix &right) {
  const wide_matrix a=left.cast<real>();
  if(left!=right || !rotation(left)) return a*j*right.transpose().cast<real>();

  // For a common orthogonal action R, evaluate R J R^T using the
  // identities R I R^T = I and (R J R^T)^T = R J^T R^T. In particular
  // rounding R must not introduce anisotropy, even if J also has a tiny
  // DM term. Use exact equality, never a scale-dependent cutoff.
  // Remove the common diagonal part before rotating the residual. Use
  // the entry closest to zero so small physical components stay visible.
  const real common=std::max(0.L,j.diagonal().minCoeff())+
                    std::min(0.L,j.diagonal().maxCoeff());
  wide_matrix out=common*wide_matrix::Identity();
  for(int k=0;k<3;++k) {
    if(j(k,k)!=common) out+=(j(k,k)-common)*(a.col(k)*a.col(k).transpose());
    for(int l=k+1;l<3;++l) {
      if(j(k,l)==0 && j(l,k)==0) continue;
      const wide_matrix pair=a.col(k)*a.col(l).transpose();
      out+=j(k,l)*pair+j(l,k)*pair.transpose();
    }
  }
  return out;
}

matrix image::transform(const matrix &j) const {
  return transport(left,j.cast<real>(),right).cast<double>();
}

namespace {
struct action { matrix left,right; bool swapped; };
enum class coordinates { cartesian, symmetric, exchange };
using row=Eigen::Matrix<real,9,1>;
wide_matrix decode(const row &v,coordinates type) {
  wide_matrix j;
  if(type==coordinates::exchange)
    j << v[0]+v[4],v[6]+v[3],v[7]-v[2],
         v[6]-v[3],v[0]+v[5],v[8]+v[1],
         v[7]+v[2],v[8]-v[1],v[0]-v[4]-v[5];
  else if(type==coordinates::symmetric)
    j << v[0],v[3],v[4],v[3],v[1],v[5],v[4],v[5],v[2];
  else j=Eigen::Map<const wide_matrix>(v.data()).transpose();
  return j;
}
row encode(const wide_matrix &j,coordinates type) {
  row v=row::Zero();
  if(type==coordinates::exchange) {
    const real iso=j.trace()/3;
    v << iso,(j(1,2)-j(2,1))/2,(j(2,0)-j(0,2))/2,(j(0,1)-j(1,0))/2,
         j(0,0)-iso,j(1,1)-iso,(j(0,1)+j(1,0))/2,(j(0,2)+j(2,0))/2,(j(1,2)+j(2,1))/2;
  } else if(type==coordinates::symmetric)
    v.head<6>() << j(0,0),j(1,1),j(2,2),j(0,1),j(0,2),j(1,2);
  else for(int i=0;i<9;++i) v[i]=j(i/3,i%3);
  return v;
}
// Average trial tensors over time reversal and the little group. Row reduction
// in the editor's coordinates fixes the ordering and scale of saved coefficients.
tensor_basis project_basis(const std::vector<action> &ops,const matrix &ta,const matrix &tb,
                           coordinates type,const std::string &prefix) {
  if(ops.empty()) throw error("operations","Empty stabilizer");
  const int n=type==coordinates::symmetric?6:9;
  std::vector<row> rows(n,row::Zero());
  for(int i=0;i<n;++i) {
    const wide_matrix trial=decode(row::Unit(i),type);
    const wide_matrix even=(trial+transport(ta,trial,tb))/2;
    for(auto &op:ops) {
      wide_matrix j=transport(op.left,even,op.right);
      if(op.swapped) j.transposeInPlace();
      rows[i]+=encode(j,type);
    }
    rows[i]/=real(ops.size());
  }
  const char *exchange[]={"J","Dx","Dy","Dz","Γxx","Γyy","Γxy","Γxz","Γyz"};
  const char *symmetric[]={"gxx","gyy","gzz","gxy","gxz","gyz"};
  int rank=0;
  tensor_basis basis;
  for(int col=0;col<n && rank<n;++col) {
    int pivot=rank;
    for(int i=rank+1;i<n;++i)
      if(std::abs(rows[i][col])>std::abs(rows[pivot][col])) pivot=i;
    if(std::abs(rows[pivot][col])<1.e-8) continue;
    std::swap(rows[rank],rows[pivot]);
    rows[rank]/=rows[rank][col];
    for(int i=0;i<n;++i) if(i!=rank) rows[i]-=rows[i][col]*rows[rank];
    basis.labels.push_back(type==coordinates::exchange?std::string(exchange[col]):
                           type==coordinates::symmetric?std::string(symmetric[col]):
                           prefix+"xyz"[col/3]+"xyz"[col%3]);
    ++rank;
  }
  for(int i=0;i<rank;++i) {
    const row canonical=rows[i].unaryExpr([](real x) {
      return std::abs(x-std::round(x))<1.e-10L ? std::round(x) : x;
    });
    basis.tensors.push_back(decode(canonical,type).cast<double>());
  }
  return basis;
}
bool same(const bond &a,const bond &b) {
  return a.a==b.a && a.b==b.b && a.shift==b.shift;
}
void check_site(int i,size_t n) {
  if(i<0||size_t(i)>=n) throw error("site","Invalid site index",i);
}
}
matrix tensor_basis::evaluate(const std::vector<double> &values) const {
  if(values.size()!=tensors.size()) throw error("values","Wrong number of independent coefficients");
  wide_matrix sum=wide_matrix::Zero();
  for(size_t i=0;i<values.size();++i) sum+=real(values[i])*tensors[i].cast<real>();
  const matrix j=sum.cast<double>();
  if(!j.allFinite()) throw error("values","Nonfinite tensor");
  return j;
}
std::vector<double> tensor_basis::project(const matrix &j) const {
  if(!j.allFinite()) throw error("tensor","Nonfinite tensor");
  if(tensors.empty()) return {};
  using flat=Eigen::Matrix<double,9,1>;
  Eigen::Matrix<real,Eigen::Dynamic,Eigen::Dynamic> a(9,tensors.size());
  for(size_t i=0;i<tensors.size();++i)
    a.col(i)=Eigen::Map<const flat>(tensors[i].data()).cast<real>();
  const row rhs=Eigen::Map<const flat>(j.data()).cast<real>();
  Eigen::VectorXd v=a.colPivHouseholderQr().solve(rhs).cast<double>();
  return {v.data(),v.data()+v.size()};
}
std::vector<matrix> bond_orbit::evaluate(const std::vector<double> &values) const {
  const matrix j=basis.evaluate(values);
  std::vector<matrix> result;
  for(auto &m:members) result.push_back(m.transform(j));
  return result;
}
bond_orbit crystal::exchange(const bond &ref,spin_basis axes,tensor_form form) const {
  int a=ref.a,b=ref.b;
  check_site(a,sites.size()); check_site(b,sites.size());
  if(!ref.shift.tail(3-dimension).isZero() || ref.shift.cast<double>().cwiseAbs().maxCoeff()>1.e8)
    throw error("shift","Invalid bond translation");
  const bool pseudo=sites[a].pseudo||sites[b].pseudo;
  bond_orbit orbit;
  orbit.members.push_back({ref,matrix::Identity(),matrix::Identity()});
  std::vector<action> stabilizer;
  for(const auto &op:operations) {
    const auto &i=op.sites[a],&j=op.sites[b];
    bond link{i.site,j.site,shifts(op.w*ref.shift.cast<double>(),dimension)+j.shift-i.shift};
    int k=0;
    for(; k<int(orbit.members.size());++k) {
      const auto &x=orbit.members[k].link;
      if(same(link,x)||same(link,x.reversed())) break;
    }
    if(k==int(orbit.members.size())) orbit.members.push_back({link,op.spin[a],op.spin[b]});
    bool reversed=!same(link,orbit.members[k].link);
    orbit.member_index.push_back(k);
    orbit.reversed.push_back(reversed);
    if(!k) {
      stabilizer.push_back({op.spin[a],op.spin[b],reversed});
      // Interchanging the two factors in a Hermitian single-ion
      // anisotropy also fixes this link, even in the trivial group.
      if(a==b && ref.shift.isZero()) stabilizer.push_back({op.spin[a],op.spin[b],true});
    }
  }
  orbit.basis=project_basis(stabilizer,sites[a].time,sites[b].time,
                            pseudo?coordinates::cartesian:coordinates::exchange,"J");
  if(axes==spin_basis::local)
    orbit.basis=orbit.basis.components(form,sites[a].axes*spin_axes,sites[b].axes*spin_axes);
  else if(form!=tensor_form::standard) orbit.basis=orbit.basis.components(form);
  return orbit;
}
tensor_basis crystal::moment(int ref,spin_basis axes,tensor_form form) const {
  check_site(ref,sites.size());
  std::vector<action> stabilizer;
  for(const auto &op:operations) if(op.sites[ref].site==ref)
    stabilizer.push_back({axial(op.r),outer(spin_axes,op.spin[ref]),false});
  auto basis=project_basis(stabilizer,-matrix::Identity(),outer(spin_axes,sites[ref].time),
                           sites[ref].pseudo?coordinates::cartesian:coordinates::symmetric,"g");
  // Moment tensors here still have both indices in lab coordinates.
  // moments() applies spin_axes on the right only after evaluation.
  if(axes==spin_basis::local) return basis.components(form,sites[ref].axes,sites[ref].axes);
  if(form==tensor_form::standard) return basis;
  return basis.components(form,matrix::Identity(),spin_axes.transpose());
}
std::vector<matrix> crystal::moments(const std::vector<std::vector<double>> &values,
                                     spin_basis axes,tensor_form form) const {
  if(values.size()!=orbits.size()) throw error("moments","Supply one coefficient list per orbit");
  std::vector<matrix> out(sites.size());
  std::vector<bool> done(sites.size());
  for(int ref=0;ref<int(sites.size());++ref) if(!done[ref]) {
    const auto basis=moment(ref,axes,form);
    const auto &g=values[sites[ref].orbit];
    // A bare axial spin has the supplied axes exactly, including on
    // transported sites. No least-squares fit of the identity is needed.
    const bool bare=g.empty()&&!sites[ref].pseudo;
    matrix j=spin_axes;
    if(!bare) {
      const matrix lab=basis.evaluate(g.empty()?basis.project(matrix::Identity()):g);
      j=(lab.cast<real>()*spin_axes.cast<real>()).cast<double>();
    }
    for(const auto &op:operations) {
      int k=op.sites[ref].site;
      if(!done[k]) out[k]=bare?spin_axes:transport(axial(op.r),j.cast<real>(),op.spin[ref]).cast<double>();
      done[k]=true;
    }
  }
  return out;
}
}

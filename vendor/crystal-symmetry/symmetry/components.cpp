#include "detail.hpp"
#include <algorithm>
#include <complex>

namespace crystal_symmetry {
namespace {
using complex = std::complex<double>;
using detail::real;
using detail::wide_matrix;
using entries = Eigen::Matrix<real,9,1>;

// Spherical operators in terms of Cartesian ones. The right spin's order
// is conjugated, so the first entry of the coupling matrix multiplies S+ S-.
const Eigen::Matrix3cd &operators() {
  static const auto b=[] {
    Eigen::Matrix3cd m;
    m << 1.,complex(0,1),0., 1.,complex(0,-1),0., 0.,0.,1.;
    return m;
  }();
  return b;
}

entries components_of(const wide_matrix &j,bool ladder) {
  entries x;
  if(ladder) {
    x << j(2,2),(j(0,0)+j(1,1))/4,(j(0,1)-j(1,0))/4,
         (j(0,0)-j(1,1))/4,-(j(0,1)+j(1,0))/4,
         j(2,0)/2,-j(2,1)/2,j(0,2)/2,-j(1,2)/2;
  } else {
    x << j(0,0),j(1,1),j(2,2),j(0,1),j(0,2),j(1,2),j(1,0),j(2,0),j(2,1);
  }
  return x;
}
}

Eigen::Matrix3cd spherical(const matrix &j) {
  if(!j.allFinite()) throw error("tensor","Expected a finite Cartesian tensor");
  static const Eigen::Matrix3cd inverse=operators().adjoint()*vector(.5,.5,1.).asDiagonal();
  return inverse.transpose()*j.cast<complex>()*inverse.conjugate();
}

matrix cartesian(const Eigen::Matrix3cd &j) {
  const auto &b=operators();
  const Eigen::Matrix3cd out=b.transpose()*j*b.conjugate();
  if(!out.allFinite() || out.imag().cwiseAbs().maxCoeff()>1.e-12*out.real().cwiseAbs().maxCoeff())
    throw error("tensor","Spherical entries must represent a real Cartesian tensor");
  return out.real();
}

std::vector<double> tensor_basis::coefficients(const parameters &named) const {
  std::vector<double> values(labels.size());
  for(const auto &[name,value]:named) {
    const auto p=std::find(labels.begin(),labels.end(),name);
    if(p==labels.end()) throw error("coefficients","Unknown independent component "+name);
    if(!std::isfinite(value)) throw error("coefficients","Expected finite coefficients");
    values[p-labels.begin()]=value;
  }
  return values;
}

tensor_basis tensor_basis::components(tensor_form form,const matrix &left,const matrix &right) const {
  if(!detail::rotation(left)||!detail::rotation(right)||left.determinant()<0||right.determinant()<0)
    throw error("axes","Use right-handed orthonormal triads as rows");
  const bool ladder=form==tensor_form::spherical;
  const char *cart[]={"xx","yy","zz","xy","xz","yz","yx","zx","zy"};
  const char *pairs[]={"zz","+-","im_+-","++","im_++","z+","im_z+","+z","im_+z"};
  const int n=int(tensors.size());
  if(n>9) throw error("basis","Too many independent tensor components");

  // Reduce in measured coordinates, carrying the original tensors along.
  // This retains the stabilizer, endpoint reversals and time-reversal
  // constraints, independently of the choice of site frames.
  auto reduce=[&](bool strongest) {
    tensor_basis result;
    std::vector<wide_matrix> basis;
    std::vector<entries> rows;
    for(const auto &t:tensors) {
      basis.push_back(t.cast<real>());
      rows.push_back(components_of(detail::transport(left,basis.back(),right),ladder));
    }
    for(int i=0;i<n;++i) {
      real best=1.e-9;
      int pivot=-1,col=-1;
      for(int k=0;k<9;++k) {
        for(int j=i;j<n;++j) if(std::abs(rows[j][k])>best) {
          pivot=j; col=k; best=std::abs(rows[j][k]);
        }
        if(!strongest && col>=0) break;
      }
      if(col<0) throw error("basis","Dependent tensor components");
      result.labels.push_back(ladder?pairs[col]:cart[col]);
      std::swap(rows[i],rows[pivot]);
      std::swap(basis[i],basis[pivot]);
      const real value=rows[i][col];
      rows[i]/=value;
      basis[i]/=value;
      for(int j=0;j<n;++j) if(j!=i) {
        const real f=rows[j][col];
        rows[j]-=f*rows[i];
        basis[j]-=f*basis[i];
        rows[j][col]=0.;
      }
    }
    for(const auto &t:basis) result.tensors.push_back(t.cast<double>());
    return result;
  };
  // A slightly tilted triad can give a nearly forbidden entry first.
  // Prefer stronger components in that case to avoid large cancellations.
  auto result=reduce(false);
  for(const auto &t:result.tensors) if(t.cwiseAbs().maxCoeff()>1.e5) return reduce(true);
  return result;
}

tensor_basis exchange_basis(tensor_form form,const matrix &left,const matrix &right) {
  tensor_basis full;
  for(int i=0;i<3;++i) for(int j=0;j<3;++j) {
    matrix t=matrix::Zero();
    t(i,j)=1;
    full.tensors.push_back(t);
  }
  return full.components(form,left,right);
}
}

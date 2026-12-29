#pragma once
#include <crystal_symmetry/symmetry.hpp>
#include <Eigen/Geometry>
#include <Eigen/LU>
#include <cmath>

namespace crystal_symmetry::detail {
// Only the small, one-time construction uses these types. The catalogue,
// wire formats, explicit models and solver still expose binary64 arrays.
using real = long double;
using wide_matrix = Eigen::Matrix<real,3,3>;
using wide_vector = Eigen::Matrix<real,3,1>;
wide_matrix transport(const matrix &left,const wide_matrix &j,const matrix &right);

inline double clean(double x) {
  return std::abs(x-std::round(x)) < 1.e-10 ? std::round(x) : x;
}
inline vector wrap(vector v,int d) {
  for (int i=0;i<d;++i) { double x=clean(v[i]); v[i]=x-std::floor(x); }
  return v;
}
inline index shifts(const vector &v,int d) {
  if (!v.allFinite() || v.cwiseAbs().maxCoeff()>1.e9)
    throw error("shift","Position exceeds integer image range");
  index a=index::Zero();
  for(int i=0;i<d;++i) a[i]=int(std::round(v[i]));
  return a;
}
inline bool equivalent(const vector &a,const vector &b,int d) {
  return (a-b-shifts(a-b,d).cast<double>()).norm()<1.e-7;
}
inline bool preserves_translations(const matrix &w,int d,double tol) {
  for(int j=0;j<d;++j)
    if((w.col(j)-shifts(w.col(j),d).cast<double>()).norm()>tol) return false;
  return true;
}
inline bool rotation(const matrix &r) {
  return r.allFinite() && (r*r.transpose()-matrix::Identity()).norm()<1.e-8;
}
inline matrix axial(const matrix &r) { return r.determinant()<0 ? -r : r; }
inline matrix outer(const matrix &r,const matrix &x) {
  return transport(r,x.cast<real>(),r).cast<double>();
}
void assign_actions(crystal &c);
// Editor adapters share the same metric fit, candidate order and Hamiltonian
// checks as the public entry points. No editor state is stored in the library.
std::optional<crystal> fit_metric(const hamiltonian &,const group &,const matrix &,double,parameters &);
crystal recover_candidate(const hamiltonian &,const matrix &,double,int skip,parameters &);
std::vector<vector> lattice_vectors(const matrix &,int);
matrix chemical_lattice(const hamiltonian &,const matrix &,double);
orbit detect_axial(const hamiltonian &,const matrix &,double);
bool preserves_cluster(const hamiltonian &,const matrix &,double);
std::vector<int> declared_operations(const hamiltonian &,double);
// The web editor can ask for structured choices without parsing diagnostics.
struct doublet_ambiguity : error {
  std::map<int,std::vector<std::string>> choices;
  using error::error;
};
std::vector<member> input_order(const recovered_cell &,const supercell_data &);
std::vector<operation> supercell_operations(const crystal &,const matrix &,const std::vector<vector> &);
}

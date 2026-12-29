#pragma once
#include <Eigen/Core>
#include <map>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

// A model-building library. It requires no solver state or momentum grid.
// Direct vectors and local triads are rows. Operations act on columns.
namespace crystal_symmetry {
using vector = Eigen::Vector3d;
using index = Eigen::Vector3i;
using matrix = Eigen::Matrix3d;
using parameters = std::map<std::string,double>;

struct error : std::invalid_argument {
  std::string field;
  int item;
  error(std::string field, std::string message, int item=-1)
    : std::invalid_argument(message), field(field), item(item) {}
};
struct doublet {
  std::string key, label;
  bool kramers;
  vector parity;
  std::vector<matrix> operations, rotations;
};
struct wyckoff {
  int multiplicity;
  std::string letter, coordinates, site_symmetry, point_group;
  matrix linear, axes;
  vector constant;
  std::vector<doublet> doublets;
  vector representative(const vector &xyz) const { return linear*xyz+constant; }
};
struct group {
  int dimension, number, hall;
  std::string setting, hm, centering, system;
  matrix primitive;
  int centering_count;
  std::vector<std::string> parameters;
  std::vector<wyckoff> positions;
  const wyckoff &position(const std::string &letter) const;
};
const group &catalogue(int dimension, int number);

struct setting {
  matrix orientation = matrix::Identity();
  vector origin = vector::Zero();
  bool acute = false;
};
struct member {
  int site;
  index shift = index::Zero();
};
struct seed {
  std::string letter;
  vector xyz = vector::Zero();
  std::string doublet;
  std::optional<matrix> axes;
  std::vector<member> members;
};
struct site {
  int orbit;
  vector position;
  index offset;
  matrix axes = matrix::Identity();
  matrix time = -matrix::Identity();
  bool pseudo = false;
};
struct operation {
  matrix w, r;
  vector t;
  std::vector<member> sites;
  std::vector<matrix> spin;
};
struct bond {
  int a, b;
  index shift;
  bond reversed() const { return {b,a,-shift}; }
};
// Copy-major layout. Positions are fractional in the new cell. Each parent
// site plus translations[c] is wrapped by subtracting offsets[c*n + site]
// new lattice translations. phases[c][k] is q[k].translations[c] in cycles.
struct supercell_data {
  Eigen::Matrix3i transform;
  matrix vectors;
  std::vector<index> translations, offsets;
  std::vector<vector> positions;
  std::vector<bond> links;
  std::vector<std::vector<double>> phases;
};
// Supply primitive reciprocal q rows or, for empty q, integer direct rows.
supercell_data supercell(int dimension, const matrix &vectors,
  const std::vector<vector> &fractional_positions, const std::vector<bond> &links,
  const std::vector<vector> &q, const Eigen::Matrix3i &transform=Eigen::Matrix3i::Identity(),
  int max_cells=2147483647);

// Copy-major rotations of solver spins for a single ordering wave.
std::vector<matrix> spiral_rotations(const std::vector<std::vector<double>> &phases,
                                     const vector &axis);

enum class spin_basis { solver, local };
enum class tensor_form { standard, cartesian, spherical };
// Rows (+,-,z), columns (-,+,z), with S+ = Sx + i Sy.
Eigen::Matrix3cd spherical(const matrix &j);
matrix cartesian(const Eigen::Matrix3cd &j);
struct tensor_basis {
  std::vector<std::string> labels;
  std::vector<matrix> tensors;
  matrix evaluate(const std::vector<double> &values) const;
  std::vector<double> project(const matrix &tensor) const;
  std::vector<double> coefficients(const parameters &named) const;
  // Select independent entries of left * tensor * right.transpose().
  // The returned tensors still act in the original coordinates.
  tensor_basis components(tensor_form form, const matrix &left=matrix::Identity(),
                          const matrix &right=matrix::Identity()) const;
};
// All nine components, including antisymmetric exchange, without a crystal.
tensor_basis exchange_basis(tensor_form form=tensor_form::cartesian,
                            const matrix &left=matrix::Identity(),const matrix &right=matrix::Identity());
struct image {
  bond link;
  matrix left, right;
  // Apply the two orthogonal spin actions. A common action preserves
  // isotropic exchange exactly, including for non-Cartesian rotations.
  matrix transform(const matrix &j) const;
};
struct bond_orbit {
  tensor_basis basis;
  std::vector<image> members;
  std::vector<int> member_index;
  std::vector<bool> reversed;
  std::vector<matrix> evaluate(const std::vector<double> &values) const;
};
struct crystal {
  int dimension, number;
  matrix vectors, conventional, from_conventional, spin_axes;
  setting frame;
  std::vector<operation> operations;
  std::vector<site> sites;
  std::vector<seed> orbits;
  crystal(int dimension, int number, const parameters &params={}, const setting &frame={},
          const matrix &spin_axes=matrix::Identity());
  const group &info() const { return catalogue(dimension,number); }
  std::vector<site> expand(const seed &orbit) const;
  void set_orbits(const std::vector<seed> &seeds);
  bond_orbit exchange(const bond &ref,spin_basis axes=spin_basis::solver,
                      tensor_form form=tensor_form::standard) const;
  tensor_basis moment(int ref,spin_basis axes=spin_basis::solver,
                      tensor_form form=tensor_form::standard) const;
  // Return the full site frames mapping solver spin components to lab moments.
  std::vector<matrix> moments(const std::vector<std::vector<double>> &coefficients,
                              spin_basis axes=spin_basis::solver,
                              tensor_form form=tensor_form::standard) const;
  std::vector<seed> identify(const std::vector<vector> &positions) const;
};

struct interaction { bond link; matrix tensor; };
struct hamiltonian {
  int dimension;
  matrix vectors;
  std::vector<vector> positions;
  std::vector<matrix> frames;
  std::vector<vector> fields, order;
  // Directed exchanges, including reverse edges. Repeated entries add.
  std::vector<interaction> exchanges;
  std::vector<matrix> time;
  std::vector<operation> declared;
  void add_exchange(const bond &link,const matrix &j);
};
// One actual space-group operation. The flags describe this translation.
struct site_mapping {
  matrix rotation;
  vector translation;
  std::vector<member> sites;
  std::vector<matrix> spin;
  bool fixed, opposite;
};
struct mapping : site_mapping {
  // detect prefers a fixed mapping. A different translation of
  // the same rotation may reverse the order instead.
  std::optional<site_mapping> opposite_mapping;
};
struct orbit {
  std::vector<mapping> operations;
  std::vector<int> representatives;
  std::vector<vector> translations;
  matrix chemical_vectors;
  bool zero_field;
};
// All unitary operations of the supplied translation lattice leaving
// primitive q invariant modulo reciprocal periods. Includes translations.
std::vector<mapping> little_group(const hamiltonian &model,const vector &q,double tolerance=1.e-7);
// Fixed unitary operations of the prepared order on this finite grid.
// Keys are rows, k' = k * action modulo grid. For source site i, the
// image is sites[i] + offsets[i]. The Cartesian moment rotation is axial.
inline constexpr double reuse_tolerance=2.e-12;
struct reuse_operation {
  Eigen::Matrix3i action;
  matrix rotation;
  std::vector<int> sites;
  std::vector<index> offsets;
  std::vector<matrix> spin;
};
struct reuse_rows {
  std::vector<int> source,transform;
};
std::vector<reuse_operation> reuse_operations(const hamiltonian &model,const index &grid);
// Pass the operations above for this grid. Restrict their original indices
// after any solver-specific checks. Direct rows have transform = -1.
reuse_rows map_reuse(const index &grid,const std::vector<index> &keys,
                     const std::vector<reuse_operation> &operations,
                     const std::optional<std::vector<int>> &allowed=std::nullopt);

orbit detect(const hamiltonian &model,double tolerance=1.e-7);
// Earlier spelling retained for existing clients.
orbit domain_orbit(const hamiltonian &model,double tolerance=1.e-7);
bool preserves(const hamiltonian &model,const matrix &rotation,double tolerance=1.e-7);
// Each original site is parent.sites[site] + shift, in primitive units.
// The input direct vectors equal transform * parent.vectors.
struct recovered_cell {
  crystal parent;
  Eigen::Matrix3i transform;
  std::vector<member> sites;
  hamiltonian primitive;
  // Keep the parent spin and time-reversal actions in the input cell.
  orbit detect(hamiltonian input,double tolerance=1.e-7) const;
  // A newly appended orbit gets the generic copy-major ordering after the
  // original sites. Existing site indices and offsets remain fixed.
  void append(const crystal &updated);
  // Lift directed parent bonds to the original site order and image convention.
  std::vector<bond> expand(const std::vector<bond> &links) const;
};
recovered_cell recover_parent(const hamiltonian &model,const matrix &spin_axes=matrix::Identity(),
                              double tolerance=1.e-8);
// Constraints refer to original input sites. One label fixes its whole
// crystallographic orbit. An empty label explicitly means an axial spin.
struct doublet_search {
  std::map<int,std::string> sites;
  std::optional<bool> kramers;
  bool use_declared = true;
};
// Find the unique assignment in the catalogue gauge, or report the
// surviving choices. A supplied crystal fixes the setting and site axes.
recovered_cell recover_doublets(const hamiltonian &model,const doublet_search &options={},
                                 const matrix &spin_axes=matrix::Identity(),double tolerance=1.e-8,
                                 const crystal *geometry=nullptr);
crystal recover(const hamiltonian &model,const matrix &spin_axes=matrix::Identity(),
                double tolerance=1.e-8);
}

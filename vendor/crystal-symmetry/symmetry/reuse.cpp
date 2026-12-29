#include "detail.hpp"
#include <algorithm>
#include <array>
#include <cstdint>
#include <limits>
#include <numeric>
#include <set>
#include <unordered_map>

namespace crystal_symmetry {
namespace {
using integer = std::int64_t;
using key = std::array<int,3>;
struct key_hash {
  std::size_t operator()(const key &k) const {
    return (std::size_t(k[0])*1000003u+k[1])*1000003u+k[2];
  }
};

void check_grid(const index &grid) {
  if(grid.minCoeff()<1) throw error("grid","Expected positive grid lengths");
}

// w acts on direct fractional columns. A reciprocal grid index row
// therefore transforms by L^-1 w^-1 L. Require an integer action on
// every generator, even if only one line of points was requested.
std::optional<Eigen::Matrix3i> grid_action(matrix w,int d,const index &grid) {
  for(int j=d;j<3;++j) w.col(j)=vector::Unit(j);
  w=w.array().round().matrix();
  const matrix inverse=w.inverse().array().round().matrix();
  constexpr double limit=1<<30;
  if(!inverse.allFinite() || w.cwiseAbs().maxCoeff()>limit ||
     inverse.cwiseAbs().maxCoeff()>limit) return {};
  // Bounds above keep all three-term dot products within signed 64 bits.
  if(w.cast<integer>()*inverse.cast<integer>()!=Eigen::Matrix<integer,3,3>::Identity()) return {};
  Eigen::Matrix3i action;
  for(int i=0;i<3;++i) for(int j=0;j<3;++j) {
    const integer n=integer(inverse(i,j))*grid[j];
    if(n%grid[i]) return {};
    action(i,j)=int((n/grid[i]%grid[j]+grid[j])%grid[j]);
  }
  return action;
}
}

std::vector<reuse_operation> reuse_operations(const hamiltonian &h,const index &grid) {
  check_grid(grid);
  if(h.order.empty()) throw error("order","Symmetry reuse requires a prepared order");
  // little_group also checks the metric, periodic generators, site frames,
  // fields, relative bond tensors and each translated endpoint.
  auto matches=little_group(h,vector::Zero(),reuse_tolerance);
  if((grid.tail(3-h.dimension).array()!=1).any())
    throw error("grid","Inactive grid lengths must be one");
  const matrix a=h.vectors.transpose(),inv=a.inverse();
  const Eigen::Matrix3i identity=(grid.array()>1).cast<int>().matrix().asDiagonal();
  std::vector<reuse_operation> out;
  for(auto &m:matches) {
    if(!m.fixed || (m.rotation*m.rotation.transpose()-matrix::Identity()).norm()>reuse_tolerance)
      continue;
    auto action=grid_action(inv*m.rotation*a,h.dimension,grid);
    if(!action || *action==identity) continue;
    reuse_operation op{*action,detail::axial(m.rotation),{}, {},std::move(m.spin)};
    std::vector<bool> seen(h.positions.size());
    for(const auto &s:m.sites) {
      if(seen[s.site]) break;
      seen[s.site]=true;
      op.sites.push_back(s.site);
      op.offsets.push_back(s.shift);
    }
    // Keep alternative translations until the caller's quartic postcheck.
    if(op.sites.size()==h.positions.size()) out.push_back(std::move(op));
  }
  return out;
}

reuse_rows map_reuse(const index &grid,const std::vector<index> &keys,
                     const std::vector<reuse_operation> &ops,
                     const std::optional<std::vector<int>> &allowed) {
  check_grid(grid);
  if(keys.size()>std::numeric_limits<int>::max() || ops.size()>std::numeric_limits<int>::max())
    throw error("keys","Too many rows or operations");
  std::vector<bool> use(ops.size(),!allowed);
  if(allowed) for(int j:*allowed) {
    if(j<0 || j>=int(ops.size())) throw error("allowed","Invalid operation index",j);
    use[j]=true;
  }
  const int n=int(keys.size());
  reuse_rows rows;
  rows.source.resize(n);
  std::iota(rows.source.begin(),rows.source.end(),0);
  rows.transform.assign(n,-1);
  std::unordered_map<key,int,key_hash> lookup;
  lookup.reserve(n);
  for(int i=0;i<n;++i) {
    const auto &k=keys[i];
    if(k.minCoeff()<0 || (k.array()>=grid.array()).any())
      throw error("keys","Expected canonical grid indices",i);
    if(!lookup.emplace(key{k[0],k[1],k[2]},i).second)
      throw error("keys","Expected distinct solver keys",i);
  }
  // Only search requested keys. Prefer earliest source, then first action.
  std::set<std::array<int,9>> seen;
  for(int j=0;j<int(ops.size());++j) if(use[j]) {
    const auto &action=ops[j].action;
    std::array<int,9> signature;
    std::copy_n(action.data(),9,signature.begin());
    if(!seen.insert(signature).second) continue;
    for(int col=0;col<3;++col)
      if(action.col(col).minCoeff()<0 || action.col(col).maxCoeff()>=grid[col])
        throw error("operations","Invalid grid action",j);
    for(int i=0;i<n;++i) {
      key image;
      for(int col=0;col<3;++col) {
        integer value=0;
        for(int row=0;row<3;++row)
          value=(value+integer(keys[i][row])*action(row,col))%grid[col];
        image[col]=int(value);
      }
      auto it=lookup.find(image);
      if(it!=lookup.end() && rows.source[it->second]>i) {
        rows.source[it->second]=i;
        rows.transform[it->second]=j;
      }
    }
  }
  // Accepted actions need not be closed. Never infer a composed symmetry.
  // Descending order keeps every earlier source unchanged during the check.
  for(int i=n-1;i>=0;--i) {
    const int source=rows.source[i];
    if(rows.source[source]!=source) {
      rows.source[i]=i;
      rows.transform[i]=-1;
    }
  }
  return rows;
}
}

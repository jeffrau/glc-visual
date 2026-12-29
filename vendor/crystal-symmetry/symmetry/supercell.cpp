#include "detail.hpp"
#include <algorithm>
#include <array>
#include <limits>
#include <climits>
#include <cstdint>
#include <numeric>

namespace crystal_symmetry {
namespace {
using integer = std::int64_t;
using wide = __int128_t;
using row = std::array<wide,3>;
using lattice = std::array<row,3>;

int mod(wide x,int n) {
  int y=int(x%n);
  return y<0 ? y+n : y;
}
int checked(wide x) {
  if(x < -INT_MAX || x > INT_MAX) throw error("transform","Supercell translation exceeds integer range");
  return int(x);
}
int period(double x,int limit) {
  // Convergents of x modulo one. Do not approximate an incommensurate
  // input by rounding it to the nearest point of a chosen grid.
  x=std::abs(x-std::round(x));
  double r=x;
  integer prev=0,n=1;
  while(std::abs(n*x-std::round(n*x))>1.e-9) {
    if(r==0 || 1/r>double(limit)+1) throw error("q","Supply a commensurate q within max_cells");
    r=1/r;
    integer next=prev+integer(r)*n;
    if(next>limit || double(next)*next*std::numeric_limits<double>::epsilon()>=.25)
      throw error("q","Cannot resolve a commensurate period within max_cells and input precision");
    prev=n; n=next; r-=std::floor(r);
  }
  return int(n);
}

void subtract(row &a,wide k,const row &b) {
  for(int j=0;j<3;++j) {
    wide product;
    if(__builtin_mul_overflow(k,b[j],&product) || __builtin_sub_overflow(a[j],product,&a[j]))
      throw error("transform","Ill-conditioned integer transform");
  }
}

// Put the rows in lower triangular Hermite form using integer row
// operations only. The box of diagonal periods gives the quotient reps.
void triangularize(lattice &a) {
  for(int c=2;c>=0;--c) {
    for(int i=0;i<c;++i) while(a[i][c]) {
      const wide k=a[c][c]/a[i][c];
      subtract(a[c],k,a[i]);
      std::swap(a[c],a[i]);
    }
    if(!a[c][c]) throw error("transform","Singular supercell transform");
    if(a[c][c]<0) for(auto &x:a[c]) x=-x;
    for(int i=c+1;i<3;++i) {
      wide k=a[i][c]/a[c][c]-(a[i][c]%a[c][c]<0);
      subtract(a[i],k,a[c]);
    }
  }
}

void shorten(Eigen::Matrix3i &a,const matrix &v,int d) {
  bool changed;
  do {
    changed=false;
    for(int i=0;i<d;++i) for(int j=0;j<d;++j) if(i!=j) {
      const vector u=v.transpose()*a.row(i).cast<double>().transpose();
      const vector w=v.transpose()*a.row(j).cast<double>().transpose();
      double k=std::round(u.dot(w)/w.squaredNorm());
      if((u-k*w).norm()<u.norm()*(1-1.e-10)) {
        if(std::abs(k)>2.*INT_MAX) throw error("vectors","Ill-conditioned lattice");
        for(int l=0;l<d;++l) a(i,l)=checked(a(i,l)-wide(k)*a(j,l));
        changed=true;
      }
    }
  } while(changed);
}
}

std::vector<matrix> spiral_rotations(const std::vector<std::vector<double>> &phases,
                                     const vector &axis) {
  using namespace detail;
  const wide_vector direction=axis.cast<real>();
  const real length=direction.stableNorm();
  if(!axis.allFinite() || !(length>0) || !std::isfinite(length))
    throw error("axis","Choose a finite nonzero rotation axis");
  const wide_vector u=direction/length;
  wide_matrix cross;
  cross << 0,-u.z(),u.y(),u.z(),0,-u.x(),-u.y(),u.x(),0;
  const wide_matrix parallel=u*u.transpose();
  std::vector<matrix> rotations;
  rotations.reserve(phases.size());
  for(const auto &p:phases) {
    if(p.size()!=1 || !std::isfinite(p[0]) || p[0]<0 || p[0]>=1)
      throw error("phases","A spiral needs one phase per copy in [0,1)");
    // The supercell returns rational phases in cycles. Quarter turns,
    // thirds and sixths have known components. Use the identities only
    // for an exact match to the corresponding binary64 fraction.
    const int k=int(std::round(12*p[0]));
    real c,s;
    if(p[0]==k/12.) {
      const real h=std::sqrt(3.L)/2;
      const real sine[]={0,.5L,h,1,h,.5L,0,-.5L,-h,-1,-h,-.5L};
      c=sine[(k+3)%12];
      s=sine[k];
    } else {
      const real angle=2*std::acos(-1.L)*(p[0]>.5?p[0]-1:p[0]);
      c=std::cos(angle);
      s=std::sin(angle);
    }
    rotations.push_back((c*wide_matrix::Identity()+(1-c)*parallel+s*cross).cast<double>());
  }
  return rotations;
}

supercell_data supercell(int d,const matrix &v,const std::vector<vector> &positions,
                         const std::vector<bond> &links,const std::vector<vector> &q,
                         const Eigen::Matrix3i &transform,int max_cells) {
  if(d<1 || d>3 || !v.allFinite() || !v.fullPivLu().isInvertible())
    throw error("vectors","Expected one to three independent lattice vectors");
  if(max_cells<1 || positions.size()>INT_MAX || links.size()>INT_MAX)
    throw error("max_cells","Invalid supercell size");
  const int ns=int(positions.size());
  for(int i=0;i<ns;++i) if(!positions[i].allFinite())
    throw error("positions","Expected finite fractional positions",i);
  for(int i=0;i<int(links.size());++i) {
    const auto &b=links[i];
    if(b.a<0||b.a>=ns||b.b<0||b.b>=ns||!b.shift.tail(3-d).isZero())
      throw error("links","Invalid bond endpoint or inactive translation",i);
  }
  if(!q.empty() && !transform.isIdentity()) throw error("q","Choose either q or a transform");
  lattice a{};
  for(int i=0;i<3;++i) for(int j=0;j<3;++j) {
    if((i>=d||j>=d) && transform(i,j)!=(i==j))
      throw error("transform","Leave inactive axes unchanged");
    a[i][j]=transform(i,j);
  }
  const auto limit=std::min(max_cells,INT_MAX/std::max({ns,int(links.size()),1}));
  auto size=[&] {
    wide n=1;
    for(int i=0;i<3;++i) {
      n*=a[i][i];
      if(n>limit) throw error("max_cells","Supercell exceeds max_cells or the index range");
    }
    return int(n);
  };
  triangularize(a);
  int n=size();
  std::vector<std::pair<index,int>> waves;
  for(const auto &k:q) {
    if(!k.allFinite() || !k.tail(3-d).isZero(1.e-10))
      throw error("q","Expected finite primitive wavevectors along periodic axes");
    int den=1;
    for(double x:k) {
      integer l=std::lcm(integer(den),integer(period(x,limit)));
      if(l>limit) throw error("q","Ordering period exceeds max_cells");
      den=int(l);
    }
    index p;
    for(int j=0;j<3;++j) {
      const double x=(k[j]-std::round(k[j]))*den;
      if(std::abs(x-std::round(x))>1.e-8) throw error("q","Inconsistent commensurate period");
      p[j]=int(std::round(x));
    }
    waves.emplace_back(p,den);
    // Intersect the translation lattice with the kernel of one phase
    // character. Euclidean row operations leave only one constrained row.
    row r{};
    for(int i=0;i<3;++i) for(int j=0;j<3;++j) r[i]+=a[i][j]*p[j];
    for(auto &x:r) x=mod(x,den);
    for(int i=1;i<3;++i) while(r[i]) {
      const wide t=r[0]/r[i];
      r[0]%=r[i]; std::swap(r[0],r[i]);
      subtract(a[0],t,a[i]);
      std::swap(a[0],a[i]);
    }
    const int factor=den/std::gcd(int(r[0]),den);
    if(n>limit/factor) throw error("max_cells","Common magnetic cell exceeds max_cells");
    for(auto &x:a[0]) x*=factor;
    triangularize(a);
    n=size();
  }

  supercell_data out;
  out.transform=transform;
  if(!q.empty()) {
    for(int i=0;i<3;++i) for(int j=0;j<3;++j) out.transform(i,j)=checked(a[i][j]);
    shorten(out.transform,v,d);
  }
  out.vectors=out.transform.cast<double>()*v;
  // Columns of the inverse transpose, with the common denominator det.
  lattice adj{};
  for(int i=0;i<3;++i) for(int j=0;j<3;++j) {
    auto t=[&](int x,int y)->wide {return out.transform((i+x)%3,(j+y)%3);};
    adj[i][j]=t(1,1)*t(2,2)-t(1,2)*t(2,1);
  }
  wide det=0;
  for(int j=0;j<3;++j) det+=out.transform(0,j)*adj[0][j];
  if(det!=n && det!=-n) throw error("transform","Inconsistent integer transform");
  matrix inv;
  for(int i=0;i<3;++i) for(int j=0;j<3;++j) inv(i,j)=double(adj[i][j])/double(det);
  auto phase=[](const index &t,const std::pair<index,int> &wave) {
    wide sum=0;
    for(int j=0;j<3;++j) sum+=wide(t[j])*wave.first[j];
    return mod(sum,wave.second);
  };
  out.translations.resize(n);
  for(int c=0;c<n;++c) {
    int m=c;
    index t;
    for(int i=0;i<3;++i) { t[i]=m%int(a[i][i]); m/=int(a[i][i]); }
    out.translations[waves.size()==1 ? phase(t,waves[0]) : c]=t;
  }
  out.positions.reserve(n*ns);
  out.offsets.reserve(n*ns);
  for(const auto &t:out.translations) {
    auto &phases=out.phases.emplace_back();
    for(const auto &w:waves) phases.push_back(double(phase(t,w))/w.second);
    for(const auto &p:positions) {
      const vector x=inv*(p+t.cast<double>()),wrapped=detail::wrap(x,d);
      out.positions.push_back(wrapped);
      out.offsets.push_back(detail::shifts(x-wrapped,d));
    }
  }
  out.links.reserve(n*links.size());
  for(int c=0;c<n;++c) for(const auto &b:links) {
    row t{};
    for(int i=0;i<3;++i) t[i]=wide(out.translations[c][i])+b.shift[i];
    index rep;
    int target=0;
    for(int i=2;i>=0;--i) {
      rep[i]=mod(t[i],int(a[i][i]));
      target=target*int(a[i][i])+rep[i];
      wide count=(t[i]-rep[i])/a[i][i];
      for(int j=0;j<i;++j) t[j]-=count*a[i][j];
    }
    if(waves.size()==1) target=phase(rep,waves[0]);
    bond image{c*ns+b.a,target*ns+b.b,{}};
    for(int i=0;i<3;++i) {
      wide sum=0;
      for(int j=0;j<3;++j) sum+=adj[i][j]*(wide(out.translations[c][j])+b.shift[j]-rep[j]);
      if(sum%det) throw error("links","Nonintegral image shift");
      image.shift[i]=checked(sum/det+out.offsets[image.b][i]-out.offsets[image.a][i]);
    }
    out.links.push_back(image);
  }
  return out;
}
}

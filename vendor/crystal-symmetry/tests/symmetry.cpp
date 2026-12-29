#include <swim/symmetry.hpp>
#include <Eigen/Geometry>
#include <iostream>
using namespace swim::symmetry;
void check(bool ok) { if(!ok) throw std::runtime_error("Symmetry check failed"); }
void check_components(const crystal &c) {
  const int j=c.sites.size()>1 ? 1 : 0;
  const bond ref{0,j,{1,0,0}};
  const auto original=c.exchange(ref);
  const auto g=c.moment(0);
  for(auto form:{tensor_form::cartesian,tensor_form::spherical}) {
    const auto b=c.exchange(ref,spin_basis::local,form);
    const auto m=c.moment(0,spin_basis::local,form);
    check(b.basis.labels.size()==original.basis.labels.size());
    check(m.labels.size()==g.labels.size());
    for(const auto &t:original.basis.tensors)
      check(b.basis.evaluate(b.basis.project(t)).isApprox(t,1.e-10));
    for(const auto &t:g.tensors)
      check(m.evaluate(m.project(t)).isApprox(t,1.e-10));
  }
}
void check_translated_order() {
  // Reflection flips axial z. On an up-up-down chain only the second
  // translation realizes the reversed pattern, and none preserves it.
  hamiltonian h{1,matrix::Identity(),{{0,0,0},{1./3,0,0},{2./3,0,0}},
                std::vector<matrix>(3,matrix::Identity()),{},{{0,0,1},{0,0,1},{0,0,-1}}};
  const auto d=domain_orbit(h);
  bool found=false;
  for(const auto &op:d.operations) if(op.rotation.isApprox(vector(-1,1,1).asDiagonal().toDenseMatrix())) {
    found=true;
    check(!op.fixed && op.opposite && op.opposite_mapping.has_value());
    check(op.translation.isApprox(vector(1./3,0,0)));
    for(int i=0;i<3;++i) {
      const auto &j=op.sites[i];
      check((op.spin[i]*h.order[i]+h.order[j.site]).norm()<1.e-12);
      check((op.rotation*h.positions[i]+op.translation-h.positions[j.site]-j.shift.cast<double>()).norm()<1.e-12);
    }
  }
  check(found);
}
void check_transport() {
  const matrix a=Eigen::AngleAxisd(.49,vector(1,2,3).normalized()).toRotationMatrix();
  const matrix b=Eigen::AngleAxisd(-.63,vector(2,1,4).normalized()).toRotationMatrix();
  const image same{{},a,a},different{{},a,b};
  for(double scale:{1.,-3.7,1.e-25}) {
    const matrix j=scale*matrix::Identity();
    check(same.transform(j)==j);
    check(different.transform(j).isApprox(a*j*b.transpose(),1.e-15));
  }
  // A term far smaller than the common diagonal must survive. A tolerance
  // test for Heisenberg exchange would discard it.
  matrix j=matrix::Identity();
  j(0,1)=1.e-25;
  j(1,0)=-j(0,1);
  const matrix dm=same.transform(j)-matrix::Identity();
  check(dm==-dm.transpose());
  check(dm.isApprox(a*(j-matrix::Identity())*a.transpose(),1.e-15));
  j=matrix::Identity();
  j(0,0)=std::nextafter(1.,2.);
  const double xy=a(0,0)*a(1,0)*(j(0,0)-1);
  check(std::abs(same.transform(j)(0,1)-xy)<1.e-15*std::abs(xy));
  // No rounding a nearly commensurate input phase to an exact half turn.
  const auto r=spiral_rotations({{.5},{std::nextafter(.5,1.)}},vector::UnitZ());
  check(r[0](1,0)==0 && r[1](1,0)<0);
}

void check_recovery() {
  hamiltonian h{2,matrix::Identity(),{{0.,0.,.23},{.5,-1.5,.23}},
                {matrix::Identity(),matrix::Identity()}};
  h.vectors.row(0)=vector(2,3,0);
  h.add_exchange({0,1,{0,0,0}},-matrix::Identity());
  h.add_exchange({1,0,{1,-3,0}},-matrix::Identity());
  for(int i:{0,1}) h.add_exchange({i,i,{0,1,0}},-matrix::Identity());
  auto found=detect(h);
  check(found.operations.size()==16 && found.translations.size()==2);
  auto recovered=recover_parent(h);
  check(recovered.parent.number==61 && recovered.parent.sites.size()==1);
  check(recovered.primitive.exchanges.size()==4);
  check((recovered.transform.cast<double>()*recovered.parent.vectors).isApprox(h.vectors));
  std::vector<bond> links;
  for(auto &j:recovered.primitive.exchanges) links.push_back(j.link);
  auto expanded=recovered.expand(links);
  check(expanded.size()==h.exchanges.size());
  for(auto &j:h.exchanges) {
    int n=0;
    for(auto &k:expanded)
      if(k.a==j.link.a && k.b==j.link.b && k.shift==j.link.shift) ++n;
    check(n==1);
  }
}

// Fix just the setting, then force each catalogue choice on its own
// allowed tensors. This also exercises doublets with a zero magnetic g.
void check_assignment(const crystal &c,const std::string &key) {
  auto values=[](const tensor_basis &basis) {
    std::vector<double> v;
    for(size_t i=0;i<basis.tensors.size();++i) v.push_back(.73/(1.+i));
    return v;
  };
  hamiltonian h{c.dimension,c.vectors};
  h.frames=c.moments({values(c.moment(0))});
  for(auto &v:c.sites) h.positions.push_back(v.position);
  const auto b=c.exchange({0,int(c.sites.size())-1,{1,0,0}});
  auto tensors=b.evaluate(values(b.basis));
  for(size_t i=0;i<tensors.size();++i) h.add_exchange(b.members[i].link,tensors[i]);
  doublet_search options;
  options.use_declared=false;
  options.sites[0]=key;
  auto fit=recover_doublets(h,options,c.spin_axes,1.e-8,&c);
  check(fit.parent.orbits[0].doublet==key);
}
void check_doublet_search() {
  crystal c(3,227);
  seed s{"d"};
  s.doublet="Eg";
  c.set_orbits({s});
  const auto local=spin_basis::local;
  hamiltonian h{3,c.vectors};
  h.frames=c.moments({c.moment(0,local).coefficients({{"zz",4.}})},local);
  for(auto &v:c.sites) h.positions.push_back(v.position);
  auto b=c.exchange({0,1,{0,0,0}},local);
  auto tensors=b.evaluate(b.basis.coefficients({{"zz",-.1}}));
  for(size_t i=0;i<tensors.size();++i) h.add_exchange(b.members[i].link,tensors[i]);
  bool ambiguous=false;
  try { recover_doublets(h); }
  catch(const error &e) {
    ambiguous=e.field=="doublets" && std::string(e.what()).find("G4g  G5g+G6g  Eg")!=std::string::npos;
  }
  check(ambiguous);
  doublet_search options;
  options.sites[2]="G5g+G6g";
  auto fit=recover_doublets(h,options);
  check(fit.parent.orbits[0].doublet=="G5g+G6g");
  check(fit.detect(h).operations.size()==48);
  options.sites.clear();
  options.kramers=false;
  check(recover_doublets(h,options).parent.orbits[0].doublet=="Eg");
  check(recover_doublets(h,{},matrix::Identity(),1.e-8,&c).parent.orbits[0].doublet=="Eg");
}

void check_reuse() {
  hamiltonian h{2,matrix::Identity(),{{0,0,0}},{matrix::Identity()},{},{{0,0,1}}};
  h.add_exchange({0,0,{1,0,0}},-matrix::Identity());
  h.add_exchange({0,0,{0,1,0}},-matrix::Identity());
  const swim::symmetry::index grid(8,8,1);
  const std::vector<swim::symmetry::index> keys{{1,0,0},{0,1,0},{7,0,0},{0,7,0}};
  auto ops=reuse_operations(h,grid);
  auto all=map_reuse(grid,keys,ops);
  check(all.source==std::vector<int>({0,0,0,0}) && all.transform.front()==-1);
  // Only the positive quarter turn passed the solver's postcheck. The
  // second and third images require composition, so solve them directly.
  int j=all.transform[1];
  auto partial=map_reuse(grid,keys,ops,std::vector<int>{j});
  check(partial.source==std::vector<int>({0,0,2,3}));
  check(partial.transform==std::vector<int>({-1,j,-1,-1}));
  // Anisotropic periods exclude axis exchange, even for a commensurate
  // source-target pair whose own wave vectors admit a quarter turn.
  const swim::symmetry::index rectangular(4,8,1);
  auto less=reuse_operations(h,rectangular);
  check(map_reuse(rectangular,{{1,0,0},{0,2,0}},less).source[1]==1);
  // The same restriction arises for unequal couplings, an in-plane
  // field or a perturbed order, well inside the domain editor tolerance.
  auto independent=[&](const hamiltonian &model) {
    auto choices=reuse_operations(model,grid);
    check(map_reuse(grid,keys,choices).source[1]==1);
  };
  auto changed=h;
  changed.fields={{1.e-9,0,1}};
  independent(changed);
  changed=h;
  changed.order={{1.e-9,0,1}};
  independent(changed);
  changed=h;
  changed.frames[0](0,0)+=1.e-9;
  independent(changed);
  changed=h;
  for(auto &e:changed.exchanges)
    if(e.link.shift.y()!=0) e.tensor(0,0)+=1.e-9;
  independent(changed);
  // A sparse plan must not allocate the full grid or overflow k*action.
  const swim::symmetry::index large(1000000007,1,1);
  h.dimension=1;
  h.exchanges.resize(2);
  check(map_reuse(large,{{1000000005,0,0},{2,0,0}},reuse_operations(h,large)).source[1]==0);
}

int main() {
  check_reuse();
  check_doublet_search();
  check_recovery();
  check_transport();
  check_translated_order();
  const auto sc=supercell(2,matrix::Identity(),{{0,0,2}},{{0,0,{1,0,0}}},{{.5,.5,0}});
  check(sc.links.size()==2 && sc.translations.size()==2 && sc.transform.determinant()==2);
  check(sc.links[0].b==1 && sc.positions[1].z()==2 && sc.phases[1][0]==.5);
  try {
    supercell(3,matrix::Identity(),{},{},{{.5,0,0},{0,.5,0}},Eigen::Matrix3i::Identity(),3);
    check(false);
  } catch(const error &e) {check(e.field=="max_cells");}
  int count=0,states=0;
  for(int d:{2,3}) for(int n=1;n<=(d==2?80:230);++n) {
    crystal c(d,n);
    for(const auto &op:c.operations) {
      check(op.w==op.w.array().round().matrix());
      check(std::abs(op.w.determinant())==1.);
      check((op.r.transpose()*op.r-matrix::Identity()).norm()<1.e-14);
    }
    for(const auto &w:c.info().positions) {
      try {
        seed s{w.letter,vector(.1234987,.234101,-.354871)};
        c.set_orbits({s});
        check(int(c.sites.size())*c.info().centering_count==w.multiplicity);
        std::vector<vector> positions;
        for(auto &v:c.sites) positions.push_back(v.position);
        auto ids=c.identify(positions);
        check(ids.size()==1 && ids.front().letter==w.letter);
        check_components(c);
        ++count;
        for(const auto &t:w.doublets) {
          check(!t.key.empty() && t.key==t.label);
          check(t.key.find_first_not_of("GE0123456789gu+'")==std::string::npos);
          s.doublet=t.key;
          c.set_orbits({s});
          check_components(c);
          check_assignment(c,t.key);
          for(auto &op:c.operations) for(auto &r:op.spin)
            check((r*r.transpose()-matrix::Identity()).norm()<1.e-8 && r.determinant()>0);
          ++states;
        }
      } catch(const std::exception &e) {
        std::cerr << d << " " << n << " " << w.letter << " " << e.what() << std::endl;
        return 1;
      }
    }
  }
  check(count==2208);
  check(states==3406);
  matrix t;
  t << 1,2,3,4,5,6,7,8,9;
  check(cartesian(spherical(t))==t);
  const auto all=exchange_basis(tensor_form::spherical);
  check(all.evaluate(all.coefficients({{"zz",9},{"+-",1.5},{"im_+-",-.5},
    {"++",-1},{"im_++",-1.5},{"z+",3.5},{"im_z+",-4},{"+z",1.5},{"im_+z",-3}}))==t);
  crystal c(3,227);
  c.set_orbits({{"d"}});
  auto j=c.exchange({0,1,{0,0,0}});
  check(j.members.size()==12 && j.basis.tensors.size()==4);
  check(c.moment(0).tensors.size()==2);
  auto values=j.evaluate({.18,-.02,.003,.5});
  auto frames=c.moments({{3.,.21}});
  hamiltonian model{3,c.vectors,{},frames};
  for(auto &v:c.sites) model.positions.push_back(v.position);
  for(size_t i=0;i<values.size();++i) model.add_exchange(j.members[i].link,values[i]);
  check(domain_orbit(model).operations.size()==48);
  check(recover(model).operations.size()==48);
  auto reverse=c.exchange(j.members[0].link.reversed());
  check(reverse.basis.evaluate(reverse.basis.project(values[0].transpose())).isApprox(values[0].transpose()));
  model.exchanges[0].tensor(0,0)+=1.e-5;
  check(domain_orbit(model).operations.size()<48);
  check(recover(model).operations.size()<48);
  crystal layer(2,80);
  layer.set_orbits({{"b"}});
  check(layer.sites.size()==2);
  check(layer.exchange({0,1,{0,0,0}}).basis.tensors.size()==3);

  std::cout << count << " positions, " << states << " doublets checked\n";
}

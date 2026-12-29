#include <pybind11/pybind11.h>
#include <pybind11/eigen.h>
#include <pybind11/complex.h>
#include <pybind11/stl.h>
#include <crystal_symmetry/symmetry.hpp>

namespace py=pybind11;
namespace sy=crystal_symmetry;
using namespace pybind11::literals;
using namespace crystal_symmetry;
namespace {
spin_basis axes(const std::string &name) {
  if(name=="solver") return spin_basis::solver;
  if(name=="local") return spin_basis::local;
  throw error("spin_basis","Use spin_basis='solver' or 'local'");
}
tensor_form form(const std::optional<std::string> &name) {
  if(!name) return tensor_form::standard;
  if(*name=="cartesian") return tensor_form::cartesian;
  if(*name=="spherical") return tensor_form::spherical;
  throw error("form","Use form='cartesian' or 'spherical'");
}
std::vector<double> values(const tensor_basis &basis,const py::object &v) {
  if(py::isinstance<py::dict>(v)) return basis.coefficients(v.cast<parameters>());
  return v.cast<std::vector<double>>();
}
sy::index shift(vector v) {
  if(!v.allFinite()||(v.array().round()!=v.array()).any()||v.cwiseAbs().maxCoeff()>1.e8)
    throw error("shift","Expected a three-component lattice translation");
  return v.cast<int>();
}
}
#ifdef CRYSTAL_SYMMETRY_JSON
#include <crystal_symmetry/request.hpp>
#endif
PYBIND11_MODULE(crystal_symmetry,m) {
#ifdef CRYSTAL_SYMMETRY_JSON
  m.def("request_json", &sy::request_json, py::call_guard<py::gil_scoped_release>());
#endif
  m.def("_transform",[](const matrix &left,const matrix &j,const matrix &right) {
    return image{{},left,right}.transform(j);
  });
  py::class_<doublet>(m,"doublet",py::module_local())
    .def_readonly("key",&doublet::key).def_readonly("label",&doublet::label)
    .def_readonly("kramers",&doublet::kramers).def_readonly("parity",&doublet::parity)
    .def_readonly("operations",&doublet::operations).def_readonly("rotations",&doublet::rotations);
  py::class_<wyckoff>(m,"wyckoff",py::module_local())
    .def_readonly("multiplicity",&wyckoff::multiplicity).def_readonly("letter",&wyckoff::letter)
    .def_readonly("coordinates",&wyckoff::coordinates).def_readonly("site_symmetry",&wyckoff::site_symmetry)
    .def_readonly("point_group",&wyckoff::point_group).def_readonly("axes",&wyckoff::axes)
    .def_readonly("doublets",&wyckoff::doublets).def("representative",&wyckoff::representative);
  py::class_<group>(m,"group",py::module_local())
    .def_readonly("dimension",&group::dimension).def_readonly("number",&group::number)
    .def_readonly("hall",&group::hall).def_readonly("setting",&group::setting)
    .def_readonly("hm",&group::hm).def_readonly("centering",&group::centering)
    .def_readonly("system",&group::system).def_readonly("primitive",&group::primitive)
    .def_readonly("centering_count",&group::centering_count).def_readonly("parameters",&group::parameters)
    .def_readonly("positions",&group::positions)
    .def("position",&group::position,py::return_value_policy::reference_internal);
  m.def("catalogue",&catalogue,py::return_value_policy::reference);
  py::class_<member>(m,"member",py::module_local()).def_readonly("site",&member::site).def_readonly("shift",&member::shift);
  py::class_<seed>(m,"seed",py::module_local())
    .def(py::init([](std::string l,vector xyz,std::string key,std::optional<matrix> a){
      return seed{l,xyz,key,a,{}};
    }),"letter"_a,"xyz"_a=vector::Zero().eval(),"doublet"_a="","axes"_a=py::none())
    .def_readonly("letter",&seed::letter).def_readonly("xyz",&seed::xyz)
    .def_readonly("doublet",&seed::doublet).def_readonly("members",&seed::members);
  py::class_<site>(m,"site",py::module_local())
    .def_readonly("orbit",&site::orbit).def_readonly("position",&site::position)
    .def_readonly("offset",&site::offset).def_readonly("axes",&site::axes)
    .def_readonly("time",&site::time).def_readonly("pseudo",&site::pseudo);
  py::class_<operation>(m,"operation",py::module_local())
    .def_readonly("w",&operation::w).def_readonly("t",&operation::t).def_readonly("r",&operation::r)
    .def_readonly("sites",&operation::sites).def_readonly("spin",&operation::spin);
  py::class_<bond>(m,"bond",py::module_local())
    .def(py::init([](int a,int b,vector d){return bond{a,b,shift(d)};}))
    .def_readonly("i",&bond::a).def_readonly("j",&bond::b)
    .def_readonly("a",&bond::a).def_readonly("b",&bond::b).def_readonly("shift",&bond::shift)
    .def("reversed",&bond::reversed);
  py::class_<supercell_data>(m,"supercell_data",py::module_local())
    .def_readonly("transform",&supercell_data::transform)
    .def_readonly("vectors",&supercell_data::vectors)
    .def_readonly("translations",&supercell_data::translations)
    .def_readonly("positions",&supercell_data::positions)
    .def_readonly("offsets",&supercell_data::offsets)
    .def_readonly("links",&supercell_data::links)
    .def_readonly("phases",&supercell_data::phases);
  m.def("supercell",&supercell,py::call_guard<py::gil_scoped_release>());
  m.def("spiral_rotations",&spiral_rotations,py::call_guard<py::gil_scoped_release>());
  py::class_<tensor_basis>(m,"tensor_basis",py::module_local())
    .def_readonly("labels",&tensor_basis::labels).def_readonly("tensors",&tensor_basis::tensors)
    .def("project",&tensor_basis::project)
    .def("evaluate",[](const tensor_basis &b,py::object v){return b.evaluate(values(b,v));});
  m.def("spherical",&spherical).def("cartesian",&cartesian);
  m.def("exchange_basis",[](std::string f,const matrix &l,const matrix &r){
    return exchange_basis(form(f),l,r);
  });
  py::class_<image>(m,"image",py::module_local())
    .def_readonly("link",&image::link).def_readonly("left",&image::left)
    .def_readonly("right",&image::right).def("transform",&image::transform);
  py::class_<bond_orbit>(m,"bond_orbit",py::module_local())
    .def_readonly("basis",&bond_orbit::basis).def_readonly("members",&bond_orbit::members)
    .def_readonly("member_index",&bond_orbit::member_index).def_readonly("reversed",&bond_orbit::reversed)
    .def("evaluate",[](const bond_orbit &b,py::object v){return b.evaluate(values(b.basis,v));});
  py::class_<crystal>(m,"crystal",py::module_local())
    .def(py::init([](int d,int n,const parameters &p,matrix r,vector t,bool acute,matrix u) {
      return crystal(d,n,p,{r,t,acute},u);
    }))
    .def_property_readonly("info",&crystal::info,py::return_value_policy::reference)
    .def_readonly("vectors",&crystal::vectors).def_readonly("conventional",&crystal::conventional)
    .def_readonly("from_conventional",&crystal::from_conventional).def_readonly("spin_axes",&crystal::spin_axes)
    .def_readonly("operations",&crystal::operations).def_readonly("sites",&crystal::sites)
    .def_readonly("orbits",&crystal::orbits)
    .def_property_readonly("origin",[](const crystal &c){return c.frame.origin;})
    .def("expand",&crystal::expand).def("set_orbits",&crystal::set_orbits)
    .def("_with_orbit",[](crystal c, const seed &s){
      // Construct on a copy. Python references to the old sites and seeds
      // would dangle if set_orbits invalidated them during validation.
      auto seeds=c.orbits;
      seeds.push_back(s);
      c.set_orbits(seeds);
      return c;
    })
    .def("identify",&crystal::identify)
    .def("exchange",[](const crystal &c,const bond &b,std::string s,std::optional<std::string> f){
      return c.exchange(b,axes(s),form(f));
    },"bond"_a,"spin_basis"_a="solver","form"_a=py::none())
    .def("moment",[](const crystal &c,int i,std::string s,std::optional<std::string> f){
      return c.moment(i,axes(s),form(f));
    },"site"_a,"spin_basis"_a="solver","form"_a=py::none())
    .def("moments",[](const crystal &c,const std::vector<std::vector<double>> &v){return c.moments(v);});
  py::class_<site_mapping>(m,"site_mapping",py::module_local())
    .def_readonly("rotation",&site_mapping::rotation).def_readonly("translation",&site_mapping::translation)
    .def_readonly("sites",&site_mapping::sites).def_readonly("spin",&site_mapping::spin)
    .def_readonly("fixed",&site_mapping::fixed).def_readonly("opposite",&site_mapping::opposite);
  py::class_<mapping,site_mapping>(m,"mapping",py::module_local())
    .def_readonly("opposite_mapping",&mapping::opposite_mapping);
  py::class_<orbit>(m,"orbit",py::module_local())
    .def_readonly("operations",&orbit::operations).def_readonly("translations",&orbit::translations)
    .def_readonly("representatives",&orbit::representatives).def_readonly("zero_field",&orbit::zero_field)
    .def_readonly("chemical_vectors",&orbit::chemical_vectors);
  using edges=std::vector<std::tuple<int,int,vector,matrix>>;
  py::class_<recovered_cell>(m,"recovered_cell",py::module_local())
    .def_readonly("parent",&recovered_cell::parent)
    .def_readonly("sites",&recovered_cell::sites)
    .def_readonly("transform",&recovered_cell::transform)
    .def_property_readonly("frames",[](const recovered_cell &r){return r.primitive.frames;})
    .def_property_readonly("exchanges",[](const recovered_cell &r){
      edges out;
      for(auto &[b,t]:r.primitive.exchanges) out.emplace_back(b.a,b.b,b.shift.cast<double>(),t);
      return out;
    })
    .def("appended",[](recovered_cell r,const crystal &updated){
      r.append(updated);
      return r;
    })
    .def("detect",&recovered_cell::detect,py::call_guard<py::gil_scoped_release>())
    .def("_detect_local",[](const recovered_cell &fit,const hamiltonian &h,double tol,
                            const std::vector<matrix> &axes){
      auto out=fit.detect(h,tol);
      auto convert=[&](site_mapping &op) {
        for(size_t i=0;i<op.sites.size();++i)
          op.spin[i]=axes.at(op.sites[i].site)*op.spin[i]*axes.at(i).transpose();
      };
      for(auto &op:out.operations) {
        convert(op);
        if(op.opposite_mapping) convert(*op.opposite_mapping);
      }
      return out;
    },py::call_guard<py::gil_scoped_release>())
    .def("expand",&recovered_cell::expand);
  py::class_<reuse_operation>(m,"_reuse_operation",py::module_local())
    .def_readonly("action",&reuse_operation::action)
    .def_readonly("rotation",&reuse_operation::rotation)
    .def_readonly("sites",&reuse_operation::sites)
    .def_readonly("offsets",&reuse_operation::offsets)
    .def_readonly("spin",&reuse_operation::spin);
  m.attr("_reuse_tolerance")=reuse_tolerance;
  m.def("_map_reuse",[](const sy::index &grid,const std::vector<sy::index> &keys,
                         const std::vector<reuse_operation> &ops) {
    auto rows=map_reuse(grid,keys,ops);
    return std::make_pair(std::move(rows.source),std::move(rows.transform));
  },py::call_guard<py::gil_scoped_release>());
  py::class_<hamiltonian>(m,"hamiltonian",py::module_local())
    .def(py::init([](int d,matrix a,std::vector<vector> p,std::vector<matrix> f,std::vector<vector> fields,
                     std::vector<vector> order,const edges &links,std::vector<matrix> time,
                     std::vector<operation> ops) {
      hamiltonian h{d,a,p,f,fields,order,{},time,ops};
      for(auto &[i,j,t,v]:links) h.exchanges.push_back({{i,j,shift(t)},v});
      return h;
    }))
    .def("_reuse_operations",&reuse_operations,py::call_guard<py::gil_scoped_release>())
    .def("little_group",&little_group,py::call_guard<py::gil_scoped_release>())
    .def("detect",&detect,py::call_guard<py::gil_scoped_release>())
    .def("domain_orbit",&domain_orbit,py::call_guard<py::gil_scoped_release>())
    .def("preserves",&preserves,py::call_guard<py::gil_scoped_release>())
    .def("recover_doublets",[](const hamiltonian &h,const matrix &u,double tol,
                               const std::map<int,std::string> &sites,std::optional<bool> kramers,
                               bool use_declared,const crystal *geometry){
      return recover_doublets(h,{sites,kramers,use_declared},u,tol,geometry);
    },py::call_guard<py::gil_scoped_release>())
    .def("recover_parent",&recover_parent,py::call_guard<py::gil_scoped_release>())
    .def("recover",&recover,py::call_guard<py::gil_scoped_release>());
}

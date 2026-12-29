#include <crystal_symmetry/request.hpp>
#include <nlohmann/json.hpp>
#include "../symmetry/detail.hpp"
#include <Eigen/LU>
#include <climits>

namespace sy = crystal_symmetry;
using namespace sy;
using json = nlohmann::json;

namespace {
// JSON.stringify normalizes signed zero on save. Return the same values
// before and after a project round trip, without rounding small couplings.
json vec(const vector &v) { return {v.x()+0.,v.y()+0.,v.z()+0.}; }
json idx(const sy::index &v) { return {v.x(),v.y(),v.z()}; }
json mat(const matrix &a) { return {vec(a.row(0)),vec(a.row(1)),vec(a.row(2))}; }
template<class V,class F> json list(const V &values,F f) {
  json out=json::array();
  for(const auto &v:values) out.push_back(f(v));
  return out;
}
constexpr int image_limit=100000000;
int integer(const json &v,int limit=image_limit) {
  if(!v.is_number_integer()||std::abs(v.get<double>())>limit) throw error("index","Expected an integer index");
  return v.get<int>();
}
vector coords(const json &v) {
  if(!v.is_array()||v.size()!=3) throw error("coordinates","Expected three coordinates");
  return {v[0].get<double>(),v[1].get<double>(),v[2].get<double>()};
}
sy::index shift(const json &v,int limit=image_limit) {
  if(!v.is_array()||v.size()!=3) throw error("shift","Expected three lattice indices");
  return {integer(v[0],limit),integer(v[1],limit),integer(v[2],limit)};
}
matrix read(const json &v) {
  if(!v.is_array()||v.size()!=3) throw error("matrix","Expected three matrix rows");
  matrix a;
  for(int i=0;i<3;++i) a.row(i)=coords(v[i]);
  return a;
}
json mapped(const member &m) { return {{"i",m.site},{"shift",idx(m.shift)}}; }
json link(const bond &b) { return {{"a",b.a},{"b",b.b},{"shift",idx(b.shift)}}; }
bond parse_link(const json &j,int limit=image_limit) {
  return {integer(j.at("a"),limit),integer(j.at("b"),limit),shift(j.at("shift"),limit)};
}
json supercell_request(const json &q) {
  std::vector<vector> positions,waves;
  std::vector<bond> links;
  for(auto key:{"positions","links","q"})
    if(q.contains(key)&&!q.at(key).is_array()) throw error(key,"Expected an array");
  if(q.contains("positions")) for(auto &p:q.at("positions")) positions.push_back(coords(p));
  if(q.contains("links")) for(auto &b:q.at("links")) links.push_back(parse_link(b,INT_MAX));
  if(q.contains("q")) for(auto &k:q.at("q")) waves.push_back(coords(k));
  if(q.contains("transform")!=waves.empty()) throw error("q","Supply a transform or ordering vectors");
  if(!q.contains("max_cells")) throw error("max_cells","Specify the available number of cells");
  Eigen::Matrix3i transform=Eigen::Matrix3i::Identity();
  if(q.contains("transform")) {
    const auto &t=q.at("transform");
    if(!t.is_array()||t.size()!=3) throw error("transform","Expected three integer rows");
    for(int i=0;i<3;++i) transform.row(i)=shift(t[i],INT_MAX);
  }
  const auto s=sy::supercell(integer(q.at("dimension")),read(q.at("vectors")),positions,links,
                             waves,transform,integer(q.at("max_cells"),INT_MAX));
  return {{"transform",mat(s.transform.cast<double>())},{"vectors",mat(s.vectors)},
          {"translations",list(s.translations,idx)},{"positions",list(s.positions,vec)},
          {"offsets",list(s.offsets,idx)},{"links",list(s.links,link)},{"phases",s.phases}};
}
json basis(const tensor_basis &b) {
  auto out=json::array();
  for(size_t i=0;i<b.labels.size();++i)
    out.push_back({{"label",b.labels[i]},{"tensor",mat(b.tensors[i])}});
  return out;
}
json describe(const wyckoff &w) {
  auto states=json::array();
  for(auto &t:w.doublets)
    states.push_back({{"key",t.key},{"label",t.label},{"parity",vec(t.parity)},{"kramers",t.kramers},
                      {"operations",list(t.operations,mat)},{"rotations",list(t.rotations,mat)}});
  return {{"letter",w.letter},{"multiplicity",w.multiplicity},{"coordinates",w.coordinates},
          {"site_symmetry",w.site_symmetry},{"point_group",w.point_group},{"axes",mat(w.axes)},{"doublets",states}};
}
// Keep the picker small. Fetch representations only for the selected site.
json group_index() {
  json result=json::array();
  for(int d:{2,3}) for(int n=1;n<=(d==2?80:230);++n) {
    const auto &g=catalogue(d,n);
    result.push_back({{"dimension",d},{"number",n},{"hall",g.hall},{"hm",g.hm},{"setting",g.setting},
                      {"centering",g.centering},{"primitive",mat(g.primitive)},{"system",g.system},
                      {"parameters",g.parameters},{"sites",list(g.positions,[](const wyckoff &w) {
                        return json::array({w.multiplicity,w.letter,w.coordinates,w.site_symmetry});
                      })}});
  }
  return result;
}
crystal geometry(const json &q) {
  int d=integer(q.at("dimension")),n=integer(q.at("group_number"));
  const auto &g=catalogue(d,n);
  if(q.contains("hall")&&integer(q.at("hall"))!=g.hall)
    throw error("hall","Only the standard Hall setting is supported");
  parameters p;
  if(q.contains("params")) for(auto &[key,value]:q.at("params").items())
    p[key=="α"?"alpha":key=="β"?"beta":key=="γ"?"gamma":key]=value.get<double>();
  setting f;
  if(q.contains("setting")) {
    const auto &s=q.at("setting");
    if(s.contains("origin")) f.origin=coords(s.at("origin"));
    if(s.contains("orientation")) f.orientation=read(s.at("orientation"));
    f.acute=s.value("acute",false);
  }
  return crystal(d,n,p,f,q.contains("spin_axes")?read(q.at("spin_axes")):matrix(matrix::Identity()));
}
std::vector<seed> seeds(const json &q) {
  std::vector<seed> out;
  for(auto &v:q.at("orbits")) {
    seed s{v.at("letter").get<std::string>()};
    if(v.contains("xyz")) s.xyz=coords(v.at("xyz"));
    if(v.contains("axes")) s.axes=read(v.at("axes"));
    s.doublet=v.value("doublet","");
    if(v.contains("members")) for(auto &m:v.at("members"))
      s.members.push_back({integer(m.at("index")),m.contains("shift")?shift(m.at("shift")):sy::index::Zero()});
    out.push_back(std::move(s));
  }
  return out;
}
json orbits(const std::vector<seed> &ss) {
  return list(ss,[](const seed &s)->json{
    json result={{"letter",s.letter},{"xyz",vec(s.xyz)},{"members",list(s.members,[](const member &m)->json{
      return {{"index",m.site},{"shift",idx(m.shift)}};
    })}};
    if(!s.doublet.empty()) result["doublet"]=s.doublet;
    return result;
  });
}
json operations(const std::vector<operation> &ops) {
  return list(ops,[](const operation &op)->json{
    return {{"r",mat(op.r)},{"w",mat(op.w)},{"t",vec(op.t)},
            {"sites",list(op.sites,mapped)},{"spin",list(op.spin,mat)}};
  });
}
json description(const crystal &c) {
  const auto &info=c.info();
  return {{"group_number",info.number},{"dimension",info.dimension},{"hall",info.hall},{"hm",info.hm},
          {"vectors",mat(c.vectors)},{"conventional",mat(c.conventional)},
          {"from_conventional",mat(c.from_conventional)},{"origin",vec(c.frame.origin)},
          {"operations",operations(c.operations)}};
}
json bonds(const crystal &c,const json &requests,bool stored) {
  json result=json::array();
  for(const auto &j:requests) {
    try {
      auto ref=parse_link(j.contains("ref")?j.at("ref"):j);
      if(stored) ref.shift+=c.sites.at(ref.b).offset-c.sites.at(ref.a).offset;
      auto b=c.exchange(ref);
      auto members=json::array();
      for(auto &im:b.members) {
        auto m=link(im.link);
        m["left"]=mat(im.left); m["right"]=mat(im.right);
        members.push_back(m);
      }
      json row={{"ref",link(ref)},{"basis",basis(b.basis)},{"members",members},
                {"member_index",b.member_index},{"reversed",b.reversed}};
      if(j.contains("values")) {
        auto values=b.evaluate(j.at("values").get<std::vector<double>>());
        for(size_t k=0;k<values.size();++k) row["members"][k]["tensor"]=mat(values[k]);
      }
      result.push_back(row);
    } catch(const std::exception &e) { throw error("bonds",e.what(),int(result.size())); }
  }
  return result;
}
hamiltonian model(const json &q) {
  hamiltonian h{integer(q.at("dimension")),read(q.at("vectors"))};
  for(auto &v:q.at("sites")) {
    h.positions.push_back(coords(v.at("position")));
    h.frames.push_back(read(v.at("frame")));
    h.fields.push_back(v.contains("field")?coords(v.at("field")):vector::Zero());
    if(v.contains("order")) h.order.push_back(coords(v.at("order")));
    h.time.push_back(v.contains("time")?read(v.at("time")):-matrix::Identity());
  }
  if(q.contains("operations")) for(auto &v:q.at("operations")) {
    operation op{read(v.at("w")),read(v.at("r")),coords(v.at("t"))};
    for(auto &m:v.at("sites")) op.sites.push_back({integer(m.at("i")),shift(m.at("shift"))});
    for(auto &r:v.at("spin")) op.spin.push_back(read(r));
    h.declared.push_back(std::move(op));
  }
  for(auto &e:q.at("bonds")) h.add_exchange(parse_link(e),read(e.at("tensor")));
  return h;
}
json reuse_request(const json &q) {
  const auto grid=shift(q.at("grid"),INT_MAX);
  if(!q.at("keys").is_array()) throw error("keys","Expected an array of grid indices");
  std::vector<sy::index> keys;
  keys.reserve(q.at("keys").size());
  for(const auto &k:q.at("keys")) keys.push_back(shift(k,INT_MAX));
  std::optional<std::vector<int>> allowed;
  if(q.contains("allowed")) {
    if(!q.at("allowed").is_array()) throw error("allowed","Expected an array of operation indices");
    allowed.emplace();
    for(const auto &i:q.at("allowed")) allowed->push_back(integer(i,INT_MAX));
  }
  const auto ops=reuse_operations(model(q),grid);
  const auto rows=map_reuse(grid,keys,ops,allowed);
  return {{"source",rows.source},{"transform",rows.transform},
          {"operations",list(ops,[](const reuse_operation &op)->json {
    return {{"action",mat(op.action.cast<double>())},{"rotation",mat(op.rotation)},
            {"sites",op.sites},{"offsets",list(op.offsets,idx)},{"spin",list(op.spin,mat)}};
  })}};
}
json domains(const json &q,const std::string &kind) {
  auto h=model(q);
  double tol=q.value("tolerance",1.e-7);
  if(kind=="declared_operations") return detail::declared_operations(h,tol);
  if(kind=="preserves") {
    const matrix r=read(q.at("rotation"));
    return h.dimension==0?detail::preserves_cluster(h,r,tol):preserves(h,r,tol);
  }
  std::optional<recovered_cell> parent;
  auto axes=[&]()->matrix {return q.contains("spin_axes")?read(q.at("spin_axes")):matrix::Identity();};
  if(q.contains("doublets")||q.contains("kramers")) {
    if(kind!="recover_parent"&&kind!="detect"&&kind!="domain_orbit")
      throw error("doublets","Use recover_parent or detect for a doublet search");
    doublet_search options;
    if(q.contains("kramers")) {
      if(!q["kramers"].is_boolean()) throw error("kramers","Expected a boolean");
      options.kramers=q["kramers"].get<bool>();
    }
    if(q.contains("doublets")&&q["doublets"]!="auto") {
      const auto &sites=q["doublets"];
      if(!sites.is_object()) throw error("doublets","Expected auto or a map of input sites");
      for(auto &[key,label]:sites.items()) {
        if(key.empty()||key.size()>9||key.find_first_not_of("0123456789")!=std::string::npos||
           (key.size()>1&&key[0]=='0')) throw error("doublets","Invalid input site");
        if(!label.is_null()&&(!label.is_string()||label==""))
          throw error("doublets","Expected a doublet name or null",std::stoi(key));
        options.sites[std::stoi(key)]=label.is_null()?"":label.get<std::string>();
      }
    }
    parent=recover_doublets(h,options,axes(),tol);
  }
  if(kind=="recover"||kind=="recover_parent"||kind=="fit_metric") {
    const matrix u=axes();
    parameters params;
    auto fit=[&]() {
      if(kind=="recover_parent") {
        if(!parent) parent=recover_parent(h,u,tol);
        const auto &c=parent->parent;
        detail::fit_metric(parent->primitive,c.info(),u,tol,params);
        return c;
      }
      if(kind=="fit_metric") {
        const auto &g=catalogue(h.dimension,integer(q.at("group_number")));
        auto c=detail::fit_metric(h,g,u,tol,params);
        if(!c) throw error("vectors","The cell metric is incompatible with the original group");
        return *c;
      }
      const int skip=q.contains("skip")?integer(q.at("skip")):0;
      if(skip<0) throw error("skip","Expected a nonnegative candidate index");
      return detail::recover_candidate(h,u,tol,skip,params);
    };
    auto c=fit();
    json result=description(c);
    result["params"]=params;
    result["orientation"]=mat(c.frame.orientation);
    result["acute"]=c.frame.acute;
    result["orbits"]=orbits(c.orbits);
    if(parent) {
      if(q.value("layout",false)) {
        const auto layout=supercell(c.dimension,parent->primitive.vectors,parent->primitive.positions,
                                    {},{},parent->transform,int(parent->sites.size()));
        result["layout"]=list(detail::input_order(*parent,layout),[](const member &m)->json{
          return {{"index",m.site},{"shift",idx(m.shift)}};
        });
      }
      result["input_transform"]=mat(parent->transform.cast<double>());
      result["input_sites"]=list(parent->sites,mapped);
      result["frames"]=list(parent->primitive.frames,mat);
      result["directed_bonds"]=list(parent->primitive.exchanges,[](const interaction &v) {
        json row=link(v.link);
        row["tensor"]=mat(v.tensor);
        return row;
      });
    }
    return result;
  }
  auto d=parent?parent->detect(h,tol):detect(h,tol);
  const matrix a=h.vectors.transpose(),inv=a.inverse();
  auto image=[](const site_mapping &m)->json{
    return {{"r",mat(m.rotation)},{"translation",vec(m.translation)},{"fixed",m.fixed},
            {"opposite",m.opposite},{"sites",list(m.sites,mapped)},{"spin",list(m.spin,mat)}};
  };
  return {{"representatives",d.representatives},{"zero_field",d.zero_field},
          {"chemical_vectors",mat(d.chemical_vectors)},{"translations",list(d.translations,vec)},
          {"operations",list(d.operations,[&](const mapping &m){
            auto result=image(m);
            result["preserves_cell"]=detail::preserves_translations(inv*m.rotation*a,h.dimension,tol);
            result["opposite_mapping"]=m.opposite_mapping?image(*m.opposite_mapping):json(nullptr);
            return result;
          })}};
}
json request(const json &q) {
  if(integer(q.at("version"))!=1) throw error("version","Unsupported symmetry protocol");
  auto kind=q.at("op").get<std::string>();
  if(kind=="reuse_plan") return reuse_request(q);
  if(kind=="supercell") return supercell_request(q);
  if(kind=="spiral_rotations") {
    auto phases=q.at("phases").get<std::vector<std::vector<double>>>();
    return list(spiral_rotations(phases,coords(q.at("axis"))),mat);
  }
  if(kind=="group_index") return group_index();
  if(kind=="project"||kind=="evaluate"||kind=="image_basis") {
    bond_orbit orbit;
    for(const auto &t:q.at("basis")) orbit.basis.tensors.push_back(read(t));
    if(kind=="project") return orbit.basis.project(read(q.at("tensor")));
    if(kind=="image_basis") {
      image member{{},read(q.at("left")),read(q.at("right"))};
      // Clean roundoff on dimensionless symbolic coefficients only.
      return list(orbit.basis.tensors,[&](const matrix &t) {
        return mat(member.transform(t).unaryExpr(&detail::clean));
      });
    }
    for(const auto &m:q.at("members"))
      orbit.members.push_back({parse_link(m.at("link")),read(m.at("left")),read(m.at("right"))});
    return list(orbit.evaluate(q.at("values").get<std::vector<double>>()),mat);
  }
  if(kind=="detect"||kind=="domain_orbit"||kind=="preserves"||kind=="declared_operations"||
     kind=="recover"||kind=="recover_parent"||kind=="fit_metric") return domains(q,kind);
  auto c=geometry(q);
  if(kind=="geometry") return description(c);
  if(kind=="catalogue") {
    if(q.contains("letter")) return describe(c.info().position(q.at("letter").get<std::string>()));
    return list(c.info().positions,describe);
  }
  if(kind=="identify") {
    std::vector<vector> positions;
    for(auto &p:q.at("positions")) positions.push_back(coords(p));
    return orbits(c.identify(positions));
  }
  c.set_orbits(seeds(q));
  if(kind=="supercell_operations") {
    std::vector<vector> positions;
    for(auto &p:q.at("positions")) positions.push_back(coords(p));
    return operations(detail::supercell_operations(c,read(q.at("vectors")),positions));
  }
  if(kind=="bond_orbits"||kind=="tensor_basis") return bonds(c,q.at("bonds"),false);
  if(kind!="expand_orbits") throw error("op","Unknown symmetry request");
  auto result=description(c);
  std::vector<std::vector<double>> coeff;
  json g=json::array();
  for(auto &v:q.at("orbits")) {
    int ref=0;
    while(c.sites.at(ref).orbit!=int(coeff.size())) ++ref;
    auto allowed=c.moment(ref);
    if(v.contains("g") && (!v.at("g").is_array()||v.at("g").size()!=allowed.labels.size()))
      throw error("g","Check the independent components of the moment tensor",int(coeff.size()));
    g.push_back(basis(allowed));
    coeff.push_back(v.value("g",std::vector<double>{}));
  }
  result["moments"]=g;
  auto frames=c.moments(coeff);
  auto sites=json::array();
  for(auto &v:c.sites)
    sites.push_back({{"position",vec(v.position)},{"offset",idx(v.offset)},{"axes",mat(v.axes)},
                     {"frame",mat(frames[sites.size()])},{"orbit",v.orbit},{"time",mat(v.time)}});
  result["sites"]=sites;
  if(q.contains("terms")) result["bonds"]=bonds(c,q.at("terms"),true);
  return result;
}
}

std::string crystal_symmetry::request_json(const std::string &text) {
  std::string output;
  try { output=json{{"ok",true},{"result",request(json::parse(text))}}.dump(); }
  catch(const detail::doublet_ambiguity &e) {
    json choices=json::array();
    for(const auto &[site,keys]:e.choices) choices.push_back({{"site",site},{"keys",keys}});
    output=json{{"ok",false},{"error",{{"code","invalid_input"},{"field",e.field},{"index",e.item},
                                       {"message",e.what()},{"choices",choices}}}}.dump();
  }
  catch(const error &e) {
    output=json{{"ok",false},{"error",{{"code","invalid_input"},{"field",e.field},{"index",e.item},
                                       {"message",e.what()}}}}.dump();
  } catch(const std::exception &e) {
    output=json{{"ok",false},{"error",{{"code","invalid_request"},{"field","request"},{"index",-1},
                                       {"message",e.what()}}}}.dump();
  }
  return output;
}

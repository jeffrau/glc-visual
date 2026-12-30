"use strict";
// Ordinary symmetry editor inputs. Each bond gives the two site indices,
// its current primitive translation and the independent editor coefficients.
// No example identifier is kept in the model or consulted by the solver.
const Examples=(()=>{
  const node=typeof module!=='undefined';
  const M=node?require('./model.js'):Model;
  const S=node?require('./symmetry.js'):Symmetry;
  const zero=[0,0,0];
  const spin_g=2;
  function lattice(id,spin) {
    const m=M.template(id,spin);
    for (const s of m.sites) s.frame=M.matrix(spin_g);
    return m;
  }
  const entries=[
    {"id":"thermal","name":"Square antiferromagnet","subtitle":"High temperature","spin":0.5,"template":"square","coupling":1,"kind":"high_temperature","degree":8,"description":"Heat capacity and uniform susceptibility.","notes":"One spin per cell with isotropic nearest-neighbour $J = 1$ meV."},
    {"id":"planar","name":"Planar ferromagnet","subtitle":"High temperature","template":"square","classical":true,"coupling":-1,"kind":"high_temperature","degree":8,"description":"Unit spins in the plane on a square lattice.","notes":"Planar spins with $J=-1$ meV and an in-plane response."},
    {"id":"chain_field","name":"Polarized chain","subtitle":"High field","spin":0.5,"template":"chain","coupling":1,"kind":"high_field","degree":4,"field":3,"excitation":true,"description":"One-particle dispersion along the chain.","notes":"Nearest-neighbour $J=1$ meV and a physical splitting of $3$ meV."},
    {"number":61,"letters":"c","params":{"a":1.4142135623730951},"bonds":[[0,1,[-1,0,0],[1,0,0,0]]],"id":"square_af","name":"Square Heisenberg","subtitle":"Néel order","notes":"Nearest-neighbour $J = 1$ meV. The two-site magnetic cell is rotated by $45^\\circ$. $X$ and $M$ label the original square zone.","order":[[0,0,1],[0,0,-1]],"spin":0.5,"path":[["Γ",0,0,0],["X",0.5,-0.5,0],["M",1,0,0],["Γ",0,0,0]],"kind":"ising","degree":4,"description":"Néel order · 2 sites per cell."},
    {"number":61,"letters":"c","params":{"a":1.4142135623730951},"bonds":[[0,1,[-1,0,0],[1,0,0,0]]],"id":"square_field","name":"Square in a field","subtitle":"Canted Néel order","notes":"$J = 1$ meV, $h = 7.2$ meV, $h_s = 8JS$. The spins have opposite $x$ components and a common $z$ component $h/h_s$.","reference":"Mourigal, Zhitomirsky & Chernyshev","url":"https://arxiv.org/abs/1006.4838","zeeman":[0,0,7.2],"order":[[0.4358898943540673,0,0.9],[-0.4358898943540673,0,0.9]],"spin":1,"path":[["Γ",0,0,0],["X",0.5,-0.5,0],["M",1,0,0],["Γ",0,0,0]],"kind":"high_temperature","degree":3,"description":"Canted Néel order · 2 sites per cell."},
    {"id":"stripe","name":"Square J₁–J₂","subtitle":"Stripe order","notes":"All three nearest-neighbour orbits have $J_1 = 1$ meV. The diagonal orbit has $J_2 = 0.8$ meV. Labels use the original square zone.","reference":"Rau, McClarty & Moessner","url":"https://arxiv.org/abs/1805.00947","number":37,"letters":"ab","params":{"a":2,"b":1},"order":[[0,0,1],[0,0,-1]],"bonds":[[0,0,[0,-1,0],[1,0,0],"J1a"],[0,1,[-1,0,0],[1,0,0],"J1b"],[1,1,[0,-1,0],[1,0,0],"J1c"],[0,1,[-1,-1,0],[0.8,0,0,0,0],"J2"]],"spin":1,"path":[["Γ",0,0,0],["X",1,0,0],["M",1,0.5,0],["Y",0,0.5,0],["Γ",0,0,0]],"kind":"ising","degree":3,"description":"Stripe order · 2 sites per cell."},
    {"number":80,"letters":"ab","params":{"a":1.7320508075688772},"bonds":[[0,1,[-1,-1,0],[1,0,0],"J1a"],[1,2,[-1,0,0],[1,0,0],"J1b"]],"id":"triangular_af","name":"Triangular Heisenberg","subtitle":"120° order","notes":"The $\\sqrt3 \\times \\sqrt3$ cell splits the nearest neighbours into two bond orbits. Keep both $J$ values equal for the Heisenberg model. $K$ and $M$ refer to the original triangular zone.","reference":"Chernyshev & Zhitomirsky","url":"https://arxiv.org/abs/0901.4803","order":[[1,0,0],[-0.5,0.8660254037844386,0],[-0.5,-0.8660254037844386,0]],"spin":2.5,"path":[["Γ",0,0,0],["K",1,0,0],["M",1,-0.5,0],["Γ",0,0,0]],"kind":"ising","degree":3,"description":"120° order · 3 sites per cell."},
    {"number":80,"letters":"ab","params":{"a":1.7320508075688772},"bonds":[[0,1,[-1,-1,0],[1,0,0],"J1a"],[1,2,[-1,0,0],[1,0,0],"J1b"]],"id":"triangular_uud","name":"Triangular plateau","subtitle":"Up–up–down order","notes":"$J = 1$ meV and $h = 3JS = 1.5$ meV along $z$. The three spins give one third of saturation.","reference":"Chubukov & Golosov","url":"https://doi.org/10.1088/0953-8984/3/1/005","order":[[0,0,-1],[0,0,1],[0,0,1]],"zeeman":[0,0,1.5],"spin":0.5,"path":[["Γ",0,0,0],["K",1,0,0],["M",1,-0.5,0],["Γ",0,0,0]],"kind":"high_temperature","degree":3,"description":"Up–up–down order · 3 sites per cell."},
    {"id":"honeycomb_dm","name":"Honeycomb ferromagnet","subtitle":"Second-neighbour DM","notes":"$J_1 = -1$ meV, $D_2^z = 0.3$ meV and $h = 1$ meV along $z$. The second-neighbour DM circulates in opposite senses on the two triangular sublattices.","number":80,"letters":"b","params":{"a":1.7320508075688772},"order":[[0,0,1],[0,0,1]],"zeeman":[0,0,1],"bonds":[[0,1,[-1,0,0],[-1,0,0],"J1"],[0,0,[-1,-1,0],[0,0.3,0,0],"D2"]],"spin":0.5,"path":[["Γ",1,0,0],["K",1.3333333333333333,0.3333333333333333,0],["M",1.5,0,0],["Γ",1,0,0]],"kind":"high_field","degree":3,"description":"Second-neighbour DM · 2 sites per cell."},
    {"id":"kitaev","name":"Honeycomb Kitaev","subtitle":"[111] polarized","notes":"Antiferromagnetic $K = 1$ meV and $h = 1.5$ meV. The exchange and order use cubic spin axes. The $[111]$ spin direction is the layer normal $z$.","reference":"McClarty et al.","url":"https://arxiv.org/abs/1802.04283","number":71,"letters":"b","params":{"a":1.7320508075688772},"order":[[1,1,1],[1,1,1]],"zeeman":[0,0,1.5],"spin_axes":[[0.40824829046386296,0.40824829046386296,-0.8164965809277261],[-0.7071067811865474,0.7071067811865474,0],[0.5773502691896257,0.5773502691896257,0.5773502691896258]],"bonds":[[0,1,[-1,0,0],[0.3333333333333333,0.6666666666666666,0,0]]],"spin":0.5,"path":[["Γ′",1,0,0],["M",0.5,0,0],["Γ",0,0,0],["K",0.3333333333333333,0.3333333333333333,0],["M′",0.5,0.5,0]],"kind":"high_field","degree":3,"description":"[111] polarized · 2 sites per cell."},
    {"id":"kagome_fm","name":"Kagome ferromagnet","subtitle":"Second-neighbour DM","notes":"$J_1 = -1$ meV and $D_2^z = 0.3$ meV on the second-neighbour triangles. Spins lie along $y$, perpendicular to $\\mathbf{D}_2$. The path is shifted by $(1,-1,0)$ to give the upper modes neutron weight at $\\Gamma$.","number":80,"letters":"d","params":{"a":2},"order":[[0,1,0],[0,1,0],[0,1,0]],"bonds":[[0,1,[0,-1,0],[-1,0,0,0],"J1"],[0,1,[-1,-1,0],[0,0.3,0,0],"D2"]],"spin":0.5,"path":[["K",1.6666666666666667,-1.3333333333333333,0],["Γ",1,-1,0],["M",1.5,-1,0],["K",1.6666666666666667,-1.3333333333333333,0]],"kind":"high_temperature","degree":3,"description":"Second-neighbour DM · 3 sites per cell."},
    {"id":"kagome_dm","ion":"fe3+","name":"Kagome antiferromagnet","subtitle":"q = 0 order with DM","notes":"A single layer of iron jarosite with Fe³⁺ and $a \\simeq 7.30$ Å. $J_1 = 3.34$ meV, $|D^z| = 0.06 J_1$ on nearest neighbours and $J_2 = 0.03 J_1$. The first triangle follows Fig. 10. The extra zone shows how neutron weights change with $\\mathbf{Q}$.","reference":"Chernyshev & Zhitomirsky","url":"https://arxiv.org/abs/1508.06632","number":80,"letters":"d","params":{"a":2},"units":3.65,"order":[[1,0,0],[-0.5,0.8660254037844386,0],[-0.5,-0.8660254037844386,0]],"bonds":[[0,1,[0,-1,0],[3.34,-0.2004,0,0]],[0,1,[-1,-1,0],[0.1002,0,0,0]]],"spin":2.5,"path":[["Γ",0,0,0],["X",0.6666666666666666,-0.3333333333333333,0],["Y",0.5,0,0],["Γ",0,0,0],["Γ′",1,0,0],["X′",1.6666666666666667,-0.3333333333333333,0],["Y′",1.5,0,0],["Γ′",1,0,0]],"kind":"high_temperature","degree":3,"description":"q = 0 order with DM · 3 sites per cell."},
    {"id":"k2ircl6","ion":"ir4+","name":"K₂IrCl₆","subtitle":"Type-III antiferromagnet","notes":"One $Z$ domain of the fcc Heisenberg–Kitaev model, in cubic coordinates. This example assumes isotropic $g=2$. One nearest-neighbour orbit has $J=0.74$ and $K=0.15$ meV. The editor separates the isotropic part $J+K/3=0.79$ meV from the traceless anisotropy. Quartic iteration starts at $\\mu=0.1$ meV with pinning off. Compare the lowest dressed band at $(001)$ with the notebook gap of $0.6553$ meV. “Use linear settings” restores the reference with $\\eta=10^{-9}$ meV. The harmonic spin reduction is singular as pinning vanishes. Choose Domains → Domain average to combine the $Z$, $X$ and $Y$ intensities. Plane shows $(h,k,0)$ at $1.2\\pm0.15$ meV for the same domain.","reference":"Wang et al. · PRX (2025)","url":"https://doi.org/10.1103/PhysRevX.15.021021","dimension":3,"number":225,"letters":"a","params":{"a":1},"units":9.663,"supercells":[{"q":[[0.25,0.75,0.5]]}],"order":[[0,0,1],[0,0,1],[0,0,-1],[0,0,-1]],"bonds":[[0,0,[1,0,0],[0.79,0.1,0]]],"spin":0.5,"path":[["(001)",0,0,1],["(000)",0,0,0],["(010)",0,-1,-0.5],["(110)",-1,-1,0],["(000)",0,0,0],["(½½½)",-0.5,-0.5,0.5]],"kind":"high_temperature","degree":3,"description":"Type-III antiferromagnet · 4 sites per cell."},
    {"id":"lu","ion":"v4+","name":"Lu₂V₂O₇","subtitle":"Heisenberg ferromagnet with DM","notes":"V⁴⁺ on 16c in $Fd\\bar{3}m$. One $[111]$ domain at zero field, with $g = 2$ and nearest-neighbour $J = -8.22$ meV. Indirect DM has magnitude 1.50 meV. On A1 → A2, $\\mathbf{D} = (1.50/\\sqrt{2})(0,1,-1)$ meV. Set $D_y$ to zero to recover the Heisenberg limit.","reference":"Mena et al.","url":"https://doi.org/10.1103/PhysRevLett.113.047202","dimension":3,"number":227,"letters":"c","units":9.94,"g":[2,0],"order":[[1,1,1],[1,1,1],[1,1,1],[1,1,1]],"bonds":[[0,1,[0,0,0],[-8.22,1.0606601717798212,0,0]]],"spin":0.5,"path":[["X′",1.5,0.5,1],["Γ′",1,0,1],["X",0.5,0,0.5],["W",0.5,0.25,0.75],["K",0.375,0.375,0.75],["Γ",0,0,0]],"kind":"high_temperature","degree":3,"description":"Heisenberg ferromagnet with DM · 4 sites per cell."},
    {"dimension":3,"number":227,"letters":"d","axes":[[-0.8164965809277261,0.4082482904638631,0.4082482904638631],[0,-0.7071067811865476,0.7071067811865476],[0.5773502691896258,0.5773502691896258,0.5773502691896258]],"id":"yb","ion":"yb3+","name":"Yb₂Ti₂O₇","subtitle":"Splayed ferromagnet","notes":"Scheie et al., Fig. 2 path in cubic coordinates. Zero field, one $[001]$ domain, Thompson exchanges $(J_{zz},J_{\\pm},J_{\\pm\\pm},J_{z\\pm}) = (0.026,0.074,0.048,-0.159)$ meV. $g_\\perp = 4.17$, $g_\\parallel = 2.14$.","reference":"Scheie et al.","url":"https://jeffrau.ca/assets/papers/ybtio-2025.pdf#page=3","units":10.026,"g":[3.4933333333333336,-0.6766666666666666],"order":[[0.2157105662830532,0.2157105662830532,0.9523328741504669],[-0.2157105662830532,0.2157105662830532,0.9523328741504669],[-0.2157105662830532,-0.2157105662830532,0.9523328741504669],[0.2157105662830532,-0.2157105662830532,0.9523328741504669]],"bonds":[[0,1,[0,0,0],[-0.12720885014873082,-0.04895331880577406,-0.19860442507436546,-0.27190663761154815]]],"spin":0.5,"path":[["(000)",0,0,0],["(2 −2 0)",-1,1,0],["(200)",0,1,1],["(000)",0,0,0]],"kind":"high_temperature","degree":3,"description":"Splayed ferromagnet · 4 sites per cell."},
    {"dimension":3,"number":227,"letters":"d","axes":[[-0.8164965809277261,0.4082482904638631,0.4082482904638631],[0,-0.7071067811865476,0.7071067811865476],[0.5773502691896258,0.5773502691896258,0.5773502691896258]],"id":"er","ion":"er3+","name":"Er₂Ti₂O₇","subtitle":"ψ₂ order","notes":"16d, $Fd\\bar{3}m$. Local $(J_{zz},J_{\\pm},J_{\\pm\\pm},J_{z\\pm}) = (-0.025,0.065,0.042,-0.0088)$ meV. $g_\\perp = 5.97$, $g_\\parallel = 2.45$. The much smaller feature near zero is sensitive to pinning.","reference":"Savary et al.","url":"https://arxiv.org/abs/1204.1320","units":10.0727,"g":[4.796666666666667,-1.1733333333333331],"order":[[-2,1,1],[-2,-1,-1],[2,-1,1],[2,1,-1]],"bonds":[[0,1,[0,0,0],[0.057937707245437155,0.0028516402170389197,-0.11353114637728148,-0.09929671956592222]]],"spin":0.5,"path":[["(222)",2,2,2],["(220)",1,1,2],["(000)",0,0,0]],"kind":"high_temperature","degree":3,"description":"ψ₂ order · 4 sites per cell."}
  ];
  for(const e of entries) e.mode=({ising:'Ising',high_field:'High field',high_temperature:'High temperature'})[e.kind];
  function project(id) {
    const e=entries.find(item=>item.id===id);
    M.ensure(e,'Unknown example.');
    const plan=node?{}:defaultPlan();
    Object.assign(plan,{kind:e.kind,order:e.degree,customField:false,excitation:!!e.excitation});
    if(e.path) plan.path=e.path.map(([label,...q])=>({label,q}));
    if(e.template) {
      const model=lattice(e.template,e.spin);
      model.name=e.name;
      model.groups[0].J=e.coupling;
      if(e.field) model.sites[0].field=[0,0,e.field/spin_g];
      if(e.classical) {
        model.classical=true;model.classicalSpace='classical_planar';
        plan.probes=[{name:'mx',operator:{kind:'spin',direction:[1,0,0]}}];
      }
      return {model,plan};
    }
    const m=S.create(e.dimension??2,e.number,e.spin);
    m.name=e.name+' · '+e.subtitle;
    m.units=e.units??1;
    if (e.ion) m.ion=e.ion;
    if (e.spin_axes) m.spin_axes=M.clone(e.spin_axes);
    Object.assign(m.symmetry.params,e.params);
    m.symmetry.orbits=[...e.letters].map(letter=>({letter,xyz:[...zero],...(e.axes?{axes:M.clone(e.axes)}:{}),...(e.g?{g:[...e.g]}:{})}));
    S.rebuild(m);
    if (!e.g) {
      m.symmetry.orbits.forEach((o,i)=>o.g=S.project(S.moment_basis(m,i),M.matrix(spin_g)));
      S.rebuild(m);
    }
    for (const [i,[a,b,shift,values,name]] of e.bonds.entries()) {
      const analysis=S.analyse({a,b,shift:[...shift]},S.context(m));
      S.addExchange(m,analysis,name||'J'+(i+1),[...values]);
    }
    if (e.supercells) m.symmetry.supercells=M.clone(e.supercells);
    S.rebuild(m);
    m.sites.forEach((site,i)=>{
      site.order=M.unit(e.order[i]);
      site.field=e.zeeman?M.mul(e.zeeman,1/spin_g):[...zero];
    });
    return {model:m,plan};
  }
  return {entries,lattice,project};
})();
if (typeof module!=='undefined') module.exports=Examples;

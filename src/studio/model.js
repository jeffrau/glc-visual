// GLC stores one representative per undirected bond. The Studio native
// spin-wave file would supply the reverse as well, and double onsite K.
export const bondId=(m,l)=>[m.sites.length,l.a,l.b,...l.shift].join('/');

export function expandModel(m, M=globalThis.Model) {
  const axes=M.periodic_axes(m.cell);
  if(!axes.length) throw Error('GLC requires a periodic direction.');
  // The complementary translations must be orthogonal to the strip
  // or slab. Otherwise GLC would use a different physical momentum.
  const cell=M.reduced_cell(m.cell);
  const mu_b=m.mu_b??1;
  const vectors=cell.vectors.map(r=>M.mul(r,m.units));
  const sites=m.sites.map((s,i)=>{
    const position=cell===m.cell?s.position:M.fractional(cell,M.cartesian(m.cell,s.position));
    const result={id:String(i),label:s.name,position,g:s.frame,field:multiply(s.field,1/mu_b)};
    if (s.anisotropy) result.anisotropy=s.anisotropy;
    if (s.onsite) result.onsite=s.onsite;
    if (!m.classical) {
      const spin=s.spin??m.spin;
      result.kind='spin';
      result.spin=Number.isInteger(spin)?String(spin):String(2*spin)+'/2';
    } else {
      result.kind=s.classicalSpace??m.classicalSpace??'classical_heisenberg';
      const axis=s.constraintAxis??[0,0,1];
      if(result.kind==='classical_planar') result.normal=axis;
      if(result.kind==='classical_ising') result.axis=axis;
    }
    return result;
  });
  const bonds=[];
  for(const {link,group,J} of M.exchanges(m)) {
    bonds.push({id:bondId(m,link),a:String(link.a),b:String(link.b),
      name:group.name,shift:axes.map(i=>link.shift[i]),J:group.formula??{constant:J}});
  }
  return {schema:1,id:'model',name:m.name,cell:{coordinates:'fractional',vectors,dimension:axes.length},
    sites,bonds,mu_b,...(m.parameters?.length?{parameters:m.parameters}:{}),
    ...(axes.length!==m.cell.dimension||m.units!==1?
      {studioCell:{dimension:m.cell.dimension,open:m.cell.open,units:m.units,
        vectors:m.cell.open?m.cell.vectors:undefined}}:{})};
}

const vec=v=>[...v,0,0].slice(0,3);
const multiply=(v,k)=>v.map(x=>x*k);
const matrix=(x,M)=>Number.isFinite(x)?M.matrix(x):structuredClone(x);
function exchange(j,values,M) {
  if (Number.isFinite(j)||Array.isArray(j)) return matrix(j,M);
  const sum=matrix(j.constant??0,M);
  M.ensure(Array.isArray(sum)&&sum.length===3&&sum.every(M.triple),'Invalid exchange matrix.');
  for(const term of j.terms||[]) {
    if (!values.has(term.parameter)) throw Error('Unknown parameter '+term.parameter);
    M.ensure(Array.isArray(term.matrix)&&term.matrix.length===3&&term.matrix.every(M.triple),'Invalid parameter matrix.');
    term.matrix.forEach((r,i)=>r.forEach((x,k)=>sum[i][k]+=values.get(term.parameter)*x));
  }
  return sum;
}

// Keep the evaluated tensor in the same place as an ordinary Studio
// exchange, so geometry, tooltips and symmetry fitting see the actual model.
export function evaluateCouplings(m,M=globalThis.Model) {
  const values=new Map();
  for(const {name,value} of m.parameters??[]) {
    M.ensure(typeof name==='string'&&name.trim()&&!values.has(name)&&Number.isFinite(value),
      'Use unique parameter names and finite values.');
    values.set(name,value);
  }
  for (const g of m.groups) if(g.formula) {
    M.ensure(!m.symmetry,'Detach shared parameters before fitting symmetry.');
    g.formula.constant??=M.matrix(0);
    g.J=exchange(g.formula,values,M);
    M.ensure(g.J.length===3&&g.J.every(M.triple),'Enter a finite exchange tensor.');
  }
}

// Earlier GLC projects remain readable. A composite model never silently
// becomes an ungrouped collection of spins.
export function importModel(raw,expansion={},overrides={},M=globalThis.Model) {
  if (raw.blocks?.length||expansion.kind==='local_product') throw Error('This project uses grouped sites. Open its calculation in Results.');
  const {sites,bonds,cell}=raw;
  const {dimension=cell.dimension??cell.vectors.length,open,units=1}=raw.studioCell??{};
  const axes=M.periodic_axes({dimension,open});
  M.ensure(axes.length===(cell.dimension??cell.vectors.length),'Inconsistent periodic axes.');
  const order=axes.concat([0,1,2].filter(i=>!axes.includes(i)));
  const undo=v=>[0,1,2].map(i=>v[order.indexOf(i)]);
  const vectors=cell.vectors.map(v=>vec(v).map(x=>x/units));
  while(vectors.length<3) vectors.push([...M.identity[vectors.length]]);
  const m={name:raw.name||'Imported model',spin:.5,units,sites:[],groups:[],mu_b:raw.mu_b??1,
    cell:{dimension,vectors:raw.studioCell?.vectors??undo(vectors),...(open?{open}:{})}};
  if(open) M.ensure(M.reduced_cell(m.cell).vectors.every((v,i)=>
    M.norm(M.sub(v,vectors[i]))<1e-9),'Cell metadata disagrees with expanded vectors.');
  M.ensure(Number.isFinite(m.mu_b)&&m.mu_b>0,'Use a positive magnetic moment scale.');
  const indices=new Map(sites.map((s,i)=>[s.id,i]));
  M.ensure(indices.size===sites.length,'Duplicate site identifier.');
  m.classical=sites.some(s=>s.kind!=='spin');
  m.sites=sites.map((s,i)=>{
    const r=vec(s.position);
    const position=cell.coordinates==='fractional'?
      (open?M.fractional(m.cell,M.cartesian({vectors},r)):r):M.fractional(m.cell,multiply(r,1/units));
    const site=M.site(i,position);
    site.name=s.label??site.name;
    site.frame=matrix(s.g??1,M);
    site.field=multiply(s.field??raw.field??[0,0,0],raw.mu_b??1);
    if(m.classical) {
      M.ensure(['classical_planar','classical_ising','classical_heisenberg'].includes(s.kind),'The visual editor supports classical Ising, planar and Heisenberg sites.');
      site.classicalSpace=s.kind;
      if(s.axis||s.normal) site.constraintAxis=s.axis??s.normal;
    } else site.spin=M.readNumber(String(s.spin));
    if (s.onsite) site.onsite=s.onsite;
    if (s.anisotropy) site.anisotropy=s.anisotropy;
    if (expansion.axes?.[i]) site.order=expansion.axes[i];
    if (expansion.reference_fields?.[i]) {
      site.referenceStrength=M.norm(expansion.reference_fields[i]);
      site.order=M.unit(expansion.reference_fields[i]);
    }
    return site;
  });
  if(m.sites.length) {
    const key=m.classical?'classicalSpace':'spin';
    m[key]=m.sites[0][key];
    if(m.sites.every(s=>s[key]===m[key])) for (const s of m.sites) delete s[key];
  }
  const values=new Map((raw.parameters??[]).map(p=>[p.name,Object.hasOwn(overrides??{},p.name)?overrides[p.name]:p.value]));
  M.ensure(values.size===(raw.parameters??[]).length,'Duplicate parameter name.');
  M.ensure(Object.keys(overrides??{}).every(key=>values.has(key)),'Unknown parameter override.');
  if(values.size) m.parameters=Array.from(values,([name,value])=>({name,value}));
  for (const b of bonds) {
    const J=exchange(b.J,values,M);
    const name=b.name||b.J?.terms?.[0]?.parameter||'J'+(m.groups.length+1);
    const formula=b.J?.terms?.length?structuredClone(b.J):undefined;
    let g=m.groups.find(g=>(g.sourceName??g.name)===name&&JSON.stringify(g.J)===JSON.stringify(J)
      && JSON.stringify(g.formula)===JSON.stringify(formula));
    if(!g) {
      let label=name;
      for(let i=2;m.groups.some(g=>g.name===label);i++) label=name+'_'+i;
      g={name:label,sourceName:name,J,links:[],...(formula?{formula}:{})};m.groups.push(g);
    }
    g.links.push({a:indices.get(b.a),b:indices.get(b.b),shift:undo(vec(b.shift))});
  }
  for(const g of m.groups) delete g.sourceName;
  evaluateCouplings(m,M);
  return M.validate(m);
}

export function remapLegacyProbes(plan,snapshot,model) {
  const key=(a,b,shift)=>JSON.stringify([a,b,...vec(shift)]);
  const indices=new Map(snapshot.sites.map((s,i)=>[s.id,i]));
  const original=new Map(snapshot.bonds.map((b,i)=>[
    key(indices.get(b.a),indices.get(b.b),b.shift),String(b.id??i)]));
  const ids=new Map();
  for(const g of model.groups) for(const link of g.links) {
    const shift=link.shift.filter((_,i)=>!model.cell.open?.[i]);
    ids.set(original.get(key(link.a,link.b,shift)),bondId(model,link));
  }
  if(model.cell.open) {
    const all=[0,1,2],periodic=all.filter(i=>i<model.cell.dimension&&!model.cell.open[i]);
    const basis=periodic.concat(all.filter(i=>!periodic.includes(i)));
    const undo=v=>all.map(i=>vec(v)[basis.indexOf(i)]);
    if(plan.excitation) for(const pt of plan.path) pt.q=undo(pt.q);
    if(plan.covariance) plan.momenta=plan.momenta.map(undo);
  }
  for(const {operator} of plan.probes) {
    if(operator.weights) operator.weights=Object.fromEntries(snapshot.sites.map((s,i)=>[String(i),operator.weights[s.id]??0]));
    if(operator.bonds) operator.bonds=operator.bonds.map(id=>{
      if(!ids.has(String(id))) throw Error('Unknown bond in imported operator.');
      return ids.get(String(id));
    });
  }
  return plan;
}

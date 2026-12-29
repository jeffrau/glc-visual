"use strict";
// Moyo's Wyckoff coordinates are conventional. The editor resolves the cell
// and every directed bond in one primitive basis before export.
const Symmetry=(()=>{
const M=typeof module!=='undefined'?require('./model.js'):Model;
const shared=typeof module!=='undefined'?require('../crystal-symmetry.js'):crystal_symmetry;
if (shared.version!==1) throw Error('The Studio editor requires crystal-symmetry protocol version 1.');
function request(op,args) {
  const reply=shared.request({...args,version:1,op});
  if (!reply.ok) throw Object.assign(Error(reply.error.message),reply.error);
  return reply.result;
}
const {sub,dot,ensure,transpose,identity}=M;
const apply=(a,v)=>a.map(row=>dot(row,v));
const product=(a,b)=>a.map(row=>apply(transpose(b),row));
const angle=k=>({alpha:'α',beta:'β',gamma:'γ'})[k]||k;
const tables={2:[null],3:[null]},centering={};
for (const g of request('group_index')) {
  g.parameters=g.parameters.map(angle);
  tables[g.dimension][g.number]=g;
  centering[g.centering]=g.primitive;
}
const fields=(d,info)=>info.parameters;
const byModel=m=>tables[m.cell.dimension]?.[m.symmetry.number];
const entry=(info,letter)=>info.sites.find(w=>w[1]===letter);
const defaults=(d,info)=>Object.fromEntries(fields(d,info).map(k=>[k,'abc'.includes(k)?1:90]));
const fixed_gamma=info=>['Hexagonal','Trigonal'].includes(info.system)?120:90;
// A conventional length can occupy a primitive component only when that
// translation is unmixed and the axis stays aligned for every allowed metric.
// An oblique cell at 90° still needs an independent conventional b.
function parameter_slots(d,info) {
  const keys=fields(d,info),slots={},P=centering[info.centering];
  const aligned=[true,!keys.includes('γ') && fixed_gamma(info)===90,
    !keys.includes('α') && !keys.includes('β')];
  for (const key of keys) {
    const col='abc'.indexOf(key);
    if (!aligned[col]) continue;
    const row=P.findIndex(r=>r.every((x,j)=>x===identity[col][j]));
    if (row>=0 && row<d) slots[3*row+col]=key;
  }
  return {slots,extra:keys.filter(k=>!Object.values(slots).includes(k))};
}

function specification(d,info,params,setting={}) {
  const values={};
  for (const k of fields(d,info)) {
    ensure(Number.isFinite(params?.[k]),'Enter a value for '+k+'.');
    values[k]=params[k];
  }
  return {dimension:d,group_number:info.number,hall:info.hall,params:values,setting};
}
function geometry(d,info,params,setting) {
  const args=specification(d,info,params,setting);
  const {vectors,from_conventional,origin}=request('geometry',args);
  return {vectors,fromConventional:from_conventional,origin,args};
}
function expand(d,info,g,orbit) {
  return request('expand_orbits',{...g.args,orbits:[orbit]}).sites;
}
// Earlier saved projects used Vista's TeX representation names.
function doublet_key(key) {
  return key.replaceAll('}\\Gamma','}+\\Gamma').replaceAll('\\Gamma','G').replace(/_\{([0-9gu]+)\}/g,'$1');
}
function migrate_doublets(m) {
  for (const orbit of m.symmetry.orbits) {
    if (orbit.doublet && orbit.doublet.includes('_')) orbit.doublet=doublet_key(orbit.doublet);
  }
}
const representations=new Map();
function site_info(m,orbit) {
  const {dimension}=m.cell,{number,orbits}=m.symmetry,letter=orbits[orbit].letter;
  const key=[dimension,number,letter].join('/');
  if (!representations.has(key)) {
    const data=request('catalogue',{dimension,group_number:number,letter});
    representations.set(key,{...data,doublets:()=>data.doublets});
  }
  return representations.get(key);
}
function input(m) {
  const {params,setting,orbits}=m.symmetry;
  migrate_doublets(m);
  for (const o of orbits) ensure(M.triple(o.xyz),'Enter three finite Wyckoff coordinates.');
  return {...specification(m.cell.dimension,byModel(m),params,setting),orbits,spin_axes:m.spin_axes};
}
// Keep one set of native operations per expanded model. Keys for the editor
// are directed, including the integer translation, even for self-images.
const cache=new WeakMap(),analyses=new WeakMap(),parents=new WeakMap(),actions=new WeakMap();
const cells=()=>typeof module!=='undefined'?require('./supercell.js'):Supercell;
function primitive(m) {
  const {supercells,...symmetry}=m.symmetry;
  return rebuild({...m,cell:{dimension:m.cell.dimension},symmetry,sites:[],groups:[]});
}
function parent(m) {
  if (!m.symmetry?.supercells) return m;
  if (!parents.has(m)) parents.set(m,primitive(m));
  return parents.get(m);
}
// Studio interprets each wave in the preceding cell's primitive basis.
// Python retains the original conventional hkl basis through every step.
function construction(m) {
  const {params,setting,supercells}=m.symmetry,d=m.cell.dimension;
  const geo=geometry(d,byModel(m),params,setting);
  let basis=transpose(geo.fromConventional),vectors=geo.vectors;
  const steps=supercells.map(({q,transform})=>{
    const hkl=q?.map(h=>apply(basis,h));
    const rows=transform||request('supercell',{dimension:d,vectors,q,max_cells:m.sites.length}).transform;
    vectors=product(rows,vectors);
    basis=product(basis,transpose(M.reciprocal({vectors:rows})));
    return {transform:rows,q,hkl};
  });
  return {steps,basis};
}
// The parent acts on the independent couplings. Only its compatible
// operations and translations act on an order in this magnetic cell.
function copy_order(m) {
  const layout=m.symmetry.supercells?.[0].layout;
  if (!layout) return null;
  return m.sites.map((_,i)=>i-i%layout.length+layout[i%layout.length].index);
}
function time_actions(m) {
  const first=context(m)[0],order=copy_order(m),time=[];
  m.sites.forEach((_,i)=>time[order?order[i]:i]=first.time[i%first.time.length]);
  return time;
}
function cell_operations(m) {
  if (!m.symmetry.supercells) return context(m);
  if (!actions.has(m)) {
    const order=copy_order(m),time=time_actions(m);
    const ops=request('supercell_operations',{...input(m),vectors:m.cell.vectors,
      positions:m.sites.map((s,i)=>order?m.sites[order[i]].position:s.position)});
    actions.set(m,ops.map(({r,w,sites,spin,...op})=>{
      const mapped=[],rotations=[];
      for (const [k,{i,shift}] of sites.entries()) {
        const j=order?order[k]:k;
        mapped[j]={i:order?order[i]:i,shift};rotations[j]=spin[k];
      }
      return {...op,R:r,W:w,time,sites:mapped,spin:rotations};
    }));
  }
  return actions.get(m);
}
const key=l=>[l.a,l.b,...l.shift].join(',');
const spin_map=(op,i)=>op.spin[i];
const time_map=(op,i)=>op.time[i];
function remember(data,bond) {
  const {ref,basis}=bond;
  const pseudo=!!(data.pseudo[ref.a]||data.pseudo[ref.b]);
  if (pseudo) for (const term of basis) term.initial=0;
  const members=bond.members.map(({a,b,shift,left,right})=>({link:{a,b,shift},left,right}));
  const analysis={ref,basis,pseudo,members};
  data.bonds.set(key(ref),analysis);
  return analysis;
}
function register(m,args,result) {
  const time=result.sites.map(s=>s.time);
  const ops=result.operations.map(({r,w,...op})=>({...op,R:r,W:w,time}));
  const pseudo=result.sites.map(s=>!!args.orbits[s.orbit].doublet);
  const data={args,pseudo,moments:result.moments,bonds:new Map()};
  for (const bond of result.bonds||[]) remember(data,bond);
  analyses.set(ops,data);
  cache.set(m,ops);
  return ops;
}
function context(m) {
  if (m.symmetry.supercells) return context(parent(m));
  if (cache.has(m)) return cache.get(m);
  const args=input(m);
  return register(m,args,request('expand_orbits',args));
}
function analyse({a,b,shift},ops) {
  const data=analyses.get(ops),ref={a,b,shift};
  return data.bonds.get(key(ref))||remember(data,request('bond_orbits',{...data.args,bonds:[ref]})[0]);
}
// Site and bond arrays are copy-major. A translated bond keeps the
// parent tensor action, including when its endpoint wraps into a new cell.
function magnetic_analysis(m,analysis,links) {
  const steps=m.symmetry.supercells;
  if (!steps) return analysis;
  if (!links) {
    const trial={...parent(m),groups:[{name:'Preview',...evaluate(analysis,analysis.basis.map(()=>0))}]};
    links=cells().replay(trial,steps).groups[0].links;
  }
  const members=links.map(({a,b,shift},i)=>({...analysis.members[i%analysis.members.length],link:{a,b,shift}}));
  return {...analysis,ref:members[0].link,members};
}
function group_analysis(m,i) {
  return magnetic_analysis(m,analyse(parent(m).groups[i].links[0],context(m)),m.groups[i].links);
}
function moment_basis(m,orbit) {
  const data=analyses.get(context(m));
  return data.moments[orbit].map(b=>({...b,initial:Number(!m.symmetry.orbits[orbit].doublet&&['gxx','gyy','gzz'].includes(b.label))}));
}
// Symbolic tensor columns use the same member actions as numeric values.
function imageBasis({basis,members},index) {
  const {left,right}=members[index];
  const tensors=request('image_basis',{basis:basis.map(b=>b.tensor),left,right});
  return tensors.map((t,i)=>[basis[i].label,t.flat()]);
}
function evaluate({basis,members},values) {
  ensure(Array.isArray(values)&&values.length===basis.length&&values.every(Number.isFinite),'Check the independent exchange parameters.');
  const tensors=request('evaluate',{basis:basis.map(b=>b.tensor),members,values});
  const links=members.map(({link},i)=>({...link,J:tensors[i]}));
  return {J:links[0].J,links};
}
function single_ion(m,i) {
  const base=parent(m),a=base.sites.findIndex(t=>t.orbit===i);
  return analyse({a,b:a,shift:[0,0,0]},context(base));
}
function project(basis,tensor) {
  return request('project',{basis:basis.map(b=>b.tensor),tensor});
}
function available(m,shells) {
  m=parent(m);
  const ops=context(m),data=analyses.get(ops);
  const used=new Set(m.groups.flatMap(g=>g.links.map(M.key))),out=[];
  const bonds=shells.flatMap(s=>s.links).filter(l=>!used.has(M.key(l))&&!data.bonds.has(key(l)));
  if (bonds.length) for (const b of request('bond_orbits',{...data.args,bonds})) remember(data,b);
  for (const [i,s] of shells.entries()) for (const l of s.links) {
    if (used.has(M.key(l))) continue;
    const orbit=analyse(l,ops);
    for(const member of orbit.members) used.add(M.key(member.link));
    out.push({...orbit,shell:i+1,distance:s.distance});
  }
  return out;
}
// Site data particular to a linked-cluster calculation survive an orbit rebuild.
function extras(site) {
  return Object.fromEntries(['spin','referenceStrength','classicalSpace','constraintAxis','onsite'].filter(k=>site?.[k]!==undefined).map(k=>[k,site[k]]));
}
function rebuild(m) {
  const d=m.cell.dimension,s=m.symmetry,info=byModel(m);
  ensure(info && Number.isInteger(s.number)&&Array.isArray(s.orbits)&&Array.isArray(s.terms),'Choose a valid symmetry group.');
  if (s.supercells) {
    ensure(Array.isArray(s.supercells)&&s.supercells.length,'Invalid magnetic cell history.');
    if (!s.orbits.length) delete s.supercells;
    else {
      const base=primitive(m),first=s.supercells[0],layout=first.layout;
      if (layout) ensure(Array.isArray(layout)&&layout.length&&Number.isSafeInteger(first.parent_size)&&
        first.parent_size>0&&layout.length%first.parent_size===0,'Invalid recovered cell layout.');
      if (layout && base.sites.length>first.parent_size) {
        const n=first.parent_size,updated=[];
        let next=layout.length;
        for (let i=0;i<layout.length;i+=n) {
          updated.push(...layout.slice(i,i+n));
          for (let j=n;j<base.sites.length;j++) updated.push({index:next++,shift:[0,0,0]});
        }
        first.layout=updated;first.parent_size=base.sites.length;
      }
      const expanded=cells().replay(base,s.supercells);
      const size=first.layout?.length||base.sites.length,copies=expanded.sites.length/size;
      const oldSize=m.sites.length/copies,shared=!M.local_fields(m)&&m.sites[0]?.field;
      // Adding or removing a whole Wyckoff orbit changes the stride of
      // every copy. Keep order and local fields attached to their site.
      for (const [i,site] of expanded.sites.entries()) {
        const j=i%size,old=j<oldSize&&m.sites[Math.floor(i/size)*oldSize+j];
        if (old) {site.order=old.order;site.field=old.field;Object.assign(site,extras(old));}
        else if (shared) site.field=[...shared];
      }
      if (m.cell.open) expanded.cell.open=m.cell.open;
      m.cell=expanded.cell;m.sites=expanded.sites;m.groups=expanded.groups;
      parents.set(m,base);actions.delete(m);
      return M.validate(m);
    }
  }
  const args=input(m);
  const result=request('expand_orbits',{...args,terms:s.terms});
  const prior=m.sites,shared_field=!M.local_fields(m)&&prior[0]?.field;
  m.cell={dimension:d,vectors:result.vectors,...(m.cell.open?{open:m.cell.open}:{})};

  // Native expansion preserves the member indices and shifts of a fitted
  // manual cell. Display names, order and fields belong to the editor.
  const labels=new Map(s.orbits.flatMap(o=>o.members?.map(t=>[t.index,t.name])||[]));
  const names=new Set(labels.values()),counts=s.orbits.map(()=>0),sizes=s.orbits.map(()=>0);
  for (const site of result.sites) sizes[site.orbit]++;
  m.sites=result.sites.map(({position,orbit,offset,axes,frame},i)=>{
    const base=String.fromCharCode(65+orbit%26)+(orbit>=26?'_'+(orbit+1)+'_':'')+
      (sizes[orbit]>1?++counts[orbit]:'');
    let name=labels.has(i)?labels.get(i):base;
    if (!labels.has(i)) for (let n=2;names.has(name);n++) name=base+'_'+n;
    names.add(name);
    const order=prior[i]?.order||[0,0,1];
    const field=prior[i]?.field||(shared_field?[...shared_field]:[0,0,0]);
    return {name,position,orbit,offset,axes,frame,order,field,...extras(prior[i])};
  });
  m.groups=result.bonds.map((bond,i)=>{
    const links=bond.members.map(({a,b,shift,tensor})=>({a,b,shift,J:tensor}));
    return {name:s.terms[i].name,J:links[0].J,links};
  });
  register(m,args,result);
  for (const [i,o] of s.orbits.entries()) if (o.anisotropy!==undefined) {
    const {links}=evaluate(single_ion(m,i),o.anisotropy);
    for (const {a,J} of links) m.sites[a].anisotropy=M.symmetric(J);
  }
  M.validate(m);
  return m;
}
function addExchange(m,analysis,name,values) {
  const {a,b,shift}=analysis.ref;
  const ref={a,b,shift:sub(shift,sub(m.sites[b].offset,m.sites[a].offset))};
  m.symmetry.terms.push({name,ref,values});
}
function removeOrbit(m,i) {
  const map=[];
  const first=m.symmetry.supercells?.[0];
  if (first?.layout) {
    const indices=new Map();
    first.layout=first.layout.filter(t=>m.sites[t.index].orbit!==i);
    first.layout.map(t=>t.index).sort((a,b)=>a-b).forEach((id,k)=>indices.set(id,k));
    for (const row of first.layout) row.index=indices.get(row.index);
  }
  let count=0;
  m.sites=m.sites.filter((s,j)=>{
    if(s.orbit===i) return false;
    map[j]=count++;return true;
  });
  if (first?.layout) {
    map.length=0;count=0;
    parent(m).sites.forEach((s,j)=>{if (s.orbit!==i) map[j]=count++;});
    first.parent_size=count;
  }
  m.symmetry.orbits.splice(i,1);
  for (const o of m.symmetry.orbits) for (const member of o.members||[]) member.index=map[member.index];
  m.symmetry.terms=m.symmetry.terms.filter(({ref})=>{
    if (map[ref.a]==null||map[ref.b]==null) return false;
    ref.a=map[ref.a];ref.b=map[ref.b];return true;
  });
}
function create(d,number,spin=.5) {
  const info=tables[d][number];
  const symmetry={number,orbits:[],terms:[],params:defaults(d,info)};
  return rebuild({name:info.hm.replaceAll(' ', '')+' model',spin,units:1,
    cell:{dimension:d},symmetry,sites:[],groups:[]});
}
function detach(model,remember=false) {
  const m=M.clone(model);
  const time=time_actions(model);
  if (remember) m.source_symmetry=m.symmetry;
  delete m.symmetry;
  m.sites.forEach((s,i)=>{
    if (model.symmetry.orbits[s.orbit].doublet) s.time=time[i];
    delete s.orbit;delete s.offset;
  });
  const names=new Set(m.groups.map(g=>g.name));
  m.groups=m.groups.flatMap(g=>{
    const distinct=[];
    for(const {a,b,shift,J} of g.links) {
      let target=distinct.find(h=>h.J.every((row,i)=>row.every((x,j)=>x===J[i][j])));
      if (!target) {
        let name=g.name;
        if (distinct.length) {
          let i=2;
          while(names.has(name)) name=g.name+'_'+i++;
          names.add(name);
        }
        target={name,links:[],J};distinct.push(target);
      }
      target.links.push({a,b,shift});
    }
    return distinct;
  });
  return M.validate(m);
}
function set_doublet(m,i,key) {
  const orbit=m.symmetry.orbits[i],ref=m.sites.find(s=>s.orbit===i);
  const g=product(ref.frame,transpose(m.spin_axes||identity)),prior=parent(m).groups,terms=m.symmetry.terms;
  if (key) orbit.doublet=key;else delete orbit.doublet;
  const K=parent(m).sites.find(s=>s.orbit===i).anisotropy;
  delete orbit.anisotropy;
  delete orbit.g;
  m.symmetry.terms=[];rebuild(m);
  orbit.g=project(moment_basis(m,i),g);
  if (K) orbit.anisotropy=project(single_ion(m,i).basis,K);
  for (const [k,term] of terms.entries()) {
    const l=prior[k].links[0];
    if (m.sites[l.a].orbit===i||m.sites[l.b].orbit===i)
      term.values=project(analyse(l,context(m)).basis,l.J);
  }
  m.symmetry.terms=terms;
  return rebuild(m);
}
return {shared,request,single_ion,time_actions,angle,apply,product,spin_map,time_map,site_info,set_doublet,project,tables,centering,byModel,fields,defaults,fixed_gamma,parameter_slots,entry,create,expand,geometry,context,analyse,available,imageBasis,evaluate,addExchange,removeOrbit,rebuild,detach,extras,moment_basis,parent,construction,cell_operations,group_analysis,magnetic_analysis};
})();
if (typeof module!=='undefined') module.exports=Symmetry;

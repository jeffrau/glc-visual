"use strict";
// Inverse of the Wyckoff and exchange editors. A candidate is accepted only
// after expanding it back into the original cell and checking every image.
const Constraints=(()=>{
const M=typeof module!=='undefined'?require('./model.js'):Model;
const S=typeof module!=='undefined'?require('./symmetry.js'):Symmetry;
const {clone,identity,add,sub,mul,transpose,ensure}=M;
const {product}=S;
const zero=[0,0,0];
function near(a,b) {
  if (Array.isArray(a[0])) return a.every((row,i)=>near(row,b[i]));
  return a.every((v,i)=>Math.abs(v-b[i])<=1e-11*Math.max(1,Math.abs(v)));
}
// A small energy scale must not make an incompatible tensor appear zero.
function same_tensor(A,B) {
  const a=A.flat(),b=B.flat(),scale=Math.max(...a.map(Math.abs),...b.map(Math.abs));
  return a.every((x,i)=>Math.abs(x-b[i])<=1e-12*scale);
}
// Match just the edited orbit, so changing a free coordinate cannot silently
// relabel an unchanged equivalent site or exchange.
function identify(m,s,ids,letter) {
  const positions=ids.map(i=>m.sites[i].position);
  const rows=S.request('identify',{dimension:m.cell.dimension,group_number:s.number,
    params:s.params,setting:s.setting,positions});
  ensure(rows.length===1&&rows[0].letter===letter,'The sites no longer form the original Wyckoff orbit.');
  for (const member of rows[0].members) {
    member.index=ids[member.index];
    member.name=m.sites[member.index].name;
  }
  return rows[0];
}

function fit_ions(m,next) {
  const base=S.parent(next),layout=next.symmetry.supercells?.[0].layout;
  for (const [i,o] of next.symmetry.orbits.entries()) {
    const a=base.sites.findIndex(s=>s.orbit===i),site=m.sites[layout?layout[a].index:a];
    const K=site.anisotropy;
    if (!K) delete o.anisotropy;
    else if (!base.sites[a].anisotropy||!same_tensor(K,base.sites[a].anisotropy))
      o.anisotropy=S.project(S.single_ion(next,i).basis,K);
  }
  S.rebuild(next);
  for (const [i,s] of m.sites.entries()) {
    const K=next.sites[i].anisotropy;
    ensure(s.anisotropy?K&&same_tensor(K,s.anisotropy):!K,'Single-ion anisotropy on '+s.name+' does not obey the group.');
  }
}

function fit_sites(m,next) {
  const s=next.symmetry;
  ensure(m.sites.length===next.sites.length,'The number of sites changed.');
  let changed=false;
  for (const [i,o] of s.orbits.entries()) {
    const ids=next.sites.flatMap((site,k)=>site.orbit===i?[k]:[]);
    const first=ids[0],ref=m.sites[first];
    if (ids.some(k=>!near(m.sites[k].position,next.sites[k].position))) {
      Object.assign(o,identify(m,s,ids,o.letter));changed=true;
    } else if (ids.some(k=>m.sites[k].name!==next.sites[k].name)) {
      // Keep the chosen crystallographic representative when only labels changed.
      o.members??=ids.map(index=>({index}));
      for (const member of o.members) member.name=m.sites[member.index].name;
      changed=true;
    }
    if (ref.axes&&!near(ref.axes,next.sites[first].axes)) {o.axes=clone(ref.axes);changed=true;}
    if (!same_tensor(ref.frame,next.sites[first].frame)) {
      const tensor=product(ref.frame,transpose(m.spin_axes||identity));
      o.g=S.project(S.moment_basis(next,i),tensor);
      changed=true;
    }
  }
  if (changed) S.rebuild(next);
  const op=S.context(next)[0];
  for (const [i,site] of m.sites.entries()) {
    const t=next.sites[i];
    ensure(site.name===t.name&&near(site.position,t.position),'A site moved outside its orbit.');
    ensure(same_tensor(site.frame,t.frame)&&(!site.axes||near(site.axes,t.axes))&&
      near(site.time||identity.map(v=>mul(v,-1)),S.time_map(op,i)),
      'The axes, magnetic response or time reversal at '+site.name+' are incompatible.');
  }
}

function fit_bonds(m,next,prior) {
  const ops=S.context(next),bonds=new Map(),names=new Set();
  for (const group of m.groups) for (const link of group.links)
    bonds.set(M.key(link),{link,name:group.name,J:M.matrix(group.J)});
  const original=new Map(prior.map(term=>{
    const {a,b,shift}=term.ref;
    return [M.key({a,b,shift:add(shift,sub(next.sites[b].offset,next.sites[a].offset))}),term];
  }));
  for (const [key,{link,J,name}] of bonds) {
    const analysis=S.analyse(link,ops),old=original.get(key);
    let values=old?.values;
    if (!values||values.length!==analysis.basis.length||!same_tensor(S.evaluate(analysis,values).J,J))
      values=S.project(analysis.basis,J);
    const group=S.evaluate(analysis,values);
    for (const image of group.links) {
      const id=M.key(image),target=bonds.get(id);
      ensure(target,'An equivalent bond of '+name+' is missing.');
      const same=image.a===target.link.a&&near(image.shift,target.link.shift);
      ensure(same_tensor(image.J,same?target.J:transpose(target.J)),
        'The exchange tensors in '+name+' do not obey the group.');
      bonds.delete(id);
    }
    let label=name;
    for (let n=2;names.has(label);n++) label=name+'_'+n;
    names.add(label);
    S.addExchange(next,analysis,label,values);
  }
}

function fit(m,symmetry) {
  const next=clone(m),prior=symmetry.terms;
  delete next.source_symmetry;
  next.symmetry={...symmetry,terms:[]};
  S.rebuild(next);
  ensure(near(m.cell.vectors,next.cell.vectors),'The lattice vectors changed.');
  fit_sites(m,next);
  fit_ions(m,next);
  fit_bonds(m,next,prior);
  return S.rebuild(next);
}
const params=fit=>Object.fromEntries(Object.entries(fit.params).map(([key,x])=>[S.angle(key),x]));
function placement(fit) {
  const setting={};
  if (fit.acute) setting.acute=true;
  if (!near(fit.orientation,identity)) setting.orientation=fit.orientation;
  if (!near(fit.origin,zero)) setting.origin=fit.origin;
  return setting;
}
// A magnetic cell need not have the parent's metric or Wyckoff positions.
// Restore its construction only if every physical site and bond still fits.
function restore_supercell(m,symmetry) {
  const next=clone(m);
  delete next.source_symmetry;
  next.symmetry=symmetry;
  S.rebuild(next);
  ensure(near(m.cell.vectors,next.cell.vectors),'The magnetic lattice vectors changed.');
  ensure(m.sites.length===next.sites.length,'The number of magnetic sites changed.');
  fit_ions(m,next);
  const time=S.time_actions(next);
  for (const [i,site] of m.sites.entries()) {
    const t=next.sites[i];
    ensure(site.name===t.name&&near(site.position,t.position)&&same_tensor(site.frame,t.frame)&&
      (!site.axes||near(site.axes,t.axes))&&near(site.time||identity.map(v=>mul(v,-1)),time[i]),
      'Site '+site.name+' no longer matches its parent image.');
  }
  const bonds=new Map();
  for (const g of m.groups) for (const l of g.links) bonds.set(M.key(l),{link:l,J:M.matrix(g.J)});
  function tensor(l) {
    const b=bonds.get(M.key(l));
    ensure(b,'An equivalent bond of the parent crystal is missing.');
    return b.link.a===l.a&&near(b.link.shift,l.shift)?b.J:transpose(b.J);
  }
  for (const [i,g] of next.groups.entries()) {
    const J=tensor(g.links[0]);
    if (!same_tensor(g.J,J)) symmetry.terms[i].values=S.project(S.group_analysis(next,i).basis,J);
  }
  S.rebuild(next);
  for (const g of next.groups) for (const l of g.links) {
    ensure(same_tensor(tensor(l),l.J),'The exchange tensors in '+g.name+' do not obey the parent group.');
    bonds.delete(M.key(l));
  }
  ensure(!bonds.size,'The magnetic cell has additional bonds.');
  return next;
}
function restore(m) {
  const s=clone(m.source_symmetry),d=m.cell.dimension,info=S.tables[d]?.[s.number];
  ensure(info,'The cell dimension changed.');
  if (s.supercells) return restore_supercell(m,s);
  if (!near(S.geometry(d,info,s.params,s.setting).vectors,m.cell.vectors)) {
    const metric=S.request('fit_metric',{dimension:d,group_number:s.number,vectors:m.cell.vectors,
      sites:[],bonds:[],tolerance:1e-11});
    s.params=params(metric);
    const setting=placement(metric);
    if (s.setting?.origin) setting.origin=s.setting.origin;
    if (Object.keys(setting).length) s.setting=setting;
    else delete s.setting;
  }
  return fit(m,s);
}

// Recovery uses the full editor bond list, including any cut edges, so the
// same model can later be closed again. A valid Hamiltonian can have display
// axes or explicit zero bonds that require a lower-symmetry representation.
function recover_parent(m,args,doublets) {
  const found=S.request('recover_parent',{...args,layout:true,doublets});
  const {group_number:number,orbits,input_transform:transform,input_sites,layout,frames}=found;
  const setting=placement(found),symmetry={number,orbits,params:params(found),terms:[],
    ...(Object.keys(setting).length?{setting}:{})};
  const original=frames.map((_,i)=>m.sites[input_sites.findIndex(t=>t.i===i)]);
  for (const o of orbits) for (const member of o.members) member.name=original[member.index].name;
  if (near(transform,identity)&&!doublets) return fit(m,symmetry);
  const base=S.rebuild({...clone(m),sites:[],groups:[],cell:{dimension:m.cell.dimension},symmetry});
  for (const [i,o] of orbits.entries()) {
    const j=base.sites.findIndex(t=>t.orbit===i);
    if (original[j].axes) o.axes=clone(original[j].axes);
  }
  S.rebuild(base);
  for (const [i,o] of orbits.entries()) {
    const j=base.sites.findIndex(t=>t.orbit===i);
    o.g=S.project(S.moment_basis(base,i),product(frames[j],transpose(m.spin_axes||identity)));
  }
  S.rebuild(base);
  const names=new Map();
  for (const g of m.groups) for (const link of g.links) {
    const a=input_sites[link.a],b=input_sites[link.b];
    const shift=add(sub(b.shift,a.shift),S.apply(transpose(transform),link.shift));
    names.set(M.key({a:a.i,b:b.i,shift}),g.name);
  }
  const unique=new Map();
  for (const {a,b,shift,tensor} of found.directed_bonds) {
    if (a===b&&!shift.some(Boolean)) continue;
    const link={a,b,shift},id=M.key(link);
    if (!unique.has(id)) unique.set(id,{name:names.get(id)||'J',J:tensor,links:[link]});
  }
  fit_bonds({groups:[...unique.values()]},base,[]);
  const next=clone(m);
  delete next.source_symmetry;
  if (!near(transform,identity)) {
    for (const row of layout) row.name=m.sites[row.index].name;
    symmetry.supercells=[{transform,layout,parent_size:base.sites.length}];
  }
  next.symmetry=symmetry;
  S.rebuild(next);
  // Verify every translated image, including explicitly present zero bonds.
  ensure(near(m.cell.vectors,next.cell.vectors),'The recovered translations changed.');
  fit_ions(m,next);
  const time=S.time_actions(next);
  for (const [i,t] of next.sites.entries()) {
    const site=m.sites[i];
    ensure(site.name===t.name&&near(site.position,t.position)&&same_tensor(site.frame,t.frame)&&
      (!site.axes||near(site.axes,t.axes))&&
      (doublets&&!site.time||near(site.time||identity.map(v=>mul(v,-1)),time[i])),
      'The axes or moment tensor at '+site.name+' do not match the parent.');
  }
  const links=new Map(m.groups.flatMap(g=>g.links.map(l=>[M.key(l),{...l,J:M.matrix(g.J)}])));
  for (const g of next.groups) for (const l of g.links) {
    const t=links.get(M.key(l));
    ensure(t&&same_tensor(l.J,t.a===l.a&&near(t.shift,l.shift)?t.J:transpose(t.J)),
      'An exchange is inconsistent with the recovered parent.');
    links.delete(M.key(l));
  }
  ensure(!links.size,'The recovered model omits an exchange.');
  return next;
}
function search(m,doublets) {
  const bonds=m.groups.flatMap(g=>g.links.map(l=>({...l,tensor:M.matrix(g.J)})));
  for (const [a,t] of m.sites.entries()) if (t.anisotropy)
    bonds.push({a,b:a,shift:[0,0,0],tensor:t.anisotropy.map(row=>mul(row,2))});
  const args={dimension:m.cell.dimension,vectors:m.cell.vectors,sites:m.sites,
    spin_axes:m.spin_axes,bonds,tolerance:1e-11};
  // On an empty Bravais lattice a single origin represents the translation
  // lattice. Use its metric and setting only. No physical orbit is added.
  const empty=!m.sites.length;
  if (empty) args.sites=[M.site(0,zero)];
  else try { return recover_parent(m,args,doublets); }
  catch (error) {
    if (doublets) throw error;
    // Display axes, explicit zeros or a nonstandard choice of primitive
    // images can require the original fixed-basis subgroup.
  }
  let previous;
  for (let skip=0;;skip++) {
    let recovered;
    try { recovered=S.request('recover',{...args,skip}); }
    catch (e) {
      if (previous&&e.field==='sites') throw previous;
      throw e;
    }
    const {group_number:number}=recovered,setting=placement(recovered);
    const orbits=empty?[]:recovered.orbits;
    for (const orbit of orbits) for (const member of orbit.members)
      member.name=m.sites[member.index].name;
    try {
      return fit(m,{number,params:params(recovered),orbits,terms:[],
        ...(Object.keys(setting).length?{setting}:{})});
    } catch (e) {
      if (number===1) throw e;
      previous=e;
    }
  }
}
return {restore,search};
})();
if (typeof module!=='undefined') module.exports=Constraints;

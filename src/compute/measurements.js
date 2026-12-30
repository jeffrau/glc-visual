import {coord,operatorTex as opName} from '../ui/math.js';

export const types = {
  spin:'Spin projection', moment:'Magnetic moment', bond:'Bond correlation',
  bond_energy:'Bond energy', onsite:'On-site matrix'
};
const axis = i => [0,1,2].map(j=>Number(i===j));
const dimension = site => {
  const [a,b=1]=String(site.spin).split('/').map(Number);
  return 2*a/b+1;
};
export const canUseMatrices = model => model.sites.length && model.sites.every(s=>s.kind==='spin' && dimension(s)<=32);
export const pairKey = (i,j)=>[Math.min(i,j),Math.max(i,j)].join('/');
export const pairs = probes=>probes.flatMap((_,i)=>probes.slice(i).map((_,j)=>[i,i+j]));
const basis = m=>m.sites.map(s=>s.id);
const sameKeys=(a,b)=>a.length===b.length && b.every(k=>a.includes(k));

export function makeOperator(kind,model) {
  if (kind==='bond') return {kind,tensor:1};
  if (kind==='bond_energy') return {kind};
  if (kind==='onsite') {
    const matrices=model.sites.map(s=>{
      const d=dimension(s);
      return Array.from({length:d},(_,i)=>Array.from({length:d},(_,j)=>i===j?(d-1)/2-i:0));
    });
    return {kind,matrices};
  }
  return {kind,direction:axis(2)};
}

export function initialMeasurements() {
  return {
    probes:[{name:'mz',operator:makeOperator('spin')}], response:'all', pairs:new Set(),
    covariance:false, momenta:[[0,0,0]], excitation:false, dsf:false, neutron:false, mean:'', field:''
  };
}

export function restoreMeasurements(items,thermal) {
  const state=initialMeasurements();
  const probes=new Map(), selected=[];
  for (const item of items) {
    if (item.kind==='observable'||item.kind==='expectation') {
      probes.set(item.name,item.operator);
      if (!thermal) state.mean=item.name;
    } else if (item.kind==='susceptibility') selected.push(item);
    else if (item.kind==='static_response') {
      state.field=item.name||'source';
      probes.set(state.field,item.operator);
    } else if (item.kind==='covariances') {
      state.covariance=true;
      if (item.momenta?.length) state.momenta=item.momenta;
    } else if (item.kind==='excitations') state.excitation=true;
    else if (item.kind==='dynamical_structure_factor') {
      state.dsf=true;
      for (const [name,op] of Object.entries(item.probes)) probes.set(name,op);
    }
  }
  const spectral=items.find(q=>q.kind==='dynamical_structure_factor')?.probes;
  state.probes=Array.from(probes,([name,operator])=>spectral?
    {name,operator,spectral:Object.hasOwn(spectral,name)}:{name,operator});
  if (thermal && items.some(q=>q.kind==='expectation')) {
    const names=[...probes.keys()];
    const full=items.filter(q=>q.kind==='observable').map(q=>q.name);
    for (const [i,j] of pairs(state.probes)) if (full.includes(names[i]) && full.includes(names[j]))
      state.pairs.add(pairKey(i,j));
    for (const q of selected) state.pairs.add(pairKey(names.indexOf(q.first),names.indexOf(q.second||q.first)));
    state.response=state.pairs.size?'selected':'none';
  }
  return state;
}

export function compatible(op,m) {
  if (op.weights && !sameKeys(Object.keys(op.weights),basis(m))) return false;
  if (op.bonds && !op.bonds.every(id=>m.bonds.some(b=>b.id===id))) return false;
  if (op.kind==='onsite') return canUseMatrices(m) && op.matrices.length===m.sites.length &&
    op.matrices.every((a,i)=>a.length===dimension(m.sites[i]));
  return true;
}

// Older plans attached every operator to the dynamical structure factor.
export const isSpectral=(p,probe)=>p.dsf && probe.spectral!==false;
export const isActive=(p,probe)=>p.kind==='high_temperature'||isSpectral(p,probe)||
  p.mean===probe.name||p.field===probe.name;

// A component can be shared with a custom spectrum only if it measures
// the full lab-frame moment with unit amplitude on every site.
export function momentAxis(op) {
  if (op.kind!=='moment'||op.direction?.length!==3||
      (op.weights&&Object.values(op.weights).some(w=>w!==1))) return -1;
  return op.direction.findIndex((v,i)=>v===1&&op.direction.every((x,j)=>j===i||x===0));
}

function includeNeutrons(selected,entries) {
  const names=new Set(entries.map(p=>p.name));
  for (let i=0;i<3;i++) {
    if (selected.some(p=>momentAxis(p.operator)===i)) continue;
    const stem='M'+'xyz'[i];
    let name=stem;
    for (let n=2;names.has(name);n++) name=stem+n;
    selected.push({name,operator:{kind:'moment',direction:axis(i)}});
  }
}

export function requests(state,m,exp) {
  const {probes,response,covariance,excitation,dsf,neutron}=state;
  const thermal=exp.kind==='high_temperature', items=[];
  const entries=probes.filter(p=>thermal || isSpectral(state,p) || state.mean===p.name || state.field===p.name);
  if (new Set(entries.map(p=>p.name)).size!==entries.length) throw new Error('Give each operator a distinct name.');
  for (const {name,operator:op} of entries) {
    if (!name.trim()) throw new Error('Name each operator in Measurements.');
    if (!compatible(op,m)) throw new Error('Reset '+name+' in Measurements to match the edited model.');
    if (op.direction && !op.direction.some(Boolean)) throw new Error('Enter a non-zero direction for '+name+'.');
    if (op.weights && !Object.values(op.weights).some(Boolean)) throw new Error('Set a non-zero site weight for '+name+'.');
    if (op.kind.startsWith('bond') && !(op.bonds||m.bonds).length) throw new Error('Choose bonds for '+name+'.');
  }
  if (thermal) {
    if (exp.field_order!==2 && (probes.length!==1 || response!=='all'))
      throw new Error('For selective or multiple thermal sources use source field order 2.');
    for (const {name,operator} of probes)
      items.push({kind:response==='all'?'observable':'expectation',name,operator});
    if (response==='selected'||response==='diagonal') {
      for (const [i,j] of pairs(probes)) if (response==='diagonal'?i===j:state.pairs.has(pairKey(i,j)))
        items.push({kind:'susceptibility',first:probes[i].name,second:probes[j].name});
    }
    if (covariance) {
      if (!probes.length) throw new Error('Add an operator to measure covariances.');
      items.push({kind:'covariances',momenta:state.momenta});
    }
  } else {
    for (const {name,operator} of entries) {
      if (state.mean===name) items.push({kind:'observable',name,operator});
      if (state.field===name) items.push({kind:'static_response',name,operator});
    }
    if (excitation||dsf||neutron) items.push(exp.kind==='local_product'
      ? {kind:'excitations',levels:'lowest_multiplet'} : {kind:'excitations'});
    if (dsf||neutron) {
      const selected=probes.filter(p=>isSpectral(state,p));
      if (neutron) includeNeutrons(selected,entries);
      if (!selected.length) throw new Error('Add an operator to measure a spectral weight.');
      items.push({kind:'dynamical_structure_factor',probes:Object.fromEntries(selected.map(p=>[p.name,p.operator]))});
    }
  }
  return items;
}

export function formula({name,operator:op}) {
  const lhs=opName(name)+'=';
  if (op.direction) {
    const kind=op.kind==='moment'?'\\boldsymbol\\mu':'\\mathbf S';
    const index=op.direction.findIndex((v,i)=>v===1&&op.direction.every((x,j)=>j===i||!x));
    const sum='\\sum_i '+(op.weights?'w_i\\,':'');
    return lhs+sum+(index>=0?kind+'_i^{'+ 'xyz'[index]+'}':coord(op.direction)+'\\cdot '+kind+'_i');
  }
  if (op.kind==='onsite') return lhs+'\\sum_i A_i';
  const pair='\\sum_{(i,j)\\in B} ';
  if (op.kind==='bond' && op.tensor===1) return lhs+pair+'\\mathbf S_i\\cdot\\mathbf S_j';
  return lhs+pair+'\\mathbf S_i^{\\mathsf T}'+(op.kind==='bond'?'\\mathsf A':'\\mathsf J_{ij}')+'\\mathbf S_j';
}

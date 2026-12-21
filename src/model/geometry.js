import { latticeModel, sameBond, shellLinks, displacement, matrix } from './lattices.js';

export const dot = (a,b) => a.reduce((sum,x,i) => sum + x*b[i], 0);
export const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a];
export const norm = v => Math.hypot(...v);
export const add = (a,b) => a.map((x,i) => x + b[i]);
export const sub = (a,b) => a.map((x,i) => x - b[i]);
export const mul = (a,n) => a.map(x => x * n);
export const cartesian = (cell,v) => [0,1,2].map(k => cell.vectors.reduce((s,row,i) => s+row[k]*v[i],0));
export function reciprocal({vectors:[a,b,c]}) {
  const det = dot(a,cross(b,c));
  if (!Number.isFinite(det) || Math.abs(det) <= 1e-14*norm(a)*norm(b)*norm(c)) {
    throw new Error('Cell vectors must be linearly independent.');
  }
  return [cross(b,c),cross(c,a),cross(a,b)].map(v => mul(v, 1/det));
}
export const fractional = (cell,v) => reciprocal(cell).map(r => dot(r,v));
export const pairId = ({a,b,shift}) => [a,b,...shift].join(':');
const eps = 1e-8;

// If |r| <= R, each fractional coordinate of r is bounded by R times
// the length of its dual vector. Only periodic axes generate translations.
// Enumerate one representative of each undirected edge, as glc.neighbours does.
export function findShells(model, count = 4) {
  const {cell,sites} = model;
  const dual = reciprocal(cell);
  if (!sites.length) return [];
  let radius = Math.min(...cell.vectors.slice(0,cell.dimension).map(norm));
  if (radius <= 2*eps) throw new Error('Cell lengths are below the neighbour tolerance.');
  for (;;) {
    const bounds = dual.map(v => (radius+2*eps)*norm(v));
    const candidates = [];
    let budget = 500000;
    for (let i=0; i<sites.length; i++) for (let j=i; j<sites.length; j++) {
      const delta = sub(sites[j].position,sites[i].position);
      const ranges = bounds.map((r,d) => d < cell.dimension ?
        [Math.ceil(-r-delta[d]), Math.floor(r-delta[d])] : [0,0]);
      const [[x0,x1],[y0,y1],[z0,z1]] = ranges;
      if (ranges.some(([a,b]) => a>b)) continue;
      budget -= (x1-x0+1)*(y1-y0+1)*(z1-z0+1);
      if (budget < 0 || ranges.flat().some(n => !Number.isSafeInteger(n))) {
        throw new Error('This cell needs too many neighbour candidates. Reduce the aspect ratio or enter bonds manually.');
      }
      for (let x=x0;x<=x1;x++) for (let y=y0;y<=y1;y++) for (let z=z0;z<=z1;z++) {
        if (i === j && (x||y||z) >= 0) continue;
        const shift = [x||0,y||0,z||0];
        const distance = norm(cartesian(cell,add(delta,shift)));
        if (distance <= eps) throw new Error(`Sites ${i+1} and ${j+1} overlap under translation.`);
        if (distance <= radius+2*eps) candidates.push({a:String(i), b:String(j), shift, distance});
      }
    }
    candidates.sort((a,b) => a.distance-b.distance);
    const shells = [];
    for (const {distance,...link} of candidates) {
      const last = shells.at(-1);
      if (!last || distance-last.distance > eps) {
        if (shells.length === count) break;
        shells.push({distance, links:[]});
      }
      shells.at(-1).links.push(link);
    }
    if (shells.length === count && shells.at(-1).distance <= radius+eps/2) {
      for (const shell of shells) {
        shell.links.sort((p,q) => +p.a-q.a || +p.b-q.b ||
          p.shift[0]-q.shift[0] || p.shift[1]-q.shift[1] || p.shift[2]-q.shift[2]);
        shell.coordination = sites.map(s => shell.links.reduce((z,b) => z+(s.id===b.a)+(s.id===b.b),0));
      }
      return shells;
    }
    radius *= 2;
  }
}

export function template(key) {
  const model = structuredClone(latticeModel(key === 'blank' ? 'square' : key));
  if (key === 'blank') {
    model.id = 'custom';
    model.name = 'Untitled model';
    model.sites = [];
    return model;
  }
  const groups = shellLinks(key, findShells(model,3).map(s => s.links));
  model.bonds = groups.slice(0, key === 'shastry' ? 2 : 1).flatMap((group,i) =>
    group.map(link => ({...link, id:pairId(link), J:1, group:i+1})));
  return model;
}

export function validateCell(model) {
  const {sites,cell,bonds} = model;
  const triple = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  if (![1,2,3].includes(cell.dimension) || cell.vectors.length !== 3 || !cell.vectors.every(triple))
    throw new Error('Provide three cell vectors and a periodic dimension from 1 to 3.');
  reciprocal(cell);
  sites.forEach((s,i) => {
    if (s.kind==='spin' && (!/^\d+(?:\/\d+)?$/.test(s.spin) || typeof s.spin!=='string'))
      throw new Error('Use an integer or fractional spin.');
    if (s.id !== String(i) || !triple(s.position)) throw new Error('Invalid site ' + (i+1));
  });
  const tensor = value => Array.isArray(value) && value.length===3 && value.every(triple);
  const names=new Set();
  for (const p of model.parameters||[]) {
    if (!/^[A-Za-z]+(?:_?[0-9]+)?$/.test(p.name) || names.has(p.name) || !Number.isFinite(p.value))
      throw new Error('Use distinct parameter names such as J1 or K and finite values.');
    names.add(p.name);
  }
  const known = new Set();
  for (const b of bonds) {
    if (!sites[b.a] || !sites[b.b] || !triple(b.shift) || !b.shift.every(Number.isSafeInteger) ||
        b.shift.slice(cell.dimension).some(Boolean) || (b.a === b.b && !b.shift.some(Boolean)))
      throw new Error('Check the bond endpoints and periodic cell shifts.');
    if (!Number.isFinite(b.J)) {
      if (!(b.J?.terms?.length || b.J?.constant) || (b.J.constant!=null && !tensor(b.J.constant)))
        throw new Error('Enter a scalar or a real 3 × 3 exchange matrix.');
      for (const term of b.J.terms||[]) {
        if (!names.has(term.parameter) || !tensor(term.matrix)) throw new Error('Check the exchange parameters and their matrices.');
      }
      if (!tensor(matrixOf(b,model))) throw new Error('The exchange exceeds numerical range.');
    }
    if (known.has(pairId(b))) throw new Error('A bond or its reverse is already present.');
    known.add(pairId(b));
    known.add(pairId({a:b.b,b:b.a,shift:mul(b.shift,-1)}));
  }
}

export function matrixOf({J}, model) {
  if (typeof J==='number') return matrix(J);
  const result=J.constant?.map(r=>[...r]) || matrix(0);
  for (const term of J.terms||[]) {
    const scale=model.parameters.find(p=>p.name===term.parameter).value;
    term.matrix.forEach((r,i)=>r.forEach((n,j)=>{result[i][j]+=scale*n;}));
  }
  return result;
}
export function reverseBond(link) {
  [link.a,link.b]=[link.b,link.a];
  link.shift=mul(link.shift,-1);
  link.id=pairId(link);
  const transpose=m=>m.map((_,i)=>m.map(r=>r[i]));
  if (link.J.constant) link.J.constant=transpose(link.J.constant);
  for (const term of link.J.terms||[]) term.matrix=transpose(term.matrix);
}
export const shellOf = (shells,link) => shells.findIndex(s => s.links.some(b => sameBond(b,link)))+1;
export const lengthOf = (model,link) => norm(displacement(model,link));

// Convert editable app models, legacy example snapshots and native GLC spin
// inputs to one representation. Never silently discard unsupported operators.
export function editable(input, overrides={}) {
  const native = !input.cell && input.dimension != null;
  const src = structuredClone(input);
  const cell = native ? {vectors:src.lattice || [[1,0,0],[0,1,0],[0,0,1]],dimension:src.dimension,coordinates:'fractional'} : src.cell;
  const pad = v => [v[0]??0,v[1]??0,v[2]??0];
  if (cell.vectors.length < 3) cell.vectors = cell.vectors.map(pad).concat(
    [[1,0,0],[0,1,0],[0,0,1]].slice(cell.vectors.length));
  const ids = src.sites.map((s,i) => native ? i : s.id);
  const siteId = key => String(ids.indexOf(key));
  const sites = src.sites.map((s,i) => {
    const classical=native && s.kind==='classical';
    if (native && !classical && (!s.twice_spin || Object.keys(s).some(k => !['twice_spin','position','label','field','g','onsite'].includes(k))))
      throw new Error('Only native spin sites with supported fields and operators can be edited.');
    const position = pad(s.position||[]);
    const site = {...s, id:String(i), position:cell.coordinates === 'fractional' ? position : fractional(cell,position)};
    if (classical) {
      site.kind=s.normal?'classical_planar':s.axis?'classical_ising':s.components===3?'classical_heisenberg':'classical_spin';
      if (site.kind==='classical_spin') site.n=s.components;
    } else if (native) {
      site.kind='spin';
      site.spin=s.twice_spin%2?String(s.twice_spin)+'/2':String(s.twice_spin/2);
      delete site.twice_spin;
    }
    return site;
  });
  if (src.products?.length) throw new Error('Multi-spin products cannot be edited in this model workspace.');
  const bonds = src.bonds.map(b => {
    const link = {a:siteId(b.a), b:siteId(b.b), shift:pad(native ? b.delta : b.shift)};
    const J = Array.isArray(b.J) ? {constant:b.J} : b.J;
    return {...link,id:pairId(link),J};
  });
  const model = {schema:1, id:src.id || 'custom',name:src.name || 'Imported model',
    cell:{...cell,coordinates:'fractional'}, sites,bonds};
  if (src.parameters?.length) {
    model.parameters=src.parameters.map(p=>({...p,value:Object.hasOwn(overrides,p.name)?overrides[p.name]:p.value}));
  }
  if (src.field) model.field = src.field;
  if (src.mu_b != null) model.mu_b = src.mu_b;
  const grouped=new Set();
  for (const [i,block] of (src.blocks || []).entries()) {
    for (const member of block.members) {
      const id=siteId(member.site);
      if (!sites[id] || grouped.has(id)) throw new Error('Each block member must refer to a distinct site.');
      grouped.add(id);
      sites[id].block=i+1;
      const shift=pad(member.shift || []);
      if (shift.some(Boolean)) sites[id].blockShift=shift;
    }
  }
  validateCell(model);
  return model;
}

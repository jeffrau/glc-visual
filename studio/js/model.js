"use strict";
const Model = (() => {
// Vista's arithmetic reader with square roots for lattice coordinates.
function readNumber(text) {
  const source = String(text).replace(/−/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/')
    .replace(/pi/gi,'π').replace(/([0-9.)])\s*π/g,'$1*π')
    .replace(/square\s+root(?:\s+of)?|sqrt/gi, '√').replace(/\s+/g, '');
  let at = 0;
  const peek = () => source[at];
  function expression() {
    let value = term();
    while (peek() === '+' || peek() === '-') value = source[at++] === '+' ? value + term() : value - term();
    return value;
  }
  function term() {
    let value = factor();
    while (peek() === '*' || peek() === '/') value = source[at++] === '*' ? value * factor() : value / factor();
    return value;
  }
  function factor() {
    if (peek() === 'π') { at++; return Math.PI; }
    if (peek() === "√") { at++; return Math.sqrt(factor()); }
    if (peek() === '+') { at++; return factor(); }
    if (peek() === '-') { at++; return -factor(); }
    if (peek() === '(') {
      at++;
      const value = expression();
      if (source[at++] !== ')') throw new Error('unclosed');
      return value;
    }
    const match = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(source.slice(at));
    if (!match) throw new Error('no number');
    at += match[0].length;
    return Number(match[0]);
  }
  if (!source) return NaN;
  try {
    const value = expression();
    return at === source.length && Number.isFinite(value) ? value : NaN;
  } catch {
    return NaN;
  }
}

// Lattice definitions and neighbour enumeration adapted from GLC Visual.
const identity = [[1,0,0],[0,1,0],[0,0,1]];
const root3 = Math.sqrt(3);
const triangular = [[1,0,0],[.5,root3/2,0],[0,0,1]];
const fcc = [[0,.5,.5],[.5,0,.5],[.5,.5,0]];
const o = [0,0,0];

// Primitive translations are rows. Coordinates are fractional, including
// the transverse direction of the ladder, which does not repeat.
const lattices = {
  chain: ['Chain', 1, identity, [o]],
  ladder: ['Two-leg ladder', 1, identity, [o,[0,1,0]]],
  square: ['Square', 2, identity, [o]],
  triangular: ['Triangular', 2, triangular, [o]],
  honeycomb: ['Honeycomb', 2, [[root3/2,1.5,0],[-root3/2,1.5,0],[0,0,1]], [o,[1/3,1/3,0]]],
  kagome: ['Kagome', 2, triangular, [o,[.5,0,0],[0,.5,0]]],
  cubic: ['Simple cubic', 3, identity, [o]],
  bcc: ['Body-centred cubic', 3, [[-.5,.5,.5],[.5,-.5,.5],[.5,.5,-.5]], [o]],
  fcc: ['Face-centred cubic', 3, fcc, [o]],
  hexagonal: ['Hexagonal', 3, [[1,0,0],[-.5,root3/2,0],[0,0,1]], [o]],
  diamond: ['Diamond', 3, fcc, [o,[.25,.25,.25]]],
  pyrochlore: ['Pyrochlore', 3, fcc, [o,[.5,0,0],[0,.5,0],[0,0,.5]]]
};
const presets={1:['chain'],2:['square','triangular','honeycomb'],3:['cubic','bcc','fcc','hexagonal']};
function preset(m) {
  const {dimension:d,vectors}=m.cell;
  if (presets[d].includes(m.cell.preset)) return m.cell.preset;
  // Earlier files have no preset. Match the geometry, never the editable title.
  return presets[d].find(id=>lattices[id][2].every((v,i)=>norm(sub(v,vectors[i]))<1e-10)) || '';
}
function resetCell(m) {
  const id=preset(m)||presets[m.cell.dimension][0];
  m.cell.vectors=clone(lattices[id][2]);
  m.cell.preset=id;
  m.units=1;
}

const dot = (a,b) => a.reduce((sum,x,i) => sum + x*b[i], 0);
const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a];
const norm = v => Math.hypot(...v);
const add = (a,b) => a.map((x,i) => x + b[i]);
const sub = (a,b) => a.map((x,i) => x - b[i]);
const mul = (a,n) => a.map(x => x * n);
const cartesian = (cell,v) => [0,1,2].map(k => cell.vectors.reduce((s,row,i) => s+row[k]*v[i],0));
function reciprocal({vectors:[a,b,c]}) {
  const det = dot(a,cross(b,c));
  if (!Number.isFinite(det) || Math.abs(det) <= 1e-14*norm(a)*norm(b)*norm(c)) {
    throw new Error('Cell vectors must be linearly independent.');
  }
  return [cross(b,c),cross(c,a),cross(a,b)].map(v => mul(v, 1/det));
}
const fractional = (cell,v) => reciprocal(cell).map(r => dot(r,v));
function periodic_axes(cell) {
  return [0,1,2].filter(i=>i<cell.dimension && !cell.open?.[i]);
}
function cut_bond(cell,link) {
  return !!cell.open?.some((open,i)=>open && link.shift[i]!==0);
}
// Complete the surviving translations with perpendicular vectors. This
// keeps their reciprocal dual in the physical strip or slab, even for an
// oblique parent. The solver retains the original index slots with L_i=1
// along each open axis. The actual site positions stay in the lab frame.
function momentum_cell(cell) {
  if (!cell.open?.some(Boolean)) return cell;
  const vectors=cell.vectors.slice(),axes=periodic_axes(cell),basis=[];
  for (const i of [...axes,...[0,1,2].filter(i=>cell.open[i])]) {
    let v=vectors[i];
    for (const u of basis) v=sub(v,mul(u,dot(u,v)));
    basis.push(unit(v));
    if (cell.open[i]) vectors[i]=unit(v);
  }
  return {vectors,dimension:cell.dimension};
}
function reduced_cell(cell) {
  if (!cell.open?.some(Boolean)) return cell;
  const axes=periodic_axes(cell),{vectors}=momentum_cell(cell);
  const order=[...axes,...[0,1,2].filter(i=>!axes.includes(i))];
  return {dimension:axes.length,vectors:order.map(i=>vectors[i])};
}
// Saved uniform plans use a scalar. Independent lengths follow the primitive
// translations in cell order, with no samples along nonperiodic directions.
function grid_lengths(m,p) {
  const d=m.cell.dimension;
  const lengths=Array.isArray(p.L)?p.L:Array(d).fill(p.L);
  ensure(lengths.length===d,'Specify one grid length per lattice direction.');
  return lengths.map((n,i)=>m.cell.open?.[i]?1:n);
}
function grid_rlu(v,L) {
  return v.map((x,i)=>x/(Array.isArray(L)?L[i]??1:L));
}
const pairId = ({a,b,shift}) => [a,b,...shift].join(':');
const eps = 1e-8;

// If |r| <= R, each fractional coordinate of r is bounded by R times
// the length of its dual vector. Only periodic axes generate translations.
// Enumerate one representative of each undirected edge, counting both ends for coordination.
function findShells(model, count = 4) {
  const {cell,sites} = model;
  if (!sites.length) return [];
  // Enumerate in a shorter integer basis so a sheared cell need not scan
  // a huge box of translations. Express each link in the user's basis.
  const d=cell.dimension,rows=identity.slice(),basis=cell.vectors.slice();
  for (;;) {
    let changed=false;
    for (let i=0;i<d;i++) for (let j=0;j<d;j++) if (i!==j) {
      const k=Math.round(dot(basis[i],basis[j])/dot(basis[j],basis[j]));
      if (!k) continue;
      const row=sub(rows[i],mul(rows[j],k)),next=cartesian(cell,row);
      if (norm(next)<norm(basis[i])*(1-1e-12)) {
        basis[i]=next;rows[i]=row;changed=true;
      }
    }
    if (!changed) break;
  }
  const dual=reciprocal({vectors:basis}),shortest=Math.min(...basis.slice(0,d).map(norm));
  if (shortest <= 2*eps) throw new Error('Cell lengths are below the neighbour tolerance.');
  const volume=Math.abs(dot(basis[0],cross(basis[1],basis[2])));
  let radius=Math.min(shortest,(volume/sites.length)**(1/d));
  for (;;) {
    const bounds = dual.map(v => (radius+2*eps)*norm(v));
    const candidates = [];
    for (let i=0; i<sites.length; i++) for (let j=i; j<sites.length; j++) {
      const delta = sub(sites[j].position,sites[i].position);
      const offset=cartesian(cell,delta);
      const ranges = bounds.map((r,k) => k < d ?
        [Math.ceil(-r-dot(dual[k],offset)), Math.floor(r-dot(dual[k],offset))] : [0,0]);
      const [[x0,x1],[y0,y1],[z0,z1]] = ranges;
      if (ranges.some(([a,b]) => a>b)) continue;
      ensure(ranges.flat().every(Number.isSafeInteger),'Neighbour translations exceed integer precision.');
      for (let x=x0;x<=x1;x++) for (let y=y0;y<=y1;y++) for (let z=z0;z<=z1;z++) {
        const shift=cartesian({vectors:rows},[x,y,z]);
        if (i === j && (shift[0]||shift[1]||shift[2]) >= 0) continue;
        const distance = norm(cartesian(cell,add(delta,shift)));
        if (distance <= eps) throw new Error(`Sites ${i+1} and ${j+1} overlap under translation.`);
        if (distance <= radius+2*eps) candidates.push({a:i, b:j, shift, distance});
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
        shell.coordination = sites.map(()=>0);
        for (const {a,b} of shell.links) {shell.coordination[a]++;shell.coordination[b]++;}
      }
      return shells;
    }
    radius *= 2;
  }
}


const clone = obj => structuredClone(obj);
const unit = v => mul(v, 1 / norm(v));
const transpose = m => m[0].map((_,i) => m.map(row => row[i]));
const matrix = j => Number.isFinite(j) ? identity.map(v => mul(v,j)) : j;
// S_i^T J_ij S_j = J S_i·S_j + D·(S_i×S_j) + S_i^T Γ S_j.
const dm=([x,y,z])=>[[0,z,-y],[-z,0,x],[y,-x,0]];
// The symmetry basis has five traceless components. Manual exchanges carry
// a sixth entry and retain the user's isotropic contribution separately.
const gamma=([xx,yy,xy,xz,yz,zz=-xx-yy])=>[[xx,xy,xz],[xy,yy,yz],[xz,yz,zz]];
function components(j,isotropic) {
  const [[xx,xy,xz],[yx,yy,yz],[zx,zy,zz]]=matrix(j);
  const J=isotropic??(xx===yy&&yy===zz?xx:(xx+yy+zz)/3);
  return {J,D:[(yz-zy)/2,(zx-xz)/2,(xy-yx)/2],
    G:[xx-J,yy-J,(xy+yx)/2,(xz+zx)/2,(yz+zy)/2,zz-J]};
}
function compose({J,D,G}) {
  const a=dm(D),s=gamma(G);
  const result=matrix(J).map((row,i)=>add(add(row,s[i]),a[i]));
  ensure(tensor(result),'Exchange entries must be finite.');
  return result;
}
const flip = ({a,b,shift}) => ({a:b, b:a, shift:mul(shift,-1)});
const key = link => [pairId(link),pairId(flip(link))].sort()[0];
function site(i, position) {
  return { name:i<26 ? String.fromCharCode(65+i) : 'S'+(i+1),
    position:[...position], order:[0,0,1], frame:clone(identity), field:[0,0,0] };
}

// Match pyrochlore.hpp. The cell stores μB B in lab axes (meV); the
// moment frame supplies g once in the solver and in the minimizer.
const tesla_to_mev=0.05788382;
const field_tesla=field=>field.map(x=>x/tesla_to_mev);
// Keep the solver's per-site fields. Older projects with unequal fields
// implicitly select site editing, without averaging or losing any values.
const local_fields=m=>!!m.local_fields||m.sites.some(s=>s.field.some((x,i)=>x!==m.sites[0].field[i]));
function set_field(m,i,v) {
  if (local_fields(m)) {m.local_fields=true;m.sites[i].field=v;}
  else for (const s of m.sites) s.field=[...v];
}
function make_axes(x,z) {
  ensure(triple(x)&&triple(z)&&norm(x)&&norm(z),'Enter nonzero x and z directions.');
  const n=unit(z),b=cross(n,unit(x));
  ensure(norm(b)>1e-10,'Choose independent x and z directions.');
  const y=unit(b);
  return [cross(y,n),y,n].map(v=>v.map(t=>Math.abs(t)<1e-14?0:t));
}
function check_axes(rows) {
  ensure(tensor(rows)&&rows.every(v=>Math.abs(norm(v)-1)<1e-9)&&
    norm(sub(cross(rows[0],rows[1]),rows[2]))<1e-9,'Use right-handed orthonormal site axes.');
  return rows;
}
// Older site frames may already be a rotation times diagonal scale
// factors. A general moment matrix, including a shear, does not define axes.
function site_axes(s) {
  if (s.axes) return s.axes;
  const v=transpose(s.frame);
  if (v.every(a=>norm(a)>0)) {
    const [x,y,z]=v.map(unit);
    if (norm(sub(cross(x,y),z))<1e-10&&Math.abs(dot(x,y))<1e-10) return [x,y,z];
  }
  return identity;
}
function template(id,spin=.5) {
  const [name,dimension,vectors,positions] = lattices[id==='blank'?'square':id];
  const m = {name, spin, units:1, cell:{dimension, vectors:clone(vectors)}, sites:[], groups:[]};
  if (presets[dimension].includes(id)) m.cell.preset=id;
  if (id==='blank') { m.name='Untitled model'; return m; }
  m.sites = positions.map((p,i)=>site(i,p));
  const afm = id==='honeycomb' || id==='diamond';
  if (afm) m.sites[1].order[2]=-1;
  m.name += afm?' antiferromagnet':' ferromagnet';
  const J=matrix(afm?1:-1);
  J[2][2]*=1.1; // Easy axis keeps the example gapped at the zone centre.
  m.groups.push({name:'J1',J,links:findShells(m,1)[0].links});
  return m;
}

function distance(m, {a,b,shift}) {
  return norm(cartesian(m.cell,sub(add(m.sites[b].position,shift),m.sites[a].position)));
}

function ensure(condition, message) {
  if (!condition) throw Error(message);
}
const triple = v => Array.isArray(v) && v.length===3 && v.every(Number.isFinite);
const tensor = m => Array.isArray(m) && m.length===3 && m.every(triple);
const named = s => typeof s==='string' && s.trim().length;

function validate(m) {
  const {name,units,sites,groups,cell} = m;
  if (m.spin_axes!==undefined) {
    const axes=m.spin_axes;
    ensure(tensor(axes)&&axes.every(v=>Math.abs(norm(v)-1)<1e-10)&&
      norm(sub(cross(axes[0],axes[1]),axes[2]))<1e-10&&Math.abs(dot(axes[0],axes[1]))<1e-10,
      'Spin axes must form a right-handed orthonormal basis.');
  }
  ensure(named(name),'Give the model a name.');
  ensure(Number.isFinite(m.spin)&&m.spin>0,'Spin length must be positive.');
  ensure(Number.isFinite(units) && units>0,'Length unit must be positive.');
  ensure(cell && [1,2,3].includes(cell.dimension) && tensor(cell.vectors),'Invalid lattice vectors.');
  const dim=cell.dimension;
  if (cell.open!==undefined) {
    ensure(Array.isArray(cell.open)&&cell.open.length===dim&&cell.open.every(x=>typeof x==='boolean'),
      'Specify one boundary condition per lattice direction.');
    if (!cell.open.some(Boolean)) delete cell.open;
  }
  ensure(cell.vectors.every((v,i)=>i<dim ? !v.slice(dim).some(Boolean) : v.every((x,k)=>x===identity[i][k])),
    'Use the x axis for 1D and the xy plane for 2D.');
  ensure(reciprocal(cell).every(triple),'Invalid reciprocal cell.');
  ensure(Array.isArray(sites) && Array.isArray(groups),'Invalid model.');
  const names=new Set();
  for (const [i,s] of sites.entries()) {
    if (s.anisotropy!==undefined) {
      const K=s.anisotropy;
      ensure(tensor(K)&&K.every((row,i)=>row.every((v,j)=>v===K[j][i]&&Number.isFinite(2*v))),
        'Use a finite symmetric single-ion tensor.');
    }
    ensure(named(s.name) && !names.has(s.name),'Give each site a unique name.');
    names.add(s.name);
    ensure(triple(s.position) && triple(cartesian(cell,s.position)) && triple(s.field) && tensor(s.frame),'Invalid site coordinates, field or frame.');
    if (s.axes!==undefined) check_axes(s.axes);
    if (s.time!==undefined) ensure(tensor(s.time)&&s.time.every((row,i)=>
      norm(sub(s.time.map(v=>dot(row,v)),identity[i]))<1e-8&&norm(sub(row,transpose(s.time)[i]))<1e-8),
      'Use an orthogonal involution for time reversal.');
    ensure(triple(s.order) && norm(s.order)>1e-12 && Number.isFinite(norm(s.order)),'Choose a nonzero order direction.');
    if (Math.abs(norm(s.order)-1)>1e-15) s.order=unit(s.order);
    for (let j=0;j<i;j++) {
      const d=sub(s.position,sites[j].position).map((x,k)=>k<dim?x-Math.round(x):x);
      ensure(norm(cartesian(cell,d))>eps,'Sites '+sites[j].name+' and '+s.name+' coincide under translation.');
    }
  }
  const used=new Set();
  names.clear();
  for (const g of groups) {
    ensure(named(g.name) && !names.has(g.name),'Give each exchange a unique name.');
    names.add(g.name);
    ensure(Number.isFinite(g.J) || tensor(g.J),'Use a real scalar or a 3 × 3 matrix.');
    ensure(g.isotropic===undefined || Number.isFinite(g.isotropic),'Use a finite isotropic exchange.');
    ensure(Array.isArray(g.links) && g.links.length,'Choose at least one bond.');
    for (const l of g.links) {
      if (m.symmetry) ensure(tensor(l.J),'Missing symmetry-related exchange tensor.');
      ensure([l.a,l.b].every(i=>Number.isInteger(i)&&sites[i]),'Choose both sites.');
      ensure(triple(l.shift) && l.shift.every(Number.isSafeInteger) && !l.shift.slice(dim).some(Boolean),
        'Use integer translations along periodic directions only.');
      ensure(l.a!==l.b || l.shift.some(Boolean),'Choose a second site or a translated copy.');
      ensure(!used.has(key(l)),'This bond or its reverse already has an exchange.');
      used.add(key(l));
    }
  }
  return m;
}

// One undirected link in the editor yields the two directed terms of swim.model.
function* exchanges(m) {
  for (const g of m.groups) for (const l of g.links) {
    if (!cut_bond(m.cell,l)) yield {group:g,link:l,J:m.symmetry?l.J:matrix(g.J)};
  }
}

// The undirected energy contains K once. The half-weighted native sum
// instead receives exactly one on-site entry with tensor 2K.
function* interactions(m) {
  yield* exchanges(m);
  for (const [a,site] of m.sites.entries()) if (site.anisotropy)
    yield {group:{name:'K'},link:{a,b:a,shift:[0,0,0]},J:site.anisotropy,onsite:true};
}

function native(m) {
  validate(m);
  ensure(m.sites.length,'Add a site before exporting.');
  const {cell,units,sites,groups}=m;
  const terms=sites.filter(s=>s.anisotropy).length+groups.reduce((n,g)=>n+2*g.links.filter(l=>!cut_bond(cell,l)).length,0);
  const lines=[];
  const row=(...parts)=>lines.push(parts.flat(Infinity).join(' '));
  row(cell.dimension,units,sites.length,terms);
  row(momentum_cell(cell).vectors.slice(0,cell.dimension));
  for (const s of sites) row(cartesian(cell,s.position),s.frame,s.field,unit(s.order));
  for (const {link:l,J,onsite} of interactions(m)) {
    if (onsite) {row(l.a,l.b,l.shift,mul(J.flat(),2));continue;}
    row(l.a,l.b,l.shift,J);
    row(l.b,l.a,mul(l.shift,-1),transpose(J));
  }
  return lines.join('\n')+'\n';
}

function format(x) {
  if (Number.isInteger(x)) return String(x);
  if (Math.round(x) && Math.abs(x-Math.round(x))<1e-12) return String(Math.round(x));
  for (const d of [2,3,4,6,8,12,15,16,24,30]) {
    const n=Math.round(x*d);
    if ((d===15||d===30) && (n%3===0||n%5===0||d===30&&n%2===0)) continue;
    if (n && Math.abs(x-n/d)<1e-12) return n+'/'+d;
  }
  for (const d of [1,2,3,4,6]) {
    if (Math.abs(Math.abs(x)-root3/d)<1e-12) return (x<0?'−':'')+'√3'+(d===1?'':'/'+d);
  }
  return String(Number(x.toPrecision(8)));
}
const symmetric=A=>A.map((row,i)=>row.map((v,j)=>v/2+A[j][i]/2));
return {identity,tesla_to_mev,field_tesla,symmetric,interactions,exchanges,local_fields,set_field,make_axes,site_axes,check_axes,lattices,presets,preset,resetCell,clone,unit,add,mul,sub,cross,dot,norm,reciprocal,cartesian,fractional,grid_lengths,grid_rlu,
  periodic_axes,cut_bond,momentum_cell,reduced_cell,
  readNumber,format,site,template,matrix,dm,gamma,components,compose,transpose,key,flip,distance,findShells,validate,ensure,native,triple};
})();
if (typeof module!=='undefined') module.exports=Model;

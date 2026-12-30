// Translate the browser's physical spin model into the GLC 0.32.4 native
// request. Keep the original site and bond indices until all probes are placed.
import {budgets,defaultWorkspace,maxWorkspace} from '../src/compute/workspace.js';
import {add,sub,dot,cross,norm} from '../src/model/geometry.js';
import {modelHash as model_hash} from './model-hash.js';

const spinTensorLimit=2**30;
const finite=Number.isFinite, array=Array.isArray;
const triple=v=>[...v,0,0].slice(0,3);
const axes=['x','y','z'];
const check=(ok,message)=>{if(!ok) throw new Error(message);};
const vector=(v,n)=>array(v)&&v.length===n&&v.every(finite);
const matrix=(m,n)=>array(m)&&m.length===n&&m.every(row=>vector(row,n));

function coordinate(v) {
  check(array(v)&&v.length>=1&&v.length<=3&&v.every(finite),'expected one to three finite coordinates');
  return triple(v);
}
function shift(v,dimension) {
  check(array(v)&&v.length>=1&&v.length<=3&&!v.slice(dimension).some(Boolean)&&
    v.every(t=>Number.isInteger(t)&&Math.abs(t)<=2147483647),'expected integer shifts along periodic axes');
  return triple(v);
}
function unit(v) {
  const length=norm(v);
  check(length,'dependent primitive vectors');
  return v.map(x=>x/length);
}

// Complete the Cartesian frame for a strip or layer in exactly the same
// order as glc.unit_cell. Extra supplied axes may describe nonperiodic sites.
export function cell_geometry({vectors,dimension=vectors.length,coordinates='cartesian'}) {
  check(Number.isInteger(dimension)&&dimension>=1&&dimension<=vectors.length&&vectors.length<=3,
    'expected one to three vectors and valid periodic dimension');
  check(['cartesian','fractional'].includes(coordinates),'coordinates must be cartesian or fractional');
  const lattice=vectors.map(coordinate);
  if(lattice.length===1) {
    const u=unit(lattice[0]), a=u.map(Math.abs), k=a.indexOf(Math.min(...a));
    lattice.push(unit(u.map((x,i)=>Number(i===k)-u[k]*x)));
  }
  if(lattice.length===2) lattice.push(unit(cross(...lattice)));
  const [a,b,c]=lattice, det=dot(a,cross(b,c));
  check(finite(det)&&Math.abs(det)>1e-14*norm(a)*norm(b)*norm(c),'singular translation cell');
  const dual=[cross(b,c),cross(c,a),cross(a,b)].map(r=>r.map(t=>t/det));
  function position(v) {
    const x=coordinate(v);
    return coordinates==='fractional'?x:dual.map(r=>dot(r,x));
  }
  return {lattice,dimension,position};
}

function twice_spin(spin) {
  const message='spin must be a positive integer or half-integer with 2S+1 in the native index range';
  let n;
  if(typeof spin==='string') {
    const match=/^\+?(\d+)(?:\s*\/\s*(\d+)|\.(\d*))?$/.exec(spin.trim().replace(/^\./,'0.'));
    check(match,message);
    const [,whole,divisor,fraction='']=match;
    const numerator=BigInt(whole+fraction)*2n, denominator=BigInt(divisor??('1'+'0'.repeat(fraction.length)));
    check(denominator>0n&&numerator%denominator===0n,message);
    n=Number(numerator/denominator);
  } else if(finite(spin)) n=2*spin;
  check(Number.isInteger(n)&&n>=1&&n<=2147483646,message);
  return n;
}

function tensor(value,d) {
  if(finite(value)) {
    check(d*d*8<=spinTensorLimit,'Spin tensor exceeds the browser tensor size limit');
    return Array.from({length:d},(_,i)=>Array.from({length:d},(_,j)=>i===j?value:0));
  }
  check(matrix(value,d),'expected a '+d+' by '+d+' tensor');
  return value;
}

// Like GLC's polynomial compiler, accumulate binary64 coefficients exactly
// before the final rounding. A single unit is the smallest subnormal, 2⁻¹⁰⁷⁴.
function weighted_sum(terms,divide_bits=0) {
  const bits=new DataView(new ArrayBuffer(8));
  let sum=0n;
  for(const [x,n] of terms) {
    if(!x||!n) continue;
    bits.setFloat64(0,Math.abs(x));
    const raw=bits.getBigUint64(0), power=raw>>52n;
    const mantissa=(raw&((1n<<52n)-1n))+(power?1n<<52n:0n);
    sum+=(mantissa*BigInt(x<0?-n:n))<<(power?power-1n:0n);
  }
  const magnitude=sum<0n?-sum:sum;
  // Keep 53 significant bits, a rounding bit and a sticky bit. This also
  // keeps the integer in range when converting it to a Number.
  const shift=Math.max(0,magnitude.toString(2).length-55);
  const high=magnitude>>BigInt(shift);
  const sticky=(high<<BigInt(shift))!==magnitude?1n:0n;
  return (sum<0n?-1:1)*(Number(high|sticky)/2**divide_bits)*2**(shift-1074);
}

// The two raising-operator bands of the symmetrized Sᵀ K S in descending
// m_z order. Use the binomial basis scaling of glc.polynomial._quantize.
function quantum_anisotropy(k,n) {
  check(n<=100,'spin above 50 requires compact site levels without onsite matrices');
  const [[xx,xy,xz],[,yy,yz],[,,zz]]=k;
  const out=Array.from({length:n+1},()=>Array(n+1).fill(0));
  function pair(i,j,a,b,ratio) {
    const scale=Math.sqrt(ratio), re=a*scale, im=b*scale;
    out[i][j]=im?[re,-im]:re;
    out[j][i]=im?[re,im]:re;
  }
  for(let i=0;i<=n;i++) {
    const z=n-2*i, left=n-i;
    const transverse=n+2*i*left;
    out[i][i]=weighted_sum([[xx,transverse],[yy,transverse],[zz,z*z]],2);
    if(left) {
      const r=left*(z-1)/2;
      pair(i,i+1,xz*r,yz*r,(i+1)/left);
    }
    if(left>1) {
      const r=left*(left-1);
      pair(i,i+2,weighted_sum([[xx,r],[yy,-r]],2),xy*r/2,(i+1)*(i+2)/r);
    }
  }
  return out;
}
function classical_anisotropy(k) {
  // Collect commuting monomials in ascending lexicographic power order.
  const terms=[];
  for(let i=2;i>=0;i--) for(let j=2;j>=i;j--) {
    const coefficient=k[i][j]*(i===j?1:2);
    if(coefficient) {
      const powers=[0,0,0];
      powers[i]++;powers[j]++;
      terms.push({powers,coefficient});
    }
  }
  return {dimension:3,terms};
}

function physical_site(s,cell) {
  const data={position:cell.position(s.position)};
  if(s.kind==='spin') data.twice_spin=twice_spin(s.spin);
  else {
    let n;
    switch(s.kind) {
      case 'classical_ising': n=1; data.axis=s.axis??[0,0,1]; break;
      case 'classical_planar': n=2; data.normal=s.normal??[0,0,1]; break;
      case 'classical_heisenberg': n=3; break;
      case 'classical_spin': n=s.n; break;
      default: throw new Error("Unknown site kind '"+s.kind+"'");
    }
    check(Number.isSafeInteger(n)&&n>0,'a classical spin needs a positive integer dimension');
    check(vector(data.axis??data.normal??[0,0,1],3),'expected 3 real spin components');
    Object.assign(data,{kind:'classical',components:n,ambient:Math.max(3,n)});
  }
  const d=data.ambient??3;
  if(s.g!=null) data.g=tensor(s.g,d);
  if(s.field!=null) {
    check(vector(s.field,d),'expected '+d+' real spin components');
    data.field=s.field;
  }
  if(s.anisotropy!=null) {
    check(s.onsite==null,'Give one onsite Hamiltonian per site');
    const k=s.anisotropy;
    check(matrix(k,3)&&k.every((r,i)=>r.every((v,j)=>v===k[j][i])),
      'Single-ion anisotropy needs a symmetric 3 by 3 matrix');
    check(d===3,'expected a spin polynomial in '+d+' ambient coordinates');
    data.onsite=data.ambient?classical_anisotropy(k):quantum_anisotropy(k,data.twice_spin);
  } else if(s.onsite!=null) {
    check(!data.ambient,'expected a spin polynomial in '+d+' ambient coordinates');
    data.onsite=s.onsite;
  }
  return data;
}

function exchange(value,parameters,d) {
  if(!value||array(value)||typeof value!=='object') return tensor(value,d);
  const parts=(value.terms??[]).map(term=>{
    check(parameters.has(term.parameter),'Unknown exchange parameter '+term.parameter);
    return [parameters.get(term.parameter),term.matrix];
  });
  if(value.constant!=null) parts.push([1,value.constant]);
  check(parts.length&&parts.every(([factor,m])=>finite(factor)&&matrix(m,3)),'Expected 3 by 3 exchange matrices');
  const total=axes.map((_,i)=>axes.map((_,j)=>{
    const values=parts.map(([factor,m])=>factor*m[i][j]);
    check(values.every(finite),'expected a finite real number');
    return values.length===1?values[0]:weighted_sum(values.map(x=>[x,1]));
  }));
  return tensor(total,d);
}

function layout(spec,overrides,local) {
  check(spec.schema===1,'Unsupported model schema');
  const cell=cell_geometry(spec.cell);
  const {lattice,dimension}=cell;
  const ids=new Map(), links=new Map(), seen=new Set();
  const physical=spec.sites.map((s,i)=>{
    check(!ids.has(s.id),"Duplicate site id '"+s.id+"'");
    ids.set(s.id,i);
    return physical_site(s,cell);
  });
  check(physical.length,'expected a populated glc.model');
  const {ambient}=physical[0], d=ambient??3, classical=!!ambient;
  check(physical.every(s=>s.ambient===ambient),'use only classical sites with a common ambient dimension');
  check(!(classical&&local),'classical spins require high_temperature with automatic backend');
  const parameters=new Map((spec.parameters??[]).map(p=>[p.name,p.value]));
  check(parameters.size===(spec.parameters?.length??0),'Duplicate parameter name');
  for(const [name,value] of Object.entries(overrides??{})) {
    check(parameters.has(name),'Unknown parameter override');
    parameters.set(name,value);
  }
  const model={name:spec.name,lattice,dimension,mu_b:spec.mu_b??1,sites:[],bonds:[]};
  if(classical) model.classical_schema='v1';
  if(spec.field!=null) {
    check(vector(spec.field,d),'expected '+d+' real spin components');
    model.field=spec.field;
  }
  if(local) model.products=[];
  const locations=[], order=[], exchanges=[];
  const groups=local?spec.blocks:spec.sites.map(s=>({members:[{site:s.id}]}));
  check(array(groups),'Expected a reference block for every site');
  // A physical spin at image t belongs to the block at translation zero.
  for(const [block,group] of groups.entries()) {
    check(group.members.length,'empty reference block');
    const spins=group.members.map((member,constituent)=>{
      const index=ids.get(member.site);
      check(index!=null,'Unknown site in reference block');
      check(!locations[index],'overlapping blocks or duplicate translated site');
      const image=shift(member.shift??[0],dimension), site=physical[index];
      locations[index]={index,position:site.position,block,constituent,spin_index:order.length,image};
      order.push(index);
      return {...site,position:add(site.position,image)};
    });
    const position=spins[0].position;
    if(local) {
      for(const s of spins) s.position=sub(s.position,position);
      model.sites.push({kind:'block',spins,internal_bonds:[],weak_bonds:[],position});
    } else model.sites.push(spins[0]);
  }
  check(order.length===physical.length,'blocks must cover every site exactly once');
  for(const [i,bond] of spec.bonds.entries()) {
    const a=ids.get(bond.a), b=ids.get(bond.b), delta=shift(bond.shift,dimension);
    check(a!=null&&b!=null,'bond endpoints must belong to this cell');
    check(a!==b||delta.some(Boolean),'use an onsite term for a zero-shift self interaction');
    check(!seen.has([b,a,...delta.map(x=>-x)].join(','))&&!seen.has([a,b,...delta].join(',')),
      'duplicate or reversed physical exchange');
    seen.add([a,b,...delta].join(','));
    const id=bond.id??String(i);
    check(!links.has(id),'Duplicate bond id '+id);
    const left=locations[a],right=locations[b];
    const J=exchange(bond.J,parameters,d);
    const edge={a:left.block,b:right.block,delta:add(delta,sub(left.image,right.image)),J};
    let target;
    if(local&&edge.a===edge.b&&!edge.delta.some(Boolean)) {
      const internal=model.sites[edge.a].internal_bonds;
      target=['internal_bonds',edge.a,internal.length];
      internal.push({a:left.constituent,b:right.constituent,J});
    } else {
      target=['bonds',model.bonds.length];
      model.bonds.push(local?{...edge,left_spin:left.constituent,right_spin:right.constituent}:edge);
    }
    links.set(id,{edge,left:left.constituent,right:right.constituent,index:i});
    exchanges.push({a,b,shift:delta,target});
  }
  const map=local?{version:1,lattice,dimension,origins:model.sites.map(s=>s.position),sites:locations,exchanges}:null;
  return {model,local,classical,d,links,order,locations,exchanges,map};
}

function bond_operator(op,view) {
  const {links,local,classical,d}=view;
  const selected=op.bonds??Array.from(links.keys());
  check(array(selected)&&selected.length&&selected.every(id=>links.has(id)),
    'Select existing exchange bonds for this measurement');
  check(new Set(selected).size===selected.length,'duplicate probe bond');
  const terms=selected.map(id=>links.get(id));
  const tensors=terms.map(({edge})=>op.kind==='bond_energy'?edge.J:tensor(op.tensor,d));
  if(!local) {
    const data={kind:'bond',bond_indices:terms.map(t=>t.index)};
    if(!classical&&tensors.every(t=>t.every((r,i)=>r.every((x,j)=>x===tensors[0][i][j]))))
      data.tensor=tensors[0];
    else data.tensors=tensors;
    return data;
  }
  // An internal link and an interblock link both use translated block
  // coordinates. The constituent index selects the physical spin operator.
  const components=[];
  terms.forEach(({edge,left,right},index)=>{
    const {a,b,delta}=edge, m=tensors[index];
    const zero=!m.some(row=>row.some(Boolean));
    m.forEach((row,i)=>row.forEach((coefficient,j)=>{
      if(coefficient||(zero&&i===0&&j===0)) components.push({a,b,delta,
        left:'S'+left+'.'+axes[i],right:'S'+right+'.'+axes[j],coefficient});
    }));
  });
  return {kind:'components',components};
}
function per_site(values,count) {
  check(array(values)&&values.length===count,'expected '+count+' entries, one per site');
  return values;
}
function operator(op,view,spec) {
  const {d,local,order,locations,classical}=view;
  const {kind}=op;
  if(kind==='bond'||kind==='bond_energy') return bond_operator(op,view);
  if(kind==='onsite') {
    check(!classical,'expected a spin polynomial in '+d+' ambient coordinates');
    const matrices=per_site(op.matrices,order.length);
    if(!local) return {kind,matrices};
    return {kind:'components',components:locations.map(({block,constituent},i)=>
      ({a:block,constituent,matrix:matrices[i]}))};
  }
  check(kind==='spin'||kind==='moment','Unknown measurement operator '+kind);
  let {direction}=op;
  if(typeof direction==='string') {
    check(axes.includes(direction),"expected 'x', 'y', 'z' or a direction vector");
    direction=axes.map(axis=>Number(axis===direction));
  }
  check(vector(direction,d),classical?'expected '+d+' real spin components':'spin directions require three components');
  const result={kind,direction};
  if(op.weights!=null) {
    check(Object.keys(op.weights).length===order.length&&spec.sites.every(s=>Object.hasOwn(op.weights,s.id)),
      'site mapping must cover the original sites exactly');
    result.weights=order.map(i=>op.weights[spec.sites[i].id]);
    check(result.weights.every(finite),'expected a finite real number');
  }
  return result;
}

function expansion_options(options,view) {
  const {kind,algorithm,order}=options;
  const {local,classical,order:members}=view;
  const thermal=kind==='high_temperature';
  check(['high_temperature','ising','high_field','local_product'].includes(kind),'Unsupported expansion');
  check(!classical||thermal,'classical spins require high_temperature with automatic backend');
  check(Number.isSafeInteger(order)&&order>=0,'order must be a nonnegative integer');
  check(options.symmetry===undefined||options.symmetry===false,
    'Automatic symmetry needs spglib and is unavailable in this build');
  check(options.arithmetic==null||options.arithmetic==='floating',"Only GLC's default floating solver is available");
  const limits={...options.limits};
  if(limits.max_clusters==null) delete limits.max_clusters;
  else check(Number.isInteger(limits.max_clusters)&&limits.max_clusters>0&&limits.max_clusters<=0xffffffff,
    'max_clusters must be a positive wasm32 count or null');
  for(const key of budgets) {
    if(!Object.hasOwn(limits,key)) limits[key]=defaultWorkspace;
    check(Number.isInteger(limits[key])&&limits[key]>0&&limits[key]<=maxWorkspace,
      key+' must be between 1 and '+maxWorkspace+' bytes');
  }
  if('sparse_waves' in limits||'wave_storage' in limits) {
    check(local&&!(('sparse_waves' in limits)&&('wave_storage' in limits))&&
      ['auto','dense','sparse'].includes(limits.wave_storage??'auto'),'expected one local-product wave storage policy');
  }
  const expansion={kind,order};
  if(algorithm!=null) {
    check(['clusters','sites','rectangles','virtual','inverse_response','abstract_graphs'].includes(algorithm),
      'unknown expansion algorithm');
    check(algorithm!=='virtual'||kind==='high_field','virtual requires high_field');
    check(algorithm!=='inverse_response'||local,'inverse_response requires floating local_product');
    check(algorithm!=='abstract_graphs'||!classical,'abstract_graphs requires floating ground states or floating or rational thermal spins');
    check(!(local||thermal)||['clusters','abstract_graphs','inverse_response'].includes(algorithm),
      'this expansion requires clusters');
    expansion.algorithm=algorithm;
  }
  if(thermal) {
    const degree=options.field_order??2;
    if(degree!==2) {
      check(Number.isInteger(degree)&&degree>=2&&degree<=order,'require 2 <= field_order <= order');
      expansion.field_order=degree;
    }
  } else if(kind==='ising') {
    check(options.axes!=null,'Ising requires a reference axis for each spin');
    expansion.reference_axes=per_site(options.axes,members.length);
    const field=options.auxiliary_field;
    if(field!=null) {
      check(finite(field)||vector(field,members.length),'auxiliary_field needs a finite real energy or one per basis site');
      if(array(field)?field.some(Boolean):field) {
        check(algorithm==null||algorithm==='sites','auxiliary_field with clusters requires glc.experimental.coupled');
        expansion.auxiliary_field=field;
        expansion.algorithm='sites';
      }
    }
  } else if(kind==='high_field'&&options.reference_fields!=null) {
    check(algorithm!=='rectangles','reference_fields requires clusters, virtual or energy-only sites');
    expansion.reference_fields=per_site(options.reference_fields,members.length);
    check(expansion.reference_fields.every(v=>vector(v,3)&&v.some(Boolean)),
      'reference_fields needs a finite nonzero three-vector per site');
  }
  return {expansion,limits};
}

function measurements(items,request,view,spec) {
  const {expansion:exp,limits}=request;
  const thermal=exp.kind==='high_temperature', higher=exp.field_order>2;
  const obs=new Map(), means=new Set(), pairs=[];
  const probe=op=>operator(op,view,spec);
  function named(name) {
    check(typeof name==='string'&&name.trim(),'measurement names must be nonempty strings');
    return name;
  }
  for(const item of items) {
    const {kind,name}=item;
    if(kind==='observable'||kind==='expectation') {
      if(kind==='expectation') {
        check(thermal&&!higher,'add_expectation requires floating high_temperature and field_order=2');
        means.add(name);
      }
      check(!obs.has(named(name)),"duplicate observable name '"+name+"'");
      check(!obs.size||thermal,'this expansion supports only one observable');
      obs.set(name,{...probe(item.operator),name});
    } else if(kind==='susceptibility') {
      const a=item.first,b=item.second??a;
      for(const key of [a,b]) check(obs.has(named(key)),"register thermal source '"+key+"' before its susceptibility");
      check(means.has(a)||means.has(b),'use add_expectation for selective thermal responses');
      check(!pairs.some(([u,v])=>(a===u&&b===v)||(a===v&&b===u)),'duplicate susceptibility pair');
      pairs.push([a,b]);
    } else if(kind==='covariances') {
      check(thermal&&obs.size,'add_covariances requires named floating thermal observables');
      check(!request.static_structure,'equal-time measurements already requested');
      request.static_structure={};
      for(const key of ['momenta','pairs']) if(item[key]!=null) request.static_structure[key]=item[key];
    } else {
      check(!thermal,'measurement not available in this expansion');
      if(kind==='static_response') {
        check(!request.static_response,'invalid or repeated static response');
        request.static_response={kind:'field',A:probe(item.operator)};
      } else if(kind==='excitations') {
        check(exp.algorithm!=='rectangles','excitation sector incompatible with algorithm');
        check(!exp.excitations,'repeated or incompatible excitation sector');
        if(typeof item.levels==='string') {
          check(['all','lowest_multiplet'].includes(item.levels),'expected a level list, all or lowest_multiplet');
          check(item.levels!=='lowest_multiplet'||view.local,'lowest_multiplet requires local_product');
        }
        exp.excitations=true;
        if(item.levels!=null) exp.excitation_levels=item.levels;
        if(item.momenta!=null) exp.momenta=item.momenta;
      } else if(kind==='dynamical_structure_factor') {
        const entries=Object.entries(item.probes??{});
        check(entries.length&&!request.dynamics,'expected one nonempty mapping of named probes per measurement family');
        request.dynamics={probes:entries.map(([label,op])=>({...probe(op),name:named(label)}))};
      } else throw new Error("Unsupported measurement '"+kind+"'");
    }
  }
  check(!higher||obs.size===1,'field_order above two requires a single thermal observable');
  if(request.dynamics) {
    check(exp.algorithm!=='rectangles','rectangles do not support dynamical probes');
    exp.excitations=true;
  }
  if(exp.algorithm==='inverse_response')
    check(request.static_response&&!obs.size&&!exp.excitations,'inverse_response requires add_static_response alone');
  if(exp.auxiliary_field!=null) {
    check(!limits.site_level_bound||(!exp.excitations&&(!obs.size||limits.require_site_certificate)),
      'auxiliary_field with site_level_bound needs energy alone or a certified diagonal observable');
    check(exp.excitation_levels==null&&!request.static_response&&!request.dynamics,
      'auxiliary_field supports energy, one observable and ordinary one-particle excitations');
  }
  const probes=Array.from(obs.values());
  if(request.static_structure) request.static_structure.probes=probes;
  if(means.size) {
    // add_observable requests every mutual susceptibility. add_expectation
    // participates only in the explicitly selected additional pairs.
    const full=Array.from(obs.keys()).filter(name=>!means.has(name));
    request.susceptibilities=full.flatMap((a,i)=>full.slice(i).map(b=>[a,b])).concat(pairs);
  }
  if(means.size||probes.length>1) request.observables=probes;
  else if(probes.length===1) request.observable=probes[0];
}

function describe(request,view,classical_info) {
  const {expansion:e,model}=request;
  const tuple=v=>'('+v.join(', ')+')';
  const backend=view.classical?'classical':view.local?'local':'spin';
  const variable=e.kind==='high_temperature'?'beta':'lambda';
  const lines=[e.kind+'   '+backend+'   order '+e.order+'   '+variable];
  if(view.classical&&classical_info) {
    const info=classical_info(request);
    lines.push('kernel '+info.kernel+'   measure '+info.measure);
  }
  if(view.local) lines.push('h0 = onsite terms and internal_bonds',
    'v = weak_bonds, weak onsite terms, external bonds and products');
  if(e.reference_fields) lines.push('h0 = -sum_i reference_fields[i] . S_i (energy units)','v = physical Hamiltonian - h0');
  if(e.auxiliary_field!=null) lines.push('auxiliary_field = '+JSON.stringify(e.auxiliary_field)+' (energy units)',
    'A = sum_i auxiliary_field[i] reference_axes[i] . S_i','h0 = diagonal - A, v = off-diagonal + A');
  if(e.field_order) lines.push('field derivatives of log Z through order '+e.field_order);
  const members=model.sites.map(()=>[]);
  for(const i of view.order) {
    const {block,image}=view.locations[i];
    members[block].push(i+'@'+tuple(image));
  }
  for(const [i,site] of model.sites.entries()) {
    if(view.classical) lines.push('site '+i+'   unit spin N='+site.components+'   ambient D='+view.d);
    else {
      const size=(site.spins??[site]).reduce((n,s)=>n*BigInt(s.twice_spin+1),1n);
      lines.push('vertex '+i+'   '+members[i].join(', ')+'   dimension '+size);
    }
  }
  if(!view.classical) for(const {edge,index} of view.links.values()) {
    const {a,b,target}=view.exchanges[index];
    lines.push(target[0]+'   '+a+' -> '+b+'   vertices '+edge.a+' -> '+edge.b+
      ' at '+tuple(edge.delta)+'   j = '+tuple(edge.J.map(tuple)));
  }
  const names=probes=>probes.map(p=>p.name).join(', ');
  lines.push('observables: '+names(request.observables??(request.observable?[request.observable]:[])));
  if(request.susceptibilities) lines.push('susceptibilities: '+(request.susceptibilities.map(tuple).join(', ')||'none'));
  lines.push('sectors: '+(e.excitations?'one':''));
  if(e.excitations&&view.local) lines.push('levels: '+(e.excitation_levels??'lowest_multiplet'));
  for(const key of ['dynamics','static_structure']) if(request[key]) lines.push(key+': '+names(request[key].probes));
  lines.push('normalization: per cell and per physical spin',
    'requests: '+Object.keys(request).filter(k=>k!=='model'&&k!=='expansion').join(', '));
  return lines.join('\n');
}

export function prepare(run,classical_info) {
  const spec=run.modelSnapshot;
  check(run.schema===1&&spec&&run.model===spec.id,'Expected a version 1 run with a matching model snapshot');
  const view=layout(spec,run.overrides,run.expansion.kind==='local_product');
  const {expansion,limits}=expansion_options(run.expansion,view);
  const request={model:view.model,expansion,symmetry:{enabled:false},limits};
  measurements(run.measurements??[],request,view,spec);
  const description=describe(request,view,classical_info);
  const sites_text=view.map?JSON.stringify({...view.map,model_sha256:model_hash(request.model)},null,2)+'\n':null;
  return {request,description,sitesText:sites_text};
}

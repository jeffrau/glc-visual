// Worker-local views of native GLC results. The original result, including
// excitation amplitudes, stays independent of the scalar series used for fits.
import {modelHash as model_hash, float_string} from './model-hash.js';

const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const index = x => Number.isSafeInteger(x) && x >= 0;
function check(ok, message) {
  if (!ok) throw new Error(message);
}

// Convert an exact ratio only at the numerical interface. Separately rounding
// large integers to Number can give Infinity / Infinity or lose low bits.
function fraction(token) {
  check(typeof token === 'string' && /^(0|-?[1-9]\d*)(\/[1-9]\d*)?$/.test(token),
    'Expected a reduced fraction string');
  const [a,b] = token.split('/');
  if (!b) return Number(a);
  const n = BigInt(a.startsWith('-') ? a.slice(1) : a), d = BigInt(b);
  let x = n, y = d;
  while (y) [x,y] = [y,x%y];
  check(d !== 1n && x === 1n, 'Noncanonical rational coefficient');
  const sign = a.startsWith('-') ? -1 : 1;
  let power = n.toString(2).length - d.toString(2).length;
  if (power > 1024) throw new Error('Coefficient exceeds floating range');
  if (power < -1075) return sign * 0;
  if (power < 0 ? (n << BigInt(-power)) < d : n < (d << BigInt(power))) power--;
  const unit = Math.max(power - 52, -1074);
  x = n << BigInt(Math.max(0, -unit));
  y = d << BigInt(Math.max(0, unit));
  let m = x / y;
  const twice = 2n * (x % y);
  if (twice > y || (twice === y && m % 2n)) m++;
  return sign * Number(m) * 2 ** unit;
}

function numeric_hopping(data) {
  const count = data.sites_per_cell, flavors = data.excitation_flavors;
  check(data.backend === 'ising' && index(count) && Array.isArray(flavors) &&
    flavors.length === count && flavors.every((f,i)=>f.index===i && f.site_index===i && f.local_level===1),
    'Invalid exact excitation flavors');
  const rows = new Map();
  const hopping = data.hopping.map(({a,b,delta,coefficients,known_order}) => {
    check(index(a) && a < count && index(b) && b < count && Array.isArray(delta) &&
      delta.length === 3 && delta.every(Number.isSafeInteger), 'Invalid exact hopping index');
    check(known_order === data.computed_order && coefficients.length === known_order+1,
      'Inconsistent exact hopping order');
    const key = [a,b,...delta].join(',');
    check(!rows.has(key), 'Duplicate exact hopping');
    rows.set(key, coefficients);
    return {a,b,delta,coefficients:coefficients.map(value=>[fraction(value),0])};
  });
  for (let i=0; i<count; i++)
    check(rows.has([i,i,0,0,0].join(',')), 'Missing onsite excitation series');
  for (const {a,b,delta,coefficients} of data.hopping) {
    const reverse = rows.get([b,a,...delta.map(t=>-t)].join(','));
    check(coefficients.every((v,i)=>v===reverse?.[i]), 'Nonreciprocal exact hopping');
  }
  const {dimension=1,sites} = data.input.model;
  const model = {dimension, sites:sites.map(({position=[0,0,0]})=>({position}))};
  return {input:{model},computed_order:data.computed_order,excitation_flavors:flavors,hopping};
}

// Exact saved responses must occur in reciprocal pairs. Validate even
// unselected channels before handing a result back to the caller.
function check_exact_rows(data) {
  for (const key of ['static_structure','spatial_susceptibilities','thermal_frequency_moments','quantum_fisher_information']) {
    if (!(key in data)) continue;
    const {channels,components,means,covariance,moments} = data[key];
    const order = data.computed_order - Number(key==='spatial_susceptibilities');
    check(data.algorithm==='abstract_graphs' && data.backend==='high_temperature' &&
      new Set(channels).size===channels.length && means.length===components.length, 'Invalid rational response table');
    for (const [i,{channel,position}] of components.entries()) {
      check(index(channel) && channel<channels.length && position.length===3 && position.every(Number.isFinite) &&
        means[i].known_order===order && means[i].coefficients.length===order+1 &&
        means[i].coefficients.every(c=>c==='0'), 'Invalid rational component or spin mean');
    }
    const tables = key==='thermal_frequency_moments' ? Object.values(moments) : [covariance];
    for (const rows of tables) {
      const seen = new Map();
      for (const {a,b,delta,coefficients,known_order} of rows) {
        const id = [a,b,...vector(delta)].join(',');
        check(index(a) && a<components.length && index(b) && b<components.length &&
          delta.every(Number.isSafeInteger) && !delta.slice(data.input.model.dimension??1).some(Boolean) &&
          !seen.has(id) && known_order===order && coefficients.length===order+1, 'Invalid rational correlation row');
        coefficients.forEach(fraction);
        seen.set(id,coefficients);
      }
      for (const {a,b,delta,coefficients} of rows) {
        const reverse = seen.get([b,a,...vector(delta).map(t=>-t)].join(','));
        check(coefficients.every((c,i)=>c===reverse?.[i]), 'Nonreciprocal rational correlation');
      }
    }
  }
}

function load(text, sites_text) {
  let data = JSON.parse(text);
  check(record(data) && !('experimental' in data) && index(data.computed_order) &&
    typeof data.backend === 'string' && record(data.series) && Object.keys(data.series).length,
    'Unsupported GLC result');
  const thermal = data.backend === 'high_temperature';
  const exact = data.arithmetic === 'rational' && data.schema_version === 2 &&
    data.coefficient_encoding === 'reduced_fraction';
  const classical = thermal && data.classical?.schema === 'v1' && data.arithmetic === 'floating' &&
    data.schema_version === undefined;
  check(exact || ((classical || data.schema_version === 1) && data.arithmetic !== 'rational' &&
    !('coefficient_encoding' in data)), 'Unsupported GLC result schema or encoding');
  if (sites_text != null) {
    const map = JSON.parse(sites_text);
    check(map?.version === 1 && Array.isArray(map.sites) && data.input?.model &&
      map.model_sha256 === model_hash(data.input.model, text), 'Physical site map does not match this result');
  }
  const quad = data.arithmetic === 'quad' || data.expansion?.arithmetic === 'quad';
  const tokens = new WeakMap();
  if (quad) {
    // The source context is optional in older browsers. The saved text is
    // always retained by the project, independently of the analysis worker.
    data = JSON.parse(text, function(key, value, context) {
      if (Array.isArray(this) && typeof value === 'number' && context?.source) {
        if (!tokens.has(this)) tokens.set(this, []);
        tokens.get(this)[key] = context.source;
      }
      return value;
    });
  }
  const series = new Map();
  for (const [name,entry] of Object.entries(data.series)) {
    const {variable,normalization,coefficients,known_order,log_offset} = entry;
    check(name && typeof variable === 'string' && typeof normalization === 'string' &&
      index(known_order) && Array.isArray(coefficients) && coefficients.length === known_order+1,
      'Invalid saved series or order for ' + name);
    const values = exact ? coefficients.map(fraction) : coefficients;
    if (exact) {
      const reduced = thermal && /^(energy|observable|susceptibility)_/.test(name);
      check(variable === (thermal ? 'beta' : 'lambda') && known_order === data.computed_order - Number(reduced),
        'Inconsistent exact series order or variable');
      check(Boolean(log_offset) === /^(log_partition|entropy_over_kB)_/.test(name),
        'Inconsistent logarithmic offset');
      if (log_offset) {
        check(typeof log_offset.argument === 'string' && /^[1-9]\d*$/.test(log_offset.argument),
          'Expected a positive integer logarithm argument');
        values[0] += fraction(log_offset.multiplier) * Math.log(Number(log_offset.argument));
      }
    }
    check(values.every(Number.isFinite), 'Invalid coefficient in ' + name);
    series.set(name,{variable,normalization,coefficients:values,decimals:tokens.get(coefficients)});
  }
  const single = data.input?.observable?.name;
  const names = data.thermal_response?.names ?? (single ? [single] : []);
  check(Array.isArray(names) && names.every(n=>typeof n==='string'), 'Invalid thermal observable names');
  if (exact) check_exact_rows(data);
  const spectrum = exact && data.hopping ? numeric_hopping(data) : data;
  return {data,series,names,spectrum,exact,quad};
}

function named(result, name) {
  check(result.series.has(name), 'No saved series named ' + name);
  return result.series.get(name);
}

function terms(source, exact) {
  if (!record(source)) return [[source,1]];
  const entries = Object.entries(source);
  check(entries.length, 'Empty operator combination');
  return entries.map(([name,w])=>{
    if (exact && typeof w === 'string') w = w.includes('/') ? fraction(w) : Number(w);
    check(Number.isFinite(w), 'Expected a finite operator weight');
    return [name,w];
  });
}

function thermal_series(result, first, second, per, susceptibility) {
  const {data,names,exact} = result;
  const response = data.thermal_response;
  const channel = name => {
    const i = names.indexOf(name);
    check(i !== -1, 'Unknown thermal observable ' + name);
    return i;
  };
  function select(a,b) {
    const i = channel(a), j = channel(b);
    let key;
    if (!susceptibility) key = response ? response.expectation_keys[i] : 'observable';
    else if (!response) {
      check(data.input?.expansion?.kind === 'high_temperature', 'Susceptibility requires a thermal source');
      key = 'susceptibility';
    } else if (response.selected_susceptibilities) {
      const pair = response.selected_susceptibilities.find(([x,y])=>x===Math.min(i,j) && y===Math.max(i,j));
      check(pair, 'Susceptibility of ' + a + ' and ' + b + ' was not requested');
      key = pair[2];
    } else key = response.susceptibility_keys[i][j];
    return named(result, key + '_per_' + per);
  }
  if (!record(first) && !record(second)) return select(first,second);
  const left = terms(first,exact), right = susceptibility ? terms(second,exact) : [];
  const coefficients = [];
  let variable, normalization;
  for (const [a,w] of left) for (const [b,v] of susceptibility ? right : [[a,1]]) {
    const entry = select(a,b);
    variable = entry.variable;
    normalization = exact ? entry.normalization : 'per '+per;
    entry.coefficients.forEach((c,i)=>{coefficients[i] = (coefficients[i] ?? 0) + w*v*c;});
  }
  return {variable,normalization,coefficients};
}

function vector(q) {
  check(Array.isArray(q) && q.length >= 1 && q.length <= 3 && q.every(Number.isFinite),
    'Expected one to three finite coordinates');
  return [q[0],q[1]??0,q[2]??0];
}

// Reduce the saved connected rows at an arbitrary reciprocal momentum.
// Preserve the basis displacement in every phase, even in an open supercell.
function spatial(result, first, second, q, per, susceptibility) {
  const {data,exact} = result;
  const section = susceptibility ? data.spatial_susceptibilities : data.static_structure;
  check(section, susceptibility ? 'Missing spatial susceptibility' : 'No saved static structure data');
  const {channels,components} = section;
  const divisor = per === 'cell' ? 1 : data.sites_per_cell;
  const n = data.computed_order + (susceptibility ? 0 : 1);
  const re = Array(n).fill(0), im = Array(n).fill(0);
  function add(values, x, y) {
    check(values.length === n, 'Inconsistent covariance order');
    for (let k=0; k<n; k++) {
      const [a,b] = exact ? [fraction(values[k]),0] : values[k];
      check(Number.isFinite(a) && Number.isFinite(b), 'Invalid covariance coefficient');
      re[k] += x*a-y*b;
      im[k] += y*a+x*b;
    }
  }
  const saved = !susceptibility && !exact && typeof first === 'string' && typeof second === 'string' &&
    section.momenta?.find(point=>vector(point.q).every((t,i)=>t===q[i]));
  if (saved) {
    const i = channels.indexOf(first), j = channels.indexOf(second);
    check(i>=0 && j>=0, 'Unknown response channel');
    add(saved.tensor_series.map(t=>t[i][j]), (data.sites_per_cell||1)/divisor, 0);
  } else {
    function weights(source) {
      const weights = new Map(), used = new Set();
      for (const [key,w] of terms(source,exact)) {
        const c = index(key) ? components[key]?.channel : channels.indexOf(key);
        check(index(c), 'Unknown response channel ' + key);
        used.add(c);
        components.forEach(({channel},i)=>{
          if (index(key) ? key===i : channel===c) weights.set(i,(weights.get(i)??0)+w);
        });
      }
      return {weights,used};
    }
    const left = weights(first), right = weights(second);
    if (susceptibility) for (const i of left.used) for (const j of right.used) {
      check(section.pairs.some(([a,b])=>a===Math.min(i,j) && b===Math.max(i,j)), 'Missing spatial susceptibility');
    }
    for (const row of section.covariance) {
      const {a,b,delta} = row;
      const weight = (left.weights.get(a)||0)*(right.weights.get(b)||0)/divisor;
      if (!weight) continue;
      const turns = q.reduce((sum,t,i)=>sum+t*(delta[i]+(components[b].position[i]-components[a].position[i])),0);
      const angle = 2*Math.PI*(turns-Math.round(turns));
      // Exact quarter turns in saved Kubo rows should not leak a tiny
      // real part into a coefficient that vanishes by symmetry.
      const quarter = (4*turns%4+4)%4;
      const precise = susceptibility && Number.isInteger(4*turns);
      const x = weight*(precise ? [1,0,-1,0][quarter] : Math.cos(angle));
      const y = weight*(precise ? [0,1,0,-1][quarter] : Math.sin(angle));
      add(row.coefficients,x,y);
      if (susceptibility && row.residuals) add(row.residuals,x,y);
    }
  }
  check(im.every((v,i)=>Math.abs(v)<=1e-10*(1+Math.hypot(re[i],v))),
    'Complex response cannot be represented as a real series');
  return {variable:data.backend==='high_temperature'?'beta':'lambda',normalization:'per '+per,coefficients:re};
}

function access(result, accessor, args={}) {
  const {name,first,second,order,momentum=[0],per='site'} = args;
  const {data} = result;
  if (accessor === 'series') return named(result,name);
  if (accessor === 'energy') return named(result,'energy_per_site');
  if (accessor === 'energy_per_cell') return named(result,'energy_per_cell');
  check(per === 'site' || per === 'cell', "per must be 'site' or 'cell'");
  check(per === 'cell' || data.sites_per_cell, "Physical spin count is unspecified, use per='cell'");
  switch (accessor) {
    case 'heat_capacity': return named(result,'heat_capacity_over_kB_per_'+per);
    case 'entropy': return named(result,'entropy_over_kB_per_'+per);
    case 'log_partition': return named(result,'log_partition_per_'+per);
    case 'expectation': return thermal_series(result,name,name,per,false);
    case 'susceptibility': {
      const q = vector(momentum ?? [0]);
      return q.some(Boolean) ? spatial(result,first,second??first,q,per,true)
        : thermal_series(result,first,second??first,per,true);
    }
    case 'field_derivative': {
      check(data.input?.expansion?.kind === 'high_temperature', 'Field derivative requires high_temperature');
      check(result.names.includes(name), 'Unknown thermal observable ' + name);
      check(index(order) && order>=1 && order<=(data.field_order??2), 'Invalid field derivative order');
      if ('field_order' in data) return named(result,'field_derivative_'+order+'_per_'+per);
      const s = thermal_series(result,name,name,per,order===2);
      return {variable:s.variable,normalization:s.normalization,coefficients:[0,...s.coefficients]};
    }
    case 'variance': return spatial(result,name,name,vector(momentum),per,false);
    case 'covariance': return spatial(result,first,second,vector(momentum),per,false);
    default: throw new Error('Unknown series accessor');
  }
}

export class Results {
  #next = 1;
  #items = new Map();

  dispatch(request, analyze) {
    const {op,handle} = request;
    if (op === 'load') {
      const item = load(request.text, request.sitesText);
      const id = this.#next++;
      this.#items.set(id,item);
      return {handle:id, backend:item.data.backend, series:[...item.series.keys()], observables:[...item.names]};
    }
    const item = this.#items.get(handle);
    check(item, 'Unknown result handle');
    switch (op) {
      case 'release':
        this.#items.delete(handle);
        return null;
      case 'series': {
        const {coefficients,decimals,variable,normalization} = access(item,request.accessor,request.args);
        check(coefficients.every(Number.isFinite), 'Non-finite series coefficient');
        return {coefficients:[...coefficients],decimals:decimals?.slice() ?? coefficients.map(float_string),
          order:coefficients.length-1,variable,normalization};
      }
      case 'table':
      case 'approximant':
        return analyze({...request, coefficients:named(item,request.name).coefficients});
      case 'spectrum':
        check(!item.quad,'Quad spectra require the optional native quad solver');
        check(!item.exact || item.data.hopping, 'No excitation series was calculated');
        return analyze({...request, result:item.spectrum});
      default: throw new Error('Unknown result operation');
    }
  }
}

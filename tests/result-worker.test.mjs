import assert from 'node:assert/strict';
import {readFile as read_file} from 'node:fs/promises';
import {test} from 'node:test';
import {Results} from '../workers/results.js';

const example = name => read_file(new URL('../examples/results/' + name + '.json', import.meta.url), 'utf8');
const square = await example('square');
const dimer = await example('dimer');
const sites = await example('dimer.json.sites');
const load = (worker,data) => worker.dispatch({op:'load',text:JSON.stringify(data)}).handle;
const read = (worker,handle,accessor,args) => worker.dispatch({op:'series',handle,accessor,args});

test('loaded results keep independent series, handles and physical site maps', async () => {
  const worker = new Results();
  const a = worker.dispatch({op:'load',text:square});
  const b = worker.dispatch({op:'load',text:await example('planar')});
  const c = worker.dispatch({op:'load',text:dimer,sitesText:sites});
  assert.deepEqual(a.observables,['mz']);
  assert.deepEqual(b.observables,['x']);
  assert.deepEqual(c.observables,[]);
  assert.equal(c.backend,'local_product');
  assert.ok(a.series.includes('heat_capacity_over_kB_per_site'));
  assert.equal(read(worker,c.handle,'energy').coefficients[0],-3/8);
  assert.deepEqual(read(worker,b.handle,'susceptibility',{first:'x'}).coefficients.slice(0,3),[0,0.5,1]);
  assert.throws(()=>worker.dispatch({op:'load',text:square,sitesText:sites}),/site map/);
  const chi = read(worker,a.handle,'susceptibility',{first:'mz'});
  assert.equal(chi.order,8);
  assert.equal(chi.variable,'beta');
  assert.deepEqual(chi.decimals.map(Number),chi.coefficients);
  assert.deepEqual(read(worker,a.handle,'field_derivative',{name:'mz',order:2}).coefficients,[0,...chi.coefficients]);
  assert.deepEqual(read(worker,a.handle,'field_derivative',{name:'mz',order:1}).coefficients,
    [0,...read(worker,a.handle,'expectation',{name:'mz'}).coefficients]);
  assert.throws(()=>read(worker,a.handle,'field_derivative',{name:'mz',order:3}),/order/);
  for (const accessor of ['__proto__','save','constructor','toString']) {
    assert.throws(()=>read(worker,a.handle,accessor),/accessor/);
    assert.throws(()=>read(worker,a.handle,'series',{name:accessor}),/saved series/);
  }
  assert.equal(worker.dispatch({op:'release',handle:a.handle}),null);
  assert.throws(()=>read(worker,a.handle,'energy'),/handle/);
  assert.throws(()=>worker.dispatch({op:'release',handle:a.handle}),/handle/);
  assert.equal(read(worker,c.handle,'energy_per_cell').coefficients[0],-3/4);
});

test('order mismatches and unsupported schemas are rejected before registration', () => {
  const worker = new Results();
  const bad = JSON.parse(square);
  assert.throws(()=>load(worker,{...bad,schema_version:7}),/schema/);
  bad.series.energy_per_cell.known_order++;
  assert.throws(()=>load(worker,bad),/order/);
  assert.equal(worker.dispatch({op:'load',text:square}).handle,1);
});

test('preserve quad coefficient text without rewriting the saved spectrum', () => {
  const worker = new Results();
  const token = '0.375000000000000000000000000004';
  const text = JSON.stringify({...JSON.parse(square),arithmetic:'quad'}).replaceAll('0.375,',token+',');
  const {handle} = worker.dispatch({op:'load',text});
  const series = read(worker,handle,'heat_capacity');
  assert.equal(series.decimals[2],token);
  assert.equal(series.coefficients[2],.375);
  assert.throws(()=>worker.dispatch({op:'spectrum',handle},()=>null),/quad/);
});

test('selected thermal pairs are symmetric and omitted responses stay unavailable', () => {
  const worker = new Results();
  const data = JSON.parse(square);
  data.thermal_response = {names:['x','y'],expectation_keys:['x_mean','y_mean'],
    selected_susceptibilities:[[0,1,'mixed']]};
  for (const per of ['site','cell']) {
    const source = data.series['susceptibility_per_'+per];
    data.series['mixed_per_'+per] = source;
    data.series['x_mean_per_'+per] = source;
    data.series['y_mean_per_'+per] = source;
  }
  const handle = load(worker,data);
  const coefficients = read(worker,handle,'susceptibility',{first:'y',second:'x',per:'cell'}).coefficients;
  assert.equal(coefficients[1],.25);
  assert.throws(()=>read(worker,handle,'susceptibility',{first:'x'}),/not requested/);
  assert.throws(()=>read(worker,handle,'susceptibility',{first:'z'}),/observable/);
  assert.deepEqual(read(worker,handle,'expectation',{name:{x:2,y:-1}}).coefficients,coefficients);
  assert.equal(read(worker,handle,'susceptibility',{first:{x:2},second:{y:3}}).coefficients[1],1.5);
});

test('spatial accessors use saved tensors, cell normalization and translated basis phases', () => {
  const worker = new Results();
  const data = JSON.parse(square);
  data.sites_per_cell = 2;
  data.computed_order = 1;
  const components = [{channel:0,position:[0,0,0]},{channel:0,position:[.5,0,0]}];
  const rows = [{a:0,b:1,delta:[1,0,0]},{a:1,b:0,delta:[-1,0,0]}];
  data.static_structure = {components,channels:['mz'],
    momenta:[{q:[0,0,0],tensor_series:[[[[1,0]]],[[[2,0]]]]}],
    covariance:rows.map(r=>({...r,coefficients:[[1,0],[2,0]]}))};
  data.spatial_susceptibilities = {components,channels:['mz'],pairs:[[0,0]],
    covariance:rows.map(r=>({...r,coefficients:[[3,0]]}))};
  const handle = load(worker,data);
  assert.deepEqual(read(worker,handle,'variance',{name:'mz',per:'cell'}).coefficients,[2,4]);
  assert.deepEqual(read(worker,handle,'covariance',{first:'mz',second:'mz',momentum:[1/3]}).coefficients,[-1,-2]);
  assert.deepEqual(read(worker,handle,'susceptibility',{first:'mz',momentum:[1/3]}).coefficients,[-3]);
  assert.deepEqual(read(worker,handle,'susceptibility',{first:'mz',momentum:[.5]}).coefficients,[0]);
  assert.throws(()=>read(worker,handle,'variance',{name:'mz',momentum:[]}),/coordinates/);
});

test('rational coefficients and additive logarithms reach both fit paths as numbers', () => {
  const worker = new Results();
  const name = 'log_partition_per_site';
  const item = {variable:'beta',known_order:2,normalization:'per site',coefficients:['0','1/3','-2/3'],
    log_offset:{argument:'4',multiplier:'1/2'}};
  const data = {schema_version:2,arithmetic:'rational',coefficient_encoding:'reduced_fraction',
    backend:'high_temperature',computed_order:2,sites_per_cell:1,series:{[name]:item}};
  const handle = load(worker,data);
  const expected = [Math.log(2),1/3,-2/3];
  assert.deepEqual(read(worker,handle,'log_partition').coefficients,expected);
  for (const op of ['table','approximant']) {
    const actual = worker.dispatch({op,handle,name}, request=>request.coefficients);
    assert.deepEqual(actual,expected);
  }
  for (const bad of ['1/0','-0','1/1','2/4','0/5']) {
    item.coefficients[1] = bad;
    assert.throws(()=>load(worker,data),/fraction|rational/);
  }
  item.coefficients[1] = '1'+'0'.repeat(400)+'/3'+'0'.repeat(399)+'1';
  assert.equal(read(worker,load(worker,data),'log_partition').coefficients[1],1/3);
});

test('rational hopping is checked before converting to the spectrum input', () => {
  const worker = new Results();
  const data = {schema_version:2,arithmetic:'rational',coefficient_encoding:'reduced_fraction',
    backend:'ising',computed_order:1,sites_per_cell:1,input:{model:{dimension:1,sites:[{}]}},
    series:{energy_per_site:{variable:'lambda',known_order:1,normalization:'per site',coefficients:['-1','0']}},
    excitation_flavors:[{index:0,site_index:0,local_level:1}],
    hopping:[0,1,-1].map(d=>({a:0,b:0,delta:[d,0,0],known_order:1,coefficients:d?['0','1/8']:['1','0']}))};
  const handle = load(worker,data);
  const spectrum = worker.dispatch({op:'spectrum',handle},req=>req.result);
  assert.deepEqual(spectrum.hopping[1].coefficients,[[0,0],[.125,0]]);
  assert.deepEqual(spectrum.input.model.sites[0].position,[0,0,0]);
  data.hopping.pop();
  assert.throws(()=>load(worker,data),/reciprocal/);
});

test('exact spatial rows must have matching reversed partners', () => {
  const worker = new Results();
  const data = {schema_version:2,arithmetic:'rational',coefficient_encoding:'reduced_fraction',
    backend:'high_temperature',computed_order:1,sites_per_cell:1,algorithm:'abstract_graphs',
    input:{model:{dimension:1}},series:{energy_per_site:{variable:'beta',known_order:0,
      normalization:'per site',coefficients:['0']}},
    static_structure:{channels:['z'],components:[{channel:0,position:[0,0,0]}],
      means:[{known_order:1,coefficients:['0','0']}],
      covariance:[1,-1].map(d=>({a:0,b:0,delta:[d,0,0],known_order:1,coefficients:['1/8','0']}))}};
  const handle = load(worker,data);
  assert.deepEqual(read(worker,handle,'variance',{name:'z',momentum:[.5]}).coefficients,[-.25,0]);
  data.static_structure.covariance.pop();
  assert.throws(()=>load(worker,data),/reciprocal/);
});

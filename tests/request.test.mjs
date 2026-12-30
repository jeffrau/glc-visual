import assert from 'node:assert/strict';
import {test} from 'node:test';
import {example,loadRuntime as load_runtime} from '../tools/node-runtime.mjs';
import {cell_geometry,prepare} from '../workers/request.js';

const {dispatch}=await load_runtime();
function send(op,data) {
  const response=dispatch({op,...data});
  assert.equal(response.type,'done',response.error?.message);
  return response.value;
}
const solve=run=>JSON.parse(send('run',{run}).text);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' != '+b);

test('unit cells supply the unused axes and translate Cartesian coordinates once',()=>{
  const chain=cell_geometry({vectors:[[2]]});
  assert.deepEqual(chain.lattice,[[2,0,0],[0,1,0],[0,0,1]]);
  assert.deepEqual(chain.position([1]),[.5,0,0]);
  const layer=cell_geometry({vectors:[[2,0],[1,2]]});
  assert.deepEqual(layer.position([1,1,3]),[.25,.5,3]);
  assert.throws(()=>cell_geometry({vectors:[[1],[2]]}),/dependent/);
});

test('parameter sums, spin fractions and physical exchange counting',async()=>{
  const run=await example('square');
  const old=structuredClone(run);
  const {request,sitesText:sites_text}=prepare(run);
  assert.deepEqual(run,old);
  assert.equal(sites_text,null);
  assert.equal(request.model.sites[0].twice_spin,1);
  run.overrides={J:-1};
  near(solve(run).series.susceptibility_per_site.coefficients[2],.25);
  const m=run.modelSnapshot;
  m.parameters.push({name:'A',value:1e16},{name:'B',value:-1e16});
  const {terms}=m.bonds[0].J;
  for(const parameter of ['A','B']) terms.push({parameter,matrix:terms[0].matrix});
  assert.equal(prepare(run).request.model.bonds[0].J[0][0],-1);
  m.sites[0].spin='9/2';
  assert.equal(prepare(run).request.model.sites[0].twice_spin,9);
  m.sites[0].spin='0.50000000000000001';
  assert.throws(()=>prepare(run),/half-integer/);
  m.sites[0].spin='1';
  m.bonds.push({...m.bonds[0],id:'x2',shift:[1,0]});
  assert.throws(()=>prepare(run),/reversed physical exchange/);
});

test('quantum and classical anisotropy use the same symmetrized bilinear',async()=>{
  const run=await example('square');
  run.measurements=[];
  run.modelSnapshot.bonds=[];
  const site=run.modelSnapshot.sites[0];
  // For an isolated ion E(0) is the trace average and -E'(0) the variance.
  for(const [type,z_mean,z_variance,xy_variance] of [
    ['1/2',1/4,0,0],['1',2/3,2/9,2/3],['5/2',35/12,56/9,56/3],
    ['classical_heisenberg',1/3,4/45,4/15],['classical_planar',0,0,1/2],['classical_ising',1,0,0]
  ]) {
    site.kind=type.startsWith('classical')?type:'spin';
    site.spin=type;
    site.anisotropy=[[0,0,0],[0,0,0],[0,0,1]];
    const z=solve(run).series.energy_per_site.coefficients;
    near(z[0],z_mean);near(z[1],-z_variance);
    site.anisotropy=[[0,1,0],[1,0,0],[0,0,0]];
    const xy=solve(run).series.energy_per_site.coefficients;
    near(xy[0],0);near(xy[1],-xy_variance);
  }
  site.kind='spin';site.spin='1';
  site.anisotropy=[[.1,.2,.3],[.2,.5,.4],[.3,.4,.6]];
  const h=prepare(run).request.model.sites[0].onsite;
  assert.equal(h[0][0],.9);
  assert.deepEqual(h[0][1],[.21213203435596426,-.28284271247461906]);
  assert.deepEqual(h[1][0],[.21213203435596426,.28284271247461906]);
  site.anisotropy[0][1]=7;
  assert.throws(()=>prepare(run),/symmetric/);
});

test('a translated block remaps vertices, links, weights and site-map indices together',async()=>{
  const run=await example('dimer');
  run.modelSnapshot.blocks[0].members=[{site:'b',shift:[-1]},{site:'a'}];
  run.measurements[1].probes.sz.weights={a:2,b:3};
  const {model,dynamics}=prepare(run).request;
  assert.deepEqual(dynamics.probes[0].weights,[3,2]);
  assert.deepEqual(model.sites[0].position,[-.5,0,0]);
  assert.deepEqual(model.sites[0].spins.map(s=>s.position),[[0,0,0],[.5,0,0]]);
  assert.equal(model.sites[0].internal_bonds[0].J[0][0],.3);
  assert.deepEqual(model.bonds[0].delta,[1,0,0]);
  const saved=send('run',{run}), map=JSON.parse(saved.sitesText);
  assert.deepEqual(map.sites.map(s=>s.spin_index),[1,0]);
  assert.deepEqual(map.exchanges.map(x=>x.target),[['bonds',0],['internal_bonds',0,0]]);
  const {handle}=send('load',saved);
  send('release',{handle});
  run.modelSnapshot.blocks[0].members[1].site='b';
  assert.throws(()=>prepare(run),/overlapping/);
});

test('operators retain their independent weights, support and response pairs',async()=>{
  const run=await example('square');
  const item=run.measurements[0];
  item.operator={kind:'bond_energy',bonds:['x']};
  near(solve(run).series.observable_per_site.coefficients[1],-3/16);
  item.operator={kind:'bond',tensor:1};
  near(solve(run).series.observable_per_site.coefficients[1],-3/8);
  item.operator={kind:'onsite',matrices:[[[0,[0,-.5]],[[0,.5],0]]]};
  near(solve(run).series.susceptibility_per_site.coefficients[1],.25);
  item.operator={kind:'moment',direction:'x',weights:{a:2}};
  near(solve(run).series.susceptibility_per_site.coefficients[1],1);
  item.kind='expectation';
  run.measurements.push({...item,name:'other'},{kind:'susceptibility',first:'mz',second:'other'},
    {kind:'covariances',momenta:[[0,0,0],[.5,.5,0]]});
  const {series}=solve(run);
  near(series.susceptibility_0_1_per_site.coefficients[1],1);
  assert.ok(!series.susceptibility_0_0_per_site&&series.static_structure_q1_probe1);
  run.measurements.push({kind:'susceptibility',first:'other',second:'mz'});
  assert.throws(()=>prepare(run),/duplicate susceptibility/);
});

test('automatic classical kernels follow the measurements in both inspection and execution',async()=>{
  for(const kind of ['classical_ising','classical_planar','classical_heisenberg']) {
    const run=await example('planar');
    run.modelSnapshot.sites[0].kind=kind;
    if(kind==='classical_ising') run.measurements[0].operator.direction=[0,0,1];
    const inspect=()=>send('check',{run}).description;
    const automatic=solve(run);
    const kernel=kind==='classical_ising'?'renormalized_scalar':'renormalized_vector';
    assert.equal(automatic.algorithm,'renormalized');
    assert.equal(automatic.classical.kernel,kernel);
    const measure=kind==='classical_ising'?'counting':'normalized';
    assert.ok(inspect().includes('kernel '+kernel+'   measure '+measure));
    run.expansion.algorithm='clusters';
    const ordinary=solve(run);
    assert.equal(ordinary.algorithm,'clusters');
    assert.ok(inspect().includes('kernel '+ordinary.classical.kernel+' '));
    assert.deepEqual(Object.keys(ordinary.series),Object.keys(automatic.series));
    for(const [name,{coefficients}] of Object.entries(ordinary.series)) {
      const values=automatic.series[name].coefficients;
      assert.equal(values.length,coefficients.length);
      coefficients.forEach((x,i)=>near(values[i],x));
    }
    delete run.expansion.algorithm;
    run.measurements.push({kind:'covariances',momenta:[[.125,.375,0]]});
    const spatial=solve(run);
    assert.equal(spatial.algorithm,'clusters');
    assert.equal(spatial.classical.kernel,ordinary.classical.kernel);
    assert.ok(inspect().includes('kernel '+spatial.classical.kernel+' '));
    assert.ok(spatial.static_structure);
    run.expansion.algorithm='clusters';
    assert.deepEqual(spatial.series,solve(run).series);
  }
});

test('the solver validates reference settings',async()=>{
  const run=await example('planar');
  run.modelSnapshot.sites[0].kind='spin';run.modelSnapshot.sites[0].spin=1;
  run.expansion={kind:'high_field',order:3,reference_fields:[[0,0,2]]};
  run.measurements=[{kind:'static_response',operator:{kind:'spin',direction:[1,0,0]}}];
  near(solve(run).series.susceptibility_per_site.coefficients[0],.5);
  run.expansion.reference_fields[0][2]=0;
  assert.throws(()=>prepare(run),/nonzero/);
  run.expansion={kind:'ising',order:3,axes:[[0,0,1]],auxiliary_field:.25};
  assert.throws(()=>prepare(run),/auxiliary_field/);
  run.measurements=[];
  assert.equal(prepare(run).request.expansion.algorithm,'sites');
  run.expansion.symmetry=true;
  assert.throws(()=>prepare(run),/spglib/);
  run.expansion.symmetry=false;
  run.expansion.limits={max_local_workspace_bytes:2**34};
  assert.throws(()=>prepare(run),/max_local/);
});

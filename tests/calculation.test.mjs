import assert from 'node:assert/strict';
import {test} from 'node:test';
import Examples from '../studio/js/examples.js';
import Model from '../studio/js/model.js';
import {example_project} from '../src/studio/examples.js';
import {defaultPlan,planFromRun,samplePath,specification,validatePlan} from '../src/studio/plan.js';
import {expandModel,importModel,remapLegacyProbes} from '../src/studio/model.js';
import {makeOperator} from '../src/compute/measurements.js';
import {pathSamples} from '../src/studio/path-editor.js';
import {limitError,progressText} from '../src/studio/calculation.js';
import {example,loadRuntime} from '../tools/node-runtime.mjs';

const solve=(studio,settings)=>specification(expandModel(studio,Model),studio,{...defaultPlan(),...settings});

test('every example has an editable plan and runs at its specified order in the WebAssembly solver',async()=>{
  const {dispatch}=await loadRuntime();
  for (const {id} of Examples.entries) {
    const {model,plan}=Examples.project(id);
    const p={...defaultPlan(),...plan};
    validatePlan(p);
    const run=solve(model,p);
    const reply=dispatch({op:'run',run});
    assert.equal(reply.type,'done',id+' '+reply.error?.message);
    assert.equal(JSON.parse(reply.value.text).computed_order,p.order,id);
  }
});

test('Automatic selects graphs for the thermal networks and high-field chain',async()=>{
  const {dispatch}=await loadRuntime();
  for (const [id,order] of [['kagome-correlations',6],['square-thermal',6],['transverse-ising',8]]) {
    const {model,plan}=example_project(id,Examples,Model);
    const calculate=(settings,algorithm)=>{
      const run=solve(model,settings);
      assert.equal(run.expansion.algorithm,algorithm,id);
      const reply=dispatch({op:'run',run});
      assert.equal(reply.type,'done',reply.error?.message);
      const result=JSON.parse(reply.value.text);
      assert.equal(result.input.expansion.algorithm,algorithm,id);
      assert.equal(result.computed_order,settings.order);
      return result;
    };
    const automatic=calculate({...plan,order});
    assert.equal(automatic.algorithm,'abstract_graphs',id);
    const graph=calculate({...plan,order,algorithms:{[plan.kind]:'abstract_graphs'}},'abstract_graphs');
    assert.equal(graph.algorithm,'abstract_graphs',id);
    assert.deepEqual(automatic.series,graph.series);
    if (plan.excitation) {
      assert.ok(automatic.hopping.length);
      assert.deepEqual(automatic.hopping,graph.hopping);
      // A smaller expansion of the very same chain still favors clusters.
      assert.equal(calculate({...plan,order:6}).algorithm,'clusters');
    } else {
      assert.equal(automatic.kernel,'integer_marked_graph');
      if (plan.covariance) {
        assert.ok(automatic.static_structure.covariance.length);
        assert.deepEqual(automatic.static_structure.covariance,graph.static_structure.covariance);
      }
    }
    const clusters=calculate({...plan,order,algorithms:{[plan.kind]:'clusters'}},'clusters');
    assert.equal(clusters.algorithm,'clusters',id);
    assert.deepEqual(Object.keys(clusters.series).sort(),Object.keys(automatic.series).sort());
    for (const [key,series] of Object.entries(clusters.series)) {
      const other=automatic.series[key];
      assert.equal(series.known_order,other.known_order);
      assert.equal(series.coefficients.length,other.coefficients.length);
      series.coefficients.forEach((value,n)=>
        assert.ok(Math.abs(value-other.coefficients[n])<1e-13,id+' '+key+' order '+n));
    }
  }
});

test('editable schema 1 inputs retain their measurements and references',async()=>{
  for (const key of ['square','planar']) {
    const run=await example(key);
    const studio=importModel(run.modelSnapshot,run.expansion,run.overrides,Model);
    const p=remapLegacyProbes(planFromRun(run),run.modelSnapshot,studio);
    validatePlan(p);
    assert.deepEqual(solve(studio,p).measurements,run.measurements);
  }
  assert.throws(()=>planFromRun({expansion:{kind:'local_product'}}),/outside the spin editor/);
  const m=Examples.lattice('honeycomb');
  m.sites[1].order=[0,0,-1];
  const plan={...defaultPlan(),kind:'ising',excitation:true,auxiliary_field:[1,2]};
  const run=solve(m,plan);
  assert.deepEqual(run.expansion.axes,[[0,0,1],[0,0,-1]]);
  assert.deepEqual(run.expansion.auxiliary_field,[1,2]);
  const restored=planFromRun(run);
  validatePlan(restored);
  assert.deepEqual(solve(m,restored),run);
  const p=planFromRun({...run,studio:{model:m,plan}});
  p.path[0].q[0]=1;
  assert.equal(plan.path[0].q[0],0);
});

test('only active measurements affect the input, and a run has its own snapshot',()=>{
  const m=Examples.lattice('honeycomb');
  m.sites[0].referenceStrength=2;
  m.sites[1].order=[0,1,0];
  const p={...defaultPlan(),kind:'high_field'};
  const run=solve(m,p);
  assert.deepEqual(run.expansion.reference_fields,[[0,0,2],[0,1,0]]);
  assert.deepEqual(run.measurements,[]);
  p.customField=false;
  assert.equal(solve(m,p).expansion.reference_fields,undefined);
  p.kind='high_temperature';
  p.probes[0].operator.weights={'0':1,'1':-1};
  const bond=run.modelSnapshot.bonds[0].id;
  p.probes.push({name:'E',operator:{kind:'bond_energy',bonds:[bond]}});
  p.response='selected';
  p.pairs=['0/1'];
  p.covariance=true;
  const spec=solve(m,p);
  assert.deepEqual(spec.measurements.map(i=>i.kind),['expectation','expectation','susceptibility','covariances']);
  assert.deepEqual(spec.measurements[2],{kind:'susceptibility',first:'mz',second:'E'});
  assert.deepEqual(solve(m,planFromRun(spec)),spec);
  m.sites[0].position[0]=.123;
  p.probes[1].operator.bonds[0]='missing';
  assert.notEqual(spec.modelSnapshot.sites[0].position[0],.123);
  assert.deepEqual(spec.measurements[1].operator.bonds,[bond]);
  assert.throws(()=>solve(m,p),/Reset E/);
});

test('reciprocal paths include each join once and follow open-boundary axis ordering',()=>{
  const path=[{label:'Γ',q:[0,0,0]},{label:'Y',q:[0,.5,0]},{label:'X',q:[1,.5,0]}];
  assert.deepEqual(samplePath(path,2),[[0,0,0],[0,.25,0],[0,.5,0],[.5,.5,0],[1,.5,0]]);
  assert.deepEqual(samplePath([path[0]],6),[[0,0,0]]);
  assert.throws(()=>samplePath([path[0],path[0]],2),/distinct/);
  assert.throws(()=>samplePath(path,1.5),/integer/);
  assert.throws(()=>samplePath(path,1e10),/sampled momenta/);
  const m=Examples.lattice('square');
  m.cell.open=[true,false,false];
  const high=solve(m,{kind:'high_field',path,pathSteps:1,dsf:true});
  assert.deepEqual(high.measurements[0],{kind:'excitations'});
  assert.deepEqual(high,solve(m,{kind:'high_field',path:[],pathSteps:7,dsf:true}));
  const {qs,positions}=pathSamples({path,pathSteps:1},m.cell);
  assert.deepEqual(qs,[[0,0,0],[.5,0,0],[.5,1,0]]);
  assert.deepEqual(positions,path.map(point=>point.q));
  assert.equal(high.measurements[1].kind,'dynamical_structure_factor');
  const thermal=solve(m,{covariance:true,momenta:[path[2].q]});
  assert.deepEqual(thermal.measurements.at(-1).momenta,[[.5,1,0]]);
  assert.deepEqual(path[2].q,[1,.5,0]);
});

test('guard incomplete or mismatched probes and unsupported solver settings',()=>{
  const m=Examples.lattice('square',1.5);
  const operator=makeOperator('onsite',expandModel(m,Model));
  assert.equal(operator.matrices[0].length,4);
  const matrix={probes:[{name:'A',operator}]};
  validatePlan({...defaultPlan(),...matrix});
  assert.throws(()=>validatePlan({...defaultPlan(),probes:[{name:'X',operator:{kind:'onsite'}}]}),/onsite/);
  assert.throws(()=>validatePlan({...defaultPlan(),path:[{q:[0]}]}),/momenta/);
  assert.throws(()=>solve(m,{order:1}),/order 2/);
  assert.throws(()=>solve(m,{order:2,field_order:3}),/derivative order/);
  assert.throws(()=>solve(m,{kind:'ising',auxiliary_field:1,dsf:true}),/auxiliary field/);
  assert.throws(()=>solve(m,{kind:'high_field',algorithms:{high_field:'virtual'},dsf:true}),/Virtual/);
  assert.throws(()=>solve(m,{kind:'high_field',algorithms:{high_field:'sites'},customField:false}),/Induced sites/);
  m.classical=true;
  assert.throws(()=>solve(m,{kind:'ising'}),/classical/);
  assert.throws(()=>solve(m,matrix),/Reset A/);
});

test('static, mean and spectral probes remain independent through import',()=>{
  const m=Examples.lattice('square');
  const probes=['x','y','z'].map((name,i)=>({name,operator:{kind:'spin',direction:[0,1,2].map(j=>+(j===i))},spectral:i===2}));
  const run=solve(m,{kind:'ising',mean:'x',field:'y',dsf:true,probes});
  const [mean,response,excitation,weights]=run.measurements;
  assert.equal(mean.name,'x');assert.equal(response.name,'y');
  assert.deepEqual(excitation,{kind:'excitations'});
  assert.deepEqual(Object.keys(weights.probes),['z']);
  assert.deepEqual(solve(m,planFromRun(run)),run);
  const legacy=solve(m,{kind:'ising',dsf:true,probes:probes.map(({name,operator})=>({name,operator}))});
  assert.deepEqual(Object.keys(legacy.measurements.at(-1).probes),['x','y','z']);
});
test('the order and the cluster size use separate labels and limit errors name the control',()=>{
  const run={expansion:{order:4,limits:{}}};
  assert.match(progressText(run,{size:5,count:3400}),/Cluster size 5.*3,400/);
  assert.equal(limitError(run,'cluster count exceeds max_clusters'),undefined);
  run.expansion.limits.max_clusters=125000;
  const error=limitError(run,'cluster count exceeds max_clusters');
  assert.match(error.text,/Order 4.*125,000.*Automatic/);
  assert.equal(error.label,'Maximum clusters');
  assert.equal(limitError(run,'renormalized blocks exceed max_clusters').label,'Maximum clusters');
  const memory='cluster inventory exceeds max_support_workspace_bytes';
  assert.match(limitError(run,memory).text,/1,024 MiB.*Increase Support workspace/);
  run.expansion.limits.max_support_workspace_bytes=4095*2**20;
  assert.match(limitError(run,memory).text,/4,095 MiB.*32-bit WebAssembly/);
  run.expansion.limits.max_support_workspace_bytes=2**20;
  assert.equal(limitError(run,memory).label,'Support workspace');
  assert.match(limitError(run,memory).text,/1 MiB.*Increase Support workspace/);
  assert.equal(limitError(run,'cumulants exceed max_local_workspace_bytes').label,'Local workspace');
  assert.equal(limitError(run,'Different solver failure'),undefined);
});
test('dispersion and spectral weights can be resampled from one stored expansion',async()=>{
  const {dispatch}=await loadRuntime();
  const {model,plan}=Examples.project('square_af');
  const run=solve(model,{...plan,order:3,dsf:true,probes:[{name:'mx',operator:{kind:'spin',direction:[1,0,0]}}]});
  const saved=dispatch({op:'run',run});
  assert.equal(saved.type,'done',saved.error?.message);
  const {handle}=dispatch({op:'load',text:saved.value.text}).value;
  const momenta=[[.125,.25,0],[.25,0,0]];
  const bands=dispatch({op:'spectrum',handle,momenta,order:3,at:1});
  assert.equal(bands.type,'done',bands.error?.message);
  assert.equal(bands.value.length,2);assert.equal(bands.value[0].probes.length,1);
  const copy=structuredClone(run);
  copy.measurements[0].momenta=momenta;
  const stored=JSON.parse(dispatch({op:'run',run:copy}).value.text);
  assert.deepEqual(bands.value.map(b=>b.energies),stored.bands.map(b=>b.energies));
  for(const [i,point] of bands.value.entries()) {
    const actual=point.probes[0],expected=stored.dynamics.momenta[i].probes[0];
    assert.equal(actual.name,expected.name);
    const near=(a,b)=>{
      assert.equal(a.length,b.length);
      a.forEach((x,j)=>assert.ok(Math.abs(x-b[j])<1e-13));
    };
    near(actual.band_weights,expected.band_weights);
    near(actual.total_weight_series.coefficients,expected.total_weight_series.coefficients);
  }
});

test('automatic inventory budgeting survives import, editing and saving a plan',()=>{
  const m=Examples.lattice('square');
  const original=solve(m,{});
  const manual=solve(m,{limits:{max_clusters:123456}});
  assert.deepEqual(solve(m,planFromRun(manual)),manual);
  const p=planFromRun(manual);
  p.limits.max_clusters=null;
  validatePlan(p);
  assert.deepEqual(solve(m,p),original);
  assert.equal(manual.expansion.limits.max_clusters,123456);
  for(const n of [0,-1,1.5,2**32]) assert.throws(()=>solve(m,{limits:{max_clusters:n}}),/limit|clusters/);
});

test('unpolarized neutrons request only three moment axes, with no changes to the draft probes',()=>{
  const {model,plan}=Examples.project('kitaev');
  const p={...defaultPlan(),...plan,excitation:false,neutron:true};
  const before=structuredClone(p);
  const run=solve(model,p);
  assert.deepEqual(p,before);
  assert.deepEqual(run.measurements,[{kind:'excitations'},{kind:'dynamical_structure_factor',probes:{
    Mx:{kind:'moment',direction:[1,0,0]},My:{kind:'moment',direction:[0,1,0]},Mz:{kind:'moment',direction:[0,0,1]}
  }}]);
  assert.deepEqual(solve(model,planFromRun(run)),run);
  assert.deepEqual(solve(model,{...p,neutron:false}).measurements,[]);
  assert.throws(()=>solve(model,{...p,kind:'ising',auxiliary_field:1}),/auxiliary/);
  assert.throws(()=>solve(model,{...p,algorithms:{high_field:'virtual'},excitation:true}),/Virtual/);
  assert.deepEqual(solve(model,{...p,kind:'high_temperature'}),solve(model,{...p,kind:'high_temperature',neutron:false}));
  const custom=solve(model,{...p,dsf:true,probes:[
    {name:'Mx',operator:{kind:'spin',direction:[1,0,0]}},
    {name:'parallel',operator:{kind:'moment',direction:[0,1,0]}},
    {name:'Mz',operator:{kind:'moment',direction:[0,0,2]}}
  ]}).measurements.at(-1).probes;
  assert.deepEqual(Object.keys(custom),['Mx','parallel','Mz','Mx2','Mz2']);
  assert.equal(custom.Mx.kind,'spin');
  assert.equal(custom.Mx2.kind,'moment');
});

test('both workspace budgets accept the full range of positive wasm32 byte counts',()=>{
  const model=Examples.lattice('square');
  for (const key of ['max_local_workspace_bytes','max_support_workspace_bytes']) {
    for (const n of [1,2**31,4095*2**20,2**32-1]) {
      assert.equal(solve(model,{limits:{[key]:n}}).expansion.limits[key],n);
    }
    for (const n of [-1,0,2**32]) assert.throws(()=>solve(model,{limits:{[key]:n}}),/workspace/);
  }
});

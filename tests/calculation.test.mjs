import assert from 'node:assert/strict';
import {test} from 'node:test';
import Examples from '../studio/js/examples.js';
import Model from '../studio/js/model.js';
import {defaultPlan,planFromRun,samplePath,specification,validatePlan} from '../src/studio/plan.js';
import {expandModel,importModel,remapLegacyProbes} from '../src/studio/model.js';
import {makeOperator} from '../src/compute/measurements.js';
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
  assert.deepEqual(high.measurements[0].momenta,[[0,0,0],[.5,0,0],[.5,1,0]]);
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
  assert.throws(()=>solve(m,{kind:'ising',auxiliary_field:1,dsf:true}),/auxiliary shift/);
  assert.throws(()=>solve(m,{kind:'high_field',algorithms:{high_field:'virtual'},dsf:true}),/Virtual/);
  assert.throws(()=>solve(m,{kind:'high_field',algorithms:{high_field:'sites'},customField:false}),/Induced sites/);
  m.classical=true;
  assert.throws(()=>solve(m,{kind:'ising'}),/classical/);
  assert.throws(()=>solve(m,matrix),/Reset A/);
});

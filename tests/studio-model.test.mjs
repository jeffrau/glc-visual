import {test} from 'node:test';
import assert from 'node:assert/strict';
import M from '../studio/js/model.js';
import E from '../studio/js/examples.js';
import {expandModel,importModel,remapLegacyProbes} from '../src/studio/model.js';
import {defaultPlan,planFromRun,specification,validatePlan} from '../src/studio/plan.js';
import {loadRuntime,example} from '../tools/node-runtime.mjs';

const inputs=[...Object.keys(M.lattices).map(id=>[id,E.lattice(id,.5)]),
  ...E.entries.map(({id})=>[id,E.project(id).model])];
const keys=links=>links.map(({a,b,shift})=>M.key({a:+a,b:+b,shift:[...shift,0,0].slice(0,3)})).sort();
const same=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));
let runtime;
function send(message) {
  const response=runtime.dispatch(message);
  assert.notEqual(response.type,'error',response.error?.message);
  return response.value;
}

test('Studio to the pinned GLC WebAssembly worker',async t=>{
  runtime=await loadRuntime();
  for(const [id,original] of inputs) await t.test(id,()=>{
    const m=structuredClone(original);
    M.validate(m);
    const model=expandModel(m,M);
    const restored=importModel(model,{},{},M);
    assert.equal(restored.groups.reduce((n,g)=>n+g.links.length,0),model.bonds.length);
    for(const [i,s] of restored.sites.entries()) assert.ok(M.norm(M.sub(s.position,m.sites[i].position))<1e-12);
    const shells=send({op:'shells',model});
    M.findShells(m,3).forEach(({links},i)=>assert.deepEqual(keys(links),keys(shells[i])));
    for(const [kind,classical] of [['high_temperature',false],['ising',false],['high_field',false],['high_temperature',true]]) {
      m.classical=classical;
      delete m.classicalSpace;
      const plan={...defaultPlan(),kind,order:3};
      const run=specification(expandModel(m,M),m,plan);
      const {model:native,expansion}=send({op:'check',run}).request;
      same(native.dimension,m.cell.dimension);
      same(native.lattice,model.cell.vectors);
      same(native.sites.length,m.sites.length);
      for(const [i,s] of m.sites.entries()){
        const site=native.sites[i];
        if(!classical) same(site.twice_spin,2*m.spin);
        else {same(site.kind,'classical');same(site.components,3);}
        same(site.position,s.position);same(site.g,s.frame);same(site.field,s.field);
      }
      same(native.bonds.length,model.bonds.length);
      for(const [i,{link:l,J}] of [...M.exchanges(m)].entries()){
        const b=native.bonds[i];
        same([b.a,b.b,b.delta,b.J],[l.a,l.b,l.shift,J]);
      }
      if(kind==='ising') same(expansion.reference_axes,m.sites.map(s=>s.order));
      if(kind==='high_field') same(expansion.reference_fields,m.sites.map(s=>s.order));
    }
  });
  for(const {id} of E.entries) await t.test('run '+id,()=>{
    const {model,plan}=E.project(id);
    const p={...defaultPlan(),...plan};
    validatePlan(p);
    const run=specification(expandModel(model,M),model,p);
    const {text}=send({op:'run',run});
    assert.ok(JSON.parse(text));
  });
  await t.test('mixed spin and open edges',()=>{
    const m=E.lattice('honeycomb',.5);
    m.sites[1].spin=2.5;
    m.cell.open=[true,false];
    const run=specification(expandModel(m,M),m,defaultPlan());
    const native=send({op:'check',run}).request.model;
    same(native.dimension,1);same(native.sites.map(x=>x.twice_spin),[1,5]);
    same(native.bonds.length,2);
    same(native.lattice[0],m.cell.vectors[1]);
    const reduced=M.reduced_cell(m.cell);
    same(native.sites[1].position,M.fractional(reduced,M.cartesian(m.cell,m.sites[1].position)));
    assert.ok(Math.abs(M.dot(...native.lattice.slice(0,2)))<1e-12);
    const restored=importModel(run.modelSnapshot,{},{},M);
    assert.ok(M.norm(M.sub(restored.sites[1].position,m.sites[1].position))<1e-12);
    same(restored.cell,m.cell.preset?{...m.cell,preset:undefined}:m.cell);
  });
  await t.test('moment conventions and interleaved bond probes survive older files',()=>{
    const run=specification(expandModel(E.lattice('honeycomb',.5),M),{},defaultPlan());
    const raw=run.modelSnapshot;
    raw.mu_b=.25;
    raw.sites[0].field=[0,0,1];
    raw.bonds[1].name='J2';
    run.measurements=[{kind:'observable',name:'mz',operator:{kind:'moment',direction:[0,0,1]}},
      {kind:'observable',name:'E',operator:{kind:'bond_energy',bonds:[raw.bonds[1].id]}}];
    const m=importModel(raw,run.expansion,{},M);
    const p=remapLegacyProbes(planFromRun(run),raw,m);
    same(p.probes[1].operator.bonds,[raw.bonds[1].id]);
    const restored=specification(expandModel(m,M),m,p);
    const series=run=>JSON.parse(send({op:'run',run}).text).series;
    same(series(restored),series(run));
  });
  for(const name of ['square','planar']) await t.test('import '+name,async()=>{
    const run=await example(name);
    const m=importModel(run.modelSnapshot,run.expansion,run.overrides,M);
    const p=remapLegacyProbes(planFromRun(run),run.modelSnapshot,m);
    validatePlan(p);
    const simulation=specification(expandModel(m,M),m,p);
    const results=[run,simulation].map(run=>JSON.parse(send({op:'run',run}).text));
    same(results[1].series,results[0].series);
  });
});

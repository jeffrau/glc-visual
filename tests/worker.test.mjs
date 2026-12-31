import { findShells } from '../src/model/geometry.js';
import { startRuntime } from '../workers/runtime.js';
import { lattices, latticeModel, displacement, shellLinks } from '../src/model/lattices.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read, example, loadRuntime, triangularResponse, neelResponse } from '../tools/node-runtime.mjs';

test('the Wasm solver computes all lattice examples', async () => {
  const { dispatch, capabilities } = await loadRuntime();
  assert.equal(capabilities.glcCommit, (await read('tools/glc-revision')).trim());
  assert.equal(capabilities.arithmetic, 'quad');
  assert.equal(capabilities.has_quad, false);
  const coordination = { chain:2, ladder:3, square:4, triangular:6, honeycomb:3, kagome:4,
    shastry:4, cubic:6, bcc:8, fcc:12, diamond:4, pyrochlore:6 };
  for (const key of Object.keys(lattices)) {
    const model = latticeModel(key);
    const reply = dispatch({op:'shells', model});
    assert.equal(reply.type, 'done', reply.error?.traceback);
    assert.deepEqual(findShells(model, 3).map(s=>s.links),reply.value,key);
    const groups = shellLinks(key, reply.value);
    assert.equal(2*groups[0].length / model.sites.length, coordination[key], key);
    for (const [shell,bonds] of groups.entries()) {
      const lengths = bonds.map(b => Math.hypot(...displacement(model,b)));
      assert.ok(Math.max(...lengths) - Math.min(...lengths) < 1e-9, key + shell);
      if (shell === 0) model.bonds = bonds.map(b => ({ ...b, J: 1 }));
    }
    const run = { schema:1, id:key, model:model.id, modelSnapshot:model,
      expansion:{ kind:'high_temperature', order:2 } };
    const result = dispatch({ op:'run', run });
    assert.equal(result.type, 'done', key + ': ' + result.error?.message);
    const cv = JSON.parse(result.value.text).series.heat_capacity_over_kB_per_site;
    assert.equal(cv.coefficients[2], 3*coordination[key]/32, key);
  }
  const run = await example('square');
  const reply = dispatch({ op: 'check', run });
  assert.equal(reply.type, 'done', reply.error?.traceback);
  assert.equal(reply.value.request.model.sites[0].twice_spin, 1);
});

test('module verification rejects mismatched downloads',async()=>{
  const manifest=JSON.parse(await read('wasm/manifest.json'));
  await assert.rejects(startRuntime(manifest,new Uint8Array(1)),/checksum/);
  await assert.rejects(startRuntime({...manifest,bytes:1},new Uint8Array(1)),/checksum/);
});

test('solver errors, progress and analysis share one direct instance',async()=>{
  const {dispatch}=await loadRuntime();
  const run=await example('square');
  run.expansion.limits={max_clusters:1};
  assert.match(dispatch({op:'run',run}).error.message,/max_clusters/);
  delete run.expansion.limits;
  const events=[];
  const saved=dispatch({op:'run',run},(size,count)=>events.push([size,count]));
  assert.ok(events.length>0);
  assert.equal(saved.type,'done');
  const loaded=dispatch({op:'load',text:saved.value.text});
  const {handle}=loaded.value;
  const response=dispatch({op:'series',handle,accessor:'heat_capacity'});
  assert.deepEqual(response.value.coefficients,[0,0,.375,.1875,-.1640625]);
  assert.equal(dispatch({op:'release',handle}).type,'done');
  assert.equal(dispatch({op:'series',handle,accessor:'heat_capacity'}).type,'error');
  assert.equal(dispatch({op:'eval'}).type,'error');
});

test('grouped maps bind to their original model even with Unicode and small fields',async()=>{
  const {dispatch}=await loadRuntime();
  const run=await example('dimer');
  run.modelSnapshot.name='Néel β · Δ = 10⁻⁵';
  run.modelSnapshot.bonds[1].J=1e-5;
  const saved=dispatch({op:'run',run});
  assert.equal(saved.type,'done',saved.error?.message);
  const {text,sitesText}=saved.value;
  const loaded=dispatch({op:'load',text,sitesText});
  assert.equal(loaded.type,'done',loaded.error?.message);
  const mismatch=dispatch({op:'load',text:text.replaceAll('Néel','Honeycomb'),sitesText});
  assert.match(mismatch.error.message,/site map/);
});

test('automatic growth passes 100,000 clusters and respects independent count and memory limits',async()=>{
  const {dispatch}=await loadRuntime();
  const run=await triangularResponse();
  const result=limits=>{
    run.expansion.limits=limits;
    return dispatch({op:'run',run});
  };
  const auto=result({});
  assert.equal(auto.type,'done',auto.error?.message);
  const data=JSON.parse(auto.value.text);
  assert.equal(data.input.expansion.algorithm,'clusters');
  assert.equal(data.cluster_count,130252);
  assert.ok(!Object.hasOwn(data.input.limits,'max_clusters'));
  assert.equal(data.input.limits.max_support_workspace_bytes,2**30);
  assert.ok(data.enumeration.inventory_peak_bytes>2**20);
  assert.match(result({max_clusters:100000}).error.message,/max_clusters/);
  assert.match(result({max_support_workspace_bytes:2**20}).error.message,/max_support_workspace_bytes/);
  const larger={max_support_workspace_bytes:4095*2**20,max_local_workspace_bytes:2**31};
  const capped=result({max_clusters:data.cluster_count,...larger});
  assert.equal(capped.type,'done',capped.error?.message);
  const expanded=JSON.parse(capped.value.text);
  assert.deepEqual(expanded.series,data.series);
  for (const key in larger) assert.equal(expanded.input.limits[key],larger[key]);
  assert.match(result({max_support_workspace_bytes:2**32}).error.message,/max_support_workspace_bytes/);
});

test('Automatic evaluates a staggered Ising response and dispersion within a small cluster budget',async()=>{
  const {dispatch}=await loadRuntime();
  const run=await neelResponse();
  const compute=algorithm=>{
    const expansion={...run.expansion};
    if (algorithm) expansion.algorithm=algorithm;
    return dispatch({op:'run',run:{...run,expansion}});
  };
  function solve(algorithm) {
    const r=compute(algorithm);
    assert.equal(r.type,'done',r.error?.message);
    return JSON.parse(r.value.text);
  }
  assert.equal(run.expansion.algorithm,undefined);
  const result=solve();
  assert.equal(result.input.expansion.algorithm,undefined);
  assert.equal(result.algorithm,'sites');
  assert.equal(result.static_calculation.algorithm,'sites');
  assert.equal(result.static_calculation.finite_solves,9);
  assert.equal(result.hopping.length,50);
  assert.equal(result.series.susceptibility_per_site.coefficients[2],4/27);
  const control=solve('abstract_graphs');
  assert.equal(control.algorithm,'abstract_graphs');
  for (const [name,s] of Object.entries(control.series))
    assert.deepEqual(result.series[name].coefficients,s.coefficients,name);
  const hopping=r=>Object.fromEntries(r.hopping.map(h=>[[h.a,h.b,...h.delta].join(','),h.coefficients]));
  assert.deepEqual(hopping(result),hopping(control));
  assert.match(compute('clusters').error.message,/max_clusters/);
});

test('Automatic induced graphs match explicit sites and compact hopping uses wide product labels',async()=>{
  const {dispatch}=await loadRuntime();
  const {check_solver}=await import('../tools/solver-checks.mjs');
  await check_solver(async(op,fields)=>{
    const reply=dispatch({op,...fields});
    if(reply.error) throw Error(reply.error.message);
    return reply.value;
  });
});

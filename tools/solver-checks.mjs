// Exercise the same worker protocol and input translation as the editor.
import assert from 'node:assert/strict';
import {defaultPlan,specification} from '../src/studio/plan.js';

const identity=[[1,0,0],[0,1,0],[0,0,1]];
function spin_run(wide) {
  const cell={dimension:wide?1:2,coordinates:'fractional',vectors:identity};
  const sites=(wide?[[0,0,0]]:[[0,0,0],[.31,.27,0]]).map((position,i)=>({
    id:String(i),label:'S'+i,position,g:identity,kind:'spin',spin:wide?'9/2':'1/2'
  }));
  const constant=wide?[[.25,0,0],[0,.25,0],[0,0,0]]:[[.5,.125,0],[.125,-.5,0],[0,0,-.5]];
  const bonds=(wide?[[1]]:[[0,0],[1,0],[0,1]]).map((shift,i)=>({
    id:'j'+i,name:'J'+i,a:'0',b:wide?'0':'1',shift,J:{constant}
  }));
  const model={schema:1,id:'spin-test',name:'Spin test',mu_b:1,cell,field:[0,0,wide?2:3],sites,bonds};
  const plan={...defaultPlan(),kind:'ising',order:wide?17:6,excitation:true};
  if(wide) {
    plan.algorithms.ising='sites';
    Object.assign(plan.limits,{require_site_certificate:true,max_support_workspace_bytes:64<<20});
  }
  return specification(model,{cell,sites:sites.map(()=>({order:[0,0,1]}))},plan);
}

export async function check_solver(request) {
  const solve=async run=>JSON.parse((await request('run',{run})).text);
  const branch=spin_run(false);
  const auto=await solve(branch);
  assert.equal(auto.input.expansion.algorithm,undefined);
  assert.equal(auto.algorithm,'abstract_graphs');
  for(const key of ['composed_parents','deletion_maps','compact_operators','packed_sectors'])
    assert.ok(auto.induced_kernels[key]>0,key);
  branch.expansion.algorithm='sites';
  const sites=await solve(branch);
  assert.equal(sites.algorithm,'sites');
  const hops=result=>Object.fromEntries(result.hopping.map(h=>[[h.a,h.b,...h.delta].join(','),h.coefficients]));
  assert.ok(auto.hopping.length);
  // Different summation orders can leave quad roundoff in components
  // that cancel. Compare both parts of every coefficient at every order.
  let difference=0;
  function compare(a,b) {
    assert.equal(a.length,b.length);
    for(const [i,x] of a.entries()) difference=Math.max(difference,Math.abs(x-b[i]));
  }
  const left=hops(auto),right=hops(sites);
  assert.deepEqual(Object.keys(left).sort(),Object.keys(right).sort());
  for(const key of Object.keys(left)) compare(left[key].flat(),right[key].flat());
  assert.deepEqual(Object.keys(auto.series).sort(),Object.keys(sites.series).sort());
  for(const [key,s] of Object.entries(sites.series)) compare(auto.series[key].coefficients,s.coefficients);
  assert.ok(difference<1e-28,'Maximum coefficient difference '+difference);

  // 18 spins with ten levels need product labels up to 10^18 - 1.
  // A single conserved spin flip needs only 19 states including the vacuum.
  const wide=spin_run(true);
  const result=await solve(wide);
  assert.equal(result.input.limits.max_states,undefined);
  assert.equal(result.compact_states,true);
  assert.equal(result.largest_cluster_states,19);
  assert.equal(result.reference_screening.full_diagonal_clusters,0);
  assert.equal(result.hopping.length,3);
  for(const {delta:[x],coefficients} of result.hopping) {
    assert.ok(Math.abs(x)<=1);
    assert.equal(coefficients.length,18);
    for(const [i,[re,im]] of coefficients.entries()) {
      const want=x===0?(i===0?2:0):(i===1?1.125:0);
      assert.ok(Math.abs(re-want)+Math.abs(im)<1e-14);
    }
  }
  wide.expansion.order=18;
  await assert.rejects(solve(wide),/product-state index range/);
  return {difference,algorithm:auto.algorithm,hopping:auto.hopping.length,compact_states:result.largest_cluster_states};
}

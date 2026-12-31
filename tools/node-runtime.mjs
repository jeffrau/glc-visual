import {readFile} from 'node:fs/promises';
import {startRuntime} from '../workers/runtime.js';

export const read=file=>readFile(file,'utf8');
export const example=async name=>JSON.parse(await read('examples/'+name+'.json'));

export async function loadRuntime() {
  return startRuntime(JSON.parse(await read('wasm/manifest.json')),await readFile('wasm/glc.wasm'));
}

// Three orientations of the nearest-neighbour exchange. With translations
// alone, the eighth-order thermal response crosses the old count ceiling.
export async function triangularResponse() {
  const run=await example('square');
  run.id='triangular-8';
  const m=run.modelSnapshot;
  m.id=run.model='triangular';
  m.name='Triangular Heisenberg antiferromagnet';
  m.cell.vectors=[[1,0],[.5,Math.sqrt(.75)]];
  m.bonds.push({...m.bonds[0],id:'xy',shift:[1,-1]});
  // The count regression measures translated supports with automatic
  // budgeting. Graph reduction changes the inventory being counted.
  run.expansion.algorithm='clusters';
  run.expansion.order=8;
  return run;
}

// Shared regression for mixed magnetic-cell measurements. A count limit
// catches accidental interaction enumeration before it consumes the worker.
export async function neelResponse() {
  const {default:Examples}=await import('../studio/js/examples.js');
  const {default:Model}=await import('../studio/js/model.js');
  const {expandModel}=await import('../src/studio/model.js');
  const {defaultPlan,specification}=await import('../src/studio/plan.js');
  const {model,plan}=Examples.project('square_af');
  const snapshot=expandModel(model,Model);
  const p={...defaultPlan(),...plan,order:4,excitation:true,mean:'mz',field:'mz'};
  p.probes[0].operator.weights=Object.fromEntries(snapshot.sites.map((s,i)=>[s.id,i?-1:1]));
  p.limits.max_clusters=512;
  return specification(snapshot,model,p);
}

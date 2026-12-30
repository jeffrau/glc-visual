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
  run.expansion.order=8;
  return run;
}

import {readFile} from 'node:fs/promises';
import {startRuntime} from '../workers/runtime.js';

export const read=file=>readFile(file,'utf8');
export const example=async name=>JSON.parse(await read('examples/'+name+'.json'));

export async function loadRuntime() {
  return startRuntime(JSON.parse(await read('wasm/manifest.json')),await readFile('wasm/glc.wasm'));
}

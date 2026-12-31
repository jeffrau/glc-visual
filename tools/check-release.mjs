// Run by hand before a public push and again with --live after deployment.
// Local builds and the ordinary test suite stay usable offline.
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {loadRuntime,read} from './node-runtime.mjs';

const args=process.argv.slice(2);
if(args.length&&!(args.length===1&&args[0]==='--live')) throw Error('Usage: node tools/check-release.mjs [--live]');
const upstream='https://github.com/jeffrau/glc.git';
const head=execFileSync('git',['ls-remote','--exit-code',upstream,'refs/heads/main'],
  {encoding:'utf8',timeout:30000,env:{...process.env,GIT_TERMINAL_PROMPT:'0'}}).split(/\s/)[0];
const pin=(await read('tools/glc-revision')).trim();
if(!/^[0-9a-f]{40}$/.test(head)||head!==pin)
  throw Error('Public GLC main is '+head+' and Visual pins '+pin+'. Review the update and rebuild before publishing.');
const {capabilities}=await loadRuntime();
if(capabilities.glcCommit!==pin) throw Error('Rebuild the solver and manifest for '+pin);
for(const key of ['square','planar','dimer']) {
  const data=JSON.parse(await read('examples/results/'+key+'.json'));
  if(data.software_version!==capabilities.glc) throw Error('Regenerate the '+key+' sample with tools/samples.mjs');
}
console.log('Public GLC main, local solver and samples agree on GLC '+capabilities.glc+' ('+pin+').');

if(args.includes('--live')) {
  const site='https://jeffrau.ca/glc-visual/';
  for(const file of ['wasm/manifest.json','wasm/glc.mjs','wasm/glc.wasm']) {
    const response=await fetch(site+file,{cache:'no-store',signal:AbortSignal.timeout(45000)});
    if(!response.ok) throw Error(file+' returned HTTP '+response.status);
    if(!Buffer.from(await response.arrayBuffer()).equals(await readFile(file)))
      throw Error('Public '+file+' differs from the tested build. Check deployment and retry.');
  }
  console.log('Live manifest, loader and WebAssembly binary match the tested files.');
}

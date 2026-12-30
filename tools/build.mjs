// An optional standalone copy for other static hosts. The root already serves the site.
import { build } from 'esbuild';
import { mkdir, cp, readFile, copyFile, mkdtemp, rename, rm } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { createHash } from 'node:crypto';

const out = await mkdtemp('build-site-');
const manifest = JSON.parse(await readFile('wasm/manifest.json'));
const bytes = await readFile('wasm/glc.wasm');
if (manifest.glcCommit !== (await readFile('tools/glc-revision','utf8')).trim() ||
    bytes.length !== manifest.bytes || createHash('sha256').update(bytes).digest('hex') !== manifest.sha256)
  throw new Error('GLC WebAssembly module does not match its manifest');
for (const file of [
  '.nojekyll', 'index.html', 'benchmark.html', 'sw.js', 'calculation.css', 'results.css', 'plot-export.css', 'style.css', 'katex-stix.css', 'LICENSE',
  ...['result','run','project','model','figure'].map(x => 'schemas/' + x + '.json'),
  ...['square','planar','dimer','dimer.json.sites'].map(x => 'examples/results/' + x + '.json'),
  'examples/square.json', 'examples/planar.json', 'examples/dimer.json',
  'py/glcapp/builder.py', 'wasm/manifest.json', 'wasm/glc.mjs', 'wasm/glc.wasm'
]) {
  await mkdir(out + '/' + dirname(file), { recursive: true });
  await copyFile(file, out + '/' + file);
}
await cp('studio', out + '/studio', {recursive:true});
// Only the compiled browser adapter in studio/ is needed at runtime.
await cp('vendor', out + '/vendor', {recursive:true,filter:src=>basename(src)!=='crystal-symmetry'});
await build({
  entryPoints: ['src/main.js', 'src/benchmark.js'],
  outbase: '.', outdir: out, bundle: true, splitting: true, chunkNames: 'src/chunks/[name]-[hash]', format: 'esm', target: 'es2022'
});
// Keep the worker at its original depth for import.meta.url and Wasm assets.
await build({
  entryPoints:['workers/glc-worker.js'],outbase:'.',outdir:out,bundle:true,format:'esm',
  external:['../wasm/glc.mjs'],target:'es2022'
});
await rm('dist', { recursive: true, force: true });
await rename(out, 'dist');

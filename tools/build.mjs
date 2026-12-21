// Publish an allowlist, never the checkout or the developer's wheel directory.
import { build } from 'esbuild';
import { mkdir, cp, readFile, copyFile, mkdtemp, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';

const out = await mkdtemp('build-site-');
const manifest = JSON.parse(await readFile('wheels/manifest.json'));
for (const { file, sha256 } of manifest.wheels) {
  if (!/^general_linked_cluster-[\w.-]+\.whl$/.test(file)) throw new Error('Unexpected wheel');
  const digest = createHash('sha256').update(await readFile('wheels/' + file)).digest('hex');
  if (digest !== sha256) throw new Error('Wheel checksum mismatch');
}
for (const file of [
  'index.html', 'benchmark.html', 'sw.js', 'series.css', 'style.css', 'katex-stix.css', 'LICENSE',
  ...['result','run','project','model','figure'].map(x => 'schemas/' + x + '.json'),
  ...['square','planar','dimer','dimer.json.sites'].map(x => 'examples/results/' + x + '.json'),
  'examples/square.json', 'examples/planar.json', 'examples/dimer.json',
  'py/glcapp/__init__.py', 'py/glcapp/bridge.py', 'wheels/manifest.json',
  ...manifest.wheels.map(w => 'wheels/' + w.file)
]) {
  await mkdir(out + '/' + dirname(file), { recursive: true });
  await copyFile(file, out + '/' + file);
}
for (const file of ['katex/dist/katex.min.css', 'katex/dist/fonts', '@fontsource/stix-two-text/files']) {
  const dest = out + '/node_modules/' + file;
  await mkdir(dirname(dest), { recursive: true });
  await cp('node_modules/' + file, dest, {recursive:true, filter: path => !/\.(woff|ttf)$/.test(path)});
}
await mkdir(out+'/licenses');
for (const pkg of ['three','katex','@fontsource/stix-two-text']) {
  await copyFile('node_modules/'+pkg+'/LICENSE',out+'/licenses/'+pkg.split('/').at(-1)+'.txt');
}
await build({
  entryPoints: ['src/main.js', 'src/benchmark.js', 'workers/glc-worker.js'],
  outbase: '.', outdir: out, bundle: true, splitting: true, chunkNames: 'src/chunks/[name]-[hash]', format: 'esm', target: 'es2022',
  define: { PUBLISHED: 'true' }
});
await rm('dist', { recursive: true, force: true });
await rename(out, 'dist');

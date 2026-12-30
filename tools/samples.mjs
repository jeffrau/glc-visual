// Recreate the example downloads with the site’s WebAssembly solver.
import { mkdir, writeFile } from 'node:fs/promises';
import { loadRuntime, example } from './node-runtime.mjs';

const { dispatch } = await loadRuntime();
await mkdir('examples/results', { recursive: true });
for (const key of ['square', 'planar', 'dimer']) {
  const run = await example(key);
  if (key === 'square') run.expansion.order = 9;
  const result = dispatch({ op: 'run', run });
  if (result.type === 'error') throw new Error(result.error.traceback);
  const path = 'examples/results/' + key + '.json';
  // Keep the examples readable. A grouped site map distinguishes 1.0 from 1.
  const data = JSON.parse(result.value.text, (_, value, context) =>
    typeof value === 'number' ? JSON.rawJSON(context.source) : value);
  await writeFile(path, JSON.stringify(data, null, 2) + '\n');
  if (result.value.sitesText) await writeFile(path + '.sites.json', result.value.sitesText);
}

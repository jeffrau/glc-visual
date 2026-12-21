// Reference files are actual Result.save outputs from the pinned wheel.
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
  await writeFile(path, result.value.text);
  if (result.value.sitesText) await writeFile(path + '.sites.json', result.value.sitesText);
}

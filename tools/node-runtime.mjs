import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { startRuntime } from '../workers/runtime.js';

export const read = file => readFile(file, 'utf8');
export const example = async name => JSON.parse(await read(`examples/${name}.json`));

export async function loadRuntime() {
  const manifest = JSON.parse(await read('wheels/manifest.json'));
  const wheelPath = file => resolve('wheels', file);
  const [wheel] = manifest.wheels;
  const bytes = await readFile(wheelPath(wheel.file));
  if (bytes.length !== wheel.bytes || createHash('sha256').update(bytes).digest('hex') !== wheel.sha256)
    throw new Error('Wheel checksum mismatch');
  const { loadPyodide } = await import('pyodide');
  return startRuntime({ manifest, loadPyodide, read, wheelPath,
    options: { stdout: () => {} } });
}

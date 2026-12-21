import { startRuntime } from './runtime.js';

const root = new URL('../', import.meta.url);
async function read(path) {
  const response = await fetch(new URL(path, root));
  if (!response.ok) throw new Error(`Cannot load ${path} (${response.status})`);
  return response.text();
}

async function start() {
  const manifest = JSON.parse(await read('wheels/manifest.json'));
  const local = typeof PUBLISHED === 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  // Local benchmarking excludes public CDN latency and also works without internet.
  const indexURL = local ? new URL('node_modules/pyodide/', root).href
    : `https://cdn.jsdelivr.net/pyodide/v${manifest.pyodide}/full/`;
  const { loadPyodide } = await import(indexURL + 'pyodide.mjs');
  const log = line => self.postMessage({ id: active, type: 'log', line });
  return startRuntime({ manifest, loadPyodide, read,
    options: { indexURL, stdout: log, stderr: log },
    wheelPath: file => new URL('wheels/' + file, root).href });
}

let active, runtime;
async function handle(request) {
  const { id, op } = request;
  active = id;
  try {
    runtime ??= await start();
    if (op === 'init' || op === 'capabilities') {
      self.postMessage({ id, type: op === 'init' ? 'ready' : 'done', value: runtime.capabilities });
      return;
    }
    const startTime = performance.now();
    const reply = runtime.dispatch(request, (size, count) => {
      const elapsed = (performance.now() - startTime) / 1000;
      self.postMessage({ id, type: 'progress', size, count, elapsed });
    });
    self.postMessage({ id, ...reply });
  } catch (error) {
    self.postMessage({ id, type: 'error', error: {
      type: error.name, message: error.message, traceback: error.stack } });
  }
}

// A second message may arrive while the first is still downloading Python.
let queue = Promise.resolve();
self.onmessage = ({ data }) => { queue = queue.then(() => handle(data)); };

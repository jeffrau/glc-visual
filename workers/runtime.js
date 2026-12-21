// Node and the browser use the same interpreter setup and JSON entry point.
export async function startRuntime({ manifest, loadPyodide, options, read, wheelPath }) {
  const wheel = manifest.wheels.find(w => w.arithmetic === 'quad');
  const py = await loadPyodide(options);
  if (py.version !== manifest.pyodide) throw new Error('Pyodide version mismatch');
  await py.loadPackage(wheelPath(wheel.file));
  py.FS.mkdirTree('/app/glcapp');
  for (const name of ['__init__.py', 'bridge.py']) {
    py.FS.writeFile('/app/glcapp/' + name, await read('py/glcapp/' + name));
  }
  // The Python source is constant. Imported data is always passed as JSON.
  const message = py.runPython(`
import sys
sys.path.insert(0, '/app')
from glcapp.bridge import Session
Session().message
`);
  const dispatch = (request, progress = () => {}) =>
    JSON.parse(message(JSON.stringify(request), progress));
  const reply = dispatch({ op: 'capabilities' });
  if (reply.type === 'error') throw new Error(reply.error.message);
  const capabilities = reply.value;
  if (capabilities.glc !== manifest.glc || capabilities.arithmetic !== wheel.arithmetic ||
      capabilities.has_spglib !== wheel.spglib || capabilities.has_openmp) {
    throw new Error('GLC build does not match the wheel manifest');
  }
  // Allocated linear memory is comparable across engines. It excludes JS and compiled code.
  capabilities.wasmBytes = py._module.HEAPU8.byteLength;
  capabilities.pyodide = py.version;
  capabilities.glcCommit = manifest.glcCommit;
  capabilities.wheelBytes = wheel.bytes;
  return { py, dispatch, capabilities };
}

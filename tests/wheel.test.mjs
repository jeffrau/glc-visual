import { runScript } from '../src/compute/scripts.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read, example, loadRuntime } from '../tools/node-runtime.mjs';

test('the packaged Wasm solver passes the native bridge suite', async () => {
  const { py, dispatch, capabilities } = await loadRuntime();
  assert.equal(capabilities.glcCommit, (await read('tools/glc-revision')).trim());
  assert.equal(capabilities.arithmetic, 'quad');
  assert.equal(capabilities.has_quad, false);
  const run = await example('square');
  const reply = dispatch({ op: 'check', run });
  assert.equal(reply.type, 'done', reply.error?.traceback);
  assert.equal(reply.value.request.model.sites[0].twice_spin, 1);
  py.FS.mkdirTree('/app/examples');
  for (const name of ['square', 'dimer', 'planar']) {
    const file = `examples/${name}.json`;
    py.FS.writeFile('/app/' + file, await read(file));
  }
  py.FS.writeFile('/app/test_bridge.py', await read('py/tests/test_bridge.py'));
  const failures = py.runPython(`
import os, io, unittest
os.chdir('/app')
suite = unittest.defaultTestLoader.loadTestsFromName('test_bridge')
stream = io.StringIO()
outcome = unittest.TextTestRunner(stream=stream).run(suite)
assert outcome.testsRun >= 8
'' if outcome.wasSuccessful() else stream.getvalue()
`);
  assert.equal(failures, '');
  const bridge = await read('py/glcapp/bridge.py');
  for (const name of ['square', 'planar', 'dimer']) {
    const spec = await example(name);
    // Only the three fixed test fixtures are executed here.
    const script = runScript(bridge, spec, capabilities.glc);
    py.runPython(script);
    const output = py.FS.readFile('/app/result.json', { encoding: 'utf8' });
    const reply = dispatch({ op: 'run', run: spec });
    assert.deepEqual(JSON.parse(output).series, JSON.parse(reply.value.text).series);
  }
});

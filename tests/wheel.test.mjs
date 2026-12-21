import { findShells } from '../src/model/geometry.js';
import { runScript } from '../src/compute/scripts.js';
import { lattices, latticeModel, displacement, shellLinks } from '../src/model/lattices.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read, example, loadRuntime } from '../tools/node-runtime.mjs';

test('the packaged Wasm solver passes the native bridge suite', async () => {
  const { py, dispatch, capabilities } = await loadRuntime();
  assert.equal(capabilities.glcCommit, (await read('tools/glc-revision')).trim());
  assert.equal(capabilities.arithmetic, 'quad');
  assert.equal(capabilities.has_quad, false);
  const coordination = { chain:2, ladder:3, square:4, triangular:6, honeycomb:3, kagome:4,
    shastry:4, cubic:6, bcc:8, fcc:12, diamond:4, pyrochlore:6 };
  for (const key of Object.keys(lattices)) {
    const model = latticeModel(key);
    const reply = dispatch({op:'shells', model});
    assert.equal(reply.type, 'done', reply.error?.traceback);
    assert.deepEqual(findShells(model, 3).map(s=>s.links),reply.value,key);
    const groups = shellLinks(key, reply.value);
    assert.equal(2*groups[0].length / model.sites.length, coordination[key], key);
    for (const [shell,bonds] of groups.entries()) {
      const lengths = bonds.map(b => Math.hypot(...displacement(model,b)));
      assert.ok(Math.max(...lengths) - Math.min(...lengths) < 1e-9, key + shell);
      if (shell === 0) model.bonds = bonds.map(b => ({ ...b, J: 1 }));
    }
    const run = { schema:1, id:key, model:model.id, modelSnapshot:model,
      expansion:{ kind:'high_temperature', order:2 } };
    const result = dispatch({ op:'run', run });
    assert.equal(result.type, 'done', key + ': ' + result.error?.message);
    const cv = JSON.parse(result.value.text).series.heat_capacity_over_kB_per_site;
    assert.equal(cv.coefficients[2], 3*coordination[key]/32, key);
  }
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

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { readResult, tree } from '../src/io/results.js';
import { createStore, makeProject, resultRecord, pack, unpack, validateArchive } from '../src/core/store.js';
import { loadSchemas, validate } from '../src/core/schema.js';
import { evaluate, rows, ticks } from '../src/series/evaluate.js';

const read = file => readFile(file, 'utf8');
await loadSchemas(read);
const square = await read('examples/results/square.json');

test('the reference run, model and result documents satisfy the schemas', async () => {
  for (const key of ['square', 'planar', 'dimer']) {
    const spec = JSON.parse(await read(`examples/${key}.json`));
    validate('run', spec);
    const data = readResult(await read(`examples/results/${key}.json`));
    assert.equal(data.model, spec.modelSnapshot.name);
    assert.equal(data.software_version, JSON.parse(await read('wasm/manifest.json')).glc);
  }
  assert.throws(() => validate('figure', {}));
});

test('grouped results and differently formatted source text survive a project round trip', async () => {
  const project = makeProject('Two calculations');
  const inputs = [resultRecord(' ' + square), resultRecord(await read('examples/results/dimer.json'),
    await read('examples/results/dimer.json.sites.json'))];
  project.results = inputs.map(v => v.ref);
  const records = inputs.map(v => v.record);
  const archive = await unpack(await pack(project, records));
  assert.deepEqual(archive, { project, records });
  archive.records[0].text = '{}';
  assert.throws(() => validateArchive(archive), /mismatch/);
  assert.throws(() => validateArchive({ project, records: [] }));
});

test('unknown measurements remain discoverable and malformed coefficients are rejected', () => {
  const raw = JSON.parse(square);
  const series = raw.series.energy_per_cell;
  raw.series['new probe'] = series;
  const groups = tree(readResult(JSON.stringify(raw)), 'site');
  assert.deepEqual(groups.get('Other'), ['new probe']);
  assert.ok(!groups.get('Thermodynamics').includes('energy_per_cell'));
  series.known_order++;
  assert.throws(() => readResult(JSON.stringify(raw)), /order/);
  series.known_order--;
  series.coefficients[0] = null;
  assert.throws(() => readResult(JSON.stringify(raw)), /coefficient/);
  assert.throws(() => readResult(square, '{}'), /site map/);
});

test('exact strings and high-precision decimals remain intact for display', () => {
  const raw = JSON.parse(square);
  const item = raw.series.energy_per_site;
  raw.series = { x: { ...item, known_order: 1, coefficients: ['-1/3', '0'] } };
  raw.schema_version = 2;
  raw.arithmetic = 'rational';
  raw.coefficient_encoding = 'reduced_fraction';
  assert.equal(rows(readResult(JSON.stringify(raw)).series.x)[0][1], '-1/3');
  raw.series.x.coefficients[0] = '1/0';
  assert.throws(() => readResult(JSON.stringify(raw)), /Invalid coefficient/);
  const token = '0.375000000000000000000000000004';
  const data = readResult(square.replaceAll('0.375,', token + ','));
  assert.equal(data.series.heat_capacity_over_kB_per_site.tokens[2], token);
});

test('undo, redo and branching retain the original result references', () => {
  const initial = makeProject('Saved');
  const store = createStore(initial, () => {});
  store.apply({ name: 'Edited' });
  store.undo();
  assert.equal(store.project.name, 'Saved');
  store.redo();
  assert.equal(store.project.name, 'Edited');
  store.undo();
  store.apply({ name: 'Another' });
  assert.equal(store.canRedo, false);
  assert.equal(store.project.results, initial.results);
  assert.throws(() => store.apply({ results: [] }));
});

test('partial sums, ratios at zeros and ticks', () => {
  const s = readResult(square).series.heat_capacity_over_kB_per_site;
  assert.equal(evaluate(s.coefficients, .5, 2), .375 / 4);
  assert.equal(rows(s)[2][2], '—');
  assert.equal(rows(s)[3][2], '0.5');
  assert.deepEqual(ticks(-.51, .51), [-.5, -.25, 0, .25, .5]);
});

test('all workspace additions use defined Studio variables', async () => {
  const base=await read('studio/style.css');
  const html=await read('index.html');
  const sheets=Array.from(html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g),m=>m[1].split('?')[0]);
  assert.ok(sheets.includes('studio/style.css'));
  for (const file of ['studio/glc.css','calculation.css','results.css']) {
    assert.ok(sheets.includes(file),file);
    const css=await read(file);
    for (const [,name] of css.matchAll(/var\((--[\w-]+)/g)) {
      assert.ok((base+css).includes(name+':'),name);
    }
  }
});

test('manual bonds and their reverse share a translation class', async () => {
  const {sameBond} = await import('../src/model/lattices.js');
  const bond = {a:'0',b:'1',shift:[-1,0,0]};
  assert.ok(sameBond(bond,bond));
  assert.ok(sameBond(bond,{a:'1',b:'0',shift:[1,0,0]}));
  assert.ok(!sameBond(bond,{a:'1',b:'0',shift:[-1,0,0]}));
  assert.ok(!sameBond(bond,{a:'1',b:'1',shift:[1,0,0]}));
});

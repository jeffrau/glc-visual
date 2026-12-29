import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadRuntime, read} from '../tools/node-runtime.mjs';

const {dispatch} = await loadRuntime();
function send(op, fields) {
  const reply = dispatch({op, ...fields});
  if (reply.type === 'error') throw Error(reply.error.message);
  return reply.value;
}

const name = 'heat_capacity_over_kB_per_site';
const square = send('load', {text:await read('examples/results/square.json')});
const heat = {handle:square.handle, name};
const table = (at, dlog = false) => send('table', {...heat, degree:6, at, dlog});
const row = (data, m, n) => data.approximants.find(fit => fit.m === m && fit.n === n);

test('Padé table separates failed fits, poles on the interval and eligible fits', () => {
  const near = table(.5);
  assert.equal(near.approximants.length, 20);
  assert.equal(near.eligible_fits, 15);
  assert.deepEqual(near.eligible_value_range, [6/59, 1/8]);
  const fit = row(near, 2, 1);
  assert.deepEqual(fit.numerator, [0, 0, .375]);
  assert.deepEqual(fit.denominator, [1, -.5]);
  assert.deepEqual(fit.poles, [[2, 0]]);
  assert.ok(fit.eligible);
  const blocked = row(table(3), 2, 1);
  assert.equal(blocked.status, 'fit');
  assert.equal(blocked.value, -6.75);
  assert.equal(blocked.pole_between_origin_and_evaluation, true);
  assert.equal(blocked.eligible, false);
  const singular = row(table(2), 2, 1);
  assert.equal(singular.status, 'rejected');
  assert.match(singular.reason, /pole/);
  assert.deepEqual(singular.poles, fit.poles);
  assert.throws(() => send('table', {...heat, degree:65, at:.5}), /max_degree/);
});

test('Padé curves break on both ascending and descending grids, including the Dlog origin', () => {
  const sample = (x, dlog = false) => send('approximant', {...heat, m:2, n:1, x, dlog});
  assert.deepEqual(sample([.5, 2, 3]), [.125, null, -6.75]);
  assert.deepEqual(sample([.5, 3, .5]), [.125, null, null]);
  const data = table(.5, true);
  assert.equal(data.approximants.length, 13);
  assert.ok(data.approximants.every(fit => fit.origin_power === 2 && fit.m + fit.n <= 6));
  const values = sample([.5, -.5, 0, .5], true);
  assert.equal(values[0], row(data, 2, 1).value);
  assert.deepEqual(values, [values[0], null, null, values[0]]);
  assert.throws(() => send('approximant', {...heat, m:6, n:4, x:[.5]}), /known coefficients/);
});

test('rational log partition fits retain the exact logarithmic offset', () => {
  const key = 'log_partition_per_site';
  const entry = {known_order:3, variable:'beta', normalization:'per site',
    coefficients:['0','0','3/16','1/32'], log_offset:{argument:'2', multiplier:'1'}};
  const text = JSON.stringify({schema_version:2, arithmetic:'rational', coefficient_encoding:'reduced_fraction',
    backend:'high_temperature', computed_order:3, series:{[key]:entry}});
  const {handle} = send('load', {text});
  const fit = row(send('table', {handle, name:key, degree:2, at:.5}), 2, 1);
  assert.equal(fit.numerator[0], Math.log(2));
  assert.ok(Math.abs(fit.value - (Math.log(2) + 9/176)) < 1e-14);
  send('release', {handle});
});

test('dimer spectrum uses the requested truncation and preserves degenerate groups', async () => {
  const file = 'examples/results/dimer.json';
  const {handle} = send('load', {text:await read(file), sitesText:await read(file + '.sites.json')});
  const point = order => send('spectrum', {handle, momenta:[[.5]], at:1, order})[0];
  assert.throws(() => point(-1), /nonnegative/);
  assert.throws(() => point(5), /known order/);
  assert.deepEqual(point(0).energies, [1, 1, 1]);
  assert.deepEqual(point(1).energies, [1.15, 1.15, 1.15]);
  const full = point();
  assert.deepEqual(full.energies, Array(3).fill(1.161165625));
  assert.deepEqual(full.degenerate_groups[0].bands, [0, 1, 2]);
  assert.equal(full.probes[0].name, 'sz');
  send('release', {handle});
});

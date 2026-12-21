import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPoints, validPoints } from '../src/series/data.js';
import { geometry } from '../src/figure/traces.js';
import { layout, extent, zoom } from '../src/figure/layout.js';

const grid = { left: 0, right: 10, top: 0, bottom: 10, px: x => 2*x, py: y => 10-y };
test('fixed SVG path geometry, including gaps and asymmetric axis scales', () => {
  assert.equal(geometry('line', { x: [0,1,2,3], y: [3,4,null,5] }, grid)[0].d,
    'M0.000 7.000L2.000 6.000M6.000 5.000');
  assert.equal(geometry('band', { x: [0,5], lower: [1,1], upper: [2,3] }, grid)[0].d,
    'M0.000 8.000L10.000 7.000L10.000 9.000L0.000 9.000Z');
  assert.equal(geometry('rule', { axis: 'x', value: 2 }, grid)[0].d, 'M4 0V10');
  assert.deepEqual(geometry('points', readPoints('x,y,dx,dy\n2,5,1,2'), grid), [
    { d: 'M2 5H6M2 3.5v3M6 3.5v3M4 7V3M2.5 7h3M2.5 3h3' },
    { cx: 4, cy: 5, r: 1.35 }
  ]);
});
test('comparison data are numeric and uncertainty contributes to limits', () => {
  const points = readPoints('# data\n1,2,1e-2\n3,4,2');
  assert.ok(validPoints(points));
  assert.ok(extent([points])[1] > 6);
  assert.throws(() => readPoints('1,2,-1'));
  assert.throws(() => readPoints('1,2\nbad,4'));
  assert.throws(() => readPoints('1,=2'));
  assert.equal(validPoints({ ...points, dx: [0] }), false);
});
test('paper in points and cursor-centred zoom', () => {
  const grid = layout({ width: 3.375, height: 2.6 }, 9, [0, 1], [-1, 1]);
  assert.equal(grid.width, 243);
  assert.equal(grid.px(0), grid.left);
  assert.equal(grid.py(1), grid.top);
  assert.deepEqual(zoom([0, 4], .25, .5), [.5, 2.5]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {pathDistances,nearest} from '../src/studio/dispersion.js';
import {samplePath} from '../src/studio/plan.js';

test('reciprocal coordinate metric preserves unequal segment lengths and sampling',()=>{
  const path=[{q:[0,0,0]},{q:[1,0,0]},{q:[1,1,0]}];
  const samples=samplePath(path,2);
  assert.deepEqual(pathDistances(samples,[[2,0,0],[0,1,0]]),[0,.25,.5,1,1.5]);
  const oblique=pathDistances(samples,[[1,0,0],[1,1,0],[0,0,1]]);
  assert.ok(Math.abs(oblique.at(-1)-(Math.SQRT2+1))<1e-12);
});

test('marker selects nearest point for a nonuniform path and clamps at both ends',()=>{
  const xs=[0,.1,.2,.8,1.4];
  for (const [q,i] of [[-1,0],[.12,1],[.45,2],[.6,3],[1.1,4],[1.8,4]]) {
    assert.equal(nearest(xs,q),i);
  }
  assert.equal(nearest([0],1),0);
});

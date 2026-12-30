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

import {spectralLines,intensityData} from '../src/studio/spectral-lines.js';
import {viewHistory} from '../src/figure/navigation.js';
import {geometry} from '../src/figure/traces.js';

test('each degenerate line has one disk with area proportional to its summed weight',()=>{
  const point={energies:[2,2,4],probes:[{band_weights:[.1,.9,.25]}],
    degenerate_groups:[{bands:[0,1],summed_tensor:[[[1,0]]]},{bands:[2]}]};
  assert.deepEqual(spectralLines(point,0).map(l=>l.weight),[1,.25]);
  const data=intensityData([point],[.25],0);
  const symbols=geometry('intensity',data,{px:x=>x,py:y=>y,radius:5});
  assert.deepEqual(symbols.map(p=>p.r),[5,2.5]);
  assert.equal(geometry('intensity',{...data,weights:[0,0],max:0},{radius:2}).length,0);
});
test('plot back keeps one step per viewport and separates temperature from inverse temperature',()=>{
  const views=viewHistory();
  const view=(range,variable='T')=>({x:{range,variable},y:{range:null}});
  views.observe(view([1,5]));views.observe(view([2,4]));views.observe(view([2,4]));
  assert.equal(views.length,1);
  assert.deepEqual(views.back().x,[1,5]);
  views.observe(view([1,5]));views.observe(view([1,2]));views.observe(view([.2,1],'beta'));
  assert.equal(views.length,0);
});

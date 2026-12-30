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
  const data=intensityData([spectralLines(point,0)],[.25]);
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

import {cartesianMomenta,neutronSpectrum} from '../src/studio/spectral-lines.js';

test('neutron weight uses absolute reciprocal Q, cross terms, rotated axes and degenerate sums',()=>{
  const probes=['a','b','c'].map((name,i)=>({name,kind:'moment',direction:[0,1,2].map(j=>+(j===i))}));
  // The tensor order is z,x,y. For the x+y direction a moment along
  // (1,1,0) gives zero intensity, despite its two nonzero diagonals.
  const tensor=[[4,0,0],[0,1,[1,2]],[0,[1,-2],1]];
  const point={energies:[1,1],probes:[probes[2],probes[0],probes[1]],
    degenerate_groups:[{bands:[0,1],summed_tensor:tensor}],
    total_tensor_series:[tensor,[[-2,0,0],[0,0,0],[0,0,0]]]};
  const qs=cartesianMomenta([[1,0],[0,0],[0,1]],[[1,0,0],[-1,1,0]]);
  assert.deepEqual(qs[0],[1,1,0]);
  const result=neutronSpectrum([point,point,point],probes,qs);
  assert.equal(result.lines[0].length,1);
  assert.deepEqual(result.lines[0][0].bands,[0,1]);
  assert.ok(Math.abs(result.lines[0][0].weight-4)<1e-14);
  assert.equal(result.lines[1][0].weight,null);
  assert.equal(result.lines[2][0].weight,5);
  assert.equal(result.coefficients[0][1],-2);
  assert.deepEqual(result.coefficients[1],[null,null]);
  const tilted=cartesianMomenta([[1,0]],[[0,0,2],[0,1,0]]);
  const fallback={...point,degenerate_groups:[{bands:[0,1]}],band_tensors:[tensor,tensor]};
  assert.equal(neutronSpectrum([fallback],probes,tilted).lines[0][0].weight,4);
  for (const patch of [{kind:'spin'},{weights:[1,0]},{direction:[2,0,0]}]) {
    assert.equal(neutronSpectrum([point],[{...probes[0],...patch},...probes.slice(1)],qs),null);
  }
  assert.equal(neutronSpectrum([{...fallback,band_tensors:[]}],probes,qs),null);
});

test('neutron form factors use absolute Q and scale weights and coefficients while preserving energies',()=>{
  const probes=['a','b','c'].map((name,i)=>({name,kind:'moment',direction:[0,1,2].map(j=>+(j===i))}));
  const tensor=[[1,0,0],[0,1,0],[0,0,1]];
  const point={energies:[.25],probes,band_tensors:[tensor],total_tensor_series:[tensor]};
  const qs=cartesianMomenta([[1],[0],[2]],[[2,0,0]]);
  const ion={j0:[1,4,0],j2:[2,0,0],g:1};
  const result=neutronSpectrum([point,point,point],probes,qs,ion);
  for (const i of [0,2]) {
    const expected=2*(Math.exp(-4*qs[i][0]**2/4)+2*qs[i][0]**2/4)**2;
    assert.equal(result.lines[i][0].energy,.25);
    assert.ok(Math.abs(result.lines[i][0].weight-expected)<1e-14);
    assert.equal(result.coefficients[i][0],result.lines[i][0].weight);
  }
  assert.equal(result.lines[1][0].weight,null);
  assert.deepEqual(result.coefficients[1],[null]);
  assert.equal(neutronSpectrum([point],probes,qs).lines[0][0].weight,2);
});

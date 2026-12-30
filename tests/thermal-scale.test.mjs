import {test} from 'node:test';
import assert from 'node:assert/strict';
import {display_units,energy_power,scale_points} from '../src/series/display.js';
import {thermal_scale} from '../src/series/thermal-scale.js';
import {loadRuntime,example} from '../tools/node-runtime.mjs';
import Examples from '../studio/js/examples.js';
import Model from '../studio/js/model.js';
import {expandModel} from '../src/studio/model.js';
import {defaultPlan,specification} from '../src/studio/plan.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-12*Math.max(1,Math.abs(y)),x+' vs '+y);

test('both Kagome examples start with decreasing heat capacity and susceptibility corrections',async()=>{
  const {dispatch}=await loadRuntime();
  for (const id of ['kagome_dm','kagome_fm']) {
    const {model,plan}=Examples.project(id);
    const run=specification(expandModel(model,Model),model,{...defaultPlan(),...plan});
    const result=JSON.parse(dispatch({op:'run',run}).value.text);
    const low=thermal_scale(result);
    near(low,id==='kagome_dm'?80.27133333333333:2);
    for (const [key,n] of [['heat_capacity_over_kB_per_site',2],['susceptibility_per_site',1]]) {
      const c=result.series[key].coefficients;
      assert.ok(Math.abs(c[n+1]/low)<=.501*c[n]);
    }
  }
});

test('a square with two translated bonds has four neighbours and scales with J and S(S+1)',async()=>{
  const {dispatch}=await loadRuntime();
  for (const [spin,s,j] of [['1/2',.5,1],['5/2',2.5,1],['5/2',2.5,-.025]]) {
    const run=await example('square');
    run.modelSnapshot.sites[0].spin=spin;
    run.expansion.order=2;
    run.overrides={J:j};
    const result=JSON.parse(dispatch({op:'run',run}).value.text);
    near(thermal_scale(result),4*Math.abs(j)*s*(s+1)/3);
  }
});

test('classical, field-only and imported data have positive finite scales',()=>{
  const sites=[{kind:'classical',components:2}];
  const bonds=[{a:0,b:0,J:[[0,1,0],[-1,0,0],[0,0,0]]}];
  near(thermal_scale({input:{model:{sites,bonds}}}),1);
  const heat=coefficients=>thermal_scale({series:{heat_capacity_over_kB_per_site:{coefficients}}});
  near(heat(['0','0','9/2']),3);
  near(heat([0,0,1,0,-8]),4);
  near(heat([0,0,0]),1);
  near(thermal_scale({}),1);
});

test('thermal window includes diagonal susceptibility corrections and skips mixed cancellations',()=>{
  near(thermal_scale({series:{
    susceptibility_0_1_per_site:{coefficients:[0,1e-10,1]},
    susceptibility_1_1_per_site:{coefficients:[0,1,-4]}
  }}),8);
});

test('display units keep thermal axes reciprocal and convert error bars with the points',()=>{
  const mev=display_units({temp:'K',energy:'meV',e:1});
  const ev=display_units({temp:'energy',energy:'eV',e:.001});
  near(mev.horizontal('T')*.08617333262145,1);
  near(ev.horizontal('T')*ev.horizontal('beta'),1);
  near(ev.horizontal('lambda'),1);
  near(display_units(null).horizontal('T'),1);
  const raw={x:[100],dx:[1],y:[2],dy:[.5]};
  assert.deepEqual(scale_points(raw,.001,1000),{x:[.1],dx:[.001],y:[2000],dy:[500]});
  assert.deepEqual(raw.x,[100]);
});

test('energy powers follow the original operators for a mixed thermal or static response',()=>{
  const probes=['spin','bond_energy','bond'].map(kind=>({kind:'observable',operator:{kind}}));
  const power=key=>energy_power(key,probes);
  assert.equal(power('observable_1_per_site'),1);
  assert.equal(power('observable_2_per_cell'),0);
  assert.equal(power('susceptibility_0_0_per_site'),-1);
  assert.equal(power('susceptibility_0_1_per_site'),0);
  assert.equal(power('susceptibility_1_1_per_site'),1);
  assert.equal(power('field_derivative_4_per_site'),-4);
  assert.equal(energy_power('susceptibility_per_site',[{kind:'static_response',operator:{kind:'bond_energy'}}]),1);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readResult} from '../src/io/results.js';
import {loadSchemas} from '../src/core/schema.js';
import {defaultRange,constrainRange,partialSum,freeEnergyTable,fromLogFit,freeEnergy} from '../src/series/thermal.js';
import {rows,evaluate} from '../src/series/evaluate.js';
import {initialMeasurements,restoreMeasurements,requests} from '../src/compute/measurements.js';
import {template} from '../src/model/geometry.js';

await loadSchemas(path=>readFile(path,'utf8'));
test('thermal axes respect their lower bounds without changing the zoom level',()=>{
  assert.deepEqual(defaultRange('T'),[1,4]);
  assert.deepEqual(constrainRange([-.75,.25],'beta'),[0,1]);
  assert.deepEqual(constrainRange([-2,-1],'beta'),[0,1]);
  assert.deepEqual(constrainRange([-2,-1],'lambda'),[-2,-1]);
  assert.ok(constrainRange([0,1],'T')[0]>0);
  assert.ok(constrainRange([0,1],'beta',true)[0]>0);
  assert.equal(constrainRange([0,0],'beta'),null);
});

test('free energy has the correct Laurent powers and partial sums',async()=>{
  const raw=await readFile('examples/results/square.json','utf8');
  const {series}=readResult(raw);
  for (const per of ['cell','site']) {
    const f=series['free_energy_per_'+per], log=series[f.logSource];
    assert.equal(rows(f)[0][0],-1);
    assert.equal(rows(f).at(-1)[0],8);
    assert.equal(f.coefficients[0],-Math.log(2));
    for (const beta of [.1,.25,.5,1]) for (let n=0;n<=9;n++)
      assert.equal(partialSum(f.coefficients,beta,n,true),-evaluate(log.coefficients,beta,n)/beta);
  }
  assert.equal(JSON.parse(raw).series.free_energy_per_site,undefined);
  const exact=freeEnergy({coefficients:['0','1/2'],tokens:['0','1/2'],known_order:1,
    log_offset:{argument:'4',multiplier:'1/2'}},'log_partition_per_site');
  assert.deepEqual(exact.coefficients,[-Math.log(2),-.5]);
  assert.equal(exact.tokens[1],'-1/2');
});

test('free-energy fits use the correct scale and retain rejected fits and pole gaps',()=>{
  const table=freeEnergyTable({evaluation_point:.5,dlog:false,eligible_value_range:[1,2],
    approximants:[{value:1},{status:'rejected'}]});
  assert.deepEqual(table.eligible_value_range,[-4,-2]);
  assert.equal(table.approximants[0].value,-2);
  assert.equal(table.approximants[1].status,'rejected');
  assert.equal(fromLogFit(3,.25,true),-1);
  assert.equal(fromLogFit(null,.25,false),null);
});

test('selected thermal responses and weights round-trip without adding extra pairs',()=>{
  const state=initialMeasurements(),model=template('honeycomb'),exp={kind:'high_temperature',field_order:2};
  state.probes[0].operator.weights={'0':1,'1':-1};
  state.probes.push({name:'A',operator:{kind:'bond',tensor:1,bonds:[model.bonds[0].id]}});
  state.response='selected';state.pairs.add('0/1');state.covariance=true;
  const items=requests(state,model,exp);
  assert.deepEqual(items.map(m=>m.kind),['expectation','expectation','susceptibility','covariances']);
  assert.deepEqual(requests(restoreMeasurements(items,true),model,exp),items);
  assert.throws(()=>requests(state,template('square'),exp),/match the edited model/);
});

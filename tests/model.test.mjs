import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editable, findShells, matrixOf, reverseBond, template, validateCell } from '../src/model/geometry.js';
import { scalar } from '../src/ui/math.js';
import { example } from '../tools/node-runtime.mjs';

test('roundoff in a cell angle does not produce an unreduced fraction', () => {
  assert.equal(scalar(Math.acos(.5)*180/Math.PI),'60');
  assert.equal(scalar(.5),'\\tfrac{1}{2}');
  assert.notEqual(scalar(1e-13),'0');
});

test('an oblique cell can have its nearest neighbours many translations away', () => {
  const model=template('square');
  model.cell.vectors[1]=[8,.4,0];
  const [shell]=findShells(model,1);
  assert.deepEqual(shell.links,[{a:'0',b:'0',shift:[-8,1,0]}]);
  assert.deepEqual(shell.coordination,[2]);
  assert.equal(shell.distance,.4);
});

test('reversing a parameterized interaction transposes each term independently', async () => {
  const {modelSnapshot}=await example('square');
  const m=editable(modelSnapshot,{J:3});
  const b=m.bonds[0];
  b.J.terms[0].matrix[0][1]=-2;
  b.J.constant=[[0,1,0],[0,0,0],[0,0,0]];
  const original=structuredClone(m);
  reverseBond(b);
  assert.equal(matrixOf(b,m)[1][0],-5);
  m.parameters[0].value=2;
  assert.equal(matrixOf(b,m)[1][0],-3);
  assert.equal(modelSnapshot.parameters[0].value,1);
  m.bonds.push(original.bonds[0]);
  assert.throws(()=>validateCell(m),/reverse/);
});

test('a translated member retains its block assignment on import',async()=>{
  const {modelSnapshot}=await example('dimer');
  modelSnapshot.blocks[0].members[1].shift=[-1];
  const m=editable(modelSnapshot);
  assert.deepEqual(m.sites.map(s=>s.block),[1,1]);
  assert.deepEqual(m.sites[1].blockShift,[-1,0,0]);
  assert.deepEqual(m.sites[1].position,[.5,0,0]);
});

test('non-periodic bonds and overlapping translated sites are rejected',()=>{
  const m=template('ladder');
  assert.deepEqual(findShells(m,1)[0].coordination,[3,3]);
  m.bonds[0].shift[2]=1;
  assert.throws(()=>validateCell(m),/cell shifts/);
  m.sites[1].position=[2,0,0];
  assert.throws(()=>findShells(m),/overlap/);
});

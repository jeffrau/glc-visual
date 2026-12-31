// Optional integration check with a native Python installation of the pinned GLC.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Model from '../studio/js/model.js';
import Examples from '../studio/js/examples.js';
import {calculations,example_project} from '../src/studio/examples.js';
import {expandModel} from '../src/studio/model.js';
import {defaultPlan,specification} from '../src/studio/plan.js';
import {runScript} from '../src/compute/scripts.js';
import {loadRuntime,example,read,triangularResponse,neelResponse} from './node-runtime.mjs';

const {dispatch,capabilities}=await loadRuntime();
const builder=await read('py/glcapp/builder.py');
const dir=await mkdtemp(join(tmpdir(),'glc-exports-'));
let cwd=dir;
const python=(...args)=>execFileSync(process.env.PYTHON||'python3',['-B',...args],
  {cwd,encoding:'utf8',maxBuffer:32*1024*1024});
// Compare Studio's shell search to the Crystal Geometry implementation in GLC.
function shellCase(model) {
  const {cell,sites}=expandModel(model,Model);
  const shells=Model.findShells(model,3).map(({links})=>
    links.map(({a,b,shift})=>[a,b,...shift]));
  return {cell,positions:sites.map(s=>s.position),shells};
}
const cells=Object.keys(Model.lattices).map(id=>shellCase(Examples.lattice(id,.5)));
const cases=new Map();
for (const key of ['square','planar','dimer']) cases.set(key,await example(key));
cases.set('triangular-automatic',await triangularResponse());
cases.set('neel-response',await neelResponse());
const spatial=await example('planar');
spatial.measurements.push({kind:'covariances',momenta:[[.125,.375,0]]});
cases.set('planar-spatial',spatial);
for (const {id} of Examples.entries) {
  const {model,plan}=Examples.project(id);
  cells.push(shellCase(model));
  if (id==='kitaev') {
    const p={...defaultPlan(),...plan,neutron:true};
    p.limits.max_support_workspace_bytes=3*2**30;
    cases.set('neutron',specification(expandModel(model,Model),model,p));
  }
  cases.set('studio-'+id,specification(expandModel(model,Model),model,{...defaultPlan(),...plan}));
}
for (const {id} of calculations) {
  const {model,plan}=example_project(id,Examples,Model);
  cases.set('calculation-'+id,specification(expandModel(model,Model),model,plan));
}
let count=0,largest=0;
try {
  assert.equal(python('-c','import glc; print(glc.__version__)').trim(),capabilities.glc);
  await writeFile(join(dir,'cells.json'),JSON.stringify(cells));
  const neighbours=python('-c',`
import glc, json
from pathlib import Path
cells = json.loads(Path("cells.json").read_text())
links = 0
for index, case in enumerate(cells):
    c = case["cell"]
    cell = glc.unit_cell(*c["vectors"], dimension=c["dimension"], coordinates=c["coordinates"])
    for pos in case["positions"]:
        cell.add_site(pos)
    for shell, expected in enumerate(case["shells"], 1):
        bonds = glc.neighbours(cell, shell)
        actual = [[b.a.index, b.b.index, *b.shift] for b in bonds]
        if sorted(actual) != sorted(expected):
            raise ValueError(f"Cell {index}, shell {shell} differs from native GLC")
        links += len(actual)
print(links)
`);
  console.log(cells.length,'cells matched native GLC across three shells and',neighbours.trim(),'links.');
  for (const [id,run] of cases) {
    const reply=dispatch({op:'run',run});
    assert.equal(reply.type,'done',reply.error?.message);
    const {text,sitesText}=reply.value;
    const result=JSON.parse(text);
    const {series}=result;
    cwd=await mkdtemp(join(dir,'example-'));
    await writeFile(join(cwd,'run.py'),runScript(builder,run,capabilities.glc));
    python('run.py');
    const native=JSON.parse(await read(join(cwd,'result.json')));
    assert.equal(result.algorithm,native.algorithm,id);
    if (id==='neutron') {
      assert.deepEqual(result.input.dynamics,native.input.dynamics);
      assert.equal(native.input.limits.max_support_workspace_bytes,3*2**30);
    }
    assert.equal(result.classical?.kernel,native.classical?.kernel,id);
    assert.deepEqual(Object.keys(series).sort(),Object.keys(native.series).sort(),id);
    for (const [name,s] of Object.entries(series)) {
      const ref=native.series[name];
      for (const key of ['known_order','variable','normalization']) assert.equal(s[key],ref[key],id);
      assert.equal(s.coefficients.length,ref.coefficients.length);
      s.coefficients.forEach((x,i)=>{
        const y=ref.coefficients[i],delta=Math.abs(x-y);
        assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&delta<=1e-13+1e-12*Math.abs(y),id+' '+name+' order '+i);
        largest=Math.max(largest,delta);
        ++count;
      });
    }
    if (sitesText) {
      await writeFile(join(cwd,'browser.json'),text);
      await writeFile(join(cwd,'browser.json.sites.json'),sitesText);
      python('-c','import glc; glc.Result.load("browser.json").site_map()');
    }
  }
  console.log(cases.size,'Python exports matched',count,'coefficients. Largest absolute difference',largest);
} finally {
  await rm(dir,{recursive:true,force:true});
}

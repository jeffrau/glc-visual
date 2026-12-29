// Optional integration check with a native Python installation of the pinned GLC.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Model from '../studio/js/model.js';
import Examples from '../studio/js/examples.js';
import {expandModel} from '../src/studio/model.js';
import {defaultPlan,specification} from '../src/studio/plan.js';
import {runScript} from '../src/compute/scripts.js';
import {loadRuntime,example,read} from './node-runtime.mjs';

const {dispatch,capabilities}=await loadRuntime();
const builder=await read('py/glcapp/builder.py');
const dir=await mkdtemp(join(tmpdir(),'glc-exports-'));
let cwd=dir;
const python=(...args)=>execFileSync(process.env.PYTHON||'python3',['-B',...args],
  {cwd,encoding:'utf8',maxBuffer:32*1024*1024});
const cases=new Map();
for (const key of ['square','planar','dimer']) cases.set(key,await example(key));
for (const {id} of Examples.entries) {
  const {model,plan}=Examples.project(id);
  cases.set('studio-'+id,specification(expandModel(model,Model),model,{...defaultPlan(),...plan}));
}
let count=0,largest=0;
try {
  assert.equal(python('-c','import glc; print(glc.__version__)').trim(),capabilities.glc);
  for (const [id,run] of cases) {
    const reply=dispatch({op:'run',run});
    assert.equal(reply.type,'done',reply.error?.message);
    const {text,sitesText}=reply.value;
    const {series}=JSON.parse(text);
    cwd=await mkdtemp(join(dir,'example-'));
    await writeFile(join(cwd,'run.py'),runScript(builder,run,capabilities.glc));
    python('run.py');
    const native=JSON.parse(await read(join(cwd,'result.json')));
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

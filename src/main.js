import {createCalculation,defaultPlan,planFromRun,specification,validatePlan} from './studio/calculation.js';
import {calculations,example_project,methods} from './studio/examples.js';
import {createResults} from './studio/results.js?v=3';
import {createHistory} from './studio/history.js';
import {expandModel,importModel,remapLegacyProbes,evaluateCouplings,bondId} from './studio/model.js';
import {loadSchemas} from './core/schema.js';
import {runScript} from './compute/scripts.js';

async function read(path) {
  const response=await fetch(path,path==='wasm/manifest.json'?{cache:'no-cache'}:undefined);
  if(!response.ok) throw Error('Could not load '+path);
  return response.text();
}

function draftFromRun(run) {
  if(run.studio) return run.studio;
  const model=importModel(run.modelSnapshot,run.expansion,run.overrides);
  return {model,plan:remapLegacyProbes(planFromRun(run),run.modelSnapshot,model)};
}

async function start() {
  const [manifest]=await Promise.all([read('wasm/manifest.json').then(JSON.parse),loadSchemas(read)]);
  let api;
  async function python({modelSnapshot,expansion,measurements,overrides,version}) {
    const code=runScript(await read('py/glcapp/builder.py'),
      {schema:1,model:modelSnapshot.id,modelSnapshot,expansion,measurements,overrides},version||manifest.glc);
    api.download('glc-calculation.py',code);
  }
  async function exportDraft(id,draft) {
    if(id==='python') return python(specification(expandModel(draft.model),draft.model,draft.plan));
    const compact=id==='project';
    api.download(compact?'glc-visual.json':'glc-model.json',
      JSON.stringify(compact?draft:expandModel(draft.model),null,2)+'\n','application/json');
  }
  async function openFiles(files) {
    if(files.length!==1) return api.importResults(files);
    const file=files[0];
    if(file.name.endsWith('.glcproj')) return api.importArchive(file);
    const d=JSON.parse(await file.text());
    if(d.format==='glc-visual'&&d.version===1) return api.restore(d);
    if(d.schema===1&&d.modelSnapshot) return api.restore(draftFromRun(d));
    if(d.schema===1&&d.sites&&d.bonds) return api.restore({model:importModel(d),plan:defaultPlan()});
    if(!d.format&&([1,2,3].includes(d.version)||d.version===4&&d.model?.spiral)&&d.model?.sites&&d.model?.groups) {
      const model={...d.model,spin:d.model.spin??d.plan?.spin??.5};
      return api.restore({model,plan:defaultPlan(),displayUnits:d.displayUnits});
    }
    return api.importResults(files);
  }
  globalThis.startStudio({manifest,calculations,example_project,methods,defaultPlan,validatePlan,importModel,evaluateCouplings,bondId,exportDraft,openFiles,
    connect(runtime) {
      api={...runtime,...createHistory({...runtime,manifest}),manifest,read,
        model:()=>expandModel(runtime.studioModel()),
        importFile:()=>document.getElementById('file').click(),
        loadInputs({run}) {if(runtime.restore(draftFromRun(run))) runtime.go('calculation');},
        exportInputs:({run})=>exportDraft('project',run.studio),
        python:({run})=>python(run)};
      return {calculation:createCalculation(api),resultsViewer:createResults(api)};
    }});
  if('serviceWorker' in navigator && !['localhost','127.0.0.1'].includes(location.hostname)) {
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
}

start().catch(e=>{
  const notice=document.getElementById('status-message');
  notice.textContent='Could not start GLC Visual. '+e.message;
  notice.hidden=false;
  console.error(e);
});

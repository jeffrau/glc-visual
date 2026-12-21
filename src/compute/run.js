import { createClient } from './client.js';
import { runScript } from './scripts.js';
import { editor } from '../model/editor.js';
import { $, el, tex, switches, coord, parameterTex, scalar } from '../ui/math.js';
import { button, check, number, mathFields, row, select, vector } from '../ui/fields.js';
import { recent } from '../core/database.js';
import { validate } from '../core/schema.js';

const status = message => { $('run-status').textContent = message; };
const reference = i => [0,0,i%2 ? -1 : 1];
const probe = () => ({name:'mz',kind:'spin',direction:[0,0,1]});
const methods = ['high_temperature','high_field','ising','local_product'];

// Compare the actual run inputs independently of object key order and
// presentation-only metadata left by a preset or model file.
function runInput(spec) {
  const model=spec.modelSnapshot;
  const bonds=model.bonds.map(({a,b,shift,J})=>({a,b,shift,J}));
  const data={...spec,modelSnapshot:{...model,bonds}};
  return JSON.stringify(data,(_,value)=>value && typeof value==='object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])) : value);
}

export function runWorkspace({read,download,save,open,notice}) {
  let client, manifest, entries=[], busy=false, init, page, generation=0;
  let axes=[], fields=[], probes=[probe()], covariance=false, excitation=false, dsf=false, fieldOrder=2;
  let auxiliary=0, customField=true;
  const form=$('run-form');
  const show=switches($('run-tabs'));
  const model=editor({read,download,notice,changed,inspect:target=>start('check',target)});
  const thermal=()=>$('kind').value==='high_temperature';
  function changed(reset) {
    if (!init) return;
    if (reset) { axes=[];fields=[]; }
    $('run-output').hidden=true;
    $('model-report').textContent='';
    if (page==='run') {renderOptions();matches();}
  }
  function specification() {
    const m=model.snapshot();
    if (!m.sites.length) throw new Error('Add a basis site in Model first.');
    const kind=$('kind').value;
    const limits={max_support_workspace_bytes:+$('support').value*2**20,
      max_local_workspace_bytes:+$('local').value*2**20};
    if ($('limit').value) limits.max_clusters=+$('limit').value;
    if ($('max-states').value) limits.max_states=+$('max-states').value;
    const expansion={kind,order:$('order').valueAsNumber,limits,symmetry:false};
    if ($('algorithm').value) expansion.algorithm=$('algorithm').value;
    if (!thermal() && m.sites.some(s=>s.kind!=='spin')) throw new Error('Classical sites require the high-temperature expansion.');
    if (kind==='ising') {
      expansion.axes=m.sites.map((_,i)=>axes[i]||reference(i));
      if (auxiliary) expansion.auxiliary_field=auxiliary;
    }
    if (kind==='high_field' && customField) expansion.reference_fields=m.sites.map((_,i)=>fields[i]||[0,0,1]);
    if (kind==='local_product' && !m.blocks) m.blocks=m.sites.map(s=>({id:s.id,members:[{site:s.id,shift:[0,0,0]}]}));
    const measurements=[];
    if (thermal() || dsf) {
      if (probes.some(p=>!p.name.trim() || !p.direction.some(Boolean)))
        throw new Error('Use a probe name and a non-zero direction.');
      if (new Set(probes.map(p=>p.name)).size!==probes.length) throw new Error('Use distinct probe names.');
    }
    if (thermal()) {
      if (covariance && !probes.length) throw new Error('Add a probe to measure covariances.');
      expansion.field_order=fieldOrder;
      for (const {name,kind,direction} of probes) {
        measurements.push({kind:'observable',name,operator:{kind,direction}});
      }
      if (covariance) measurements.push({kind:'covariances'});
    } else {
      if (excitation || dsf) measurements.push(kind==='local_product' ?
        {kind:'excitations',levels:'lowest_multiplet'} : {kind:'excitations'});
      if (dsf) {
        if (!probes.length) throw new Error('Add a probe to measure the dynamical structure factor.');
        measurements.push({kind:'dynamical_structure_factor',probes:Object.fromEntries(
          probes.map(({name,kind,direction})=>[name,{kind,direction}]))});
      }
    }
    const run={schema:1,id:m.id,model:m.id,modelSnapshot:m,expansion,measurements};
    validate('run',run);
    return run;
  }
  function matches() {
    $('cached').hidden=true;
    if (!manifest) return;
    let input;
    try {input=runInput(specification());} catch {return;}
    for (const {key,project} of entries) {
      const found=project.runs.find(r=>r.input===input && r.revision===manifest.glcCommit && project.results.some(x=>x.id===r.result));
      if (!found) continue;
      $('cached').hidden=false;
      $('reuse').onclick=()=>open(key,found.result);
      break;
    }
  }
  function modified() {
    if (busy) return;
    $('run-output').hidden=true;
    status('Ready to run on this device.');
    matches();
  }
  function renderOptions() {
    const m=model.snapshot();
    const classical=m.sites.some(s=>s.kind!=='spin');
    if (classical) $('kind').value='high_temperature';
    const kind=$('kind').value;
    const oneParticle=kind==='local_product'?'Lowest excitation multiplet':'One-particle excitations';
    const induced=$('algorithm').querySelector('[value=sites]');
    induced.disabled=thermal() || kind==='local_product';
    if (induced.disabled && induced.selected) $('algorithm').value='';
    for (const option of $('kind').options) {
      option.disabled=classical && option.value!=='high_temperature';
      option.title=option.disabled?'Classical sites require a high-temperature expansion.':'';
    }
    const card=$('reference');
    const refresh=()=>{renderOptions();modified();};
    card.replaceChildren(el('h3',thermal()?'Thermal trace':'Reference'));
    if (classical) card.append(el('p','Classical sites require a high-temperature expansion.'));
    if (thermal()) {
      card.append(row('Source field order',number(fieldOrder,'Source field order',n=>{fieldOrder=n;refresh();})),
        tex('Z=\\operatorname{Tr}\\,e^{-\\beta\\mathcal H}'));
    } else if (kind==='local_product') {
      const sets=m.blocks || m.sites.map(s=>({members:[{site:s.id}]}));
      card.append(el('p','Reference blocks follow the block numbers in Model → Sites.'));
      for (const [i,g] of sets.entries()) card.append(row('Block '+(i+1),tex(g.members.map(b=>'s_{'+(+b.site+1)+'}').join(',\\;'))));
    } else {
      const ising=kind==='ising';
      if (ising) card.append(row('Auxiliary field',number(auxiliary,'Auxiliary field',n=>{auxiliary=n;modified();})));
      else card.append(check('Specify reference fields',customField,v=>{customField=v;refresh();}),
        el('p','Reference fields are energies. Physical moment factors apply only to the model field.'));
      if (ising || customField) for (const [i] of m.sites.entries()) {
        const list=ising?axes:fields;
        list[i] ||= ising?reference(i):[0,0,1];
        card.append(vector((ising?'\\hat n':'\\mathbf h')+'_{'+(i+1)+'}',list[i],'Site '+(i+1),v=>{list[i]=v;modified();}));
      }
    }
    if (m.parameters?.length) {
      card.append(el('h3','Model parameters'));
      for (const p of m.parameters) card.append(row(tex(parameterTex(p.name)),tex(scalar(p.value))));
    }
    const names=$('measure-summary');
    names.replaceChildren(el('p',thermal()?'Energy, heat capacity, entropy and log partition function':'Ground-state energy'));
    $('thermal').textContent=thermal()?'Add spin or moment operators for expectations and susceptibilities.':'Probes for the dynamical structure factor';
    $('probes').replaceChildren();
    for (const [i,p] of probes.entries()) {
      const label=el('input');label.value=p.name;label.maxLength=40;label.setAttribute('aria-label','Operator name');
      label.onchange=()=>{p.name=label.value;refresh();};
      $('probes').append(row(label,select('Operator kind',[['spin','Spin'],['moment','Moment']],p.kind,v=>{p.kind=v;refresh();}),
        button('Remove',()=>{probes.splice(i,1);refresh();})),
        vector('\\hat u_{'+(i+1)+'}',p.direction,'Operator '+(i+1),v=>{p.direction=v;refresh();}));
      if (thermal()||dsf) names.append(row(/^m[xyz]$/.test(p.name)?tex('m_'+p.name[1]):p.name,tex((p.kind==='spin'?'\\mathbf S':'\\boldsymbol\\mu')+'\\cdot '+coord(p.direction))));
    }
    if (thermal()) {
      $('extra-measures').replaceChildren(check('Equal-time covariances',covariance,v=>{covariance=v;refresh();}));
      if (covariance) names.append(el('p','Equal-time covariances'));
    } else {
      $('extra-measures').replaceChildren(check(oneParticle,excitation||dsf,v=>{excitation=v;if(!v) dsf=false;refresh();}),
        check('Dynamical structure factor',dsf,v=>{dsf=v;refresh();}));
      if (excitation||dsf) names.append(el('p',oneParticle));
      if (dsf) names.append(el('p','Dynamical structure factor'));
    }
    mathFields(form);
    $('add-probe').onclick=()=>{probes.push({...probe(),name:'m'+(probes.length+1)});refresh();};
  }
  function lock(state) {
    busy=state;
    $('run-options').disabled=state;
    for (const id of ['go','inspect','script','check-model','reuse']) $(id).disabled=state;
    $('stop').hidden=!state;
    $('stop').disabled=false;
    $('new-run').classList.toggle('running',state);
  }
  function compute() {
    return client ??= createClient(event=>{
      if (event.type==='log') $('log').textContent+=event.line+'\n';
      else {
        status('Computing · '+event.elapsed.toFixed(2)+' s');
        $('log').textContent+=`Size ${event.size} · ${event.count.toLocaleString()} classes\n`;
      }
      $('run-output').hidden=false;
    });
  }
  async function start(op,output) {
    if (busy) return;
    $('run-output').hidden=true;
    $('log').textContent='';
    try {
      if (!form.checkValidity()) {
        const field=form.querySelector(':invalid:not(fieldset)');
        show(field.closest('#limits')?'limits':'expansion');
        throw new Error('Use positive integer orders and limits within the displayed bounds.');
      }
      const run=specification();
      lock(true);
      if (output) output.textContent='Checking model with GLC…';
      status('Starting Python and GLC…');
      const runner=compute();
      await runner.request('init');
      status(op==='run'?'Computing the expansion…':'Checking the input…');
      const reply=await runner.request(op,{run});
      if (op==='check') {
        const report=JSON.stringify(reply,null,2);
        if (output) output.textContent=report;
        $('log').textContent=report;
        $('run-output').hidden=false;
        $('run-output').open=true;
        status('GLC accepted the calculation.');
      } else {
        $('stop').disabled=true;
        const path=await save(reply,{...run,id:crypto.randomUUID(),input:runInput(run),
          revision:manifest.glcCommit,version:manifest.glc,seconds:reply.seconds,status:'complete'});
        status('Completed in '+reply.seconds.toPrecision(3)+' s.');
        location.hash=path;
      }
    } catch (error) {
      if (error.name==='AbortError') status('Cancelled. You can start a new run.');
      else {
        if (output) output.textContent=error.message;
        status(error.message);
        $('log').textContent=error.traceback || error.message;
        $('run-output').hidden=false;
        $('run-output').open=true;
        client?.close();client=null;
      }
    } finally {lock(false);}
  }
  async function visit(where) {
    const token=++generation;
    page=where;
    $('run-controls').hidden=where!=='run';
    $('model-controls').hidden=where==='run';
    $('work-controls').scrollTop=0;
    await (init ??= model.start());
    if (token!==generation || where!=='run') return;
    model.clearSelection();
    if (!busy) {renderOptions();show('expansion');}
    try {
      manifest ??= JSON.parse(await read('wheels/manifest.json'));
      $('solver').textContent='GLC '+manifest.glc+' · WebAssembly · 1 thread · long double';
      entries=await recent();
      $('history').replaceChildren();
      for (const {key,project} of entries) for (const run of project.runs) {
        if (run.status!=='complete' || !project.results.some(ref=>ref.id===run.result)) continue;
        const title=run.modelSnapshot.name+' · Order '+run.expansion.order;
        $('history').append(button(title,()=>open(key,run.result),'list-button'),
          row('GLC '+run.version,run.expansion.kind.replaceAll('_',' '),Number(run.seconds).toPrecision(3)+' s'));
      }
      if (!$('history').childElementCount) $('history').append(el('p','Completed runs appear here.'));
      if (!busy) modified();
    } catch(error) {status(error.message);}
  }
  async function restore(run) {
    await (init ??= model.start());
    run=structuredClone(run);
    model.restore(run.modelSnapshot,run.overrides);
    const exp=run.expansion;
    $('kind').value=methods.includes(exp.kind)?exp.kind:'high_temperature';
    $('order').value=exp.order;
    $('algorithm').value=exp.algorithm || '';
    axes=exp.axes||[];fields=exp.reference_fields||[];
    customField=exp.kind!=='high_field' || !!exp.reference_fields;
    auxiliary=exp.auxiliary_field||0;fieldOrder=exp.field_order||2;
    const measurements=run.measurements||[];
    covariance=measurements.some(q=>q.kind==='covariances');
    excitation=measurements.some(q=>q.kind==='excitations');
    dsf=measurements.some(q=>q.kind==='dynamical_structure_factor');
    probes=measurements.filter(q=>q.kind==='observable').map(q=>({name:q.name,...q.operator}));
    for (const q of measurements.filter(q=>q.kind==='dynamical_structure_factor'))
      for (const [name,op] of Object.entries(q.probes)) probes.push({name,...op});
    $('limit').value=exp.limits?.max_clusters??'';
    $('max-states').value=exp.limits?.max_states??'';
    $('support').value=(exp.limits?.max_support_workspace_bytes??2**30)/2**20;
    $('local').value=(exp.limits?.max_local_workspace_bytes??2**30)/2**20;
    location.hash='#/model';
  }
  $('edit-measure').onclick=()=>show('measures');
  $('kind').onchange=()=>{renderOptions();modified();};
  form.oninput=modified;
  form.noValidate=true;
  form.onsubmit=e=>{e.preventDefault();start('run');};
  $('inspect').onclick=()=>start('check');
  $('script').onclick=async()=>{
    try {
      const run=specification();
      const code=runScript(await read('py/glcapp/bridge.py'),run,manifest.glc);
      download(run.model+'.py',new Blob([code],{type:'text/plain'}));
    } catch(error) {status(error.message);}
  };
  $('stop').onclick=()=>{client?.close();client=null;};
  window.addEventListener('beforeunload',event=>{
    if (busy) {event.preventDefault();event.returnValue='';}
  });
  return {visit,restore, snapshot:model.snapshot, leave() {page='';generation++;if(!busy){client?.close();client=null;}}};
}

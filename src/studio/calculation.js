import {reuseSolver} from '../series/analysis.js';
import {createClient} from '../compute/client.js';
import {runScript} from '../compute/scripts.js';
import {formula} from '../compute/measurements.js';
import {coord,operatorTex} from '../ui/math.js';
import {algorithmsFor,budgets,methods,specification} from './plan.js';
import {measurements,selection,currentProbe,bindPointOrder} from './measurement-editor.js';
import {controls,esc,math,row,section,hint,eq,count} from './calculation-fields.js';
export {defaultPlan,planFromRun,specification,validatePlan} from './plan.js';

const $=id=>document.getElementById(id);
const MiB=2**20;
const tabs=['Expansion','Measurements','Solver'];
const thermal=p=>p.kind==='high_temperature';
const classical=m=>m.sites.some(s=>s.kind!=='spin');
const symbol=p=>thermal(p)?'\\beta':'\\lambda';
const unit=()=>math('\\mathrm{'+Units.energy.replace('μ','\\mu ')+'}');
const energy=v=>Units.scale(v,Units.e);

function reference(ui,p,m,studio,back) {
  if (thermal(p)) return '';
  const {select,num,button}=ui;
  const ising=p.kind==='ising';
  let content=eq('H(\\lambda)=H_0+\\lambda(H-H_0)');
  if (ising) {
    const local=Array.isArray(p.auxiliary_field);
    const shifted=local?p.auxiliary_field.some(Boolean):!!p.auxiliary_field;
    content+=eq(shifted?'H_0=H_{\\mathrm{diag}}-\\sum_i t_i\\,\\hat{\\mathbf n}_i\\cdot\\mathbf S_i':
      'H_0=H_{\\mathrm{diag}}');
    content+=row('Auxiliary shift ('+unit()+')',select('Auxiliary shift',[['all','Uniform'],['site','Per site']],
      local?'site':'all',mode=>{
        p.auxiliary_field=mode==='site'?m.sites.map(()=>p.auxiliary_field):p.auxiliary_field[0]??0;
      }));
    if (!local) content+=row(math('t'),num('Auxiliary field',energy(p.auxiliary_field),v=>p.auxiliary_field=v/Units.e));
    else if (p.auxiliary_field.length!==m.sites.length) content+=button('Reset shifts',()=>p.auxiliary_field=m.sites.map(()=>0),'small');
  } else {
    content+=row('Reference fields',select('Reference fields',[['custom','Independent'],['physical','Physical onsite terms']],
      p.customField?'custom':'physical',v=>p.customField=v==='custom'));
    content+=p.customField?eq('H_0=-\\sum_i\\mathbf h_i\\cdot\\mathbf S_i'):
      hint('Uses the onsite operators and physical fields in Model. Each site needs a unique local ground state.');
  }
  if (ising||p.customField) {
    const local=ising&&Array.isArray(p.auxiliary_field);
    const heading=ising?math('\\hat{\\mathbf n}_i'):math('\\mathbf h_i')+' ('+unit()+')';
    content+='<div class="calc-reference"><div class="muted"><span>Site</span><span>'+heading+'</span>'+
      (local?math('t_i'):'')+'</div>'+studio.sites.map((s,i)=>{
        const v=ising?s.order:s.order.map(x=>energy(x*(s.referenceStrength??1)));
        const shift=local?num('Shift '+s.name,energy(p.auxiliary_field[i]??0),t=>p.auxiliary_field[i]=t/Units.e):'';
        return '<div><span>'+esc(s.name)+'</span><span>'+math(coord(v))+'</span>'+shift+'</div>';
      }).join('')+'</div>';
  }
  return section('Reference state',content,button('Edit in Model',back,'small'));
}

function expansion(ui,p,m,studio,back,openMeasurements) {
  const {button,select,num}=ui;
  const limited=classical(m);
  const options=Object.entries(methods).map(([kind,name])=>[kind,name,kind!=='high_temperature'&&limited]);
  const method=select('Expansion',options,p.kind,v=>p.kind=v);
  const order=num('Expansion order',p.order,n=>p.order=n,{min:0,integer:true});
  const top=section('Series',row('Expansion',method)+row('Order '+math('n'),order)+
    (limited?hint('Classical spins use the high-temperature expansion.'):'')+
    (thermal(p)?eq(limited?'Z=\\int e^{-\\beta H}\\,\\mathrm d\\mu':'Z=\\operatorname{Tr}\\, e^{-\\beta H}'):''),math(symbol(p)+'=0'));
  const outputs=thermal(p)?[
    ['Free energy','F'],['Energy','E'],['Heat capacity','C/k_{\\mathrm B}'],['Entropy','S/k_{\\mathrm B}']
  ]:[['Ground-state energy','E_0']];
  const active=p.probes.filter(probe=>thermal(p)||p.dsf||[p.mean,p.field].includes(probe.name));
  if (thermal(p)&&active.length) {
    if (p.response==='all'||p.response==='diagonal'||(p.response==='selected'&&p.pairs.length)) {
      outputs.push(['Susceptibility',active.length===1?'\\chi_{'+operatorTex(active[0].name)+'}':'\\chi_{ab}']);
    }
    if (p.covariance) outputs.push(['Equal-time covariance','C_{ab}(\\mathbf q)']);
  } else if (!thermal(p)) {
    if (p.mean) outputs.push(['Expectation','\\langle '+operatorTex(p.mean)+'\\rangle']);
    if (p.field) outputs.push(['Static response','\\chi_{'+operatorTex(p.field)+'}']);
    if (p.excitation||p.dsf) outputs.push(['One-particle dispersion','E_{\\nu}(\\mathbf q)']);
    if (p.dsf) outputs.push(['Dynamical structure factor','S(\\mathbf q,\\omega)']);
  }
  const outputList=outputs.map(([title,source])=>row(title,math(source))).join('');
  const probes=active.map(probe=>button('<span class="calc-formula">'+math(formula(probe))+'</span>'+icon('right'),
    ()=>{p.selected=p.probes.indexOf(probe);openMeasurements();},'line-item','Edit '+probe.name)).join('');
  return top+reference(ui,p,m,studio,back)+section('Measurements',outputList+
    (probes?'<div class="calc-list">'+probes+'</div>':''),button('Edit '+icon('right'),openMeasurements,'small','Edit measurements'));
}

function solver(ui,p,m,manifest) {
  const {select,num}=ui;
  const choices=algorithmsFor(m,p);
  const key=p.algorithms[p.kind]||'';
  const rows=Object.entries(choices);
  if (!Object.hasOwn(choices,key)) rows.push([key,'Unavailable',true]);
  const settings=section('Solver settings',row('Algorithm',select('Algorithm',rows,key,v=>p.algorithms[p.kind]=v))+
    row('Execution','<span>WebAssembly · 1 thread</span>')+
    row('Arithmetic','<span>Floating point</span>')+
    hint('GLC receives every bond and site explicitly. Symmetry in Model constrains the inputs.'),
    '<span class="muted">GLC '+esc(manifest.glc)+'</span>');
  const caps=[['max_clusters','Maximum clusters'],['max_states','Maximum states']].map(([k,label])=>
    row(label,num(label,p.limits[k],v=>{if(v==null) delete p.limits[k];else p.limits[k]=v;},
      {integer:true,min:1,optional:true}))).join('');
  const memory=budgets.map((k,i)=>{
    const label=i?'Local workspace':'Support workspace';
    return row(label+' (MiB)',num(label,(p.limits[k]??1024*MiB)/MiB,v=>p.limits[k]=v*MiB,
      {integer:true,min:1,max:1024}));
  }).join('');
  return settings+section('Enumeration limits',caps+hint('Leave a limit blank to use the GLC default.'))+
    section('Memory',memory+hint('Each workspace can use up to 1024 MiB. Total memory use also includes the solver and the result.'));
}

function preview(tab,p,m) {
  const probe=tab===1&&currentProbe(p);
  const summary=probe?formula(probe):thermal(p)?
    '\\ln Z=\\sum_{j=0}^{'+p.order+'}a_j\\beta^j+\\mathcal O(\\beta^{'+(p.order+1)+'})':
    'H(\\lambda)=(1-\\lambda)H_0+\\lambda H';
  return '<span class="calc-formula">'+math(summary)+'</span>'+
    '<span class="muted">'+count(m.sites.length,'site')+' · '+count(m.bonds.length,'bond')+'</span>';
}

export function createCalculation(api) {
  const panel=$('panel'),tabsEl=$('tabs'),foot=$('foot'),feedback=$('feedback');
  const ui=controls();
  const state={tab:0,adding:false};
  const here=()=>document.body.dataset.workspace==='calculation';
  let client,job=null,report=null,matched=null,generation=0,invalid=null,lastPlan,reportInput;
  function currentSpec() {return specification(api.model(),api.studioModel(),api.plan());}
  function status(text='',error=false) {
    feedback.hidden=!text;
    feedback.textContent=text;
    feedback.classList.toggle('error',error);
  }
  function changeTab(i) {
    state.tab=i;state.adding=false;
    panel.scrollTop=0;
  }
  function back() {api.go('model');}
  function renderProgress() {
    if (!job||!here()) return;
    const label=foot.querySelector('.run-progress .row>span');
    if (!label) return;
    label.textContent=job.stage;
    foot.querySelector('.progress-time').textContent=((performance.now()-job.started)/1000).toFixed(1)+' s';
  }
  function stop() {
    if (job&&!job.saving) {client?.close();client=null;}
  }
  function footer() {
    if (job) return '<div class="run-progress" role="status"><div class="row"><span></span><span class="progress-time"></span></div>'+
      '<progress aria-label="Calculating"></progress></div>'+ui.button('Stop',stop,'','',job.saving?'disabled':'');
    return ui.button('Back to model',back)+
      '<button type="button" id="calc-reuse" class="small" hidden>Open saved</button>'+
      ui.button(icon('play')+'Run',()=>execute('run'),'primary','Run','id="calc-run" data-act="run"');
  }
  function inspection(spec) {
    const actions='<div class="inline calc-inspect">'+
      ui.button('Inspect input',()=>execute('check'),'action')+
      ui.button('Save Python',downloadScript,'action')+'</div>';
    if (!report||reportInput!==JSON.stringify(spec)) return section('Input',actions);
    return section('Input',actions+'<div id="calc-report">'+hint('Prepared the native GLC request.')+
      '<pre tabindex="0">'+esc(report.description)+'</pre>'+
      '<details><summary>Native request</summary><pre tabindex="0">'+esc(JSON.stringify(report.request,null,2))+'</pre></details></div>');
  }
  async function downloadScript() {
    try {
      const run=currentSpec();
      const script=runScript(await api.read('py/glcapp/builder.py'),run,api.manifest.glc);
      api.download('glc-calculation.py',new Blob([script],{type:'text/plain'}));
    } catch (e) {status(e.message,true);}
  }
  function progress(event) {
    if (job&&event.type==='progress') {
      job.stage='Size '+event.size+' · '+event.count.toLocaleString()+(event.count===1?' class':' classes');
      renderProgress();
    }
  }
  async function execute(op) {
    if (job) return;
    let failure;
    try {
      const run=currentSpec(),snapshot=structuredClone(api.snapshot());
      job={started:performance.now(),stage:'Starting GLC…',saving:false};
      job.timer=setInterval(renderProgress,300);
      render();
      client??=createClient(progress);
      await client.request('init');
      job.stage=op==='run'?'Computing the expansion…':'Checking input…';
      renderProgress();
      const reply=await client.request(op,{run});
      if (op==='check') {
        report=reply;
        reportInput=JSON.stringify(run);
      } else {
        job.stage='Saving result…';
        job.saving=true;
        renderProgress();
        if (here()) foot.querySelector('button').disabled=true;
        await api.complete(reply,run,snapshot);
        // Hand the initialized Wasm instance to Results for fits and spectra.
        reuseSolver(client);
        client=null;
      }
    } catch (e) {
      failure=e;
      client?.close();client=null;
    } finally {
      clearInterval(job?.timer);
      job=null;
      if (here()) {
        render();
        if (failure) status(failure.name==='AbortError'?'Calculation stopped.':failure.message,failure.name!=='AbortError');
        else if (op==='check') $('calc-report')?.scrollIntoView({block:'nearest'});
      } else if (failure&&failure.name!=='AbortError') api.error(failure.message);
    }
  }
  function render() {
    const token=++generation;
    const p=api.plan();
    if (lastPlan!==p||!tabsEl.querySelector('[data-calc]')) {
      changeTab(0);lastPlan=p;
    }
    invalid=null;
    matched=null;
    ui.events.length=0;
    panel.inert=!!job;
    patch(tabsEl,tabs.map((name,i)=>ui.button(name,()=>changeTab(i),'','',
      'aria-pressed="'+(state.tab===i)+'"'+(job?' disabled':''))).join(''));
    let spec,m;
    try {
      m=api.model();
      spec=specification(m,api.studioModel(),p);
      status();
    } catch (e) {status(e.message,true);}
    const studio=api.studioModel();
    if (m) {
      let html;
      if (state.tab===0) html=expansion(ui,p,m,studio,back,()=>changeTab(1));
      else if (state.tab===1) html=measurements(ui,p,m,studio,state);
      else html=solver(ui,p,m,api.manifest);
      patch(panel,html+(state.tab===1?'':inspection(spec)));
      patch($('calc-preview'),preview(state.tab,p,m));
      api.highlight?.(state.tab===1?selection(p,m):{sites:[],bonds:[]});
    } else {
      panel.replaceChildren();
      $('calc-preview').replaceChildren();
    }
    patch(foot,footer());
    renderProgress();
    if (!job) {
      $('calc-run').disabled=!spec;
      for (const el of panel.querySelectorAll('.calc-inspect button')) el.disabled=!spec;
      if (spec) api.match(spec).then(open=>{
        if (token!==generation||!here()||!open) return;
        matched=open;$('calc-reuse').hidden=false;
      }).catch(()=>{}); // A missing local database must not prevent a run.
    }
    requestAnimationFrame(panelScroll);
  }
  function refresh() {
    api.save();
    render();
  }
  bindPointOrder(panel,()=>here()&&!job&&!invalid&&state.tab===1&&api.plan(),refresh);
  function handle(event) {
    const el=event.target.closest('[data-calc],#calc-reuse');
    if (!el||!here()) return;
    const button=el.tagName==='BUTTON';
    if ((event.type==='click')!==button) return;
    if (invalid&&invalid!==el) {invalid.focus();return;}
    if (el.id==='calc-reuse') {
      if (matched) Promise.resolve(matched()).catch(e=>api.error(e.message));
      return;
    }
    try {
      const action=ui.events[Number(el.dataset.calc)];
      const reply=action(el);
      if (reply instanceof Promise||el.closest('#foot')||!here()) return;
      refresh();
    } catch (e) {
      status(e.message,true);
      if (el.matches('input[type="text"]')) {
        invalid=el;
        el.setAttribute('aria-invalid','true');
        el.setAttribute('aria-description',e.message);
      }
    }
  }
  for (const root of [panel,tabsEl,foot]) {
    root.addEventListener('click',handle);
    root.addEventListener('change',handle);
  }
  panel.addEventListener('keydown',event=>{
    const el=event.target;
    if (!here()||!el.matches('input[type="text"][data-calc]')||event.isComposing) return;
    if (event.key==='Enter') {event.preventDefault();el.blur();}
    if (event.key==='Escape') {
      event.stopPropagation();
      el.value=el.defaultValue;
      invalid=null;el.blur();render();
    }
  });
  panel.addEventListener('focusin',e=>{
    if (here()&&e.target.matches('input[type="text"][data-calc]')) e.target.select();
  });
  window.addEventListener('beforeunload',event=>{
    if (job) {event.preventDefault();event.returnValue='';}
  });
  function leave() {
    generation++;
    panel.inert=false;
    if (!job) {client?.close();client=null;}
  }
  return {render,specification:currentSpec,busy:()=>!!job,stop,leave};
}

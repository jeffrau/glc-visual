import {reuseSolver} from '../series/analysis.js';
import {createClient} from '../compute/client.js';
import {runScript} from '../compute/scripts.js';
import {formula,isActive} from '../compute/measurements.js';
import {coord,operatorTex} from '../ui/math.js';
import {MiB,budgets,defaultWorkspace,maxWorkspaceMiB} from '../compute/workspace.js';
import {algorithmsFor,methods,specification} from './plan.js';
import {measurements,selection,bindPointOrder} from './measurement-editor.js';
import {controls,esc,math,row,section,hint,eq} from './calculation-fields.js';
export {defaultPlan,planFromRun,specification,validatePlan} from './plan.js';

const $=id=>document.getElementById(id);
const limitText=n=>n.toLocaleString('en-US');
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
    const aux=local?'h_{\\mathrm{aux},i}':'h_{\\mathrm{aux}}';
    content+=eq('S_i^\\parallel = \\hat{\\mathbf n}_i\\cdot\\mathbf S_i')+
      hint('Keep the terms diagonal in the local spin basis at '+math('\\lambda=0')+
        '. Restore the full Hamiltonian at '+math('\\lambda=1')+'.')+
      row('Auxiliary field ('+unit()+')',select('Auxiliary field mode',[['all','Uniform'],['site','Per site']],
        local?'site':'all',mode=>{
          p.auxiliary_field=mode==='site'?m.sites.map(()=>p.auxiliary_field):p.auxiliary_field[0]??0;
        }));
    if (!local) content+=row(math(aux),num('Auxiliary field',energy(p.auxiliary_field),v=>p.auxiliary_field=v/Units.e));
    else if (p.auxiliary_field.length!==m.sites.length) content+=button('Reset fields',()=>p.auxiliary_field=m.sites.map(()=>0),'small');
    if (shifted) content+=eq('H_{\\mathrm{aux}}(\\lambda)=-(1-\\lambda)\\sum_i '+aux+' S_i^\\parallel');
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
      (local?math('h_{\\mathrm{aux},i}'):'')+'</div>'+studio.sites.map((s,i)=>{
        const v=ising?s.order:s.order.map(x=>energy(x*(s.referenceStrength??1)));
        const shift=local?num('Auxiliary field '+s.name,energy(p.auxiliary_field[i]??0),t=>p.auxiliary_field[i]=t/Units.e):'';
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
  const active=p.probes.filter(probe=>isActive(p,probe));
  if (thermal(p)&&active.length) {
    if (p.response==='all'||p.response==='diagonal'||(p.response==='selected'&&p.pairs.length)) {
      outputs.push(['Susceptibility',active.length===1?'\\chi_{'+operatorTex(active[0].name)+'}':'\\chi_{ab}']);
    }
    if (p.covariance) outputs.push(['Equal-time covariance','C_{ab}(\\mathbf q)']);
  } else if (!thermal(p)) {
    if (p.mean) outputs.push(['Expectation','\\langle '+operatorTex(p.mean)+'\\rangle']);
    if (p.field) outputs.push(['Static response','\\chi_{'+operatorTex(p.field)+'}']);
    if (p.excitation||p.dsf||p.neutron) outputs.push(['One-particle dispersion','E_{\\nu}(\\mathbf q)']);
    if (p.neutron) outputs.push(['Unpolarized neutrons','I_\\perp(\\mathbf Q,\\omega)']);
    if (p.dsf) outputs.push(['Dynamical structure factor','S(\\mathbf q,\\omega)']);
  }
  const outputList=outputs.map(([title,source])=>row(title,math(source))).join('');
  const probes=active.map(probe=>button('<span class="calc-formula">'+math(formula(probe))+'</span>'+icon('right'),
    ()=>{p.selected=p.probes.indexOf(probe);openMeasurements(probe);},'line-item','Edit '+probe.name)).join('');
  return top+reference(ui,p,m,studio,back)+section('Measurements',outputList+
    (probes?'<div class="calc-list">'+probes+'</div>':''),button('Edit '+icon('right'),()=>openMeasurements(),'small','Edit measurements'));
}

function solver(ui,p,m,manifest) {
  const {select,num}=ui;
  const choices=algorithmsFor(m,p);
  const key=p.algorithms[p.kind]||'';
  const rows=Object.entries(choices);
  if (!Object.hasOwn(choices,key)) rows.push([key,'Unavailable',true]);
  const settings=section('Solver settings',row('Algorithm',select('Algorithm',rows,key,v=>p.algorithms[p.kind]=v))+
    row('Execution','<span>WebAssembly · 1 thread</span>')+
    row('Arithmetic','<span>Floating point · 113-bit significand</span>')+
    hint('This browser build supports one worker thread and one arithmetic mode.')+
    hint('GLC receives every bond and site explicitly. Symmetry in Model constrains the inputs.'),
    '<span class="muted">GLC '+esc(manifest.glc)+'</span>');
  const limits=[['max_clusters','Maximum clusters','Automatic']];
  if (!classical(m)) limits.push(['max_states','Maximum states','No explicit cap']);
  const caps=limits.map(([k,label,placeholder])=>
    row(label,num(label,p.limits[k],v=>{if(v==null) delete p.limits[k];else p.limits[k]=v;},
      {integer:true,min:1,optional:true,placeholder}))).join('');
  const memory=budgets.map((k,i)=>{
    const label=i?'Local workspace':'Support workspace';
    return row(label+' (MiB)',num(label,(p.limits[k]??defaultWorkspace)/MiB,v=>p.limits[k]=v*MiB,
      {integer:true,min:1,max:maxWorkspaceMiB}));
  }).join('');
  return settings+section('Enumeration limits',caps+hint('Automatic uses the support memory budget. Enter a count to add a ceiling, or clear it to return to Automatic.'))+
    section('Memory',memory+hint('The support budget covers cluster storage. The local budget covers individual clusters. Both share up to 4 GiB with the rest of the solver. Available memory may be lower.'));
}

export function progressText(run,{size,count}) {
  // The callback describes an enumeration level. An order-n response
  // can use more than n insertions and can start a second enumeration.
  const method=run.expansion.algorithm;
  if (method==='virtual') return 'Level '+size+' · '+limitText(count)+' nodes';
  if (method==='abstract_graphs') return 'Graph size '+size+' · '+limitText(count)+' graphs';
  return 'Cluster size '+size+' · '+limitText(count)+' reported at this size';
}

export function limitError(run,message) {
  const {order,limits={}}=run.expansion;
  if (/exceeds? max_clusters\b/.test(message)&&limits.max_clusters!=null) {
    const n=limits.max_clusters;
    return {label:'Maximum clusters',text:'Order '+order+' exceeded your limit of '+
      limitText(n)+(n===1?' cluster':' clusters')+'. Clear Maximum clusters in Solver for Automatic, or enter a higher count.'};
  }
  if (/exceeds? max_states\b/.test(message)&&limits.max_states!=null)
    return {label:'Maximum states',text:'Exceeded the limit of '+limitText(limits.max_states)+
      ' states. Increase Maximum states in Solver or lower the expansion order.'};
  const support=/\bmax_support_workspace_bytes\b|(?:support inventory|linked weights|simple blocks|static orbit images) exceeds workspace budget/.test(message);
  if (support || /\bmax_local_workspace_bytes\b/.test(message)) {
    const label=support?'Support workspace':'Local workspace';
    const size=(limits[budgets[support?0:1]]??defaultWorkspace)/MiB;
    const advice=size<maxWorkspaceMiB?'Increase '+label+' in Solver or lower the expansion order.':
      'This is the largest whole MiB budget for 32-bit WebAssembly. Lower the expansion order or request fewer measurements.';
    return {label,text:'Order '+order+' exceeded the '+limitText(size)+' MiB '+label.toLowerCase()+'. '+advice};
  }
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
    state.tab=i;state.adding=false;state.editing=null;
    panel.scrollTop=0;
  }
  function back() {api.go('model');}
  function renderProgress() {
    if (!job||!here()) return;
    const label=foot.querySelector('.run-stage');
    if (!label) return;
    label.textContent=job.stage;
    foot.querySelector('.run-level').textContent=job.level;
    foot.querySelector('.progress-time').textContent='Elapsed '+((performance.now()-job.started)/1000).toFixed(1)+' s';
  }
  function stop() {
    if (job&&!job.saving) {client?.close();client=null;}
  }
  function footer() {
    if (job) return '<div class="run-progress"><div class="row"><strong>Order '+job.run.expansion.order+
      '</strong><span class="progress-time"></span></div><div class="run-stage" role="status"></div>'+
      '<div class="run-level"></div></div>'+ui.button('Stop',stop,'','',job.saving?'disabled':'');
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
      job.stage=job.run.measurements.some(m=>m.kind==='static_response')?'Static response and ground state':'Computing the expansion…';
      job.level=progressText(job.run,event);
      renderProgress();
    }
  }
  async function execute(op) {
    if (job) return;
    let failure;
    try {
      const run=currentSpec(),snapshot=structuredClone(api.snapshot());
      job={run,level:'',started:performance.now(),stage:'Starting GLC…',saving:false};
      job.timer=setInterval(renderProgress,300);
      render();
      client??=createClient(progress);
      const solver=await client.request('init');
      // History keys use the page's manifest. A deployment between page
      // load and worker startup must never attach the wrong solver to a run.
      if(solver.glcCommit!==api.manifest.glcCommit||solver.sha256!==api.manifest.sha256)
        throw Error('GLC changed since this page opened. Reload the page before running the calculation.');
      job.stage=op==='run'?'Computing the expansion…':'Checking input…';
      renderProgress();
      const reply=await client.request(op,{run});
      if (op==='check') {
        report=reply;
        reportInput=JSON.stringify(run);
      } else {
        job.stage='Saving result…';job.level='';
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
      const limit=failure&&job&&limitError(job.run,failure.message);
      clearInterval(job?.timer);
      job=null;
      if (here()) {
        render();
        if (limit) {
          status(limit.text,true);
          const edit=document.createElement('button');
          edit.type='button';edit.className='small';edit.textContent='Edit limit';
          edit.onclick=()=>{
            changeTab(2);render();
            const field=panel.querySelector('[aria-label="'+limit.label+'"]');
            field?.focus();field?.select();
          };
          feedback.append(' ',edit);
        } else if (failure) status(failure.name==='AbortError'?'Calculation stopped.':failure.message,failure.name!=='AbortError');
        else if (op==='check') $('calc-report')?.scrollIntoView({block:'nearest'});
      } else if (failure&&failure.name!=='AbortError') api.error(limit?.text??failure.message);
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
      if (state.tab===0) html=expansion(ui,p,m,studio,back,probe=>{
        changeTab(1);
        if (probe&&!thermal(p)) state.editing=probe.name===p.mean?'mean':probe.name===p.field?'field':'spectral';
      });
      else if (state.tab===1) html=measurements(ui,p,m,studio,state);
      else html=solver(ui,p,m,api.manifest);
      patch(panel,html+(state.tab===1?'':inspection(spec)));
      api.highlight?.(state.tab===1&&(thermal(p)||state.editing)?selection(p,m):{sites:[],bonds:[]});
    } else {
      panel.replaceChildren();
    }
    patch(foot,footer());
    renderProgress();
    if (!job) {
      $('calc-run').disabled=!spec;
      for (const el of panel.querySelectorAll('.calc-inspect button')) el.disabled=!spec;
      if (spec) api.match(spec,studio.ion??'').then(open=>{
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

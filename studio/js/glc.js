"use strict";
// The Studio model, plan and view have distinct lifetimes. Only the expanded
// physical model and the active plan are translated into GLC input.
let calculation,resultsViewer,studioApi;
let highlights={};
const defaultPlan=()=>studioApi.defaultPlan();
const projectSnapshot=()=>({format:'glc-visual',version:1,model,plan,displayUnits:Units.snapshot()});
const hasDirections=()=>plan.kind==='ising'||(plan.kind==='high_field'&&plan.customField);
const spaces=[['classical_heisenberg','Heisenberg'],['classical_planar','Planar'],['classical_ising','Ising']];
const spaceOf=(s,m=model)=>s.classicalSpace||m.classicalSpace||'classical_heisenberg';
const isSpin=S=>Number.isSafeInteger(2*S)&&S>0&&2*S<=2147483646;
function validateSpinSpaces(m) {
  ensure(!m.spiral,'GLC needs an explicit magnetic cell. Remove the Swim spiral and use Supercell → Ordering vector for a commensurate state.');
  ensure(!m.dipolar?.enabled,'GLC cannot represent Ewald dipolar interactions. Disable them in Swim before importing.');
  studioApi.evaluateCouplings(m);
  ensure(m.ion==null||m.ion===''||typeof m.ion==='string'&&Object.hasOwn(magnetic_ions,m.ion),'Unknown magnetic ion.');
  ensure(m.mu_b===undefined||Number.isFinite(m.mu_b)&&m.mu_b>0,'Use a positive magnetic moment scale.');
  ensure(isSpin(m.spin),'Use a positive integer or half-integer spin.');
  ensure(Model.periodic_axes(m.cell).length,'GLC requires a periodic direction.');
  for (const s of m.sites) {
    ensure(s.spin==null||isSpin(s.spin),'Use a positive integer or half-integer spin.');
    if (s.constraintAxis) ensure(Model.triple(s.constraintAxis)&&norm(s.constraintAxis)>1e-12,'Set a nonzero classical axis.');
    if (s.referenceStrength!==undefined) ensure(Number.isFinite(s.referenceStrength)&&s.referenceStrength>0,'Enter a positive reference field strength.');
    ensure(spaces.some(([v])=>v===spaceOf(s,m)),'Unknown classical spin type.');
    if (s.onsite!=null) ensure(!m.classical&&!s.anisotropy,'An imported onsite matrix needs a quantum model without an additional single-ion term.');
  }
}
function spinSection(doublet='') {
  const s=model.sites[site];
  const selector=switches('physics',[['quantum','Quantum'],['classical','Classical']],model.classical?'classical':'quantum');
  const key=model.classical?'classicalSpace':'spin';
  const specific=s&&model.sites.some(t=>t[key]!==undefined);
  const scope=s&&model.sites.length>1?switches('scope',[['all','All sites'],['one',model.symmetry?'This orbit':'This site']],specific?'one':'all'):'';
  const caption=specific?esc(s.name):'All sites';
  let body=scope;
  if(!model.classical) {
    body+=field(tex('S')+' <small>· '+caption+'</small>',num('spin',s?.spin??model.spin,'Spin S · '+(specific?s.name:'All sites')))+doublet;
    if(s?.onsite) body+='<p class="hint">Imported onsite matrix · '+s.onsite.length+' levels</p>';
  } else {
    const type=spaceOf(s||{});
    body+=field('Unit spin',choose('classicalSpace',spaces,type,'Classical spin space'));
    if (s&&type!=='classical_heisenberg') {
      body+='<div class="row"><b>'+(type==='classical_ising'?'Ising axis':'Plane normal')+'</b><small>'+esc(s.name)+'</small></div>'+
        axisLabels()+vector('constraintAxis',s.constraintAxis||[0,0,1],'n');
    }
  }
  const ion=model.ion||'';
  body+='<div class="row"><h2>Magnetic ion <small>· All sites</small></h2>'+
    '<button id="ion-trigger" data-set="ion" popovertarget="ion-picker" value="'+esc(ion)+
    '" aria-label="Magnetic ion, '+(ion?ion_label(ion):'None')+'">'+(ion?ion_symbol(ion):'None')+icon('down')+'</button></div>';
  return block('Spin','<div class="spin-properties">'+body+'</div>',selector);
}
function showReference() {
  if(draft) return;
  const direction=hasDirections();
  const choice=model.classical?'<span class="muted">Thermal trace</span>':
    switches('reference',[['high_temperature','None'],['ising','Ising'],['high_field','High field']],plan.kind);
  let details='';
  if(plan.kind==='high_field') details=switches('usefields',[['physical','Physical onsite'],['custom','Reference fields']],plan.customField?'custom':'physical');
  if(direction&&model.sites.length) {
    const s=model.sites[site];
    const preview=s.order.map(x=>Number(x.toPrecision(3)));
    details+='<div class="row reference-direction">'+btn('editDirection','<span>'+esc(s.name)+'</span> · '+math_coord(preview,'n'),'small',
      'title="'+esc(s.name+' · '+coord(s.order))+'"')+
      '<div class="inline">'+btn('reverseSite:'+site,icon('flipSpin')+'Flip','small','aria-label="Flip reference direction"')+
      btn('align',plan.kind==='high_field'?'Copy field to all':'Copy direction to all','small',
        model.sites.length<2?'disabled':'title="Copy from '+esc(s.name)+' to every site"')+'</div></div>';
  }
  patch($('order-tools'),'<div class="row"><h2>Reference</h2>'+choice+'</div>'+details);
}
function glcAction(act,k) {
  if(act==='reference') {
    if(plan.kind!==k) replace(model,false,{...plan,kind:k});
  } else if(act==='physics') {
    const next=clone(model);
    next.classical=k==='classical';
    replace(next,false,next.classical?{...plan,kind:'high_temperature'}:plan);
  } else if(act==='usefields') replace(model,false,{...plan,customField:k==='custom'});
  else if(act==='editDirection') selectSite(site,true);
  else if(act==='align') edit(m=>{
    const ref=m.sites[site];
    for(const s of m.sites) {
      s.order=[...ref.order];
      if(plan.kind==='high_field') s.referenceStrength=ref.referenceStrength??1;
    }
  });
  else if (act==='scope') edit(m=>{
    const key=m.classical?'classicalSpace':'spin',s=m.sites[site];
    if(k==='one') {
      for(const target of spinTargets(m)) target[key]=m.classical?spaceOf(s,m):s.spin??m.spin;
    } else {
      m[key]=m.classical?spaceOf(s,m):s.spin??m.spin;
      for(const target of m.sites) {
        delete target[key];
        if(m.classical) target.constraintAxis=[...(s.constraintAxis??[0,0,1])];
      }
    }
  });
  else return false;
  return true;
}
function spinTargets(m) {
  const s=m.sites[site];
  return m.symmetry?m.sites.filter(t=>t.orbit===s.orbit):[s];
}
function glcInput(path,value,values) {
  if(path==='spin'||path==='classicalSpace') {
    edit(m=>{
      const target=m.sites[site];
      if(target&&m.sites.some(s=>s[path]!==undefined)) for(const t of spinTargets(m)) t[path]=value;
      else m[path]=value;
    });
  } else if(path.startsWith('constraintAxis.')) {
    edit(m=>{
      const s=m.sites[site],v=[...(s.constraintAxis??[0,0,1])];
      for(const [k,x] of Object.entries(values)) v[+k.split('.')[1]]=x;
      ensure(norm(v)>1e-12,'Enter a nonzero vector.');
      const targets=m.sites.some(t=>t.classicalSpace!==undefined)?spinTargets(m):m.sites;
      for(const t of targets) t.constraintAxis=unit(v);
    });
  } else return false;
  return true;
}

function drawModel(m,selection,reset) {
  const spins=hasDirections()||!!draft?.inspectable;
  for (const name of ['spins','sublattices','origin']) {
    const check=document.querySelector('[data-layer="'+name+'"]');
    check.closest('label').hidden=!spins;
    view.options[name]=spins&&check.checked;
  }
  view.update(m.spin_axes?{...m,sites:display_sites(m)}:m,selection,reset);
}
function redrawPreview() {
  if(workspace!=='calculation') return;
  $('field-toggle').hidden=!model.sites.some(s=>norm(s.field)>0);
  $('title').innerHTML=math_title(model.name,model);
  const links=new Set(), chosen=new Set(highlights?.bonds||[]);
  for(const {link} of Model.exchanges(model)) if(chosen.has(studioApi.bondId(model,link))) links.add(Model.key(link));
  drawModel(model,{sites:highlights?.sites,bonds:links},false);
}
let noticeTimer;
function showError(error) {
  const notice=$('status-message');
  notice.hidden=false;
  notice.textContent=error?.message||String(error);
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>notice.hidden=true,8000);
}
function restoreProject(project) {
  const next=clone(project.model);
  if(next.symmetry) Symmetry.rebuild(next); else Model.validate(next);
  validateSpinSpaces(next);
  const nextPlan={...defaultPlan(),...clone(project.plan)};
  ensure(['high_temperature','ising','high_field'].includes(nextPlan.kind),'Unsupported expansion.');
  if(next.classical) nextPlan.kind='high_temperature';
  studioApi.validatePlan(nextPlan);
  if(!canLeaveDraft()) return;
  SymmetryUI.reset_controls();
  replace(next,true,nextPlan,Units.preferences(project.displayUnits));
  $('panel').scrollTop=0;
  return true;
}
function route() {
  const requested=location.hash.slice(1).replace(/^\//,'');
  const page=({run:'calculation',series:'results',files:'results'})[requested]||requested;
  if ((draft&&(page==='model'||!canLeaveDraft())) || (workspace==='model'&&pending.size)) {
    history.replaceState(null,'','#model');guard_inputs();return;
  }
  if(workspace==='results'&&page!=='results') resultsViewer.leave();
  if(workspace==='calculation'&&page!=='calculation') calculation.leave?.();
  workspace=['model','calculation','results'].includes(page)?page:'model';
  $('editor-space').classList.remove('expanded');
  draft=first=null;highlights={};
  $('panel').scrollTop=0;
  render();window.scrollTo(0,0);
}
function go(page) {
  if(location.hash==='#'+page) route();
  else location.hash=page;
}
function startStudio(api) {
  studioApi=api;
  const manifest=api.manifest;
  $('version').textContent=manifest.glc;
  $('version').closest('.brand').title='GLC '+manifest.glc+' · '+manifest.glcCommit;
  plan=defaultPlan();
  const runtime={
    go,download,error:showError,snapshot:()=>clone(projectSnapshot()),restore:restoreProject,
    plan:()=>plan,studioModel:()=>model,save(){persist();redrawPreview();},
    highlight(state){highlights=state;redrawPreview();}
  };
  ({calculation,resultsViewer}=api.connect(runtime));
  let prior;
  try {prior=localStorage.getItem(storage);} catch {}
  try {
    if (prior) {
      const data=JSON.parse(prior);
      ensure(data.format==='glc-visual','Unknown draft');
      model=data.model;plan={...defaultPlan(),...data.plan};saved=true;
      Units.set(data.displayUnits);
    } else {
      let legacy;
      try {legacy=localStorage.getItem('glc-visual.model.2');} catch {}
      if(legacy) model=api.importModel(JSON.parse(legacy));
    }
    if(model.symmetry) Symmetry.rebuild(model);else Model.validate(model);
    validateSpinSpaces(model);
    api.validatePlan(plan);
  } catch(e) {
    model=Examples.lattice('honeycomb');plan=defaultPlan();saved=false;
    showError('Could not restore this draft. '+e.message);
  }
  $('menu').addEventListener('beforetoggle',e=>{if(e.newState==='open')position_menu($('menu'),$('save'));});
  $('save').onclick=()=>{
    if(pending.size) return guard_inputs();
    const menu=$('menu');
    menu.innerHTML='<div class="file-source">Current draft</div>'+
      '<button id="project">Model and plan<small>JSON</small></button>'+
      '<button id="python">Python script<small>PY</small></button>'+
      '<button id="native">Expanded GLC model<small>JSON</small></button>';
    menu.showPopover();
    for(const id of ['project','python','native']) $(id).onclick=async()=>{
      menu.hidePopover();
      try {await api.exportDraft(id,runtime.snapshot());} catch(e) {showError(e);}
    };
  };
  $('open').onclick=()=>$('file').click();
  function openFiles(files) { if(files.length) api.openFiles([...files]).catch(showError); }
  $('file').onchange=e=>{openFiles(e.target.files);e.target.value='';};
  window.addEventListener('dragover',e=>e.preventDefault());
  window.addEventListener('drop',e=>{e.preventDefault();openFiles(e.dataTransfer.files);});
  window.addEventListener('hashchange',route);
  route();
  // Project actions need the validated draft and the calculation API.
  for (const id of ['examples','new','open','save','units-button']) $(id).disabled=false;
}
Object.assign(globalThis,{startStudio,tex,Units,Model,Symmetry,Zone,Examples});

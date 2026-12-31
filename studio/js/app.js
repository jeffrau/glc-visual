"use strict";
const $=id=>document.getElementById(id);
const {add,sub,mul,norm,unit,dot,clone,ensure,format:fmt,readNumber,cartesian,fractional}=Model;
const icons={
 history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
 grip:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
 up:'M6 15l6-6 6 6',down:'M6 9l6 6 6-6', left:'M15 5l-7 7 7 7', right:'M9 5l7 7-7 7', arrow:'M4 12h16m-7-7 7 7-7 7',
 plus:'M5 12h14M12 5v14',close:'M6 6l12 12M6 18 18 6',
 minus:'M5 12h14', folder:'M3 19V5h7l2 3h9v3M3 19l3-8h16l-3 8H3Z',
 save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 edit:'M4 16 16 4q2-2 4 0t0 4L8 20l-5 1 1-5Zm10-10 4 4M4 16l4 4',
 fit:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M7 8h10v8H7z',
 expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 cube:'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5m-9 5v10',
 undo:'M9 5 3 11l6 6M4 11h10q7 0 7 8',
 redo:'M15 5l6 6-6 6m5-6H10q-7 0-7 8',
 sites:'M6 12a3 3 0 1 0 .01 0M18 12a3 3 0 1 0 .01 0M12 2a3 3 0 1 0 .01 0',
 bond:'M7 17 17 7M5 16a3 3 0 1 0 .01 0M19 2a3 3 0 1 0 .01 0',
 flipSpin:'M7 20V4M3 8l4-4 4 4m6-4v16m-4-4 4 4 4-4',
 centre:'M12 2v5m0 10v5M2 12h5m10 0h5M12 4a8 8 0 1 1-.01 0',
 split:'M4 12h4c5 0 5-7 10-7h2m-4-3 4 3-4 3M8 12c5 0 5 7 10 7h2m-4-3 4 3-4 3',
 play:'M6 3v18l14-9Z',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
 check:'M4 12l5 5L20 6',
};
function icon(id) {
  return '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[id]+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
document.querySelectorAll('[data-vector]').forEach(el=>el.innerHTML=tex(bold(el.dataset.vector)));
const labelOf=s=>'<span>'+esc(s.name)+'</span>';
const arrow='<span class="chevron">'+icon('right')+'</span>';
const coord=v=>'('+v.map(fmt).join(', ')+')';
const plural=(n,word)=>n+' '+word+(n===1?'':'s');
const decimal=x=>Number(x.toPrecision(5));
const block=(title,body,actions='')=>`<section class="block"><div class="row"><h2>${title}</h2>${actions}</div>${body}</section>`;
const btn=(act,text,cls='',attrs='')=>`<button data-act="${act}" class="${cls}" ${attrs}>${text}</button>`;
const tool=(act,id,title,disabled=false)=>btn(act,icon(id),'icon',`title="${esc(title)}" aria-label="${esc(title)}" ${disabled?'disabled':''}`);
const plus=(act,label)=>btn(act,icon('plus')+label,'action');
const field=(label,control)=>`<label class="field"><span>${label}</span>${control}</label>`;
const textBox=(path,x,label)=>`<input data-set="${path}" value="${esc(x)}" aria-label="${esc(label)}" autocomplete="off">`;
const num=(path,x,label,disabled=false,display=fmt)=>{
  const factor=input_factor(path);
  x=Units.scale(x,factor);
  // Keep converted frequencies readable in narrow numeric fields. The full
  // value is available in the tooltip and the original stays in the plan.
  const value=Units.energy.endsWith('Hz')&&factor===Units.e?Number(x.toPrecision(7)):x;
  return `<input type="text" data-set="${path}" value="${display(value)}" class="num" aria-label="${esc(label)}" spellcheck="false" autocomplete="off" title="${esc(label)} · ${x}" ${disabled?'disabled':''}>`;
};
const axisLabels=(axes='xyz')=>`<div class="axis-labels"><span></span>${[...axes].map(x=>'<span>'+tex(component(x))+'</span>').join('')}</div>`;
const vector=(path,v,label,lock=3)=>`<div class="vector"><b>${tex(vector_symbol(label))}</b>${v.map((x,i)=>num(path+'.'+i,x,label+' '+'xyz'[i],i>=lock)).join('')}</div>`;
const tensor=(path,m,label)=>'<div class="tensor-view matrix">'+m.map((row,i)=>row.map((x,k)=>
  num(path+'.'+i+'.'+k,x,label+' row '+(i+1)+' column '+(k+1))).join('')).join('')+'</div>';
const choose=(path,options,value,label)=>`<select data-set="${path}" aria-label="${esc(label)}">${options.map(([v,t])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(t)}</option>`).join('')}</select>`;
const switches=(action,items,selected)=>`<div class="switch">${items.map(([v,t])=>btn(action+':'+v,t,'','aria-pressed="'+(selected===v)+'"')).join('')}</div>`;
const titleCase=s=>s[0].toUpperCase()+s.slice(1);
function setValue(obj,path,value) {
  const parts=path.split('.'),last=parts.pop();
  for (const step of parts) obj=obj[step];
  obj[last]=value;
}
function message(error) {
  const el=$('feedback');
  el.hidden=!error;
  el.textContent=error?.message || error || '';
  el.className=error?'error':'';
  if (error) StudioSheet.reveal();
}
function mark_invalid(input,error) {
  const text=error.message||error;
  input.setAttribute('aria-invalid','true');
  input.setAttribute('aria-description',text);
  input.dataset.tooltip??=input.title;
  input.title=text;
}
function clear_invalid(input) {
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-description');
  if (input.dataset.tooltip!==undefined) {input.title=input.dataset.tooltip;delete input.dataset.tooltip;}
}
function field_error(fields,error,group) {
  const controls=fields.map(path=>document.querySelector(':is(input,select)[data-set="'+path+'"]')).filter(Boolean);
  if (!controls.length) return message(error);
  for (const el of controls) mark_invalid(el,error);
  // Keep plots unobstructed. Their editable limits carry the same explanation
  // on hover and for screen readers.
  const last=group==='plane.axes'?document.querySelector('[data-set="plane.v.2"]'):controls.at(-1);
  const anchor=last.closest('.energy-grid,.iteration-grid,.domain-weights,.conventional,.sym-cell')||last.closest('.field,.vector,.repeat-grid,.path-row,.matrix,.site-table,.parameters,.order-settings');
  if (!anchor) return;
  const hint=document.createElement('p');
  if (group) {
    for (const other of document.querySelectorAll('.field-error')) if (other.dataset.group===group) other.remove();
    hint.dataset.group=group;
  }
  hint.className='field-error';hint.textContent=error.message||error;
  anchor.after(hint);
}
function download(name,data,type='text/plain') {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));
  a.download=name; a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
const slug=name=>name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'model';
const storage='glc-visual.studio.1';
const historyBack=[],historyNext=[];
let model=Examples.lattice('honeycomb'), workspace='model', tab='lattice', site=0, group=0;
let coordinateMode='fractional', draft=null, first=null, saved=false, plan=null;
let pickedBond=null;
let shells=[],shellError='';
const view=latticeView($('lattice'),pick,hover);
function persist() {
  try {localStorage.setItem(storage,JSON.stringify(projectSnapshot()));saved=true;}
  catch {saved=false;}
}
// Enumerate only when adding exchanges. Five shells is the initial page.
function load_shells(count=5) {
  try {
    const source=Symmetry.parent(model),used=usedBonds(source);
    do {
      shells=Model.findShells(source,count);
      count*=2;
    } while (shells.length&&!shells.some(s=>s.links.some(l=>!used.has(Model.key(l)))));
    shellError='';
  } catch (e) {shells=[];shellError=e.message;}
}
function replace(next,reset=false,nextPlan=plan,nextUnits=null) {
  if (next.symmetry) Symmetry.rebuild(next);
  else Model.validate(next);
  validateSpinSpaces(next);
  if (adding_item()) {draft=first=pickedBond=null;SymmetryUI.resetSelection();}
  // A plain model edit must not roll back a later calculation setting.
  // Loading a project or remapping a supercell replaces both together.
  historyBack.push({model,plan:nextPlan===plan?null:plan,units:nextUnits&&Units.snapshot()});
  if (nextUnits) Units.set(nextUnits);
  historyNext.length=0;
  model=next;plan=nextPlan;
  site=Math.max(0,Math.min(site,model.sites.length-1));
  group=Math.max(0,Math.min(group,model.groups.length-1));
  if (reset) {
    pending.clear();tab='lattice';site=group=0;draft=first=pickedBond=null;
    if(workspace==='results') resultsViewer.leave();
    if(workspace==='calculation') calculation.leave?.();
    workspace='model';location.hash='model';
  }
  persist();render(reset);
}
function edit(change,refit=false) {
  const next=clone(model);
  change(next);replace(next);
  if (refit) view.fit();
}
function undoRedo(undo) {
  if (pending.size) {pending.clear();return render();}
  const [from,to]=undo?[historyBack,historyNext]:[historyNext,historyBack];
  if (!from.length) return;
  const previous=from.pop(),reset=model.cell.dimension!==previous.model.cell.dimension;
  to.push({model,plan:previous.plan?plan:null,units:previous.units&&Units.snapshot()});
  if (previous.units) Units.set(previous.units);
  model=previous.model;plan=previous.plan||plan;
  draft=first=pickedBond=null;
  if (!model.sites[site]) site=0;
  if (!model.groups[group]) group=0;
  persist();render(reset);view.fit();
}

// Preserve focused controls and pending pointer clicks while updating derived values.
function patch(parent,html) {
  const source=document.createElement('div');source.innerHTML=html;
  function sync(dst,src) {
    // The inline editor owns its live inputs until Apply or Cancel.
    if (src.id==='bond-editor'&&dst.id===src.id) return;
    if (!dst.isEqualNode(src)) {
      if (dst.nodeName!==src.nodeName || dst.nodeType!==1) {dst.replaceWith(src.cloneNode(true));return;}
      for (const a of [...dst.attributes]) if (!src.hasAttribute(a.name)) dst.removeAttribute(a.name);
      for (const a of src.attributes) if (dst.getAttribute(a.name)!==a.value) dst.setAttribute(a.name,a.value);
      syncChildren(dst,src);
    }
    if (src instanceof HTMLInputElement && src.type==='checkbox') dst.checked=src.checked;
    else if (src instanceof HTMLInputElement || src instanceof HTMLSelectElement) dst.value=src.value;
  }
  function syncChildren(dst,src) {
    [...src.childNodes].forEach((child,i)=>dst.childNodes[i]?sync(dst.childNodes[i],child):dst.append(child.cloneNode(true)));
    while (dst.childNodes.length>src.childNodes.length) dst.lastChild.remove();
  }
  syncChildren(parent,source);
}

function siteList() {
  if (!model.sites.length) return '';
  const editing=tab==='sites',cart=editing && coordinateMode==='cartesian',axes=cart?'xyz':'abc';
  const table='<div class="site-table'+(editing?' editing':'')+'">'+
    '<div class="site-row column-head"><span>Label</span>'+[...axes].map(a=>tex(a)).join('')+'</div>'+
    model.sites.map((s,i)=>{
      const points=cart?cartesian(model.cell,s.position):s.position;
      const actions=editing?
        (model.cell.dimension===1?'':tool('place:'+i,'centre','Place '+s.name+' in cell'))+tool('deleteSite:'+i,'trash','Remove '+s.name+' and its bonds'):
        tool('site:'+i,'right','Edit site '+s.name);
      return '<div class="site-row" data-site="'+i+'" '+(editing&&!draft&&i===site?'aria-current="true"':'')+'>'+
        textBox('sites.'+i+'.name',s.name,'Site '+(i+1)+' label')+
        points.map((x,k)=>num('position.'+i+'.'+k,x,s.name+' '+axes[k])).join('')+
        '<span class="inline">'+actions+'</span></div>';
    }).join('')+'</div>';
  return (editing?switches('coords',[['fractional','Fractional'],['cartesian','Cartesian ('+Units.length+')']],coordinateMode):'')+table;
}
function exchangeValue(j) {
  if (Number.isFinite(j)) return with_unit(quantity(fmt(energy_value(j))),Units.energy);
  if (j.every((r,i)=>r.every((v,k)=>k===i||v===0)))
    return with_unit('\\operatorname{diag}'+tuple(j.map((r,i)=>energy_value(r[i]))),Units.energy);
  return tex('3\\times3')+' matrix';
}
function groupList() {
  return exchange_rows();
}
function bond_summary(m,groups=m.groups) {
  let active=0,cut=0;
  for (const g of groups) for (const l of g.links) Model.cut_bond(m.cell,l)?cut++:active++;
  return plural(active,'bond')+(cut?' · '+cut+' cut':'');
}
function edge_controls(open,d,repeat=false) {
  const axes=Array.from({length:d},(_,i)=>i);
  const boxes=axes.map(i=>'<label><input type="checkbox" data-boundary="'+i+'" aria-label="Open along '+'abc'[i]+
    '" '+(open?.[i]?'checked':'')+'>'+(repeat?'':tex('abc'[i]))+'</label>').join('');
  if (!repeat) return '<div class="field boundary"><span>Open edges</span><div class="inline">'+boxes+'</div></div>';
  return '<div class="repeat-grid" style="--dim:'+d+'"><span></span>'+
    axes.map(i=>tex('abc'[i])).join('')+'<span>Repeats</span>'+
    axes.map(i=>num('draft.repeat.'+i,draft.repeat[i],'Repeats along '+'abc'[i])).join('')+
    '<span>Open edges</span>'+boxes+'</div>';
}
function exchange_rows() {
  return model.groups.length?model.groups.map((g,i)=>btn('group:'+i,
    '<span class="math">'+math_name(g.name)+'</span><span class="info">'+bond_summary(model,[g])+'</span>'+
    (model.symmetry?plural(model.symmetry.terms[i].values.length,'coefficient'):exchangeValue(g.J))+arrow,
    'line-item','aria-pressed="'+(tab==='exchanges' && !draft && group===i)+'"')).join(''):
    model.symmetry?'<p class="hint">Choose a bond orbit to set its allowed tensor.</p>':
    '<p class="hint">Connect two sites or select a neighbour shell.</p>';
}
function latticePanel() {
  if (draft?.mode==='supercell') return supercellPanel();
  const {dimension:d,vectors:v}=model.cell;
  const dims=switches('dim',[[1,'1D'],[2,'2D'],[3,'3D']],d);
  const mode=d===1?'':switches('constraint',[['free','No symmetry'],['sym','Symmetry']],model.symmetry?'sym':'free');
  const reset=btn('resetCell',icon('undo')+'Reset','small','title="Restore lattice vectors and length unit. Keep sites and exchanges."');
  const cellActions=!model.sites.length?'':Supercell.step_of(model)?
    '<div class="row supercell-actions">'+btn('editSupercell',icon('edit')+'Edit supercell','small')+
    plus('supercell','Add step')+'</div>':plus('supercell','Supercell');
  const exchange=exchange_section();
  const length='<div class="cell-actions">'+cellActions+
    (model.symmetry?'':SymmetryUI.constraint_status())+'</div>';
  if (model.symmetry) return block((model.symmetry.supercells?'Parent cell':'Unit cell')+length_label(),mode+SymmetryUI.cell(reset)+length,dims)+fieldSection()+(adding_site()?SymmetryUI.sites():SymmetryUI.orbits())+exchange;
  const id=Model.preset(model);
  const choices=Model.presets[d].map(key=>[key,({bcc:'BCC · Body-centred cubic',fcc:'FCC · Face-centred cubic'})[key]||Model.lattices[key][0]]);
  if (!id) choices.unshift(['','Custom']);
  const presets='<div class="row cell-choice">'+(d===1?'<span>Chain</span>':'<span>Preset</span>'+choose('preset',choices,id,'Lattice preset'))+reset+'</div>';
  const metrics=v.slice(0,d).map((a,i)=>'<span>'+tex('abc'[i]+' = '+quantity(fmt(length_value(norm(a)))))+'</span>');
  if (d>=2) {
    const cosine=dot(unit(v[0]),unit(v[1]));
    metrics.push('<span>'+tex('\\gamma = '+angle_label(Math.acos(Math.min(1,Math.max(-1,cosine)))*180/Math.PI))+'</span>');
  }
  return block('Unit cell'+length_label(),mode+presets+axisLabels()+v.slice(0,d).map((a,i)=>vector('cell.vectors.'+i,a,'abc'[i],d)).join('')+
    '<div class="cell-summary"><div class="metrics">'+metrics.join('')+'</div>'+length+'</div>',dims)+fieldSection()+
    basis_section()+exchange;
}
function sitesPanel() {
  if (model.symmetry) return SymmetryUI.sites();
  const s=model.sites[site];
  const list=basis_section();
  if(adding_site()) return list;
  if (!s) return list+spinSection();
  const frame=block('Site frame '+tex(bold('F'))+' <small>· '+esc(s.name)+'</small>',
    '<p class="hint">Maps spin to magnetic moment, including '+tex('g')+' factors.</p>'+
    tensor('sites.'+site+'.frame',s.frame,'Site frame'));
  return list+siteProperties(frame);
}
function anchor_picker(picker,trigger_id,search,preferred_width) {
  // A native popover handles light dismissal, Escape and the trigger's expanded
  // state. Keep the picker attached to its field inside the scroll pane.
  function place() {
    const trigger=$(trigger_id);
    const rect=trigger?.getBoundingClientRect(),panel=$('panel').getBoundingClientRect();
    const view=window.visualViewport,top=view?.offsetTop||0,left=view?.offsetLeft||0;
    const right=left+(view?.width||innerWidth),bottom=top+(view?.height||innerHeight);
    if (!rect?.height||rect.bottom<=panel.top||rect.top>=panel.bottom) {
      if (picker.matches(':popover-open')) picker.hidePopover();
      return;
    }
    const width=Math.min(preferred_width,panel.width,right-left-16);
    // A phone's keyboard can cover the trigger while the search field has focus.
    const y1=Math.min(bottom-4,rect.top),y2=Math.max(top+4,rect.bottom);
    const below=bottom-y2-12,above=y1-top-12;
    const up=below<320&&above>below;
    Object.assign(picker.style,{
      width:width+'px',left:Math.max(left+8,Math.min(rect.left,panel.right-width,right-width-8))+'px',
      top:up?'auto':y2+4+'px',bottom:up?innerHeight-y1+4+'px':'auto',
      maxHeight:Math.max(0,up?above:below)+'px'
    });
  }
  const size=new ResizeObserver(place);
  picker.addEventListener('beforetoggle',e=>{
    const opening=e.newState==='open';
    if (opening) {
      place();
      size.observe($('panel'));
    } else size.disconnect();
    const listen=opening?'addEventListener':'removeEventListener';
    $('panel')[listen]('scroll',place);
    window[listen]('resize',place);
    window.visualViewport?.[listen]('resize',place);
    window.visualViewport?.[listen]('scroll',place);
  });
  $('panel').addEventListener('keydown',e=>{
    if (e.key!=='ArrowDown'||e.target.id!==trigger_id) return;
    e.preventDefault();
    if (!picker.matches(':popover-open')) e.target.click();
    search.focus();
  });
}
function siteProperties(response,doublet='') {
  return spinSection(doublet)+response+axesSection()+anisotropySection()+orderSection()+fieldSection();
}
let local_anisotropy=false;
function anisotropySection() {
  const s=model.sites[site],title='Single-ion anisotropy';
  if (!s.anisotropy) return block(title,'',plus('add_ion','Add'));
  const {tensor,items}=Coordinates.anisotropy(model,site,local_anisotropy);
  const body='<div class="row"><span>'+tex('\\mathbf S^{\\mathrm T} K \\mathbf S')+
    ' <small>· '+Units.energy+'</small></span>'+switches('ion_axes',[['solver','Spin'],['local','Local']],local_anisotropy?'local':'solver')+'</div>'+
    '<div class="tensor-view matrix">'+tensor.map((row,i)=>row.map((x,j)=>{
      const key='xyz'[i]+'xyz'[j],linked=items?!items.some(t=>t.indices===key):j<i;
      return num('anisotropy.'+key,Math.abs(x)<1e-15?0:x,'K '+key,linked);
    }).join('')).join('')+'</div>';
  return block(title+ (items?' <small>· '+esc(Symmetry.byModel(model).sites.find(w=>w[1]===model.symmetry.orbits[s.orbit].letter).slice(0,2).join(''))+'</small>':''),body,
    tool('delete_ion','trash','Remove single-ion anisotropy'));
}
function fieldSection() {
  const s=model.sites[site],local=Model.local_fields(model);
  if (!s) return '';
  const toggle=switches('field_scope',[['global','Global'],['local','Local']],local?'local':'global');
  const row=axisLabels()+vector('sites.'+site+'.field',Model.field_tesla(s.field),Units.symbol);
  return block('Field <small>('+Units.field+')</small>',row+
    (local||norm(s.field)?'<div class="row field-actions">'+
      (local?'<span class="muted">'+esc(s.name)+' · laboratory axes</span>':'<span class="muted">All sites</span>')+
      (norm(s.field)?btn('resetField','Zero','small'):'')+'</div>':''),toggle);
}
let axes_open=false,local_order=false;
const rounded=x=>Math.abs(x)<1e-13?'0':fmt(x);
function axesSection() {
  const s=model.sites[site],reference=model.symmetry?model.sites.find(t=>t.orbit===s.orbit):s;
  const axes=Model.site_axes(reference),own=Model.site_axes(s);
  const directions=own.map((v,i)=>'<span>'+tex('\\hat{'+bold('xyz'[i])+'}='+tuple(v.map(rounded_decimal)))+'</span>').join('');
  const body='<div class="axis-values">'+directions+'</div>'+
    '<details id="local-axes" '+(axes_open?'open':'')+'><summary>Edit directions</summary>'+
    '<div class="row"><b>Reference · '+esc(reference.name)+'</b><div class="inline">'+
    btn('flip_axes','Flip','small','title="Reverse the local y and z directions"')+
    btn('auto_axes',model.symmetry?'Automatic':'Reset','small')+'</div></div>'+
    axisLabels()+vector('triad.2',axes[2],'z')+vector('triad.0',axes[0],'x')+
    '<p class="hint">'+tex('\\hat{z}')+' is fixed first. '+tex('\\hat{x}')+' is made perpendicular to it.</p></details>';
  return block('Local axes <small>· '+esc(s.name)+'</small>',body,btn('view_axes',icon('cube')+'View axes','small','title="View along the sum of the three local axes"'));
}
const rounded_decimal=x=>Math.abs(x)<1e-13?0:Number(x.toPrecision(5));
$('panel').addEventListener('toggle',e=>{if(e.target.id==='local-axes')axes_open=e.target.open;},true);
function set_axes(next,axes) {
  const s=next.sites[site],target=next.symmetry?next.symmetry.orbits[s.orbit]:s;
  if (axes) target.axes=axes;else delete target.axes;
}
function display_sites(m) {
  if (!m.spin_axes) return m.sites;
  return m.sites.map(s=>({...s,order:m.spin_axes.map(row=>dot(row,s.order))}));
}
function orderSection() {
  if (!hasDirections()) return '';

  const s=model.sites[site];
  const colours=Sublattices.classify(display_sites(model));
  const color=Sublattices.moment_colour(colours.by_site[site],view.options.sublattices&&colours.groups.length>1);
  const order=local_order?Coordinates.apply(Coordinates.spin(model,site),s.order).map(x=>Math.abs(x)<1e-13?0:x):s.order;
  const direction=vector(local_order?'local_order':'sites.'+site+'.order',order,'n');
  return block('Reference direction <span class="order-name" style="--color:'+color+'">'+esc(s.name)+'</span>',
    '<div class="row direction-tools">'+switches('order_axes',[['spin',model.spin_axes?'Spin':'Global'],['local','Local']],local_order?'local':'spin')+
    btn('reverseSite:'+site,icon('flipSpin')+'Flip spin','small')+'</div>'+
    '<div id="direction" title="Enter three components or paste a vector. Press Enter to normalize.">'+axisLabels()+direction+'</div>'+
    (plan.kind==='high_field'?field(tex('|\\mathbf h|')+' ('+Units.energy+')',
      num('sites.'+site+'.referenceStrength',s.referenceStrength??1,'Reference field strength')):''));

}
// Only the view changes. Store every order vector and waypoint in the
// reciprocal basis of the cell that will be passed to the solver.
function momentum_headers(frame,symbol) {
  if (frame.basis==='cartesian') return [...'xyz'].map(k=>symbol+k);
  return [...(frame.basis==='conventional'?'HKL':'hkl')];
}
const momentum_units=frame=>frame.basis==='cartesian'?reciprocal_unit():'r.l.u.';
function momentum_bases(m,current,other) {
  const mixed=other&&!!m.symmetry?.supercells!==!!other.symmetry?.supercells;
  const items=[['primitive',mixed?'Cell':current]];
  if (m.symmetry&&(!other||other.symmetry)) items.push(['conventional','Conventional']);
  items.push(['cartesian','<span>Cartesian ('+reciprocal_unit()+')</span>']);
  return items;
}
function momentum_switch(action,m,frame) {
  return '<div class="momentum-switch">'+switches(action,momentum_bases(m,frame.current),frame.basis)+'</div>';
}
function edit_momentum(frame,q,values,offset) {
  const display=frame.show(q);
  for (const [key,x] of Object.entries(values)) display[Number(key.split('.').pop())-offset]=x;
  const h=frame.read(display);
  ensure(Model.triple(h),'Enter finite momentum components.');
  return h;
}
function supercellRows(d,rows,frame) {
  const waves=!!frame,cols=(waves?momentum_headers(frame,'k'):[...'abc']).slice(0,d);
  const fields=rows.map((row,i)=>{
    const symbol=waves?bold('k')+(rows.length>1?'_{'+(i+1)+'}':''):bold('abc'[i])+"'";
    const path=waves?(i?'draft.extra.'+(i-1):'draft.vector'):'draft.matrix.'+i;
    const label=waves?'Ordering vector '+(i+1):'New '+'abc'[i];
    const v=waves?frame.show(row):row;
    const inputs=v.slice(0,d).map((x,j)=>num(path+'.'+j,x,label+' · '+cols[j])).join('');
    const action=waves?(i?tool('removeWave:'+(i-1),'trash','Remove ordering vector '+(i+1)):
      tool('addWave','plus','Add ordering vector')):'';
    return '<div class="vector">'+tex(symbol)+inputs+action+'</div>';
  }).join('');
  return '<div class="supercell-grid'+(waves?' waves':'')+'" style="--dim:'+d+'">'+axisLabels(cols)+fields+'</div>';
}
// In GLC the plane seeds an explicit, commensurate magnetic cell. It is
// never a constraint on later site edits or a rotating-frame Hamiltonian.
const spin_planes={XY:[0,0,1],YZ:[1,0,0],ZX:[0,1,0]};
function plane_controls() {
  const custom=draft.plane==='custom';
  const normal=custom?'Signed normal':'Normal '+tex('+'+'xyz'[draft.axis.indexOf(1)]);
  const choices=[['XY','XY'],['YZ','YZ'],['ZX','ZX'],['custom','Custom']];
  return '<div class="row spin-plane"><b>Spin plane</b><span class="muted">'+normal+'</span></div>'+
    switches('spin_plane',choices,draft.plane)+(custom?axisLabels()+vector('draft.axis',draft.axis,'u'):'')+
    '<p class="hint">Right-hand rotation by '+tex('2\\pi\\,\\mathbf{k}\\cdot\\mathbf{T}')+
    ' about the Cartesian normal. The component along it stays fixed.</p>';
}
function spin_inspector(shape,base) {
  const sites=draft.preview.sites;
  const count=base.sites.length;
  draft.inspected=Math.min(draft.inspected??count,sites.length-1);
  const index=draft.inspected,copy=Math.floor(index/count),s=sites[index];
  const angle=shape.phases[copy][0]*360;
  const normal=unit(draft.axis);
  const parallel=display_sites(base).every(site=>Math.abs(dot(unit(site.order),normal))>1-1e-12);
  return '<div class="spin-inspector"><div class="row"><b>Spin preview</b><div class="inline">'+
    tool('inspect_spin:-1','left','Previous spin')+'<span>'+(index+1)+' / '+sites.length+'</span>'+
    tool('inspect_spin:1','right','Next spin')+'</div></div>'+
    '<div class="row"><span>'+esc(s.name)+'</span>'+math_coord(shape.reps[copy],'T')+
    tex('\\phi = '+angle_label(angle))+'</div>'+
    '<div class="row"><span>Cartesian</span>'+math_coord(unit(display_sites(draft.preview)[index].order).map(rounded_decimal),'n')+'</div>'+
    (parallel?'<p class="hint">All spins are parallel to the normal. Choose another plane to see a rotation.</p>':'')+
    (!hasDirections()?'<p class="hint">These directions are stored in the model. The current calculation does not use them.</p>':'')+'</div>';
}
function open_supercell(editing) {
  const previous=editing?Supercell.previous(model):null;
  const step=previous?.step;
  const matrix=clone(previous?.rows||[[2,0,0],[0,1,0],[0,0,1]]);
  const diagonal=Supercell.diagonal(matrix);
  const axis=clone(step?.axis||spin_planes.ZX);
  const plane=Object.keys(spin_planes).find(key=>axis.every((v,i)=>v===spin_planes[key][i]))??'custom';
  const method=step?.q?'vector':diagonal&&step?.method!=='matrix'?'repeat':'matrix';
  tab='lattice';
  draft={mode:'supercell',method,previous,matrix,
    repeat:!previous?[1,1,1]:diagonal?matrix.map((row,i)=>row[i]):[2,1,1],
    vector:clone(step?.q?.[0]||[.5,0,0]),extra:clone(step?.q?.slice(1)||[]),
    axis,plane,wave_basis:step?.basis||(step?.q&&model.symmetry?'conventional':'primitive'),
    open:model.cell.open?.slice()||Array(model.cell.dimension).fill(false)};
  $('panel').scrollTop=0;render();view.fit();
}
function finish_supercell(next,rows) {
  const before=draft.previous;
  if (before) {
    const inverse=Model.transpose(Model.reciprocal({vectors:before.rows}));
    rows=JSON.stringify(rows)===JSON.stringify(before.rows)?Model.identity:Symmetry.product(rows,inverse);
  }
  const nextPlan=Supercell.change_plan(model,next,plan,rows);
  draft=null;site=group=0;
  replace(next,false,nextPlan);view.fit();
}
function supercellPanel() {
  const previous=draft.previous,base=previous?.parent||model;
  const d=model.cell.dimension,repeat=draft.method==='repeat',waves=draft.method==='vector';
  const options=[['repeat','Repeats'],['vector','Ordering vector']];
  if (d>1) options.push(['matrix','Matrix']);
  const method=switches('cellMethod',options,draft.method);
  const values=waves?[draft.vector,...draft.extra]:draft[draft.method];
  const single=waves&&values.length===1;
  const frame=waves&&Coordinates.reciprocal(base,draft.wave_basis);
  const controls=(repeat?'':supercellRows(d,waves?values:values.slice(0,d),frame))+edge_controls(draft.open,d,repeat);
  const basis=previous?'parent':'current';
  const hint=repeat?(previous?'Set every repeat to 1 to return to the parent cell.':
    'Leave repeats at 1 to change only the open edges.'):
    !waves?'Enter the new translations as integer rows in the '+basis+' lattice basis.':
    !single?'Use the smallest common cell. Spin directions are copied for you to edit.':
    frame.basis==='primitive'?'Enter '+tex(bold('k'))+' in '+basis+' cell reciprocal units. Fractions work.':
    frame.current+' '+math_coord(values[0].slice(0,d),'k')+' r.l.u.';
  let description='',preview='';
  draft.preview=null;
  draft.inspectable=false;
  try {
    const shape=Supercell.geometry(base,draft.method,values);
    const n=shape.reps.length,seed=single?draft.axis:null,identity=Supercell.identity_step(shape.rows);
    draft.rows=shape.rows;
    const same=previous&&JSON.stringify(shape.rows)===JSON.stringify(previous.rows)&&
      (!shape.q&&!previous.step.q||shape.q&&shape.q.length===previous.step.q?.length&&
        shape.q.every((v,i)=>norm(sub(v,previous.step.q[i]))<=32*Number.EPSILON*Math.max(1,norm(v))));
    const keep=same&&(!single||!draft.reseed);
    if (keep) {
      draft.preview=clone(model);
      const step=Supercell.step_of(draft.preview);
      if (waves&&draft.wave_basis!==(step.basis??(model.symmetry?'conventional':'primitive'))) step.basis=draft.wave_basis;
      if (!waves&&draft.method!==step.method) step.method=draft.method;
    }
    else draft.preview=Supercell.resize(model,previous,shape,draft.method,seed,frame?.basis);
    if (draft.open.some(Boolean)) draft.preview.cell.open=draft.open.slice();
    else delete draft.preview.cell.open;
    const id=starterId();
    if (id&&!previous&&!identity) {
      draft.preview.name=Model.lattices[id][0]+' supercell';
      Supercell.step_of(draft.preview).rename={from:base.name,to:draft.preview.name};
    }
    if (single&&!keep&&!identity) {
      draft.inspectable=n>2;
      description=draft.inspectable?plane_controls()+spin_inspector(shape,base):
        '<p class="hint">Reverse the spins in the translated cell.</p>';
    }
    if (same&&single) description=field('Spin directions',switches('reseed',
      [['keep','Keep'],['seed','Regenerate']],keep?'keep':'seed'))+description;
    if (previous&&!keep&&!identity) {
      const resizing=Supercell.matching_repeats(previous,shape);
      description+='<p class="hint">'+(resizing?'Retained cells keep their spins and fields.':
        'Rebuilds from the first copy’s spins and fields.')+'</p>';
    }
    const count=draft.preview.sites.length;
    const vectors=shape.rows.slice(0,d).map((row,i)=>'<span>'+tex(bold('abc'[i])+"' = "+tuple(row))+'</span>').join('');
    const periodic=Model.periodic_axes(draft.preview.cell);
    ensure(periodic.length,'Keep at least one periodic direction for GLC.');
    const cells=identity?(previous?'Parent cell':'Current cell'):plural(n,'cell');
    const change=previous&&count!==model.sites.length?model.sites.length+' → ':'';
    preview=block(cells+' · '+change+plural(count,'site')+' · '+bond_summary(draft.preview),
      (identity||draft.method==='matrix'?'':'<p class="hint">New translations in the '+basis+' lattice basis</p><div class="primitive">'+vectors+'</div>')+
      '<p class="hint">'+(!periodic.length?'GLC needs at least one periodic direction.':
        draft.preview.cell.open?'Periodic along '+periodic.map(i=>'abc'[i]+'′').join(', ')+' · '+periodic.length+'D grid':
        'Momentum coordinates follow the new unit cell.')+'</p>'+
      (model.symmetry&&!identity?'<p class="hint">Copies share the parent Wyckoff positions and exchange coefficients. Each spin direction is editable.</p>':''));
  } catch (err) {
    draft.preview=null;
    draft.inspectable=false;
    if (single && !norm(draft.axis)) description=plane_controls();
    preview='<p class="error">'+esc(err.message)+'</p>';
  }
  return block(previous?'Edit supercell':Supercell.step_of(model)?'Add supercell step':'Magnetic supercell',method+(waves?momentum_switch('wave_basis',base,frame):'')+
    '<p class="hint">'+hint+'</p>'+
    controls+description,previous?btn('removeSupercell','Remove','small','title="Return to the previous cell using the first copy’s spins and fields"'):'')+preview;
}
function linkTitle(l) {
  return esc(model.sites[l.a].name)+' → '+esc(model.sites[l.b].name)+' &nbsp; '+math_coord(l.shift)+
    (Model.cut_bond(model.cell,l)?' <span class="muted">· cut</span>':'');
}
function componentFields(g) {
  const {J,D,G}=Model.components(g.J,g.isotropic);
  const input=(symbol,axis,path,value)=>'<label>'+tex(component(symbol+axis))+
    num(path,value,symbol+axis+' ('+Units.energy+')')+'</label>';
  const dm=['x','y','z'].map((axis,i)=>input('D',axis,'parts.D.'+i,D[i])).join('');
  const symmetric=['xx','yy','xy','xz','yz','zz'].map((axis,i)=>input('Γ',axis,'parts.G.'+i,G[i]));
  symmetric.splice(2,0,symmetric.pop());
  return '<div class="exchange-parts">'+
    '<div class="row"><h3>Isotropic exchange</h3>'+field(tex('J'),num('parts.J',J,'Isotropic J'))+'</div>'+
    '<div class="row"><h3>Dzyaloshinskii–Moriya</h3><span class="muted">'+tex('\\mathbf{D}\\cdot(\\mathbf{S}_i\\times\\mathbf{S}_j)')+'</span></div>'+
    '<div class="component-grid">'+dm+'</div>'+
    '<div class="row"><h3>Symmetric exchange</h3></div>'+
    '<div class="component-grid">'+symmetric.join('')+'</div></div>';
}
function exchangeKind(g) {
  return Number.isFinite(g.J)?'scalar':g.editor==='parts'?'parts':'matrix';
}
let manual_local=false,manual_form='cartesian';
function manual_reference(g) {
  const links=g.links||(g.mode==='shell'?(g.shell<0?[]:available(shells[g.shell])):[g.link]);
  return links.find(l=>Model.key(l)===pickedBond?.key)||links[0];
}
function manual_view(g) {
  const link=manual_reference(g);
  const basis=g.J.flat().map((_,i)=>({tensor:Coordinates.matrix(g.J.flat().map((_,j)=>Number(i===j)))}));
  const analysis={basis,members:[{link,left:Model.identity,right:Model.identity}]};
  return Coordinates.exchange(model,analysis,g.J.flat(),manual_local&&!!link,manual_form);
}
function manual_matrix(g,prefix) {
  const link=manual_reference(g),local=manual_local&&!!link;
  const body=local||manual_form==='spherical'?SymmetryUI.manual_fields(manual_view(g),manual_form):tensor(prefix+'.J',g.J,'Exchange');
  return '<div class="row exchange-frame">'+
    (link?switches('manual_axes',[['global','Global'],['local','Local']],local?'local':'global'):'')+
    switches('manual_form',[['cartesian','Cartesian'],['spherical','Spherical']],manual_form)+'</div>'+
    (local?'<p class="hint">Reference '+linkTitle(link)+' · one shared exchange matrix</p>':'')+body;
}
function exchangeFields(g,prefix) {
  if(g.formula) return formulaFields(g,prefix);
  const kind=exchangeKind(g);
  return field('Name',textBox(prefix+'.name',g.name,'Exchange name'))+
    '<div class="exchange-kind">'+switches('kind',[['scalar','Isotropic'],['parts','Components'],['matrix','Matrix']],kind)+'</div>'+
    (kind==='scalar'?field('Coupling '+math_name(g.name),num(prefix+'.J',g.J,'Coupling')):
      kind==='parts'?componentFields(g):manual_matrix(g,prefix));
}
function usedBonds(m=model) { return new Set(m.groups.flatMap(g=>g.links.map(Model.key))); }
function available(s) {
  const used=usedBonds();
  return s.links.filter(l=>!used.has(Model.key(l)));
}
function draftPanel() {
  const {mode,shell,link}=draft;
  const items=model.sites.map((s,i)=>[i,s.name]);
  const body=mode==='shell'?
    '<div class="available-shells">'+
    (shellError?'<p class="error">'+esc(shellError)+'</p>':shells.map((s,i)=>{
      const count=available(s).length;
      return btn('shell:'+i,'Shell '+(i+1)+'<span class="info">'+distance_label(s.distance)+'</span>'+(count?plural(count,'bond'):'Assigned'),
        'line-item','aria-pressed="'+(shell===i)+'" '+(!count?'disabled':''));
    }).join('')+btn('more_shells','More shells','small'))+'</div>' :
    '<p class="hint">Pick two sites in the view, including neighbouring cells, or enter the translation below.</p>'+
    field('From',choose('draft.link.a',items,link.a,'From site'))+field('To',choose('draft.link.b',items,link.b,'To site'))+
    axisLabels('abc')+vector('draft.link.shift',link.shift,'Δ',model.cell.dimension);
  if (draft.index!=null) return block('Edit bond in '+math_name(model.groups[group].name),body);
  return free_exchange_form(body);
}
function exchangesPanel() {
  if (adding_exchange()) return exchange_section();
  if (model.symmetry) return SymmetryUI.exchanges();
  if (draft) return draftPanel();
  const list=exchange_section();
  const g=model.groups[group];
  if (!g) return list;
  return list+block('Edit '+math_name(g.name)+' <small>('+Units.energy+')</small>',exchangeFields(g,'groups.'+group),tool('deleteGroup','trash','Remove exchange'))+
    block('Bonds per cell','<p class="hint">Each offset translates the second site by whole cells along '+tex('a')+', '+tex('b')+' and '+tex('c')+'.</p>'+
    g.links.map((l,i)=>'<div class="row bond-row'+(pickedBond?.key===Model.key(l)?' picked':'')+'"><span>'+linkTitle(l)+'</span><span class="inline"><span class="muted">'+distance_label(Model.distance(model,l))+'</span>'+
    (g.links.length>1?btn('split:'+i,'Split','small','title="Move to a separate exchange"'):'')+
    tool('editLink:'+i,'edit','Edit bond')+tool('deleteLink:'+i,'trash','Remove bond')+'</span></div>').join(''),
    btn('flip','Reverse','small'))+sharedExchanges(g);
}
function modelFooter() {
  if (adding_item()) return '<div class="inline">'+tool('undo','undo','Undo',true)+tool('redo','redo','Redo',true)+'</div>'+
    btn('calculate','Plan calculation '+icon('arrow'),'primary','disabled');
  if (!draft) return '<div class="inline">'+tool('undo','undo','Undo',!historyBack.length)+tool('redo','redo','Redo',!historyNext.length)+
    '<span class="status">'+(saved?icon('check')+'Saved locally':'In memory')+'</span></div>'+btn('calculate','Plan calculation '+icon('arrow'),'primary');
  const cell=draft.mode==='supercell',cancel=cell?'cancelSupercell':'cancelGroup';
  const apply=cell?btn('applySupercell',draft.previous?'Update supercell':'Apply supercell','primary',draft.preview?'':'disabled'):
    btn('applyLink','Apply bond','primary');
  return '<span class="inline draft-label">'+icon('edit')+'Draft</span><div class="inline draft-actions">'+btn(cancel,'Cancel')+apply+'</div>';
}
function showModel(reset=false) {
  $('panel').inert=false;
  const items=[['lattice','cube'],['sites','sites'],['exchanges','bond']];
  patch($('tabs'),items.map(([k,id])=>btn('tab:'+k,icon(id)+titleCase(k),'','aria-pressed="'+(tab===k)+'"')).join(''));
  // Build the preview first so its validation determines the available action.
  patch($('panel'),({lattice:latticePanel,sites:sitesPanel,exchanges:exchangesPanel})[tab]());
  patch($('foot'),modelFooter());
  const show=!(adding_item()&&draft.show===false);
  const displayed=show&&draft?.preview||model;
  $('field-toggle').hidden=!displayed.sites.some(s=>norm(s.field)>0);
  $('title').innerHTML=math_title(displayed.name,displayed);
  const select={};
  select.show_cuts=tab==='lattice'||!!draft?.preview;
  if (tab==='sites' && !draft) select.site=site;
  if (draft?.mode==='site'&&draft.preview) select.site=model.sites.length;
  if (tab==='exchanges'||adding_exchange()) {
    if (!draft) {
      select.group=group;
      if (pickedBond) {select.inspected=pickedBond.key;select.origin=pickedBond.origin;}
    }
    else if (draft.mode==='orbit') select.preview=draft.analysis.members.map(m=>m.link);
    else if (draft.mode==='shell') select.preview=draft.shell>=0 ? available(shells[draft.shell]) : [];
    else {
      select.first=first;
      if (!first && draft.link.shift.every(Number.isSafeInteger)) select.preview=[draft.link];
    }
  }
  const hint=$('hint');
  if (model.symmetry) SymmetryUI.selection(select);
  else if (tab==='exchanges'&&manual_local) {
    const target=draft||model.groups[group];
    const ref=target?.J&&exchangeKind(target)==='matrix'&&manual_reference(target);
    if (ref) select.local_axes=[ref.a,ref.b];
  }
  if(!show) {
    delete select.site; delete select.orbit; delete select.preview;
    delete select.inspected; delete select.local_axes;
  }
  if (draft?.inspectable) {delete select.orbit;select.site=draft.inspected;}
  const preview_cell=draft?.mode==='supercell'&&draft.preview;
  const picking=draft?.mode==='link'&&(!adding_item()||first);
  hint.hidden=!(preview_cell||picking);
  if (!hint.hidden) hint.textContent=draft?.inspectable?'Select a site to inspect its spin':preview_cell?'Magnetic supercell · preview':
    first?'Pick the second site':'Pick two sites or enter the cell offset';
  drawModel(displayed,select,reset);
  $('repeat').value=view.options.repeat;
}
function render(reset=false) {
  const editing=workspace==='model',results=workspace==='results';
  document.body.dataset.workspace=workspace;
  $('editor-space').hidden=results;
  $('results-space').hidden=!results;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash==='#'+workspace) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  $('tip').hidden=true;
  $('rename').hidden=!editing;
  $('order-tools').hidden=!editing||!!draft;
  $('units-button').hidden=false;
  if (results) {
    StudioSheet.sync();
    return resultsViewer.render().catch(showError);
  }
  if(editing) {
    $('panel').querySelectorAll('.field-error').forEach(el=>el.remove());
    message();
    showModel(reset);
    showReference();
    restore_inputs();
  } else {
    $('hint').hidden=true;
    calculation.render();
    redrawPreview();
  }
  bond_editor.sync();
  StudioSheet.sync();
  requestAnimationFrame(panelScroll);
}

function panelScroll() {
  const panel=$('panel'),aside=panel.parentElement;
  const more=panel.scrollHeight>panel.clientHeight+panel.scrollTop+2;
  const energy=more && panel.querySelector('[data-set="lo"]')?.closest('.block');
  aside.classList.toggle('more',more);
  aside.classList.toggle('above',panel.scrollTop>2);
  aside.classList.toggle('energy-below',!!energy && energy.getBoundingClientRect().top+40>panel.getBoundingClientRect().bottom);
}
$('panel').addEventListener('scroll',panelScroll,{passive:true});
$('panel').addEventListener('toggle',panelScroll,true);
new ResizeObserver(panelScroll).observe($('panel'));

function canLeaveDraft() {
  return !draft || adding_item() || confirm('Discard this draft and switch views?');
}
function goTab(name) {
  pending.clear();
  if (draft?.preview) view.fit();
  tab=name;draft=first=pickedBond=null;SymmetryUI.resetSelection();render();StudioSheet.reveal();$('panel').scrollTop=0;
}
function selectSite(i,direction=false) {
  site=i;goTab('sites');
  const row=$('panel').querySelector('.site-row[aria-current=true],.generated-sites [aria-pressed=true]');
  if (row && row.parentElement.scrollHeight>row.parentElement.clientHeight) {
    const table=row.parentElement;
    table.scrollTop+=row.getBoundingClientRect().top-table.getBoundingClientRect().top-table.clientHeight/2;
  }
  const input=$('direction')?.querySelector('input');
  if (direction) input?.select();
  if (direction) input?.scrollIntoView({block:'nearest'});
}
function selectGroup(i) {group=i;goTab('exchanges');}
function nextName() {
  let i=1;
  while (model.groups.some(g=>g.name==='J'+i)) i++;
  return 'J'+i;
}
function pick(hit) {
  if (workspace!=='model') return;

  if (draft?.inspectable&&hit?.n) {
    draft.inspected=hit.n.i;
    return render();
  }
  if (draft?.mode==='orbit' && hit?.rod) {
    const members=draft.analysis.members;
    return SymmetryUI.inspect(members.findIndex(m=>Model.key(m.link)===Model.key(hit.rod.link)));
  }
  if (draft?.mode==='link' && hit?.n) {
    if (!first) first=hit.n;
    else {
      draft.link={a:first.i,b:hit.n.i,shift:sub(hit.n.t,first.t)};
      first=null;
    }
    render();return;
  }
  if (draft) return;
  if (hit?.n) {
    selectSite(hit.n.i,hit.spin);
    if (hit.label) $('panel').querySelector('[data-set="sites.'+site+'.name"]')?.select();
    if (hit.axis!=null && $('local-axes')) {
      $('local-axes').open=true;$('local-axes').scrollIntoView({block:'nearest'});
    }
    if (hit.field) {
      const input=$('panel').querySelector('[data-set="sites.'+site+'.field.0"]');
      input?.select();input?.scrollIntoView({block:'nearest'});
    }
  }
  else if (hit?.rod) {
    const {index,link,a}=hit.rod;
    selectGroup(index);
    if(model.symmetry) SymmetryUI.inspect(model.groups[index].links.findIndex(l=>Model.key(l)===Model.key(link)));
    else {
      pickedBond={key:Model.key(link),origin:a.id};
      render();
      $('panel').querySelector('.bond-row.picked')?.scrollIntoView({block:'nearest'});
    }
  }
}
function hover(hit,p) {
  const tip=$('tip');
  tip.hidden=!hit;
  if (!hit) return;
  if (hit.n) {
    const s=(draft?.show!==false&&draft?.preview||model).sites[hit.n.i];
    if (!s) {tip.hidden=true;return;}
    tip.innerHTML=esc(s.name)+' · '+(hit.field?field_label(s.field):
      hit.axis!=null?tex('\\hat{'+bold('xyz'[hit.axis])+'} = '+tuple(Model.site_axes(s)[hit.axis])):
      math_coord(add(s.position,hit.n.t)));
  } else {
    const displayed=draft?.preview||model,g=displayed.groups[hit.rod.index];
    const {a,b,shift}=hit.rod.link;
    if (!displayed.sites[a]||!displayed.sites[b]) {tip.hidden=true;return;}
    tip.innerHTML=(draft&&!first&&!draft.preview?'Preview':math_name(g?.name||''))+' · '+
      esc(displayed.sites[a].name)+' → '+esc(displayed.sites[b].name)+' '+math_coord(shift);
  }
  tip.style.left=Math.max(0,Math.min(p[0]+13,$('scene').clientWidth-tip.offsetWidth-4))+'px';
  tip.style.top=Math.max(0,p[1]-37)+'px';
}
function handleAction(action) {
  const [act,k]=action.split(':'),i=Number(k);
  const g=model.groups[group];
  if (act==='resetCell') for (const key of ['cell.vectors','symmetry.params','units']) pending.delete(key);
  if (act==='wave_basis'&&[...pending.keys()].some(g=>/^draft\.(vector|extra)/.test(g))) return guard_inputs();
  if (act==='coords'&&pending.has('position')) return guard_inputs();
  if (act==='resetField') pending.delete('sites.'+site+'.field');
  if (act==='manual_axes'||act==='manual_form') {
    if (act==='manual_axes') manual_local=k==='local';else manual_form=k;
    return render();
  }
  if (workspace!=='model') return;
  if (glcAction(act,k)||changeCoupling(act,i)) return;
  if (act==='close_add') return close_addition();
  if (act==='commit_site'&&draft?.preview) {
    const trial=draft.preview;
    site=model.sites.length;draft=null;replace(trial);view.fit();return;
  }
  if (act==='addGroup') load_shells();
  if (act==='more_shells') {
    const next=Model.findShells(Symmetry.parent(model),shells.length*2);
    if (model.symmetry) draft.options=Symmetry.available(model,next);
    shells=next;
    return render();
  }
  if (act==='constraint' || model.symmetry && SymmetryUI.actions.includes(act)) return SymmetryUI.action(act,k);
  switch (act) {
    case 'ion_axes':local_anisotropy=k==='local';return render();
    case 'add_ion':
    case 'delete_ion':return edit(m=>{
      const s=m.sites[site],target=m.symmetry?m.symmetry.orbits[s.orbit]:s;
      if (act==='delete_ion') delete target.anisotropy;
      else target.anisotropy=m.symmetry?Symmetry.single_ion(m,s.orbit).basis.map(()=>0):Model.identity.map(row=>row.map(()=>0));
    });
    case 'resetCell':return edit(Model.resetCell,true);
    case 'tab':
      if (draft && (tab===k || !canLeaveDraft())) return;
      goTab(k);
      return;
    case 'cancelSupercell':return goTab('lattice');
    case 'undo': case 'redo': return undoRedo(act==='undo');
    case 'site':return selectSite(i);
    case 'place':site=i;render();return placeSite(i);
    case 'group':return selectGroup(i);
    case 'coords':coordinateMode=k;return render();
    case 'calculate': ensure(model.sites.length,'Add a site before planning a calculation.');location.hash='calculation';return;
    case 'dim': {
      if (i===model.cell.dimension) return;
      if (starterId()) return startModel(Model.presets[i][0],model.spin);
      const next=clone(model);
      const {cell}=next;
      cell.dimension=i;
      if (cell.open) cell.open=Array.from({length:i},(_,k)=>!!model.cell.open[k]);
      delete cell.preset;
      cell.vectors=cell.vectors.map((row,j)=>j>=i?[...Model.identity[j]]:row.map((v,l)=>l>=i?0:v));
      try { Model.reciprocal(cell); } catch { cell.vectors=clone(Model.identity); }
      if (next.groups.some(g=>g.links.some(l=>l.shift.slice(i).some(Boolean)))) {
        for (const g of next.groups) g.links=g.links.filter(l=>!l.shift.slice(i).some(Boolean));
        next.groups=next.groups.filter(g=>g.links.length);
      }
      try {Model.validate(next);}
      catch (e) {
        if (!next.sites.length) throw e;
        message(e.message+' Start with a blank cell under Examples to choose another dimension.');return;
      }
      return replace(next,true,defaultPlan());
    }
    case 'addSite': {
      let n=model.sites.length;
      const s=Model.site(n,[0,0,0]);
      if (model.spin_axes) s.frame=clone(model.spin_axes);
      if (model.sites.length&&!Model.local_fields(model)) s.field=[...model.sites[0].field];
      while (model.sites.some(r=>r.name===s.name)) s.name=Model.site(++n,[]).name;
      for (let d=1;;d++) {
        s.position=[d===1?0:1/d,0,0];
        if (model.sites.every(r=>norm(cartesian(model.cell,sub(s.position,r.position).map((x,i)=>i<model.cell.dimension?x-Math.round(x):x)))>1e-8)) break;
        ensure(d<=model.sites.length,'No free position found. Check the lattice spacing.');
      }
      draft={mode:'site',site:s};return open_addition();
    }
    case 'deleteSite': {
      const index=i;
      site=Math.max(0,site-(index<=site?1:0));
      return edit(m=>{
        m.sites.splice(index,1);
        for (const g of m.groups) {
          g.links=g.links.filter(l=>l.a!==index&&l.b!==index);
          for (const l of g.links) {if (l.a>index) l.a--;if(l.b>index) l.b--;}
        }
        m.groups=m.groups.filter(g=>g.links.length);
        group=0;
      },true);
    }
    case 'field_scope':
      if ((k==='local')===Model.local_fields(model)) return;
      return edit(m=>{
        if (k==='local') m.local_fields=true;
        else {
          delete m.local_fields;
          for (const s of m.sites) s.field=[...m.sites[site].field];
        }
      });
    case 'order_axes':
      if (pending.has('local_order')||pending.has('sites.'+site+'.order')) return guard_inputs();
      local_order=k==='local';return render();
    case 'view_axes':return view.orient(Model.site_axes(model.sites[site]).reduce(add));
    case 'auto_axes':pending.delete('triad');return edit(m=>set_axes(m,null));
    case 'flip_axes':return edit(m=>{
      const s=m.sites[site],first=m.symmetry?m.sites.find(t=>t.orbit===s.orbit):s;
      const [x,y,z]=Model.site_axes(first);
      set_axes(m,[x,mul(y,-1),mul(z,-1)]);
    });
    case 'resetField':return edit(m=>Model.set_field(m,site,[0,0,0]));
    case 'supercell':return open_supercell(false);
    case 'editSupercell':return open_supercell(true);
    case 'removeSupercell':return finish_supercell(draft.previous.parent,Model.identity);
    case 'spin_plane':
      pending.delete('draft.axis');
      if (draft.plane==='custom') draft.custom_axis=draft.axis.slice();
      draft.axis=(spin_planes[k]||draft.custom_axis||draft.axis).slice();
      draft.plane=k;
      return render();
    case 'inspect_spin': {
      const n=draft.preview.sites.length;
      draft.inspected=(draft.inspected+i+n)%n;
      return render();
    }
    case 'reseed':draft.reseed=k==='seed';render();view.fit();return;
    case 'cellMethod':draft.method=k;render();view.fit();return;
    case 'wave_basis':
      draft.wave_basis=k;
      return render();
    case 'addWave':
      draft.extra.push([0,0,0]);render();view.fit();
      $('panel').querySelector('[data-set="draft.extra.'+(draft.extra.length-1)+'.0"]').select();return;
    case 'removeWave':
      pending.delete('draft.extra.'+i);
      for (let j=i+1;j<draft.extra.length;j++) {
        const key='draft.extra.'+j,entry=pending.get(key);
        if (!entry) continue;
        const next='draft.extra.'+(j-1);
        entry.fields=Object.fromEntries(Object.entries(entry.fields).map(([path,x])=>[path.replace(key,next),x]));
        pending.delete(key);pending.set(next,entry);
      }
      draft.extra.splice(i,1);render();view.fit();return;
    case 'applySupercell':return finish_supercell(draft.preview,draft.rows);
    case 'reverseSite':return edit(m=>m.sites[i].order=mul(m.sites[i].order,-1));
    case 'addGroup': {
      ensure(model.sites.length,'Add at least one basis site first.');
      const shell=shells.findIndex(s=>available(s).length);
      draft={name:nextName(),J:1,mode:shell<0?'link':'shell',shell,link:{a:0,b:model.sites.length>1?1:0,shift:[model.sites.length>1?0:1,0,0]}};
      return open_addition();
    }
    case 'cancelGroup':return goTab('exchanges');
    case 'editLink':
      draft={index:i,mode:'link',link:clone(g.links[i])};
      $('panel').scrollTop=0;return render();
    case 'applyLink': {
      const next=clone(model);
      next.groups[group].links[draft.index]=draft.link;
      Model.validate(next);
      draft=first=null;
      return replace(next);
    }
    case 'mode':draft.mode=k;first=null;return render();
    case 'shell':draft.shell=i;return render();
    case 'kind': {
      if (exchangeKind(draft||g)===k) return;
      function convert(target) {
        if (k==='scalar') {
          target.J=Model.components(target.J,target.isotropic).J;
          delete target.isotropic;
        } else target.J=Model.matrix(target.J);
        if (k==='parts') target.editor='parts';
        else delete target.editor;
      }
      if (draft) {convert(draft);return render();}
      return edit(m=>convert(m.groups[group]));
    }
    case 'commitGroup': {
      const links=draft.mode==='link'?[draft.link]:available(shells[draft.shell]);
      const next=clone(model);
      next.groups.push({name:draft.name,J:draft.J,isotropic:draft.isotropic,editor:draft.editor,links});
      Model.validate(next);
      draft=first=null;group=next.groups.length-1;return replace(next);
    }
    case 'deleteGroup':case 'deleteLink': {
      const old=group;
      if (act==='deleteGroup' || g.links.length===1) {
        group=Math.max(0,old-1);
        return edit(m=>m.groups.splice(old,1));
      }
      return edit(m=>m.groups[group].links.splice(i,1));
    }
    case 'split': {
      const next=clone(model);
      next.groups.push({...clone(g),name:nextName(),links:next.groups[group].links.splice(i,1)});
      group=next.groups.length-1;return replace(next);
    }
    case 'flip':return edit(m=>{
      const h=m.groups[group];h.links=h.links.map(Model.flip);
      if (!Number.isFinite(g.J)) h.J=Model.transpose(g.J);
      if(h.formula) {
        h.formula.constant=Model.transpose(h.formula.constant);
        for(const t of h.formula.terms) t.matrix=Model.transpose(t.matrix);
      }
    });
  }
}
function inputChanged(el,values) {
  const [[path,value]]=Object.entries(values);
  if (workspace!=='model'||glcInput(path,value,values)) return;
  if (/^parameters\.\d+\.name$/.test(path)) return renameParameter(+path.split('.')[1],value);
  if (path==='preset') {
    if (value) return startModel(value,model.spin);
    el.value=Model.preset(model);
    return;
  }
  if (path.startsWith('triad.')) return edit(m=>{
    const s=m.sites[site],first=m.symmetry?m.sites.find(t=>t.orbit===s.orbit):s;
    const state={triad:clone(Model.site_axes(first))};
    for (const [key,v] of Object.entries(values)) setValue(state,key,v);
    set_axes(m,Model.make_axes(state.triad[0],state.triad[2]));
  });
  if (path.startsWith('local_order.')) return edit(m=>{
    const A=Coordinates.spin(m,site),state={local_order:Coordinates.apply(A,m.sites[site].order)};
    for (const [key,v] of Object.entries(values)) setValue(state,key,v);
    m.sites[site].order=Coordinates.apply(Model.transpose(A),state.local_order);
  });
  if (/^sites\.\d+\.field\./.test(path)) return edit(m=>{
    const i=+path.split('.')[1],v=[...m.sites[i].field];
    for (const [key,x] of Object.entries(values)) v[+key.split('.').pop()]=x*Model.tesla_to_mev;
    Model.set_field(m,i,v);
  });
  if (path.startsWith('anisotropy.')) return edit(m=>Coordinates.set_anisotropy(m,site,local_anisotropy,path.split('.')[1],value));
  if (path.startsWith('recovery.')) return;
  if (model.symmetry && SymmetryUI.change(path,value)) return;
  if (path.startsWith('manual_coord.')) {
    const target=draft||model.groups[group],view=manual_view(target);
    const next=Coordinates.matrix(Coordinates.update(target.J.flat(),view.items[+path.split('.')[1]],value));
    if (draft) {draft.J=next;return render();}
    return edit(m=>m.groups[group].J=next);
  }
  if (path.startsWith('parts.')) {
    const target=draft||model.groups[group],parts=Model.components(target.J,target.isotropic);
    setValue(parts,path.slice(6),value);
    const update={J:Model.compose(parts),isotropic:parts.J};
    if (draft) {Object.assign(draft,update);return render();}
    return edit(m=>Object.assign(m.groups[group],update));
  }
  if (/^draft\.(vector|extra)\./.test(path)) {
    const i=path.startsWith('draft.extra.')?Number(path.split('.')[2]):-1;
    const v=edit_momentum(Coordinates.reciprocal(draft.previous?.parent||model,draft.wave_basis),i<0?draft.vector:draft.extra[i],values,0);
    if (i<0) draft.vector=v;else draft.extra[i]=v;
    render();view.fit();return;
  }
  if (path.startsWith('draft.coords.')) {
    const cart=tab==='sites'&&coordinateMode==='cartesian',s=draft.site;
    const point=cart?cartesian(model.cell,s.position):[...s.position];
    for (const [k,v] of Object.entries(values)) point[Number(k.split('.').at(-1))]=v;
    s.position=cart?fractional(model.cell,point):point;
    render();view.fit();return;
  }
  if (path.startsWith('draft.')) {
    if (path.startsWith('draft.link.')) first=null;
    for (const [key,v] of Object.entries(values)) setValue(draft,key.slice(6),el.tagName==='SELECT'?Number(v):v);
    render();
    if (draft.mode==='wyckoff'||draft.mode==='supercell') view.fit();
    return;
  }
  edit(next=>{
    if (path.startsWith('cell.')) next.cell.preset=Model.preset(model);
    if (path.startsWith('position.')) {
      const frac=tab!=='sites'||coordinateMode==='fractional';
      const points=new Map();
      for (const [key,v] of Object.entries(values)) {
        const [,i,k]=key.split('.'),s=next.sites[i];
        if (!points.has(i)) points.set(i,frac?s.position:cartesian(next.cell,s.position));
        points.get(i)[k]=v;
      }
      for (const [i,p] of points) next.sites[i].position=frac?p:fractional(next.cell,p);
    } else for (const [key,v] of Object.entries(values)) setValue(next,key,v);
  },/^(cell|position|symmetry\.(params|orbits))\./.test(path));
}
function read_direction(text,el) {
  const ratio=text.trim().replace(/^\[(.*)\]$|^\((.*,.*)\)$/,'$1$2').trim();
  const parts=ratio.includes(',')?ratio.split(','):ratio.split(/\s+/);
  const row=el.closest('.path-row');
  if (row && parts.length!==row.querySelectorAll('input.num').length && parts.length!==3) return;
  if (!row && parts.length!==3&&!(el.closest('.supercell-grid')&&parts.length===model.cell.dimension)) return;
  const v=parts.map(readNumber);
  if (v.every(Number.isFinite)) return v;
}
// Keep incomplete text separate from the valid model, plan and result.
// Connected fields can pass through a singular or empty intermediate state.
const pending=new Map();
function input_group(path) {
  if (!path) return;
  if (/^(triad|local_order|constraintAxis)\./.test(path)) return path.split('.')[0];
  if (path.startsWith('domains.axis.')) return 'domains.axis';
  if (/^path\.\d+\.[123]$/.test(path)) return path.slice(0,-2);
  if (/^plane\.(origin|u|v)\./.test(path)) return 'plane.axes';
  if (/^cell\.vectors\./.test(path)) return 'cell.vectors';
  if (/^symmetry\.params\./.test(path)) return 'symmetry.params';
  if (/^symmetry\.orbits\.\d+\.xyz\./.test(path)) return 'wyckoff';
  if (/^position\./.test(path)) return 'position';
  if (/^sites\.\d+\.name$/.test(path)) return 'names';
  if (/^sites\.\d+\.(order|field|frame)\./.test(path)) return path.split('.').slice(0,3).join('.');
  if (/^groups\.\d+\.J\./.test(path)) return path.split('.').slice(0,3).join('.');
  if (/^draft\.(repeat|vector|extra|matrix|axis|link\.shift)\./.test(path)) return path.slice(0,-2);
  if (path==='lo'||path==='hi') return 'energy';
  return path.replace(/([._])(min|max)(2?)$/,'$1range$3');
}
function guard_inputs() {
  const error=[...pending.values()].find(p=>p.error)?.error;
  for (const button of document.querySelectorAll('button[data-edit-blocked]')) {
    button.disabled=false;delete button.dataset.editBlocked;
  }
  if (!error) return;
  for (const act of ['run','calculate','find_minimum','applySupercell','commit_site','commitOrbit','commitGroup','applyLink']) {
    const button=document.querySelector('[data-act="'+act+'"]');
    if (button&&!button.disabled) {button.dataset.editBlocked='';button.disabled=true;}
  }
}
function restore_inputs() {
  if (!pending.size) return;
  const visible=new Set();
  for (const el of document.querySelectorAll('input[data-set]')) {
    const path=el.dataset.set,group=input_group(path),entry=pending.get(group);
    if (!entry || !Object.hasOwn(entry.fields,path)) continue;
    visible.add(group);
    if (el.value!==entry.fields[path]) el.value=entry.fields[path];
    if (entry.error&&!entry.finished) mark_invalid(el,entry.error);
  }
  for (const [group,entry] of pending) {
    if (!visible.has(group)) pending.delete(group);
    else if (entry.error && entry.finished) field_error(Object.keys(entry.fields),entry.error,group);
  }
  guard_inputs();
}
function read_inputs(entry) {
  const values={};
  for (const [path,text] of Object.entries(entry.fields)) {
    if (!entry.numeric) {values[path]=text.trim();continue;}
    const value=readNumber(text);
    ensure(Number.isFinite(value),'Enter a number, fraction or expression.');
    values[path]=value/input_factor(path);
  }
  return values;
}
function stage_input(el) {
  const path=el.dataset.set,group=input_group(path);
  const entry=pending.get(group)??{fields:{},numeric:el.classList.contains('num')};
  if (entry.error) {
    for (const input of document.querySelectorAll('input[aria-invalid]'))
      if (input_group(input.dataset.set)===group) clear_invalid(input);
    for (const hint of document.querySelectorAll('.field-error')) if (hint.dataset.group===group) hint.remove();
    delete entry.error;delete entry.finished;
    guard_inputs();
  }
  if (el.value===el.defaultValue) delete entry.fields[path];
  else entry.fields[path]=el.value;
  if (Object.keys(entry.fields).length) pending.set(group,entry);
  else pending.delete(group);
  // A quick check can colour the draft without touching the DOM tree, the
  // saved plan, or the preview. In particular, never replace a focused input.
  if (group==='symmetry.params') {
    try {SymmetryUI.preview_cell(read_inputs(entry));}
    catch (err) {
      for (const output of $('panel').querySelectorAll('[data-primitive]')) output.value='—';
      entry.error=err;mark_invalid(el,err);guard_inputs();
    }
  }
}
function commit_inputs(el) {
  const group=input_group(el.dataset.set),entry=pending.get(group);
  if (!entry) return;
  pending.delete(group);
  try {inputChanged(el,read_inputs(entry));}
  catch (error) {
    entry.error=error;entry.finished=true;pending.set(group,entry);
    field_error(Object.keys(entry.fields),error,group);
    guard_inputs();
  }
}
document.addEventListener('input',e=>{
  if (workspace==='model'&&e.target.matches('input[data-set]')) stage_input(e.target);
});
document.addEventListener('focusout',e=>{
  const el=e.target;
  if (workspace!=='model'||!el.matches('input[data-set]')||!el.isConnected) return;
  const group=input_group(el.dataset.set);
  if (el.matches('.num') && el.closest('.vector,.repeat-grid,.path-row') && pending.get(group)?.fields[el.dataset.set]) {
    const vector=read_direction(el.value,el);
    if (vector) fill_vector(el,vector);
  }
  if (group===input_group(e.relatedTarget?.dataset?.set)) return;
  commit_inputs(el);
});
function fill_vector(el,values) {
  if (el.closest('.sym-cell')) return false;
  const row=el.closest('.vector,.repeat-grid,.path-row');
  const inputs=[...row.querySelectorAll('input.num[data-set]')];
  if (row.matches('.path-row') && values.length===3 && inputs.length<3) {
    const axes=inputs.map(x=>Number(x.dataset.set.split('.').pop())-1);
    if (values.some((x,i)=>!axes.includes(i)&&x!==0)) return false;
    values=axes.map(i=>values[i]);
  }
  if (el.closest('.supercell-grid')&&values.slice(inputs.length).some(Boolean)) return false;
  if (inputs.some((input,i)=>input.disabled&&values[i]!==0)) return false;
  inputs.forEach((input,i)=>{
    if (!input.disabled) {input.value=String(values[i]);stage_input(input);}
  });
  return true;
}
$('panel').addEventListener('paste',e=>{
  if (workspace!=='model'||!e.target.matches('.num')||!e.target.closest('.vector,.repeat-grid,.path-row')) return;
  const values=read_direction(e.clipboardData.getData('text'),e.target);
  if (!values||!fill_vector(e.target,values)) return;
  e.preventDefault();
  commit_inputs(e.target);
});
$('panel').addEventListener('focusin',e=>{
  if (workspace!=='model') return;
  const row=e.target.closest('[data-site]');
  if (row && tab==='sites' && site!==+row.dataset.site) {
    site=+row.dataset.site;render();
  }
  if (row && e.target.tagName==='INPUT') e.target.select();
});
$('panel').onclick=e=>{
  if (workspace!=='model') return;
  const row=e.target.closest('[data-site]');
  if (row && !e.target.closest('button,input')) selectSite(+row.dataset.site);
};
$('panel').onchange=e=>{
  const el=e.target;
  if (workspace!=='model') return;
  if (el.hasAttribute('data-boundary')&&draft?.mode==='supercell') {
    draft.open[Number(el.dataset.boundary)]=el.checked;render();view.fit();return;
  }
  if (el.tagName!=='SELECT'||!el.dataset.set) return;
  try {inputChanged(el,{[el.dataset.set]:el.value});}
  catch (err) {render();message(err);}
};
$('panel').onkeydown=e=>{
  if (workspace!=='model'||!e.target.matches('input[data-set]')||e.isComposing) return;
  if (e.key==='Enter') {e.preventDefault();e.target.blur();}
  if (e.key==='Escape') {
    e.stopPropagation();
    const group=input_group(e.target.dataset.set);
    pending.delete(group);
    for (const el of document.querySelectorAll('input[data-set]'))
      if (input_group(el.dataset.set)===group) {el.value=el.defaultValue;clear_invalid(el);}
    e.target.blur();render();
  }
};
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]');
  if (el&&workspace==='model') try {message();handleAction(el.dataset.act);} catch (err) {message(err);}
  const axis=e.target.closest('[data-axis]');
  if (axis?.closest('#camera')) view.orient(axis.dataset.axis);
  const close=e.target.closest('[data-close]');
  if (close) close.closest('dialog').close();
});
$('fit').onclick=()=>view.fit();
$('expand').onclick=()=>document.querySelector('main').classList.toggle('expanded');
$('repeat').onchange=e=>{
  const select=e.target,n=+select.value;
  if (n===select.options.length-1)
    for(let i=n+1;i<=2*n;i++) select.add(new Option('± '+i,i));
  view.options.repeat=n;
  view.fit();
};
document.querySelectorAll('[data-layer]').forEach(el=>el.onchange=()=>{view.options[el.dataset.layer]=el.checked;workspace==='model'?render():redrawPreview();});
$('rename').onclick=()=>{
  $('model-name').value=model.name;$('rename-dialog').showModal();$('model-name').select();
};
$('rename-form').onsubmit=e=>{
  e.preventDefault();const name=$('model-name').value.trim();
  if (name && name!==model.name) edit(m=>m.name=name);
  $('rename-dialog').close();
};
const resize=$('resize');
function setWidth(n) {
  document.documentElement.style.setProperty('--side',Math.max(378,Math.min(innerWidth*.51,n))+'px');
}
resize.onpointerdown=e=>resize.setPointerCapture(e.pointerId);
resize.onpointermove=e=>{if (resize.hasPointerCapture(e.pointerId)) setWidth(innerWidth-e.clientX-16);};
resize.ondblclick=()=>document.documentElement.style.removeProperty('--side');
resize.onkeydown=e=>{if (['ArrowRight','ArrowLeft'].includes(e.key)) setWidth(document.querySelector('aside').clientWidth+(e.key==='ArrowLeft'?15:-15));};
window.addEventListener('keydown',e=>{
  if (document.querySelector('dialog[open],:popover-open')) return;
  if (e.key==='Escape') {
    if (pending.size) {pending.clear();return render();}
    document.querySelector('main').classList.remove('expanded');
    if (draft && workspace==='model') adding_item()?close_addition():goTab(tab);
  }
  if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z' && workspace==='model' && !draft && e.target.tagName!=='INPUT') {
    e.preventDefault(); undoRedo(!e.shiftKey);
  }
});

// Small previews use the same translations and exchange links as the editor.
function thumbnail(id,m) {
  const points=[],lines=[];
  const range=m.cell.dimension===1?3:1;
  const coords=new Map();
  const node=(i,t)=>{
    const k=[i,...t].join();
    if (coords.has(k)) return coords.get(k);
    const s=m.sites[i],[a,b,c]=cartesian(m.cell,add(s.position,t));
    const p=m.cell.dimension===3?[a-.65*b,.44*a+.48*b-c]:id==='honeycomb'?[b,-a]:[a,-b];
    points.push(p);coords.set(k,p);return p;
  };
  const low=m.cell.dimension===3?0:-range;
  for (let i=low;i<=range;i++) for(let j=m.cell.dimension===1?0:low;j<=(m.cell.dimension===1?0:range);j++)
    for (let k=0;k<=(m.cell.dimension===3?1:0);k++) {
    const t=[i,j,k];
    for (const {link:l} of Model.exchanges(m)) {
      const u=add(l.shift,t);
      if (u.some(x=>x<low||x>range)) continue;
      lines.push([node(l.a,t),node(l.b,u)]);
    }
  }
  const min=[0,1].map(k=>Math.min(...points.map(p=>p[k])));
  const max=[0,1].map(k=>Math.max(...points.map(p=>p[k])));
  const scale=Math.min(110/(max[0]-min[0]),52/(max[1]-min[1]));
  const pos=(p,k)=>((p[k]-(max[k]+min[k])/2)*scale+[60,31][k]).toFixed(2);
  return '<svg viewBox="0 0 120 62" aria-hidden="true">'+lines.map(([p,q])=>`<path d="M${pos(p,0)} ${pos(p,1)}L${pos(q,0)} ${pos(q,1)}" stroke="#a2a2a2" stroke-width="1.6"/>`).join('')+
    points.map(p=>`<circle cx="${pos(p,0)}" cy="${pos(p,1)}" r="3.3" fill="#202020"/>`).join('')+'</svg>';
}
function original_models() {
  if ($('example-list').childElementCount) return;
  $('example-list').innerHTML=Examples.entries.map(e=>{
    const m=Examples.project(e.id).model;
    return '<button data-example="'+e.id+'">'+thumbnail(e.id,m)+
      '<span><b>'+math_title(e.name)+'</b><span class="example-meta">'+
      (e.classical?'Classical':tex('S = '+quantity(fmt(e.spin))))+' · '+esc(e.mode)+' · Order '+e.degree+'</span>'+
      '<span class="example-cue">'+esc(e.description)+'</span></span></button>';
  }).join('');
  $('sources').insertAdjacentHTML('beforeend','<p>Exchange and field energies are stored in meV. Spin-only examples use '+tex('g=2')+'.</p>'+
    Examples.entries.map(e=>'<p><b>'+math_title(e.name)+'</b> · '+example_text(e.notes)+
    (e.reference?' <a href="'+e.url+'" target="_blank" rel="noopener noreferrer">'+esc(e.reference)+'</a>':'')+'</p>').join(''));
}
function calculation_cards() {
  if ($('calculation-list').childElementCount) return;
  const {calculations,methods}=studioApi;
  $('calculation-list').innerHTML=calculations.map(({id,title,kind,order,cue})=>
    '<button data-calculation="'+id+'" data-kind="'+kind+'">'+
      '<img src="studio/previews/'+id+'.svg" alt="" width="120" height="68">'+
      '<span><b>'+example_text(title)+'</b><span class="example-meta">'+methods[kind]+' · Order '+order+'</span>'+
      '<span class="example-cue">'+example_text(cue)+'</span></span></button>').join('');
  const sources=Examples.entries.filter(e=>e.reference&&calculations.some(c=>c.source===e.id));
  $('calculation-sources').insertAdjacentHTML('beforeend',
    '<p>Previews show finite-order series or one-particle spectra. Check convergence before interpreting gaps or low-temperature behaviour.</p>'+
    sources.map(e=>'<p><b>'+math_title(e.name)+'</b> · <a href="'+e.url+'" target="_blank" rel="noopener noreferrer">'+esc(e.reference)+'</a></p>').join(''));
}
function filter_calculations(kind) {
  for(const button of $('calculation-filter').children)
    button.setAttribute('aria-pressed',String(button.dataset.filter===kind));
  for(const card of $('calculation-list').children)
    card.hidden=kind!=='all'&&card.dataset.kind!==kind;
  $('calculations').scrollTop=0;
}
function library_tab(tab) {
  const id=tab.getAttribute('aria-controls');
  if(id==='calculations') calculation_cards();
  if(id==='models') original_models();
  if(id==='templates'&&!$('templates').childElementCount)
    $('templates').innerHTML=Object.keys(Model.lattices).map(key=>{
      const m=Examples.lattice(key);
      return '<button data-model="'+key+'">'+thumbnail(key,m)+esc(m.name)+'</button>';
    }).join('');
  for(const button of $('library').querySelectorAll('.library-tabs button')) {
    button.setAttribute('aria-pressed',String(button===tab));
    $(button.getAttribute('aria-controls')).hidden=button!==tab;
  }
  $('calculation-filter').hidden=id!=='calculations';
}
for(const tab of $('library').querySelectorAll('.library-tabs button')) tab.onclick=()=>library_tab(tab);
$('calculation-filter').onclick=e=>{
  const button=e.target.closest('[data-filter]');
  if(button) filter_calculations(button.dataset.filter);
};
$('examples').onclick=()=>{
  $('sources').open=$('calculation-sources').open=false;
  library_tab($('calculations-tab'));
  $('library').showModal();
  filter_calculations('all');
};
function load_example(e) {
  const el=e.target.closest('[data-example],[data-calculation]');
  if (!el || !canLeaveDraft()) return;
  const project=el.dataset.calculation?studioApi.example_project(el.dataset.calculation,Examples,Model):
    Examples.project(el.dataset.example);
  $('library').close();
  SymmetryUI.reset_controls();
  replace(project.model,true,project.plan);$('panel').scrollTop=0;
}
$('calculation-list').onclick=$('example-list').onclick=load_example;
function starterId() {
  if (model.symmetry) return;
  const id=Object.keys(Model.lattices).find(key=>model.name.startsWith(Model.lattices[key][0]+' '));
  if (!id) return;
  const start=Examples.lattice(id,model.spin);
  start.cell.preset=model.cell.preset;
  if (JSON.stringify(start)===JSON.stringify(model)) return id;
}
function startModel(id,spin) {
  if (!canLeaveDraft()) return;
  $('library').close();replace(Examples.lattice(id,spin),true,defaultPlan(id));$('panel').scrollTop=0;
}
$('templates').onclick=e=>{const el=e.target.closest('[data-model]');if(el)startModel(el.dataset.model);};
function new_project() {
  $('library').close();
  if (!canLeaveDraft()) return;
  coordinateMode='fractional';axes_open=local_order=local_anisotropy=manual_local=false;
  manual_form='cartesian';SymmetryUI.reset_controls();
  for (const el of document.querySelectorAll('[data-layer]'))
    view.options[el.dataset.layer]=el.checked=el.defaultChecked;
  document.querySelector('main').classList.remove('expanded');
  replace(Model.template('blank'),true,defaultPlan('blank'));
  $('panel').scrollTop=0;window.scrollTo(0,0);
}
$('new').onclick=$('blank').onclick=new_project;
function position_menu(menu,anchor) {
  const rect=anchor.getBoundingClientRect();
  const gap=8,below=innerHeight-rect.bottom;
  const above=rect.top>below&&below<260;
  Object.assign(menu.style,{
    right:Math.max(gap,Math.min(innerWidth-rect.right,innerWidth-270))+'px',
    top:above?'auto':(rect.bottom+6)+'px',
    bottom:above?(innerHeight-rect.top+6)+'px':'auto',
    maxHeight:(Math.max(above?rect.top:below,100)-14)+'px'
  });
}

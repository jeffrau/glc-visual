"use strict";
// Only the orbit representatives and independent coefficients are user inputs.
// The canvas, planning tab and solver consume the expanded primitive model.
const SymmetryUI=(()=>{
const S=Symmetry;
const wyLabel=w=>w[0]+w[1];
const free=w=>[0,1,2].filter(i=>w[2].includes('xyz'[i]));
const info=()=>S.byModel(model);
const newOrbit=letter=>({letter,xyz:[.173,.276,.372]});
let inspected=0,symbolic=false;
const resetSelection=()=>{inspected=0;};
function inspect(i) {
  inspected=Math.max(0,i);
  render();
}
function start(d,n) {
  const next=S.create(d,n,model.spin),data=S.byModel(next);
  next.name=plain_crystal(data)+' model';
  const path={F:'fcc',I:'bcc'}[data.centering]||(['Hexagonal','Trigonal'].includes(data.system)&&data.centering==='P'?'hexagonal':'square');
  resetSelection();
  replace(next,true,defaultPlan(path));
  $('panel').scrollTop=0;
}
let incompatible=null;
function constraint_status() {
  if (model.cell.dimension===1||(!model.sites.length&&incompatible?.model!==model)) return '';
  if (incompatible?.model!==model)
    return '<div class="row recovery">'+btn('constraint:doublets','Find doublets','small')+'</div>';
  if (incompatible.choices) {
    const rows=incompatible.choices.map(({site,keys})=>field(esc(model.sites[site].name),
      choose('recovery.'+site,[['','Choose doublet'],...keys.map(k=>[k,k])],'','Doublet for '+model.sites[site].name)));
    return '<div role="status" class="recovery"><p class="hint">Several doublets fit. Choose a representative for each ambiguous orbit.</p>'+
      rows.join('')+'<div class="row">'+btn('constraint:retry','Apply','small')+
      btn('constraint:cancel','Cancel','small')+'</div></div>';
  }
  return '<div role="status"><p class="error">'+esc(incompatible.message)+' Model unchanged.</p>'+
    '<div class="row">'+(incompatible.search?btn('constraint:search','Find another group','small'):'')+
    (incompatible.retry?btn('constraint:doublets','Find doublets','small')+btn('constraint:cancel','Cancel','small'):btn('constraint:new','New symmetry model','small'))+'</div></div>';
}
function constrain(k) {
  const d=model.cell.dimension;
  const hints=k==='retry'?{...incompatible.hints}:null;
  if (hints) {
    for (const {site} of incompatible.choices) {
      const field=$('panel').querySelector('[data-set="recovery.'+site+'"]');
      if (field.value) hints[site]=field.value;
    }
  }
  incompatible=null;
  if (k==='cancel') return render();
  if (k==='free') {
    if (model.symmetry) {
      const next=S.detach(model,true);
      return replace(next,false,plan);
    }
    return render();
  }
  if (model.symmetry) return;
  if (k==='new') return start(d,d===2?61:221);
  ensure(!model.groups.some(g=>g.formula),'In Exchanges, choose Use current values for each parameterized tensor before fitting symmetry.');
  const source=k==='sym'&&model.source_symmetry;
  const doublets=hints||(k==='doublets'?'auto':undefined);
  let next;
  try {
    next=source?Constraints.restore(model):Constraints.search(model,doublets);
  } catch (e) {
    const prefix=source?'Group '+source.number+' · ':'';
    incompatible={model,message:prefix+e.message,choices:e.choices,hints,
      search:!!(source&&!source.orbits.some(o=>o.doublet))};
    if (doublets&&!e.choices) incompatible.retry=true;
    return render();
  }
  resetSelection();group=0;pickedBond=null;
  replace(next);
}
function cell(reset) {
  const d=model.cell.dimension,g=info(),s=model.symmetry;
  const title=d===3?'Space group':'Layer group';
  const picker=btn('pick_group','<span>'+g.number+' · '+crystal_label(g.hm)+'</span>'+icon('down'),
    'group-trigger','id="group-trigger" popovertarget="group-picker" aria-label="'+title+' '+g.number+' '+esc(plain_crystal(g))+'"');
  const keys=S.fields(d,g),setting=s.setting;
  const {slots,extra}=setting?.orientation||setting?.acute?{slots:{},extra:keys}:S.parameter_slots(d,g);
  const parameter=k=>num('symmetry.params.'+k,s.params[k],'Conventional '+k);
  const base=S.parent(model);
  const rows=base.cell.vectors.slice(0,d).map((v,i)=>
    '<div class="vector"><b>'+tex(bold('abc'[i]))+'</b>'+
    v.map((x,j)=>{
      const index=i*3+j,key=slots[index];
      if (key) return parameter(key);
      return '<input class="num" disabled data-primitive="'+index+'" aria-label="Primitive '+'abc'[i]+
        ' '+'xyz'[j]+', determined by symmetry" value="'+fmt(length_value(x))+'">';
    }).join('')+'</div>').join('');
  const more=extra.map(k=>field(tex(scalar(k)+' ='),parameter(k)+('abc'.includes(k)?'':'<span class="angle-unit">'+Units.angle+'</span>'))).join('');
  const constraints=[g.system];
  if (g.centering!=='P') {
    const name={A:'A-centred',C:'C-centred',I:'Body-centred',F:'Face-centred',R:'Rhombohedral'};
    constraints.push(name[g.centering],'primitive vectors');
  } else {
    if (!keys.includes('b')) constraints.push(tex(d===3&&!keys.includes('c')?'a=b=c':'b=a'));
    const right=[...(d===3?'αβγ':'γ')].filter(k=>!keys.includes(k)&&(k!=='γ'||S.fixed_gamma(g)===90));
    if (right.length) constraints.push(tex(right.map(scalar).join('=')+'='+angle_label(90)));
    if (setting?.acute) constraints.push(tex('\\gamma_{\\mathrm{prim}}='+angle_label(60)));
    else if (S.fixed_gamma(g)!==90) constraints.push(tex('\\gamma='+angle_label(S.fixed_gamma(g))));
  }
  const placement=(setting?.acute?' · Conventional '+tex('\\gamma=120^\\circ'):'')+
    (setting?.orientation?' · Lab orientation':'')+
    (setting?.origin?' · Origin '+math_coord(setting.origin,'O'):'');
  return '<div class="row cell-choice"><span>'+title+'</span>'+picker+reset+'</div>'+
    '<div class="sym-cell" role="group" aria-label="Primitive cell vectors">'+axisLabels()+rows+'</div>'+
    (more?'<div class="conventional'+(extra.length>2?' many':'')+(extra.includes('a')?' full':'')+'"><span>Conventional</span>'+more+'</div>':'')+
    '<details class="cell-info" '+($('panel').querySelector('.cell-info[open]:not(#magnetic-cell)')?'open':'')+'>'+
    '<summary><span>'+constraints.join(' · ')+'</span>'+icon('down')+'</summary>'+
    '<p>Hall '+g.hall+(g.setting?' · Setting '+esc(g.setting):'')+placement+'</p></details>'+
    (s.supercells?magnetic_cell(base):'');
}
function magnetic_cell(base) {
  const copies=model.sites.length/base.sites.length,d=model.cell.dimension;
  const rows=model.cell.vectors.slice(0,d).map((v,i)=>
    '<div class="vector"><b>'+tex(bold('abc'[i])+"'")+'</b>'+
    v.map(x=>'<span>'+tex(quantity(fmt(length_value(x))))+'</span>').join('')+'</div>').join('');
  const steps=S.construction(model).steps.map(({q,hkl,transform})=>{
    if (!q) return tex('T = \\begin{pmatrix}'+transform.slice(0,d).map(v=>v.slice(0,d).join('&')).join('\\\\')+'\\end{pmatrix}');
    return q.map((v,i)=>{
      const wave='<span>Primitive '+tex(bold('k')+' = '+tuple(v.slice(0,d)))+'</span>';
      const parent=norm(sub(v,hkl[i]))<1e-10?'':'<span>Conventional '+tex('HKL = '+tuple(hkl[i].slice(0,d)))+'</span>';
      return '<div class="primitive">'+wave+parent+'</div>';
    }).join('');
  });
  return '<details class="cell-info" id="magnetic-cell" '+($('magnetic-cell')?.open?'open':'')+'>'+
    '<summary><span>Magnetic cell · '+copies+(copies===1?' copy':' copies')+' · '+plural(model.sites.length,'site')+'</span>'+icon('down')+'</summary>'+
    steps.map((s,i)=>'<div class="magnetic-step">'+(steps.length>1?'Step '+(i+1):'')+s+'</div>').join('')+
    axisLabels()+rows+'</details>';
}
// Preview only derived slots. The user can still edit several parameters
// (including temporarily degenerate angles) before committing one undo step.
function preview_cell(values) {
  const params={...model.symmetry.params};
  for (const [key,x] of Object.entries(values)) params[key.split('.').at(-1)]=x;
  const vectors=S.geometry(model.cell.dimension,info(),params,model.symmetry.setting).vectors.flat();
  for (const el of $('panel').querySelectorAll('[data-primitive]'))
    el.value=fmt(length_value(vectors[el.dataset.primitive]));
}
function orbitIndices(i) {
  return model.sites.flatMap((site,j)=>site.orbit===i?[j]:[]);
}
function orbits(parameters='',pane='') {
  const s=model.symmetry;
  const list=s.orbits.map((o,i)=>{
    const ids=orbitIndices(i),w=S.entry(info(),o.letter);
    const selected=tab==='sites'&&!draft&&ids.includes(site);
    const item=btn('site:'+ids[0],'<b>'+wyLabel(w)+'</b>'+
      '<span class="info">'+tex('('+w[2]+')')+'</span>'+plural(ids.length,'site')+(selected?'':arrow),
      'line-item','aria-pressed="'+selected+'"');
    if (!selected) return item;
    return '<div class="orbit-selected"><div class="inline">'+item+
      tool('deleteOrbit','trash','Remove Wyckoff position and its exchanges')+'</div>'+
      '<p class="hint">Site symmetry '+crystal_label(w[3])+' · '+w[0]+' per conventional cell</p>'+parameters+'</div>';
  }).join('');
  return block('Wyckoff positions',(list||'<p class="hint">No Wyckoff positions yet.</p>')+(pane||add_row('site')));
}
function sites() {
  const g=info(),adding=!!draft;
  const i=model.sites[site]?.orbit;
  if (!adding && i==null) return orbits()+spinSection();
  const orbit=adding?draft:model.symmetry.orbits[i];
  const w=S.entry(g,orbit.letter);
  const prefix=adding?'draft':'symmetry.orbits.'+i;
  const fields=free(w).map(k=>field(tex('xyz'[k]),num(prefix+'.xyz.'+k,orbit.xyz[k],'Wyckoff '+'xyz'[k]))).join('');
  const selector=adding?field('Position',choose('draft.letter',g.sites.map(v=>[v[1],wyLabel(v)+'   ('+v[2]+')']),orbit.letter,'Wyckoff position')):'';
  let points,warning='';
  if (adding) {
    draft.preview=null;
    try {
      const trial=clone(model);
      trial.symmetry.orbits.push({letter:orbit.letter,xyz:orbit.xyz});
      S.rebuild(trial);
      points=trial.sites.filter(s=>s.orbit===model.symmetry.orbits.length);
      draft.preview=trial;
    } catch (e) {warning=e.message;}
  } else points=orbitIndices(i).map(k=>model.sites[k]);
  const parameters=fields?'<div class="parameters">'+fields+'</div>':'';
  const detail=adding?selector+'<p class="hint">Site symmetry '+crystal_label(w[3])+' · '+w[0]+' per conventional cell</p>'+parameters:orbits(parameters);
  const list=points?block(model.symmetry.supercells?'Magnetic cell':'Primitive cell','<div class="generated-sites"><div class="column-head"><span>Site</span>'+[...'abc'].map(x=>'<span>'+tex(x)+'</span>').join('')+'</div>'+
    points.map(s=>{
      const row=labelOf(s)+s.position.map(x=>'<span>'+tex(quantity(fmt(x)))+'</span>').join('');
      return adding?'<div class="list">'+row+'</div>':btn('site:'+model.sites.indexOf(s),row,'list','aria-pressed="'+(model.sites[site]===s)+'"');
    }).join('')+'</div>','<span class="muted">'+plural(points.length,'site')+'</span>'):'';
  if (adding) return orbits('',new_item('site',detail+list,'commitOrbit',warning,!draft.preview));
  return detail+list+siteProperties(site_response(i),doublet_controls(i));
}

const parameter=name=>tex(component(name));
let local_moment=false,local_exchange=false,exchange_form='parts';
const pair_switch=(key,local)=>switches(key,[['global','Global'],['local','Local']],local?'local':'global');
const item_tex=t=>(t.part?'\\operatorname{'+t.part+'}\\,':'')+t.letter+'_{'+t.indices+'}';
function item_fields(items,prefix) {
  return items.map((item,i)=>field(tex(item_tex(item)),num(prefix+'.'+i,item.value,
    [item.part,item.letter+item.indices].filter(Boolean).join(' '),false,rounded))).join('');
}
function doublet_controls(i) {
  const states=S.site_info(model,i).doublets(),key=model.symmetry.orbits[i].doublet||'';
  if (!states.length) return '';
  const name=t=>t.label+(t.kramers?' · Kramers':' · Non-Kramers');
  const choices=[['','Generic spin'],...states.map(t=>[t.key,name(t)])];
  return '<div class="row"><h2>Doublet</h2>'+choose('doublet',choices,key,'Doublet')+'</div>';
}
function site_response(i) {
  const selected=model.sites[site],orbit=model.symmetry.orbits[i],ref=model.sites[orbitIndices(i)[0]];
  const controls=local_moment?item_fields(Coordinates.g_controls(model,i).items,'local_g'):
    S.moment_basis(model,i).map(({label,initial},j)=>field(parameter(label),
      num('moment.'+j,orbit.g?.[j]??initial,label+' at '+ref.name))).join('');
  const matrix=local_moment?Coordinates.moment(model,site):
    Coordinates.transform(Model.identity,selected.frame,model.spin_axes||Model.identity);
  const entries=matrix.flat().map(x=>'<span title="'+x+'">'+tex(quantity(rounded(x)))+'</span>').join('');
  return block(tex('g')+' tensor · '+esc(ref.name),'<div class="parameters">'+controls+'</div>'+
      '<details class="g-values"><summary>Tensor at '+esc(selected.name)+'</summary>'+
      '<div class="tensor-view" aria-label="Site g tensor">'+entries+'</div></details>',
      pair_switch('moment_axes',local_moment));
}
const bond=(l,m=model)=>m.sites[l.a].name+' → '+m.sites[l.b].name+'  '+coord(l.shift);
function formulaEntry(basis,index) {
  let html='';
  for (const [name,value] of basis) {
    const x=value[index];
    if (Math.abs(x)<1e-10) continue;
    const sign=x<0?'-':html?'+':'';
    const abs=Math.abs(x);
    const factor=Math.abs(abs-1)<1e-10?'':Math.abs(abs-.5)<1e-10?'\\tfrac{1}{2}\\,':quantity(fmt(abs))+'\\,';
    html+=sign+factor+component(name);
  }
  return tex(html||'0');
}
function complex_value([a,b]) {
  const r=rounded_decimal(a),i=rounded_decimal(b);
  if (!i) return quantity(fmt(r));
  return (r?quantity(fmt(r)):'')+(i<0?'-':r?'+':'')+
    (Math.abs(i)===1?'':quantity(fmt(Math.abs(i))))+'\\,\\mathrm{i}';
}
function complex_formula(view,i) {
  let text='';
  view.images.forEach((image,k)=>{
    const [r,v]=image[i];
    if (Math.hypot(r,v)<1e-10) return;
    const sign=r< -1e-10||Math.abs(r)<1e-10&&v<0?-1:1;
    const coefficient=complex_value([r*sign,v*sign]);
    const factor=coefficient==='1'?'':Math.abs(v)>1e-10&&Math.abs(r)>1e-10?'('+coefficient+')':coefficient;
    text+=(sign<0?'-':text?'+':'')+factor+item_tex(view.items[k]);
  });
  return text||'0';
}
function tensor_display(view,form,formula=symbolic,link=null) {
  const symbol=i=>link&&model.symmetry?.orbits[model.sites[i].orbit].doublet?'\\tau':'S';
  const spherical=form==='spherical',rows=spherical?'+-z':'xyz',cols=spherical?'-+z':'xyz';
  return '<div class="operator-wrap"><div class="operator-matrix" aria-label="Exchange tensor"><span></span>'+
    [...cols].map(c=>'<b>'+tex(symbol(link?.b)+'_j^{'+c+'}')+'</b>').join('')+
    view.entries.map((z,i)=>(i%3===0?'<b>'+tex(symbol(link?.a)+'_i^{'+rows[i/3]+'}')+'</b>':'')+
      '<span title="'+esc(z.map(energy_value).join(', '))+'">'+tex(formula?complex_formula(view,i):complex_value(z.map(energy_value)))+'</span>').join('')+
    '</div></div>';
}
function matrixPanel(analysis,values,form) {
  const links=S.evaluate(analysis,values).links;
  if (inspected>=links.length) inspected=0;
  const items=links.map((l,i)=>[i,(i+1)+' · '+bond(l)]);
  const selector=field('Inspect bond',choose('inspected',items,inspected,'Inspect bond'));
  if (bond_editor.active(values,inspected,local_exchange))
    return block('Bond tensor',selector+$('bond-template').innerHTML,
      '<small id="bond-caption">'+(local_exchange?'Local':'Global')+' Cartesian · '+esc(Units.energy)+'</small>');
  let body;
  if (form==='parts') {
    const basis=symbolic?S.imageBasis(analysis,inspected):null;
    const entries=links[inspected].J.flat().map((x,i)=>
      '<span title="'+energy_value(x)+'">'+(basis?formulaEntry(basis,i):tex(quantity(fmt(energy_value(x)))))+'</span>').join('');
    body='<div class="tensor-view" aria-label="Exchange tensor">'+entries+'</div>';
  } else body=tensor_display(Coordinates.exchange(model,analysis,values,local_exchange,form,inspected),form,symbolic,links[inspected]);
  return block('Bond tensor',selector+body+
    '<div class="matrix-action">'+btn('edit_tensor',icon('edit')+'Edit matrix','small')+'</div>',
    switches('tensorDisplay',[['numeric','Values'],['formula','Formula']],symbolic?'formula':'numeric'));
}
const current_analysis=()=>draft?draft.analysis:S.group_analysis(model,group);
function form_for(analysis) {
  return exchange_form==='parts'&&(local_exchange||analysis.pseudo)?'cartesian':exchange_form;
}
function exchanges() {
  const adding=!!draft;
  const term=adding?draft:model.symmetry.terms[group];
  let header;
  if (adding) {
    const base=S.parent(model);
    const opts=draft.options.map(({ref,shell},i)=>[i,'Shell '+shell+'  ·  '+bond(ref,base)]);
    const option=draft.options[draft.index];
    header='<div class="orbit-select">'+choose('draft.index',opts,draft.index,'Bond orbit')+'</div>'+
      '<div class="row"><span class="hint">'+plural(draft.analysis.members.length,'bond')+' · '+with_unit('d = '+quantity(fmt(length_value(option.distance))),Units.length)+'</span>'+
        btn('more_shells','More shells','small')+'</div>';
  } else {
    if (!model.sites.length) return orbits();
    header=exchange_section();
    if (!term) return header;
  }
  const analysis=current_analysis(),form=form_for(analysis);
  const prefix=adding?'draft':'symmetry.terms.'+group;
  const fields=form==='parts'?analysis.basis.map(({label},i)=>field(parameter(label),
    num(prefix+'.values.'+i,term.values[i],label+' ('+Units.energy+')'))).join(''):
    item_fields(Coordinates.exchange(model,analysis,term.values,local_exchange,form).items,'exchange_coord');
  const formats=[['cartesian','Cartesian'],['spherical','Spherical']];
  if (!local_exchange&&!analysis.pseudo) formats.unshift(['parts','Components']);
  const name=field('Name',textBox(prefix+'.name',term.name,'Exchange name'));
  const frame=pair_switch('exchange_axes',local_exchange);
  const values='<div class="exchange-format">'+switches('exchange_form',formats,form)+'</div>'+
    (fields?'<div class="parameters tensor-fields">'+fields+'</div>':'<p class="hint">No allowed coupling.</p>');
  const coefficients=adding?'<div class="add-coupling"><div class="row">'+name+frame+'</div>'+values+'</div>':
    block('Exchange <small>('+Units.energy+')</small>',name+
      '<div class="row exchange-frame"><span>'+linkTitle(analysis.ref)+'</span>'+frame+'</div>'+values,
      tool('deleteGroup','trash','Remove exchange orbit'));
  const matrix=matrixPanel(analysis,term.values,form);
  if(adding) {
    const error=!draft.name.trim()||model.groups.some(g=>g.name===draft.name)?'Give each exchange a unique name.':'';
    const inspect='<details class="add-bond"'+(draft.expanded?' open':'')+'><summary>Bond tensor</summary>'+matrix+'</details>';
    return new_item('exchange',header+coefficients+inspect,'commitGroup',error);
  }
  return header+coefficients+matrix;
}
function selection(select) {
  if (tab==='sites'&&!draft) select.orbit=model.sites[site]?.orbit;
  if (draft?.preview) select.orbit=model.symmetry.orbits.length;
  if (tab==='exchanges'||adding_exchange()) {
    const link=draft?select.preview[inspected]:model.groups[group]?.links[inspected];
    if (link) select.inspected=Model.key(link);
    if (link&&local_exchange) select.local_axes=[link.a,link.b];
  }
}
function chooseOrbit(i,update=true) {
  draft.index=i;
  draft.analysis=S.magnetic_analysis(model,draft.options[i]);
  draft.values=draft.options[i].basis.map((_,j)=>j===0?1:0);
  resetSelection();if(update) render();
}
function change(path,value) {
  if (path==='doublet') {
    const i=model.sites[site].orbit;
    const next=S.set_doublet(clone(model),i,value);
    local_moment=local_exchange=!!value;
    replace(next);
  } else if (path.startsWith('local_g.')) {
    const i=model.sites[site].orbit,{values,items}=Coordinates.g_controls(model,i);
    edit(m=>m.symmetry.orbits[i].g=Coordinates.update(values,items[+path.split('.')[1]],value));
  } else if (path.startsWith('exchange_coord.')) {
    const analysis=current_analysis(),input=draft||model.symmetry.terms[group];
    const view=Coordinates.exchange(model,analysis,input.values,local_exchange,form_for(analysis));
    const next=Coordinates.update(input.values,view.items[+path.split('.')[1]],value);
    S.evaluate(analysis,next);
    if (draft) {draft.values=next;render();}
    else edit(m=>m.symmetry.terms[group].values=next);
  } else if (path.startsWith('moment.')) {
    edit(m=>{
      const i=m.sites[site].orbit,orbit=m.symmetry.orbits[i];
      orbit.g??=S.moment_basis(m,i).map(b=>b.initial);
      orbit.g[+path.split('.')[1]]=value;
    });
  } else if (path.startsWith('draft.values.')) {
    const values=[...draft.values];
    values[+path.split('.').pop()]=value;
    S.evaluate(draft.options[draft.index],values);
    draft.values=values;render();
  } else if (path==='draft.letter') {
    draft.letter=value;render();view.fit();
  } else if (path==='draft.index') chooseOrbit(+value);
  else if (path==='inspected') inspect(+value);
  else return false;
  return true;
}
const actions=['dim','resetCell','addSite','commitOrbit','deleteOrbit','addGroup','commitGroup','deleteGroup','tensorDisplay','exchange_axes','exchange_form','moment_axes','pick_group','edit_tensor'];
function action(act,k) {
  const d=model.cell.dimension;
  switch (act) {
    case 'pick_group':return group_picker.prepare(d,info().number,n=>start(d,n));
    case 'edit_tensor': {
      const term=draft||model.symmetry.terms[group];
      return bond_editor.open(current_analysis(),inspected,local_exchange,term.values,values=>{
        symbolic=false;
        if (draft) {draft.values=values;render();}
        else edit(m=>m.symmetry.terms[group].values=values);
      });
    }
    case 'exchange_axes':local_exchange=k==='local';return render();
    case 'exchange_form':exchange_form=k;return render();
    case 'moment_axes':local_moment=k==='local';return render();
    case 'constraint':return constrain(k);
    case 'dim': {
      if (+k===d) return;
      if (+k===1) return startModel('chain',model.spin);
      return start(+k,+k===2?61:221);
    }
    case 'resetCell':return edit(m=>{m.symmetry.params=S.defaults(d,info());m.units=1;},true);
    case 'addSite': {
      const w=info().sites.find(w=>free(w).length || !model.symmetry.orbits.some(o=>o.letter===w[1]));
      draft={mode:'wyckoff',...newOrbit(w[1])};
      if (info().number===1 && !model.sites.length) draft.xyz=[0,0,0];
      return open_addition();
    }
    case 'commitOrbit': {
      const next=clone(model);
      next.symmetry.orbits.push({letter:draft.letter,xyz:draft.xyz});
      S.rebuild(next);
      site=S.parent(model).sites.length;draft=null;
      replace(next);view.fit();return;
    }
    case 'deleteOrbit': {
      const i=model.sites[site].orbit;
      site=group=0;return edit(m=>S.removeOrbit(m,i),true);
    }
    case 'addGroup': {
      ensure(model.sites.length,'Add a Wyckoff position first.');
      const options=S.available(model,shells);
      ensure(options.length,shellError||'No unassigned bond orbit found.');
      draft={mode:'orbit',name:nextName(),options};
      chooseOrbit(0,false);return open_addition();
    }
    case 'commitGroup': {
      const next=clone(model);
      S.addExchange(next,draft.options[draft.index],draft.name,draft.values);
      S.rebuild(next);
      group=next.groups.length-1;draft=null;return replace(next);
    }
    case 'deleteGroup': {
      const prev=group;
      group=Math.max(0,group-1);resetSelection();return edit(m=>m.symmetry.terms.splice(prev,1));
    }
    case 'tensorDisplay':symbolic=k==='formula';return render();
  }
}
function manual_fields(view,form) {
  return '<div class="parameters tensor-fields">'+item_fields(view.items,'manual_coord')+'</div>'+tensor_display(view,form,false);
}
function reset_controls() {
  resetSelection();symbolic=local_moment=local_exchange=false;
  exchange_form='parts';incompatible=null;
}
return {reset_controls,constraint_status,manual_fields,cell,preview_cell,orbits,sites,exchanges,selection,resetSelection,inspect,change,actions,action};
})();

"use strict";
// A new item is local to the list. The model and its undo stack only
// change when the action in that list is pressed.
function adding_site() {return draft?.mode==='wyckoff'||draft?.mode==='site';}
function adding_exchange() {return draft?.mode==='orbit'||draft?.mode==='shell'||(draft?.mode==='link'&&draft.index==null);}
function adding_item() {return adding_site()||adding_exchange();}
function add_row(kind) {
  const site=kind==='site',action=site?'addSite':'addGroup';
  return btn(action,icon('plus')+'Add '+kind,'append-control',
    !site&&!model.sites.length?'disabled':'');
}
function new_item(kind,body,action,error='',invalid=false) {
  const title='New '+kind;
  return '<section class="add-pane" id="add-pane" aria-label="'+title+'">'+
    '<div class="row append-head"><h2>'+title+(kind==='exchange'&&model.symmetry?' <small>('+Units.energy+')</small>':'')+'</h2>'+tool('close_add','close','Close without adding')+'</div>'+
    body+(error?'<p class="error" role="alert">'+esc(error)+'</p>':'')+
    '<div class="row append-foot"><label class="preview-check"><input type="checkbox" id="add-preview" '+
      (draft.show===false?'':'checked ')+(error||invalid?'disabled':'')+'>Preview</label>'+
    btn(action,'Add '+kind,'primary',error||invalid?'disabled':'')+'</div></section>';
}
function open_addition() {
  pending.clear();first=pickedBond=null;
  if(tab!=='lattice') tab=adding_site()?'sites':'exchanges';
  render();StudioSheet.reveal();
  if(adding_site()) view.fit();
  const panel=$('panel'),pane=$('add-pane');
  // Scroll only enough to reveal the form. Keep the existing list visible.
  if (pane) {
    const b=panel.getBoundingClientRect(),r=pane.getBoundingClientRect();
    panel.scrollTop+=Math.min(r.top-b.top-12,Math.max(0,r.bottom-b.bottom+14));
  }
}
function close_addition() {
  const site=adding_site();
  draft=first=pickedBond=null;pending.clear();SymmetryUI.resetSelection();
  render();if(site)view.fit();
  const button=$('panel').querySelector('[data-act="'+(site?'addSite':'addGroup')+'"]');
  button?.focus({preventScroll:true});button?.scrollIntoView({block:'nearest'});
}
function explicit_site_form() {
  const s=draft.site,cart=tab==='sites'&&coordinateMode==='cartesian',coords=cart?cartesian(model.cell,s.position):s.position;
  const axes=cart?'xyz':'abc';
  let error='';
  draft.preview=null;
  try {
    const trial=clone(model);trial.sites.push(clone(s));Model.validate(trial);
    draft.preview=trial;
  } catch(e) {error=e.message;}
  const body='<div class="add-position">'+
    '<label>Label'+textBox('draft.site.name',s.name,'Site label')+'</label>'+
    coords.map((v,j)=>'<label>'+tex(axes[j])+num('draft.coords.'+j,v,'Position '+axes[j])+'</label>').join('')+
    '</div>'+(hasDirections()?'<div class="add-spin"><span>Spin direction</span><div class="add-order">'+
    s.order.map((v,j)=>'<label>'+tex('xyz'[j])+num('draft.site.order.'+j,v,'Spin '+'xyz'[j])+'</label>').join('')+'</div></div>':'');
  return new_item('site',body,'commit_site',error);
}
function basis_section() {
  const content=siteList()||'';
  return block('Basis sites',content+(draft?.mode==='site'?explicit_site_form():add_row('site')));
}
function exchange_section() {
  const title=model.symmetry?'Exchange orbits':'Exchanges';
  return block(title,groupList()+(adding_exchange()?(model.symmetry?SymmetryUI.exchanges():draftPanel()):add_row('exchange')));
}
function free_exchange_form(body) {
  const {mode,shell,link}=draft;
  const links=mode==='link'?[link]:shell<0?[]:available(shells[shell]);
  let error='';
  try {
    if (links.length) {
      const trial=clone(model);
      trial.groups.push({name:draft.name,J:draft.J,isotropic:draft.isotropic,editor:draft.editor,links:clone(links)});
      Model.validate(trial);
    }
  } catch(e) {error=e.message;}
  return new_item('exchange',switches('mode',[['shell','Neighbour shell'],['link','Single bond']],mode)+body+
    '<div class="add-terms"><h3>Interaction <small>('+Units.energy+')</small></h3>'+
    exchangeFields(draft,'draft')+'</div>','commitGroup',error,!links.length||!!first);
}
document.addEventListener('toggle',event=>{
  if (event.target.matches('details.add-bond')&&draft?.mode==='orbit') draft.expanded=event.target.open;
},true);
document.addEventListener('change',e=>{
  if(e.target.id==='add-preview'&&adding_item()) {
    draft.show=e.target.checked;render();
  }
});

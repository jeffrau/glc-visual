import {controls} from './calculation-fields.js';
import {momenta,bindPointOrder} from './measurement-editor.js';
import {samplePath,solverMomenta} from './plan.js';

// A path belongs to the result view. It never changes the input or its cache key.
export function pathSamples({path,pathSteps},cell) {
  const positions=samplePath(path,pathSteps);
  return {positions,qs:solverMomenta(positions,cell)};
}

export function pathEditor(toggle,host,model,initial,apply) {
  const ui=controls();
  let draft,invalid;
  function close() {
    host.hidden=true;
    toggle.setAttribute('aria-expanded','false');
    host.replaceChildren();
    draft=invalid=null;
  }
  function render() {
    ui.events.length=0;
    const body=momenta(ui,draft,model,true);
    patch(host,body+'<div class="row"><span class="hint" role="alert"></span>'+
      '<div class="inline">'+ui.button('Cancel',close,'small')+
      ui.button('Apply path',()=>{
        const next={path:draft.path,pathSteps:draft.pathSteps};
        const samples=pathSamples(next,model.cell);
        apply(next,samples);
        close();
      },'primary')+'</div></div>');
  }
  toggle.onclick=()=>{
    if (draft) return close();
    draft={...structuredClone(initial()),kind:'dispersion'};
    toggle.setAttribute('aria-expanded','true');
    host.hidden=false;
    render();
  };
  function edit(e) {
    const target=e.target.closest('[data-calc]');
    if (!target||!draft||(e.type==='click')!==(target.tagName==='BUTTON')) return;
    if (invalid&&invalid!==target) {
      if (target.textContent==='Cancel') close(); else invalid.focus();
      return;
    }
    try {
      ui.events[Number(target.dataset.calc)](target);
      invalid=null;
      if(draft) render();
    } catch(error) {
      host.querySelector('[role=alert]').textContent=error.message;
      if (target.tagName==='INPUT') {
        invalid=target;
        target.setAttribute('aria-invalid','true');
      }
    }
  }
  host.onchange=host.onclick=edit;
  host.onkeydown=e=>{
    if (e.key==='Enter'&&e.target.tagName==='INPUT') {e.preventDefault();e.target.blur();}
    if (e.key==='Escape') {e.stopPropagation();close();toggle.focus();}
  };
  bindPointOrder(host,()=>!invalid&&draft,render);
}

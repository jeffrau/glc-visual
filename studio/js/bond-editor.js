"use strict";
// Keep all nine entries outside the live model until a single Apply.
const bond_editor=(()=>{
  let session=null;
  function active(values,index,local) {
    return session?.model===model&&session.initial===values&&session.index===index&&
      session.local===local&&session.unit===Units.energy;
  }
  function sync() {
    if (!session) return;
    const form=$('bond-editor');
    if (!form) {
      session.observer?.disconnect();
      session=null;
      return;
    }
    // Avoid changing the tensor's basis or committing an unfinished parent
    // exchange. Navigation elsewhere simply drops this temporary matrix.
    for (const control of document.querySelectorAll(
      '[data-set="inspected"],[data-set="draft.index"],[data-act="commitGroup"],'+
      '#panel .add-coupling :is(input,button),#panel .block:has(.exchange-frame) :is(input,button)')) control.disabled=true;
  }
  function open(analysis,index,local,initial,commit) {
    const source=model;
    const display=Coordinates.exchange(source,analysis,initial,local,'cartesian',index);
    session={model,initial,index,local,unit:Units.energy};
    render();
    const form=$('bond-editor'),grid=$('bond-matrix'),status=$('bond-status');
    const axes=[...'xyz'];
    grid.innerHTML=axes.map(r=>axes.map(c=>'<input class="num" aria-label="J '+r+c+
      ' ('+esc(Units.energy)+')" autocomplete="off" spellcheck="false">').join('')).join('');
    const inputs=[...grid.querySelectorAll('input')];
    let stored,projected_values;
    const edited=new Set();
    function clear() {
      status.replaceChildren();
      status.className='';
      for (const input of inputs) input.removeAttribute('aria-invalid');
    }
    // Never read rounded labels back into unedited components.
    function format_entries(resizing=false) {
      inputs.forEach((input,i)=>{
        // Setting .value on resize can collapse the selection just before typing.
        if (edited.has(input)||(resizing&&input===document.activeElement)) return;
        const exact=stored[i]*Units.e;
        input.title=String(exact);
        for (let digits=9;digits>0;--digits) {
          input.value=String(Number(exact.toPrecision(digits)));
          if (input.scrollWidth<=input.clientWidth) break;
        }
      });
    }
    function fill(data,values) {
      stored=data;projected_values=values;
      edited.clear();
      format_entries();
    }
    function finish(values) {
      const current=session;
      session=null;
      try {
        if (values&&values!==initial) commit(values);
        else render();
      } catch (error) {
        session=current;throw error;
      }
      current.observer.disconnect();
      document.querySelector('[data-act="edit_tensor"]')?.focus({preventScroll:true});
    }
    function submit(project) {
      clear();
      try {
        ensure(model===source,'The model changed. Reopen the tensor.');
        const entries=inputs.map((el,i)=>{
          if (!edited.has(el)) return stored[i];
          const value=readNumber(el.value)/Units.e;
          if (!Number.isFinite(value)) el.setAttribute('aria-invalid','true');
          return value;
        });
        const unchanged=entries.every((v,i)=>v===stored[i]);
        if (!project&&unchanged) return finish(projected_values);
        const {values,deviations,projected,tolerance}=Coordinates.fit_exchange(source,analysis,index,local,entries);
        const maximum=Math.max(...deviations);
        if (project) {
          fill(projected,values);
          status.textContent='Projected onto symmetry. Apply to keep the changes.';
          return;
        }
        if (maximum>tolerance) {
          deviations.forEach((v,i)=>{if (v>tolerance) inputs[i].setAttribute('aria-invalid','true');});
          status.className='error';
          status.innerHTML='Incompatible with bond symmetry. Maximum deviation '+
            with_unit(quantity(Number(energy_value(maximum).toPrecision(5))),Units.energy)+'.';
          return;
        }
        finish(values);
      } catch (error) {
        status.className='error';status.textContent=error.message;
      } finally {
        if (form.isConnected) form.scrollIntoView({block:'nearest'});
      }
    }
    function changed(el) {
      edited.add(el);el.removeAttribute('title');
    }
    grid.oninput=e=>{changed(e.target);clear();};
    grid.onpaste=e=>{
      const rows=e.clipboardData.getData('text/plain').trim().split(/\r?\n/).map(line=>
        line.trim().split(/[,\t]/.test(line)?/[,\t]/:/\s+/));
      if (rows.length!==3||rows.some(row=>row.length!==3)) return;
      e.preventDefault();clear();
      rows.flat().forEach((text,i)=>{inputs[i].value=text.trim();changed(inputs[i]);});
    };
    form.onsubmit=e=>{e.preventDefault();submit(false);};
    form.onkeydown=e=>{
      if (e.key==='Escape'&&!e.isComposing) {
        e.preventDefault();e.stopPropagation();finish();
      }
    };
    $('bond-cancel').onclick=()=>finish();
    $('bond-project').onclick=()=>submit(true);
    session.observer=new ResizeObserver(()=>format_entries(true));
    fill(display.entries.map(([v])=>v),initial);session.observer.observe(grid);
    form.scrollIntoView({block:'nearest'});
    // Let touch users choose a cell before the soft keyboard takes up space.
    if (matchMedia('(pointer:coarse)').matches) form.focus({preventScroll:true});
    else {inputs[0].focus({preventScroll:true});inputs[0].select();}
  }
  return {open,active,sync};
})();

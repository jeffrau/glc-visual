"use strict";
const group_picker=(()=>{
  // Forget translations in the short Hermann–Mauguin symbol, then identify
  // different axis settings of the same point group. Keep the actual group
  // symbol (including the layer orientation) in the selection list.
  const classes={
    '112':'2','211':'2','11m':'m','m11':'m','112/m':'2/m','2/m11':'2/m','m2m':'mm2',
    '-4m2':'-42m','312':'32','321':'32','3m1':'3m','31m':'3m','-31m':'-3m','-3m1':'-3m','-62m':'-6m2'
  };
  function point_group(g) {
    const name=g.hm.slice(1).replace(/\s|_\d/g,'').replace(/[abcden]/g,'m');
    return classes[name]||name;
  }
  function normalize(s) {
    return s.normalize('NFKC').toLowerCase().replace(/[\s_#]/g,'').replace(/[−–]/g,'-')
      .replace(/(\d)[\u0305\u0304]/g,'-$1').replace(/\\bar\{(\d)\}/g,'-$1');
  }
  if (typeof module!=='undefined') return {point_group,normalize};
  const picker=$('group-picker'),list=$('group-list'),search=$('group-search');
  const system=$('group-system'),point=$('group-point'),reset=$('group-reset');
  let rows=[],dimension,current,choose,visible=[];
  function options(control,values,format=x=>x) {
    control.replaceChildren(new Option('All',''),...[...new Set(values)].map(v=>new Option(format(v),v)));
  }
  function point_options() {
    const old=point.value;
    options(point,rows.filter(r=>!system.value||r.g.system===system.value).map(r=>r.point),
      value=>value.replace(/-(\d)/g,'$1\u0305'));
    if ([...point.options].some(o=>o.value===old)) point.value=old;
  }
  function focus_row(el) {
    const previous=list.querySelector('[tabindex="0"]');
    if (previous) previous.tabIndex=-1;
    if (el) el.tabIndex=0;
  }
  function filter() {
    const q=normalize(search.value);
    visible=[];
    for (const {g,button,point:pg,symbol} of rows) {
      button.hidden=!!((system.value&&g.system!==system.value)||(point.value&&pg!==point.value)||
        (q&&!(/^\d+$/.test(q)?String(g.number).startsWith(q):symbol.includes(q))));
      if (!button.hidden) visible.push(button);
    }
    const selected=visible.find(b=>+b.dataset.number===current);
    focus_row((!q&&selected)||visible[0]);
    list.scrollTop=0;
    $('group-count').textContent=visible.length?plural(visible.length,'group'):'No matching groups';
    reset.disabled=!(search.value||system.value||point.value);
  }
  function clear() {
    search.value=system.value=point.value='';
    point_options();filter();
  }
  anchor_picker(picker,'group-trigger',search,452);
  picker.addEventListener('toggle',e=>{
    if (e.newState!=='open') return;
    // Start on a full row even when an even number of rows fits.
    const selected=visible.findIndex(b=>+b.dataset.number===current);
    if (selected<0) return;
    const before=Math.max(0,Math.floor((list.clientHeight/visible[selected].offsetHeight-1)/2));
    list.scrollTop=visible[Math.max(0,selected-before)].offsetTop-list.offsetTop-list.clientTop;
  });
  function prepare(d,number,select) {
    if (picker.matches(':popover-open')) return;
    current=number;choose=select;
    search.autofocus=!matchMedia('(pointer:coarse)').matches||$('group-trigger').matches(':focus-visible');
    $('group-system-label').textContent=d===3?'Crystal system':'Lattice system';
    if (dimension!==d) {
      dimension=d;
      rows=Symmetry.tables[d].slice(1).map(g=>{
        const pg=point_group(g),button=document.createElement('button');
        button.className='group-columns';button.dataset.number=g.number;button.tabIndex=-1;
        button.innerHTML='<span>'+g.number+'</span><span>'+crystal_label(g.hm)+'</span>'+
          '<span>'+esc(g.system)+'</span><span>'+crystal_label(pg)+'</span>';
        return {g,point:pg,button,symbol:normalize(g.hm)};
      });
      list.replaceChildren(...rows.map(r=>r.button));
      options(system,rows.map(r=>r.g.system));
    }
    for (const {g,button} of rows) button.setAttribute('aria-current',String(g.number===current));
    clear();
  }
  reset.onclick=()=>{clear();search.focus();};
  system.onchange=()=>{point_options();filter();};
  point.onchange=search.oninput=filter;
  list.onclick=e=>{
    const option=e.target.closest('button');
    if (!option) return;
    const number=+option.dataset.number;
    picker.hidePopover();
    if (number!==current) choose(number);
  };
  list.onfocusin=e=>focus_row(e.target.closest('button'));
  picker.onkeydown=e=>{
    if (e.target===search&&e.key==='Enter'&&!e.isComposing) {
      e.preventDefault();list.querySelector('[tabindex="0"]')?.click();return;
    }
    if (!visible.length||e.target!==search&&!list.contains(e.target)) return;
    const i=visible.indexOf(e.target);
    if (e.key==='ArrowDown'||e.key==='ArrowUp') {
      e.preventDefault();
      if (e.key==='ArrowUp') {
        if (i===0) search.focus();
        else visible[i<0?visible.length-1:i-1].focus();
      } else visible[Math.min(visible.length-1,i+1)].focus();
    }
  };
  return {prepare};
})();
if (typeof module!=='undefined') module.exports=group_picker;

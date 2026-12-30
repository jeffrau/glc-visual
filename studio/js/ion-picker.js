"use strict";
function ion_label(key) {
  return key[0].toUpperCase()+key.slice(1).replace(/[0-4+]/g,c=>'⁰¹²³⁴⁺'['01234+'.indexOf(c)]);
}
function ion_symbol(key) {
  const label=ion_label(key),parts=/^([a-z]+)(0|\d\+)$/i.exec(key);
  if (!parts) return esc(label);
  return '<span aria-label="'+esc(label)+'">'+tex('\\mathrm{'+label.slice(0,parts[1].length)+'}^{'+parts[2]+'}')+'</span>';
}

// The form-factor catalogue determines which ions are selectable. The
// element names and series are display metadata, independent of site g.
const ion_picker=(()=>{
  const series={
    '3d':{Sc:'Scandium',Ti:'Titanium',V:'Vanadium',Cr:'Chromium',Mn:'Manganese',Fe:'Iron',Co:'Cobalt',Ni:'Nickel',Cu:'Copper'},
    '4d':{Y:'Yttrium',Zr:'Zirconium',Nb:'Niobium',Mo:'Molybdenum',Tc:'Technetium',Ru:'Ruthenium',Rh:'Rhodium',Pd:'Palladium'},
    '5d':{Ir:'Iridium'},
    '4f':{Ce:'Cerium',Pr:'Praseodymium',Nd:'Neodymium',Sm:'Samarium',Eu:'Europium',Gd:'Gadolinium',Tb:'Terbium',
      Dy:'Dysprosium',Ho:'Holmium',Er:'Erbium',Tm:'Thulium',Yb:'Ytterbium'},
    '5f':{}
  };
  const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\s^]/g,'').replace(/\+(\d+)$/,'$1+');
  function catalogue(table) {
    const names=new Map();
    for (const [shell,group] of Object.entries(series))
      for (const [symbol,name] of Object.entries(group)) names.set(symbol.toLowerCase(),{symbol,name,shell,keys:[]});
    for (const key of Object.keys(table)) {
      const symbol=key.match(/^[a-z]+/)[0];
      if (!names.has(symbol)) names.set(symbol,{symbol:symbol[0].toUpperCase()+symbol.slice(1),name:symbol,shell:'',keys:[]});
      names.get(symbol).keys.push(key);
    }
    return [...names.values()].filter(el=>el.keys.length);
  }
  function matches(elements,shell,query) {
    const q=normalize(query);
    if (Object.hasOwn(series,q)) return elements.filter(el=>el.shell===q&&(!shell||shell===q));
    const [,text,charge]=/^([^0-9+]*)(.*)$/.exec(q);
    // An exact name or symbol takes precedence, e.g. Terbium vs Ytterbium.
    const group=elements.filter(el=>!shell||shell===el.shell);
    const exact=group.find(el=>el.name.toLowerCase()===text||
      (charge||text.length>1)&&el.symbol.toLowerCase()===text);
    return (exact?[exact]:group).map(el=>{
      const sym=el.symbol.toLowerCase(),name=el.name.toLowerCase();
      if (text&&!sym.startsWith(text)&&!name.includes(text)) return null;
      const keys=el.keys.filter(k=>k.slice(sym.length).startsWith(charge));
      return keys.length?{...el,keys}:null;
    }).filter(Boolean);
  }
  if (typeof module!=='undefined') return {catalogue,matches};
  const picker=$('ion-picker'),search=$('ion-search'),shells=$('ion-shells');
  const grid=$('ion-elements'),states=$('ion-states'),clear=$('ion-clear');
  const elements=catalogue(magnetic_ions);
  let visible=[],shell='',selected;
  anchor_picker(picker,'ion-trigger',search,360);
  shells.innerHTML=['',...Object.keys(series)].map(s=>
    '<button data-shell="'+s+'" aria-label="'+(s||'All')+'">'+(s?tex(s):'All')+'</button>').join('');

  function highlight(el) {
    selected=el;
    for (const b of grid.children) {
      const active=b.dataset.symbol===el?.symbol;
      b.setAttribute('aria-pressed',String(active));
      b.tabIndex=active||!el&&b===grid.firstChild?0:-1;
    }
    const count=visible.reduce((sum,row)=>sum+row.keys.length,0);
    const summary=visible.length?plural(visible.length,'element')+' · '+plural(count,'ion'):
      shell&&!elements.some(e=>e.shell===shell)?'No '+shell+' form factors available':'No matching ions';
    $('ion-status').innerHTML=el?'<strong>'+esc(el.name)+'</strong>'+(el.shell?' <small>· '+tex(el.shell)+'</small>':''):
      '<span class="muted">'+summary+'</span>';
    states.innerHTML=(el?.keys||[]).map(key=>'<button data-ion="'+key+'" aria-label="'+ion_label(key)+
      '" aria-current="'+(key===model.ion)+'">'+ion_symbol(key)+'</button>').join('');
  }
  function filter() {
    for (const b of shells.children) b.setAttribute('aria-pressed',String(shell===b.dataset.shell));
    visible=matches(elements,shell,search.value);
    grid.innerHTML=visible.map(el=>'<button data-symbol="'+el.symbol+'" aria-label="'+esc(el.name)+
      '" title="'+esc(el.name)+'">'+el.symbol+'</button>').join('');
    grid.scrollTop=0;
    const exact=visible.find(el=>el.symbol.toLowerCase()===normalize(search.value).replace(/[0-9+]/g,''));
    highlight(exact||(visible.length===1?visible[0]:visible.find(el=>el.symbol===selected?.symbol)));
  }
  function commit(key) {
    picker.hidePopover();
    if (key!==(model.ion||'')) {
      try {edit(next=>{next.ion=key;});}
      catch (err) {message(err);}
    }
    $('ion-trigger')?.focus({preventScroll:true});
  }
  picker.addEventListener('beforetoggle',e=>{
    if (e.newState!=='open') return;
    search.autofocus=!matchMedia('(pointer:coarse)').matches||$('ion-trigger').matches(':focus-visible');
    shell=search.value='';
    selected=elements.find(el=>el.keys.includes(model.ion));
    clear.disabled=!model.ion;
    filter();
  });
  search.oninput=filter;
  clear.onclick=()=>commit('');
  shells.onclick=e=>{
    const b=e.target.closest('button');
    if (b) {shell=b.dataset.shell;filter();}
  };
  grid.onclick=e=>{
    const b=e.target.closest('button');
    if (b) highlight(visible.find(el=>el.symbol===b.dataset.symbol));
  };
  states.onclick=e=>{
    const b=e.target.closest('button');
    if (b) commit(b.dataset.ion);
  };
  picker.onkeydown=e=>{
    if (e.isComposing) return;
    const key=e.key,first=grid.querySelector('[tabindex="0"]');
    const active=states.querySelector('[aria-current=true]')||states.firstChild;
    if (e.target===search&&key==='Enter') {
      e.preventDefault();
      if (selected?.keys.length===1) commit(selected.keys[0]);
      else if (selected) active.focus();
      else first?.focus();
    } else if (e.target===search&&key==='ArrowDown') {
      e.preventDefault();first?.focus();
    } else if (grid.contains(e.target)) {
      const i=[...grid.children].indexOf(e.target);
      const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const step={ArrowLeft:-1,ArrowRight:1,ArrowDown:cols,ArrowUp:-cols}[key];
      if (key==='Enter'||key===' ') {
        e.preventDefault();highlight(visible[i]);(states.querySelector('[aria-current=true]')||states.firstChild).focus();
      } else if (step) {
        e.preventDefault();
        if (i+step<0) search.focus();
        else if (i+step>=visible.length) active?.focus();
        else grid.children[i+step].focus();
      }
    } else if (states.contains(e.target)&&['ArrowUp','ArrowLeft','ArrowRight'].includes(key)) {
      e.preventDefault();
      if (key==='ArrowUp') first?.focus();
      else (key==='ArrowLeft'?e.target.previousElementSibling:e.target.nextElementSibling)?.focus();
    }
  };
})();
if (typeof module!=='undefined') module.exports=ion_picker;

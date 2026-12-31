// A narrow workspace keeps the canvas in view while the editor slides over it.
// Only the grip and tab strip initiate drags. The editor scrolls independently.
const StudioSheet=(()=>{
  const media=matchMedia('(max-width:850px)');
  const main=document.querySelector('main'),sheet=main.querySelector('aside');
  const handle=document.getElementById('sheet-handle'),tabs=document.getElementById('tabs');
  const panel=document.getElementById('panel'),foot=document.getElementById('foot');
  const layers=document.getElementById('layers'),layersButton=document.getElementById('layers-button');
  layers.addEventListener('beforetoggle',e=>{
    if (e.newState==='open') {
      const rect=layersButton.getBoundingClientRect();
      layers.style.bottom=(innerHeight-rect.top+4)+'px';
    }
  });
  const states=['peek','half','full'];
  let level=0,previous='',drafting=false,drag=null;
  const enabled=()=>main.classList.contains('with-sheet');
  const stops=()=>[handle.offsetHeight+tabs.offsetHeight+foot.offsetHeight+2,
    Math.round(innerHeight*(adding_item()? .59 : .5)),Math.round(innerHeight*.88)];
  function room(){
    if (!enabled()) return;
    main.style.setProperty('--sheet-room',Math.min(sheet.offsetHeight,stops()[1])+'px');
  }
  new ResizeObserver(room).observe(sheet);
  function set(next){
    level=Math.max(0,Math.min(2,next));
    sheet.dataset.height=states[level];
    sheet.style.removeProperty('height');
    handle.setAttribute('aria-expanded',String(level>0));
    handle.setAttribute('aria-label',['Open','Expand','Collapse'][level]+' '+handle.firstChild.textContent);
    room();
  }
  function sync(){
    const active=media.matches&&workspace!=='results';
    main.classList.toggle('with-sheet',active);
    if (media.matches&&!layers.hasAttribute('popover')) layers.popover='auto';
    if (!media.matches) layers.removeAttribute('popover');
    if (workspace!=='model'&&layers.matches(':popover-open')) layers.hidePopover();
    if (!active) {
      previous='';drag=null;drafting=false;
      sheet.style.removeProperty('height');
      return;
    }
    handle.firstChild.textContent=
      workspace==='calculation'?'Calculation settings':'Model editor';
    if (previous!==workspace) {
      panel.scrollTop=main.scrollTop=0;
      level=workspace==='calculation'?1:0;
    }
    previous=workspace;
    if (workspace==='model'&&draft&&!drafting)
      level=draft.mode==='supercell'?1:adding_item()?Math.max(level,1):2;
    drafting=!!draft;
    if (!drag) set(level);
  }
  function reveal(){
    if (enabled()&&!level) set(1);
  }
  function start(e){
    if (!enabled()||!e.isPrimary||e.button!==0) return;
    drag={id:e.pointerId,y:e.clientY,h:sheet.offsetHeight,last:e.clientY,time:e.timeStamp,v:0,moving:false};
  }
  for (const el of [handle,tabs]) el.addEventListener('pointerdown',start);
  window.addEventListener('pointermove',e=>{
    if (!drag||e.pointerId!==drag.id) return;
    const dy=drag.y-e.clientY;
    if (!drag.moving&&Math.abs(dy)<5) return;
    if (!drag.moving) {
      sheet.setPointerCapture(e.pointerId);
      drag.moving=true;
      sheet.dataset.height='dragging';
    }
    if (e.timeStamp>drag.time) drag.v=(drag.last-e.clientY)/(e.timeStamp-drag.time);
    drag.last=e.clientY;drag.time=e.timeStamp;
    const [min,,max]=stops();
    sheet.style.height=Math.max(min,Math.min(max,drag.h+dy))+'px';
  });
  function end(e){
    if (!drag||e.pointerId!==drag.id) return;
    const {moving,time,v}=drag;
    drag=null;
    if (!moving) return;
    const distance=stops().map(h=>Math.abs(sheet.offsetHeight-h));
    set(e.type==='pointercancel'?level:e.timeStamp-time<100&&Math.abs(v)>.5?
      level+Math.sign(v):distance.indexOf(Math.min(...distance)));
  }
  window.addEventListener('pointerup',end);
  window.addEventListener('pointercancel',end);
  sheet.addEventListener('click',e=>{
    if (!enabled()) return;
    if (handle.contains(e.target)) set((level+1)%3);
    else if (tabs.contains(e.target)&&e.target.closest('button')) {
      if (e.target.closest('[aria-pressed=true]')&&!draft) {
        e.stopPropagation();set(level?0:1);
      } else reveal();
    }
  },true);
  handle.addEventListener('keydown',e=>{
    if (!['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return;
    e.preventDefault();
    set(e.key==='Home'?0:e.key==='End'?2:level+(e.key==='ArrowUp'?1:-1));
  });
  media.addEventListener('change',()=>{
    sync();
    if (workspace==='model') reveal();
  });
  window.addEventListener('resize',room);
  return {sync,reveal};
})();

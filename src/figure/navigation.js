// Keep a small viewport history for each plot. Resizing, moving the marker
// and editing the legend leave that history alone.
export function viewHistory() {
  let previous;
  const stack=[];
  return {
    observe(panel) {
      const {x,y}=panel;
      if (previous?.key!==x.variable) stack.length=0;
      else if (JSON.stringify([x.range,y.range])!==JSON.stringify([previous.x,previous.y])) {
        stack.push(previous);
        if (stack.length>40) stack.shift();
      }
      previous={key:x.variable,x:x.range,y:y.range};
    },
    get length() {return stack.length;},
    back() {return previous=stack.pop();},
    clear() {stack.length=0;previous=null;}
  };
}

export function plotMenu(container,signal,history,back,out,reset) {
  let menu,pending;
  const hide=()=>{pending=null;menu?.remove();menu=null;};
  signal.addEventListener('abort',hide);
  function show(x,y) {
    hide();
    menu=document.createElement('div');
    menu.className='plot-menu';
    menu.popover='auto';
    menu.setAttribute('role','menu');
    menu.setAttribute('aria-label','Plot navigation');
    for (const [title,action] of [['Back',back],['Zoom out',out],['Reset view',reset]]) {
      const button=document.createElement('button');
      button.setAttribute('role','menuitem');
      button.textContent=title;
      button.disabled=action===back&&!history.length;
      button.onclick=()=>{hide();container.focus({preventScroll:true});action();};
      menu.append(button);
    }
    menu.onkeydown=e=>{
      const buttons=[...menu.querySelectorAll('button:enabled')];
      const i=buttons.indexOf(document.activeElement);
      if (e.key==='ArrowDown'||e.key==='ArrowUp') {
        e.preventDefault();
        buttons[(i+buttons.length+(e.key==='ArrowDown'?1:-1))%buttons.length].focus();
      }
    };
    document.body.append(menu);
    menu.showPopover();
    menu.style.left=Math.max(4,Math.min(x,innerWidth-menu.offsetWidth-4))+'px';
    menu.style.top=Math.max(4,Math.min(y,innerHeight-menu.offsetHeight-4))+'px';
    menu.querySelector('button:enabled').focus({preventScroll:true});
  }
  container.addEventListener('contextmenu',e=>{
    e.preventDefault();
    const rect=container.getBoundingClientRect();
    const open=()=>show(e.clientX||rect.left+rect.width/2,e.clientY||rect.top+rect.height/2);
    if (e.buttons&2) pending=open; else open();
  },{signal});
  window.addEventListener('pointerup',e=>{if (e.button===2) pending?.();},{capture:true,signal});
  for (const name of ['pointerdown','pointercancel','blur'])
    window.addEventListener(name,()=>{pending=null;},{capture:true,signal});
}

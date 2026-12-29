"use strict";
// The menu uses the same picked image and undoable commands as the editor.
function open_context(hit,x,y) {
  const menu=$('context');
  menu.hidePopover();
  menu.replaceChildren();
  $('tip').hidden=true;
  function item(label,glyph,run) {
    const button=document.createElement('button');
    button.setAttribute('role','menuitem');
    button.innerHTML=icon(glyph)+esc(label);
    button.onclick=()=>{
      menu.hidePopover();
      try {message();run();} catch(e) {message(e);}
    };
    menu.append(button);
  }
  const title=document.createElement('strong');
  if (hit?.n && !draft) {
    const n=hit.n,s=model.sites[n.i];
    title.textContent=s.name+'   '+coord(add(s.position,n.t));
    if(hasDirections()) item('Flip spin','flipSpin',()=>handleAction('reverseSite:'+n.i));
    if(hasDirections()) item('Edit reference direction','edit',()=>selectSite(n.i,true));
    item(model.symmetry?'Edit Wyckoff position':'Edit site','sites',()=>selectSite(n.i));
    if (!model.symmetry && model.cell.dimension>1) item('Place in cell','centre',()=>placeSite(n.i));
    if (!model.symmetry) item('Start bond here','bond',()=>{
      first=n;tab='exchanges';pickedBond=null;
      draft={name:nextName(),J:1,mode:'link',shell:-1,link:{a:n.i,b:n.i,shift:[0,0,0]}};
      render();$('panel').scrollTop=0;
    });
    item('Centre on site','centre',()=>view.centre(n.p));
  } else if (hit?.rod && !draft) {
    const {index,link,a,b}=hit.rod,g=model.groups[index];
    const i=g.links.findIndex(l=>Model.key(l)===Model.key(link));
    title.textContent=g.name+' · '+model.sites[link.a].name+' → '+model.sites[link.b].name+' '+coord(link.shift);
    item(model.symmetry?'Inspect bond tensor':'Edit exchange','bond',()=>pick(hit));
    if (!model.symmetry) {
      item('Edit bond','edit',()=>{selectGroup(index);handleAction('editLink:'+i);});
      if (g.links.length>1) item('Split bond','split',()=>{selectGroup(index);handleAction('split:'+i);});
    }
    item('Centre on bond','centre',()=>view.centre(mul(add(a.p,b.p),.5)));
  } else if(!draft) {
    if (hasDirections()&&model.sites.length) item('Edit reference direction','flipSpin',()=>selectSite(site,true));
    item('Add site','sites',()=>handleAction('addSite'));
    if (model.sites.length) item('Add exchange','bond',()=>handleAction('addGroup'));
  }
  if(title.textContent) menu.prepend(title);
  if(menu.children.length) menu.append(document.createElement('hr'));
  item('Fit view','fit',()=>view.fit());
  item('Reset view','cube',()=>view.orient());
  menu.showPopover();
  const bounds=menu.getBoundingClientRect();
  menu.style.left=Math.max(4,Math.min(x,innerWidth-bounds.width-4))+'px';
  menu.style.top=Math.max(4,Math.min(y,innerHeight-bounds.height-4))+'px';
  menu.querySelector('button').focus({preventScroll:true});
}
$('context').onkeydown=e=>{
  if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
  e.preventDefault();
  const list=[...$('context').querySelectorAll('button')],i=list.indexOf(document.activeElement);
  list[e.key==='Home'?0:e.key==='End'?list.length-1:(i+(e.key==='ArrowUp'?-1:1)+list.length)%list.length].focus();
};
window.addEventListener('wheel',()=>{if($('context').matches(':popover-open')) $('context').hidePopover();},{passive:true});

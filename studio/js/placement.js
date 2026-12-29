"use strict";
// View normal to a × b. Keep the third fractional coordinate exactly as entered.
function placeSite(index) {
  const dialog=$('placement'), grid=$('place-grid'),snap=$('snap');
  const [a,b]=model.cell.vectors,selected=model.sites[index];
  const ex=unit(a),bx=dot(b,ex),by=norm(sub(b,mul(ex,bx)));
  const scale=Math.min(428/(norm(a)+Math.abs(bx)),292/by);
  let current=[...selected.position];
  const xy=([u,v])=>[250+scale*((u-.5)*norm(a)+(v-.5)*bx),180-scale*(v-.5)*by];
  const line=(a,b,major=false)=>`<path d="M${xy(a)}L${xy(b)}" stroke="${major?'#505050':'#d6d6d6'}" />`;
  const dotAt=(p,color,r)=>`<circle cx="${xy(p)[0]}" cy="${xy(p)[1]}" r="${r}" fill="${color}" stroke="white" stroke-width="2"/>`;
  const textAt=(p,t)=>`<text x="${xy(p)[0]}" y="${xy(p)[1]-14}" text-anchor="middle">${esc(t)}</text>`;
  const steps=()=>snap.value==='Off'?0:Math.round(1/readNumber(snap.value));
  function draw() {
    const n=steps()||1;
    let svg='';
    for (let i=0;i<=n;i++) {
      const x=i/n,edge=!i||i===n;
      svg+=line([0,x],[1,x],edge)+line([x,0],[x,1],edge);
    }
    svg+=textAt([.5,0],'a')+textAt([0,.5],'b');
    for (const s of model.sites) if (s!==selected && Math.abs(s.position[2]-current[2])<1e-8) {
      svg+=dotAt(s.position,'#202020',8)+textAt(s.position,s.name);
    }
    grid.innerHTML=svg+dotAt(current,'#202020',13)+dotAt(current,'#202020',9)+textAt(current,selected.name);
    $('place-coords').textContent=coord(current.map(x=>Number(x.toPrecision(6))));
    const test=clone(model);test.sites[index].position=current;
    let error='';
    try {Model.validate(test);}catch(e) {error=e.message;}
    $('place-error').textContent=error;$('apply-place').disabled=!!error;
  }
  const snapTo=x=>Math.max(0,Math.min(1,steps()?Math.round(x*steps())/steps():x));
  function position(e) {
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(grid.getScreenCTM().inverse());
    const v=(180-point.y)/scale/by+.5;
    const u=((point.x-250)/scale-(v-.5)*bx)/norm(a)+.5;
    current=[snapTo(u),snapTo(v),current[2]];draw();
  }
  grid.onpointerdown=e=>{grid.setPointerCapture(e.pointerId);position(e);};
  grid.onpointermove=e=>{if(grid.hasPointerCapture(e.pointerId)) position(e);};
  grid.onkeydown=e=>{
    if (e.key==='Enter') return $('apply-place').click();
    const delta={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
    if (!delta) return;
    e.preventDefault();
    for(let i=0;i<2;i++) current[i]=snapTo(current[i]+delta[i]/(steps()||100));
    draw();
  };
  snap.onchange=draw;
  $('apply-place').onclick=()=>{
    edit(m=>m.sites[index].position=current,true);
    dialog.close();
  };
  $('place-title').textContent='Place site '+selected.name;
  $('place-help').textContent='Click or drag in the ab plane. The third coordinate stays at '+fmt(current[2])+'.';
  dialog.showModal();draw();grid.focus();
}

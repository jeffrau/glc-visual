"use strict";
// Vista's sublattice palette and signed-axis interpolation. Swim stores
// directions and a single spin length, so group normalized directions.
const Sublattices=(()=>{
  const M=typeof module!=='undefined'?require('./model.js'):Model;
  const palette=['#c62828','#1f62c9','#009e73','#e69f00','#cc79a7','#56b4e9'];
  const moment_colour=(group,coloured)=>coloured?group.color:palette[0];
  const pairs=[['#c62828','#1f62c9'],['#e69f00','#7b3294'],['#d01c8b','#009e73']];
  const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
  const srgb=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
  const rgb=hex=>[1,3,5].map(i=>linear(parseInt(hex.slice(i,i+2),16)/255));
  const axes=pairs.map(pair=>pair.map(rgb));
  const custom=new Map();
  function axis_colour(v) {
    const w=M.unit(v);
    return '#'+[0,1,2].map(k=>{
      const light=w.reduce((t,x,i)=>t+x*x*axes[i][x<0?1:0][k],0);
      return Math.round(255*srgb(light)).toString(16).padStart(2,'0');
    }).join('');
  }
  function classify(sites) {
    const groups=[],by_site=[];
    for (const [i,site] of sites.entries()) {
      const v=M.unit(site.order);
      let group=groups.find(g=>M.norm(M.sub(v,g.v))<1e-7);
      if (!group) {
        group={v,members:[],id:v.map(x=>Math.round(x*1e7)).join(',')};
        groups.push(group);
      }
      group.members.push(i);by_site.push(group);
    }
    // Ignore sub-tolerance differences between symmetry-related directions
    // when assigning colours after relaxation.
    const rank=x=>Math.round(x*1e7);
    groups.sort((a,b)=>b.members.length-a.members.length || rank(b.v[2])-rank(a.v[2]) ||
      rank(b.v[0])-rank(a.v[0]) || rank(b.v[1])-rank(a.v[1]));
    groups.forEach((g,i)=>g.color=groups.length>palette.length?axis_colour(g.v):custom.get(g.id)||palette[i]);
    return {groups,by_site};
  }
  function legend(el,groups,show,refresh) {
    el.replaceChildren();el.hidden=!show||groups.length<2||groups.length>palette.length;
    if (el.hidden) return;
    for (const g of groups) {
      const row=document.createElement('label'),swatch=document.createElement('input');
      const vector='('+g.v.map(x=>Number(x.toFixed(2))).join(', ')+')';
      swatch.type='color';swatch.value=g.color;
      swatch.setAttribute('aria-label','Colour for direction '+vector);
      swatch.onchange=()=>{custom.set(g.id,swatch.value);refresh();};
      row.title='Change the colour of '+vector;
      row.append(swatch);row.insertAdjacentHTML('beforeend',tex(vector));
      if (g.members.length>1) {
        const count=document.createElement('small');count.innerHTML=tex('\\times '+g.members.length);row.append(count);
      }
      el.append(row);
    }
  }
  // A second orthographic scene uses the lattice's camera rotation but no
  // translations or zoom. Every arrow runs from the common origin to the sphere.
  function common_origin(canvas) {
    let solids;
    return (groups,project,coloured)=>{
      if (canvas.hidden) return;
      solids??=latticeSolids(canvas);
      const size=canvas.clientWidth;
      if(!size) return;
      const r=size*.472,centre=[size/2,size/2,0];
      const screen=v=>M.add(centre,M.mul(project(v),r));
      solids.begin(size,size);
      for(let axis=0;axis<3;axis++) {
        let prev;
        for (let i=0;i<=72;i++) {
          const a=i*Math.PI/36,v=[0,0,0];
          v[(axis+1)%3]=Math.cos(a);v[(axis+2)%3]=Math.sin(a);
          const next=screen(v);
          if (prev) solids.cylinder(prev,next,.52,'#b2b2b2',{fade:next[2]<0 ? .58 : .22});
          prev=next;
        }
      }
      for (const g of groups) {
        const to=screen(g.v),base=screen(M.mul(g.v,.78));
        const color=moment_colour(g,coloured);
        solids.cylinder(centre,base,r*.036,color,null);
        solids.cylinder(base,to,r*.086,color,null,true);
      }
      solids.atom(centre,r*.052,'#404040',false,null);
      solids.present();
    };
  }
  return {classify,axis_colour,legend,common_origin,moment_colour};
})();
if(typeof module!=='undefined') module.exports=Sublattices;

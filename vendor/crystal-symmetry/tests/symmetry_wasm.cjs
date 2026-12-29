const assert=require("node:assert/strict");
const wasm=require("../build/web/crystal-symmetry.js");
const reference=require("./fixtures/studio_symmetry.json").examples;
const request=(op,input)=>{
  const answer=wasm.request({version:1,op,...input});
  assert.ok(answer.ok,JSON.stringify(answer.error));
  return answer.result;
};
function same(a,b,path) {
  if(Array.isArray(b)) {
    assert.equal(a.length,b.length,path);
    b.forEach((x,i)=>same(a[i],x,path+"["+i+"]"));
  } else if(b && typeof b==="object") {
    assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path);
    for(const key of Object.keys(b)) same(a[key],b[key],path+"."+key);
  } else if(typeof b==="number") assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-9,path+" "+a+" vs "+b);
  else assert.deepEqual(a,b,path);
}
const position=request("catalogue",{dimension:3,group_number:227}).find(w=>w.letter==="d");
for(const field of ["key","label"])
  assert.deepEqual(position.doublets.map(t=>t[field]),["G4g","G5g+G6g","Eg"]);
// Exact scalar exchange survives a common spin rotation on the Wasm path.
const ident=[[1,0,0],[0,1,0],[0,0,1]];
const h=Math.sqrt(3)/2, turn=[[-.5,-h,0],[h,-.5,0],[0,0,1]];
const scalar=request("evaluate",{basis:[ident],values:[1],
  members:[{link:{a:0,b:1,shift:[0,0,0]},left:turn,right:turn}]});
assert.deepEqual(scalar,[ident]);
// The rank-one moment by itself has three inequivalent catalogue labels.
{
  const c=request("expand_orbits",{dimension:3,group_number:227,
    orbits:[{letter:"d",doublet:"Eg"}]});
  const input={dimension:3,vectors:c.vectors,sites:c.sites,bonds:[]};
  for(const op of ["recover_parent","detect"]) {
    const error=wasm.request({version:1,op,...input,doublets:"auto"}).error;
    assert.equal(error.field,"doublets");
    assert.match(error.message,/G4g  G5g\+G6g  Eg/);
    assert.equal(request(op,{...input,doublets:{2:"Eg"}}).operations.length,48);
    assert.equal(request(op,{...input,kramers:false}).operations.length,48);
  }
  for(const key of ["G4g","G5g+G6g","Eg"]) {
    const fit=request("recover_parent",{...input,doublets:{0:key}});
    assert.equal(fit.orbits[0].doublet,key);
  }
  for(const doublets of [{x:"G4g"},{"-1":"Eg"},{0:"Eg",1:"G4g"},{0:""}])
    assert.equal(wasm.request({version:1,op:"recover_parent",...input,doublets}).error.field,"doublets");
}
let n=0;
for(const [name,fixture] of Object.entries(reference)) {
  const c=request("expand_orbits",fixture.input);
  same(c.vectors,fixture.vectors,name);
  same(c.from_conventional,fixture.from_conventional,name);
  for(const [i,s] of fixture.sites.entries()) {
    for(const k of ["position","axes","offset","frame","orbit"]) same(c.sites[i][k],s[k],name+k);
    same(c.sites[i].time,fixture.operations[0].time[i],name+" time");
  }
  for(const [i,op] of fixture.operations.entries()) {
    const t=c.operations[i];
    for(const k of ["w","t","r","spin","sites"]) same(t[k],op[k],name+k);
    n+=op.sites.length;
  }
  for(const [i,seed] of fixture.input.orbits.entries()) {
    for(const [j,b] of fixture.moments[i].entries()){
      same(c.moments[i][j].tensor,b.tensor,name+" g");
      same(c.moments[i][j].label,b.label,name+" g");
    }
  }
  const links=[];
  for(const [i,old] of fixture.bonds.entries()) {
    const b=c.bonds[i];
    same(b.basis.map(x=>x.label),old.basis.map(x=>x.label),name);
    same(b.basis.map(x=>x.tensor),old.basis.map(x=>x.tensor),name);
    for(const [j,image] of b.members.entries()) {
      const l=old.links[j];
      same([image.a,image.b,image.shift,image.tensor],[l.a,l.b,l.shift,l.J],name);
      links.push(image);
    }
  }
  const h={dimension:c.dimension,vectors:c.vectors,bonds:links,operations:c.operations,
    sites:c.sites.map((s,i)=>({...s,order:fixture.sites[i].order,field:fixture.sites[i].field}))};
  if(fixture.domains){
    const d=request("domain_orbit",h);
    same(request("detect",h),d,"renamed detector");
    assert.equal(d.operations.length,fixture.domains.operations);
    assert.equal(d.translations.length,fixture.domains.translations??1);
    assert.equal(d.representatives.length,fixture.domains.spatial);
    assert.ok(request("preserves",{...h,rotation:d.operations[0].r}));
    if(name==="k2ircl6") {
      const parent=request("recover_parent",h);
      assert.equal(parent.group_number,225);
      assert.equal(parent.operations.length,48);
      assert.equal(parent.frames.length,1);
      assert.equal(parent.directed_bonds.length,12);
      assert.deepEqual(parent.input_sites.map(s=>s.i),[0,0,0,0]);
      same(parent.input_transform.map(t=>t.map((_,i)=>t.reduce(
        (v,x,k)=>v+x*parent.vectors[k][i],0))),h.vectors,"magnetic basis");
      const fixed=d.operations.filter(op=>op.fixed);
      assert.equal(fixed.length,16);
      assert.equal(d.operations.filter(op=>op.opposite_mapping).length,16);
      for(const op of fixed) {
        assert.ok(!op.opposite && op.opposite_mapping.opposite);
        same(op.opposite_mapping.r,op.r,"shared rotation");
        for(const [sign,image] of [[1,op],[-1,op.opposite_mapping]]) {
          for(const [i,{i:j}] of image.sites.entries()) {
            const spin=image.spin[i].map(row=>row.reduce((v,x,k)=>v+x*h.sites[i].order[k],0));
            same(spin,h.sites[j].order.map(x=>sign*x),"order after translation");
          }
        }
      }
    }
    const recovered=request("recover",{...h,spin_axes:fixture.input.spin_axes});
    assert.ok(recovered.orbits.length);
  }
}
const bad=wasm.request({version:1,op:"expand_orbits",dimension:3,group_number:2,orbits:[{letter:"i"}]});
assert.equal(bad.ok,false);
assert.equal(bad.error.index,0);
console.log("Passed",Object.keys(reference).length,"Studio models and",n,"site images");

// An anisotropic repeat of a cubic crystal retains 16 compatible point
// operations, each with two translations, including the copy swap.
{
  const input={dimension:3,group_number:221,params:{a:1},orbits:[{letter:"a",xyz:[0,0,0]}]};
  const shape={vectors:[[2,0,0],[0,1,0],[0,0,1]],positions:[[0,0,0],[.5,0,0]]};
  const ops=request("supercell_operations",{...input,...shape});
  assert.equal(ops.length,32);
  const identity=[[1,0,0],[0,1,0],[0,0,1]];
  const swap=ops.find(op=>op.t[0]===.5&&JSON.stringify(op.r)===JSON.stringify(identity));
  assert.deepEqual(swap.sites,[{i:1,shift:[0,0,0]},{i:0,shift:[1,0,0]}]);
  for(const positions of [[[0,0,0]],[[0,0,0],[.4,0,0]],[[0,0,0],[1,0,0]]]) {
    const r=wasm.request({version:1,op:"supercell_operations",...input,...shape,positions});
    assert.equal(r.ok,false);
  }
}

const index=request("group_index",{});
assert.equal(index.length,310);
const settings=require("./fixtures/studio_wyckoff.json");
let entries=0;
for(const [k,{dimension,group_number,hall,params,vectors,operations,cases}] of settings.entries()) {
  const input={dimension,group_number,hall,params};
  const g=index[k],geo=request("geometry",input);
  same([g.dimension,g.number,g.hall],[dimension,group_number,hall],"setting");
  same(g.sites.map(w=>w[1]),Object.keys(cases),"Wyckoff order");
  same(geo.vectors,vectors,"metric");
  same(geo.operations.map(o=>[...o.w.flat(),...o.r.flat(),...o.t]),operations,"operations");
  for(const [letter,points] of Object.entries(cases)) {
    const seed={letter,xyz:[.173,.276,1.372]};
    const native=request("expand_orbits",{...input,orbits:[seed]}).sites;
    same(native.map(v=>[...v.position,...v.offset]),points,dimension+"D group "+group_number+letter);
    ++entries;
  }
}
assert.equal(entries,2208);
console.log("Passed all",entries,"Wyckoff entries in the two catalogues");

// Grid rows are distinct canonical keys. Filtered maps retain operation IDs.
{
  const q={dimension:2,vectors:ident,grid:[8,8,1],
    sites:[{position:[0,0,0],frame:ident,order:[0,0,1]}],
    bonds:ident.slice(0,2).map(shift=>({a:0,b:0,shift,tensor:ident})),
    keys:[[1,0,0],[0,1,0],[7,0,0],[0,7,0]]};
  const plan=request("reuse_plan",q);
  assert.deepEqual(plan.source,[0,0,0,0]);
  const id=plan.transform[1];
  const op=plan.operations[id];
  assert.deepEqual(op.action,[[0,1,0],[7,0,0],[0,0,0]]);
  assert.deepEqual(op.sites,[0]);
  assert.deepEqual(op.offsets,[[0,0,0]]);
  same(op.spin[0],op.rotation,"axial moment");
  const one=request("reuse_plan",{...q,allowed:[id]});
  assert.deepEqual(one.operations,plan.operations);
  assert.deepEqual(one.source,[0,0,2,3]);
  assert.deepEqual(one.transform,[-1,id,-1,-1]);
  const none=request("reuse_plan",{...q,allowed:[]});
  assert.deepEqual(none.transform,[-1,-1,-1,-1]);
  assert.deepEqual(request("reuse_plan",{...q,keys:[]}).source,[]);
  for(const change of [{grid:[8,8,2]},{grid:[0,8,1]},{keys:[[8,0,0]]},
      {keys:[[0,0,0],[0,0,0]]},{keys:[[.5,0,0]]},{allowed:[plan.operations.length]},
      {allowed:[true]},{allowed:null},{sites:[{...q.sites[0],order:undefined}]},
      {sites:[{...q.sites[0],frame:[[0,0,0],[0,0,0],[0,0,1]]}]}]) {
    const bad=wasm.request({version:1,op:"reuse_plan",...q,...change});
    assert.equal(bad.ok,false,JSON.stringify(change));
  }
}

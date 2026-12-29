// Adapted from Swim Studio f23e69c, tests/symmetry.test.cjs (MIT, studio/LICENSE).
// Exercise the deployed C++ Wasm module and the same model operations as the editor.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../studio/js/model.js');
const S=require('../studio/js/symmetry.js');
const E=require('../studio/js/examples.js');
const Constraints=require('../studio/js/constraints.js');
const C=require('../studio/js/coordinates.js');
const Supercell=require('../studio/js/supercell.js');

const close=(a,b)=>assert.ok(M.norm(M.sub(a.flat(),b.flat()))<1e-9,JSON.stringify(a)+' != '+JSON.stringify(b));
const xyz=[.173,.276,.372];
const positions=(d,n,...letters)=>{
  const m=S.create(d,n);
  m.symmetry.orbits=letters.map(letter=>({letter,xyz:[...xyz]}));
  return S.rebuild(m);
};
const firstShell=m=>S.available(m,M.findShells(m,1));
const multiply=(a,b)=>a.map(row=>M.transpose(b).map(col=>M.dot(row,col)));

const saved=m=>JSON.parse(JSON.stringify(m));

test('Studio and Node use one pinned crystal-symmetry version 1 adapter',()=>{
  const fs=require('node:fs');
  const read=path=>fs.readFileSync(require.resolve('../'+path),'utf8');
  const source=JSON.parse(read('vendor/crystal-symmetry/source.json'));
  assert.equal(source.project,'crystal-symmetry');
  assert.equal(source.revision,read('tools/crystal-symmetry-revision').trim());
  assert.equal(S.shared,require('../studio/crystal-symmetry.js'));
  assert.equal(S.shared.version,1);
  const bundles=Array.from(read('index.html').matchAll(/src="studio\/([^"]+-symmetry\.js)"/g),m=>m[1]);
  assert.deepEqual(bundles,['crystal-symmetry.js']);
});

test('all Moyo standard settings have a consistent metric and the listed Wyckoff multiplicities',()=>{
  let count=0;
  for(const [d,size] of [[2,80],[3,230]]) {
    assert.equal(S.tables[d].length,size+1);
    for (const info of S.tables[d].slice(1)) {
      const p={a:1.12,b:1.25,c:1.78,α:87,β:82,γ:101};
      const g=S.geometry(d,info,p);
      for(const [n,letter] of info.sites) {
        const sites=S.expand(d,info,g,{letter,xyz});
        assert.equal(sites.length,n*({P:1,A:.5,C:.5,I:.5,F:.25,R:1/3}[info.centering]));
        count++;
      }
    }
  }
  assert.equal(count,2208);
});

test('the imposed group, including endpoint reversal, determines the tensor space',()=>{
  for(const [d,number,letter,ns,nb,degrees] of [
    [3,1,'a',1,1,9],[3,2,'a',1,1,6],[3,221,'a',1,3,2],[3,225,'a',1,6,3],
    [3,229,'a',1,4,2],[3,227,'c',4,12,4],[2,80,'b',2,3,3]
  ]) {
    const m=positions(d,number,letter),a=firstShell(m)[0];
    assert.equal(m.sites.length,ns);
    assert.equal(a.members.length,nb);
    assert.equal(a.basis.length,degrees);
    const hasDM=a.basis.some(b=>b.label.startsWith('D'));
    assert.equal(hasDM,[1,227].includes(number));
  }
  const p1=positions(3,1,'a');
  assert.equal(firstShell(p1).length,3); // accidentally cubic metric
  const py=positions(3,227,'c');
  assert.equal(S.available(py,M.findShells(py,3)).filter(a=>a.shell===3).length,2);
  const layer=positions(2,80,'b');
  assert.ok(S.available(layer,M.findShells(layer,2))[1].basis.some(b=>b.label==='Dz'));
});

test('orbit tensors obey every group operation, including glide, screw and reversed bonds',()=>{
  for (const m of [positions(3,227,'c'),positions(2,80,'b'),positions(3,14,'e'),positions(3,194,'c'),positions(3,62,'c'),positions(3,166,'c')]) {
    const shells=M.findShells(m,3);
    const choices=S.available(m,shells);
    assert.equal(choices.flatMap(x=>x.members).length,shells.flatMap(x=>x.links).length);
    for(const [i,x] of choices.entries()) S.addExchange(m,x,'J'+i,x.basis.map((_,j)=>(j+1)**2/17));
    S.rebuild(m);
    assert.equal(S.available(m,shells).length,0);
    const all=m.groups.flatMap(g=>g.links);
    const images=new Map(all.map(l=>[M.key(l),l]));
    for(const l of all) for(const op of S.context(m)) {
      // Check the directed image independently of the module under test.
      const from=op.sites[l.a],to=op.sites[l.b];
      const shift=M.add(op.W.map(r=>M.dot(r,l.shift)),M.sub(to.shift,from.shift));
      const t={a:from.i,b:to.i,shift},image=images.get(M.key(t));
      const flipped=image.a!==t.a || image.shift.some((x,j)=>x!==t.shift[j]);
      const expected=multiply(multiply(op.R,l.J),M.transpose(op.R));
      close(flipped?M.transpose(image.J):image.J,expected);
    }
    preserved(m,S.rebuild(saved(m)));
    const free=S.detach(m,true);
    assert.equal(free.symmetry,undefined);
    preserved(m,free);
    preserved(m,Constraints.restore(saved(free)));
  }
});

test('moving free coordinates across a periodic boundary tracks bonds and preserves nonperiodic height',()=>{
  const m=positions(2,1,'a');
  m.symmetry.orbits.push({letter:'a',xyz:[.99,.276,.372]});
  S.rebuild(m);
  const a=firstShell(m)[0];
  const values=a.basis.map((_,i)=>i===1?1e-16:0);
  S.addExchange(m,a,'D',values);
  S.rebuild(m);
  assert.equal(m.groups[0].links[0].shift[0],-1);
  m.symmetry.orbits[1].xyz[0]=1.01;
  m.symmetry.orbits[1].xyz[2]=1.25;
  S.rebuild(m);
  assert.equal(m.groups[0].links[0].shift[0],0);
  assert.equal(m.groups[0].links[0].J[1][2],1e-16);
  assert.equal(m.sites[1].position[2],1.25);
  S.removeOrbit(m,0);S.rebuild(m);
  assert.equal(m.groups.length,0);
  assert.equal(m.sites.length,1);
});

test('reject a collapsed Wyckoff orbit, duplicate position and invalid coefficient list',()=>{
  const m=positions(3,2,'i');
  m.symmetry.orbits[0].xyz=[0,0,0];
  assert.throws(()=>S.rebuild(m),/multiplicity/);
  assert.throws(()=>positions(3,221,'a','a'),/coincide/);
  const a=positions(2,80,'b');
  S.addExchange(a,firstShell(a)[0],'J1',[1]);
  assert.throws(()=>S.rebuild(a),/independent/);
});

function preserved(input,output) {
  close(input.cell.vectors,output.cell.vectors);
  for (const key of ['name','units','spin','spin_axes','local_fields','classical','classicalSpace'])
    assert.deepEqual(output[key],input[key]);
  assert.deepEqual(output.cell.open,input.cell.open);
  assert.equal(output.sites.length,input.sites.length);
  input.sites.forEach((s,i)=>{
    const t=output.sites[i];
    assert.equal(t.name,s.name);
    for (const key of ['position','frame','order','field']) close(t[key],s[key]);
    if (s.axes) close(t.axes,s.axes);
    if (s.anisotropy) close(t.anisotropy,s.anisotropy);
    for (const key of ['spin','referenceStrength','classicalSpace','constraintAxis','onsite'])
      assert.deepEqual(t[key],s[key]);
  });
  const directed=m=>{
    const bonds=new Map();
    for (const g of m.groups) for (const l of g.links) {
      const id=({a,b,shift})=>[a,b,...shift].join(',');
      const J=m.symmetry?l.J:M.matrix(g.J);
      bonds.set(id(l),J);bonds.set(id(M.flip(l)),M.transpose(J));
    }
    return bonds;
  };
  const before=directed(input),after=directed(output);
  assert.equal(before.size,after.size);
  for (const [k,J] of before) close(after.get(k),J);
}

test('search recognizes rotated, shifted and centred bases and keeps all directed interactions',()=>{
  for (const [id,n] of Object.entries({square:61,honeycomb:80,triangular:80,kagome:80,cubic:221,bcc:229,
      fcc:225,pyrochlore:227,diamond:227,hexagonal:191})) {
    const m=M.template(id);
    m.groups[0].J=.4;
    m.name='User model';
    const found=Constraints.search(m);
    assert.equal(found.symmetry.number,n,id);
    preserved(m,S.rebuild(M.clone(found)));
    preserved(m,Constraints.restore(S.detach(found,true)));
  }
  // A uniaxial tensor breaks cubic symmetry even on a cubic lattice.
  const m=M.template('cubic'),fitted=Constraints.search(m);
  assert.equal(fitted.symmetry.number,123);
  assert.equal(fitted.groups.length,2);
  preserved(m,fitted);
});

test('a general cell keeps origin, site labels, images, local fields and antisymmetric exchange',()=>{
  const m=M.template('honeycomb');
  m.cell.vectors=[[1.4,.1,0],[.2,.7,0],[0,0,1]];
  m.sites[0].position=[-2.134,2.4,-.23];
  m.sites[1].position=[1.25,.4,.17];
  m.sites[0].name='C';m.sites[1].field=[.5,1,0];
  m.groups[0].J=[[.3,.2,.1],[-.2,.2,0],[.1,0,-.7]];
  const found=Constraints.search(m);
  preserved(m,found);assert.equal(found.symmetry.number,1);
  found.symmetry.orbits.push({letter:'a',xyz:[.2,.8,.1]});
  S.rebuild(found);
  assert.equal(new Set(found.sites.map(s=>s.name)).size,3);
  S.removeOrbit(found,0);S.rebuild(found);
  assert.equal(found.sites[0].name,m.sites[1].name);
});

test('a moved free coordinate is identified without reordering the other sites',()=>{
  const m=positions(2,1,'a');
  m.symmetry.orbits.push({letter:'a',xyz:[.9,.3,-.5]});
  S.rebuild(m);
  const manual=S.detach(m,true);
  manual.sites[1].position=[1.25,.5,-.625];
  const next=Constraints.restore(manual);
  preserved(manual,next);
  assert.deepEqual(next.symmetry.orbits[0],m.symmetry.orbits[0]);
  assert.deepEqual(next.symmetry.orbits[1].members[0].shift,[1,0,0]);
});

test('shared tensor projection handles a nonorthogonal basis, tiny scales and forbidden couplings',()=>{
  const X=[[1,0,0],[0,0,0],[0,0,0]],Y=[[1,0,0],[0,1,0],[0,0,0]];
  const target=[[3,4,-1],[1,2,0],[0,0,9]];
  const basis=[{tensor:X},{tensor:Y}];
  close(S.project(basis,target),[1,2]);
  close(S.project(basis,target.map(r=>M.mul(r,1e-20))).map(x=>x*1e20),[1,2]);
  assert.deepEqual(S.project([],target),[]);
});

function tetrahedra() {
  const m=positions(3,227,'d');
  S.addExchange(m,firstShell(m)[0],'J1',[.2,.4,.1,-.2]);
  return S.rebuild(m);
}

test('a generic orbit carries distinct tensors and rejects broken constraints on reattachment',()=>{
  const m=tetrahedra();
  assert.equal(m.groups[0].links.length,12);
  const manual=S.detach(m,true);
  assert.ok(manual.groups.length>1);
  preserved(m,Constraints.restore(saved(manual)));
  manual.groups[1].J[0][1]+=1e-5;
  const prior=M.clone(manual);
  assert.throws(()=>Constraints.restore(manual),/exchange tensors/);
  assert.deepEqual(manual,prior);
});

test('local single-ion tensors follow the orbit and survive a project round trip',()=>{
  const m=tetrahedra();
  m.symmetry.orbits[0].anisotropy=S.single_ion(m,0).basis.map(()=>0);
  S.rebuild(m);
  C.set_anisotropy(m,2,true,'zz',-.18);
  S.rebuild(m);
  for (let i=0;i<4;i++) close(C.anisotropy(m,i,true).tensor,[[0,0,0],[0,0,0],[0,0,-.18]]);
  const manual=saved(S.detach(m,true));
  preserved(m,Constraints.restore(manual));
  manual.sites[0].anisotropy[1][1]+=.05;
  assert.throws(()=>Constraints.restore(manual),/anisotropy|tensor/);
});

test('doublet constraints update the allowed exchange and moment components',()=>{
  const m=tetrahedra();
  const states=S.site_info(m,0).doublets();
  assert.deepEqual(states.map(s=>s.kramers),[true,true,false]);
  for (const [i,d] of states.entries()) {
    const next=S.set_doublet(M.clone(m),0,d.key);
    assert.equal(next.symmetry.orbits[0].g.length,[2,2,1][i]);
    assert.equal(next.symmetry.terms[0].values.length,[4,4,3][i]);
    const restored=Constraints.restore(saved(S.detach(next,true)));
    assert.equal(restored.symmetry.orbits[0].doublet,d.key);
    preserved(next,restored);
  }
});

test('an ordering-vector supercell preserves GLC site choices and the physical momentum',()=>{
  const m=positions(2,61,'a');
  const shell=firstShell(m)[0];
  S.addExchange(m,shell,'J1',shell.basis.map((_,i)=>Number(!i)));
  S.rebuild(m);
  m.sites[0].spin=2.5;
  m.sites[0].referenceStrength=.7;
  const shape=Supercell.geometry(m,'wave',[.5,.5,0]);
  const next=Supercell.build(m,shape,[0,1,0]);
  assert.equal(next.sites.length,2);
  assert.equal(next.groups[0].links.length,4);
  close(next.sites[1].order,M.mul(next.sites[0].order,-1));
  next.sites[1].referenceStrength=1.3;
  preserved(next,S.rebuild(saved(next)));
  preserved(next,Constraints.restore(saved(S.detach(next,true))));
  const q=[.5,.125,0],plan={path:[{q,label:'A'}],momenta:[q]};
  const remapped=Supercell.remapPlan(plan,shape.rows);
  const before=C.reciprocal(m,'cartesian').show(q);
  close(C.reciprocal(next,'cartesian').show(remapped.path[0].q),before);
  close(C.reciprocal(next,'cartesian').show(remapped.momenta[0]),before);
  assert.deepEqual(plan.path[0].q,[.5,.125,0]);
});

test('resizing a symmetry supercell retains spin overrides and per-copy reference fields',()=>{
  for (const classical of [false,true]) {
    const m=positions(2,61,'a');
    m.classical=classical;
    const settings=classical?{classicalSpace:'classical_planar',constraintAxis:[0,1,0]}:
      {spin:2.5,onsite:Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>i===j?i:0))};
    Object.assign(m.sites[0],settings,{referenceStrength:1.3});
    const repeated=Supercell.build(m,Supercell.geometry(m,'repeat',[2,1,1]));
    repeated.sites[1].order=[1,0,0];
    delete repeated.sites[1].referenceStrength;
    const prev=Supercell.previous(saved(repeated));
    preserved(m,prev.parent);
    const shape=Supercell.geometry(prev.parent,'repeat',[3,1,1]);
    const resized=Supercell.resize(repeated,prev,shape,'repeat');
    for (const site of resized.sites) {
      for (const [key,value] of Object.entries(settings)) assert.deepEqual(site[key],value);
    }
    assert.deepEqual(resized.sites.map(s=>s.referenceStrength),[1.3,undefined,1.3]);
    assert.deepEqual(resized.sites[1].order,[1,0,0]);
    const key=classical?'constraintAxis':'onsite';
    assert.notEqual(resized.sites[0][key],repeated.sites[0][key]);
    preserved(resized,S.rebuild(saved(resized)));
  }
});

test('editing a manual repeat preserves independent reference strengths',()=>{
  const base=M.template('chain');
  const two=Supercell.geometry(base,'repeat',[2,1,1]);
  const repeated=Supercell.resize(base,null,two,'repeat');
  repeated.sites[1].referenceStrength=2;
  const prev=Supercell.previous(saved(repeated));
  const three=Supercell.geometry(prev.parent,'repeat',[3,1,1]);
  const resized=Supercell.resize(repeated,prev,three,'repeat');
  assert.deepEqual(resized.sites.map(s=>s.referenceStrength),[undefined,2,undefined]);
});

test('example models retain all bonds, frames and fields across project and symmetry edits',()=>{
  for (const {id} of E.entries) {
    const {model:m}=E.project(id);
    preserved(m,M.validate(saved(m)));
    if (!m.symmetry) continue;
    const free=S.detach(m,true);
    preserved(m,free);
    preserved(m,Constraints.restore(saved(free)));
    for (const [i,g] of m.groups.entries()) {
      const analysis=S.group_analysis(m,i),values=m.symmetry.terms[i].values;
      for (const form of ['cartesian','spherical']) for (const local of [false,true]) {
        for (const [j,{a,b,J}] of g.links.entries()) {
          const {items,images,entries}=C.exchange(m,analysis,values,local,form,j);
          const tensor=local?C.transform(C.spin(m,a),J,C.spin(m,b)):J;
          const target=form==='cartesian'?tensor.flat().map(x=>[x,0]):C.spherical(tensor.flat());
          close(entries,target);
          const rebuilt=images.reduce((v,col,k)=>M.add(v,M.mul(col.flat(),items[k].value)),Array(18).fill(0));
          close(rebuilt,target.flat());
        }
      }
    }
  }
});

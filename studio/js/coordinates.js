"use strict";
// Changes of editor coordinates. The model keeps its original spin basis,
// irrespective of which axes or operator basis is being inspected.
const Coordinates=(()=>{
  const M=typeof module!=='undefined'?require('./model.js'):Model;
  const S=typeof module!=='undefined'?require('./symmetry.js'):Symmetry;
  const {identity,transpose,dot,sub,mul,add}=M;
  const apply=(a,x)=>a.map(r=>dot(r,x));
  const product=(a,b)=>a.map(r=>apply(transpose(b),r));
  const transform=(left,x,right)=>product(product(left,x),transpose(right));
  // Model vectors are direct lattice rows. A reciprocal coordinate is the
  // phase in cycles along one such row. Pass through the lab frame without
  // folding Q, including for lifted points and repeated magnetic cells.
  function reciprocal(m,requested='primitive',path=false) {
    // Early plans only used this flag for display. The vectors themselves
    // are already stored in the correct reciprocal cell, including History.
    if (requested==='scaled') requested='cartesian';
    const cell=path?M.momentum_cell(m.cell):m.cell;
    const basis=requested==='conventional'&&!m.symmetry?'primitive':requested;
    const current=m.symmetry?.supercells?'Supercell':path&&m.cell.open?'Periodic':'Primitive';
    const axes=path?M.periodic_axes(m.cell):[0,1,2].slice(0,cell.dimension);
    if (basis==='primitive') return {basis,current,label:current,axes,
      show:q=>q.slice(),read:q=>q.slice(),columns:'h,k,l'};
    let target,label,columns;
    if (basis==='conventional') {
      const {params,setting}=m.symmetry;
      const geo=S.geometry(cell.dimension,S.byModel(m),params,setting);
      // x_prim = C x_conv for fractional positions, so A_conv = Cᵀ A_prim.
      target=product(transpose(geo.fromConventional),geo.vectors);
      label='Conventional';
      columns='H_conventional,K_conventional,L_conventional';
    } else {
      M.ensure(basis==='cartesian','Choose a reciprocal coordinate system.');
      const scale=2*Math.PI/m.units;
      target=identity.map(r=>mul(r,scale));
      label='Cartesian';
      columns='Qx_A^-1,Qy_A^-1,Qz_A^-1';
    }
    const forward=product(target,transpose(M.reciprocal(cell)));
    const backward=product(cell.vectors,transpose(M.reciprocal({vectors:target})));
    // Zero cancellations to roundoff only. Do not snap to a momentum grid.
    const convert=(A,q)=>A.map(row=>{
      const x=dot(row,q),scale=row.reduce((s,a,i)=>s+Math.abs(a*q[i]),0);
      return Math.abs(x)<=16*Number.EPSILON*scale?0:x;
    });
    return {basis,current,label,columns,axes:[0,1,2].slice(0,cell.dimension),
      show:q=>convert(forward,q),read:q=>convert(backward,q)};
  }
  const spin=(m,i)=>product(M.site_axes(m.sites[i]),m.spin_axes||identity);
  const moment=(m,i)=>transform(M.site_axes(m.sites[i]),m.sites[i].frame,spin(m,i));
  const matrix=v=>[v.slice(0,3),v.slice(3,6),v.slice(6,9)];
  // As in Vista, S^+ = S^x + i S^y. Row operators (+,-,z), columns
  // (-,+,z). These are signed Hamiltonian coefficients, including 1/2.
  function spherical([xx,xy,xz,yx,yy,yz,zx,zy,zz]) {
    const a=[(xx+yy)/4,(xy-yx)/4],b=[(xx-yy)/4,-(xy+yx)/4];
    const c=[xz/2,-yz/2],d=[zx/2,-zy/2],conj=([r,i])=>[r,-i];
    return [a,b,c,conj(b),conj(a),conj(c),conj(d),d,[zz,0]];
  }
  const order=[0,4,8,1,2,5,3,6,7];
  const pairs=['zz','+-','++','z+','+z'];
  function coordinates(v,form) {
    if (form!=='spherical') return order.map(i=>v[i]);
    const s=spherical(v);
    return [v[8],...s[0],...s[1],...s[7],...s[2]];
  }
  // Row reduction with the inverse change of parameters carried along.
  // Pivot entries are precisely the fields a user can edit independently.
  function basis(columns,values,form,letter) {
    const rows=columns.map((C,i)=>[...coordinates(C,form),...columns.map((_,j)=>Number(i===j))]);
    const pivots=[];
    for (let c=0;c<9&&pivots.length<rows.length;c++) {
      const n=pivots.length;
      let best=n;
      for (let j=n+1;j<rows.length;j++) if (Math.abs(rows[j][c])>Math.abs(rows[best][c])) best=j;
      if (Math.abs(rows[best][c])<1e-9) continue;
      [rows[n],rows[best]]=[rows[best],rows[n]];
      rows[n]=mul(rows[n],1/rows[n][c]);
      for (let j=0;j<rows.length;j++) if (j!==n) rows[j]=sub(rows[j],mul(rows[n],rows[j][c]));
      pivots.push(c);
    }
    M.ensure(pivots.length===values.length,'Cannot resolve the independent tensor components.');
    return pivots.map((c,i)=>{
      const k=order[c],pair=Math.ceil(c/2),imag=c>0&&c%2===0;
      const indices=form==='spherical'?pairs[pair]:'xyz'[Math.floor(k/3)]+'xyz'[k%3];
      const complex=form==='spherical'&&pair>0&&pivots.some(t=>t!==c&&Math.ceil(t/2)===pair);
      const part=imag&&form==='spherical'?'Im':complex?'Re':'';
      return {indices,letter,part,weights:rows[i].slice(9),
        value:dot(columns.map(v=>coordinates(v,form)[c]),values)};
    });
  }
  function update(values,item,value) {
    const result=add(values,mul(item.weights,value-item.value));
    M.ensure(result.every(Number.isFinite),'Choose a finite tensor component.');
    return result;
  }
  function g_controls(m,i) {
    const ref=m.sites.findIndex(s=>s.orbit===i),A=M.site_axes(m.sites[ref]);
    const terms=S.moment_basis(m,i);
    const values=m.symmetry.orbits[i].g??terms.map(t=>t.initial);
    return {values,items:basis(terms.map(t=>transform(A,t.tensor,A).flat()),values,'cartesian','g')};
  }
  function exchange_columns(m,analysis,index,local) {
    const {a,b}=analysis.members[index].link;
    return S.imageBasis(analysis,index).map(([,v])=>local?transform(spin(m,a),matrix(v),spin(m,b)).flat():v);
  }
  const combine=(columns,values)=>columns.reduce((sum,t,k)=>add(sum,mul(t,values[k])),Array(9).fill(0));
  // Project in the displayed bond's frame. Each column is the image of one
  // independent parent parameter, including for translated magnetic copies.
  function fit_exchange(m,analysis,index,local,entries) {
    M.ensure(entries.length===9&&entries.every(Number.isFinite),'Enter nine finite matrix elements.');
    const columns=exchange_columns(m,analysis,index,local);
    const values=S.project(columns.map(c=>({tensor:matrix(c)})),matrix(entries));
    const projected=combine(columns,values);
    M.ensure(projected.every(Number.isFinite),'Exchange values are out of range.');
    const tolerance=1e-12*Math.max(...entries.map(Math.abs),...projected.map(Math.abs));
    const deviations=sub(entries,projected).map(Math.abs);
    return {values,projected,deviations,tolerance};
  }
  function exchange(m,analysis,values,local,form,index=0) {
    const ref=exchange_columns(m,analysis,0,local),target=index?exchange_columns(m,analysis,index,local):ref;
    const items=basis(ref,values,form,'J');
    const convert=t=>form==='spherical'?spherical(t):t.map(x=>[x,0]);
    return {items,entries:convert(combine(target,values)),images:items.map(t=>convert(combine(target,t.weights)))};
  }
  function anisotropy(m,index,local) {
    const s=m.sites[index],A=local?spin(m,index):identity;
    const tensor=transform(A,s.anisotropy,A);
    if (!m.symmetry) return {tensor,A};
    const i=s.orbit,analysis=S.single_ion(m,i),values=m.symmetry.orbits[i].anisotropy;
    const parent=S.parent(m),layout=m.symmetry.supercells?.[0].layout;
    const ref=layout?layout.findIndex(t=>t.index===index%layout.length)%parent.sites.length:
      index%parent.sites.length;
    const j=analysis.members.findIndex(t=>t.link.a===ref);
    const columns=S.imageBasis(analysis,j).map(([,v])=>transform(A,matrix(v),A).flat());
    return {tensor,items:basis(columns,values,'cartesian','K'),values};
  }
  function set_anisotropy(m,index,local,indices,x) {
    const s=m.sites[index],{tensor,A,items,values}=anisotropy(m,index,local);
    if (items) {
      const item=items.find(t=>t.indices===indices);
      M.ensure(item,'This entry follows from site symmetry.');
      m.symmetry.orbits[s.orbit].anisotropy=update(values,item,x);
    } else {
      const [i,j]=[...indices].map(c=>'xyz'.indexOf(c));
      tensor[i][j]=tensor[j][i]=x;
      s.anisotropy=M.symmetric(transform(transpose(A),tensor,transpose(A)));
    }
  }
  return {reciprocal,anisotropy,set_anisotropy,spin,moment,apply,transform,spherical,update,g_controls,exchange,fit_exchange,matrix};
})();
if (typeof module!=='undefined') module.exports=Coordinates;

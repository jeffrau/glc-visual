"use strict";
// Reciprocal Wigner-Seitz construction and CDML convention as in Vista.
// All geometry is Cartesian, without the common factor 2π / length unit.
const Zone=(()=>{
  const M=typeof module!=='undefined'?require('./model.js'):Model;
  const S=typeof module!=='undefined'?require('./symmetry.js'):Symmetry;
  const table=typeof module!=='undefined'?require('./zone-points.js'):zone_points;
  const {norm,add,sub,dot,mul,cross,unit,cartesian,reciprocal}=M;
  // Reduce the basis before forming face bisectors, so a skew primitive
  // cell doesn't require a large, arbitrarily truncated neighbour search.
  function normals(vectors) {
    const d=vectors.length;
    let b=vectors.slice();
    for (let step=0;step<128;step++) {
      b.sort((a,c)=>norm(a)-norm(c));
      let changed=false;
      for (let j=1;j<d;j++) for (let i=j-1;i>=0;i--) {
        const x=dot(b[i],b[j])/dot(b[i],b[i]);
        if (Math.abs(x)>.5000000001) {
          b[j]=sub(b[j],mul(b[i],Math.round(x)));changed=true;
        }
      }
      if (!changed) break;
    }
    if (d===2 && dot(...b)>0) b[1]=mul(b[1],-1);
    // Selling reduction in dimension three. Subset sums of an obtuse
    // superbase include every Voronoi-relevant reciprocal translation.
    b.push(mul(b.reduce(add),-1));
    if (d===3) for (let step=0;step<256;step++) {
      let pair;
      for (let i=0;i<4;i++) for (let j=i+1;j<4;j++)
        if (dot(b[i],b[j])>1e-12*norm(b[i])*norm(b[j])) pair=[i,j];
      if (!pair) break;
      const [i,j]=pair;
      b=b.map((v,k)=>k===i?mul(v,-1):k===j?v:add(v,b[i]));
      M.ensure(step<255,'Cannot reduce this reciprocal cell.');
    }
    const out=[];
    for (let mask=1;mask<(1<<b.length)-1;mask++)
      out.push(b.filter((_,i)=>mask&(1<<i)).reduce(add));
    return out;
  }
  function around(points,axis) {
    const center=mul(points.reduce(add),1/points.length);
    const u=unit(sub(points[0],center)),v=cross(unit(axis),u);
    const angle=p=>Math.atan2(dot(v,sub(p,center)),dot(u,sub(p,center)));
    return points.sort((a,b)=>angle(a)-angle(b));
  }
  function polyhedron(cell) {
    const d=cell.dimension,b=reciprocal(cell).slice(0,d);
    const planes=normals(b).map(v=>({v,limit:dot(v,v)/2}));
    if (d===1) return {planes,vertices:planes.map(({v})=>mul(v,.5)),faces:[]};
    const vertices=[],faces=[],eps=1e-8*Math.min(...planes.map(p=>norm(p.v)));
    const plane_normal=d===2?unit(cross(...b)):null;
    function intersect(chosen) {
      const vectors=chosen.map(p=>p.v),rhs=chosen.map(p=>p.limit);
      if (d===2) {vectors.push(plane_normal);rhs.push(0);}
      const [a,b,c]=vectors.map(unit);
      if (Math.abs(dot(a,cross(b,c)))<1e-10) return;
      const point=cartesian({vectors:reciprocal({vectors})},rhs);
      if (planes.some(({v,limit})=>dot(point,v)>limit*(1+1e-8))) return;
      if (!vertices.some(v=>norm(sub(v,point))<eps)) vertices.push(point);
    }
    planes.forEach((p,i)=>{
      for (let j=0;j<i;j++) {
        if (d===2) intersect([p,planes[j]]);
        else for (let k=0;k<j;k++) intersect([p,planes[j],planes[k]]);
      }
    });
    M.ensure(vertices.length>=3,'Unable to construct the Brillouin zone for this cell.');
    if (d===2) {
      faces.push({normal:plane_normal,points:around(vertices,plane_normal)});
    }
    else for (const {v,limit} of planes) {
      const points=vertices.filter(p=>Math.abs(dot(p,v)-limit)<limit*1e-8);
      if (points.length>=3) faces.push({normal:unit(v),points:around(points,v)});
    }
    return {planes,vertices,faces};
  }
  const near=(a,b)=>Math.abs(a-b)<1e-7;
  function representatives(m) {
    const {dimension:d,vectors:[a,b,c]}=m.cell;
    const [ab,bc,ca]=[[a,b],[b,c],[c,a]].map(([u,v])=>dot(unit(u),unit(v)));
    const equal=near(norm(a)/norm(b),1),cubic=equal&&near(norm(b)/norm(c),1);
    const all=x=>[ab,bc,ca].every(v=>near(v,x));
    const gamma=['Γ',0,0,0],x=['X',.5,0,0],mid=['M',.5,.5,0];
    if (d===1) return [gamma,x,['X′',-.5,0,0]];
    if (d===2) {
      if (equal && near(Math.abs(ab),.5))
        return [gamma,['M',.5,0,0],['K',ab>0?2/3:1/3,1/3,0],['K′',1/3,ab>0?2/3:-1/3,0]];
      return [gamma,x,equal&&near(ab,0)?mid:['S',.5,.5,0],['Y',0,.5,0]];
    }
    let key;
    const declared=m.symmetry&&!m.symmetry.supercells;
    if (declared) key=table.lattice[m.symmetry.number];
    else if (cubic && all(.5)) key='cF';
    else if (cubic && all(-1/3)) key='cI';
    else if (all(0)) key=cubic?'cP m-3m':equal?'tP':'oP';
    else if (equal && near(ab,-.5)&&near(bc,0)&&near(ca,0)) key='hP';
    else key='aP';
    // Use the same star arms as the starter paths, plus K and U on FCC.
    if (key.startsWith('cP')) return [gamma,x,mid,['R',.5,.5,.5]];
    if (key==='cI') return [gamma,['H',-.5,.5,.5],['N',.5,0,0],['P',.25,.25,.25]];
    const P=S.centering[declared?S.byModel(m).centering:key[1]];
    const rows=table[key].slice();
    if (key==='cF') rows.push(['K',.75,.75,0],['U',.25,1,.25]);
    return rows.map(([label,...q])=>[label,...P.map(v=>dot(v,q))]);
  }
  const cache=new WeakMap();
  function geometry(m) {
    if (cache.has(m)) return cache.get(m);
    const cell=M.reduced_cell(m.cell),axes=M.periodic_axes(m.cell);
    M.ensure(axes.length,'A finite cluster has no Brillouin zone.');
    const zone=polyhedron(cell),vectors=reciprocal(cell);
    const markers=m.cell.open && axes.length===1?
      [['−π',-.5,0,0],['Γ',0,0,0],['π',.5,0,0]]:representatives(cell===m.cell?m:{cell});
    zone.points=markers.map(([label,...hkl])=>{
      let q=cartesian({vectors},hkl);
      // Fold only the suggested markers. User-entered Q stays lifted.
      for (let i=0;i<128;i++) {
        const cut=zone.planes.find(({v,limit})=>dot(q,v)>limit*(1+1e-9));
        if (!cut) break;
        const t=Math.round(dot(q,cut.v)/(2*cut.limit));
        q=sub(q,mul(cut.v,t));
        hkl=sub(hkl,cell.vectors.map(a=>Math.round(dot(a,cut.v))*t));
      }
      const row=[label,0,0,0];
      axes.forEach((axis,i)=>row[axis+1]=hkl[i]);
      return {q,row};
    });
    cache.set(m,zone);
    return zone;
  }
  // A lattice isometry permutes the translations across the zone's facets.
  // Images of two independent normals determine the in-plane action. In
  // three dimensions try both signs of the perpendicular as well. Retain
  // only maps preserving the primitive lattice, even in a skew basis.
  function lattice_maps(cell,neighbours) {
    const d=cell.dimension,basis=reciprocal(cell).slice(0,d);
    function frame(a,b) {
      const x=unit(a),z=unit(cross(x,unit(b)));
      return [x,cross(z,x),z];
    }
    const a=neighbours[0],angle=v=>dot(unit(a),unit(v));
    const b=neighbours.reduce((u,v)=>Math.abs(angle(u))<Math.abs(angle(v))?u:v);
    const source=frame(a,b),maps=[];
    for (const u of neighbours) for (const v of neighbours) {
      if (!near(norm(u)/norm(a),1)||!near(norm(v)/norm(b),1)||
          !near(dot(unit(u),unit(v)),angle(b))) continue;
      const [x,y,z]=frame(u,v);
      for (const sign of d===2?[1]:[1,-1]) {
        const image={vectors:[x,y,mul(z,sign)]};
        const map=basis.map(g=>{
          const rotated=cartesian(image,source.map(e=>dot(e,g)));
          return cell.vectors.slice(0,d).map(r=>dot(r,rotated));
        });
        if (map.every(row=>row.every(t=>near(t,Math.round(t)))))
          maps.push(map.map(row=>row.map(Math.round)));
      }
    }
    return maps;
  }

  // Keep the short list of suggested waypoints separate from the complete
  // picker. Keys are lifted primitive coordinates, never reduced modulo 1.
  const pickers=new WeakMap();
  function picker(m,extended) {
    const zone=geometry(m),cached=pickers.get(zone);
    if (cached) return extended?cached.shell:cached.central;
    const axes=M.periodic_axes(m.cell),d=axes.length;
    if (d===1) return {points:zone.points.map(p=>({...p,primary:true})),offsets:[]};
    const cell=M.reduced_cell(m.cell),vectors=reciprocal(cell);
    const neighbours=zone.planes.filter(({v,limit})=>
      zone.vertices.filter(p=>Math.abs(dot(p,v)-limit)<limit*1e-8).length>=d
    ).map(({v})=>v);
    const shifts=neighbours.map(v=>cell.vectors.slice(0,d).map(a=>Math.round(dot(a,v))));
    const reduced=p=>axes.map(i=>p.row[i+1]);
    const key=h=>h.map(x=>Math.round(x*1e8)).join(',');
    const cart=h=>cartesian({vectors:vectors.slice(0,d)},h);
    const points=new Map();
    function insert(label,h,primary=false,outer=false) {
      const id=key(h);
      if (points.has(id)) return;
      const row=[label,0,0,0];
      axes.forEach((axis,i)=>row[axis+1]=h[i]||0);
      points.set(id,{row,q:cart(h),primary,outer});
    }
    for (const p of zone.points) insert(p.row[0],reduced(p),true);
    const maps=lattice_maps(cell,neighbours);
    for (const p of zone.points) for (const map of maps) {
      const h=reduced(p),image=h.map((_,i)=>h.reduce((s,t,j)=>s+t*map[j][i],0));
      // In a hexagon, preserve the two separately named valleys K and K′.
      const direct=d===2 && zone.points.find(t=>sub(image,reduced(t)).every(x=>near(x,Math.round(x))));
      insert((direct||p).row[0],image);
    }
    // Points on a facet also belong to the cell across it. Iterating
    // newly inserted points includes corners shared by multiple cells.
    for (const p of points.values()) neighbours.forEach((v,i)=>{
      if (near(2*dot(p.q,v)/dot(v,v),1)) insert(p.row[0],sub(reduced(p),shifts[i]));
    });
    const central={points:[...points.values()],offsets:[]};
    // Include the four corner neighbours of a rectangular 2D lattice.
    // In 3D show only cells that share an entire face.
    if (d===2 && neighbours.length===4)
      for (const v of zone.vertices) shifts.push(cell.vectors.slice(0,d).map(a=>Math.round(2*dot(a,v))));
    for (const shift of shifts) for (const p of central.points)
      insert(p.row[0],add(reduced(p),shift),false,true);
    const shell={points:[...points.values()],offsets:shifts.map(cart)};
    pickers.set(zone,{central,shell});
    return extended?shell:central;
  }
  return {geometry,polyhedron,normals,picker};
})();
if (typeof module!=='undefined') module.exports=Zone;

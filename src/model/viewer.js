import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { add, cartesian, norm, shellOf } from './geometry.js';
import { $, el, tex } from '../ui/math.js';
import { sameBond } from './lattices.js';

const palette = ['#266b82','#bd6336','#706a9d','#438775','#b69244','#9c5570'];
const rods = ['#708290','#3c897f','#bb764e','#8473a6','#938c58','#94637d'];
const v3 = p => new T.Vector3(...p);
const indices = n => Array.from({length:2*n+1},(_,k)=>k-n);
const zero = [0,0,0];
const nodeId = (id, shift) => [id,...shift].join('/');

// A finite patch of complete cells. Test both endpoints before drawing an
// edge. Each translated edge still addresses one editable model bond.
function patch(model, radius, shells, preview, selected) {
  const {cell,sites} = model;
  const pos = (site,shift) => v3(cartesian(cell,add(site.position,shift)));
  const nodes = new Map(), edges = [];
  const links = preview ? shells[preview-1].links : model.bonds;
  const reference = Math.max(1e-9,shells[0]?.distance ||
    Math.min(...cell.vectors.slice(0,cell.dimension).map(norm)));
  const scale = reference*.153;
  const translations = [];
  for (const i of indices(cell.dimension === 1 && radius ? radius*2 : radius))
    for (const j of indices(cell.dimension > 1 ? radius : 0))
      for (const k of indices(cell.dimension === 3 ? radius : 0)) translations.push([i,j,k]);
  for (const shift of translations) for (const [index,site] of sites.entries()) {
    const home = !shift.some(Boolean);
    nodes.set(nodeId(site.id,shift), {site,shift,home, point:pos(site,shift),
      color:palette[index%palette.length], radius:scale*(home ? 1.16 : 1)});
  }
  function endpoint(id,shift) {
    const key = nodeId(id,shift);
    if (!nodes.has(key)) nodes.set(key, {site:sites[id],shift,home:false,
      point:pos(sites[id],shift), color:palette[+id%palette.length], radius:scale});
    return nodes.get(key);
  }
  for (const link of links) {
    const group = preview || shellOf(shells,link);
    const highlight = selected && sameBond(selected,link);
    for (const shift of translations) {
      const end = add(shift,link.shift);
      const a = nodes.get(nodeId(link.a,shift));
      let b = nodes.get(nodeId(link.b,end));
      // Always show the full coordination of the home cell, both ways.
      if (!b && a.home) b = endpoint(link.b,end);
      if (b) edges.push({a,b,link,group,highlight,color:highlight?'#d59a28':rods[((group||6)-1)%rods.length],
        radius:scale*(highlight ? .43 : .24)});
    }
    const reverse = link.shift.map(x => -x);
    if (!translations.some(t => t.every((v,i) => v === reverse[i]))) {
      edges.push({a:endpoint(link.a,reverse), b:nodes.get(nodeId(link.b,zero)),link,group,highlight,
        color:highlight?'#d59a28':rods[((group||6)-1)%rods.length],radius:scale*(highlight?.43:.24)});
    }
  }
  if (preview && $('preview-center').value!=='all') {
    const id=$('preview-center').value;
    const center=nodes.get(nodeId(id,zero));
    const connections=edges.filter(e=>e.a===center || e.b===center);
    return {nodes:[...new Set([center,...connections.flatMap(e=>[e.a,e.b])])], edges:connections, scale};
  }
  return {nodes:[...nodes.values()],edges,scale};
}

export function latticeViewer({pickSite,pickBond}) {
  const frame = $('scene'), canvas = $('crystal'), labels = $('labels');
  const scene = new T.Scene();
  scene.background = new T.Color(0xffffff);
  const world = new T.Group();
  scene.add(world, new T.HemisphereLight(0xffffff,0xd5dbe8,1.65));
  const sun = new T.DirectionalLight(0xfff8f1,2.15);
  scene.add(sun);
  const ball = new T.SphereGeometry(1,32,24), stick = new T.CylinderGeometry(1,1,1,20);
  let renderer;
  // A camera-projected canvas fallback keeps the viewer usable without WebGL.
  const gl = canvas.getContext('webgl2',{antialias:true,alpha:false});
  if (gl) {
    renderer = new T.WebGLRenderer({canvas,context:gl,antialias:true});
    renderer.setPixelRatio(Math.min(2,devicePixelRatio));
  }
  const ctx = gl ? null : canvas.getContext('2d');
  const ray = new T.Raycaster(), mouse = new T.Vector2();
  const material = new Map();
  function mat(color) {
    if (!material.has(color)) material.set(color,new T.MeshPhongMaterial({color,shininess:42,specular:0x696969}));
    return material.get(color);
  }
  let camera, controls, model, shells, info, preview, chosen, dimension, extent, centre, radius;
  let annotations = [], wires = [], width, height, raf, down, pendingFit=false;
  const axis = $('triad').getContext('2d');
  const fill = (text, color) => { axis.fillStyle = color; axis.fillText(text,0,0); };
  function triad() {
    axis.clearRect(0,0,160,160);
    const q = camera.quaternion.clone().invert();
    const dirs = [[1,0,0],[0,1,0],[0,0,1]].map((p,i)=>({p:v3(p).applyQuaternion(q),i}));
    for (const {p,i} of dirs.sort((a,b)=>a.p.z-b.p.z)) {
      const color = ['#af493e','#39865d','#40689b'][i];
      axis.save();
      axis.translate(74,83);
      axis.lineWidth=3; axis.strokeStyle=color;
      axis.beginPath(); axis.moveTo(0,0); axis.lineTo(44*p.x,-44*p.y); axis.stroke();
      axis.translate(44*p.x,-44*p.y);
      axis.beginPath(); axis.arc(0,0,4,0,2*Math.PI); axis.fillStyle=color; axis.fill();
      axis.translate(p.x*18, -p.y*18+(Math.abs(p.z)>.97?13:0));
      axis.font='italic 24px KaTeX_Main, serif'; axis.textAlign='center';
      fill('xyz'[i],color);
      axis.restore();
    }
  }
  function screen(point) {
    const p = point.clone().project(camera);
    return [(p.x+1)*width/2,(1-p.y)*height/2,p.z];
  }
  function paintCanvas() {
    const dpi = canvas.width/width;
    ctx.setTransform(dpi,0,0,dpi,0,0);
    ctx.clearRect(0,0,width,height);
    const projected = point => screen(point);
    const size = p => camera.isPerspectiveCamera ?
      height / (2*Math.tan(camera.fov*Math.PI/360) * -p.clone().applyMatrix4(camera.matrixWorldInverse).z) :
      height*camera.zoom/(camera.top-camera.bottom);
    const pieces = [];
    for (const {a,b} of wires) pieces.push({a:screen(a),b:screen(b), color:'#455565',w:1,wire:true});
    for (const edge of info.edges) {
      const a = edge.a.point, b = edge.b.point, steps = dimension===3 ? 5 : 1;
      for (let i=0;i<steps;i++) pieces.push({a:screen(a.clone().lerp(b,i/steps)),
        b:screen(a.clone().lerp(b,(i+1)/steps)),color:edge.color,w:2*edge.radius*size(a)});
    }
    const z = p => p.b ? (p.a[2]+p.b[2])/2 : p.a[2];
    for (const n of info.nodes) pieces.push({a:projected(n.point), color:n.color, r:n.radius*size(n.point)});
    for (const {a:[x,y],b,color,r,w,wire} of pieces.sort((a,b)=>z(b)-z(a))) {
      ctx.beginPath();
      if (b) {
        const dx=b[0]-x,dy=b[1]-y,length=Math.hypot(dx,dy)||1;
        const u=w*dy/length/2,v=-w*dx/length/2;
        const gradient=ctx.createLinearGradient(x-u,y-v,x+u,y+v);
        gradient.addColorStop(0,color); gradient.addColorStop(.65,'#c5d2da'); gradient.addColorStop(1,color);
        ctx.setLineDash(wire?[5,4]:[]); ctx.lineCap='round';
        ctx.strokeStyle=wire||w>6?color:gradient; ctx.lineWidth=w;
        ctx.moveTo(x,y); ctx.lineTo(b[0],b[1]); ctx.stroke();
      } else if (r>0) {
        const g=ctx.createRadialGradient(x-r*.32,y-r*.42,0,x,y,r);
        g.addColorStop(0,'#ecf4f6'); g.addColorStop(.38,color);
        g.addColorStop(.84,new T.Color(color).multiplyScalar(.44).getStyle());
        g.addColorStop(1,color); ctx.fillStyle=g; ctx.arc(x,y,r,0,2*Math.PI); ctx.fill();
      }
    }
  }
  function render() {
    raf = null;
    if (!model || !frame.clientWidth || !width || pendingFit) return;
    camera.updateMatrixWorld();
    world.updateMatrixWorld(true);
    sun.position.set(-.45,.85,1).applyQuaternion(camera.quaternion);
    if (renderer) renderer.render(scene,camera);
    else paintCanvas();
    for (const {item,point} of annotations) {
      const [x,y,z]=screen(point);
      item.hidden = z>1 || z< -1;
      item.style.transform = `translate(${x+12}px,${y-29}px)`;
    }
    triad();
  }
  function schedule() { raf ??= requestAnimationFrame(render); }
  function resize() {
    if (!camera || !frame.clientHeight || !frame.clientWidth) return;
    width=frame.clientWidth; height=frame.clientHeight;
    if (renderer) renderer.setSize(width,height,false);
    else {canvas.width=width*Math.min(2,devicePixelRatio);canvas.height=height*Math.min(2,devicePixelRatio);}
    const aspect=width/height;
    if (camera.isPerspectiveCamera) camera.aspect=aspect;
    else {
      const half = extent/Math.min(1,aspect);
      Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});
    }
    camera.updateProjectionMatrix();
    schedule();
  }
  function view(direction) {
    if (!model) return;
    // Restoring a model in Series happens before its stage is visible.
    // Fit to the new projection once it has dimensions.
    pendingFit=!frame.clientWidth || !frame.clientHeight;
    if (pendingFit) return;
    const vectors = model.cell.vectors;
    const dir = direction ? v3(vectors[direction-1]) : dimension===3 ? new T.Vector3(1.15,-1.65,1.05)
      : v3(vectors[0]).cross(v3(vectors[1]));
    dir.normalize();
    controls?.dispose();
    camera = dimension===3 && $('perspective').checked ?
      new T.PerspectiveCamera(34,1,extent*.005,extent*120) : new T.OrthographicCamera(-1,1,1,-1,extent*.005,extent*120);
    camera.position.copy(centre).addScaledVector(dir,extent*(camera.isPerspectiveCamera?3.6:5));
    if (dimension===3) camera.up.set(...(Math.abs(dir.z)>.98?[0,1,0]:[0,0,1]));
    else camera.up.copy(dir).cross(v3(vectors[0])).normalize();
    controls = new OrbitControls(camera,canvas);
    controls.target.copy(centre);
    controls.enableRotate=dimension===3;
    controls.mouseButtons.LEFT=dimension===3 ? T.MOUSE.ROTATE : T.MOUSE.PAN;
    controls.touches.ONE=dimension===3 ? T.TOUCH.ROTATE : T.TOUCH.PAN;
    controls.screenSpacePanning=true;
    controls.minZoom=.1; controls.maxZoom=40;
    controls.minDistance=extent*.1; controls.maxDistance=extent*60;
    controls.addEventListener('change',schedule);
    controls.update();
    resize();
    if (!camera.isPerspectiveCamera && width && height) {
      camera.updateMatrixWorld();
      const vertices=info.nodes.map(n=>n.point).concat(wires.flatMap(w=>[w.a,w.b]));
      const rect=new T.Box3().setFromPoints(vertices.map(p=>p.clone().applyMatrix4(camera.matrixWorldInverse)));
      const size=rect.getSize(new T.Vector3());
      const r=info.scale*3;
      const mid=rect.getCenter(new T.Vector3());
      const delta=new T.Vector3(mid.x,mid.y,0).applyQuaternion(camera.quaternion);
      camera.position.add(delta); controls.target.add(delta);
      camera.zoom=.88*Math.min((camera.right-camera.left)/(size.x+r),(camera.top-camera.bottom)/(size.y+r));
      camera.updateProjectionMatrix();
      controls.update();
    }
  }
  function rebuild(reset=false) {
    if (!model) return;
    for (const child of world.children) if (child.isLine) {child.geometry.dispose();child.material.dispose();}
    world.clear();
    labels.replaceChildren(); annotations=[]; wires=[];
    info=patch(model,radius,shells,preview,chosen);
    canvas.dataset.sites=info.nodes.length;
    canvas.dataset.links=info.edges.length;
    const box=new T.Box3();
    const mark = (point,source) => {
      const item=tex(source);
      labels.append(item);
      annotations.push({item,point});
    };
    for (const n of info.nodes) {
      const sphere=new T.Mesh(ball,mat(n.color));
      sphere.scale.setScalar(n.radius); sphere.position.copy(n.point);
      sphere.userData={site:n.site.id,shift:n.shift};
      world.add(sphere); box.expandByPoint(n.point);
      if (n.home && $('show-labels').checked) mark(n.point,`s_{${+n.site.id+1}}`);
    }
    if (!preview && !$('show-bonds').checked) info.edges=[];
    for (const {a,b,radius:r,color,link} of info.edges) {
      const delta=b.point.clone().sub(a.point), len=delta.length();
      if (!len) continue;
      const mesh=new T.Mesh(stick,mat(color));
      mesh.scale.set(r,len,r);
      mesh.position.copy(a.point).lerp(b.point,.5);
      mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
      mesh.userData={link};
      world.add(mesh);
    }
    if (($('show-cell').checked && !preview) || box.isEmpty()) {
      for (let mask=0;mask<2**dimension;mask++) for (let i=0;i<dimension;i++) {
        if (mask & (1<<i)) continue;
        const a=v3(cartesian(model.cell,[0,1,2].map(k=>mask>>k & 1)));
        const b=a.clone().add(v3(model.cell.vectors[i]));
        wires.push({a,b});
        box.expandByPoint(a);box.expandByPoint(b);
        const line=new T.Line(new T.BufferGeometry().setFromPoints([a,b]),
          new T.LineDashedMaterial({color:0x293f52,dashSize:info.scale*.65,gapSize:info.scale*.42}));
        line.computeLineDistances(); world.add(line);
      }
    }
    if (reset || !camera) {
      centre=box.getCenter(new T.Vector3());
      const size=box.getSize(new T.Vector3());
      extent=(dimension===3 ? size.length() : Math.max(...size.toArray()))*.56+info.scale*1.9;
      view();
    } else schedule();
  }
  canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});
  canvas.addEventListener('click',e=>{
    if (!down || Math.hypot(e.clientX-down[0],e.clientY-down[1])>4) return;
    const rect=canvas.getBoundingClientRect();
    mouse.set((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height);
    ray.setFromCamera(mouse,camera);
    const hit=ray.intersectObjects(world.children,false).find(h=>h.object.isMesh)?.object.userData;
    if (!$('run-controls').hidden) return;
    if (hit?.link) pickBond(hit.link);
    else if (hit?.site != null) pickSite(hit.site,hit.shift);
  });
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.ondblclick=()=>view();
  $('fit').onclick=()=>rebuild(true);
  $('perspective').onchange=()=>view();
  for (const b of document.querySelectorAll('[data-along]')) b.onclick=()=>view(+b.dataset.along);
  for (const id of ['show-labels','show-cell','show-bonds']) $(id).onchange=()=>rebuild();
  $('repeat').onchange=()=>{radius=+$('repeat').value;rebuild(true);};
  new ResizeObserver(()=>pendingFit?view():resize()).observe(frame);
  return {
    refit(){rebuild(true);},
    update(next,groups,hover,selected,reset) {
      const resetRadius=dimension!==next.cell.dimension || model?.id!==next.id;
      if (hover!==preview || (!model?.sites.length && next.sites.length) ||
          JSON.stringify(model?.cell)!==JSON.stringify(next.cell)) reset=true;
      model=next; shells=groups; preview=hover; chosen=selected;
      const d=model.cell.dimension;
      if (dimension!==d || reset) {
        dimension=d;
        if (resetRadius) radius=dimension===3 ? 1 : 2;
        $('repeat').value=radius;
        $('spatial').hidden=dimension!==3;
        $('gestures').textContent=dimension===3?'Drag to orbit · Shift-drag to pan · Scroll to zoom':'Drag to pan · Scroll to zoom';
        reset=true;
      }
      rebuild(reset);
    }
  };
}

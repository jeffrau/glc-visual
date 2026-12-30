import {plotMenu,viewHistory} from './navigation.js';
import {tex,decimal} from '../ui/math.js';
import { layout, extent, zoom } from './layout.js';
import { geometry } from './traces.js';
import { outline } from './math.js';

// Adapted from Swim Studio's figure-file.js (see studio/LICENSE).
// Browsers write a screen density to PNG. Replace it with the requested
// physical print resolution, retaining the original compressed pixels.
async function png_density(blob,dpi) {
  const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer);
  const chunk=new Uint8Array(21),dv=new DataView(chunk.buffer);
  const code=0x70485973; // pHYs
  dv.setUint32(0,9);dv.setUint32(4,code);
  for (const i of [8,12]) dv.setUint32(i,Math.round(dpi/.0254));
  chunk[16]=1;
  let crc=-1;
  for (const b of chunk.subarray(4,17)) {
    crc^=b;
    for (let j=0;j<8;j++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  dv.setUint32(17,(crc^-1)>>>0);
  const parts=[bytes.subarray(0,33),chunk];
  for (let i=33;i<bytes.length;) {
    const end=i+view.getUint32(i)+12;
    if (view.getUint32(i+4)!==code) parts.push(bytes.subarray(i,end));
    i=end;
  }
  return new Blob(parts,{type:'image/png'});
}

let nextClip = 1;
const ns = 'http://www.w3.org/2000/svg';
function svg(name, attrs, text) {
  const node = document.createElementNS(ns, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text != null) node.textContent = text;
  return node;
}
const tickLabel = n => '$' + Number(n.toPrecision(7)).toString().replace(/e\+?(-?\d+)/, '\\times 10^{$1}') + '$';

// The SVG has one coordinate system in print points. Interactive readouts
// live beside it, so the export is always the visible paper without handles.
export function createFigure(container, initial, { resolve, bound=r=>r, onChange, onMarker, stepMarker, readoutTex, on_bounds, typeset = outline, onError }) {
  const views=viewHistory();
  const clipId = 'panel-clip-' + nextClip++;
  let spec, paper, ready, grid, latest, samples, version = 0;
  const controller = new AbortController();
  const { signal } = controller;
  const listen = (name, fn) => container.addEventListener(name, fn, { signal });
  const readout = document.createElement('output');
  readout.className = 'viewer-tip';
  readout.hidden = true;
  container.tabIndex = 0;
  const selection = document.createElement('div');
  selection.className = 'zoom-box';
  selection.hidden = true;

  const marker = document.createElement('button');
  marker.className = 'marker';
  marker.setAttribute('role', 'slider');
  marker.setAttribute('aria-label', 'Evaluation point');
  marker.hidden = true;
  let point;
  function positionMarker() {
    const matrix = container.querySelector('svg')?.getScreenCTM();
    if (!grid || !matrix || point == null) { marker.hidden = true; return; }
    const [a, b] = range();
    marker.hidden = point < a || point > b;
    if (marker.hidden) return;
    const rect = container.getBoundingClientRect();
    marker.style.left = grid.px(point) * matrix.a + matrix.e - rect.left + 'px';
    marker.style.top = grid.top * matrix.d + matrix.f - rect.top + 'px';
    marker.style.height = (grid.bottom - grid.top) * matrix.d + 'px';
    marker.setAttribute('aria-valuemin', a);
    marker.setAttribute('aria-valuemax', b);
    marker.setAttribute('aria-valuenow', point);
  }
  const observer = new ResizeObserver(positionMarker);
  observer.observe(container);

  async function render(snapshot, generation) {
    const { size, style, panels: [panel] } = snapshot;
    const traces = panel.traces.filter(t => !t.hidden);
    const data = await Promise.all(traces.map(t =>
      t.source.kind === 'data' ? t.source.data : resolve(t.source, panel.x.range)));
    if (generation !== version) return;
    const font = style.fontSize;
    const yRange=panel.y.range || extent(data);
    const g=layout(size,font,panel.x.range,yRange);
    g.xr=panel.x.range;
    g.yr=yRange;
    g.radius=font*.47;
    latest=g;
    const { left, right, top, bottom, px, py, width, height } = g;
    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': snapshot.name,
      width: size.width + 'in', height: size.height + 'in', fill: '#111111' });
    root.append(svg('title', {}, snapshot.name), svg('metadata', {}, JSON.stringify(snapshot)),
      svg('rect', { width, height, fill: '#ffffff' }));
    const defs = svg('defs', {}), clip = svg('clipPath', { id: clipId });
    clip.append(svg('rect', { x: left, y: top, width: right - left, height: bottom - top }));
    defs.append(clip);
    root.append(defs);
    const labels = [];
    function label(tex, x, y, pt = font, anchor = .5, rotate = 0, maxWidth = Infinity, field = '') {
      if (!tex) return;
      const node = svg('g', { transform: `translate(${x},${y}) rotate(${rotate})` });
      if (field) node.setAttribute('data-label', field);
      root.append(node);
      labels.push(async () => {
        const box = await typeset(tex, pt);
        const scale = Math.min(1, maxWidth / box.width);
        if (!rotate && anchor===.5) {
          const half=box.width*scale/2+1;
          const center=Math.max(half,Math.min(width-half,x));
          node.setAttribute('transform','translate('+center+','+y+')');
        }
        const group = svg('g', { transform: `scale(${scale}) translate(${-anchor * box.width},${-box.height / 2})` });
        group.append(box.node);
        return () => node.replaceChildren(group);
      });
    }
    const path = (d, color, weight) => root.append(svg('path', {
      d, stroke: color, 'stroke-width': weight, fill: 'none'
    }));
    const len = font * .36;
    const ticks = panel.x.ticks?.filter(t => t.value >= panel.x.range[0] && t.value <= panel.x.range[1])
      ?? g.tx.map(value => ({value, label:tickLabel(value)}));
    for (const tick of ticks) {
      const value = tick.value;
      const x = px(value);
      if (style.grid || panel.x.ticks) path(`M${x} ${top}V${bottom}`, '#e2e2e2', .4);
      path(`M${x} ${top}v${len}M${x} ${bottom}v${-len}`, '#111111', .55);
      label(tick.label, x, bottom + .85 * font, font * .9, .5, 0, (right - left) / ticks.length);
    }
    for (const value of g.ty) {
      const y = py(value);
      if (style.grid) path(`M${left} ${y}H${right}`, '#e2e2e2', .4);
      path(`M${left} ${y}h${len}M${right} ${y}h${-len}`, '#111111', .55);
      label(tickLabel(value), left - font * .4, y, font * .9, 1, 0, font * 2.45);
    }
    label(panel.x.label, (left + right) / 2, height - font * .99, font, .5, 0, right - left, 'x');
    label(panel.y.label, font * .91, (top + bottom) / 2, font, .5, -90, bottom - top, 'y');
    const layer = svg('g', { 'clip-path': 'url(#' + clipId + ')' });
    for (let i = data.length - 1; i >= 0; i--) {
      const { color, dash, width } = traces[i].style;
      for (const { filled, ...attrs } of geometry(traces[i].kind, data[i], g)) {
        const point = attrs.r != null;
        layer.append(svg(point ? 'circle' : 'path', { ...attrs, stroke: filled ? 'none' : color,
          'stroke-width': width, 'stroke-dasharray': dash, fill: filled ? color : point ? '#ffffff' : 'none',
          'stroke-linejoin': 'round' }));
      }
    }
    root.append(layer, svg('rect', { x: left, y: top, width: right-left, height: bottom-top,
      fill: 'none', stroke: '#111111', 'stroke-width': .6 }));
    if (panel.legend.show) {
      const rows = Math.max(1, Math.floor((bottom - top) * .83 / (font * 1.22)));
      const columns = Math.ceil(traces.length / rows);
      const span = (right - left) * .9 / columns;
      let anchor=panel.legend.at[0];
      if (panel.legend.auto && columns===1) {
        const counts=[0,0];
        const height=(traces.length+.5)*font*1.22;
        for (const {x,y} of data) for (let i=0;i<x.length;i++) {
          if (y[i]==null || py(y[i])>top+height || py(y[i])<top) continue;
          const f=(px(x[i])-left)/(right-left);
          if (f>=0 && f<=.37) counts[0]++;
          if (f>=.63 && f<=1) counts[1]++;
        }
        anchor=counts[0]>counts[1]?.7:.055;
      }
      const x0 = (columns > 1 ? .05 : anchor) * (right - left) + left;
      const y = top + panel.legend.at[1] * (bottom - top);
      traces.forEach((trace, i) => {
        const x = x0 + span * Math.floor(i / rows);
        const cy = y + font * 1.22 * (i % rows);
        if (trace.kind === 'points') root.append(svg('circle', { cx: x + .875 * font, cy, r: 1.35,
          stroke: trace.style.color, 'stroke-width': trace.style.width, fill: '#ffffff' }));
        else path(`M${x} ${cy}h${font * 1.75}`, trace.style.color, trace.style.width);
        root.lastChild.setAttribute('stroke-dasharray', trace.style.dash);
        label(trace.label, x + font * 2.2, cy, font * .86, 0, 0, right - x - font * 2.5);
      });
    }
    for (const note of panel.annotations) {
      label(note.text, left + note.at[0] * (right - left), top + note.at[1] * (bottom - top),
        font, .5, 0, (right - left) * .8, 'note');
    }
    function display() {
      grid = g;
      samples = data.flatMap((values, i) => traces[i].kind === 'line' ? [{ ...values, label: traces[i].label }] : []);
      if (container.contains(marker)) container.querySelector('svg').replaceWith(root);
      else container.replaceChildren(root, selection, readout, marker);
      positionMarker();
      if (container.isConnected) on_bounds?.(g);
    }

    // Swap all labels together. A TeX error leaves the last valid rendering intact.
    const replacements = await Promise.all(labels.map(make => make()));
    if (version !== generation) return;
    replacements.forEach(apply => apply());
    paper = root;
    container.setAttribute('aria-busy','false');
    display();
  }
  function update(next) {
    views.observe(next.panels[0]);
    spec = next;
    container.setAttribute('aria-busy','true');
    const generation = ++version;
    ready = render(next, generation);
    ready.catch(error => { if (generation === version) {
      container.setAttribute('aria-busy','false');
      onError(error);
    } });
  }
  const range = () => grid?.xr ?? spec.panels[0].x.range;
  const span = r => r[1]-r[0];
  const clamp = v => Math.max(0,Math.min(1,v));
  const mix = (r,f) => r[0] + f*span(r);
  const crop = (r,a,b) => [mix(r,Math.min(a,b)),mix(r,Math.max(a,b))];
  function fraction(event) {
    const mat=paper.getScreenCTM();
    const {left,right,top,bottom}=grid;
    const x=clamp(((event.clientX-mat.e)/mat.a-left)/(right-left));
    const y=clamp((bottom-(event.clientY-mat.f)/mat.d)/(bottom-top));
    const rect=container.getBoundingClientRect();
    return {x,y, u: (left+x*(right-left))*mat.a+mat.e-rect.left,
      v:(bottom-y*(bottom-top))*mat.d+mat.f-rect.top};
  }
  let drag,gesture,working;
  const touches=new Map();
  function movePoint(f) {
    point=mix(range(),f);
    positionMarker();
    onMarker?.(point,false);
  }
  function axes(factor,pos) {
    const panel=spec.panels[0];
    onChange(zoom(panel.x.range,pos.x,factor),null,zoom(panel.y.range||grid.yr,pos.y,factor));
  }

  if (container.isConnected) plotMenu(container,signal,views,()=>{
    const prior=views.back();
    if (prior) onChange(prior.x,null,prior.y);
  },()=>{if (grid) axes(2,{x:.5,y:.5});},()=>onChange(null));

  // Both pinch and pan use the centroid. Rebase when a finger is added
  // or lifted, and commit only once so each gesture is one undo step.
  function centre() {
    const [a,b]=touches.values();
    if (!b) return {...a,d:1};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(2,Math.hypot(a.u-b.u,a.v-b.v))};
  }
  function beginPan() {
    const panel=spec.panels[0];
    const {x,y}=working||{x:panel.x.range,y:panel.y.range||latest.yr};
    gesture={start:centre(),x,y};
    drag=null;
    selection.hidden=true;
    container.classList.add('panning');
  }
  function translate() {
    const now=centre(), {start,x,y}=gesture;
    const scale=Math.max(.02,Math.min(50,start.d/now.d));
    if (start.x===now.x && start.y===now.y && scale===1 && !working) return;
    const shift=(r,key)=>zoom(r,start[key],scale).map(v=>v+(start[key]-now[key])*span(r)*scale);
    const xr=bound(shift(x,'x'),x), yr=shift(y,'y');
    if (!xr || !(span(xr)>0 && span(yr)>0)) return;
    working={x:xr,y:yr};
    // Move the paths inside the existing clip. Resample and typeset the
    // definitive figure on release, including any worker-backed fits.
    const sx=span(grid.xr)/span(xr), sy=span(grid.yr)/span(yr);
    const dx=grid.left-sx*grid.px(xr[0]), dy=grid.bottom-sy*grid.py(yr[0]);
    for (const node of paper.querySelectorAll('g[clip-path] > *')) {
      node.setAttribute('transform',`matrix(${sx} 0 0 ${sy} ${dx} ${dy})`);
    }
    marker.hidden=true;
  }
  function finishPan(cancel=false) {
    const view=working;
    working=gesture=null;
    touches.clear();
    container.classList.remove('panning');
    if (!view) return;
    if (!cancel) {onChange(view.x,null,view.y);return;}
    for (const node of paper.querySelectorAll('g[clip-path] > *')) {
      node.removeAttribute('transform');
    }
    positionMarker();
  }
  listen('mousedown',event=>{if (event.button===1) event.preventDefault();});
  listen('auxclick',event=>{if (event.button===1) event.preventDefault();});
  listen('pointerdown', event => {
    if (!paper || ![0,1].includes(event.button) || event.target.closest('[data-label]')) return;
    if (event.button===1) event.preventDefault();
    container.setPointerCapture(event.pointerId);
    readout.hidden=true;
    const start=fraction(event);
    const touch=event.pointerType==='touch';
    if (touch || event.button===1 || event.shiftKey) {
      touches.set(event.pointerId,start);
      if (touches.size>1 || !touch || event.target!==marker) {
        beginPan();
        return;
      }
    }
    drag={marker:event.target===marker,id:event.pointerId,start};
  });
  listen('pointermove', event => {
    if (!paper) return;
    const pos=fraction(event);
    if (touches.has(event.pointerId)) touches.set(event.pointerId,pos);
    if (gesture) { translate(); return; }
    if (drag) {
      if (drag.id!==event.pointerId) return;
      if (drag.marker) {movePoint(pos.x);return;}
      const {start}=drag;
      selection.hidden=false;
      Object.assign(selection.style, {
        left: Math.min(pos.u,start.u)+'px', top:Math.min(pos.v,start.v)+'px',
        width:Math.abs(pos.u-start.u)+'px', height:Math.abs(pos.v-start.v)+'px'
      });
      return;
    }
    if (event.pointerType==='touch') return;
    if (!samples.length&&!readoutTex) return;
    if (readoutTex) {
      tex(readoutTex(mix(range(),pos.x)), readout);
      readout.hidden=false;
      return;
    }
    const index=Math.round(pos.x*(samples[0].x.length-1));
    const x=samples[0].x[index];
    const values=samples.slice(0,5).map(s=>s.label.replaceAll('$','')+'\\colon '+
      (s.y[index] == null ? '\\text{—}' : decimal(s.y[index])));
    const variable=spec.panels[0].x.variable;
    tex((variable==='T'?'T':variable==='beta'?'\\beta':'\\lambda')+'='+decimal(x)+'\\qquad '+values.join('\\quad '),readout);
    readout.hidden=false;
  });
  listen('pointerup', event => {
    if (gesture && touches.has(event.pointerId)) {
      touches.set(event.pointerId,fraction(event));
      translate();
      touches.delete(event.pointerId);
      if (touches.size) beginPan();
      else finishPan();
      return;
    }
    touches.delete(event.pointerId);
    if (!drag || event.pointerId!==drag.id) return;
    const {start,marker:grab}=drag;
    const end=fraction(event);
    drag=null;
    selection.hidden=true;
    if (grab) {movePoint(end.x);onMarker?.(point,true);return;}
    const dx=Math.abs(end.u-start.u),dy=Math.abs(end.v-start.v);
    if (dx<4 && dy<4 && point!=null) {
      movePoint(end.x);
      onMarker?.(point,true);
    } else if (dx>=4 && dy>=4) {
      onChange(crop(grid.xr,start.x,end.x),null,crop(grid.yr,start.y,end.y));
    }
  });
  listen('pointerleave',()=>{readout.hidden=true;});
  listen('pointercancel',()=>{drag=null;finishPan(true);selection.hidden=true;});
  listen('wheel',event=>{
    if (!paper || gesture || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    axes(event.deltaY>0?1.2:1/1.2,fraction(event));
  });
  listen('dblclick',event=>onChange(null,event.target.closest('[data-label]')?.dataset.label));
  listen('keydown',e=>{
    if (!grid) return;
    if (e.target===marker && ['ArrowRight','ArrowLeft','Home','End'].includes(e.key)) {
      if (stepMarker&&e.key.startsWith('Arrow')) {
        stepMarker((e.key==='ArrowRight'?1:-1)*(e.shiftKey?10:1));
        e.preventDefault();
        return;
      }
      const step=(e.key==='ArrowRight'?1:-1)*(e.shiftKey?.1:.01);
      movePoint(e.key==='Home'?0:e.key==='End'?1:clamp((point-range()[0])/span(range())+step));
      onMarker?.(point,true);
    } else if (['+','=','-'].includes(e.key)) axes(e.key==='-'?1.2:1/1.2,{x:.5,y:.5});
    else if (e.key==='Home') onChange(null);
    else if (['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key)) {
      const step=['ArrowRight','ArrowUp'].includes(e.key)?.1:-.1;
      const shift=r=>r.map(v=>v+step*span(r));
      const vertical=['ArrowUp','ArrowDown'].includes(e.key);
      onChange(vertical?grid.xr:shift(grid.xr),null,vertical?shift(grid.yr):grid.yr);
    } else return;
    e.preventDefault();
  });
  async function toSVG() {
    let current;
    do { current=ready; await current; } while (current!==ready);
    const final=paper.cloneNode(true);
    for (const node of final.querySelectorAll('g[clip-path] > *')) node.removeAttribute('transform');
    return new XMLSerializer().serializeToString(final);
  }
  async function canvasAt(dpi) {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([await toSVG()], { type: 'image/svg+xml' }));
    try {
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(spec.size.width * dpi);
      canvas.height = Math.round(spec.size.height * dpi);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas;
    } finally { URL.revokeObjectURL(url); }
  }
  update(initial);
  return {
    update, toSVG, clearViews:()=>views.clear(),
    setMarker(value) { point = value; positionMarker(); },
    async toPDF() {
      const { pdfOf } = await import('../viewer/pdf.js');
      return new Blob([await pdfOf(await toSVG())], { type: 'application/pdf' });
    },
    async toPNG({ dpi = 300 } = {}) {
      const canvas = await canvasAt(dpi);
      const blob=await new Promise(done=>canvas.toBlob(done,'image/png'));
      canvas.width=0;
      if (!blob) throw Error('PNG generation failed. Reduce the dimensions or resolution.');
      return png_density(blob,dpi);
    },
    async toTIFF({ dpi = 300 } = {}) {
      const { tiffOf } = await import('../viewer/tiff.js');
      return new Blob([await tiffOf(await canvasAt(dpi), dpi)], { type: 'image/tiff' });
    },
    destroy() { version++; observer.disconnect(); controller.abort(); container.replaceChildren(); }
  };
}

// The interactive viewport follows its panel. Print presets retain their real
// page dimensions and font sizes, independent of viewport and device scale.
export function interactiveFigure(container, initial, options) {
  let spec=initial, chart, previous;
  function resize(force=false) {
    const w=container.clientWidth, h=container.clientHeight;
    if (!w || !h || (!force && previous===w+':'+h)) return;
    previous=w+':'+h;
    const style={...spec.style,fontSize:w<520?15:17};
    const live={...spec,style,size:{width:w/72,height:h/72,unit:'in'}};
    live.panels=spec.panels.map(panel=>({...panel,traces:panel.traces.map(t=>({...t,
      style:{...t.style,width:t.style.width*2,
        dash:t.style.dash==='none'?'none':t.style.dash.split(' ').map(d=>d*1.8).join(' ')}
    }))}));
    if (chart) chart.update(live);
    else chart=createFigure(container,live,options);
  }
  const observer=new ResizeObserver(()=>resize());
  observer.observe(container);
  resize();
  return {
    update(next) {spec=next;resize(true);},
    clearViews() {chart?.clearViews();},
    setMarker(at) {chart?.setMarker(at);},
    // The export dialog only changes print settings. Share the same
    // evaluated curves across previews for the lifetime of this dialog.
    print_snapshot() {
      const cache=new Map();
      function resolve(source,range) {
        if (!cache.has(source)) cache.set(source,options.resolve(source,range));
        return cache.get(source);
      }
      return {spec,render:layout=>createFigure(document.createElement('div'),layout,{...options,resolve,onError:()=>{}})};
    },
    async export(format, dpi) {
      const paper=createFigure(document.createElement('div'),spec,{...options,onError:()=>{}});
      try {return await paper['to'+format]({dpi});}
      finally {paper.destroy();}
    },
    destroy() {observer.disconnect();chart?.destroy();}
  };
}

import { layout, extent, zoom } from './layout.js';
import { geometry } from './traces.js';
import { outline } from './math.js';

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
export function createFigure(container, initial, { resolve, onChange, onMarker, typeset = outline, onError }) {
  let spec, paper, ready, grid, samples, version = 0;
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
    const g = layout(size, font, panel.x.range, panel.y.range || extent(data));
    const { left, right, top, bottom, px, py, width, height } = g;
    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': snapshot.name,
      width: size.width + 'in', height: size.height + 'in', fill: '#111111' });
    root.append(svg('title', {}, snapshot.name), svg('metadata', {}, JSON.stringify(snapshot)),
      svg('rect', { width, height, fill: '#ffffff' }));
    const defs = svg('defs', {}), clip = svg('clipPath', { id: 'panel-clip' });
    clip.append(svg('rect', { x: left, y: top, width: right - left, height: bottom - top }));
    defs.append(clip);
    root.append(defs);
    const labels = [];
    function label(tex, x, y, pt = font, anchor = .5, rotate = 0, maxWidth = Infinity, field = '') {
      if (!tex) return;
      const node = svg('g', { transform: `translate(${x},${y}) rotate(${rotate})` });
      if (field) node.setAttribute('data-label', field);
      const fallback = svg('text', { 'font-size': pt, 'text-anchor': anchor === .5 ? 'middle' : anchor ? 'end' : 'start',
        y: pt * .33 }, tex.replaceAll('$', ''));
      node.append(fallback);
      root.append(node);
      labels.push(async () => {
        const box = await typeset(tex, pt);
        const scale = Math.min(1, maxWidth / box.width);
        const group = svg('g', { transform: `scale(${scale}) translate(${-anchor * box.width},${-box.height / 2})` });
        group.append(box.node);
        return () => node.replaceChildren(group);
      });
    }
    const path = (d, color, weight) => root.append(svg('path', {
      d, stroke: color, 'stroke-width': weight, fill: 'none'
    }));
    const len = font * .36;
    for (const value of g.tx) {
      const x = px(value);
      if (style.grid) path(`M${x} ${top}V${bottom}`, '#e2e2e2', .4);
      path(`M${x} ${top}v${len}M${x} ${bottom}v${-len}`, '#111111', .55);
      label(tickLabel(value), x, bottom + .85 * font, font * .9, .5, 0, (right - left) / g.tx.length);
    }
    for (const value of g.ty) {
      const y = py(value);
      if (style.grid) path(`M${left} ${y}H${right}`, '#e2e2e2', .4);
      path(`M${left} ${y}h${len}M${right} ${y}h${-len}`, '#111111', .55);
      label(tickLabel(value), left - font * .4, y, font * .9, 1, 0, font * 2.45);
    }
    label(panel.x.label, (left + right) / 2, height - font * .99, font, .5, 0, right - left, 'x');
    label(panel.y.label, font * .91, (top + bottom) / 2, font, .5, -90, bottom - top, 'y');
    const layer = svg('g', { 'clip-path': 'url(#panel-clip)' });
    for (let i = data.length - 1; i >= 0; i--) {
      const { color, dash, width } = traces[i].style;
      for (const { filled, ...attrs } of geometry(traces[i].kind, data[i], g)) {
        const point = attrs.r != null;
        layer.append(svg(point ? 'circle' : 'path', { ...attrs, stroke: filled ? 'none' : color,
          'stroke-width': width, 'stroke-dasharray': dash, fill: point ? '#ffffff' : filled ? color : 'none',
          'stroke-linejoin': 'round' }));
      }
    }
    root.append(layer, svg('rect', { x: left, y: top, width: right-left, height: bottom-top,
      fill: 'none', stroke: '#111111', 'stroke-width': .6 }));
    if (panel.legend.show) {
      const rows = Math.max(1, Math.floor((bottom - top) * .83 / (font * 1.22)));
      const columns = Math.ceil(traces.length / rows);
      const span = (right - left) * .9 / columns;
      const x0 = (columns > 1 ? .05 : panel.legend.at[0]) * (right - left) + left;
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
    }
    if (!paper) display();
    // Swap all labels together. A TeX error leaves the last valid rendering intact.
    const replacements = await Promise.all(labels.map(make => make()));
    if (version !== generation) return;
    replacements.forEach(apply => apply());
    paper = root;
    display();
  }
  function update(next) {
    spec = next;
    const generation = ++version;
    ready = render(next, generation);
    ready.catch(error => { if (generation === version) onError(error); });
  }
  const range = () => spec.panels[0].x.range;
  function fraction(event) {
    const matrix = container.querySelector('svg').getScreenCTM().inverse();
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    return Math.max(0, Math.min(1, (point.x - grid.left) / (grid.right - grid.left)));
  }
  let drag, pinch;
  const touches = new Map();
  function movePoint(f) {
    const [a, b] = range();
    point = a + f * (b - a);
    positionMarker();
    onMarker?.(point, false);
  }
  listen('pointerdown', event => {
    if (!grid || event.button !== 0 || event.target.closest('[data-label]')) return;
    container.setPointerCapture(event.pointerId);
    readout.hidden = true;
    if (event.pointerType === 'touch') {
      touches.set(event.pointerId, fraction(event));
      if (touches.size === 2) {
        const [a,b] = touches.values();
        pinch = { center: (a + b) / 2, distance: Math.abs(a - b) };
        drag = null;
        selection.hidden = true;
        return;
      }
    }
    drag = { marker: event.target === marker, id: event.pointerId, start: fraction(event), pan: event.shiftKey, x: event.clientX };
  });
  listen('pointermove', event => {
    if (!grid) return;
    const f = fraction(event);
    if (touches.has(event.pointerId)) touches.set(event.pointerId, f);
    if (pinch) return;
    if (drag) {
      if (drag.id !== event.pointerId || drag.pan) return;
      if (drag.marker) { movePoint(f); return; }
      const rect = container.getBoundingClientRect();
      selection.hidden = false;
      selection.style.left = Math.min(event.clientX, drag.x) - rect.left + 'px';
      selection.style.width = Math.abs(event.clientX - drag.x) + 'px';
      return;
    }
    if (!samples.length) return;
    const index = Math.round(f * (samples[0].x.length - 1));
    readout.textContent = 'x = ' + samples[0].x[index].toPrecision(5) + '   ·   ' +
      samples.map(s => s.label.replaceAll('$','') + '   ' + (s.y[index]?.toPrecision(6) ?? '—')).join('   ·   ');
    readout.hidden = false;
  });
  listen('pointerup', event => {
    if (pinch && touches.size === 2) {
      const [a,b] = touches.values();
      const scale = Math.max(.02, pinch.distance) / Math.max(.02, Math.abs(a - b));
      const [min,max] = range();
      const origin = min + (max - min) * (pinch.center - scale * (a + b) / 2);
      pinch = null;
      touches.clear();
      onChange([origin, origin + (max - min) * scale]);
      return;
    }
    touches.delete(event.pointerId);
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.marker) {
      drag = null;
      movePoint(fraction(event));
      onMarker?.(point, true);
      return;
    }
    selection.hidden = true;
    const { start, pan } = drag;
    drag = null;
    const end = fraction(event), [a,b] = range();
    if (Math.abs(end - start) < .01) return;
    onChange(pan ? range().map(v => v - (end - start) * (b - a))
      : [Math.min(start,end), Math.max(start,end)].map(f => a + f * (b - a)));
  });
  listen('pointerleave', () => { readout.hidden = true; });
  listen('pointercancel', () => { drag = pinch = null; touches.clear(); selection.hidden = true; });
  listen('wheel', event => {
    if (!grid) return;
    event.preventDefault();
    onChange(zoom(range(), fraction(event), event.deltaY > 0 ? 1.2 : 1 / 1.2));
  });
  listen('dblclick', event => onChange(null, event.target.closest('[data-label]')?.dataset.label));
  listen('keydown', e => {
    const [a, b] = range();
    if (e.target === marker && ['ArrowRight','ArrowLeft','Home','End'].includes(e.key)) {
      const step = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? .1 : .01);
      movePoint(e.key === 'Home' ? 0 : e.key === 'End' ? 1 : Math.max(0, Math.min(1, (point - a) / (b - a) + step)));
      onMarker?.(point, true);
    } else if (['+', '=', '-'].includes(e.key)) onChange(zoom(range(), .5, e.key === '-' ? 1.2 : 1 / 1.2));
    else if (e.key === 'Home') onChange(null);
    else if (['ArrowRight','ArrowLeft'].includes(e.key)) {
      onChange(range().map(v => v + (e.key === 'ArrowRight' ? .1 : -.1) * (b - a)));
    } else return;
    e.preventDefault();
  });

  async function toSVG() {
    await ready;
    return new XMLSerializer().serializeToString(paper);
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
    update, toSVG,
    setMarker(value) { point = value; positionMarker(); },
    async toPDF() {
      const { pdfOf } = await import('../viewer/pdf.js');
      return new Blob([await pdfOf(await toSVG())], { type: 'application/pdf' });
    },
    async toPNG({ dpi = 300 } = {}) {
      const canvas = await canvasAt(dpi);
      return new Promise((done, fail) => canvas.toBlob(blob => blob ? done(blob) : fail(new Error('PNG failed'))));
    },
    async toTIFF({ dpi = 300 } = {}) {
      const { tiffOf } = await import('../viewer/tiff.js');
      return new Blob([await tiffOf(await canvasAt(dpi), dpi)], { type: 'image/tiff' });
    },
    destroy() { version++; observer.disconnect(); controller.abort(); container.replaceChildren(); }
  };
}

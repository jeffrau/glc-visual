import { seriesScript } from '../compute/scripts.js';
import { analysis } from './analysis.js';
import { readPoints, validPoints } from './data.js';
import { evaluate, numeric } from './evaluate.js';
import { createFigure } from '../figure/figure.js';
import { presets } from '../figure/layout.js';

export const symbol = v => v === 'beta' ? 'β' : v === 'lambda' ? 'λ' : v;
const colors = ['#111111', '#1f62c9', '#c62828', '#009e73'];
const dashes = ['none', '5 2', '1 1.8', '5 1.8 1 1.8'];
const defaultX = v => v === 'T' ? '$T = 1/\\beta$' : v === 'beta' ? '$\\beta$' : '$\\lambda$';
const defaultRange = v => v === 'T' ? [1, 4] : [0, 1];
const valid = (r, v) => Array.isArray(r) && r.length === 2 && r.every(Number.isFinite) &&
  Number.isFinite(r[1] - r[0]) && r[1] > r[0] && (v !== 'T' || r[0] > 0);
const label = (value, fallback) => typeof value === 'string' ? value.slice(0, 160) : fallback;
const $ = id => document.getElementById(id);

export function preview(series, { title, result, name, record, store, download, notice, edit }) {
  const chart = document.querySelector('.chart');
  const id = 'series-' + JSON.stringify([result, name]);
  const saved = store.project.figures.find(f => f.id === id);
  const panel = saved?.panels[0];
  const fits = analysis({record, name, saved: panel, redraw: draw, download});
  const imported = panel?.traces?.find(t => t.kind === 'points' && t.source?.kind === 'data')?.source;
  let points = validPoints(imported?.data) ? imported.data : null;
  let units = imported?.variable;
  async function loadData(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = readPoints(await file.text());
      if (e.target.onchange !== loadData) return;
      points = data;
      units = variable();
      draw();
    } catch (error) { notice(error); }
  }
  $('points').onchange = loadData;
  $('clear-data').onclick = () => { points = null; draw(); };
  const c = series.coefficients.map(numeric);
  const orders = Array.from({ length: Math.min(4, c.length) }, (_, i) => c.length - i - 1);
  const axes = [new Option(symbol(series.variable), series.variable)];
  if (series.variable === 'beta') axes.push(new Option('T = 1/β', 'T'));
  $('variable').replaceChildren(...axes);
  $('variable').disabled = axes.length === 1;
  if (axes.some(axis => axis.value === panel?.x?.variable)) $('variable').value = panel.x.variable;
  const variable = () => $('variable').value;
  $('preset').value = Object.hasOwn(presets, saved?.preset) ? saved.preset : 'journal-single';
  $('grid').checked = !!saved?.style?.grid;
  $('key').checked = panel?.legend?.show !== false;
  $('corner').value = panel?.legend?.at?.[0] > .5 ? 'right' : 'left';
  $('x').value = label(panel?.x?.label, defaultX(variable()));
  const unit = title === 'Heat Capacity' ? 'C' : title === 'Entropy' ? 'S' : '';
  $('y').value = label(panel?.y?.label, unit ? '$' + unit + '/k_{\\mathrm B}$' : title.replaceAll('$', ''));
  $('note').value = label(panel?.annotations?.[0]?.text, '');
  $('dpi').value = saved?.dpi === 600 ? '600' : '300';
  let range = valid(panel?.x?.range, variable()) ? panel.x.range : defaultRange(variable());
  let figure;
  let at = panel?.markers?.[0]?.value;
  $('evaluate').checked = Number.isFinite(at) || !$('analysis').hidden;
  function marker(value, commit) {
    at = Number.isFinite(value) && value >= range[0] && value <= range[1] ? value : range[0] + (range[1] - range[0]) / 2;
    $('point').value = at;
    const on = $('evaluate').checked;
    $('at').hidden = $('values').hidden = !on;
    figure.setMarker(on ? at : null);
    const t = variable() === 'T' ? 1 / at : at;
    fits.refresh(t, !$('analysis').hidden);
    $('values').textContent = fits.size ? (fits.size + ' selected fits · See the Padé table for values') : orders.filter(n => !hidden.has(n)).map(n =>
      'Order ' + n + ' = ' + evaluate(c,t,n).toPrecision(8)).join('   ·   ');
    if (commit) draw();
  }
  $('evaluate').onchange = () => marker(at, true);
  $('point').onchange = () => marker($('point').valueAsNumber, true);
  const hidden = new Set(orders.filter(n => panel?.traces?.find?.(t => t?.source?.order === n)?.hidden));
  if (hidden.size === orders.length) hidden.clear();
  const buttons = orders.map((order, i) => {
    const button = document.createElement('button');
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg'), line = document.createElementNS(ns, 'path');
    icon.setAttribute('width', 27);
    icon.setAttribute('height', 8);
    line.setAttribute('d', 'M0 4h27');
    line.setAttribute('stroke', colors[i]);
    line.setAttribute('stroke-width', 2);
    line.setAttribute('stroke-dasharray', dashes[i]);
    icon.append(line);
    button.append(icon, 'Order ' + order);
    button.onclick = () => {
      if (!hidden.delete(order) && hidden.size < orders.length - 1) hidden.add(order);
      draw();
    };
    return button;
  });
  $('legend').replaceChildren(...buttons);

  function resolve(source, [a, b]) {
    const { order, variable } = source;
    const x = Array.from({ length: 401 }, (_, j) => a + (b - a) * (j / 400));
    if (source.kind === 'approximant') return fits.curve(source, x);
    return { x, y: x.map(t => evaluate(c, variable === 'T' ? 1 / t : t, order)) };
  }

  function change(next, field) {
    if (field) { edit(field); return; }
    next ??= defaultRange(variable());
    if (!valid(next, variable())) {
      notice(new Error('Use an increasing interval. Temperature must be positive.'));
      return;
    }
    range = next;
    draw();
  }
  function draw() {
    $('from').value = range[0];
    $('to').value = range[1];
    const preset = $('preset').value;
    const [width, height, fontSize] = presets[preset];
    $('dimensions').textContent = width + ' × ' + height + ' in · ' + fontSize + ' pt';
    if (!Number.isFinite(at) || at < range[0] || at > range[1]) at = range[0] + (range[1] - range[0]) / 2;
    const spec = {
      schema: 1, id, name: title, preset, dpi: Number($('dpi').value),
      size: { width, height, unit: 'in' }, style: { fontSize, grid: $('grid').checked },
      panels: [{
        id: 'a', x: { range, variable: variable(), label: $('x').value }, y: { range: null, label: $('y').value },
        markers: $('evaluate').checked ? [{id: 'x0', axis: 'x', value: at}] : [],
        legend: { show: $('key').checked, at: [$('corner').value === 'right' ? .68 : .055, .09] },
        annotations: $('note').value.trim() ? [{ text: $('note').value, at: [.5, .09] }] : [],
        traces: orders.map((order, i) => ({
          id: String(order), kind: 'line', hidden: hidden.has(order),
          source: { kind: 'partial-sum', result, series: name, variable: variable(), order },
          label: '$n = ' + order + '$', style: { color: colors[i], width: .95, dash: dashes[i] }
        }))
      }]
    };
    const primary = spec.panels[0];
    if (fits.size) primary.traces = [];
    fits.decorate(primary);
    $('legend').hidden = fits.size > 0;
    $('clear-data').hidden = !points;
    $('point-summary').textContent = '';
    if (points) {
      const visible = units === variable() && !(fits.size && primary.method === 'dlog');
      $('point-summary').textContent = points.x.length + ' points in ' + symbol(units) +
        (visible ? '' : ' · hidden on this axis');
      spec.panels[0].traces.push({ id: 'data', kind: 'points', hidden: !visible, label: 'Data',
        source: { kind: 'data', variable: units, data: points }, style: {color: '#111111', width: .75, dash: 'none'} });
    }
    $('save-script').onclick = () => download(name + '.py', new Blob([seriesScript(name, spec)], {type: 'text/plain'}));
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(!hidden.has(orders[i]))));
    if (figure) {
      figure.update(spec);
      store.apply({ figures: [...store.project.figures.filter(f => f.id !== id), spec] });
    } else figure = createFigure(chart, spec, { resolve, onChange: change, onError: notice, onMarker: marker });
    marker(at, false);
  }
  for (const key of ['x','y','note']) $(key).onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  $('variable').onchange = () => { $('x').value = defaultX(variable()); change(); };
  $('from').onchange = $('to').onchange = () => change([$('from').valueAsNumber, $('to').valueAsNumber]);
  $('reset').onclick = () => change();
  for (const key of ['preset','grid','key','corner','x','y','note','dpi']) $(key).onchange = draw;
  for (const format of ['SVG','PDF','PNG','TIFF']) {
    const button = $('save-' + format);
    button.onclick = async () => {
      button.disabled = true;
      try {
        const data = await figure['to' + format]({ dpi: +$('dpi').value });
        download(name + '.' + format.toLowerCase(), format === 'SVG'
          ? new Blob([data], { type: 'image/svg+xml' }) : data);
      } catch (error) { notice(error); }
      finally { button.disabled = false; }
    };
  }
  draw();
  return {
    showTable() { $('evaluate').checked = true; marker(at, false); },
    destroy() { fits.destroy(); figure.destroy(); }
  };
}

import { seriesScript } from '../compute/scripts.js';
import { analysis } from './analysis.js';
import { readPoints, validPoints } from './data.js';
import { validRange, defaultRange, constrainRange, partialSum, withLogOffset } from './thermal.js';
import { interactiveFigure } from '../figure/figure.js';
import { presets } from '../figure/layout.js';

export const symbol = v => v === 'beta' ? 'β' : v === 'lambda' ? 'λ' : v;
import { tex, decimal } from '../ui/math.js';
import { lineColor, palettes } from './colors.js';
const dashes = ['none', '5 2', '1 1.8', '5 1.8 1 1.8'];
const defaultX = v => v === 'T' ? '$T$' : v === 'beta' ? '$\\beta$' :
  v === 'lambda' ? '$\\lambda$' : '$'+(String(v).replace(/[^A-Za-z0-9]/g,'') || 'x')+'$';
const label = (value, fallback) => typeof value === 'string' ? value.slice(0, 160) : fallback;
export function preview(series, { $, chart, title, math, unit, result, name, record, project, save, download, notice, edit, link }) {
  const id = 'series-' + JSON.stringify([result, name]);
  const saved = project.figures.find(f => f.id === id);
  const panel = saved?.panels[0];
  const free=!!series.logSource;
  let yRange=validRange(panel?.y?.range) ? panel.y.range : null;
  const fits = analysis({$, record, name, argument:defaultX(series.variable).slice(1,-1), logSource:series.logSource, saved: panel, redraw() { yRange=null; draw(); }, download});
  $('palette').value=Object.hasOwn(palettes,saved?.palette) ? saved.palette : 'contrast';
  let overrides=Object.create(null);
  for (const [key,color] of Object.entries(saved?.overrides || {})) {
    if (/^#[a-f0-9]{6}$/i.test(color)) overrides[key]=color;
  }
  $('palette').onchange=()=>{overrides=Object.create(null);draw();};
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
  const c = withLogOffset(series);
  const orders = Array.from({ length: Math.min(4, c.length) }, (_, i) => c.length - i - 1);
  const axes = [new Option(symbol(series.variable), series.variable)];
  if (series.variable === 'beta') axes.unshift(new Option('T', 'T'));
  $('variable').replaceChildren(...axes);
  $('variable').disabled = axes.length === 1;
  $('axis-select').replaceChildren(...axes.map(axis=>{
    const b=document.createElement('button');
    tex(defaultX(axis.value).slice(1,-1),b);
    b.dataset.resultAxis=axis.value;
    b.setAttribute('aria-label',symbol(axis.value));
    b.onclick=()=>{if (variable()===axis.value) return; $('variable').value=axis.value;$('variable').onchange();};
    return b;
  }));
  if (axes.some(axis => axis.value === panel?.x?.variable)) $('variable').value = panel.x.variable;
  const variable = () => $('variable').value;
  $('preset').value = Object.hasOwn(presets, saved?.preset) ? saved.preset : 'journal-single';
  $('grid').checked = !!saved?.style?.grid;
  $('key').checked = panel?.legend?.show !== false;
  $('corner').value = !panel?.legend || panel.legend.auto ? 'auto' : panel.legend.at?.[0] > .5 ? 'right' : 'left';
  const xLabel=axis=>{
    if (!unit) return defaultX(axis);
    if (axis==='T') return '$T$ ('+unit+')';
    if (axis==='beta') return '$\\beta$ ('+unit+'$^{-1}$)';
    return defaultX(axis);
  };
  const yUnit=unit && ['E','F'].includes(math)?' ('+unit+')':'';
  const savedLabel=panel?.x?.label;
  $('x').value = label(savedLabel==='$T = 1/\\beta$'?'$T$':savedLabel, xLabel(variable()));
  $('y').value = label(panel?.partialSumLabel ?? panel?.y?.label, math?'$'+math+'$'+yUnit:title.replaceAll('$',''));
  $('note').value = label(panel?.annotations?.[0]?.text, '');
  $('dpi').value = saved?.dpi === 600 ? '600' : '300';
  const bound=(r,previous)=>constrainRange(r,variable(),free,previous);
  let range = bound(panel?.x?.range) || defaultRange(variable(),free);
  let figure;
  let at = panel?.markers?.[0]?.value;
  $('evaluate').checked = !saved || Number.isFinite(at);
  function marker(value, commit, report=true) {
    at = Number.isFinite(value) && value >= range[0] && value <= range[1] ? value : range[0] + (range[1] - range[0]) / 2;
    $('point').value = at;
    const on = $('evaluate').checked;
    $('at').hidden = $('values').hidden = !on;
    figure.setMarker(on ? at : null);
    const t = variable() === 'T' ? 1 / at : at;
    fits.refresh(t,true);
    if (report) link?.(variable(),range,at,commit);
    if (on && !fits.size) $('values').replaceChildren(...orders.filter(n=>!hidden.has(n)).map(n=>tex('S_{'+n+'}='+decimal(partialSum(c,t,n,free)))));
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

    line.setAttribute('stroke-width', 2);
    line.setAttribute('stroke-dasharray', dashes[i]);
    icon.append(line);
    button.append(icon, tex('n='+order));
    button.setAttribute('aria-label','Order '+order);
    button.onclick = () => {
      if (fits.size) { $('clear-fits').click(); return; }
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
    return { x, y: x.map(t => partialSum(c, variable === 'T' ? 1 / t : t, order, free)) };
  }

  function change(next, field, vertical=null) {
    if (field) { edit(field); return; }
    next ??= defaultRange(variable(),free);
    next=bound(next,range);
    if (!next || (vertical && !validRange(vertical))) { syncRange(); return; }
    yRange=vertical;
    range = next;
    draw();
  }
  function syncRange() {
    const min=variable()==='T'||free ? Number.MIN_VALUE : variable()==='beta' ? 0 : null;
    for (const id of ['from','to','point']) {
      if (min==null) $(id).removeAttribute('min'); else $(id).min=min;
    }
    $('from').value = range[0];
    $('to').value = range[1];
  }
  function draw(report=true) {
    for (const b of $('axis-select').children) b.setAttribute('aria-pressed',String(b.dataset.resultAxis===variable()));
    syncRange();
    const preset = $('preset').value;
    const [width, height, fontSize] = presets[preset];
    $('dimensions').textContent = width + ' × ' + height + ' in · ' + fontSize + ' pt';
    if (!Number.isFinite(at) || at < range[0] || at > range[1]) at = range[0] + (range[1] - range[0]) / 2;
    const spec = {
      schema: 1, id, result, series:name, name: title, preset, palette:$('palette').value, overrides:{...overrides}, dpi: Number($('dpi').value),
      size: { width, height, unit: 'in' }, style: { fontSize, grid: $('grid').checked },
      panels: [{
        id: 'a', x: { range, variable: variable(), label: $('x').value }, y: { range: yRange, label: $('y').value },
        markers: $('evaluate').checked ? [{id: 'x0', axis: 'x', value: at}] : [],
        legend: { show: $('key').checked, auto:$('corner').value==='auto', at: [$('corner').value === 'right' ? .68 : .055, .09] },
        annotations: $('note').value.trim() ? [{ text: $('note').value, at: [.5, .09] }] : [],
        traces: orders.map((order, i) => ({
          id: String(order), kind: 'line', hidden: hidden.has(order),
          source: { kind: 'partial-sum', result, series: name, variable: variable(), order },
          label: '$n = ' + order + '$', style: { width: i===0?1.15:1, dash: dashes[i] }
        }))
      }]
    };
    const primary = spec.panels[0];
    if (fits.size) { primary.partialSumLabel = primary.y.label; primary.traces = []; }
    fits.decorate(primary);
    $('curve-colors').replaceChildren(...primary.traces.map((t,i)=>{
      const color=lineColor(spec.palette,overrides,t.id,i);
      t.style.color=color;
      if (!fits.size) buttons[i].querySelector('path').setAttribute('stroke',color);
      const field=document.createElement('input');
      field.type='color';
      field.value=color;
      field.onchange=()=>{overrides[t.id]=field.value;draw();};
      const row=document.createElement('label');
      row.append(field,tex(t.label.slice(1,-1)));
      return row;
    }));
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
    $('save-script').onclick = () => download(name + '.py', new Blob([seriesScript(name, spec, series.logSource)], {type: 'text/plain'}));
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(!hidden.has(orders[i]))));
    if (figure) {
      figure.update(spec);
      save(spec);
    } else figure = interactiveFigure(chart, spec, { resolve, bound, onChange: change, onError: notice, onMarker: marker });
    marker(at, false, report);
  }
  for (const key of ['x','y','note']) $(key).onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  $('variable').onchange = () => {
    $('x').value = xLabel(variable());
    at=$('evaluate').checked && Number.isFinite(at) && at>0?1/at:undefined;
    change();
  };
  $('from').onchange = $('to').onchange = () => {
    const lo=$('from').valueAsNumber, hi=$('to').valueAsNumber;
    if ((variable()==='T'||free) && lo<=0) {syncRange();return;}
    change([variable()==='beta'?Math.max(0,lo):lo,hi]);
  };
  $('reset').onclick = () => change();
  for (const key of ['preset','grid','key','corner','x','y','note','dpi']) $(key).onchange = draw;
  for (const format of ['SVG','PDF','PNG','TIFF']) {
    const button = $('save-' + format);
    button.onclick = async () => {
      button.disabled = true;
      try {
        const data = await figure.export(format, +$('dpi').value);
        download(name + '.' + format.toLowerCase(), format === 'SVG'
          ? new Blob([data], { type: 'image/svg+xml' }) : data);
      } catch (error) { notice(error); }
      finally { button.disabled = false; }
    };
  }
  draw(false);
  return {
    move(axis, limits, value, commit) {
      if (axis!==variable()) {
        $('variable').value=axis;
        $('x').value=xLabel(axis);
      }
      if (range[0]!==limits[0] || range[1]!==limits[1] || commit) {
        range=limits.slice();
        at=value;
        draw(false);
      } else marker(value,false,false);
    },
    get position() {return [variable(),range,at];},
    destroy() { fits.destroy(); figure.destroy(); }
  };
}

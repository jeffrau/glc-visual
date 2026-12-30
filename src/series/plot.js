import { open_plot_export } from '../figure/plot-export.js';
import { vertical_range, range_input, range_value } from '../figure/ranges.js';
import { scale_points } from './display.js';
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
export function preview(series, { $, chart, title, math, display, power, scale, result, name, record, project, save, download, notice, edit, link }) {
  const id = 'series-' + JSON.stringify([result, name]);
  const saved = project.figures.find(f => f.id === id);
  const panel = saved?.panels[0];
  const free=!!series.logSource;
  const vertical=dlog=>display.e**(dlog ? Number(series.variable==='beta') : power);
  const xfactor=axis=>display.horizontal(axis);
  const old_scale=value=>value>0&&Number.isFinite(value)?value:1;
  const saved_dlog=panel?.method==='dlog'&&panel.traces.some(t=>t.source.kind==='approximant');
  let yRange=validRange(panel?.y?.range)?panel.y.range.map(v=>v*vertical(saved_dlog)/old_scale(panel.y.scale)):null;
  const fits = analysis({$, record, name, vertical,argumentScale:xfactor(series.variable),
    argumentUnit:series.variable==='beta'&&display.energy?' '+display.energy+'⁻¹':'',argument:defaultX(series.variable).slice(1,-1), logSource:series.logSource, saved: panel, redraw() { yRange=null; draw(); }, download});
  $('palette').value=Object.hasOwn(palettes,saved?.palette) ? saved.palette : 'reds';
  let overrides=Object.create(null);
  for (const [key,color] of Object.entries(saved?.overrides || {})) {
    if (/^#[a-f0-9]{6}$/i.test(color)) overrides[key]=color;
  }
  $('palette').onchange=()=>{overrides=Object.create(null);draw();};
  const imported = panel?.traces?.find(t => t.kind === 'points' && t.source?.kind === 'data')?.source;
  let units = imported?.variable;
  let points = validPoints(imported?.data) ? scale_points(imported.data,
    xfactor(units)/old_scale(imported.xScale),vertical(false)/old_scale(imported.yScale)) : null;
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
    if (!display.energy) return defaultX(axis);
    if (axis==='T') return '$T$ ('+display.temperature+')';
    if (axis==='beta') return '$\\beta$ ('+display.energy+'$^{-1}$)';
    return defaultX(axis);
  };
  const suffix=n=>!display.energy||!n?'':' ('+display.energy+(n===1?'':'$^{'+n+'}$')+')';
  const yLabel=(math?'$'+math+'$':title.replaceAll('$',''))+suffix(power);
  const savedLabel=panel?.x?.label;
  const customX=panel?.x?.custom??(savedLabel&&!['$T = 1/\\beta$',defaultX(variable()),'$T$ (meV)','$\\beta$ (meV$^{-1}$)'].includes(savedLabel));
  const savedY=panel?.partialSumLabel??panel?.y?.label;
  const customY=panel?.y?.custom??(savedY&&savedY!==(math?'$'+math+'$':title.replaceAll('$',''))&&savedY!=='$'+math+'$ (meV)');
  $('x').value=customX?label(savedLabel,xLabel(variable())):xLabel(variable());
  $('y').value=customY?label(savedY,yLabel):yLabel;
  $('note').value = label(panel?.annotations?.[0]?.text, '');
  $('dpi').value = saved?.dpi === 600 ? '600' : '300';
  const bound=(r,previous)=>constrainRange(r,variable(),free,previous);
  const initial=()=>defaultRange(variable(),free,scale).map(x=>x*xfactor(variable()));
  const ratio=xfactor(variable())/old_scale(panel?.x?.scale);
  let range=validRange(panel?.x?.range)?bound(panel.x.range.map(x=>x*ratio)):null;
  range??=initial();
  const vertical_fields=vertical_range($,limits=>change(range,null,limits));
  let figure;
  let at = panel?.markers?.[0]?.value*ratio;
  $('evaluate').checked = !saved || Number.isFinite(at);
  function marker(value, commit, report=true) {
    at = Number.isFinite(value) && value >= range[0] && value <= range[1] ? value : range[0] + (range[1] - range[0]) / 2;
    range_value($('point'),at);
    const on = $('evaluate').checked;
    $('at').hidden = $('values').hidden = !on;
    figure.setMarker(on ? at : null);
    const native=at/xfactor(variable());
    const t = variable() === 'T' ? 1/native : native;
    fits.refresh(t,true);
    if (report) link?.(variable(),range,at,commit);
    if (on && !fits.size) $('values').replaceChildren(...orders.filter(n=>!hidden.has(n)).map(n=>tex('S_{'+n+'}='+decimal(vertical(false)*partialSum(c,t,n,free)))));
    if (commit) draw();
  }
  $('evaluate').onchange = () => marker(at, true);
  range_input($('point'),x=>marker(x,true),()=>range_value($('point'),at));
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

  async function resolve(source, [a,b]) {
    const {order,variable}=source;
    const x=Array.from({length:401},(_,j)=>a+(b-a)*(j/400));
    const native=x.map(v=>v/xfactor(variable));
    if (source.kind==='approximant') {
      const curve=await fits.curve(source,native);
      const factor=vertical(source.method==='dlog');
      return {x,y:curve.y.map(v=>v==null?null:v*factor)};
    }
    return {x,y:native.map(t=>vertical(false)*partialSum(c,variable==='T'?1/t:t,order,free))};
  }

  function change(next, field, vertical=null) {
    if (field) { edit(field); return; }
    next ??= initial();
    next=bound(next,range);
    if (!next || (vertical && !validRange(vertical))) { syncRange(); return; }
    yRange=vertical;
    range = next;
    draw();
  }
  function syncRange() {
    const axis=variable();
    const unit=axis==='T'?display.temperature:axis==='beta'&&display.energy?display.energy+'⁻¹':'';
    $('axis-unit').replaceChildren(tex(defaultX(axis).slice(1,-1)),unit?' ('+unit+')':'');
    range_value($('from'),range[0]);
    range_value($('to'),range[1]);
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
        id: 'a', x: {range,variable:variable(),label:$('x').value,scale:xfactor(variable()),custom:$('x').value!==xLabel(variable())},
        y: {range:yRange,label:$('y').value,scale:vertical(fits.size&&$('method').value==='dlog'),custom:$('y').value!==yLabel},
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
    if (fits.size&&primary.method==='dlog'&&series.variable==='beta') primary.y.label+=suffix(1);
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
        source: { kind: 'data', variable: units, data: points, xScale:xfactor(units), yScale:vertical(false) }, style: {color: '#111111', width: .75, dash: 'none'} });
    }
    $('save-script').onclick = () => download(name + '.py', new Blob([seriesScript(name, spec, series.logSource)], {type: 'text/plain'}));
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(!hidden.has(orders[i]))));
    if (figure) {
      figure.update(spec);
      save(spec);
    } else figure = interactiveFigure(chart, spec, { resolve, bound, onChange: change, onError: notice, onMarker: marker, on_bounds:g=>vertical_fields(g,!!yRange) });
    marker(at, false, report);
  }
  for (const key of ['x','y','note']) $(key).onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  $('variable').onchange = () => {
    $('x').value = xLabel(variable());
    const factor=xfactor('T')*xfactor('beta');
    at=$('evaluate').checked && Number.isFinite(at) && at>0?factor/at:undefined;
    const converted=range[0]>0?[factor/range[1],factor/range[0]]:null;
    const previous=variable()==='T'?'beta':'T';
    const starting=defaultRange(previous,free,scale).map(v=>v*xfactor(previous));
    const automatic=range.every((v,i)=>Math.abs(v-starting[i])<=Math.abs(v)*1e-12);
    figure.clearViews();
    change(automatic?null:converted,null,yRange);
  };
  for (const [i,id] of ['from','to'].entries()) range_input($(id),value=>{
    const next=range.slice();
    if ((variable()==='T'||free)&&value<=0) return syncRange();
    next[i]=variable()==='beta'?Math.max(0,value):value;
    if (!validRange(next)) {
      const span=range[1]-range[0];
      next[1-i]=i?value-span:value+span;
      if (next[0]<0&&variable()==='beta'&&!free) next[0]=0;
      if ((variable()==='T'||free)&&next[0]<=0) next[0]=value/4;
    }
    change(next,null,yRange);
  },syncRange);
  $('reset').onclick = () => change();
  for (const key of ['preset','grid','key','corner','x','y','note','dpi']) $(key).onchange = draw;
  for (const format of ['SVG','PDF','PNG','TIFF']) {
    $('save-'+format).onclick=()=>open_plot_export({figure,format,name,download,notice,dpi:+$('dpi').value});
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

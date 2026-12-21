import { runWorkspace } from './compute/run.js';
import { tex, typeset, operatorTex } from './ui/math.js';
import { sideHandle } from './ui/panes.js';
import { drawLattice } from './ui/lattices.js';
import { tree, seriesName, defaultSeries, readResult } from './io/results.js';
import { rows } from './series/evaluate.js';
import { stopAnalysis } from './series/analysis.js';
import { preview, symbol } from './series/plot.js';
import { loadSchemas, validate } from './core/schema.js';
import { createStore, makeProject, pack, unpack, resultRecord } from './core/store.js';
import { getProject, getResult, persist, recent } from './core/database.js';

const $ = selector => document.querySelector(selector);
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const show = (selector, visible) => { $(selector).hidden = !visible; };
const path = (...parts) => '#/p/' + parts.map(encodeURIComponent).join('/');
const seriesPath = (key, id, series) => path(key, 'series', id, series);
const examples = ['square', 'planar', 'dimer'];
let openKey, store, current, epoch = 0;
let pendingSave, active, selected;
const viewer = $('#results');
typeset(document);
sideHandle($('#studio'));
sideHandle(viewer);
for (const [i, svg] of [...document.querySelectorAll('.start-card svg')].entries()) drawLattice(svg, examples[i]);

function notice(error) {
  $('#notice span').textContent = error.message || String(error);
  show('#notice', true);
}
$('#notice button').onclick = () => show('#notice', false);
async function read(path) {
  const reply = await fetch(path);
  if (!reply.ok) throw new Error('Unable to load ' + path);
  return reply.text();
}
const schemas = loadSchemas(read);
function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(typeof blob === 'string' ? new Blob([blob], { type: 'application/json' }) : blob);
  a.download = name.replace(/[\\/:*?"<>|]/g, '-');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function saveName() {
  $('#project').textContent = $('#rename').value = store.project.name;
  $('#undo').disabled = !store.canUndo;
  $('#redo').disabled = !store.canRedo;
}
// IndexedDB orders write transactions. Start each edit immediately, including
// when the next action is a history traversal followed by a reload.
const flush = () => pendingSave;
function schedule(project) {
  saveName();
  $('#saved').textContent = 'Saving…';
  const save = persist(openKey, project).then(() => {
    if (save === pendingSave) $('#saved').textContent = 'Saved on this device';
  }).catch(error => {
    $('#saved').textContent = 'Save failed';
    notice(error);
  });
  pendingSave = save;
}
$('#rename').onchange = e => {
  const name = e.target.value.trim();
  if (name && name !== store.project.name) store.apply({ name });
  else saveName();
};
$('#undo').onclick = () => { store.undo(); renderSeries(selected); };
$('#redo').onclick = () => { store.redo(); renderSeries(selected); };

function selectTab(tab) {
  if (tab === 'figure') stage(true);
  for (const button of document.querySelectorAll('[role=tab]')) {
    const on = button.id === tab;
    button.classList.toggle('active', on);
    button.setAttribute('aria-selected', String(on));
    document.getElementById(button.getAttribute('aria-controls')).hidden = !on;
  }
  $('#results .viewer-side').scrollTop = 0;
}
for (const tab of document.querySelectorAll('[role=tab]')) tab.onclick = () => selectTab(tab.id);
function stage(plot) {
  show('#graph', plot);
  show('#numbers', !plot);
  $('#plot').setAttribute('aria-pressed', String(plot));
  $('#table').setAttribute('aria-pressed', String(!plot));
}
$('#plot').onclick = () => stage(true);
$('#table').onclick = () => stage(false);

function seriesLabel(result,key) {
  const stem=key.replace(/_per_(site|cell)$/,'');
  const response=result.thermal_response;
  const names=response?.names || [result.input?.observable?.name];
  const op=stem.match(/^observable(?:_(\d+))?$/);
  const pair=stem.match(/^susceptibility(?:_(\d+)_(\d+))?$/);
  if (op || pair) {
    const a=names[(op||pair)[1]||0], b=pair && names[pair[2]||0];
    const text=op?'Expectation':'Susceptibility';
    const label=a && (op || b) ? a+(b&&b!==a?' × '+b:'') : '';
    const title=label && names.length>1 ? text+' · '+label : text;
    const math=op?'\\langle '+operatorTex(a||'Q')+'\\rangle':
      label?'\\chi_{'+operatorTex(a)+(a===b?'':','+operatorTex(b))+'}':'\\chi';
    return {title,math,heading:title===text ? null : text};
  }
  const structure=stem.match(/^static_structure_q(\d+)_probe(\d+)$/);
  if (structure) {
    const index=+structure[2], q=+structure[1];
    const name=result.input?.static_structure?.probes?.[index]?.name||names[index]||'Q';
    return {title:'Covariance · '+name+' · q'+(q+1), heading:'Covariance', math:'C_{'+operatorTex(name)+'}(\\mathbf q_{'+(q+1)+'})'};
  }
  const title=seriesName(key);
  const symbols = { 'Heat Capacity':'C/k_{\\mathrm B}', Entropy:'S/k_{\\mathrm B}',
    'Free Energy':'F', Energy:'E', 'Log Partition Function':'\\ln Z' };
  return {title,math:Object.hasOwn(symbols,title)?symbols[title]:null};
}

function renderSeries(name) {
  const { result, record } = current;
  const series = result.series[name];
  const {title,math,heading} = seriesLabel(result,name);
  document.title = title + ' · GLC';
  $('#title').textContent = heading || title;
  if (heading) $('#title').append(' ',tex(math));
  const per = name.endsWith('_per_cell') ? 'cell' : 'site';
  for (const option of ['site', 'cell']) {
    const button = $('#' + option);
    const target = name.replace(/_per_(site|cell)$/, '_per_' + option);
    button.setAttribute('aria-pressed', String(per === option));
    button.disabled = target === name || !Object.hasOwn(result.series, target);
    button.onclick = () => { location.hash = seriesPath(openKey, record.id, target); };
  }
  $('#tree').replaceChildren();
  for (const [group, names] of tree(result, per)) {
    $('#tree').append(el('h3', group));
    for (const key of names) {
      const label=seriesLabel(result,key);
      const link = el('a', label.heading || label.title);
      if (label.heading) link.setAttribute('aria-label',label.title);
      link.href = seriesPath(openKey, record.id, key);
      link.title = key;
      link.setAttribute('aria-current', String(key === name));
      if (label.math) link.append(tex(label.math));
      $('#tree').append(link);
    }
  }
  $('#facts').replaceChildren();
  const digits = result.arithmetic_decimal_digits;
  for (const [key, value] of [
    ['GLC', result.software_version], ['Expansion', result.backend.replaceAll('_', ' ')],
    ['Series variable', symbol(series.variable)], ['Known order', series.known_order],
    ['Normalization', series.normalization],
    ['Solver arithmetic', (result.arithmetic || 'floating') + (digits ? ' · ' + digits + ' digits' : '')]
  ]) $('#facts').append(el('dt', key), el('dd', value));

  if (['beta','lambda'].includes(series.variable)) tex('\\'+series.variable,$('#facts dd:nth-of-type(3)'));
  show('#free-note',!!series.logSource);
  show('#free-fit',!!series.logSource);
  const values = rows(series);
  $('#coefficients').replaceChildren();
  for (const row of values) {
    const tr = $('#coefficients').insertRow();
    for (const value of row) {
      const cell = tr.insertCell();
      if (value === '—') cell.textContent = value;
      else tex(String(value).replace(/e\+?(-?\d+)/i,'\\times10^{$1}').replace(/^(-?\d+)\/(\d+)$/,'\\frac{$1}{$2}'),cell);
    }
  }
  $('#copied').textContent = '';
  $('#csv').onclick = () => download(name + '.csv', new Blob([
    'n,coefficient,ratio,sign\n' + values.map(row => row.join(',')).join('\n') + '\n'
  ], { type: 'text/csv' }));
  const copy = async value => {
    try { await navigator.clipboard.writeText(value); $('#copied').textContent = 'Copied'; }
    catch (error) { notice(error); }
  };
  $('#python').onclick = () => copy('[' + series.tokens.map(v =>
    v.includes('/') ? "Fraction('" + v + "')" : v).join(', ') + ']');
  $('#tex').onclick = () => copy(['\\begin{tabular}{rr}', '$n$ & $a_n$ \\\\',
    ...values.map(([power,v]) => power + ' & $' + v + '$ \\\\'), '\\end{tabular}'].join('\n'));
  selected = name;
  active?.destroy();
  active = preview(series, { title, math, name, record, result: record.id, store, download, notice,
    edit(field) {
      selectTab('figure');

      const input = document.getElementById(field);
      input.closest('details').open = true;
      input.select();
      input.focus();
    }
  });
}

function renderResult() {
  const { result, record } = current;
  $('#result').replaceChildren(...store.project.results.map(ref =>
    new Option(ref.name || ref.id, ref.id, false, ref.id === record.id)));
  $('#result').onchange = e => { location.hash = path(openKey, 'series', e.target.value); };
  const file = result.model + '.json';
  $('#download').onclick = () => download(file, record.text);
  show('#map', !!record.sitesText);
  $('#map').onclick = () => download(file + '.sites.json', record.sitesText);
  show('#missing-map', !!result.local_schema && !record.sitesText);
  const run = store.project.runs.find(r=>r.result===record.id);
  const sample = store.project.results.find(ref=>ref.id===record.id)?.example;
  const native = result.input?.model;
  const supported = native?.lattice && native.sites?.every(s=>s.twice_spin || s.kind==='classical');
  show('#restore-model', !!run || examples.includes(sample) || !!supported);
  $('#restore-model').onclick = async () => {
    try {
      if (run) return await studio.restore(run);
      if (examples.includes(sample)) {
        const spec=JSON.parse(await read('examples/'+sample+'.json'));
        spec.expansion.order=result.computed_order;
        return await studio.restore(spec);
      }
      const op=result.input.observable;
      const measurements=op?.direction ? [{kind:'observable', name:op.name, operator:op}] : [];
      await studio.restore({modelSnapshot:native, measurements,
        expansion:{...result.input.expansion,kind:result.backend,order:result.computed_order}});
    } catch (error) { notice(error); }
  };
  $('#metadata').replaceChildren();
  const remaining = Object.create(null);
  for (const [key, value] of Object.entries(result)) {
    if (key === 'series') continue;
    if (!value || typeof value !== 'object') { remaining[key] = value; continue; }
    const detail = document.createElement('details');
    detail.className = 'side-section';
    detail.append(el('summary', seriesName(key)));
    // A hopping table can dwarf all scalar series combined.
    detail.ontoggle = () => {
      if (detail.open && detail.childElementCount === 1) detail.append(el('pre', JSON.stringify(value, null, 2)));
    };
    $('#metadata').append(detail);
  }
  $('#metadata').prepend(el('pre', JSON.stringify(remaining, null, 2)));
}

async function openSeries(key, resultId, name, token) {
  if (openKey !== key) {
    const item = await getProject(key);
    if (token !== epoch) return;
    if (!item) throw new Error('This project is not stored on this device.');
    validate('project', item.project);
    store = createStore(item.project, schedule);
    openKey = key;
    current = null;
    saveName();
    selectTab('series');
    stage(true);
  }
  resultId ||= store.project.results[0].id;
  if (current?.record.id !== resultId) {
    const record = await getResult(key, resultId);
    if (token !== epoch) return;
    if (!record) throw new Error('Result not found in this project.');
    current = { record, result: readResult(record.text, record.sitesText) };
    renderResult();
  }
  if (!Object.hasOwn(current.result.series, name)) {
    name = defaultSeries(current.result);
    history.replaceState(null, '', seriesPath(key, resultId, name));
  }
  show('#start', false);
  viewer.hidden = false;
  document.body.classList.add('viewing');
  $('#series-nav').href = seriesPath(key,resultId,name);
  renderSeries(name);
}

// Keep destructive confirmations in the same row. A route change cancels
// the pending action, even if the next result reuses the same button.
let dismissDelete;
function askDelete(button,label,action) {
  dismissDelete?.();
  const agree=el('button',label), cancel=el('button','Cancel');
  button.hidden=true;
  button.after(agree,cancel);
  const close=()=>{
    agree.remove(); cancel.remove();
    button.hidden=false;
    dismissDelete=null;
  };
  dismissDelete=close;
  cancel.onclick=()=>{ close(); button.focus(); };
  agree.onclick=()=>{ close(); action(); };
  cancel.focus({preventScroll:true});
}

async function recentProjects() {
  const items = await recent();
  $('#list').replaceChildren();
  show('#recents', !!items.length);
  for (const item of items) {
    const { key, project } = item;
    const row = document.createElement('div');
    const link = el('a', project.name);
    link.href = path(key, 'series', project.results[0].id);
    link.append(el('span', new Date(item.updated).toLocaleDateString()));
    const remove = el('button', '×');
    remove.setAttribute('aria-label', 'Delete ' + project.name);
    remove.onclick = () => askDelete(remove, 'Delete project and results', async () => {
      try { await persist(key, null, [], project.results.map(r => r.id)); await recentProjects(); }
      catch (error) { notice(error); }
    });
    row.append(link, remove);
    $('#list').append(row);
  }
}

async function addResults(entries, existing = false, run = null) {
  await flush();
  const project = existing ? store.project : makeProject(entries[0].ref.name);
  const key = existing ? openKey : project.id;
  const updated = { ...project, results: [...project.results, ...entries.map(e => e.ref)] };
  if (run) updated.runs = [...project.runs, { ...run, result: entries[0].ref.id }];
  await persist(key, updated, entries.map(e => e.record));
  if (existing) openKey = null;
  return seriesPath(key, entries[0].ref.id, defaultSeries(entries[0].result));
}

async function route() {
  dismissDelete?.();
  const token = ++epoch;
  try {
    await Promise.all([schemas, flush()]);
    if (token !== epoch) return;
    const [, page, key, area, id, name] = location.hash.split('/').map(decodeURIComponent);
    if (page === 'example' && examples.includes(key)) {
      const url = 'examples/results/' + key + '.json';
      const [text, map] = await Promise.all([read(url), key === 'dimer' ? read(url + '.sites.json') : null]);
      if (token !== epoch) return;
      const entry = resultRecord(text, map);
      entry.ref.example = key;
      const target = await addResults([entry]);
      if (token !== epoch) return;
      history.replaceState(null, '', target);
      return route();
    }
    const routeName=page==='p' || page==='series' ? 'series' : page==='files' ? 'files' : page==='run' ? 'run' : 'model';
    for (const [i,link] of [...document.querySelectorAll('#spaces a')].entries()) {
      if (routeName===['model','run','series','files'][i]) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    const modelPage=routeName==='model'||routeName==='run';
    const resultPage=page==='p' && area==='series';
    show('#studio', modelPage);
    show('#start', !modelPage && !resultPage);
    viewer.hidden=!resultPage;
    document.body.classList.toggle('viewing',modelPage||resultPage);
    show('#save',modelPage||resultPage);
    $('#save').textContent=modelPage?'Save model':'Save project';
    if (!modelPage) studio.leave();
    if (resultPage) {
      if (!active) { selectTab('series'); stage(true); $('#analysis').open=false; }
      await openSeries(key,id,name,token);
      if (token!==epoch) return;
      saveName();
    } else {
      active?.destroy();
      active=null;
      stopAnalysis();
      $('#project').textContent='';
      document.title=routeName[0].toUpperCase()+routeName.slice(1)+' · GLC';
      if (modelPage) await studio.visit(routeName);
      else {
        $('#files-title').textContent=routeName==='series'?'Open a series':'Projects';
        await recentProjects();
      }
    }
  } catch (error) {
    notice(error);
    if (location.hash !== '#/files') location.hash = '#/files';
  }
}

async function openFiles(files) {
  if (!files.length) return;
  try {
    await schemas;
    show('#notice', false);
    if (files.length===1 && files[0].name.endsWith('.model.json')) {
      await studio.restore({modelSnapshot: JSON.parse(await files[0].text()), expansion:{kind:'high_temperature',order:6}});
      return;
    }
    if (files.some(f => /\.glcproj$/i.test(f.name))) {
      if (files.length !== 1) throw new Error('Open one project archive at a time.');
      const { project, records } = await unpack(files[0]);
      const key = crypto.randomUUID();
      await persist(key, project, records);
      location.hash = path(key, 'series', project.results[0].id);
      return;
    }
    const byName = new Map(files.map(file => [file.name, file]));
    const results = files.filter(file => !file.name.endsWith('.sites.json'));
    if (files.some(f => f.name.endsWith('.sites.json') && !byName.has(f.name.slice(0, -11)))) {
      throw new Error('Open the site map together with its matching result.');
    }
    const entries = await Promise.all(results.map(async file =>
      resultRecord(await file.text(), await byName.get(file.name + '.sites.json')?.text())));
    location.hash = await addResults(entries, !!store && !viewer.hidden);
  } catch (error) { notice(error); }
}

$('#files').onchange = e => { openFiles([...e.target.files]); e.target.value = ''; };
$('#open').onclick = $('#drop').onclick = () => $('#files').click();
window.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dropping'); });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
window.addEventListener('drop', e => {
  e.preventDefault();
  document.body.classList.remove('dropping');
  openFiles([...e.dataTransfer.files]);
});
$('#save').onclick = async () => {
  try {
    if (!$('#studio').hidden) { $('#save-model').click(); return; }
    const { project } = store;
    const records = await Promise.all(project.results.map(ref => getResult(openKey, ref.id)));
    download(project.name + '.glcproj', await pack(project, records));
  } catch (error) { notice(error); }
};
$('#remove').onclick = () => {
  const id = current.record.id;
  const results = store.project.results.filter(ref => ref.id !== id);
  askDelete($('#remove'),results.length ? 'Delete result' : 'Delete project and result',async () => {
    try {
      await flush();
      const key = openKey;
      const figures = store.project.figures.filter(f =>
        !f.panels.some(panel => panel.traces.some(t => t.source?.result === id)));
      const runs = store.project.runs.filter(run => run.result !== id);
      await persist(key, results.length ? { ...store.project, results, figures, runs } : null, [], [id]);
      openKey = store = current = null;
      $('#series-nav').href='#/series';
      location.hash = results.length ? path(key, 'series', results[0].id) : '#/';
    } catch (error) { notice(error); }
  });
};
const studio = runWorkspace({
  read, download, notice,
  open(key, id) { location.hash = path(key, 'series', id); },
  async save(reply, run) {
    await schemas;
    const entry = resultRecord(reply.text, reply.sitesText);
    entry.ref.name += ' · Order ' + run.expansion.order;
    return addResults([entry], false, run);
  }
});
$('#analysis').ontoggle=()=>{
  if ($('#analysis').open && active) { stage(true); active.showTable(); }
};
window.addEventListener('hashchange', route);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(notice);
route();

import { freeEnergyTable, fromLogFit } from './thermal.js';
import { createClient } from '../compute/client.js';

const $ = id => document.getElementById(id);
const key = row => row.m + '/' + row.n;
import {tex,decimal} from '../ui/math.js';
const diagnostic = row => row.reason || [
  row.pole_between_origin_and_evaluation && 'Intervening real pole',
  row.near_pole_zero_cancellations && 'Near pole-zero cancellation',
  row.reciprocal_condition <= 1e-12 && 'Poor reciprocal condition'
].filter(Boolean).join(', ') || (row.eligible ? 'Eligible' : 'Ineligible');

let worker;
export function stopAnalysis() { worker?.close(); worker = null; }

export function analysis({ record, name, argument, logSource, saved, redraw, download }) {
  let handle, timer, generation = 0, lastKey, table;
  const cache = new Map();
  const selected = new Set(saved?.traces.filter(t => t.source.kind === 'approximant' &&
    Number.isInteger(t.source.m) && Number.isInteger(t.source.n)).map(t => key(t.source)));
  const dlog = () => $('method').value === 'dlog';
  const degree = () => $('degree').valueAsNumber;
  $('method').value = saved?.method === 'dlog' ? 'dlog' : 'pade';
  $('degree').value = Number.isInteger(saved?.degree) && saved.degree >= 1 && saved.degree <= 12 ? saved.degree : 6;
  $('fits').replaceChildren();
  $('spread').textContent = $('fit-status').textContent = $('reason').textContent = '';
  $('fit-download').disabled = $('all-fits').disabled = true;
  $('clear-fits').disabled = !selected.size;

  async function request(op, args) {
    const client = worker ??= createClient();
    handle ??= client.request('load', { text: record.text, sitesText: record.sitesText });
    return client.request(op, { handle: (await handle).handle, name:logSource||name, ...args });
  }

  function update() {
    for (const b of $('fits').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(selected.has(b.dataset.fit)));
    }
    $('clear-fits').disabled = !selected.size;
    $('plot').textContent = selected.size ? (dlog() ? 'Dlog-Padé' : 'Padé') : 'Partial Sums';
  }
  function fill(data) {
    const rows = data.approximants;
    $('reason').textContent = '';
    $('fit-status').replaceChildren(data.eligible_fits + ' eligible fits of ' + rows.length + ' at ',
      tex(argument+'='),String(Number(data.evaluation_point.toPrecision(7))));
    $('fit-download').disabled = false;
    $('all-fits').disabled = !data.eligible_fits;
    const range = data.eligible_value_range;
    $('spread').textContent = range ? range.map(v => v.toPrecision(8)).join(' – ') + '. ' + data.comparison_note : '';
    const grid = $('fits');
    const heading = document.createElement('tr');
    const th = value => Object.assign(document.createElement('th'), { textContent: value });
    heading.append(tex('m/n', th('')));
    for (let n = 1; n <= Math.max(0, ...rows.map(r => r.n)); n++) heading.append(tex(String(n),th('')));
    grid.replaceChildren(heading);
    for (let m = 0; m <= Math.max(-1, ...rows.map(r => r.m)); m++) {
      const tr = grid.insertRow();
      tr.append(tex(String(m),th('')));
      for (let n = 1; n < heading.childElementCount; n++) {
        const cell = tr.insertCell();
        const row = rows.find(r => r.m === m && r.n === n);
        if (!row) continue;
        const button = document.createElement('button');
        if (row.status==='rejected') button.textContent='Rejected';
        else tex(decimal(+row.value.toPrecision(5)),button);
        button.dataset.fit = key(row);
        button.dataset.status = row.eligible ? 'eligible' : row.status === 'fit' ? 'ineligible' : 'rejected';
        button.title = '[' + key(row) + '] ' + diagnostic(row) + (row.value == null ? '' : ' · ' + row.value);
        button.onfocus = button.onmouseenter = () => { $('reason').textContent = button.title; };
        button.onclick = () => {
          $('reason').textContent = button.title;
          if (!selected.delete(key(row)) && row.status === 'fit') selected.add(key(row));
          update();
          redraw();
        };
        cell.append(button);
      }
    }
    update();
  }
  function refresh(at, show) {
    if (!show && !selected.size) return;
    const id = [at, degree(), dlog()].join(',');
    if (id === lastKey) return;
    lastKey = id;
    $('all-fits').disabled = $('fit-download').disabled = true;
    const seq = ++generation;
    clearTimeout(timer);
    if (!handle) $('fit-status').textContent = 'Loading Python and GLC…';
    timer = setTimeout(async () => {
      try {
        const data = await request('table', { at, degree: degree(), dlog: dlog() });
        if (generation !== seq) return;
        table = logSource ? freeEnergyTable(data) : data;
        fill(table);
      } catch (error) {
        if (generation !== seq) return;
        $('fit-status').textContent = error.message;
        $('fits').replaceChildren();
        $('spread').textContent = '';
        $('all-fits').disabled = $('fit-download').disabled = true;
        lastKey = null;
      }
    }, 30);
  }
  $('all-fits').onclick = () => {
    selected.clear();
    for (const row of table.approximants) if (row.eligible) selected.add(key(row));
    update();
    redraw();
  };
  $('fit-download').onclick = () => download(name + '-' + $('method').value + '.json', JSON.stringify(table, null, 2));
  $('clear-fits').onclick = () => { selected.clear(); update(); redraw(); };
  $('method').onchange = $('degree').onchange = () => {
    if (!$('degree').checkValidity()) { $('degree').reportValidity(); $('degree').value = 6; }
    selected.clear();
    update();
    redraw();
  };
  update();
  return {
    refresh,
    get size() { return selected.size; },
    decorate(panel) {
      panel.method = $('method').value;
      panel.degree = degree();
      if (!selected.size) return;
      if (dlog()) panel.y.label = '$f^{\\prime}/f$';
      panel.traces.push(...Array.from(selected, (pair, i) => {
        const [m, n] = pair.split('/').map(Number);
        return { id: 'fit-' + pair, kind: 'line', label: '$[' + pair + ']$',
          source: { kind: 'approximant', method: panel.method, m, n, series: name, result: record.id,
            variable: panel.x.variable },
          style: { width: .9, dash: ['none','4 2','1 1.8'][Math.floor(i / 6) % 3] }
        };
      }));
    },
    curve(source, x) {
      const { m, n, variable, method } = source;
      const id = [m, n, variable, method, x[0], x.at(-1)].join(':');
      if (!cache.has(id)) {
        if (cache.size >= 96) cache.delete(cache.keys().next().value);
        const args = { m, n, dlog: method === 'dlog', x: variable === 'T' ? x.map(t => 1/t) : x };
        cache.set(id, request('approximant', args).then(y => ({
          x, y:logSource ? y.map((value,i)=>fromLogFit(value,args.x[i],args.dlog)) : y
        })));
      }
      return cache.get(id);
    },
    destroy() {
      generation++;
      clearTimeout(timer);
      const client = worker;
      handle?.then(({handle}) => client.request('release', {handle})).catch(() => {});
    }
  };
}

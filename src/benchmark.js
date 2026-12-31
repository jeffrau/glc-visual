import { drawLattice } from './ui/lattices.js';
import { createClient } from './compute/client.js';
import { benchmark } from './compute/reference.js';
import { calculations, example_project } from './studio/examples.js';
import { expandModel } from './studio/model.js';
import { specification } from './studio/plan.js';

const $ = selector => document.querySelector(selector);
const text = (selector, value) => { $(selector).textContent = value; };
const mib = bytes => (bytes / 2 ** 20).toFixed(2) + ' MiB';
const names = ['square', 'planar', 'dimer'];

for (const key of names) drawLattice($('#' + key + ' svg'), key);

for (const n of [6, 8, 9]) {
  const row = $('#timings').insertRow();
  row.id = 'order' + n;
  row.insertCell().textContent = n;
  row.insertCell().textContent = '—';
  row.insertCell().textContent = '—';
}

function download(container, filename, value, label) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = URL.createObjectURL(new Blob([value], { type: 'application/json' }));
  link.textContent = label;
  container.append(link);
}

function update(event, { key, saved, order, repeat, times, capabilities: c, coldMs }) {
  switch (event) {
    case 'ready':
      text('#version', c.glc + ' · ' + c.glcCommit.slice(0, 7));
      text('#compiler', c.emscripten);
      text('#cold', (coldMs / 1000).toFixed(2) + ' s');
      text('#memory', mib(c.wasmBytes));
      text('#size', mib(c.moduleBytes));
      text('#status', 'Checking the cluster limit…');
      break;
    case 'start':
      text('#status', 'Checking ' + $('#' + key + ' h3').textContent + '…');
      text('#' + key + ' .outcome', 'Running');
      break;
    case 'recovered':
      text('#recovery', '✓ GLC enforced the cluster limit and the same worker completed the next run.');
      break;
    case 'checked': {
      text('#' + key + ' .outcome', '✓ Passed');
      const files = $('#' + key + ' .files');
      download(files, key + '.json', saved.text, 'Result');
      if (saved.sitesText) download(files, key + '.json.sites.json', saved.sitesText, 'Site Map');
      break;
    }
    case 'timing':
      text('#status', `Timing order ${order} · run ${repeat} of 3…`);
      break;
    case 'timed': {
      const row = $('#order' + order);
      const median = [...times].sort((a, b) => a - b)[1];
      row.cells[1].textContent = (median * 1000).toFixed(1) + ' ms';
      row.cells[2].replaceChildren();
      download(row.cells[2], `square-${order}.json`, saved.text, 'JSON');
    }
  }
}

let client;
$('#cancel').onclick = () => client?.close();
$('#run').onclick = async () => {
  $('#run').disabled = true;
  $('#cancel').hidden = false;
  $('#details').hidden = true;
  document.body.dataset.state = 'running';
  for (const link of document.querySelectorAll('a[download]')) {
    URL.revokeObjectURL(link.href);
    link.remove();
  }
  for (const node of $('#reference-panel').querySelectorAll('dd, tbody td:not(:first-child)')) node.textContent = '—';
  for (const node of document.querySelectorAll('.outcome')) node.textContent = 'Pending';
  text('#status', 'Starting GLC…');
  text('#recovery', 'Testing recovery from a cluster limit…');
  let progressEvents = 0;
  try {
    const controller = new AbortController();
    client = { close: () => controller.abort() };
    const examples = Object.fromEntries(await Promise.all(names.map(async key => {
      const response = await fetch(`examples/${key}.json`, { signal: controller.signal });
      if (!response.ok) throw new Error('Could not open the ' + key + ' example');
      return [key, await response.json()];
    })));
    const start = performance.now();
    client = createClient(event => { if (event.type === 'progress') progressEvents++; });
    const report = await benchmark(client.request, examples, update, start);
    text('#report', JSON.stringify({ ...report, progressEvents }, null, 2));
    $('#details').hidden = false;
    $('#details').open = false;
    text('#status', 'All reference checks passed.');
    document.body.dataset.state = 'done';
  } catch (error) {
    const cancelled = error.name === 'AbortError';
    text('#status', error.message);
    for (const node of document.querySelectorAll('.outcome')) {
      if (node.textContent === 'Running') node.textContent = cancelled ? 'Cancelled' : 'Failed';
    }
    if ($('#recovery').textContent.startsWith('Testing')) text('#recovery', 'Recovery check incomplete.');
    if (!cancelled) {
      $('#details').hidden = false;
      text('#report', error.traceback || error.stack || error.message);
    }
    document.body.dataset.state = cancelled ? 'idle' : 'error';
  } finally {
    client?.close();
    client = null;
    $('#cancel').hidden = true;
    $('#run').disabled = false;
  }
};

// Use the same editable recipes and solver requests as Studio. Bypass History
// and keep the worker alive between calls to expose reusable solver work.
const picker = $('#example');
const order = $('#example-order');
const times = $('#example-times');
const seconds = t => t < 0.001 ? '<0.001' : t.toFixed(3);
for (const { id, name } of calculations) picker.add(new Option(name, id));

function select_example(example) {
  picker.value = example.id;
  order.min = example.kind === 'high_temperature' ? 2 : 0;
  order.value = example.order;
  times.replaceChildren();
  text('#example-status', 'Gallery order ' + example.order + ' · One worker');
}

function show_panel() {
  const id = location.hash.slice(1);
  const entry = calculations.find(item => item.id === id);
  const examples = !!entry || id === 'examples';
  if ($('#example-panel').hidden === examples || (entry && picker.value !== entry.id)) client?.close();
  $('#example-panel').hidden = !examples;
  $('#reference-panel').hidden = examples;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === (examples ? '#examples' : '#references')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (entry && picker.value !== entry.id) select_example(entry);
}
select_example(calculations[0]);
picker.onchange = () => {
  history.replaceState(null, '', '#' + picker.value);
  select_example(calculations[picker.selectedIndex]);
};
window.addEventListener('hashchange', show_panel);
show_panel();

$('#stop').onclick = () => client?.close();
$('#example-form').onsubmit = async event => {
  event.preventDefault();
  if (client) return;
  picker.disabled = order.disabled = true;
  $('#measure').hidden = true;
  $('#stop').hidden = false;
  const status = message => text('#example-status', message);
  let row;
  try {
    const { model, plan } = example_project(picker.value, Examples, Model);
    plan.order = order.valueAsNumber;
    const run = specification(expandModel(model, Model), model, plan);
    row = times.insertRow(0);
    for (const value of [plan.order, '—', '—', '—']) row.insertCell().textContent = value;
    status('Starting GLC…');
    const start = performance.now();
    client = createClient();
    const solver = await client.request('init');
    row.cells[1].textContent = seconds((performance.now() - start) / 1000);
    const repeats = [];
    for (let i = 0; i <= 3; i++) {
      status(i ? 'Repeat ' + i + ' of 3…' : 'First solve…');
      const reply = await client.request('run', { run });
      if (JSON.parse(reply.text).computed_order !== plan.order)
        throw Error('The solver did not reach the requested order.');
      if (i === 0) row.cells[2].textContent = seconds(reply.seconds);
      else repeats.push(reply.seconds);
    }
    row.cells[3].textContent = seconds([...repeats].sort((a, b) => a - b)[1]);
    const detail = times.insertRow(1).insertCell();
    detail.colSpan = 4;
    detail.textContent = 'Repeats · ' + repeats.map(seconds).join(' · ');
    status('GLC ' + solver.glc + ' · ' + solver.glcCommit.slice(0, 7) + ' · One worker');
  } catch (error) {
    if (row) row.cells[3].textContent = error.name === 'AbortError' ? 'Cancelled' : 'Failed';
    status(error.message);
  } finally {
    client?.close();
    client = null;
    picker.disabled = order.disabled = false;
    $('#measure').hidden = false;
    $('#stop').hidden = true;
  }
};

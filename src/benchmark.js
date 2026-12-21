import { createClient } from './compute/client.js';
import { benchmark } from './compute/reference.js';

const $ = selector => document.querySelector(selector);
const text = (selector, value) => { $(selector).textContent = value; };
const mib = bytes => (bytes / 2 ** 20).toFixed(2) + ' MiB';
const names = ['square', 'planar', 'dimer'];

// Compact drawings of the actual reference lattices. Opposite arrows distinguish
// the sublattices, and alternating line weights distinguish the dimer bonds.
for (const key of names) {
  const svg = $('#' + key + ' svg');
  const draw = (name, attrs) => {
    const node = document.createElementNS(svg.namespaceURI, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    svg.append(node);
  };
  if (key === 'dimer') {
    for (let i = 0; i < 5; i++) {
      draw('line', { x1: 10 + i * 16, x2: 26 + i * 16, y1: 39, y2: 39,
        stroke: i % 2 ? 'var(--rule)' : 'var(--blue)', 'stroke-width': i % 2 ? 1.5 : 5 });
    }
    for (let i = 0; i < 6; i++) draw('circle', { cx: 10 + i * 16, cy: 39, r: 4 });
    continue;
  }
  for (let i = 0; i < 3; i++) {
    const pos = 17 + i * 22;
    draw('path', { d: `M28 ${pos}h44 M${pos + 11} 17v44`, stroke: 'var(--rule)' });
  }
  for (let i = 0; i < 9; i++) {
    const x = 28 + (i % 3) * 22, y = 17 + Math.floor(i / 3) * 22;
    const flip = key === 'square' && i % 2;
    const angle = key === 'planar' ? 55 : flip ? 180 : 0;
    const color = flip ? 'var(--red)' : 'var(--blue)';
    draw('circle', { cx: x, cy: y, r: 3.2, fill: color });
    draw('path', { d: 'M0 6V-8 M-3 -5L0 -8L3 -5', fill: 'none', stroke: color,
      'stroke-width': 1.6, transform: `translate(${x},${y}) rotate(${angle})` });
  }
}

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
      text('#pyodide', c.pyodide);
      text('#cold', (coldMs / 1000).toFixed(2) + ' s');
      text('#memory', mib(c.wasmBytes));
      text('#size', mib(c.wheelBytes));
      text('#status', 'Checking the cluster limit…');
      break;
    case 'start':
      text('#status', 'Checking ' + $('#' + key + ' h3').textContent + '…');
      text('#' + key + ' .outcome', 'Running');
      break;
    case 'recovered':
      text('#recovery', '✓ Python caught the cluster limit and the same worker completed the next run.');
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
  for (const node of document.querySelectorAll('dd, tbody td:not(:first-child)')) node.textContent = '—';
  for (const node of document.querySelectorAll('.outcome')) node.textContent = 'Pending';
  text('#status', 'Starting Python…');
  text('#recovery', 'Testing recovery from a cluster limit…');
  let progressEvents = 0;
  try {
    client = createClient(event => { if (event.type === 'progress') progressEvents++; });
    const examples = Object.fromEntries(await Promise.all(names.map(async key => {
      const response = await fetch(`examples/${key}.json`);
      if (!response.ok) throw new Error('Could not open the ' + key + ' example');
      return [key, await response.json()];
    })));
    const report = await benchmark(client.request, examples, update);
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
    $('#cancel').hidden = true;
    $('#run').disabled = false;
  }
};

import { editor } from '../model/editor.js';
import { createClient } from './client.js';
import { runScript } from './scripts.js';
import { drawLattice } from '../ui/lattices.js';
import { validate } from '../core/schema.js';
import { recent } from '../core/database.js';

const $ = id => document.getElementById(id);
const dialog = $('run-dialog');
const status = message => { $('run-status').textContent = message; };

export function runWorkspace({ read, download, save, open, currentRun }) {
  let manifest, source, client, busy = false, items, sequence = 0;
  const form = $('run-form');
  const readJSON = async path => JSON.parse(await read(path));

  function compute() {
    return client ??= createClient(event => {
      if (event.type === 'log') {
        $('log').textContent += event.line + '\n';
        $('run-output').hidden = false;
      }
      if (event.type === 'progress') {
        status('Computing · ' + event.elapsed.toFixed(2) + ' s');
        $('log').textContent += 'Size ' + event.size + ' · ' + event.count.toLocaleString() + ' classes\n';
        $('run-output').hidden = false;
      }
    });
  }
  const builder = editor({
    request: ({op, ...params}) => compute().request(op, params),
    change() { matches(); $('run-output').hidden = true; }
  });
  function specification() {
    const custom = $('example').value === 'custom';
    const spec = custom ? builder.snapshot() : structuredClone(source);
    const square = spec.model === 'square';
    const exchange = $('exchange').valueAsNumber;
    if (square) spec.modelSnapshot.parameters[0].value = exchange;
    else if (spec.model === 'dimer') spec.modelSnapshot.bonds[1].J = exchange;
    else if (!custom) for (const bond of spec.modelSnapshot.bonds) bond.J = exchange;
    if (square && exchange !== 1) spec.modelSnapshot.name = 'Square Heisenberg · J = ' + exchange;
    if (spec.model === 'planar' && exchange !== -1) spec.modelSnapshot.name = 'Classical planar · J = ' + exchange;
    if (spec.model === 'dimer' && exchange !== .3) spec.modelSnapshot.name = 'Alternating chain · J₂/J₁ = ' + exchange;
    if (!$('measure').checked) spec.measurements = [];
    spec.expansion.order = $('order').valueAsNumber;
    if ($('limit').value) spec.expansion.limits = { max_clusters: $('limit').valueAsNumber };
    validate('run', spec);
    return spec;
  }
  function matches() {
    $('cached').hidden = true;
    if (!source || !manifest || !form.checkValidity()) return;
    let serial;
    try { serial = JSON.stringify(specification()); }
    catch (error) { status(error.message); return; }
    for (const {key, project} of items) {
      const match = project.runs.find(run => run.revision === manifest.glcCommit &&
        run.input === serial && project.results.some(ref => ref.id === run.result));
      if (!match) continue;
      $('cached').hidden = false;
      $('reuse').onclick = () => { dialog.close(); open(key, match.result); };
      break;
    }
  }
  function setBusy(isBusy) {
    busy = isBusy;
    $('run-options').disabled = busy;
    $('close-run').disabled = busy;
    $('stop').hidden = !busy;
    $('reuse').disabled = busy;
    $('stop').disabled = false;
  }

  async function choose(saved) {
    const model = $('example').value;
    const token = ++sequence;
    const custom = model === 'custom';
    dialog.classList.toggle('building', custom);
    $('model-editor').hidden = !custom;
    for (const field of $('model-editor').querySelectorAll('input,select')) field.disabled = !custom;
    $('run-lattice').hidden = custom;
    $('exchange').disabled = custom;
    $('exchange-name').closest('label').hidden = custom;
    source = null;
    $('run-output').hidden = true;
    $('cached').hidden = true;
    $('go').disabled = $('inspect').disabled = $('script').disabled = true;
    status(custom ? 'Finding shells with GLC…' : 'Opening the model…');
    $('lattice').disabled = $('example').disabled = true;
    try {
      const data = custom ? await builder.load(saved) : await readJSON('examples/' + model + '.json');
      if (token !== sequence) return;
      source = data;
      $('run-lattice').replaceChildren();
      if (!custom) drawLattice($('run-lattice'), model);
      const chain = model === 'dimer';
      $('kind').textContent = chain ? 'Local product · dimer blocks' : 'High temperature';
      $('exchange-name').textContent = chain ? 'Weak exchange J₂ / J₁' : 'Exchange J';
      $('exchange').value = chain ? .3 : model === 'square' ? 1 : -1;
      $('order').value = saved?.expansion?.order ?? (model === 'square' ? 8 : source.expansion.order);
      $('limit').value = saved?.expansion?.limits?.max_clusters ?? '';
      $('measure').checked = saved ? !!saved.measurements?.length : true;
      $('measure-name').textContent = chain ? 'Excitations and dynamical structure factor' :
        'Uniform susceptibility along ' + (model === 'planar' ? 'x' : 'z');
      $('go').disabled = $('inspect').disabled = $('script').disabled = false;
      status('Ready to run on this device.');
      matches();
    } catch (error) { status(error.message); }
    finally { $('example').disabled = false; $('lattice').disabled = !custom; }
  }

  async function start(op) {
    if (busy || !source || !form.reportValidity()) return;
    let run;
    try { run = specification(); }
    catch (error) { status(error.message); return; }
    $('run-output').hidden = true;
    $('log').textContent = '';
    setBusy(true);
    try {
      status('Starting Python and GLC…');
      await compute().request('init');
      status(op === 'run' ? 'Running the expansion…' : 'Checking the model…');
      const reply = await client.request(op, {run});
      if (op === 'check') {
        $('log').textContent = JSON.stringify(reply, null, 2);
        $('run-output').hidden = false;
        $('run-output').open = true;
        status('GLC accepted the calculation.');
      } else {
        $('stop').disabled = true;
        const path = await save(reply, { ...run, id: crypto.randomUUID(), input: JSON.stringify(run),
          revision: manifest.glcCommit, version: manifest.glc, seconds: reply.seconds, status: 'complete' });
        dialog.close();
        location.hash = path;
      }
    } catch (error) {
      if (error.name === 'AbortError') status('Cancelled. You can start a new run.');
      else {
        status(error.message);
        $('log').textContent = error.traceback || error.message;
        $('run-output').hidden = false;
        $('run-output').open = true;
        client?.close();
        client = null;
      }
    } finally { setBusy(false); }
  }
  $('build-model').onclick = () => {
    $('example').value = 'custom';
    const saved = currentRun();
    if (saved?.model?.startsWith('cell-')) {
      const key = saved.model.slice(5);
      if ([...$('lattice').options].some(o => o.value === key)) {
        $('lattice').value = key;
        launch(saved);
        return;
      }
    }
    launch();
  };
  $('new-run').onclick = () => { if ($('example').value === 'custom') $('example').value = 'square'; launch(); };
  async function launch(saved) {
    dialog.showModal();
    $('run-options').disabled = true;
    status('Opening the calculation workspace…');
    try {
      [manifest, items] = await Promise.all([readJSON('wheels/manifest.json'), recent()]);
      $('solver').textContent = 'GLC ' + manifest.glc + ' · WebAssembly · 1 thread · long double';
      $('history').replaceChildren();
      for (const { key, project } of items) for (const run of project.runs) {
        if (run.status !== 'complete' || !project.results.some(ref => ref.id === run.result)) continue;
        const button = document.createElement('button');
        button.textContent = run.modelSnapshot.name + ' · Order ' + run.expansion.order +
          ' · ' + Number(run.seconds).toPrecision(3) + ' s · GLC ' + run.version;
        button.onclick = () => { dialog.close(); open(key, run.result); };
        $('history').append(button);
      }
      $('past').hidden = !$('history').childElementCount;
      await choose(saved);
      $('run-options').disabled = false;
    } catch (error) { status(error.message); }
  }
  $('lattice').onchange = $('example').onchange = () => choose();
  form.oninput = () => { $('run-output').hidden = true; matches(); };
  form.onsubmit = e => { e.preventDefault(); start('run'); };
  $('inspect').onclick = () => start('check');
  $('script').onclick = async () => {
    if (!source || !form.reportValidity()) return;
    try {
      const run = specification();
      const code = runScript(await read('py/glcapp/bridge.py'), run, manifest.glc);
      download(run.model + '.py', new Blob([code], { type: 'text/plain' }));
    } catch (error) { status(error.message); }
  };
  $('stop').onclick = () => { client?.close(); client = null; };
  $('close-run').onclick = () => dialog.close();
  dialog.oncancel = e => { if (busy) e.preventDefault(); };
  dialog.onclose = () => { client?.close(); client = null; };
  window.addEventListener('beforeunload', event => {
    if (busy) { event.preventDefault(); event.returnValue = ''; }
  });
}

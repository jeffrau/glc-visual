import { lattices, latticeModel, matrix, displacement, shellLinks, sameBond } from './lattices.js';

const $ = id => document.getElementById(id);
const norm = p => Math.hypot(...p);
const add = (a,b) => a.map((v,i) => v + b[i]);
const node = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const input = (value, label) => {
  const field = Object.assign(document.createElement('input'), { type:'number', step:'any', value, required:true });
  field.setAttribute('aria-label', label);
  return field;
};

// Use the unit cell and a translated copy of each bond. The lattice view is
// a projection of the same fractional coordinates and shifts sent to GLC.
export function project(svg, model, selected, select) {
  const { cell, sites, bonds } = model;
  const n = cell.dimension;
  const angle = Math.PI * Number($('azimuth').value) / 180;
  const elevation = n === 3 ? Math.PI * .20 : Math.PI / 2;
  const turn = ([x,y,z]) => [x*Math.cos(angle) - y*Math.sin(angle),
    -(x*Math.sin(angle) + y*Math.cos(angle))*Math.sin(elevation) + z*Math.cos(elevation)];
  const origin = [0,0,0];
  const dots = new Map(), lines = [];
  const dot = (a, offset) => {
    const point = add(offset, displacement(model, { a:0, b:a, shift:origin }));
    dots.set(point.map(v => v.toFixed(6)).join(','), { a, point: turn(point), home: norm(offset) === 0 });
    return point;
  };
  const v = cell.vectors;
  const offsets = n === 3 ? [-1,0] : [-1,0,1];
  for (const i of offsets) for (const j of n >= 2 ? offsets : [0]) for (const k of n === 3 ? offsets : [0]) {
    const offset = origin.map((_, d) => i*v[0][d]+j*v[1][d]+k*v[2][d]);
    sites.forEach((s, index) => dot(index, offset));
    for (const bond of bonds) {
      const a = dot(bond.a, offset), b = add(a, displacement(model, bond));
      dot(bond.b, add(offset, origin.map((_,d) => v.reduce((s,row,i) => s + row[d]*bond.shift[i],0))));
      lines.push({ a:turn(a), b:turn(b), bond, home:norm(offset) === 0 });
    }
  }
  const xy = [...dots.values()].map(d => d.point);
  const low = [0,1].map(i => Math.min(...xy.map(p => p[i])));
  const high = [0,1].map(i => Math.max(...xy.map(p => p[i])));
  const scale = Math.min(...[340,260].map((size,i) => size / (high[i]-low[i] || .01)));
  const pos = p => p.map((v,i) => [190,150][i] + (v - (high[i]+low[i])/2)*scale);
  const draw = (name, attrs) => {
    const item = document.createElementNS(svg.namespaceURI, name);
    for (const [key,value] of Object.entries(attrs)) item.setAttribute(key,value);
    svg.append(item);
    return item;
  };
  svg.replaceChildren();
  for (const {a,b,bond,home} of lines.sort((l,r) => Number(l.bond === selected) - Number(r.bond === selected))) {
    const [x1,y1] = pos(a), [x2,y2] = pos(b);
    const highlight = bond === selected;
    const edge = draw('line', { x1,y1,x2,y2, stroke: highlight ? 'var(--blue)' : 'var(--muted)',
      opacity: home ? 1 : highlight ? .65 : .27, 'stroke-width': highlight ? 4 : 2, 'stroke-linecap': 'round' });
    edge.style.cursor = 'pointer';
    edge.onclick = () => select(bond);
  }
  for (const {a,point,home} of dots.values()) {
    const [cx,cy] = pos(point);
    draw('circle', { cx,cy, r:home ? 7 : 4, fill:'var(--ink)', opacity:home ? 1 : .5 });
    if (home) draw('text', {x:cx+8, y:cy-8, 'font-size':13}).textContent = +a+1;
  }
}

const bondName = b => (+b.a+1) + ' → ' + (+b.b+1) + '   (' + b.shift.join(', ') + ')';

export function editor({ request, change }) {
  for (const [id, [name]] of Object.entries(lattices)) $('lattice').add(new Option(name, id));
  $('lattice').value = 'honeycomb';
  let model, selected, shells;
  function paint() {
    if (!model) return;
    project($('structure'), model, selected, chooseBond);
    $('link-info').textContent = model.sites.length + ' sites · ' + model.bonds.length + ' bonds per cell';
    change();
  }
  function chooseBond(bond) {
    selected = bond;
    $('link').replaceChildren(...model.bonds.map((b,i) => new Option(bondName(b), i, false, b === bond)));
    $('tensor').replaceChildren();
    $('matrix-editor').hidden = !selected;
    if (bond) {
      const values = typeof bond.J === 'number' ? matrix(bond.J) : bond.J.constant;
      for (const [i,row] of values.entries()) for (const [j,value] of row.entries()) {
        const field = input(value, 'J ' + 'xyz'[i] + 'xyz'[j]);
        field.oninput = () => {
          if (!field.checkValidity()) return;
          values[i][j] = field.valueAsNumber;
          bond.J = {constant:values};
          change();
        };
        $('tensor').append(field);
      }
    }
    paint();
  }
  function replaceShell(shell, group, exchange) {
    model.bonds = model.bonds.filter(b => b.group !== shell && !group.some(link => sameBond(link,b)));
    if (exchange != null) {
      for (const [i,link] of group.entries()) {
        model.bonds.push({ ...link, id:shell + '-' + i, group:shell, J:exchange });
      }
    }
    chooseBond(model.bonds.find(b => b.group === shell) || model.bonds[0]);
  }

  async function load(saved) {
    const key = $('lattice').value;
    const previous = saved?.modelSnapshot;
    const restore = previous?.id === 'cell-' + key;
    const next = latticeModel(key);
    model = null;
    $('structure').replaceChildren();
    $('shells').replaceChildren();
    $('matrix-editor').hidden = true;
    $('azimuth').value = next.cell.dimension === 3 ? 27 : 0;
    $('spin').value = restore ? previous.sites[0].spin : '1/2';
    $('manual').open = false;
    $('bond-message').textContent = '';
    for (const pick of ['bond-a','bond-b']) {
      $(pick).replaceChildren(...next.sites.map((s,i) => new Option(i+1,s.id)));
    }
    $('shift').replaceChildren(...next.cell.vectors.map((_,i) => {
      const field = input(0, 'Shift ' + 'abc'[i]);
      field.step = '1';
      field.required = false;
      field.disabled = i >= next.cell.dimension;
      const box = node('label', 'Δ' + 'abc'[i]);
      box.append(field);
      return box;
    }));
    shells = shellLinks(key, await request({op:'shells', model:next}));
    model = next;
    if (restore) model.bonds = structuredClone(previous.bonds);
    for (const [i, links] of shells.entries()) {
      const group = i + 1;
      const title = key === 'shastry' && i === 1 ? 'Dimers' : 'J' + group;
      const initial = model.bonds.find(b => b.group === group);
      const on = Object.assign(document.createElement('input'), { type:'checkbox', checked:restore ? !!initial : i === 0 });
      const label = node('label','');
      const distance = +norm(displacement(model,links[0])).toPrecision(5);
      label.append(on, title + ' · d = ' + distance + ' · ' + links.length + ' bonds');
      const coupling = input(typeof initial?.J === 'number' ? initial.J : i === 0 ? 1 : .1, title);
      coupling.disabled = !on.checked;
      on.onchange = coupling.onchange = () => {
        coupling.disabled = !on.checked;
        if (!coupling.disabled && !coupling.reportValidity()) return;
        replaceShell(group, links, on.checked ? coupling.valueAsNumber : null);
      };
      $('shells').append(label, coupling);
      if (!restore && on.checked) replaceShell(group, links, coupling.valueAsNumber);
    }
    if (restore) chooseBond(model.bonds[0]);
    return snapshot();
  }

  $('add-bond').onclick = () => {
    const a = $('bond-a').value, b = $('bond-b').value;
    const shift = [...$('shift').querySelectorAll('input')].map(f => f.value === '' ? 0 : f.valueAsNumber);
    const message = $('bond-message');
    if (!shift.every(Number.isSafeInteger) || (a === b && shift.every(v => v === 0))) {
      message.textContent = 'Use integer shifts and two distinct sites or cells.';
      return;
    }
    const bond = {a,b,shift,J:1};
    const duplicate = model.bonds.find(item => sameBond(bond,item));
    if (duplicate) {
      message.textContent = 'Already present. Its stored direction is selected below.';
      chooseBond(duplicate);
      return;
    }
    bond.id = 'manual-' + [a,b,...shift].join('_');
    message.textContent = 'Added ' + bondName(bond);
    model.bonds.push(bond);
    chooseBond(bond);
  };
  $('link').onchange = () => chooseBond(model.bonds[+$('link').value]);
  $('azimuth').oninput = paint;
  $('spin').onchange = change;
  $('isotropic').onclick = () => {
    const bond = selected;
    const xx = $('tensor').firstElementChild;
    if (!xx.reportValidity()) return;
    bond.J = xx.valueAsNumber;
    chooseBond(bond);
  };
  $('omit').onclick = () => {
    model.bonds = model.bonds.filter(b => b !== selected);
    if (selected.group && !model.bonds.some(b => b.group === selected.group)) {
      const label = $('shells').querySelectorAll('label')[selected.group-1];
      label.querySelector('input').checked = false;
      label.nextElementSibling.disabled = true;
    }
    chooseBond(model.bonds[0]);
  };
  function snapshot() {
    if (!model?.bonds.length) throw new Error('Select at least one exchange bond.');
    const spec = structuredClone(model);
    for (const site of spec.sites) site.spin = $('spin').value;
    return {schema:1, id:spec.id, model:spec.id, modelSnapshot:spec,
      expansion:{kind:'high_temperature', order:4, symmetry:false},
      measurements:[{kind:'observable', name:'mz', operator:{kind:'spin', direction:[0,0,1]}}]};
  }
  return {load, snapshot};
}

import { evaluate, numeric, ticks } from './evaluate.js';

function svg(tag, attrs, label) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (label != null) node.textContent = label;
  return node;
}

export const symbol = v => v === 'beta' ? 'β' : v === 'lambda' ? 'λ' : v;
const colors = ['#111111', '#1f62c9', '#c62828', '#009e73'];
const dashes = ['none', '8 4', '2 3', '8 3 2 3'];

export function preview(series, { chart, legend, variable, from, to, title }) {
  let hidden = new Set();
  const c = series.coefficients.map(numeric);
  const orders = Array.from({ length: Math.min(4, c.length) }, (_, i) => c.length - i - 1);
  const buttons = orders.map((order, i) => {
    const button = document.createElement('button');
    button.setAttribute('aria-pressed', 'true');
    const line = svg('svg', { width: 27, height: 8, 'aria-hidden': true });
    line.append(svg('line', { x1: 0, x2: 27, y1: 4, y2: 4, stroke: colors[i],
      'stroke-width': 2, 'stroke-dasharray': dashes[i] }));
    button.append(line, 'Order ' + order);
    button.onclick = () => {
      if (hidden.has(i)) hidden.delete(i);
      else if (hidden.size < orders.length - 1) hidden.add(i);
      button.setAttribute('aria-pressed', String(!hidden.has(i)));
      draw();
    };
    return button;
  });
  legend.replaceChildren(...buttons);
  const axes = [new Option(symbol(series.variable), series.variable)];
  if (series.variable === 'beta') axes.push(new Option('T = 1/β', 'T'));
  variable.replaceChildren(...axes);
  variable.disabled = axes.length === 1;

  function draw() {
    const a = from.valueAsNumber, b = to.valueAsNumber;
    const inverse = variable.value === 'T';
    if (!(a < b) || !Number.isFinite(b - a) || (inverse && a <= 0)) {
      chart.textContent = 'Choose an increasing interval. Temperature must be positive.';
      return;
    }
    let low = Infinity, high = -Infinity;
    const samples = orders.map((order, i) => {
      if (hidden.has(i)) return [];
      return Array.from({ length: 401 }, (_, j) => {
        const x = a + (b - a) * (j / 400);
        const y = evaluate(c, inverse ? 1 / x : x, order);
        low = Math.min(low, y);
        high = Math.max(high, y);
        return y;
      });
    });
    if (!Number.isFinite(high - low)) {
      chart.textContent = 'Values exceed the plotting range. Try a smaller interval.';
      return;
    }
    const margin = (high - low || Math.abs(high) || 1) * .07;
    low -= margin;
    high += margin;
    const x = v => 102 + 554 * (v - a) / (b - a);
    const y = v => 384 - 350 * (v - low) / (high - low);
    const root = svg('svg', { viewBox: '0 0 692 455', role: 'img',
      'aria-label': title + ' partial sums against ' + symbol(variable.value), 'font-size': 17 });
    const grid = d => root.append(svg('path', { d, stroke: 'var(--hairline)' }));
    for (const value of ticks(a, b, 6)) {
      grid(`M${x(value)} 34v350`);
      root.append(svg('text', { x: x(value), y: 407, 'text-anchor': 'middle' }, value));
    }
    for (const value of ticks(low, high)) {
      grid(`M102 ${y(value)}h554`);
      root.append(svg('text', { x: 92, y: y(value) + 5, 'text-anchor': 'end' }, +value.toPrecision(6)));
    }
    root.append(svg('text', { x: 379, y: 441, 'text-anchor': 'middle', 'font-style': 'italic',
      'font-size': 21 }, inverse ? 'T = 1/β' : symbol(series.variable)));
    const unit = title === 'Heat Capacity' ? 'C' : title === 'Entropy' ? 'S' : '';
    const label = svg('text', { x: 102, y: 21 }, unit ? unit + ' / k' : title);
    if (unit) label.append(svg('tspan', { dy: 4, 'font-size': 12 }, 'B'));
    root.append(label);
    for (let i = samples.length - 1; i >= 0; i--) {
      if (hidden.has(i)) continue;
      const d = samples[i].map((v, j) => (j === 0 ? 'M' : 'L') +
        (102 + 554 * j / 400).toFixed(2) + ' ' + y(v).toFixed(2)).join('');
      root.append(svg('path', { d, stroke: colors[i], 'stroke-dasharray': dashes[i],
        'stroke-width': 2, fill: 'none' }));
    }
    root.append(svg('rect', { x: 102, y: 34, width: 554, height: 350, fill: 'none', stroke: colors[0] }));
    chart.replaceChildren(root);
  }
  function reset() {
    hidden = new Set();
    buttons.forEach(b => b.setAttribute('aria-pressed', 'true'));
    from.value = variable.value === 'T' ? 1 : 0;
    to.value = variable.value === 'T' ? 4 : 1;
    draw();
  }
  variable.onchange = reset;
  from.onchange = to.onchange = draw;
  reset();
  return reset;
}

import { ticks } from '../series/evaluate.js';

export const presets = {
  'journal-single': [3.375, 2.6, 9],
  'journal-double': [7, 4.35, 11],
  slide: [12, 6.75, 18],
  screen: [8, 5.25, 13]
};

export function extent(series) {
  let low = Infinity, high = -Infinity;
  for (const { y, dy, lower, upper, value, axis } of series) {
    if (axis === 'x') continue;
    const ys = y ?? lower ?? [value];
    for (const [i, point] of ys.entries()) {
      if (point === null) continue;
      if (!Number.isFinite(point)) throw new Error('Values exceed the plotting range');
      low = Math.min(low, point - (dy?.[i] ?? 0));
      high = Math.max(high, (upper?.[i] ?? point) + (dy?.[i] ?? 0));
    }
  }
  const margin = (high - low || Math.abs(high) || 1) * .07;
  if (!Number.isFinite(high - low + margin * 2)) throw new Error('Choose a smaller range');
  return [low - margin, high + margin];
}

export function layout(size, font, x, y) {
  const width = size.width * 72, height = size.height * 72;
  const left = 4.4 * font, right = width - font * 1.5;
  const top = font, bottom = height - font * 3.35;
  const px = value => left + (right - left) * ((value - x[0]) / (x[1] - x[0]));
  const py = value => bottom - (bottom - top) * ((value - y[0]) / (y[1] - y[0]));
  const count = Math.max(2, Math.min(6, Math.floor((right-left)/(3*font))));
  const tx = ticks(...x, count), ty = ticks(...y, 5);
  return { width, height, left, right, top, bottom, px, py, tx, ty };
}

export function linePath({ x, y }, { px, py }) {
  if (x.length !== y.length) throw new Error('Trace length mismatch');
  let path = '', start = true;
  for (let i = 0; i < x.length; i++) {
    if (y[i] === null) { start = true; continue; }
    path += (start ? 'M' : 'L') + px(x[i]).toFixed(3) + ' ' + py(y[i]).toFixed(3);
    start = false;
  }
  return path;
}

export function zoom(range, fraction, scale) {
  const anchor = range[0] + fraction * (range[1] - range[0]);
  return range.map(v => anchor + (v - anchor) * scale);
}

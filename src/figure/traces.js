import { linePath } from './layout.js';

// Convert each trace to plain SVG geometry. Use the same paths for display and export.
export function geometry(kind, data, grid) {
  const { left, right, top, bottom, px, py } = grid;
  if (kind === 'line') return [{ d: linePath(data, grid) }];
  if (kind === 'rule') return [{ d: data.axis === 'x' ?
    `M${px(data.value)} ${top}V${bottom}` : `M${left} ${py(data.value)}H${right}` }];
  if (kind === 'band') {
    const { x, lower, upper } = data;
    const above = linePath({ x, y: upper }, grid);
    const below = linePath({ x: [...x].reverse(), y: [...lower].reverse() }, grid);
    return [{ d: above + 'L' + below.slice(1) + 'Z', filled: true, opacity: .18 }];
  }
  if (kind === 'intensity') {
    // The displayed disk area, not its radius, is proportional to weight.
    return data.weights.flatMap((w,i)=>w>0&&data.max>0?[{
      cx:px(data.x[i]),cy:py(data.y[i]),r:Math.sqrt(w/data.max)*grid.radius,
      filled:true
    }]:[]);
  }
  if (kind !== 'points') throw new Error('Unknown trace kind');
  const points = [];
  for (const [i, x] of data.x.entries()) {
    const y = data.y[i], dx = data.dx?.[i], dy = data.dy?.[i];
    const cx = px(x), cy = py(y);
    const bars = [];
    if (dx) {
      const a = px(x - dx), b = px(x + dx);
      bars.push(`M${a} ${cy}H${b}M${a} ${cy-1.5}v3M${b} ${cy-1.5}v3`);
    }
    if (dy) {
      const a = py(y - dy), b = py(y + dy);
      bars.push(`M${cx} ${a}V${b}M${cx-1.5} ${a}h3M${cx-1.5} ${b}h3`);
    }
    if (bars.length) points.push({ d: bars.join('') });
    points.push({ cx, cy, r: 1.35 });
  }
  return points;
}

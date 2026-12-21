// Compact drawings of the actual reference lattices. Opposite arrows distinguish
// the sublattices, and alternating line weights distinguish the dimer bonds.
export function drawLattice(svg, key) {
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
    return;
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

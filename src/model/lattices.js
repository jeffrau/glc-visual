const identity = [[1,0,0],[0,1,0],[0,0,1]];
const root3 = Math.sqrt(3);
const triangular = [[1,0,0],[.5,root3/2,0],[0,0,1]];
const fcc = [[0,.5,.5],[.5,0,.5],[.5,.5,0]];
const o = [0,0,0];

// Primitive translations are rows. Coordinates are fractional, including
// the transverse direction of the ladder, which does not repeat.
export const lattices = {
  chain: ['Chain', 1, identity, [o]],
  ladder: ['Two-leg ladder', 1, identity, [o,[0,1,0]]],
  square: ['Square', 2, identity, [o]],
  triangular: ['Triangular', 2, triangular, [o]],
  honeycomb: ['Honeycomb', 2, [[root3/2,1.5,0],[-root3/2,1.5,0],[0,0,1]], [o,[1/3,1/3,0]]],
  kagome: ['Kagome', 2, triangular, [o,[.5,0,0],[0,.5,0]]],
  shastry: ['Shastry–Sutherland', 2, [[2,0,0],[0,2,0],[0,0,1]], [o,[.5,0,0],[0,.5,0],[.5,.5,0]]],
  cubic: ['Simple cubic', 3, identity, [o]],
  bcc: ['Body-centred cubic', 3, [[-.5,.5,.5],[.5,-.5,.5],[.5,.5,-.5]], [o]],
  fcc: ['Face-centred cubic', 3, fcc, [o]],
  diamond: ['Diamond', 3, fcc, [o,[.25,.25,.25]]],
  pyrochlore: ['Pyrochlore', 3, fcc, [o,[.5,0,0],[0,.5,0],[0,0,.5]]]
};

export function latticeModel(key, spin = '1/2') {
  const [name, dimension, vectors, positions] = lattices[key];
  return { schema: 1, id: 'cell-' + key, name, cell: { vectors, dimension, coordinates: 'fractional' },
    sites: positions.map((position, i) => ({ id: String(i), position, kind: 'spin', spin })), bonds: [] };
}

export function matrix(j) {
  return identity.map(row => row.map(x => x * j));
}

export function displacement(model, {a,b,shift}) {
  const { sites, cell } = model;
  const d = sites[b].position.map((v,i) => v + shift[i] - sites[a].position[i]);
  return [0,1,2].map(k => cell.vectors.reduce((sum, row, i) => sum + row[k] * d[i], 0));
}

export function shellLinks(key, groups) {
  if (key !== 'shastry') return groups;
  // Retain the orthogonal dimer pattern from the second square shell.
  const dimer = (a,b,shift) => ({a,b,shift});
  return [groups[0], [dimer('0','3',[0,0,0]),dimer('1','2',[1,-1,0])], ...groups.slice(2)];
}

// Each undirected translation class occurs once, including self-links
// across unit cells. A manual link keeps the direction the user chose.
export function sameBond(p, q) {
  return (p.a === q.a && p.b === q.b && p.shift.every((v,i) => v === q.shift[i])) ||
    (p.a === q.b && p.b === q.a && p.shift.every((v,i) => v === -q.shift[i]));
}

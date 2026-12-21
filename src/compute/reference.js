// Public GLC reference calculations. Check the saved files, including the
// companion for grouped sites, so the benchmark also exercises round trips.
function verify(name, actual, expected) {
  if (actual.length !== expected.length || expected.some((target, i) =>
    !Number.isFinite(actual[i]) || Math.abs(actual[i] - target) > 1e-12 * Math.abs(target))) {
    throw new Error(`${name}: expected ${expected.join(', ')}, got ${actual.join(', ')}`);
  }
}

export async function benchmark(request, examples, update) {
  const start = performance.now();
  const capabilities = await request('init');
  const coldMs = performance.now() - start;
  update('ready', { capabilities, coldMs });
  const { square, planar, dimer } = examples;
  const limited = structuredClone(square);
  limited.expansion.limits = { max_clusters: 1 };
  let limit;
  try {
    await request('run', { run: limited });
  } catch (error) {
    if (!error.traceback || !error.message.includes('max_clusters')) throw error;
    limit = error.message;
  }
  if (!limit) throw new Error('GLC did not enforce max_clusters');
  const times = {};
  const progress = [];
  for (const [key, run] of Object.entries({ square, planar, dimer })) {
    update('start', { key });
    const saved = await request('run', { run });
    const { handle } = await request('load', { text: saved.text, sitesText: saved.sitesText });
    const read = async (accessor, args) =>
      (await request('series', { handle, accessor, args })).coefficients;
    try {
      if (key === 'square') {
        verify('Heat capacity', await read('heat_capacity'), [0, 0, 0.375, 0.1875, -0.1640625]);
        verify('Susceptibility', await read('susceptibility', { first: 'mz' }), [0, 0.25, -0.25, 0.125]);
        update('recovered', { limit });
      } else if (key === 'planar') {
        verify('Planar susceptibility', (await read('susceptibility', { first: 'x' })).slice(0, 3), [0, 0.5, 1]);
      } else {
        if (!saved.sitesText) throw new Error('Missing grouped site map');
        verify('Ground energy', (await read('energy')).slice(0, 1), [-0.375]);
        const [point] = await request('spectrum', { handle, momenta: [[0.5]], at: 1 });
        verify('Zone boundary', point.energies, Array(3).fill(1.161165625));
      }
    } finally {
      await request('release', { handle });
    }
    progress.push(key);
    update('checked', { key, saved });
  }
  for (const order of [6, 8, 9]) {
    const run = structuredClone(square);
    run.expansion.order = order;
    times[order] = [];
    for (let repeat = 1; repeat <= 3; repeat++) {
      update('timing', { order, repeat });
      const saved = await request('run', { run });
      times[order].push(saved.seconds);
      if (repeat === 3) update('timed', { order, times: times[order], saved });
    }
  }
  return { capabilities, coldMs, limit, checked: progress, times };
}

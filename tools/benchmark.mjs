import { loadRuntime, example } from './node-runtime.mjs';

const start = performance.now();
const { dispatch, capabilities } = await loadRuntime();
const coldMs = performance.now() - start;
const run = await example('square');
const times = {};
for (const order of [4, 6, 8, 9]) {
  run.expansion.order = order;
  times[order] = [];
  for (let i = 0; i < (order === 4 ? 1 : 3); i++) {
    const reply = dispatch({ op: 'run', run });
    if (reply.type === 'error') throw new Error(reply.error.traceback);
    times[order].push(reply.value.seconds);
  }
}
console.log(JSON.stringify({ engine: process.version, capabilities, coldMs, times }, null, 2));

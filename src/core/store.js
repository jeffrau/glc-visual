import { validate } from './schema.js';
import { readResult } from '../io/results.js';

const id = () => crypto.randomUUID();
const bytes = text => new TextEncoder().encode(text).length;

export function makeProject(name) {
  return { schema: 1, id: id(), name: name || 'Untitled', models: [], runs: [], results: [], figures: [],
    settings: { texMacros: {}, units: {} } };
}

export function resultRecord(text, sitesText = null) {
  const result = readResult(text, sitesText);
  const key = id();
  return { result, ref: { id: key, kind: 'result', name: result.model, bytes: bytes(text) },
    record: { id: key, text, sitesText } };
}

export function validateArchive({ project, records }) {
  validate('project', project);
  if (!Array.isArray(records) || records.length !== project.results.length) throw new Error('Incomplete archive');
  for (const items of [project.results, project.models, project.runs, project.figures]) {
    if (new Set(items.map(x => x.id)).size !== items.length) throw new Error('Duplicate id');
  }
  for (const [i, ref] of project.results.entries()) {
    const rec = records[i];
    if (rec?.id !== ref.id || typeof rec.text !== 'string' || bytes(rec.text) !== ref.bytes ||
        !(rec.sitesText == null || typeof rec.sitesText === 'string')) throw new Error('Result record mismatch');
    readResult(rec.text, rec.sitesText);
  }
}

export async function pack(project, records) {
  const input = new Blob([JSON.stringify({ project, records })]).stream();
  return new Response(input.pipeThrough(new CompressionStream('gzip'))).blob();
}

export async function unpack(blob) {
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
  const archive = await new Response(stream).json();
  validateArchive(archive);
  return archive;
}

// Result text is immutable. Undo retains only the replaced metadata, never
// multi-megabyte result bodies. Navigation and result imports are separate.
export function createStore(initial, save) {
  let project = initial;
  const past = [], future = [];
  function change(patch, history) {
    const inverse = {};
    for (const key of Object.keys(patch)) {
      if (!['name', 'settings', 'models', 'figures'].includes(key)) throw new Error('Invalid project edit');
      inverse[key] = project[key];
    }
    project = { ...project, ...patch };
    history.push(inverse);
    save(project);
  }
  return {
    get project() { return project; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    apply(patch) { change(patch, past); future.length = 0; },
    undo() { if (past.length) change(past.pop(), future); },
    redo() { if (future.length) change(future.pop(), past); }
  };
}

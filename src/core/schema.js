// Only the keywords used in schemas/ are supported. Reject any new ones
// until the reader can enforce them, even when a schema change is accidental.
const schemas = new Map();
const keywords = new Set(['type', 'const', 'required', 'properties', 'additionalProperties',
  'minimum', 'minLength', 'minProperties', 'minItems', 'items', '$ref']);

export async function loadSchemas(read) {
  await Promise.all(['result', 'project', 'model', 'run', 'figure'].map(async name => {
    const file = name + '.json';
    schemas.set(file, JSON.parse(await read('schemas/' + file)));
  }));
}

function check(value, rule, path) {
  for (const name of Object.keys(rule)) {
    if (!keywords.has(name)) throw new Error('Unknown schema keyword ' + name);
  }
  if (rule.$ref) return check(value, schemas.get(rule.$ref), path);
  const type = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  const invalid = () => { throw new Error('Invalid or missing ' + path); };
  if ('const' in rule && rule.const !== value) invalid();
  if (rule.type === 'integer' ? !Number.isSafeInteger(value) : rule.type && rule.type !== type) invalid();
  if (type === 'string' && value.length < rule.minLength) invalid();
  if (type === 'number' && value < rule.minimum) invalid();
  if (type === 'array') {
    if (value.length < rule.minItems) invalid();
    if (rule.items) value.forEach((v, i) => check(v, rule.items, path + '[' + i + ']'));
  }
  if (type === 'object') {
    if (Object.keys(value).length < rule.minProperties) invalid();
    for (const key of rule.required || []) {
      if (!Object.hasOwn(value, key)) throw new Error('Missing ' + path + '.' + key);
    }
    for (const [key, child] of Object.entries(value)) {
      const childRule = Object.hasOwn(rule.properties || {}, key) ? rule.properties[key] : rule.additionalProperties;
      if (childRule) check(child, childRule, path + '.' + key);
    }
  }
}

export function validate(kind, value) {
  check(value, schemas.get(kind + '.json'), kind);
}

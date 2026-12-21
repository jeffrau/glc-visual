import { freeEnergy } from '../series/thermal.js';
import { validate } from '../core/schema.js';

// Retain numeric tokens for native quad results. Always keep the original
// text separately, also on engines without JSON.parse source context.
export function readResult(text, sitesText = null) {
  const tokens = new WeakMap();
  const data = JSON.parse(text, function (key, value, context) {
    if (Array.isArray(this) && typeof value === 'number' && context?.source) {
      if (!tokens.has(this)) tokens.set(this, []);
      tokens.get(this)[key] = context.source;
    }
    return value;
  });
  validate('result', data);
  const classical = data.schema_version === undefined && data.backend === 'high_temperature'
    && data.classical?.schema === 'v1' && data.arithmetic === 'floating';
  const exact = data.schema_version === 2 && data.arithmetic === 'rational'
    && data.coefficient_encoding === 'reduced_fraction';
  if (!classical && !exact && data.schema_version !== 1) throw new Error('Unknown GLC result schema');
  for (const [key, s] of Object.entries(data.series)) {
    if (!key || s.known_order + 1 !== s.coefficients.length) throw new Error('Invalid series order for ' + key);
    const valid = exact ? v => typeof v === 'string' && /^-?\d+(\/[1-9]\d*)?$/.test(v) : Number.isFinite;
    if (!s.coefficients.every(valid)) throw new Error('Invalid coefficient in ' + key);
    delete s.logSource;
    s.tokens = tokens.get(s.coefficients) ?? s.coefficients.map(String);
  }
  for (const per of ['site','cell']) {
    const source='log_partition_per_'+per, key='free_energy_per_'+per;
    const s=data.series[source];
    if (s?.variable==='beta' && !Object.hasOwn(data.series,key)) data.series[key]=freeEnergy(s,source);
  }
  if (sitesText != null) {
    const map = JSON.parse(sitesText);
    if (map?.version !== 1 || !Array.isArray(map.sites) || !/^[0-9a-f]{64}$/.test(map.model_sha256)) {
      throw new Error('Invalid GLC site map');
    }
  }
  return data;
}

export const defaultSeries = data => ['heat_capacity_over_kB_per_site', 'energy_per_site']
  .find(key => Object.hasOwn(data.series, key)) ?? Object.keys(data.series)[0];

export function seriesName(key) {
  const stem = key.replace(/_per_(site|cell)$/, '');
  const names = new Map([
    ['heat_capacity_over_kB', 'Heat Capacity'], ['entropy_over_kB', 'Entropy'],
    ['log_partition', 'Log Partition Function'], ['susceptibility', 'Susceptibility'],
    ['energy', 'Energy'], ['free_energy', 'Free Energy'], ['observable', 'Observable']
  ]);
  return names.get(stem) ?? stem.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export function tree(data, per) {
  const groups = new Map();
  for (const name of Object.keys(data.series)) {
    const key = name.replace(/_per_(site|cell)$/, '');
    if (key !== name && !name.endsWith('_per_' + per) && Object.hasOwn(data.series, key + '_per_' + per)) continue;
    const group = [
      [/^(energy|free_energy|log_partition|heat_capacity|entropy)/, 'Thermodynamics'],
      [/observable|expectation/, 'Expectations'], [/susceptibility|response|derivative/, 'Response'],
      [/correlation|covariance|structure_factor|static_structure/, 'Correlations'], [/hopping|band|particle|excitation/, 'Excitations']
    ].find(([pattern]) => pattern.test(key))?.[1] ?? 'Other';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(name);
  }
  const thermo=groups.get('Thermodynamics');
  if (thermo) {
    const priority=['energy','free_energy','heat_capacity','entropy','log_partition'];
    const rank=name=>priority.findIndex(prefix=>name.startsWith(prefix));
    thermo.sort((a,b)=>rank(a)-rank(b));
  }
  return groups;
}

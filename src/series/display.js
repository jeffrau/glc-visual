// GLC stores Studio energies in meV. A standalone result does not declare
// its energy unit, so its coordinates remain in the supplied units.
const kb=0.08617333262145;
export function display_units(prefs) {
  const e=prefs?.e??1;
  const kelvin=prefs?.temp==='K';
  return {
    energy:prefs?.energy??'', e,
    temperature:kelvin?'K':prefs?.energy??'',
    horizontal:axis=>axis==='T'?(kelvin?1/kb:e):axis==='beta'?1/e:1
  };
}

export function energy_power(name,measurements=[]) {
  const key=name.replace(/_per_(site|cell)$/,'');
  if (key==='energy'||key==='free_energy') return 1;
  const power=op=>Number(op?.kind==='bond_energy');
  // The solver receives a tensor for both bond correlations and bond
  // energies. Only the original Studio measurement distinguishes them.
  const probes=measurements.filter(m=>m.kind==='observable'||m.kind==='expectation').map(m=>m.operator);
  const derivative=key.match(/^field_derivative_(\d+)$/);
  if (derivative) return Number(derivative[1])*(power(probes[0])-1);
  const structure=key.match(/^static_structure_q\d+_probe(\d+)$/);
  if (structure) return 2*power(probes[structure[1]]);
  const mean=key.match(/^observable(?:_(\d+))?$/);
  if (mean) return power(probes[mean[1]??0]);
  const pair=key.match(/^susceptibility(?:_(\d+)_(\d+))?$/);
  const response=measurements.find(m=>m.kind==='static_response');
  const field=power(response?.operator);
  if (key==='energy_derivative') return field;
  if (key==='energy_second_derivative'||(pair&&response)) return 2*field-1;
  if (pair) return power(probes[pair[1]??0])+power(probes[pair[2]??0])-1;
  return 0;
}

export function scale_points(data,x,y) {
  if (!data||x===1&&y===1) return data;
  return Object.fromEntries(['x','y','dx','dy'].map(k=>[k,data[k].map(v=>v*(k.endsWith('x')?x:y))]));
}

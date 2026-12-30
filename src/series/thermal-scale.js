import {numeric} from './evaluate.js';

// Per-component spin variance at infinite temperature. The classical
// models use unit vectors in their active spin space.
function variance(site) {
  if (site.kind==='classical') return 1/(site.components||3);
  const s=(site.twice_spin??1)/2;
  return s*(s+1)/3;
}

// Bound the largest exchange singular value by sqrt(||J||₁ ||J||∞).
// This recovers |J| for isotropic exchange and includes off-diagonal terms.
function strength(j) {
  if (typeof j==='number') return Math.abs(j);
  if (!Array.isArray(j)||!j.length||!j.every(row=>Array.isArray(row)&&row.length===j.length)) return 0;
  const columns=j.map(()=>0);
  let largest=0;
  for (const row of j) {
    let sum=0;
    row.forEach((x,i)=>{sum+=Math.abs(x);columns[i]+=Math.abs(x);});
    largest=Math.max(largest,sum);
  }
  return Math.sqrt(largest)*Math.sqrt(Math.max(...columns));
}

function exchange_scale(model) {
  if (!Array.isArray(model?.sites)||!Array.isArray(model.bonds)) return 0;
  const spins=model.sites.map(variance);
  const sums=spins.map(()=>0);
  for (const {a,b,J} of model.bonds) {
    const energy=strength(J)*Math.sqrt(spins[a]*spins[b]);
    if (!Number.isFinite(energy)) continue;
    // Each undirected bond appears once, including links to a translated
    // copy of the same basis site. Count both ends for the coordination.
    sums[a]+=energy;
    sums[b]+=energy;
  }
  return sums.reduce((max,x)=>Math.max(max,x),0);
}

// At the low-T edge, keep the last nonzero correction at most half as
// large as the leading term. Compare powers directly to allow parity gaps.
function term_scale(c,first) {
  const last=c.findLastIndex(x=>x!==0);
  if (last<=first||!c[first]) return 0;
  return Math.abs(2*c[last]/c[first])**(1/(last-first));
}

// One starting window for the whole result, in native energy units.
// This is a display heuristic, not an estimate of the convergence radius.
export function thermal_scale(result) {
  const heat=result.series?.heat_capacity_over_kB_per_site?.coefficients.map(numeric)??[];
  // In a run with several probes use diagonal responses. A small cross
  // susceptibility can vanish by cancellation and give a spurious scale.
  const responses=Object.entries(result.series??{}).filter(([key])=>
    /^susceptibility(?:_(\d+)_\1)?_per_site$/.test(key));
  // C₂ is the infinite-temperature energy variance per site. It also
  // captures Zeeman fields and single-ion terms missed by the bond sum.
  const scales=[exchange_scale(result.input?.model),Math.sqrt(2*heat[2]),
    term_scale(heat,2),...responses.map(([,s])=>term_scale(s.coefficients.map(numeric),1))];
  return Math.max(0,...scales.filter(Number.isFinite))||1;
}

import { numeric, evaluate } from './evaluate.js';

export const validRange = r => Array.isArray(r) && r.length===2 && r.every(Number.isFinite) &&
  Number.isFinite(r[1]-r[0]) && r[1]>r[0];

export function defaultRange(axis,free=false,scale=1) {
  if (axis==='T') return [scale,4*scale];
  if (axis==='beta') return [free ? .25/scale:0,1/scale];
  return [0,1];
}

// Translation against a boundary keeps the zoom level. A positive axis has
// no point at zero, so allow a small margin proportional to the visible span.
export function constrainRange(r,axis,free=false,previous) {
  if (!validRange(r)) return null;
  if (axis!=='T' && axis!=='beta') return r;
  const span=r[1]-r[0];
  const positive=axis==='T'||free;
  if (r[0]>0 || (!positive && r[0]===0)) return r;
  const min=positive ? Math.min(previous?.[0] || Infinity, span*.01) : 0;
  return [min,min+span];
}

export function withLogOffset(s) {
  const values=s.coefficients.map(numeric);
  if (s.log_offset) {
    const {argument,multiplier}=s.log_offset;
    values[0]+=numeric(multiplier)*Math.log(numeric(argument));
  }
  return values;
}

// The entries for F are Laurent coefficients. The first power is -1 and
// the truncation index still refers to the original high-temperature order.
export function freeEnergy(logZ,source) {
  const values=withLogOffset(logZ).map(x=>x===0?0:-x);
  const tokens=logZ.tokens.map((value,i)=>{
    if (i===0 && logZ.log_offset) return String(values[0]);
    if (numeric(value)===0) return '0';
    return value.startsWith('-')?value.slice(1):'-'+value;
  });
  return {coefficients:values,tokens,known_order:logZ.known_order-1,
    variable:'beta',normalization:logZ.normalization,logSource:source};
}

export function partialSum(coefficients,x,n,free) {
  const y=evaluate(coefficients,x,n);
  return free ? y/x : y;
}

export function fromLogFit(y,beta,dlog) {
  if (y==null) return null;
  return dlog ? y-1/beta : -y/beta;
}

export function freeEnergyTable(table) {
  const convert=y=>fromLogFit(y,table.evaluation_point,table.dlog);
  return {...table, quantity:'free_energy', fit_source:'log_partition',
    approximants:table.approximants.map(row=>row.value==null?row:{...row,value:convert(row.value)}),
    eligible_value_range:table.eligible_value_range?.map(convert).sort((a,b)=>a-b) ?? null};
}

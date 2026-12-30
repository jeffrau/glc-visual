import {validRange} from '../series/thermal.js';

// Keep the bounds at full precision even when the label has to fit a narrow plot.
export function range_value(field,x,digits=6) {
  field.dataset.full=String(x);
  const value=Number(x.toPrecision(digits));
  const short=String(value);
  field.value=short.length>digits+4?value.toExponential(digits-1).replace('e+','e'):short;
}
// Range fields accept the same arithmetic and fractions as the model.
export function range_input(field,apply,restore) {
  // Chromium can fire change while blurring after Escape. Never commit
  // the shortened label or the cancelled input as a new numeric limit.
  let cancelled=false;
  field.onkeydown=e=>{
    if (e.key==='Escape') {
      e.preventDefault();
      cancelled=true;
      field.blur();
    }
    if (e.key==='Enter') field.blur();
  };
  field.onfocus=()=>{
    cancelled=false;
    field.value=field.dataset.full;
    field.select();
  };
  field.onblur=restore;
  field.onchange=()=>{
    if (cancelled||field.value===field.dataset.full) return;
    let value;
    try {value=Model.readNumber(field.value);} catch {restore();return;}
    if (!Number.isFinite(value)) restore();
    else apply(value);
  };
}

export function vertical_range($,change) {
  const min=$('y-min'),max=$('y-max'),fit=$('fit-y'),host=$('vertical');
  let range,manual;
  function sync() {
    if (!range) return;
    range_value(min,range[0],4);
    range_value(max,range[1],4);
    min.title='Y minimum · '+range[0];
    max.title='Y maximum · '+range[1];
    fit.hidden=!manual;
  }
  for (const [i,field] of [min,max].entries()) range_input(field,value=>{
    const pair=range.slice();
    pair[i]=value;
    if (validRange(pair)) change(pair); else sync();
  },sync);
  fit.onclick=()=>change(null);
  return (g,fixed)=>{
    range=g.yr;
    manual=fixed;
    host.style.setProperty('--top',100*g.top/g.height+'%');
    host.style.setProperty('--bottom',100*g.bottom/g.height+'%');
    host.hidden=false;
    sync();
  };
}

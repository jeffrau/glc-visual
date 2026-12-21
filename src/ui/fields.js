import { el, tex, scalar } from './math.js';
import { readNumber, showNumber } from './arithmetic.js';

export function button(text, action, cls='') {
  const b=el('button', text, cls);
  b.type='button';
  b.onclick=action;
  return b;
}
export function row(...children) {
  const box=el('div','','row');
  box.append(...children);
  return box;
}
export function select(label, options, value, set) {
  const input=el('select');
  input.setAttribute('aria-label',label);
  for (const [v,name] of options) input.add(new Option(name,v,false,String(value)===String(v)));
  input.onchange=()=>set(input.value);
  return input;
}
// Committing a coordinate can rebuild the surrounding form. Transfer focus
// to the equivalent input so a matrix can be filled in one pass.
function continueEditing(from,to) {
  const panel=from.closest('.viewer-side');
  if (!panel || !to?.matches('input.number')) return;
  const index=[...panel.querySelectorAll('input.number')].indexOf(to);
  if (index<0) return;
  from.blur();
  const target=panel.querySelectorAll('input.number')[index];
  if (target?.getAttribute('aria-label')===to.getAttribute('aria-label')) target.focus();
}
export function number(value,label,change) {
  const input = el('input');
  input.type='text';
  input.className='number';
  input.spellcheck=false;
  input.setAttribute('aria-label',label);
  const short=showNumber(value);
  input.value=Math.abs(readNumber(short)-value)<1e-12 ? short : String(value);
  const initial=input.value;
  input.onpointerdown=e=>{
    const from=document.activeElement;
    if (from!==input && from?.matches('input.number') && e.button===0) {
      e.preventDefault();
      continueEditing(from,input);
    }
  };
  input.onkeydown=e=>{
    if (e.key==='Tab' && input.value!==initial) {
      const panel=input.closest('.viewer-side');
      const fields=[...panel.querySelectorAll('input,button,a,select,summary')].filter(f=>!f.disabled && f.getClientRects().length);
      const next=fields[fields.indexOf(input)+(e.shiftKey?-1:1)];
      if (next?.matches('input.number')) {
        e.preventDefault();
        continueEditing(input,next);
      }
    }
    if (e.key==='Enter') { e.preventDefault(); input.blur(); }
    if (e.key==='Escape') { input.value=initial; input.blur(); }
  };
  input.oninput=()=>input.removeAttribute('aria-invalid');
  input.onchange=()=>{
    const n=readNumber(input.value);
    if (!Number.isFinite(n)) {
      input.setAttribute('aria-invalid','true');
      input.title='Enter a number, fraction or arithmetic expression.';
      return;
    }
    change(n);
  };
  return input;
}
export function vector(symbol,values,label,change) {
  const box=el('div','','matrix-row');
  box.append(tex(symbol),...values.map((v,i)=>number(v,label+' '+'xyz'[i],n=>{
    const next=[...values];next[i]=n;change(next);
  })));
  return box;
}
export function check(text,on,change) {
  const label=el('label'),field=el('input');
  field.type='checkbox'; field.checked=on;
  field.onchange=()=>change(field.checked);
  label.append(field,' ',text);
  return label;
}

// Keep the accessible input mounted. Show the exact expression whenever
// the field is at rest and reveal its editable source on focus.
export function mathFields(root) {
  for (const f of root.querySelectorAll('input.number')) {
    if (f.closest('.numeric,#translation') || !f.value) continue;
    const wrap=el('span','','numeric');
    const display=el('span');
    function render() {
      const n=readNumber(f.value);
      display.hidden=!Number.isFinite(n);
      if (!display.hidden) tex(scalar(n),display);
    }
    f.after(wrap);
    wrap.append(f,display);
    f.addEventListener('change',render);
    f.addEventListener('focus',()=>f.select());
    render();
  }
}

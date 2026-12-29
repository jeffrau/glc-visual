import {sha256} from '../vendor/sha256.js';

export function digest(bytes) {
  return Array.from(sha256(bytes), b=>b.toString(16).padStart(2,'0')).join('');
}

// Match glc.calculations._digest on the input as read by Python. Its compact
// JSON distinguishes integer tokens from floats even when the values coincide.
function number(token) {
  if (!/[eE.]/.test(token)) return token==='-0'?'0':token;
  return float_string(Number(token));
}

export function float_string(x) {
  if (!Number.isFinite(x)) throw Error('Non-finite input model value');
  if (Object.is(x,-0)) return '-0.0';
  if (Math.abs(x)>=1e16 || (x && Math.abs(x)<1e-4)) {
    return x.toExponential().replace(/e([+-])(\d)$/,'e$10$2');
  }
  return String(x)+(Number.isInteger(x)?'.0':'');
}

function canonical(value) {
  if (value instanceof Number) return number(value.token);
  if (typeof value==="number") return number(JSON.stringify(value));
  if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  if (value && typeof value==='object') return '{'+Object.keys(value).sort()
    .map(k=>canonical(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g,
    c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}

export function modelHash(model, resultText) {
  if (!model) throw Error('Missing input model for physical site map');
  // Only grouped imports need the additional parse. Retain the spelling of
  // numbers even on browsers without JSON.parse reviver source contexts.
  if (resultText) {
    const literals=resultText.matchAll(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g);
    function nextNumber() {
      for (const [token] of literals) if (token[0]!=='"') return token;
    }
    const data=JSON.parse(resultText,(_,v,ctx)=>{
      if (typeof v!=='number') return v;
      return Object.assign(new Number(v),{token:ctx?.source??nextNumber()});
    });
    model=data.input.model;
  }
  return digest(new TextEncoder().encode(canonical(model)));
}

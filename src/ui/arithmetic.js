// From vista@03b1f18 src/ui/arithmetic.js. Only provenance added.
// Numbers typed as VESTA takes them (BRAINSTORMING's U15): 1/3, -2/3, 0.5+1/4, 2*(1/3), with − and × as well as - and
// *. Read by a small parser of its own (no eval): numbers, + − × ÷, brackets. NaN for anything else.
export function readNumber(text) {
  const source = String(text).replace(/−/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  let at = 0;
  const peek = () => source[at];
  function expression() {
    let value = term();
    while (peek() === '+' || peek() === '-') value = source[at++] === '+' ? value + term() : value - term();
    return value;
  }
  function term() {
    let value = factor();
    while (peek() === '*' || peek() === '/') value = source[at++] === '*' ? value * factor() : value / factor();
    return value;
  }
  function factor() {
    if (peek() === '+') { at++; return factor(); }
    if (peek() === '-') { at++; return -factor(); }
    if (peek() === '(') {
      at++;
      const value = expression();
      if (source[at++] !== ')') throw new Error('unclosed');
      return value;
    }
    const match = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(source.slice(at));
    if (!match) throw new Error('no number');
    at += match[0].length;
    return Number(match[0]);
  }
  if (!source) return NaN;
  try {
    const value = expression();
    return at === source.length && Number.isFinite(value) ? value : NaN;
  } catch {
    return NaN;
  }
}

// A number as such a box shows it: a short decimal where there is one (0.5, −0.1, 1.25), else a fraction with a small
// denominator (1/3, −2/3), else four places.
export function showNumber(x) {
  if (!Number.isFinite(x)) return '';
  const short = Number(x.toFixed(3));
  if (Math.abs(short - x) < 1e-9) return String(short);
  for (let q = 2; q <= 24; q++) {
    const p = Math.round(x * q);
    if (Math.abs(p / q - x) < 1e-9) return `${p}/${q}`;
  }
  return String(Number(x.toFixed(4)));
}

// A box for such a number, its arrow keys stepping it by `step` as a number box's do (each step a 'change').
export function numberBox({ value = 0, step = 1, className = 'side-number' } = {}) {
  const input = Object.assign(document.createElement('input'), { type: 'text', value: showNumber(value), className, spellcheck: false, autocomplete: 'off' });
  input.addEventListener('keydown', event => {
    const by = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const v = readNumber(input.value);
    input.value = showNumber(Number(((Number.isFinite(v) ? v : 0) + by * step).toFixed(6)));
    input.dispatchEvent(new Event('change'));
  });
  return input;
}

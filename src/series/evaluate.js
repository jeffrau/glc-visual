export function numeric(token) {
  if (typeof token === 'number') return token;
  const [a, b = '1'] = token.split('/');
  return Number(a) / Number(b);
}

export function evaluate(coefficients, x, order = coefficients.length - 1) {
  let value = coefficients[order];
  for (let i = order - 1; i >= 0; i--) value = value * x + coefficients[i];
  return value;
}

export function rows(s) {
  const values = s.coefficients.map(numeric);
  return values.map((v, n) => {
    const ratio = v / values[n - 1];
    return [n-(s.logSource?1:0), s.tokens[n], Number.isFinite(ratio) ? String(+ratio.toPrecision(9)) : '—',
      v === 0 ? '0' : v < 0 ? '−' : '+'];
  });
}

export function ticks(min, max, target = 5) {
  const raw = (max - min) / target;
  if (!(raw > 0 && Number.isFinite(raw))) return [];
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find(m => m * power >= raw) * power;
  const start = Math.ceil(min / step - 1e-10);
  const output = [];
  for (let i = 0; i <= target + 1; i++) {
    const value = (start + i) * step;
    if (value <= max + step * 1e-10) output.push(+value.toPrecision(12));
  }
  return output;
}

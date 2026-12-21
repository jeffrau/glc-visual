import katex from 'katex';

export const $ = id => document.getElementById(id);
export const el = (tag, text = '', cls = '') =>
  Object.assign(document.createElement(tag), { textContent: text, className: cls });

export function tex(source, target = el('span')) {
  target.classList.add('formula');
  katex.render(source, target, { trust: false, throwOnError: true, strict: 'ignore', output:'htmlAndMathml' });
  return target;
}
export function typeset(root) {
  for (const item of root.querySelectorAll('[data-tex]')) tex(item.dataset.tex, item);
}
export const decimal = v => String(Number(v.toPrecision(6))).replace(/e\+?(-?\d+)/,'\\times 10^{$1}');
export function scalar(v) {
  if (Number.isInteger(v) && Math.abs(v)<1e15) return String(v);
  if (Math.abs(v)<1e-6 || Math.abs(v)>1e9) return decimal(v);
  if (Math.abs(v-Math.round(v))<1e-11) return String(Math.round(v));
  for (const n of [2,3,5,6,7,8,10,11,12,13]) {
    if (Math.abs(v-Math.sqrt(n))<1e-12) return '\\sqrt{'+n+'}';
  }
  for (const n of [2,3,4,6,8,12]) {
    const p=Math.round(v*n);
    if (Math.abs(p/n-v)<1e-11) return (p<0?'-':'')+'\\tfrac{'+Math.abs(p)+'}{'+n+'}';
  }
  if (Math.abs(Math.abs(v)-Math.sqrt(3)/2)<1e-11) return (v<0?'-':'')+'\\tfrac{\\sqrt{3}}{2}';
  return decimal(v);
}
export const coord = values => `\\left(${values.map(scalar).join(',\\,')}\\right)`;
export function switches(root, action) {
  const items = [...root.querySelectorAll('button[data-page]')];
  function show(id) {
    for (const item of items) {
      const on = item.dataset.page === id;
      item.setAttribute('aria-pressed', String(on));
      $(item.dataset.page).hidden = !on;
    }
    root.closest('.viewer-side').scrollTop = 0;
    action?.(id);
  }
  for (const item of items) item.onclick = () => show(item.dataset.page);
  return show;
}

export function parameterTex(name) {
  const match=/^([A-Za-z]+)_?([0-9]+)?$/.exec(name);
  if (!match) return '\\mathrm{'+String(name).replace(/[^A-Za-z0-9]/g,'')+'}';
  const greek=['Gamma','Delta','alpha','beta','gamma','lambda','mu','theta'];
  return (greek.includes(match[1])?'\\':'')+match[1]+(match[2]?'_{'+match[2]+'}':'');
}

export function operatorTex(name) {
  if (/^[msMS]_?[xyz]$/.test(name)) return name[0]+'_{'+name.at(-1)+'}';
  if (/^[A-Za-z]+(?:_?[0-9]+)?$/.test(name)) return parameterTex(name);
  const clean=String(name).slice(0,40).replace(/[^A-Za-z0-9 _-]/g,'').replaceAll('_','\\_');
  return clean.trim()?'\\mathrm{'+clean+'}':'Q';
}

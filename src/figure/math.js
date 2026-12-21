// Load STIX 2 and TeX only for figures. TeX is never run on the page itself.
let startup;
const labels = new Map();
async function load() {
  const local = typeof PUBLISHED === 'undefined' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  const path = name => local ? new URL('node_modules/' + name, document.baseURI).href
    : 'https://cdn.jsdelivr.net/npm/' + name + '@4.1.3';
  const font = path('@mathjax/mathjax-stix2-font');
  window.MathJax = {
    loader: { paths: { mathjax: path('mathjax'), 'mathjax-stix2': font },
      load: ['[tex]/boldsymbol', '[tex]/braket', '[tex]/textmacros'] },
    startup: { typeset: false },
    options: { enableMenu: false },
    tex: { packages: ['base', 'ams', 'boldsymbol', 'braket', 'textmacros'],
      formatError: (_, error) => { throw error; } },
    svg: { fontCache: 'none', blacker: 3 }
  };
  await new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = font + '/tex-mml-svg-mathjax-stix2.js';
    tag.onload = resolve;
    tag.onerror = () => reject(new Error('Unable to load MathJax'));
    document.head.append(tag);
  });
  await window.MathJax.startup.promise;
}

function expression(text) {
  const parts = text.split('$');
  if (parts.length % 2 === 0) throw new Error('Unpaired $ in label');
  return parts.map((v, i) => {
    if (i % 2 || !v) return v;
    return '\\text{' + v.replace(/[\\{}%&#_^~]/g, c => c === '\\' ? '\\textbackslash{}' : '\\' + c) + '}';
  }).join('');
}

// Copy geometry only. User labels never supply markup or attributes to the document.
function geometry(source) {
  if (!['g', 'path', 'rect', 'line', 'polygon', 'polyline'].includes(source.localName)) {
    throw new Error('Unsupported math glyph ' + source.localName);
  }
  const node = document.createElementNS('http://www.w3.org/2000/svg', source.localName);
  for (const attribute of source.attributes) {
    const { name, value } = attribute;
    if (/^(d|transform|stroke-width|stroke-linejoin|stroke-linecap|x|y|x1|x2|y1|y2|width|height|points)$/.test(name))
      node.setAttribute(name, value);
    if ((name === 'fill' || name === 'stroke') && ['currentColor', 'none'].includes(value))
      node.setAttribute(name, value === 'none' ? 'none' : '#111111');
  }
  for (const child of source.children) node.append(geometry(child));
  return node;
}

async function render(label) {
  await (startup ??= load());
  const result = await window.MathJax.tex2svgPromise(expression(label), { display: true });
  const svg = result.querySelector('svg');
  if (!svg || svg.querySelector('[data-mml-node="merror"]')) throw new Error('Invalid label ' + label);
  const [x, y, w, h] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  const shapes = Array.from(svg.children).filter(n => n.localName === 'g').map(geometry);
  if (!shapes.length || !w || !h) throw new Error('Empty label');
  return { x, y, w, h, shapes };
}

export async function outline(text, pt) {
  if (!labels.has(text)) {
    if (labels.size >= 512) labels.delete(labels.keys().next().value);
    labels.set(text, render(text));
  }
  const { x, y, w, h, shapes } = await labels.get(text);
  const scale = pt / 1000;
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  node.setAttribute('transform', `scale(${scale}) translate(${-x} ${-y})`);
  for (const shape of shapes) node.append(shape.cloneNode(true));
  return { width: scale * w, height: scale * h, node };
}

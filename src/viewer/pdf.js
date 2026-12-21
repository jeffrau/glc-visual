// From vista@03b1f18 src/viewer/pdf.js; changes: see VISTA-SYNC.md.
// The view as a PDF (the user's, 5 December: the Save card's Vector and Drawing each "save as PDF, save as SVG"): the
// SVG vista writes (src/viewer/vector.js, src/viewer/drawing.js) written again as a PDF page of the same size, in the
// browser and without a library. It reads that SVG, a small part of the language: svg, g, use, path, circle, ellipse,
// rect, line and text; clipPath; linearGradient and radialGradient (userSpaceOnUse or the box's, by xlink:href); fill,
// stroke and their opacities, opacity, stroke-width, -dasharray, -dashoffset, -linecap and -linejoin; transform;
// font-size, -style and -weight, text-anchor, and a word's white halo (paint-order stroke); each given as an attribute,
// by a <style>'s rules or in style="". Every shape stays a shape,
// a gradient a PDF shading, a mark used many times (a stipple's dots) one form drawn at each place. Its words stay
// words (the user's: "I'm fine with leaving it as a font that gets filled in later. At least it's editable"): in Times,
// one of the PDF's own fonts, which every reader has and none embeds (STIX Two Text, the SVG's, is the page's web font
// and no reader's own); a Greek letter, a prime or a minus in Symbol, a superscript or a subscript smaller, raised or
// lowered. Its streams deflated (CompressionStream).
//
// The words' widths (to place them by their middle or end, as the SVG's text-anchor does) from Adobe's Core 14 AFM
// files (Times-Roman, Times-Italic, Times-Bold, Times-BoldItalic, Symbol; Copyright (c) 1985, 1987, 1989, 1990, 1993,
// 1997 Adobe Systems Incorporated, all rights reserved), each glyph by its name through the Adobe Glyph List; here only
// the widths, in WinAnsiEncoding's order (Windows-1252's: PDF 32000-1, Annex D) and the Symbol font's own codes.

const WIN_ANSI = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178\u00a0\u00a1\u00a2\u00a3\u00a4\u00a5\u00a6\u00a7\u00a8\u00a9\u00aa\u00ab\u00ac\u00ad\u00ae\u00af\u00b0\u00b1\u00b2\u00b3\u00b4\u00b5\u00b6\u00b7\u00b8\u00b9\u00ba\u00bb\u00bc\u00bd\u00be\u00bf\u00c0\u00c1\u00c2\u00c3\u00c4\u00c5\u00c6\u00c7\u00c8\u00c9\u00ca\u00cb\u00cc\u00cd\u00ce\u00cf\u00d0\u00d1\u00d2\u00d3\u00d4\u00d5\u00d6\u00d7\u00d8\u00d9\u00da\u00db\u00dc\u00dd\u00de\u00df\u00e0\u00e1\u00e2\u00e3\u00e4\u00e5\u00e6\u00e7\u00e8\u00e9\u00ea\u00eb\u00ec\u00ed\u00ee\u00ef\u00f0\u00f1\u00f2\u00f3\u00f4\u00f5\u00f6\u00f7\u00f8\u00f9\u00fa\u00fb\u00fc\u00fd\u00fe\u00ff";  // (their codes: WIN_ANSI_CODES)
const WIN_ANSI_CODES = [32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,115,116,117,118,119,120,121,122,123,124,125,126,128,130,131,132,133,134,135,136,137,138,139,140,142,145,146,147,148,149,150,151,152,153,154,155,156,158,159,160,161,162,163,164,165,166,167,168,169,170,171,172,173,174,175,176,177,178,179,180,181,182,183,184,185,186,187,188,189,190,191,192,193,194,195,196,197,198,199,200,201,202,203,204,205,206,207,208,209,210,211,212,213,214,215,216,217,218,219,220,221,222,223,224,225,226,227,228,229,230,231,232,233,234,235,236,237,238,239,240,241,242,243,244,245,246,247,248,249,250,251,252,253,254,255];
const TIMES = {
  regular: [250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541,500,333,500,444,1000,500,500,333,1000,556,333,889,611,333,333,444,444,350,500,1000,333,980,389,333,722,444,722,250,333,500,500,500,500,200,500,333,760,276,500,564,333,760,333,400,564,300,300,333,500,453,250,333,300,310,500,750,750,750,444,722,722,722,722,722,722,889,667,611,611,611,611,333,333,333,333,722,722,722,722,722,722,722,564,722,722,722,722,722,722,556,500,444,444,444,444,444,444,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,564,500,500,500,500,500,500,500,500],
  italic: [250,333,420,500,500,833,778,214,333,333,500,675,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,675,675,675,500,920,611,611,667,722,611,611,722,722,333,444,667,556,833,667,722,611,722,611,500,556,722,611,833,611,556,556,389,278,389,422,500,333,500,500,444,500,444,278,500,500,278,278,444,278,722,500,500,500,500,389,389,278,500,444,667,444,444,389,400,275,400,541,500,333,500,556,889,500,500,333,1000,500,333,944,556,333,333,556,556,350,500,889,333,980,389,333,667,389,556,250,389,500,500,500,500,275,500,333,760,276,500,675,333,760,333,400,675,300,300,333,500,523,250,333,300,310,500,750,750,750,500,611,611,611,611,611,611,889,667,611,611,611,611,333,333,333,333,722,667,722,722,722,722,722,675,722,722,722,722,722,556,611,500,500,500,500,500,500,500,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,675,500,500,500,500,500,444,500,444],
  bold: [250,333,555,500,500,1000,833,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520,500,333,500,500,1000,500,500,333,1000,556,333,1000,667,333,333,500,500,350,500,1000,333,1000,389,333,722,444,722,250,333,500,500,500,500,220,500,333,747,300,500,570,333,747,333,400,570,300,300,333,556,540,250,333,300,330,500,750,750,750,500,722,722,722,722,722,722,1000,722,667,667,667,667,389,389,389,389,722,722,778,778,778,778,778,570,778,722,722,722,722,722,611,556,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,570,500,556,556,556,556,500,556,500],
  boldItalic: [250,389,555,500,500,833,778,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,832,667,667,667,722,667,667,722,778,389,500,667,611,889,722,722,611,722,667,556,611,722,667,889,667,611,611,333,278,333,570,500,333,500,500,444,500,444,333,500,556,278,278,500,278,778,556,500,500,500,389,389,278,556,444,667,500,444,389,348,220,348,570,500,333,500,500,1000,500,500,333,1000,556,333,944,611,333,333,500,500,350,500,1000,333,1000,389,333,722,389,611,250,389,500,500,500,500,220,500,333,747,266,500,606,333,747,333,400,570,300,300,333,576,500,250,333,300,300,500,750,750,750,500,667,667,667,667,667,667,944,667,667,667,667,667,389,389,389,389,722,722,722,722,722,722,722,570,722,722,722,722,722,611,611,500,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,570,500,556,556,556,556,444,500,444],
};
const SYMBOL = "\u2200\u2203\u220b\u2217\u2212\u2245\u0391\u0392\u03a7\u2206\u0394\u0395\u03a6\u0393\u0397\u0399\u03d1\u039a\u039b\u039c\u039d\u039f\u03a0\u0398\u03a1\u03a3\u03a4\u03a5\u03c2\u2126\u03a9\u039e\u03a8\u0396\u2234\u22a5\u03b1\u03b2\u03c7\u03b4\u03b5\u03c6\u03b3\u03b7\u03b9\u03d5\u03ba\u03bb\u00b5\u03bc\u03bd\u03bf\u03c0\u03b8\u03c1\u03c3\u03c4\u03c5\u03d6\u03c9\u03be\u03c8\u03b6\u223c\u20ac\u03d2\u2032\u2264\u2044\u221e\u0192\u2663\u2666\u2665\u2660\u2194\u2190\u2191\u2192\u2193\u00b0\u00b1\u2033\u2265\u00d7\u221d\u2202\u2022\u00f7\u2260\u2261\u2248\u2026\u21b5\u2135\u2111\u211c\u2118\u2297\u2295\u2205\u2229\u222a\u2283\u2287\u2284\u2282\u2286\u2208\u2209\u2220\u2207\u220f\u221a\u22c5\u00ac\u2227\u2228\u21d4\u21d0\u21d1\u21d2\u21d3\u25ca\u2329\u2211\u232a\u222b\u2320\u2321";
const SYMBOL_CODES = [34,36,39,42,45,64,65,66,67,68,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,87,88,89,90,92,94,97,98,99,100,101,102,103,104,105,106,107,108,109,109,110,111,112,113,114,115,116,117,118,119,120,121,122,126,160,161,162,163,164,165,166,167,168,169,170,171,172,173,174,175,176,177,178,179,180,181,182,183,184,185,186,187,188,191,192,193,194,195,196,197,198,199,200,201,202,203,204,205,206,207,208,209,213,214,215,216,217,218,219,220,221,222,223,224,225,229,241,242,243,245], SYMBOL_WIDTHS = [713,549,439,500,549,549,722,667,722,612,612,611,763,603,722,333,631,722,686,889,722,722,768,741,556,592,611,690,439,768,768,645,795,611,863,658,631,549,549,494,439,521,411,603,329,603,549,549,576,576,521,549,549,521,549,603,439,576,713,686,493,686,494,549,750,620,247,549,167,713,500,753,753,753,753,1042,987,603,987,603,400,549,411,549,549,713,494,460,549,549,549,549,1000,658,823,686,795,987,768,768,823,768,768,713,713,713,713,713,713,713,768,713,823,549,250,713,603,603,1042,987,603,987,603,494,329,713,329,274,686,686];

const FONTS = [['regular', 'Times-Roman'], ['italic', 'Times-Italic'], ['bold', 'Times-Bold'], ['boldItalic', 'Times-BoldItalic'], ['symbol', 'Symbol']];
const winAnsi = new Map([...WIN_ANSI].map((ch, n) => [ch, n]));
const symbol = new Map([...SYMBOL].map((ch, n) => [ch, n]));
// (a superscript or a subscript: its plain character, smaller and raised or lowered)
const RAISED = { '⁰': '0', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '−', '⁼': '=', '⁽': '(', '⁾': ')', 'ⁿ': 'n' };
const LOWERED = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '−', '₌': '=', '₍': '(', '₎': ')' };
const SMALL = 0.7;  // (a superscript's or a subscript's size, of the word's)

// A word's runs: [font, codes, size (of the word's), rise (of the word's size)]; its width, in thousandths of its size.
function runsOf(text, face) {
  const runs = [];
  let width = 0;
  for (const ch_ of text) {
    let ch = ch_, size = 1, rise = 0;
    if (RAISED[ch]) { ch = RAISED[ch]; size = SMALL; rise = 0.33; }
    else if (LOWERED[ch]) { ch = LOWERED[ch]; size = SMALL; rise = -0.15; }
    let font = face, code, wide;
    if (winAnsi.has(ch)) { const n = winAnsi.get(ch); code = WIN_ANSI_CODES[n]; wide = TIMES[face][n]; }
    else if (symbol.has(ch)) { const n = symbol.get(ch); font = 'symbol'; code = SYMBOL_CODES[n]; wide = SYMBOL_WIDTHS[n]; }
    else { const n = winAnsi.get('?'); code = WIN_ANSI_CODES[n]; wide = TIMES[face][n]; }
    const last = runs.at(-1);
    if (last && last[0] === font && last[2] === size && last[3] === rise) last[1].push(code);
    else runs.push([font, [code], size, rise]);
    width += wide * size;
  }
  return { runs, width };
}
// A word's width, of its size (in Times, as a PDF sets it; STIX Two Text's, the SVG's, near it): where words are
// placed apart (src/viewer/vector.js, wordPlaces()).
export const wordWidth = (text, { italic = false, bold = false } = {}) => runsOf(text, bold ? (italic ? 'boldItalic' : 'bold') : italic ? 'italic' : 'regular').width / 1000;

// The SVG read: its elements as { name, attrs, children } (a word's text as { text }).
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decoded = text => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name) => (name[0] === '#'
  ? String.fromCodePoint(name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1))) : ENTITIES[name] ?? whole));
function parsed(svg) {
  const top = { name: '', attrs: {}, children: [] }, open = [top];
  for (const [, close, name, attrs, ends, words] of svg.matchAll(/<!--[\s\S]*?-->|<[?!][\s\S]*?>|<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (words !== undefined) { if (open.length > 1 && words.trim()) open.at(-1).children.push({ text: decoded(words) }); continue; }
    if (!name) continue;
    if (close) { if (open.length > 1) open.pop(); continue; }
    const node = { name, attrs: Object.fromEntries([...attrs.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, key, a, b]) => [key, decoded(a ?? b)])), children: [] };
    open.at(-1).children.push(node);
    if (!ends) open.push(node);
  }
  return top.children.find(node => node.name === 'svg') ?? null;
}

const matrixNumbers = m => m.map(v => v.toFixed(7).replace(/0+$/, '').replace(/\.$/, '')).join(' ');
const number = v => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? '0' : String(r); };
const numbers = list => list.map(number).join(' ');
const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', blue: '#0000ff', green: '#008000', gray: '#808080', grey: '#808080' };
function colourOf(value) {  // [r, g, b] (0 to 1), or null (none)
  if (!value || value === 'none' || value === 'transparent') return null;
  const hex = (NAMED[value.toLowerCase()] ?? value).trim();
  let m = /^#([\da-f])([\da-f])([\da-f])$/i.exec(hex);
  if (m) return m.slice(1).map(h => parseInt(h + h, 16) / 255);
  m = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
  if (m) return m.slice(1).map(h => parseInt(h, 16) / 255);
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(hex);
  if (m) return m.slice(1, 4).map(v => Math.min(1, Number(v) / 255));
  return [0, 0, 0];
}
const urlOf = value => /^url\(\s*#([^)\s]+)\s*\)$/.exec(value ?? '')?.[1] ?? null;

// A transform as PDF matrices, in the SVG's order (each `cm` after the one before: the last the nearest the shape).
function matricesOf(transform) {
  const out = [];
  for (const [, kind, args] of (transform ?? '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = args.split(/[\s,]+/).filter(Boolean).map(Number);
    if (kind === 'matrix' && v.length === 6) out.push(v);
    else if (kind === 'translate') out.push([1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0]);
    else if (kind === 'scale') out.push([v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]);
    else if (kind === 'rotate') {
      const a = (v[0] ?? 0) * Math.PI / 180, [c, s] = [Math.cos(a), Math.sin(a)], [x, y] = [v[1] ?? 0, v[2] ?? 0];
      out.push([c, s, -s, c, x - c * x + s * y, y - s * x - c * y]);
    } else if (kind === 'skewX') out.push([1, 0, Math.tan((v[0] ?? 0) * Math.PI / 180), 1, 0, 0]);
    else if (kind === 'skewY') out.push([1, Math.tan((v[0] ?? 0) * Math.PI / 180), 0, 1, 0, 0]);
  }
  return out;
}
const times = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const after = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];  // (m, then n)
const IDENTITY = [1, 0, 0, 1, 0, 0];

// An SVG arc as cubic Béziers (the SVG's own conversion to a centre, its F.6.5–6; a quarter turn or less a curve).
function arcCurves([x1, y1], rx, ry, turn, large, sweep, [x2, y2]) {
  if (x1 === x2 && y1 === y2) return [];
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
  const phi = turn * Math.PI / 180, [c, s] = [Math.cos(phi), Math.sin(phi)];
  const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2], [x, y] = [c * dx + s * dy, -s * dx + c * dy];
  const over = x * x / (rx * rx) + y * y / (ry * ry);
  if (over > 1) { rx *= Math.sqrt(over); ry *= Math.sqrt(over); }
  const top = rx * rx * ry * ry - rx * rx * y * y - ry * ry * x * x, bottom = rx * rx * y * y + ry * ry * x * x;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / bottom));
  const [cx_, cy_] = [k * rx * y / ry, -k * ry * x / rx];
  const [cx, cy] = [c * cx_ - s * cy_ + (x1 + x2) / 2, s * cx_ + c * cy_ + (y1 + y2) / 2];
  const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const start = angle(1, 0, (x - cx_) / rx, (y - cy_) / ry);
  let sweepAngle = angle((x - cx_) / rx, (y - cy_) / ry, (-x - cx_) / rx, (-y - cy_) / ry);
  if (!sweep && sweepAngle > 0) sweepAngle -= 2 * Math.PI;
  else if (sweep && sweepAngle < 0) sweepAngle += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(sweepAngle) / (Math.PI / 2) - 1e-9)), step = sweepAngle / n, h = 4 / 3 * Math.tan(step / 4);
  const at = (u, v) => [cx + c * rx * u - s * ry * v, cy + s * rx * u + c * ry * v];
  const curves = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [start + i * step, start + (i + 1) * step], [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    curves.push([...at(ca - h * sa, sa + h * ca), ...at(cb + h * sb, sb - h * cb), ...(i === n - 1 ? [x2, y2] : at(cb, sb))]);
  }
  return curves;
}

// A path's data as PDF path operators (through m, a matrix: a clip's own transform), its box (its points', the curves'
// control points among them), and whether it encloses any area: none, its pieces lines alone (a face's ruling), an
// SVG fills nothing, where a PDF's reader may fill a hairline.
function pathOf(d, m = IDENTITY) {
  const ops = [], box = [Infinity, Infinity, -Infinity, -Infinity];
  let corners = 0, area = false;
  const put = (op, ...points) => {
    if (op === 'm') corners = 1;
    else if (op === 'c' || ++corners >= 3) area = true;
    const placed = points.map(p => times(m, p));
    for (const [x, y] of placed) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
    ops.push(`${numbers(placed.flat())} ${op}`);
  };
  const tokens = d.match(/[a-df-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  let i = 0, command = '', at = [0, 0], start = [0, 0], control = null, quad = null;
  const more = () => i < tokens.length && !/^[a-df-z]$/i.test(tokens[i]);
  const next = () => Number(tokens[i++]);
  const flag = () => {  // (an arc's flags may run together: "0 01")
    const token = tokens[i];
    if (token.length > 1 && /^[01]/.test(token)) { tokens[i] = token.slice(1); return Number(token[0]); }
    i++;
    return Number(token);
  };
  while (i < tokens.length) {
    if (/^[a-df-z]$/i.test(tokens[i])) command = tokens[i++];
    else if (!command) { i++; continue; }
    const rel = command === command.toLowerCase(), C = command.toUpperCase(), base = rel ? at : [0, 0];
    const point = () => { const x = next(), y = next(); return [base[0] + x, base[1] + y]; };
    if (C === 'Z') { ops.push('h'); at = start; control = quad = null; continue; }
    if (!more()) continue;
    if (C === 'M') { at = start = point(); put('m', at); command = rel ? 'l' : 'L'; control = quad = null; }
    else if (C === 'L') { at = point(); put('l', at); control = quad = null; }
    else if (C === 'H') { at = [(rel ? at[0] : 0) + next(), at[1]]; put('l', at); control = quad = null; }
    else if (C === 'V') { at = [at[0], (rel ? at[1] : 0) + next()]; put('l', at); control = quad = null; }
    else if (C === 'C') { const [a, b, e] = [point(), point(), point()]; put('c', a, b, e); control = b; at = e; quad = null; }
    else if (C === 'S') {
      const a = control ? [2 * at[0] - control[0], 2 * at[1] - control[1]] : at, [b, e] = [point(), point()];
      put('c', a, b, e); control = b; at = e; quad = null;
    } else if (C === 'Q' || C === 'T') {
      const q = C === 'Q' ? point() : quad ? [2 * at[0] - quad[0], 2 * at[1] - quad[1]] : at, e = point();
      put('c', [at[0] + 2 / 3 * (q[0] - at[0]), at[1] + 2 / 3 * (q[1] - at[1])], [e[0] + 2 / 3 * (q[0] - e[0]), e[1] + 2 / 3 * (q[1] - e[1])], e);
      quad = q; at = e; control = null;
    } else if (C === 'A') {
      const rx = next(), ry = next(), turn = next(), large = flag(), sweep = flag(), e = point();
      for (const curve of arcCurves(at, rx, ry, turn, large, sweep, e)) put('c', curve.slice(0, 2), curve.slice(2, 4), curve.slice(4));
      at = e; control = quad = null;
    } else i++;
  }
  return { ops: ops.join('\n'), box, area };
}
const K = 4 / 3 * (Math.SQRT2 - 1);  // (a quarter circle's control points)
const ellipseData = (cx, cy, rx, ry) => `M${cx + rx} ${cy}C${cx + rx} ${cy + K * ry} ${cx + K * rx} ${cy + ry} ${cx} ${cy + ry}C${cx - K * rx} ${cy + ry} ${cx - rx} ${cy + K * ry} ${cx - rx} ${cy}`
  + `C${cx - rx} ${cy - K * ry} ${cx - K * rx} ${cy - ry} ${cx} ${cy - ry}C${cx + K * rx} ${cy - ry} ${cx + rx} ${cy - K * ry} ${cx + rx} ${cy}Z`;

// A shape's path data (circle, ellipse, rect, line, polyline and polygon as paths), or null.
function shapeData(node, viewBox) {
  const a = node.attrs, n = (key, whole = 0) => {
    const v = a[key];
    if (v === undefined) return 0;
    return v.endsWith('%') ? parseFloat(v) / 100 * whole : parseFloat(v);
  };
  if (node.name === 'path') return a.d ?? null;
  if (node.name === 'circle') return n('r') > 0 ? ellipseData(n('cx'), n('cy'), n('r'), n('r')) : null;
  if (node.name === 'ellipse') return n('rx') > 0 && n('ry') > 0 ? ellipseData(n('cx'), n('cy'), n('rx'), n('ry')) : null;
  if (node.name === 'rect') {
    const [x, y, w, h] = [n('x', viewBox[2]), n('y', viewBox[3]), n('width', viewBox[2]), n('height', viewBox[3])];
    return w > 0 && h > 0 ? `M${x} ${y}H${x + w}V${y + h}H${x}Z` : null;
  }
  if (node.name === 'line') return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
  if (node.name === 'polyline' || node.name === 'polygon') return a.points ? `M${a.points}${node.name === 'polygon' ? 'Z' : ''}` : null;
  return null;
}

const INHERITED = { fill: '#000000', stroke: 'none', 'stroke-width': '1', 'fill-opacity': '1', 'stroke-opacity': '1', 'stroke-dasharray': 'none',
  'stroke-dashoffset': '0', 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter', 'stroke-miterlimit': '4', 'fill-rule': 'nonzero', 'clip-rule': 'nonzero',
  'font-size': '16', 'font-style': 'normal', 'font-weight': 'normal', 'text-anchor': 'start', 'paint-order': 'normal' };
// The SVG's style sheets (the user's, 5 December: "When I save as SVG and I have outlines turned on, the bonds have
// black outlines, as they should. When I save as PDF for the exact same image, they don't": the outlines' look is a
// <style>'s, by class): each <style>'s rules, a selector an element's name, classes and an id (or *), several by
// commas. A node's look as a browser has it: its attributes; over them every rule that matches it, the more
// particular (more ids, then classes, then names) and then the later over the others; over all its own style="".
const declarations = text => Object.fromEntries((text ?? '').split(';').map(part => part.split(':')).filter(pair => pair.length >= 2)
  .map(([key, ...value]) => [key.trim(), value.join(':').replace(/!\s*important\s*$/i, '').trim()]));
function sheetOf(root) {
  const rules = [];
  (function walk(node) {
    if (node.name === 'style') {
      const css = node.children.map(child => child.text ?? '').join('').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        const declared = declarations(body);
        for (const selector of selectors.split(',').map(part => part.trim())) {
          const m = /^([\w-]+|\*)?((?:[.#][\w-]+)*)$/.exec(selector);
          if (!m || !selector) continue;  // (one element's selector alone: no descendants, children or states)
          const ids = [...m[2].matchAll(/#([\w-]+)/g)].map(([, id]) => id), classes = [...m[2].matchAll(/\.([\w-]+)/g)].map(([, name]) => name);
          rules.push({ name: m[1] && m[1] !== '*' ? m[1] : null, ids, classes, declared, weight: 100 * ids.length + 10 * classes.length + (m[1] && m[1] !== '*' ? 1 : 0), order: rules.length });
        }
      }
    }
    node.children?.forEach(walk);
  })(root);
  return rules.sort((p, q) => p.weight - q.weight || p.order - q.order);
}
const matches = (rule, node) => {
  if (rule.name && rule.name !== node.name) return false;
  if (rule.ids.some(id => node.attrs.id !== id)) return false;
  const own = (node.attrs.class ?? '').split(/\s+/);
  return rule.classes.every(name => own.includes(name));
};
const styleOf = (node, outer, sheet = []) => {
  const own = { ...node.attrs };
  for (const rule of sheet) if (matches(rule, node)) Object.assign(own, rule.declared);
  Object.assign(own, declarations(node.attrs.style));
  const style = { ...outer, alpha: (outer.alpha ?? 1) * Number(own.opacity ?? 1) };
  for (const key of Object.keys(INHERITED)) if (own[key] !== undefined && own[key] !== 'inherit') style[key] = own[key];
  return style;
};

// The PDF: its objects, numbered from 1; a stream's bytes deflated.
const encoder = new TextEncoder();
async function deflated(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}
// (a text string, the title's: ASCII as itself, else UTF-16, big-endian after its byte-order mark)
const pdfString = text => (/^[\x20-\x7e]*$/.test(text) ? `(${text.replace(/[\\()]/g, ch => `\\${ch}`)})`
  : `<FEFF${[...text].map(ch => { const code = ch.codePointAt(0); return code < 0x10000 ? code.toString(16).padStart(4, '0')
    : [0xd800 + ((code - 0x10000) >> 10), 0xdc00 + ((code - 0x10000) & 0x3ff)].map(unit => unit.toString(16)).join(''); }).join('').toUpperCase()}>`);
const bytesString = codes => `(${codes.map(code => (code === 40 || code === 41 || code === 92 ? `\\${String.fromCharCode(code)}`
  : code >= 32 && code < 127 ? String.fromCharCode(code) : `\\${code.toString(8).padStart(3, '0')}`)).join('')})`;

export async function pdfOf(svg) {
  const root = parsed(svg);
  if (!root) throw new Error('not an SVG');
  const ids = new Map();
  (function index(node) { if (node.attrs?.id) ids.set(node.attrs.id, node); node.children?.forEach(index); })(root);
  const sheet = sheetOf(root);
  const viewBox = (root.attrs.viewBox ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
  const length = (value, fallback) => {  // (in points: cm, mm, in, pt, or CSS px, 0.75 pt each)
    const m = /^([\d.]+)\s*(cm|mm|in|pt|px)?$/.exec(value ?? '');
    if (!m) return fallback;
    return Number(m[1]) * ({ cm: 72 / 2.54, mm: 72 / 25.4, in: 72, pt: 1, px: 0.75 }[m[2] ?? 'px']);
  };
  if (viewBox.length !== 4) viewBox.splice(0, 4, 0, 0, parseFloat(root.attrs.width) || 100, parseFloat(root.attrs.height) || 100);
  const [W, H] = [length(root.attrs.width, 0.75 * viewBox[2]), length(root.attrs.height, 0.75 * viewBox[3])];

  const objects = [];  // (each its body: a string, or [dictionary, stream bytes])
  const reserve = () => objects.push(null);
  const fonts = new Map(), states = new Map(), shadings = new Map(), forms = new Map();
  const fontName = face => { if (!fonts.has(face)) fonts.set(face, `F${fonts.size + 1}`); return fonts.get(face); };
  const stateName = (fill, stroke) => {
    const key = `${number(fill)} ${number(stroke)}`;
    if (!states.has(key)) states.set(key, [`G${states.size + 1}`, fill, stroke]);
    return states.get(key)[0];
  };
  const alphaOps = (fill, stroke) => (fill < 0.999 || stroke < 0.999 ? `/${stateName(Math.min(1, fill), Math.min(1, stroke))} gs\n` : '');

  // A gradient, its references followed (xlink:href): its own attributes first, its stops the nearest's that has any.
  const gradientOf = id => {
    let node = ids.get(id);
    if (!node || !/Gradient$/.test(node.name)) return null;
    const attrs = {}, seen = new Set();
    let stops = null;
    while (node && !seen.has(node)) {
      seen.add(node);
      for (const [key, value] of Object.entries(node.attrs)) if (!(key in attrs)) attrs[key] = value;
      if (!stops && node.children.some(child => child.name === 'stop')) stops = node.children.filter(child => child.name === 'stop');
      const next = (node.attrs['xlink:href'] ?? node.attrs.href ?? '').replace(/^#/, '');
      node = next ? ids.get(next) : null;
    }
    if (!stops?.length) return null;
    return { kind: ids.get(id).name, attrs, stops: stops.map(stop => ({ at: Math.max(0, Math.min(1, parseFloat(stop.attrs.offset ?? 0) / (String(stop.attrs.offset).endsWith('%') ? 100 : 1))),
      colour: colourOf(stop.attrs['stop-color'] ?? '#000000') ?? [0, 0, 0] })) };
  };
  const shadingName = (id, gradient) => {
    if (shadings.has(id)) return shadings.get(id)[0];
    const a = gradient.attrs, fraction = (key, fallback) => {
      const v = a[key];
      if (v === undefined) return fallback;
      return String(v).endsWith('%') ? parseFloat(v) / 100 : parseFloat(v);
    };
    const stops = [...gradient.stops];
    for (let i = 1; i < stops.length; i++) stops[i] = { ...stops[i], at: Math.max(stops[i].at, stops[i - 1].at) };
    if (stops[0].at > 0) stops.unshift({ ...stops[0], at: 0 });
    if (stops.at(-1).at < 1) stops.push({ ...stops.at(-1), at: 1 });
    const pieces = stops.slice(1).map((stop, i) => `<< /FunctionType 2 /Domain [0 1] /C0 [${numbers(stops[i].colour)}] /C1 [${numbers(stop.colour)}] /N 1 >>`);
    const fn = pieces.length === 1 ? pieces[0]
      : `<< /FunctionType 3 /Domain [0 1] /Functions [${pieces.join(' ')}] /Bounds [${numbers(stops.slice(1, -1).map(stop => stop.at))}] /Encode [${pieces.map(() => '0 1').join(' ')}] >>`;
    const coords = gradient.kind === 'linearGradient'
      ? `/ShadingType 2 /Coords [${numbers([fraction('x1', 0), fraction('y1', 0), fraction('x2', 1), fraction('y2', 0)])}]`
      : (() => { const [cx, cy, r] = [fraction('cx', 0.5), fraction('cy', 0.5), fraction('r', 0.5)];
        return `/ShadingType 3 /Coords [${numbers([fraction('fx', cx), fraction('fy', cy), 0, cx, cy, r])}]`; })();
    const name = `S${shadings.size + 1}`;
    shadings.set(id, [name, `<< ${coords} /ColorSpace /DeviceRGB /Function ${fn} /Extend [true true] >>`]);
    return name;
  };

  // A clip-path's path, in the user space of what it clips.
  const clipOps = value => {
    const node = ids.get(urlOf(value));
    if (!node) return '';
    const paths = [];
    const walk = (child, m) => {
      const own = matricesOf(child.attrs?.transform).reduce((at, matrix) => after(matrix, at), m);
      const d = shapeData(child, viewBox);
      if (d) paths.push(pathOf(d, own).ops);
      else if (child.name === 'g' || child.name === 'use') {
        if (child.name === 'use') {
          const target = ids.get((child.attrs['xlink:href'] ?? child.attrs.href ?? '').replace(/^#/, ''));
          if (target) walk(target, after([1, 0, 0, 1, parseFloat(child.attrs.x ?? 0), parseFloat(child.attrs.y ?? 0)], own));
        } else child.children.forEach(grand => walk(grand, own));
      }
    };
    node.children.forEach(child => walk(child, IDENTITY));
    if (!paths.length) return '0 0 m h W n\n';  // (an empty clip: nothing shown)
    return `${paths.join('\n')}\n${node.children.some(child => child.attrs?.['clip-rule'] === 'evenodd') ? 'W*' : 'W'} n\n`;
  };

  // The content: each element's operators; a group's, its children's.
  const draw = (node, outer) => {
    if (node.text !== undefined) return '';
    if (['defs', 'clipPath', 'linearGradient', 'radialGradient', 'title', 'desc', 'metadata', 'style', 'symbol', 'mask', 'pattern', 'marker'].includes(node.name)) return '';
    if (node.attrs.display === 'none' || node.attrs.visibility === 'hidden') return '';
    const style = styleOf(node, outer, sheet);
    if (style.alpha <= 0.001) return '';
    let body = '';
    if (node.name === 'svg' || node.name === 'g' || node.name === 'a') body = node.children.map(child => draw(child, style)).join('');
    else if (node.name === 'use') body = used(node, style);
    else if (node.name === 'text') body = word(node, style);
    else body = shape(node, style);
    if (!body) return '';
    const transform = node.name === 'svg' ? [] : matricesOf(node.attrs.transform);
    const clip = node.attrs['clip-path'] ? clipOps(node.attrs['clip-path']) : '';
    if (!transform.length && !clip) return body;
    return `q\n${transform.map(m => `${matrixNumbers(m)} cm\n`).join('')}${clip}${body}Q\n`;
  };

  const shape = (node, style) => {
    const d = shapeData(node, viewBox);
    if (!d) return '';
    const { ops, box, area } = pathOf(d);
    if (!ops) return '';
    const rule = style['fill-rule'] === 'evenodd' ? '*' : '';
    const fillAlpha = style.alpha * Number(style['fill-opacity']), strokeAlpha = style.alpha * Number(style['stroke-opacity']);
    const gradient = urlOf(style.fill) ? gradientOf(urlOf(style.fill)) : null;
    const fill = !area || urlOf(style.fill) ? null : colourOf(style.fill);  // (a gradient's: above)
    const stroke = urlOf(style.stroke) ? null : colourOf(style.stroke), wide = parseFloat(style['stroke-width']);
    let out = '';
    if (gradient && area && fillAlpha > 0.001) {  // (the shading over the shape's own area: clipped to it)
      const name = shadingName(urlOf(style.fill), gradient), a = gradient.attrs;
      const bounding = (a.gradientUnits ?? 'objectBoundingBox') === 'objectBoundingBox';
      const placed = bounding ? [box[2] - box[0], 0, 0, box[3] - box[1], box[0], box[1]] : null;
      out += `q\n${alphaOps(fillAlpha, 1)}${ops}\nW${rule} n\n${placed ? `${numbers(placed)} cm\n` : ''}${matricesOf(a.gradientTransform).map(m => `${matrixNumbers(m)} cm\n`).join('')}/${name} sh\nQ\n`;
    }
    const filled = fill && fillAlpha > 0.001, stroked = stroke && strokeAlpha > 0.001 && wide > 0;
    if (!filled && !stroked) return out;
    let state = alphaOps(filled ? fillAlpha : 1, stroked ? strokeAlpha : 1);
    if (filled) state += `${numbers(fill)} rg\n`;
    if (stroked) {
      state += `${numbers(stroke)} RG\n${number(wide)} w\n`;
      const cap = { round: 1, square: 2 }[style['stroke-linecap']] ?? 0, join = { round: 1, bevel: 2 }[style['stroke-linejoin']] ?? 0;
      if (cap) state += `${cap} J\n`;
      if (join) state += `${join} j\n`;
      if (style['stroke-miterlimit'] !== '4') state += `${number(parseFloat(style['stroke-miterlimit']) || 4)} M\n`;
      const dashes = style['stroke-dasharray'] === 'none' ? [] : style['stroke-dasharray'].split(/[\s,]+/).filter(Boolean).map(parseFloat);
      if (dashes.length && dashes.some(v => v > 0)) state += `[${numbers(dashes)}] ${number(parseFloat(style['stroke-dashoffset']) || 0)} d\n`;
    }
    return `${out}q\n${state}${ops}\n${filled && stroked ? `B${rule}` : filled ? `f${rule}` : 'S'}\nQ\n`;
  };

  const word = (node, style) => {
    const text = node.children.map(child => child.text ?? child.children?.map(grand => grand.text ?? '').join('') ?? '').join('').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    const size = parseFloat(style['font-size']) || 16, italic = /italic|oblique/.test(style['font-style']), bold = /bold|[6-9]00/.test(style['font-weight']);
    const face = bold ? (italic ? 'boldItalic' : 'bold') : italic ? 'italic' : 'regular';
    const { runs, width } = runsOf(text, face);
    const wide = width * size / 1000, x = parseFloat(node.attrs.x ?? 0), y = parseFloat(node.attrs.y ?? 0);
    const left = style['text-anchor'] === 'middle' ? x - wide / 2 : style['text-anchor'] === 'end' ? x - wide : x;
    const shown = runs.map(([font, codes, scale, rise]) => `/${fontName(font === 'symbol' ? 'symbol' : face)} ${number(scale * size)} Tf ${number(rise * size)} Ts ${bytesString(codes)} Tj`).join('\n');
    const fill = colourOf(style.fill), stroke = colourOf(style.stroke), strokeWide = parseFloat(style['stroke-width']);
    const fillAlpha = style.alpha * Number(style['fill-opacity']), strokeAlpha = style.alpha * Number(style['stroke-opacity']);
    const pass = mode => `BT\n${mode} Tr\n1 0 0 -1 ${number(left)} ${number(y)} Tm\n${shown}\nET\n`;
    let out = '';
    const halo = () => {
      if (!stroke || strokeAlpha <= 0.001 || !(strokeWide > 0)) return '';
      const join = { round: 1, bevel: 2 }[style['stroke-linejoin']] ?? 0;
      return `q\n${alphaOps(1, strokeAlpha)}${numbers(stroke)} RG\n${number(strokeWide)} w\n${join ? `${join} j\n` : ''}${pass(1)}Q\n`;
    };
    const filling = () => (fill && fillAlpha > 0.001 ? `q\n${alphaOps(fillAlpha, 1)}${numbers(fill)} rg\n${pass(0)}Q\n` : '');
    out = /^stroke/.test(style['paint-order'].trim()) ? halo() + filling() : filling() + halo();
    return out;
  };

  // A use: its element as a form, one for each element and the style it is drawn in, at its place.
  const used = (node, style) => {
    const id = (node.attrs['xlink:href'] ?? node.attrs.href ?? '').replace(/^#/, '');
    const target = ids.get(id);
    if (!target) return '';
    const inner = { ...style, alpha: 1 }, key = `${id} ${JSON.stringify(inner)}`;
    if (!forms.has(key)) {  // (set before it is drawn: a use within it of itself draws nothing)
      forms.set(key, { name: `X${forms.size + 1}`, body: null });
      forms.get(key).body = draw(target, inner);
    }
    const form = forms.get(key);
    if (!form.body) return '';
    const [x, y] = [parseFloat(node.attrs.x ?? 0), parseFloat(node.attrs.y ?? 0)];
    return `q\n${style.alpha < 0.999 ? alphaOps(style.alpha, style.alpha) : ''}${x || y ? `1 0 0 1 ${number(x)} ${number(y)} cm\n` : ''}/${form.name} Do\nQ\n`;
  };

  const page = draw(root, { ...INHERITED, alpha: 1 });
  const s = [W / viewBox[2], H / viewBox[3]];
  const content = `${numbers([s[0], 0, 0, -s[1], -viewBox[0] * s[0], H + viewBox[1] * s[1]])} cm\n4 M\n${page}`;

  // The objects: 1 the catalog, 2 the pages, 3 the page, 4 its content, 5 the resources; then fonts, states,
  // shadings, forms.
  for (let n = 0; n < 5; n++) reserve();
  const add = body => objects.push(body);
  const stream = async (dictionary, text) => { const bytes = await deflated(encoder.encode(text)); return [`<< ${dictionary} /Length ${bytes.length} /Filter /FlateDecode >>`, bytes]; };
  const fontRefs = [...fonts].map(([face, name]) => {
    const base = FONTS.find(([key]) => key === face)[1];
    return `/${name} ${add(`<< /Type /Font /Subtype /Type1 /BaseFont /${base}${face === 'symbol' ? '' : ' /Encoding /WinAnsiEncoding'} >>`)} 0 R`;
  });
  const stateRefs = [...states.values()].map(([name, fill, stroke]) => `/${name} ${add(`<< /Type /ExtGState /ca ${number(fill)} /CA ${number(stroke)} >>`)} 0 R`);
  const shadingRefs = [...shadings.values()].map(([name, body]) => `/${name} ${add(body)} 0 R`);
  const formRefs = [];
  for (const { name, body } of forms.values()) {
    if (!body) continue;
    formRefs.push(`/${name} ${add(await stream(`/Type /XObject /Subtype /Form /BBox [-100000 -100000 100000 100000] /Resources 5 0 R`, body))} 0 R`);
  }
  const title = root.children.find(child => child.name === 'title')?.children.map(child => child.text ?? '').join('') ?? '';
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = '<< /Type /Pages /Kids [3 0 R] /Count 1 >>';
  objects[2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(W)} ${number(H)}] /Resources 5 0 R /Contents 4 0 R >>`;
  objects[3] = await stream('', content);
  objects[4] = `<< /ProcSet [/PDF /Text] /Font << ${fontRefs.join(' ')} >> /ExtGState << ${stateRefs.join(' ')} >> /Shading << ${shadingRefs.join(' ')} >> /XObject << ${formRefs.join(' ')} >> >>`;
  const date = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
  const info = add(`<< /Creator (GLC Visual) /CreationDate (D:${date}Z)${title ? ` /Title ${pdfString(title)}` : ''} >>`);

  const chunks = [encoder.encode('%PDF-1.4\n'), new Uint8Array([37, 226, 227, 207, 211, 10])], offsets = [];
  let at = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const push = chunk => { chunks.push(chunk); at += chunk.length; };
  objects.forEach((body, n) => {
    offsets.push(at);
    if (Array.isArray(body)) {
      push(encoder.encode(`${n + 1} 0 obj\n${body[0]}\nstream\n`));
      push(body[1]);
      push(encoder.encode('\nendstream\nendobj\n'));
    } else push(encoder.encode(`${n + 1} 0 obj\n${body}\nendobj\n`));
  });
  const xref = at;
  push(encoder.encode(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`
    + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const out = new Uint8Array(at);
  let to = 0;
  for (const chunk of chunks) { out.set(chunk, to); to += chunk.length; }
  return out;
}

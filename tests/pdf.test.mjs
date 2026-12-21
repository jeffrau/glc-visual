// From vista@03b1f18 tests/pdf.test.js; changes: omit lattice viewer integration.
// The PDF of an SVG (src/viewer/pdf.js) and the TIFF of a canvas (src/viewer/tiff.js): the Save card's Save as PDF
// and Save as TIFF (the user's, 5 December).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';

import { pdfOf } from '../src/viewer/pdf.js';
import { tiffOf } from '../src/viewer/tiff.js';

const latin = bytes => Buffer.from(bytes).toString('latin1');  // (each byte one character: ISO 8859-1, not windows-1252)
const streams = text => [...text.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(found => latin(inflateSync(Buffer.from(found[1], 'latin1'))));

test('a PDF of an SVG: its page the SVG\'s size; shapes, arcs, clips, gradients, uses and words as the SVG has them', async () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 200 100" width="8.6cm" height="4.3cm">
<title>MnF₂ (a test)</title><defs><radialGradient id="b" cx="0.36" cy="0.32" r="0.7"><stop offset="0" stop-color="#ffffff"/><stop offset="0.45" stop-color="#9c7ac7"/><stop offset="1" stop-color="#000000"/></radialGradient>
<clipPath id="c1"><path d="M0 0H50V50H0z"/></clipPath><g id="m"><path d="M-2 0L2 0M0 -2L0 2" stroke="#111111" stroke-width=".26"/></g></defs>
<rect width="100%" height="100%" fill="#ffffff"/>
<path d="M0 50A50 50 0 0 1 100 50" fill="none" stroke="#111111" stroke-width="2" stroke-dasharray="3 2" stroke-dashoffset="1"/>
<circle cx="150" cy="50" r="20" fill="url(#b)"/>
<ellipse cx="40" cy="80" rx="10" ry="5" transform="rotate(30 40 80)" fill="#5c5c5c" opacity=".5"/>
<g clip-path="url(#c1)"><use xlink:href="#m" x="25" y="25"/><use xlink:href="#m" x="30" y="30"/></g>
<text x="100" y="90" font-size="15" fill="#111111" text-anchor="middle">Mn</text>
<text x="10" y="20" font-size="16" fill="#111111" font-style="italic">a</text>
<text x="180" y="20" font-size="10" fill="#111111" stroke="#ffffff" stroke-width="3" paint-order="stroke" text-anchor="end">Γ Fe³⁺</text>
</svg>`;
  const bytes = await pdfOf(svg), text = latin(bytes);
  assert.equal(text.slice(0, 8), '%PDF-1.4');
  assert.equal(text.trim().slice(-5), '%%EOF');
  // (each object where the cross-reference table says)
  const xref = Number(/startxref\n(\d+)/.exec(text)[1]), table = text.slice(xref).split('\n'), count = Number(table[1].split(' ')[1]);
  for (let n = 1; n < count; n++) assert.equal(text.slice(Number(table[2 + n].slice(0, 10))).split('\n')[0], `${n} 0 obj`);
  // (the page 8.6 by 4.3 cm, in points; the SVG's title its own)
  assert.match(text, /\/MediaBox \[0 0 243\.78 121\.89\]/);
  assert.match(text, /\/Title <FEFF004D006E00462082002000280061002000740065007300740029>/);  // (₂ not ASCII: all of it UTF-16)
  const [content, ...forms] = streams(text);
  // (the viewBox onto the page, y up: 243.78 / 200 pt to the px)
  assert.match(content, /^1\.219 0 0 -1\.219 0 121\.89 cm\n4 M\n/);
  assert.match(content, /1 1 1 rg\n0 0 m\n200 0 l\n200 100 l\n0 100 l\nh\nf\n/);
  // (a half circle, two quarters as curves, dashed; through the top, (50, 0))
  assert.match(content, /\[3 2\] 1 d\n0 50 m\n0 22\.386 22\.386 0 50 0 c\n77\.614 0 100 22\.386 100 50 c\nS\n/);
  // (the gradient a shading over the circle's box, clipped to it)
  assert.match(content, /W n\n40 0 0 40 130 30 cm\n\/S1 sh\n/);
  assert.match(text, /\/ShadingType 3 \/Coords \[0\.36 0\.32 0 0\.36 0\.32 0\.7\]/);
  // (the ellipse turned, half seen)
  assert.match(content, /q\n0\.8660254 0\.5 -0\.5 0\.8660254 [-\d.]+ [-\d.]+ cm\n/);
  assert.match(text, /\/ca 0\.5 \/CA 1/);
  // (the clip, then the mark drawn twice from one form; its lines stroked, never filled)
  assert.match(content, /0 0 m\n50 0 l\n50 50 l\n0 50 l\nh\nW n\nq\n1 0 0 1 25 25 cm\n\/X1 Do\nQ\nq\n1 0 0 1 30 30 cm\n\/X1 Do\nQ\n/);
  assert.equal(forms.length, 1);
  assert.match(forms[0], /0\.26 w\n-2 0 m\n2 0 l\n0 -2 m\n0 2 l\nS\n/);
  // (words in Times, placed by their middle or end with its widths: Mn, 889 + 500 thousandths of 15 pt, from
  // 100 − 10.4175; a Γ in Symbol, the ³ Times', the ⁺ a + smaller and raised; the halo stroked first)
  assert.match(content, /1 0 0 -1 89\.583 90 Tm\n\/F1 15 Tf 0 Ts \(Mn\) Tj\n/);
  assert.match(content, /1 0 0 -1 10 20 Tm\n\/F2 16 Tf 0 Ts \(a\) Tj\n/);
  const halo = /1 Tr\n1 0 0 -1 ([\d.]+) 20 Tm\n\/F3 10 Tf 0 Ts \(G\) Tj\n\/F1 10 Tf 0 Ts \( Fe\\263\) Tj\n\/F1 7 Tf 3\.3 Ts \(\+\) Tj\n/.exec(content);
  const wide = (603 + 250 + 556 + 444 + 300) / 1000 * 10 + 564 / 1000 * 7;  // (Γ, space, F, e, ³; then + at 0.7)
  assert.ok(halo && Math.abs(Number(halo[1]) - (180 - wide)) < 0.001, halo?.[1]);
  assert.ok(content.indexOf('1 Tr') < content.lastIndexOf('0 Tr'), 'the halo under the word');
  assert.deepEqual([...text.matchAll(/\/BaseFont \/([\w-]+)( \/Encoding \/WinAnsiEncoding)?/g)].map(found => found[1] + (found[2] ? '+' : '')), ['Times-Roman+', 'Times-Italic+', 'Symbol']);
});

test('a PDF of an SVG: a shape\'s look from the style\'s rules as a browser has it, over its attributes; its own style="" over both', async () => {
  // (the user's, 5 December: "When I save as SVG and I have outlines turned on, the bonds have black outlines, as
  // they should. When I save as PDF for the exact same image, they don't": a stick's outline is a path of class o,
  // its stroke and no fill the style's; read without it, filled black under the stick and never stroked)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><defs><style>.o,.r{fill:none;stroke:#1b1b1b;stroke-linejoin:round}.o{stroke-width:3}path.r{stroke-width:2}#x{stroke-width:7}.a{fill:#1b1b1b;stroke:#1b1b1b}</style></defs>
<path class="o" d="M10 10L90 10"/>
<path class="o" stroke-width="10" d="M10 20L90 20"/>
<path class="o" style="stroke-width:5" d="M10 30L90 30"/>
<path class="r" d="M10 40L90 40"/>
<path class="r" id="x" d="M10 50L90 50"/>
<circle class="a" cx="50" cy="80" r="10" stroke-width="1.5"/>
</svg>`;
  const [content] = streams(latin(await pdfOf(svg)));
  const drawn = [...content.matchAll(/q\n((?:[\d.]+ ){3}rg\n)?([\d.]+ ){3}RG\n([\d.]+) w\n(1 j\n)?[\s\S]*?\n([SBf])\nQ/g)].map(found => [Number(found[3]), found[5]]);
  // (3, the class's; 3, a rule over an attribute (10); 5, its own style; 2, path.r over .r; 7, an id over both; the
  // circle filled and stroked, 1.5 its attribute's, no rule giving one)
  assert.deepEqual(drawn, [[3, 'S'], [3, 'S'], [5, 'S'], [2, 'S'], [7, 'S'], [1.5, 'B']]);
});

test('a TIFF of a canvas: RGB where every pixel is opaque, RGBA where not; deflated after the predictor; its resolution', async () => {
  for (const clear of [false, true]) {
    const width = 5, height = 3, data = new Uint8ClampedArray(width * height * 4);
    for (let n = 0; n < width * height; n++) data.set([10 * n, 255 - 7 * n, (n * n) & 255, clear ? 100 + n : 255], 4 * n);
    const bytes = new Uint8Array(await (await tiffOf({ width, height, getContext: () => ({ getImageData: () => ({ data }) }) }, 192)).arrayBuffer());
    const view = new DataView(bytes.buffer), at = view.getUint32(4, true), tags = {};
    for (let n = 0; n < view.getUint16(at, true); n++) {
      const entry = at + 2 + 12 * n, type = view.getUint16(entry + 2, true);
      tags[view.getUint16(entry, true)] = type === 3 && view.getUint32(entry + 4, true) === 1 ? view.getUint16(entry + 8, true) : view.getUint32(entry + 8, true);
    }
    const samples = clear ? 4 : 3;
    assert.deepEqual([tags[256], tags[257], tags[259], tags[262], tags[277], tags[317], tags[338]], [5, 3, 8, 2, samples, 2, clear ? 2 : undefined]);
    assert.deepEqual([view.getUint32(tags[282], true), view.getUint32(tags[282] + 4, true)], [192000, 1000]);
    // (the strip, undone: each sample the one before it in its row plus its own)
    const raw = inflateSync(bytes.slice(tags[273], tags[273] + tags[279]));
    for (let y = 0; y < height; y++) for (let i = samples; i < width * samples; i++) raw[y * width * samples + i] = (raw[y * width * samples + i] + raw[y * width * samples + i - samples]) & 255;
    const want = [];
    for (let n = 0; n < width * height; n++) want.push(...data.slice(4 * n, 4 * n + samples));
    assert.deepEqual([...raw], want);
  }
});

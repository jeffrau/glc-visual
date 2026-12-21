// From vista@03b1f18 src/viewer/tiff.js; changes: see VISTA-SYNC.md.
// The view as a TIFF (the user's, 5 December: the Save card's Raster, "save as PNG, and maybe another option if
// there's an easy thing to do there"; a TIFF, the picture journals ask for): a canvas's pixels, 8 bits a sample, RGB, or
// RGBA where any is not opaque (its alpha unassociated, as the canvas gives it); one strip, deflated (Adobe Deflate,
// zlib's: CompressionStream) after the horizontal predictor (each sample less the one before it in its row). Its
// resolution, `ppi` pixels an inch: the screen's 96 to the CSS inch, times the picture's scale.
export async function tiffOf(canvas, ppi = 96) {
  const { width, height } = canvas, rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  let opaque = true;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) { opaque = false; break; }
  const samples = opaque ? 3 : 4, row = width * samples, raw = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = 4 * (y * width + x), to = y * row + x * samples;
      for (let s = 0; s < samples; s++) raw[to + s] = rgba[from + s];
    }
    for (let at = y * row + row - 1; at >= y * row + samples; at--) raw[at] = (raw[at] - raw[at - samples]) & 255;  // (the predictor)
  }
  const strip = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  // (the header; the strip; the bits a sample, two rationals, then the directory, each at an even offset)
  const even = n => n + (n & 1);
  const bitsAt = even(8 + strip.length), resolutionAt = bitsAt + 2 * samples, directoryAt = resolutionAt + 16;
  const entries = [  // [tag, type (3 SHORT, 4 LONG, 5 RATIONAL), count, value or offset]
    [256, 4, 1, width], [257, 4, 1, height], [258, 3, samples, bitsAt], [259, 3, 1, 8], [262, 3, 1, 2], [273, 4, 1, 8],
    [277, 3, 1, samples], [278, 4, 1, height], [279, 4, 1, strip.length], [282, 5, 1, resolutionAt], [283, 5, 1, resolutionAt + 8],
    [284, 3, 1, 1], [296, 3, 1, 2], [317, 3, 1, 2], ...(opaque ? [] : [[338, 3, 1, 2]]),
  ];
  const bytes = new Uint8Array(directoryAt + 2 + 12 * entries.length + 4), view = new DataView(bytes.buffer);
  bytes.set([0x49, 0x49], 0);
  view.setUint16(2, 42, true);
  view.setUint32(4, directoryAt, true);
  bytes.set(strip, 8);
  for (let s = 0; s < samples; s++) view.setUint16(bitsAt + 2 * s, 8, true);
  const [numerator, denominator] = [Math.round(ppi * 1000), 1000];
  for (const at of [resolutionAt, resolutionAt + 8]) { view.setUint32(at, numerator, true); view.setUint32(at + 4, denominator, true); }
  view.setUint16(directoryAt, entries.length, true);
  entries.forEach(([tag, type, count, value], n) => {
    const at = directoryAt + 2 + 12 * n;
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
    if (type === 3 && count === 1) view.setUint16(at + 8, value, true);
    else view.setUint32(at + 8, value, true);
  });
  view.setUint32(directoryAt + 2 + 12 * entries.length, 0, true);
  return new Blob([bytes], { type: 'image/tiff' });
}

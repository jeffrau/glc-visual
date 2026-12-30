export const palettes = {
  // Partial sums are listed in descending order, highest order first.
  reds: ['#111111','#851329','#d0343d','#f28b87'],
  contrast: ['#161823','#145af5','#eb3039','#8629d5','#00834c','#fa7900'],
  accessible: ['#0072b2','#d55e00','#009e73','#cc79a7','#202124','#e69f00'],
  blues: ['#07184e','#163fd0','#007dda','#00acc8','#5d36aa','#3695f6'],
  ink: ['#111111','#515151','#787878','#959595','#333333','#666666']
};

export function lineColor(palette,overrides,key,i) {
  const colors=Object.hasOwn(palettes,palette) ? palettes[palette] : palettes.contrast;
  const value=overrides[key];
  return /^#[0-9a-f]{6}$/i.test(value) ? value : colors[i%colors.length];
}

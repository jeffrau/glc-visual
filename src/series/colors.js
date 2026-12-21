export const palettes = {
  mineral: ['#143e59','#bc672c','#29877c','#875b80','#647b32','#5773a5'],
  iris: ['#3c377b','#b44663','#a6722c','#007384','#756d99','#a25024'],
  ink: ['#141414','#515151','#787878','#959595','#333333','#666666']
};

export function lineColor(palette,overrides,key,i) {
  const colors=palettes[palette] || palettes.mineral;
  const value=overrides[key];
  return /^#[0-9a-f]{6}$/i.test(value) ? value : colors[i%colors.length];
}

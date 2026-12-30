// Inside a degenerate eigenspace the eigenvectors can rotate. The
// intensity of the whole line is invariant. Use GLC's own grouping.
export function spectralLines(point,channel) {
  const weights=point.probes[channel].band_weights;
  const groups=point.degenerate_groups?.length?point.degenerate_groups:
    point.energies.map((_,i)=>({bands:[i]}));
  return groups.map(({bands,summed_tensor})=>{
    const diagonal=summed_tensor?.[channel]?.[channel];
    const weight=Array.isArray(diagonal)?diagonal[0]:diagonal??bands.reduce((s,i)=>s+weights[i],0);
    return {energy:point.energies[bands[0]],weight,bands};
  });
}

export function intensityData(points,distances,channel) {
  const x=[],y=[],weights=[];
  let max=0;
  points.forEach((point,i)=>{
    for (const {energy,weight} of spectralLines(point,channel)) {
      x.push(distances[i]);y.push(energy);weights.push(weight);
      max=Math.max(max,weight);
    }
  });
  return {x,y,weights,max};
}

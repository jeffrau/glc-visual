import {momentAxis} from '../compute/measurements.js';
import {cartesian,reciprocal,norm} from '../model/geometry.js';
import {cell_geometry} from '../../workers/request.js';

// GLC uses the full reciprocal coordinates, including the zone offset.
// The common factor of 2π drops out of both the path scale and Q-hat.
export function cartesianMomenta(momenta,vectors=[[1,0,0],[0,1,0],[0,0,1]]) {
  const {lattice}=cell_geometry({vectors});
  const dual={vectors:reciprocal({vectors:lattice})};
  return momenta.map(q=>cartesian(dual,[...q,0,0].slice(0,3)));
}

// Inside a degenerate eigenspace the eigenvectors can rotate. The
// intensity of the whole line is invariant. Use GLC's own grouping.
function groups(point) {
  return point.degenerate_groups?.length?point.degenerate_groups:
    point.energies.map((_,i)=>({bands:[i]}));
}
const real=z=>Array.isArray(z)?z[0]:z;

export function spectralLines(point,channel) {
  const weights=point.probes[channel].band_weights;
  return groups(point).map(({bands,summed_tensor})=>{
    const weight=real(summed_tensor?.[channel]?.[channel])??bands.reduce((s,i)=>s+weights[i],0);
    return {energy:point.energies[bands[0]],weight,bands};
  });
}

// Free-ion Landé factors here are independent of the site's moment map.
function magnetic_weight(ion,radius) {
  const s2=(radius/(4*Math.PI))**2;
  function radial(c) {
    let sum=0;
    for (let i=0;i<c.length-1;i+=2) sum+=c[i]*Math.exp(-c[i+1]*s2);
    return sum+c.at(-1);
  }
  let f=radial(ion.j??ion.j0);
  if (ion.g&&ion.g!==2) f+=(2/ion.g-1)*s2*radial(ion.j2);
  const weight=f*f;
  if (!Number.isFinite(weight)) throw Error('Form factor outside its numerical range. Check momentum and model units.');
  return weight;
}

// Contract the complete Hermitian moment tensor with I - Q-hat Q-hat^T.
// Its imaginary (antisymmetric) part cancels. Never infer missing cross
// terms from diagonal weights. At exactly Q = 0 the direction is undefined.
export function neutronSpectrum(points,probes,cartesianQs,ion=null) {
  if (!probes?.length||!points.length) return null;
  const indices=[0,1,2].map(i=>{
    const probe=probes.find(p=>momentAxis(p)===i);
    return probe?points[0].probes?.findIndex(p=>p.name===probe.name):-1;
  });
  if (indices.some(i=>i==null||i<0)) return null;
  const lines=[],coefficients=[];
  for (const [i,point] of points.entries()) {
    const q=cartesianQs[i],length=norm(q);
    const u=q.map(x=>length?x/length:0);
    // The GLC lattice is already in angstroms. Restore the 2π omitted
    // from the path metric before evaluating the Swim intensity factor.
    const scale=ion?magnetic_weight(ion,2*Math.PI*length):1;
    function project(tensor) {
      let sum=0;
      for (const [a,j] of indices.entries()) for (const [b,k] of indices.entries()) {
        const value=real(tensor?.[j]?.[k]);
        if (!Number.isFinite(value)) return NaN;
        sum+=(Number(a===b)-u[a]*u[b])*value;
      }
      return scale*sum;
    }
    const sample=[];
    for (const {bands,summed_tensor} of groups(point)) {
      const w=summed_tensor?project(summed_tensor):
        bands.reduce((sum,j)=>sum+project(point.band_tensors?.[j]),0);
      if (!Number.isFinite(w)) return null;
      sample.push({energy:point.energies[bands[0]],bands,weight:length?Math.max(0,w):null});
    }
    lines.push(sample);
    // Only the evaluated intensity is nonnegative. Series coefficients
    // are signed, and refer to the sum over all retained branches.
    const series=point.total_tensor_series?.map(project);
    if (series?.length&&series.every(Number.isFinite)) coefficients.push(length?series:series.fill(null));
  }
  return {lines,coefficients:coefficients.length===points.length?coefficients:null};
}

export function intensityData(lines,distances) {
  const x=[],y=[],weights=[];
  let max=0;
  lines.forEach((sample,i)=>{
    for (const {energy,weight} of sample) {
      x.push(distances[i]);y.push(energy);weights.push(weight);
      if (weight!=null) max=Math.max(max,weight);
    }
  });
  return {x,y,weights,max};
}

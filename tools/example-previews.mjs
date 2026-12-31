// Render small static previews with the shipped solver. Opening the gallery
// must never start a calculation, allocate a worker or alter user history.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import originals from '../studio/js/examples.js';
import model_api from '../studio/js/model.js';
import {calculations,example_project} from '../src/studio/examples.js';
import {expandModel} from '../src/studio/model.js';
import {samplePath,specification,validatePlan} from '../src/studio/plan.js';
import {cartesianMomenta,neutronSpectrum,spectralLines} from '../src/studio/spectral-lines.js';
import {defaultSeries} from '../src/io/results.js';
import {numeric,evaluate} from '../src/series/evaluate.js';
import {thermal_scale} from '../src/series/thermal-scale.js';
import {loadRuntime} from './node-runtime.mjs';

const runtime=await loadRuntime();
function call(op,args) {
  const {value,error}=runtime.dispatch({op,...args});
  if(error) throw Error(error.message);
  return value;
}

function spectrum(data,plan,handle) {
  const steps=Math.max(6,Math.floor(60/(plan.path.length-1)));
  const momenta=samplePath(plan.path,steps);
  const qs=cartesianMomenta(momenta,data.input.model.lattice);
  const bands=call('spectrum',{handle,momenta,at:1,order:plan.order});
  const x=[0];
  for(let i=1;i<qs.length;i++)
    x.push(x.at(-1)+Math.hypot(...qs[i].map((v,k)=>v-qs[i-1][k])));
  const guides=x.filter((_,i)=>i%steps===0);
  const curves=bands[0].energies.map((_,j)=>bands.map(p=>p.energies[j]));
  const lines=plan.neutron?neutronSpectrum(bands,data.input.dynamics.probes,qs).lines:
    plan.dsf?bands.map(p=>spectralLines(p,0)):null;
  return {x,curves,guides,lines};
}

function series(data,plan) {
  const key=plan.initial_series??defaultSeries(data);
  const c=data.series[key].coefficients.map(numeric);
  const x=Array.from({length:41},(_,i)=>i/40);
  const t=plan.kind==='high_temperature'?thermal_scale(data):0;
  const orders=c.map((_,i)=>i).filter(i=>i>0&&c[i]!==0).slice(-3);
  const curves=orders.map(order=>x.map(v=>evaluate(c,t?1/(t*(1+3*v)):v,order)));
  return {x,curves};
}

function svg({x,curves,guides,lines}) {
  const low=Math.min(...curves.flat()),high=Math.max(...curves.flat());
  assert.ok(high>low&&x.at(-1)>0);
  const fmt=v=>+v.toFixed(1);
  const px=v=>fmt(6+108*v/x.at(-1)),py=v=>fmt(60-52*(v-low)/(high-low));
  const colors=['#f19689','#b42722','#18191c'].slice(-curves.length);
  const parts=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 68" fill="none">',
    '<path d="M6 8V60H114" stroke="#c5cbd1"/>'];
  for(const v of guides?.slice(1)??[])
    parts.push('<path d="M'+px(v)+' 8V60" stroke="#dfe1e4"/>');
  for(const [j,curve] of curves.entries()) {
    const color=lines?'#ced0d3':guides?'#242528':colors[j];
    const points=curve.map((v,i)=>px(x[i])+','+py(v)).join(' ');
    parts.push('<polyline points="'+points+'" stroke="'+color+'" stroke-linejoin="round" stroke-width="'+(lines?1:1.6)+'"/>');
  }
  if(lines) {
    const max=Math.max(...lines.flat().map(p=>p.weight));
    assert.ok(max>0);
    parts.push('<g fill="#ac201b">');
    for(const [i,row] of lines.entries()) for(const {energy,weight} of row) {
      const r=fmt(2.7*Math.sqrt(Math.max(0,weight)/max));
      if(r) parts.push('<circle cx="'+px(x[i])+'" cy="'+py(energy)+'" r="'+r+'"/>');
    }
    parts.push('</g>');
  }
  return parts.join('\n')+'\n</svg>\n';
}

for(const {id} of calculations) {
  const {model,plan}=example_project(id,originals,model_api);
  validatePlan(plan);
  const run=specification(expandModel(model,model_api),model,plan);
  const {text}=call('run',{run});
  const data=JSON.parse(text);
  assert.equal(data.computed_order,plan.order);
  let plot;
  if(plan.excitation) {
    const {handle}=call('load',{text});
    try {plot=spectrum(data,plan,handle);}
    finally {call('release',{handle});}
  } else plot=series(data,plan);
  const file='studio/previews/'+id+'.svg';
  const content=svg(plot);
  if(process.argv.includes('--check')) assert.equal(content,await readFile(file,'utf8'),id);
  else await writeFile(file,content);
}
console.log(calculations.length+' calculation previews '+(process.argv.includes('--check')?'checked':'written'));

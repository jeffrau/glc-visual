import {openWorkerResult} from '../series/analysis.js';
import {interactiveFigure} from '../figure/figure.js';
import {el,tex,coord,decimal,operatorTex} from '../ui/math.js';
import {palettes} from '../series/colors.js';
import {validRange} from '../series/thermal.js';
import {samplePath} from './plan.js';

export const hasDispersion=({data})=>!!(data.bands?.length || data.hopping?.length);
const dot=(u,v)=>u.reduce((s,x,i)=>s+x*v[i],0);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const basis=[[1,0,0],[0,1,0],[0,0,1]];

// Cumulative physical distance between samples, including unequal segments
// and oblique reciprocal axes. Ignore a common reciprocal scale factor.
export function pathDistances(momenta,vectors=basis) {
  const [a,b,c]=basis.map((row,i)=>vectors[i]?[...vectors[i],0,0].slice(0,3):row);
  const reciprocal=[cross(b,c),cross(c,a),cross(a,b)];
  const scale=Math.abs(dot(a,reciprocal[0]))||1;
  const x=[0];
  for (let i=1;i<momenta.length;i++) {
    const diff=momenta[i].map((q,k)=>q-momenta[i-1][k]);
    const delta=basis.map((_,j)=>dot(diff,reciprocal.map(v=>v[j])));
    x.push(x[i-1]+Math.hypot(...delta)/scale);
  }
  return x;
}
export function nearest(x,value) {
  let lo=0,hi=x.length-1;
  while (hi-lo>1) {
    const mid=Math.floor((hi+lo)/2);
    if (x[mid]<value) lo=mid;else hi=mid;
  }
  return value-x[lo]<=x[hi]-value?lo:hi;
}
function label(k) {
  const text=String(k.label||'');
  if (/^[ΓΔA-Za-z][0-9]?[′']?$/.test(text)) return text
    .replace('Γ','\\Gamma').replace('Δ','\\Delta').replace('′',"'").replace(/\d/,'_{$&}');
  return coord(k.q);
}

export function dispersion({$,chart,entry,api,top,bottom,notice}) {
  const {data,record,run}=entry, saved=data.bands||[], plan=run?.studio?.plan;
  const worker=openWorkerResult(record);
  const tools=top.querySelector('.r-tools');
  tools.insertAdjacentHTML('beforeend','<label>Order <input data-result="order" type="number" min="0" step="1"></label>'+
    '<label><span data-result="argument"></span> <input data-result="coupling" type="number" step="any" value="1"></label>'+
    '<span role="status" class="hint" data-result="band-status"></span><button data-result="reset">Reset</button>'+
    '<button data-result="band-csv">CSV</button>');
  const order=$('order'),coupling=$('coupling'),status=$('band-status');
  order.max=order.value=data.computed_order;
  coupling.value=saved[0]?.lambda??1;
  tex('\\lambda',$('argument'));
  bottom.innerHTML='<section class="r-box"><div class="row"><h2>Momentum</h2><small>r.l.u.</small></div>'+
    '<div class="r-scroll"><div class="r-momentum"><button class="small" aria-label="Previous momentum">←</button>'+
    '<output data-result="momentum"></output><button class="small" aria-label="Next momentum">→</button></div>'+
    '<input type="range" data-result="seek" min="0" step="1" aria-label="Momentum index">'+
    '<div class="hint" data-result="path"></div></div></section>'+
    '<section class="r-box"><div class="row"><h2>Excitations</h2><small data-result="band-caption"></small></div>'+
    '<div class="r-scroll"><table data-result="energies"></table></div></section>';
  const seek=$('seek'),[prev,next]=bottom.querySelectorAll('button');
  let qs=run?.measurements?.find(m=>m.kind==='excitations')?.momenta || saved.map(s=>s.q);
  let path=plan?.path,steps=plan?.pathSteps;
  if (!qs.length || (qs.length===1 && !path)) {
    path=[{q:[0,0,0],label:'Γ'},{q:[.5,0,0]}];
    steps=80;qs=samplePath(path,steps);
  }
  const distances=pathDistances(qs,data.input.model?.lattice);
  const positions=path && steps && (path.length-1)*steps+1===qs.length ? samplePath(path,steps) : qs;
  const ticks=[];
  if (positions!==qs && path.length<=25) {
    path.forEach((k,i)=>ticks.push({value:distances[i*steps],label:'$'+label(k)+'$'}));
    $('path').append('Path ',tex(path.map(label).join('\\to ')));
  } else $('path').textContent='Stored momenta in the order used for the expansion.';
  const full=distances.at(-1)>0?[0,distances.at(-1)]:[-.5,.5];
  let bands=[],figure,token=0,point=Math.floor(qs.length/2),activeOrder,activeCoupling;
  const formats=['SVG','PDF','PNG','TIFF'];
  function enable(on) {
    for (const ctrl of ['reset','band-csv','seek',...formats.map(k=>'save-'+k)]) $(ctrl).disabled=!on;
    if (!on) prev.disabled=next.disabled=true;
  }
  function pick(i) {
    point=Math.max(0,Math.min(qs.length-1,i));
    prev.disabled=!point;
    next.disabled=point+1===qs.length;
    seek.value=point;
    if (!bands.length) return;
    const {energies,probes=[]}=bands[point];
    tex('\\mathbf q = '+coord(positions[point]),$('momentum'));
    const table=$('energies');
    table.replaceChildren();
    const heading=table.createTHead().insertRow();
    heading.append(el('th','Branch'),el('th','Energy'+(run?.studio?' (meV)':'')));
    for (const probe of probes) heading.append(tex('W_{'+operatorTex(probe.name)+'}',el('th')));
    const body=table.createTBody();
    energies.forEach((energy,index)=>{
      const row=body.insertRow();
      tex(String(index+1),row.insertCell());
      tex(decimal(energy),row.insertCell());
      for (const p of probes) tex(decimal(p.band_weights[index]),row.insertCell());
    });
    $('band-caption').textContent='Point '+(point+1)+' of '+qs.length;
    figure.setMarker(distances[point]);
  }
  seek.max=qs.length-1;
  seek.oninput=()=>pick(+seek.value);
  prev.onclick=()=>pick(point-1);next.onclick=()=>pick(point+1);
  function draw(xRange=full,field,yRange=null) {
    if (!xRange) xRange=full;
    if (!validRange(xRange) || (yRange && !validRange(yRange))) return;
    const traces=bands[0].energies.map((_,i)=>({
      id:String(i),source:{kind:'band-energy',branch:i},kind:bands.length>1?'line':'points',
      label:'$E_{'+(i+1)+'}$',style:{width:1.05,color:palettes.contrast[i%palettes.contrast.length],dash:'none'}
    }));
    const spec={schema:1,id:'dispersion',name:'Dispersion',size:{width:7,height:4.35,unit:'in'},
      style:{fontSize:11},panels:[{id:'a',x:{range:xRange,variable:'q',label:'',ticks:ticks.length?ticks:undefined},
        y:{range:yRange,label:run?.studio?'$E$ (meV)':'$E$'},traces,annotations:[],legend:{show:false}}]};
    if (!figure) {
      figure=interactiveFigure(chart,spec,{
        resolve:source=>({x:distances,y:bands.map(s=>s.energies[source.branch])}),
        onChange:draw,onMarker:x=>pick(nearest(distances,x)),onError:notice,
        readoutTex:x=>{
          const i=nearest(distances,x);
          return '\\mathbf q='+coord(positions[i])+'\\quad E='+bands[i].energies.slice(0,5).map(decimal).join(',\\,');
        }
      });
    } else figure.update(spec);
    pick(point);
  }
  async function evaluate() {
    const n=order.valueAsNumber,lambda=coupling.valueAsNumber;
    if (!Number.isInteger(n)||n<0||n>data.computed_order||!Number.isFinite(lambda)) {
      order.value=activeOrder??data.computed_order;coupling.value=activeCoupling??1;
      status.textContent='Choose an available order and finite coupling.';return;
    }
    const seq=++token;
    status.textContent='Evaluating dispersion…';enable(false);
    try {
      const cached=n===data.computed_order && saved.length===qs.length &&
        saved.every((p,i)=>p.lambda===lambda && p.q.every((x,j)=>x===(qs[i][j]??0)));
      const resolved=cached ? (data.dynamics?.momenta?.length===saved.length ? data.dynamics.momenta : saved)
        : await worker.request('spectrum',{momenta:qs,at:lambda,order:n});
      if (seq!==token) return;
      bands=resolved;
      activeOrder=n;activeCoupling=lambda;
      status.textContent=qs.length+' '+(qs.length===1?'momentum':'momenta');
      enable(true);draw();
    } catch(e) {
      if (seq!==token) return;
      status.textContent=e.message;
      if (bands.length) {
        enable(true);order.value=activeOrder;coupling.value=activeCoupling;pick(point);
      }
    }
  }
  order.onchange=coupling.onchange=evaluate;
  $('reset').onclick=()=>draw();
  $('band-csv').onclick=()=>{
    const clean=name=>String(name).replace(/[^a-zA-Z0-9_-]+/g,'_');
    const header=['h','k','l','lambda','order','branch','energy',...(bands[0].probes??[]).map(p=>'weight_'+clean(p.name))];
    const rows=bands.flatMap((p,i)=>p.energies.map((v,j)=>
      [...positions[i],activeCoupling,activeOrder,j+1,v,...(p.probes??[]).map(b=>b.band_weights[j])].join(',')));
    api.download('dispersion.csv',new Blob([header.join(',')+'\n'+rows.join('\n')+'\n'],{type:'text/csv'}));
  };
  for (const format of formats) $('save-'+format).onclick=async()=>{
    try {
      const image=await figure.export(format,300);
      api.download('dispersion.'+format.toLowerCase(),format==='SVG'?new Blob([image],{type:'image/svg+xml'}):image);
    } catch(e){notice(e);}
  };
  evaluate();
  return {destroy(){token++;figure?.destroy();worker.destroy();}};
}

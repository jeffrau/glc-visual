import {open_plot_export} from '../figure/plot-export.js';
import {vertical_range} from '../figure/ranges.js';
import {openWorkerResult} from '../series/analysis.js';
import {interactiveFigure} from '../figure/figure.js';
import {el,tex,coord,decimal,operatorTex} from '../ui/math.js';
import {palettes} from '../series/colors.js';
import {validRange} from '../series/thermal.js';
import {isSpectral} from '../compute/measurements.js';
import {norm,sub} from '../model/geometry.js';
import {cartesianMomenta,intensityData,neutronSpectrum,spectralLines} from './spectral-lines.js';
import {pathEditor,pathSamples} from './path-editor.js';

export const hasDispersion=({data})=>!!(data.bands?.length || data.hopping?.length);
const csvName=name=>String(name).replace(/[^a-zA-Z0-9_-]+/g,'_');
const neutronTex='I_\\perp(\\mathbf Q,\\omega)';
const neutronLabel='Unpolarized neutrons';
function cumulative(points) {
  const x=[0];
  for (let i=1;i<points.length;i++) x.push(x[i-1]+norm(sub(points[i],points[i-1])));
  return x;
}
export function pathDistances(momenta,vectors) {
  return cumulative(cartesianMomenta(momenta,vectors));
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
  let energyUnit=run?.studio?Units.energy:'';
  let factor=run?.studio?Units.e:1;
  const worker=openWorkerResult(record);
  const tools=top.querySelector('.r-tools');
  tools.insertAdjacentHTML('beforeend','<label>Order <input data-result="order" type="number" min="0" step="1"></label>'+
    '<label><span data-result="argument"></span> <input data-result="coupling" type="number" step="any" value="1"></label>'+
    '<button data-result="edit-path" aria-expanded="false">Edit path</button>'+
    '<span role="status" class="hint" data-result="band-status"></span><button data-result="reset">Reset</button>'+
    '<button data-result="band-csv">CSV</button>');
  const order=$('order'),coupling=$('coupling'),status=$('band-status');
  order.max=order.value=data.computed_order;
  coupling.value=saved[0]?.lambda??1;
  tex('\\lambda',$('argument'));
  tools.insertAdjacentHTML('afterend','<div class="r-modes" data-result="modes" hidden>'+
    '<div class="switch"><button data-result="lines">Dispersion</button>'+
    '<button data-result="structure">Dynamical structure factor</button></div>'+
    '<label>Probe <select data-result="channel" aria-label="Spectral probe"></select></label>'+
    '<label hidden><input data-result="form-factor" type="checkbox"> <span data-result="ion"></span></label>'+
    '<span data-result="weight-key" class="hint"></span></div>');
  bottom.innerHTML='<section class="r-box r-excitations"><div class="row">'+
    '<h2>Excitations</h2><div class="r-momentum"><button class="small" aria-label="Previous momentum">←</button>'+
    '<output data-result="momentum"></output><button class="small" aria-label="Next momentum">→</button></div>'+
    '<div class="hint" data-result="path"></div><small data-result="band-caption"></small></div>'+
    '<div class="r-scroll"><table data-result="energies"></table></div></section>';
  const [prev,next]=bottom.querySelectorAll('button');
  const channel=$('channel'),key=$('weight-key');
  let weighted=!!data.dynamics,intensity,view,neutron,lines,visible;
  const projected=()=>channel.value==='neutron';
  function showMode(useWeights) {
    weighted=useWeights;
    draw(view?.x,null,view?.y);
  }
  $('lines').onclick=()=>showMode(false);
  $('structure').onclick=()=>showMode(true);
  channel.onchange=()=>showMode(true);
  const model=run?.studio?.model??{cell:{dimension:data.input.model?.dimension??3}};
  const ion=entry.display_ion??model.ion;
  const correction=$('form-factor');
  const has_ion=!!ion&&Object.hasOwn(magnetic_ions,ion);
  if (has_ion) $('ion').textContent=ion_label(ion)+' form factor';
  const corrected=()=>has_ion&&correction.checked;
  correction.onchange=()=>{
    try {project_neutrons();} catch (error) {correction.checked=false;notice(error);return;}
    draw(view.x,null,view.y);
  };
  const stored=run?.measurements?.find(m=>m.kind==='excitations')?.momenta??saved.map(s=>s.q);
  const canEdit=!!data.hopping?.length;
  const custom=entry.project.settings?.paths?.[record.id];
  const initial=canEdit&&(custom??(plan?.path?.length?plan:null));
  let path,steps,positions,qs,cartesianQs,distances,full,ticks;
  function configure(options,samples) {
    path=options?.path;
    steps=options?.pathSteps;
    ({positions,qs}=samples);
    cartesianQs=cartesianMomenta(qs,data.input.model?.lattice);
    distances=cumulative(cartesianQs);
    ticks=[];
    $('path').replaceChildren();
    if (path && path.length<=25) {
      path.forEach((k,i)=>ticks.push({value:distances[i*steps],label:'$'+label(k)+'$'}));
      $('path').append('Path ',tex(path.map(label).join('\\to ')));
    } else $('path').textContent='Stored momenta in path order.';
    full=distances.at(-1)>0?[0,distances.at(-1)]:[-.5,.5];
    $('band-caption').dataset.count=qs.length;
  }
  if (initial) {
    try { configure(initial,pathSamples(initial,model.cell)); }
    catch { /* An older result can lack a valid path. Keep its stored samples. */ }
  }
  if (!qs && canEdit && stored.length<=1) {
    const direct={path:[{q:[0,0,0],label:'Γ'},{q:[.5,0,0],label:''}],pathSteps:80};
    configure(direct,pathSamples(direct,model.cell));
  }
  if (!qs) configure(null,{qs:stored,positions:stored});
  $('edit-path').hidden=!canEdit;
  if (canEdit) {
    const form=el('div','','r-path-editor');
    form.hidden=true;
    tools.after(form);
    pathEditor($('edit-path'),form,model,()=>path?{path,pathSteps:steps}:{
      path:positions.map(q=>({q:[...q,0,0].slice(0,3),label:''})),pathSteps:1
    },(options,samples)=>evaluate({options,samples}));
  }
  let source_bands=[],bands=[],figure,token=0,point=Math.floor(qs.length/2),activeOrder,activeCoupling;
  const formats=['SVG','PDF','PNG','TIFF'];
  const vertical=vertical_range($,limits=>draw(view.x,null,limits));
  function enable(on) {
    for (const ctrl of ['reset','form-factor','band-csv','edit-path','structure','lines','channel','save-weights',...formats.map(k=>'save-'+k)]) $(ctrl).disabled=!on;
    if (!on) prev.disabled=next.disabled=true;
  }
  function pick(i) {
    point=Math.max(0,Math.min(qs.length-1,i));
    prev.disabled=!point;
    next.disabled=point+1===qs.length;
    if (!bands.length) return;
    const sample=bands[point],{energies,probes=[]}=sample;
    const scattering=weighted&&projected();
    tex((scattering?'\\mathbf Q':'\\mathbf q')+' = '+coord(positions[point]),$('momentum'));
    const table=$('energies');
    table.replaceChildren();
    const heading=table.createTHead().insertRow();
    heading.append(el('th','Branch'),el('th','Energy'+(energyUnit?' ('+energyUnit+')':'')));
    const columns=weighted&&!scattering?visible:[];
    if (scattering) heading.append(tex('I_\\perp',el('th')));
    for (const k of columns) heading.append(tex('W_{'+operatorTex(probes[k].name)+'}',el('th')));
    const body=table.createTBody();
    const rows=weighted?lines[point]:energies.map((energy,i)=>({energy,bands:[i]}));
    const values=columns.map(k=>spectralLines(sample,k));
    for (const [j,{energy,bands:indices,weight}] of rows.entries()) {
      const row=body.insertRow();
      tex(indices.map(i=>i+1).join(',\\,'),row.insertCell());
      tex(decimal(energy),row.insertCell());
      if (scattering) {
        const value=row.insertCell();
        if (weight==null) value.textContent='—';
        else tex(decimal(weight),value);
      }
      for (const channelLines of values) tex(decimal(channelLines[j].weight),row.insertCell());
    }
    $('band-caption').textContent='Point '+(point+1)+' of '+qs.length+
      (scattering&&rows[0]?.weight==null?' · Intensity undefined at Q = 0':'');
    figure.setMarker(distances[point]);
  }
  prev.onclick=()=>pick(point-1);next.onclick=()=>pick(point+1);
  function draw(xRange=full,field,yRange=null) {
    if (!xRange) xRange=full;
    if (!validRange(xRange) || (yRange && !validRange(yRange))) return;
    if (!bands.length) return;
    view={x:xRange,y:yRange};
    const names=bands[0].probes?.map(p=>p.name)??[];
    $('modes').hidden=!names.length;
    if (!names.length) weighted=false;
    $('lines').setAttribute('aria-pressed',String(!weighted));
    $('structure').setAttribute('aria-pressed',String(weighted));
    const single=neutron&&channel.length===1;
    $('structure').textContent=single?neutronLabel:'Dynamical structure factor';
    channel.closest('label').hidden=!weighted||single;
    key.hidden=!weighted;
    correction.closest('label').hidden=!weighted||!projected()||!has_ion;
    $('save-weights').hidden=projected()?!neutron.coefficients:
      !visible.length||bands.some(p=>visible.some(k=>!p.probes[k].total_weight_series?.coefficients?.length));
    const symbol=projected()?neutronTex:weighted?'S_{'+operatorTex(names[+channel.value])+'}(\\mathbf q,\\omega)':'';
    if (weighted) {
      lines=projected()?neutron.lines:bands.map(p=>spectralLines(p,+channel.value));
      intensity=intensityData(lines,distances);
      key.replaceChildren(tex(symbol),projected()&&!corrected()?' · Unit magnetic form factor':'',
        intensity.max>0?' · Point area ∝ weight · max '+decimal(intensity.max):
        intensity.weights.every(w=>w==null)?' · Undefined at Q = 0':' · Zero weight on this path');
    }
    const traces=weighted?[{
      id:'intensity',source:{kind:'spectral-lines',probe:projected()?neutronLabel:names[+channel.value]},
      kind:'intensity',label:'One-particle intensity',style:{width:0,color:'#9e1b27',dash:'none'}
    }]:bands[0].energies.map((_,i)=>({
      id:String(i),source:{kind:'band-energy',branch:i},kind:bands.length>1?'line':'points',
      label:'$E_{'+(i+1)+'}$',style:{width:1.05,color:palettes.contrast[i%palettes.contrast.length],dash:'none'}
    }));
    const spec={schema:1,id:'dispersion',name:weighted?'One-particle dynamical structure factor':'Dispersion',size:{width:7,height:4.35,unit:'in'},
      style:{fontSize:11},panels:[{id:'a',x:{range:xRange,variable:'q',label:weighted?'$'+symbol+'$':'',ticks:ticks.length?ticks:undefined},
        y:{range:yRange,label:energyUnit?'$E$ ('+energyUnit+')':'$E$'},traces,annotations:[],legend:{show:false}}]};
    if (!figure) {
      figure=interactiveFigure(chart,spec,{
        on_bounds:g=>vertical(g,!!view.y),
        resolve:source=>source.kind==='spectral-lines'?intensity:({x:distances,y:bands.map(s=>s.energies[source.branch])}),
        onChange:draw,onMarker:x=>pick(nearest(distances,x)),stepMarker:step=>pick(point+step),onError:notice,
        readoutTex:x=>{
          const i=nearest(distances,x);
          if (weighted) {
            const q=(projected()?'\\mathbf Q':'\\mathbf q')+'='+coord(positions[i]);
            if (lines[i][0]?.weight==null) return q+'\\quad I_\\perp\\ \\text{undefined}';
            return q+(projected()?'\\quad I_\\perp=':'\\quad W=')+
              lines[i].slice(0,5).map(l=>decimal(l.weight)).join(',\\,');
          }
          return '\\mathbf q='+coord(positions[i])+'\\quad E='+bands[i].energies.slice(0,5).map(decimal).join(',\\,');
        }
      });
    } else figure.update(spec);
    pick(point);
  }
  function convert_bands() {
    bands=factor===1?source_bands:source_bands.map(p=>({...p,energies:p.energies.map(v=>v*factor)}));
    project_neutrons();
  }
  function project_neutrons() {
    neutron=neutronSpectrum(bands,data.input.dynamics?.probes,cartesianQs,corrected()?magnetic_ions[ion]:null);
  }
  function refresh_units() {
    const ratio=Units.e/factor;
    energyUnit=Units.energy;
    factor=Units.e;
    if (!source_bands.length || ratio===1) return;
    convert_bands();
    figure.clearViews();
    draw(view.x,null,view.y?.map(v=>v*ratio));
  }
  async function evaluate(next) {
    const n=order.valueAsNumber,lambda=coupling.valueAsNumber;
    if (!Number.isInteger(n)||n<0||n>data.computed_order||!Number.isFinite(lambda)) {
      order.value=activeOrder??data.computed_order;coupling.value=activeCoupling??1;
      status.textContent='Choose an available order and finite coupling.';return;
    }
    const seq=++token;
    status.textContent='Evaluating dispersion…';enable(false);
    try {
      const momenta=next?.samples.qs??qs;
      const cached=n===data.computed_order && saved.length===momenta.length &&
        saved.every((p,i)=>p.lambda===lambda && p.q.every((x,j)=>x===(momenta[i][j]??0)));
      const resolved=cached ? (data.dynamics?.momenta?.length===saved.length ? data.dynamics.momenta : saved)
        : await worker.request('spectrum',{momenta,at:lambda,order:n});
      if (seq!==token) return;
      if (next) {
        figure?.clearViews();
        configure(next.options,next.samples);
        point=Math.floor(qs.length/2);
        const settings=entry.project.settings;
        settings.paths={...settings.paths,[record.id]:next.options};
        api.savePath(entry,next.options).catch(notice);
      }
      source_bands=resolved;
      convert_bands();
      const probes=bands[0].probes??[];
      const chosen=channel.value;
      // Keep automatically generated tensor components out of the UI.
      // Older manual three-component runs retain their individual probes.
      const explicit=neutron&&plan?.neutron?plan.probes.filter(p=>isSpectral(plan,p)).map(p=>p.name):null;
      visible=probes.flatMap((p,i)=>!explicit||explicit.includes(p.name)?[i]:[]);
      channel.replaceChildren(...visible.map(i=>new Option(probes[i].name,i)));
      if (neutron) channel.prepend(new Option(neutronLabel,'neutron'));
      channel.value=[...channel.options].some(o=>o.value===chosen)?chosen:channel.options[0]?.value??'';
      if ((next||activeOrder==null)&&projected()&&neutron.lines[point][0]?.weight==null) {
        // Start on a defined intensity when the middle waypoint is Γ.
        const first=neutron.lines.findIndex(sample=>sample[0]?.weight!=null);
        if (first>=0) point=first;
      }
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
  order.onchange=coupling.onchange=()=>evaluate();
  $('reset').onclick=()=>draw();
  function csv(name,header,rows) {
    api.download(name+'.csv',new Blob([[header,...rows].map(row=>row.join(',')).join('\n')+'\n'],{type:'text/csv'}));
  }
  const neutron_column=()=>corrected()?'weight_unpolarized_'+ion:'weight_unpolarized';
  $('save-weights').onclick=()=>{
    const header=['h','k','l','order'];
    if (projected()) {
      csv('neutron-coefficients',[...header,neutron_column()],
        neutron.coefficients.flatMap((c,i)=>c.map((w,n)=>[...positions[i],n,w])));
    } else {
      csv('weight-coefficients',[...header,...visible.map(k=>'weight_'+(k+1)+'_'+csvName(bands[0].probes[k].name))],
        bands.flatMap(({probes},i)=>probes[visible[0]].total_weight_series.coefficients.map((_,n)=>
          [...positions[i],n,...visible.map(k=>probes[k].total_weight_series.coefficients[n])])));
    }
  };
  $('band-csv').onclick=()=>{
    const header=['h','k','l','lambda','order','branch',energyUnit&&energyUnit!=='meV'?'energy_'+Units.eCSV:'energy'];
    if (weighted&&projected()) {
      csv('neutron',[...header,neutron_column()],lines.flatMap((sample,i)=>sample.map(l=>
        [...positions[i],activeCoupling,activeOrder,l.bands.map(k=>k+1).join('+'),l.energy,l.weight])));
    } else {
      csv('dispersion',[...header,...visible.map(k=>'weight_'+csvName(bands[0].probes[k].name))],
        bands.flatMap((p,i)=>p.energies.map((v,j)=>
          [...positions[i],activeCoupling,activeOrder,j+1,v,...visible.map(k=>p.probes[k].band_weights[j])])));
    }
  };
  for (const format of formats) $('save-'+format).onclick=()=>
    open_plot_export({figure,format,name:'dispersion',download:api.download,notice,dpi:300});
  evaluate();
  return {refresh_units,destroy(){token++;figure?.destroy();worker.destroy();}};
}

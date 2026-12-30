import {isActive,isSpectral,canUseMatrices,compatible,formula,makeOperator,pairKey,pairs,types} from '../compute/measurements.js';
import {coord,operatorTex,scalar} from '../ui/math.js';
import {esc,math,row,hint,section,count,eq,basis} from './calculation-fields.js';

const axis=i=>[0,1,2].map(j=>+(i===j));
const xyz='xyz';
const tensor=diagonal=>diagonal.map((x,i)=>axis(i).map(y=>x*y));
const selectedIndex=p=>Math.max(0,Math.min(p.probes.length-1,p.selected||0));
export const currentProbe=p=>p.probes[selectedIndex(p)];
export function selection(p,m) {
  const op=currentProbe(p)?.operator;
  if (!op || !compatible(op,m)) return {sites:[],bonds:[]};
  if (op.kind.startsWith('bond')) return {bonds:op.bonds||m.bonds.map(b=>b.id),sites:[]};
  const sites=m.sites.flatMap((s,i)=>(op.weights?.[s.id]??1)!==0?[i]:[]);
  return {sites:op.kind==='onsite'?[Math.min(p.site||0,sites.length-1)]:sites,bonds:[]};
}

function projection({num,button,select},probe,m,rename) {
  const op=probe.operator;
  const component=op.direction.findIndex((v,i)=>v===1&&op.direction.every((x,j)=>i===j||x===0));
  const custom=probe.customDirection||component<0;
  const along=xyz.split('').map((name,i)=>button(math(name),()=>{
    op.direction=axis(i);delete probe.customDirection;rename();
  },'','Along '+name,'aria-pressed="'+(!custom&&component===i)+'"')).join('')+
    button('Custom',()=>probe.customDirection=true,'','Custom direction','aria-pressed="'+custom+'"');
  const options=[['uniform','All sites'],['custom','Site weights']];
  if (m.sites.length>1) options.push(['alt','Alternating signs']);
  m.sites.forEach((s,i)=>options.push(['site'+i,'Only '+basis(s)]));
  let html=row('Direction','<div class="switch">'+along+'</div>');
  if (custom) html+='<div class="vector"><b>'+math('\\mathbf u')+'</b>'+
    op.direction.map((v,i)=>num('Direction '+xyz[i],v,x=>{op.direction[i]=x;rename();})).join('')+'</div>'+
    hint('Use a unit vector for a direction. Its length scales the operator.');
  if (op.kind==='moment') html+=eq('\\boldsymbol\\mu_i=\\mu_{\\mathrm B}\\,\\mathsf g_i\\mathbf S_i');
  html+=row('Sites',select('Site selection',options,op.weights?'custom':'uniform',mode=>{
    if (mode==='uniform') delete op.weights;
    else op.weights=Object.fromEntries(m.sites.map(({id},i)=>
      [id,mode==='custom'?1:mode==='alt'?(i%2?-1:1):Number(mode==='site'+i)]));
  }));
  if (op.weights) html+='<div class="calc-weights">'+m.sites.map(s=>row(esc(basis(s)),num('Weight '+basis(s),
    op.weights[s.id],v=>op.weights[s.id]=v))).join('')+'</div>';
  return html;
}

function bondMeasurement({check,num,select,button},op,m) {
  let html='';
  if (op.kind==='bond') {
    const matrix=Array.isArray(op.tensor);
    html+=row('Correlation',select('Correlation tensor',
      [['dot','Dot product'],['zz','Longitudinal (zz)'],['matrix','Custom matrix']],matrix?'matrix':'dot',choice=>{
        op.tensor=choice==='dot'?1:tensor(choice==='zz'?[0,0,1]:[1,1,1]);
      }));
    if (matrix) html+='<div class="tensor-view matrix">'+op.tensor.map((r,i)=>r.map((v,j)=>num(
      'A '+xyz[i]+xyz[j],v,value=>r[j]=value)).join('')).join('')+'</div>'+
      hint('Use the stored direction of each selected bond.');
  } else html=hint('Use the exchange tensor on each bond, including its orientation.');
  const names=new Map(m.sites.map(s=>[s.id,esc(basis(s))]));
  const all=m.bonds.map(b=>b.id);
  html+=check('All model bonds',!op.bonds,on=>{if (on) delete op.bonds;else op.bonds=all;});
  if (op.bonds) {
    const groups=new Set(m.bonds.map(b=>b.name).filter(Boolean));
    html+='<div class="inline calc-chips">'+button('None',()=>op.bonds=[],'small')+[...groups].map(name=>
      button(esc(name),()=>op.bonds=m.bonds.filter(b=>b.name===name).map(b=>b.id),'small','Select '+name)).join('')+
      '</div><div class="calc-bonds">'+m.bonds.map(b=>
        check(names.get(b.a)+' '+math('\\to')+' '+names.get(b.b)+' '+math(coord(b.shift))+
          ' <small>'+esc(b.name||'')+'</small>',op.bonds.includes(b.id),on=>{
            if (on) op.bonds.push(b.id);
            else op.bonds=op.bonds.filter(id=>id!==b.id);
          })).join('')+'</div>';
  }
  return html;
}

function onsite({num,select},p,op,m) {
  const site=Math.min(p.site||0,m.sites.length-1),a=op.matrices[site];
  let html=row('Basis site',select('Matrix site',m.sites.map((s,i)=>[i,basis(s)]),site,v=>p.site=Number(v)))+
    hint('Edit the upper triangle. Rows follow descending '+math('m_z')+'.')+
    '<div class="calc-onsite"><div class="muted">'+
    ['m,m^\\prime','\\operatorname{Re} A','\\operatorname{Im} A'].map(x=>'<span>'+math(x)+'</span>').join('')+'</div>';
  const spin=(a.length-1)/2;
  for (let i=0;i<a.length;i++) for (let j=i;j<a.length;j++) {
    const [re,im]=Array.isArray(a[i][j])?a[i][j]:[a[i][j],0];
    function set(r,v) {
      a[i][j]=v?[r,v]:r;
      a[j][i]=v?[r,-v]:r;
    }
    const label='Entry '+(i+1)+' '+(j+1);
    html+='<div><span>'+math(scalar(spin-i)+',\\,'+scalar(spin-j))+'</span>'+
      num(label+' real',re,r=>set(r,im))+(i===j?math('0'):num(label+' imaginary',im,v=>set(re,v)))+'</div>';
  }
  return html+'</div>';
}

function removeProbe(p,i) {
  for (const key of ['mean','field']) if (p[key]===p.probes[i].name) p[key]='';
  p.pairs=p.pairs.flatMap(key=>{
    const [a,b]=key.split('/').map(Number);
    return [a,b].includes(i)?[]:[pairKey(a-Number(a>i),b-Number(b>i))];
  });
  p.probes.splice(i,1);
  p.selected=Math.max(i-1,0);
  if (!p.probes.length) p.covariance=false;
  if (!p.probes.some(q=>isSpectral(p,q))) p.dsf=false;
  p.site=0;
}

function operatorEditor(ui,p,m,i,action) {
  const {select,text,button,tool}=ui;
  const probe=p.probes[i],op=probe.operator;
  const remap=name=>{for (const key of ['mean','field']) if (p[key]===probe.name) p[key]=name;};
  function rename() {
    if (!probe.autoName) return;
    const {direction,kind}=probe.operator;
    const axis=direction?.findIndex((x,i)=>x===1&&direction.every((v,j)=>j===i||v===0))??-1;
    const stem={spin:'m',moment:'M',bond:'B',bond_energy:'E',onsite:'A'}[kind]+(axis<0?'':xyz[axis]);
    let name=stem;
    for (let n=1;p.probes.some(other=>probe!==other&&other.name===name);n++) name=stem+n;
    remap(name);
    probe.name=name;
  }
  let body=row('Name',text('Operator name',probe.name,name=>{
    if (!name || p.probes.some(other=>probe!==other&&name===other.name)) throw Error('Give each operator a distinct name.');
    remap(name);
    probe.name=name;
    delete probe.autoName;
  }))+row('Type',select('Operator type',operatorTypes(m),op.kind,type=>{
    probe.operator=makeOperator(type,m);delete probe.customDirection;p.site=0;rename();
  }));
  if (!compatible(op,m)) {
    body+=hint('The selection no longer matches this model.');
    if (op.kind!=='onsite'||canUseMatrices(m)) body+=button('Reset operator',()=>probe.operator=makeOperator(op.kind,m),'small');
  } else if (op.direction) body+=projection(ui,probe,m,rename);
  else if (op.kind==='onsite') body+=onsite(ui,p,op,m);
  else body+=bondMeasurement(ui,op,m);
  return section('Edit '+math(operatorTex(probe.name)),body,action??tool('trash','Remove operator',()=>removeProbe(p,i)));
}

function operatorTypes(m) {
  return Object.entries(types).map(([kind,title])=>[kind,title,
    kind==='onsite'?!canUseMatrices(m):(kind.startsWith('bond')&&!m.bonds.length)]);
}

export function momenta(ui,p,studio,path) {
  const {button,tool,num,text}=ui;
  const points=path?p.path:p.momenta;
  let markers=[];
  try {
    markers=Zone.geometry(studio).points.map(({row})=>row);
  } catch { /* A manual path is still valid without suggested points. */ }
  const add=(label,q)=>points.push(path?{label,q}:q);
  const axes='hkl'.slice(0,studio.cell.dimension).split('');
  let html='<div class="zone-points">'+markers.map(([label,...q])=>button(esc(label),()=>add(label,q),
    'small','Append '+label+' ('+q.map(Model.format).join(', ')+')')).join('')+'</div>';
  const line=(grip,cols)=>'<div class="path-row calc-momentum'+(grip?'':' muted')+'" style="--coords:'+axes.length+'">'+
    (grip||'<span></span>')+cols+'</div>';
  if (points.length) html+=line('','<small>'+(path?'Label':'')+'</small>'+axes.map(a=>'<small>'+math(a)+'</small>').join(''));
  points.forEach((pt,i)=>{
    const q=path?pt.q:pt;
    const grip='<button type="button" class="path-grip" aria-label="Reorder point '+(i+1)+
      '" title="Drag or use the up and down arrow keys">'+icon('grip')+'</button>';
    html+=line(grip,(path?text('Label '+(i+1),pt.label,v=>pt.label=v):'<span>'+math('\\mathbf q_{'+(i+1)+'}')+'</span>')+
      axes.map((a,j)=>num('Point '+(i+1)+' '+a,q[j],v=>q[j]=v)).join('')+
      tool('trash','Remove point '+(i+1),()=>points.splice(i,1)));
  });
  html+='<div class="row">'+button(icon('plus')+'Add point',()=>add('',[0,0,0]),'action')+
    (path&&points.length>1?'<small>'+count((points.length-1)*p.pathSteps+1,'sample')+'</small>':'')+'</div>';
  if (path&&points.length>1) html+=row('Intervals per segment',num('Intervals per segment',p.pathSteps,
    v=>p.pathSteps=v,{integer:true,min:1}));
  return section((path?'Momentum path':'Momenta')+' <small>(r.l.u.)</small>',html,
    points.length?button('Clear all',()=>points.splice(0),'small'):'');
}

// Adapted from Swim Studio's path controls. Arrow keys move the same row
// as a pointer drag, including its label and all three hkl components.
export function bindPointOrder(panel,current,save) {
  function move(from,to) {
    const p=current();
    if (!p) return;
    const points=p.kind==='high_temperature'?p.momenta:p.path;
    if (from===to||from<0||from>=points.length||to<0||to>=points.length) return;
    points.splice(to,0,points.splice(from,1)[0]);
    save();
    panel.querySelectorAll('.calc-momentum .path-grip')[to]?.focus();
  }
  function grips() {return [...panel.querySelectorAll('.calc-momentum .path-grip')];}
  panel.addEventListener('keydown',event=>{
    if (!event.target.closest('.path-grip')||!['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const i=grips().indexOf(event.target.closest('.path-grip'));
    move(i,i+(event.key==='ArrowUp'?-1:1));
  });
  panel.addEventListener('pointerdown',event=>{
    const grip=event.target.closest('.calc-momentum .path-grip');
    if (!grip||event.button||!event.isPrimary||!current()) return;
    const buttons=grips(),from=buttons.indexOf(grip),rows=buttons.map(b=>b.parentElement);
    let to=from;
    grip.setPointerCapture(event.pointerId);
    grip.onpointermove=e=>{
      if (e.pointerId!==event.pointerId) return;
      rows[to].classList.remove('drop-before','drop-after');
      to=rows.findIndex(r=>e.clientY<r.getBoundingClientRect().bottom);
      if (to<0) to=rows.length-1;
      rows[from].classList.toggle('drag-path',to!==from);
      if (to!==from) {
        rows[to].classList.add(to<from?'drop-before':'drop-after');
        rows[to].scrollIntoView({block:'nearest'});
      }
    };
    grip.onlostpointercapture=grip.onpointerup=grip.onpointercancel=e=>{
      if (e.pointerId!==event.pointerId) return;
      rows[from].classList.remove('drag-path');
      rows[to].classList.remove('drop-before','drop-after');
      grip.onlostpointercapture=grip.onpointerup=grip.onpointercancel=grip.onpointermove=null;
      if (e.type==='pointerup') move(from,to);
    };
  });
}

// Each row requests an output. Its operator is edited here, and can be shared
// with another output without adding an unrelated measurement to the run.
function referenceMeasurements(ui,p,m,state) {
  const {button,tool}=ui;
  const names={mean:'Expectation value',field:'Static response',spectral:'Spectral weight'};
  const actions={mean:'Add expectation',field:'Add static response',spectral:p.dsf||p.neutron?'Add spectral probe':'Add dynamical structure factor'};
  const weights=()=>p.probes.filter(probe=>isSpectral(p,probe));
  const editing=role=>state.editing===role;
  const shift=p.kind==='ising'&&[p.auxiliary_field].flat().some(Boolean);
  const close=()=>{state.editing=null;state.adding=false;};
  function select(role,probe) {
    if (role==='spectral') {
      if (!p.dsf) for (const other of p.probes) other.spectral=false;
      probe.spectral=true;
      p.dsf=p.excitation=true;
    } else p[role]=probe.name;
    p.selected=p.probes.indexOf(probe);
    p.site=0;
    state.adding=false;
    state.editing=role;
  }
  function detach(role,probe) {
    if (role==='spectral') {
      probe.spectral=false;
      p.dsf=!!weights().length;
    } else p[role]='';
    if (probe.referenceOnly && !isActive(p,probe)) removeProbe(p,p.probes.indexOf(probe));
    close();
  }
  function attach(role,kind) {
    const stem={spin:'m',moment:'M',bond:'B',bond_energy:'E',onsite:'A'}[kind];
    let n=1;
    while (p.probes.some(item=>item.name===stem+n)) n++;
    const probe={name:stem+n,operator:makeOperator(kind,m),referenceOnly:true,spectral:false,autoName:true};
    p.probes.push(probe);
    select(role,probe);
  }
  function add(role,source) {
    const disabled=shift&&role!=='mean';
    const open=state.adding===role;
    let html=button(icon('plus')+'<span>'+actions[role]+'</span>'+math(source),()=>{
      close();if(!open) state.adding=role;
    },'line-item calc-output',actions[role],disabled?'disabled':'aria-expanded="'+open+'"');
    if (!open) return html;
    const existing=p.probes.filter(probe=>role!=='spectral'||!isSpectral(p,probe));
    return html+'<div class="calc-add">'+
      '<div class="row"><strong>'+names[role]+'</strong>'+button('Cancel',close,'small')+'</div>'+
      operatorChoices(ui,m,kind=>attach(role,kind))+
      (existing.length?hint('Use an existing operator')+existing.map(probe=>
        button('<span class="calc-formula">'+math(formula(probe))+'</span>'+icon('right'),
          ()=>select(role,probe),'line-item','Use '+probe.name)).join(''):'')+'</div>';
  }
  function output(role,probe) {
    if (!probe) return add(role,role==='mean'?'\\langle A\\rangle':'\\chi_A');
    const active=editing(role)&&currentProbe(p)===probe;
    const a=operatorTex(probe.name);
    const expression={mean:'\\langle '+a+'\\rangle',field:'\\chi_{'+a+'}',spectral:'S_{'+a+'}(\\mathbf q,\\omega)'}[role];
    let html='<div class="row calc-assignment">'+
      button('<span>'+names[role]+'</span>'+math(expression)+icon('right'),()=>{
        if (active) close(); else select(role,probe);
      },'line-item calc-output','Edit '+names[role]+' '+probe.name,'aria-expanded="'+active+'"')+
      tool('trash','Remove '+names[role]+' '+probe.name,()=>detach(role,probe))+'</div>';
    if (active) {
      const shared=[p.mean===probe.name,p.field===probe.name,isSpectral(p,probe)].filter(Boolean).length>1;
      html+=eq(formula(probe))+(shared?hint('Edits apply to every measurement using '+math(a)+'.'):'')+
        operatorEditor(ui,p,m,p.probes.indexOf(probe),button('Done',close,'small'));
    }
    return html;
  }
  const byName=key=>p.probes.find(probe=>probe.name===p[key]);
  const ground=row('Ground-state energy',math('E_0')+'<small>Included</small>')+
    output('mean',byName('mean'))+output('field',byName('field'))+
    (shift?hint('Set the auxiliary field to zero to add static response or spectral weights.'):
      hint('Static response measures '+math('\\chi_A=-\\partial_h^2 E_0\\vert_{h=0}')+' for '+math('H-hA')+'.'));
  const dynamics=p.dsf||p.neutron;
  const dispersion=p.excitation||dynamics;
  const intensity=math('I_\\perp(\\mathbf Q,\\omega)');
  const neutron=p.neutron?
    '<div class="row calc-assignment"><span>Unpolarized neutrons</span>'+intensity+
      tool('trash','Remove unpolarized neutron scattering',()=>{p.neutron=false;close();})+'</div>'+
      hint('All sites, with the model’s '+math('\\mathsf g')+' tensors and unit magnetic form factor. Only moments perpendicular to '+math('\\mathbf Q')+' contribute.'):
    button(icon('plus')+'<span>Add unpolarized neutron scattering</span>'+intensity,()=>{
      p.neutron=true;close();
    },'line-item calc-output','Add unpolarized neutron scattering',shift?'disabled':'');
  const energies=dispersion?
    '<div class="row calc-assignment"><span>Dispersion</span>'+math('E_\\nu(\\mathbf q)')+
      tool('trash','Remove dispersion',()=>{p.excitation=false;close();},dynamics)+'</div>':
    button(icon('plus')+'<span>Add dispersion</span>'+math('E_\\nu(\\mathbf q)'),()=>{
      p.excitation=true;close();
    },'line-item calc-output','Add dispersion');
  return section('Ground state',ground)+section('One-particle spectrum',energies+neutron+
    weights().map(probe=>output('spectral',probe)).join('')+add('spectral','S_{A}(\\mathbf q,\\omega)')+
    (p.neutron?'':hint(p.dsf?'Remove the spectral probes before removing dispersion.':
      'Choose unpolarized neutrons for magnetic scattering or define an individual probe. Both include dispersion.'))+
    hint('Choose or change the momentum path in Results using the saved hopping series.'));
}

function operatorChoices(ui,m,add) {
  return operatorTypes(m).map(([kind,title,disabled])=>
    ui.button('<span>'+title+'</span>'+math(({spin:'\\mathbf u\\cdot\\mathbf S_i',
      moment:'\\mathbf u\\cdot\\boldsymbol\\mu_i',bond:'\\mathbf S_i^{\\mathsf T} A \\mathbf S_j',
      bond_energy:'\\mathbf S_i^{\\mathsf T} J_{ij}\\mathbf S_j',onsite:'A_i=A_i^\\dagger'})[kind]),
      ()=>add(kind),'line-item','Add '+title,disabled?'disabled':'')).join('')+
    (!canUseMatrices(m)?hint('On-site matrices require quantum sites of dimension at most 32.'):'');
}

export function measurements(ui,p,m,studio,state) {
  if (p.kind!=='high_temperature') return referenceMeasurements(ui,p,m,state);
  const {button,select,num,check}=ui,probes=p.probes,idx=selectedIndex(p);
  let summary='';
  summary+=row('Susceptibility',select('Susceptibility',
    [['all','All pairs'],['diagonal','Diagonal only'],['selected','Choose pairs'],['none','Means only']],
    p.response,value=>p.response=value));
  if (p.response==='selected') summary+='<div class="calc-pairs">'+pairs(probes).map(([i,j])=>{
    const id=pairKey(i,j);
    return check(math('\\chi_{'+operatorTex(probes[i].name)+','+operatorTex(probes[j].name)+'}'),
      p.pairs.includes(id),on=>p.pairs=on?[...p.pairs,id]:p.pairs.filter(x=>x!==id),
      'Response '+probes[i].name+' '+probes[j].name);
  }).join('')+'</div>';
  if ((probes.length===1&&p.response==='all')||p.field_order!==2)
    summary+=row('Field derivative order',num('Field derivative order',p.field_order,v=>p.field_order=v,{min:2,integer:true}));
  summary+=check('Equal-time covariances',p.covariance,on=>p.covariance=on);

  function add(opKind) {
    const stem={spin:'S',moment:'M',bond:'B',bond_energy:'E',onsite:'A'}[opKind];
    let i=1;
    while (probes.some(other=>other.name===stem+i)) i++;
    const name=stem+i;
    p.selected=probes.length;p.site=0;
    probes.push({name,operator:makeOperator(opKind,m)});
    state.adding=false;
  }

  let list=probes.map((probe,i)=>button('<span>'+types[probe.operator.kind]+'</span><span class="calc-formula">'+
    math(formula(probe))+'</span>'+icon('right'),()=>{p.selected=i;p.site=0;state.adding=false;},
    'line-item calc-probe','Edit '+probe.name,'aria-pressed="'+(i===idx&&!state.adding)+'"')).join('');
  if (state.adding) list+='<div class="calc-add">'+operatorChoices(ui,m,add)+'</div>';
  else if (!probes.length) list=hint('Add an operator to request a mean or response.');
  const controls=button(state.adding?'Cancel':icon('plus')+'Add operator',()=>state.adding=!state.adding,'action');
  const path=p.covariance?momenta(ui,p,studio,false):'';
  return section('Thermal response',summary)+path+
    section('Operators',list,controls)+
    (probes.length&&!state.adding?operatorEditor(ui,p,m,idx):'');
}

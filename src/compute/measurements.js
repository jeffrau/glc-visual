import { matrix } from '../model/lattices.js';
import { $, el, tex, coord, scalar, operatorTex as opName } from '../ui/math.js';
import { button, check, number, row, select, vector } from '../ui/fields.js';

const types = {
  spin:'Spin projection', moment:'Magnetic moment', bond:'Bond correlation',
  bond_energy:'Bond energy', onsite:'On-site matrix'
};
const axis = i => [0,1,2].map(j=>Number(i===j));
const dimension = site => {
  const [a,b=1]=site.spin.split('/').map(Number);
  return 2*a/b+1;
};
const canUseMatrices = model => model.sites.length && model.sites.every(s=>s.kind==='spin' && dimension(s)<=32);
const siteName = i=>'s_{'+(i+1)+'}';
const pairKey = (i,j)=>[Math.min(i,j),Math.max(i,j)].join('/');
const pairs = probes=>probes.flatMap((_,i)=>probes.slice(i).map((_,j)=>[i,i+j]));
const basis = m=>m.sites.map(s=>s.id);
const sameKeys=(a,b)=>a.length===b.length && b.every(k=>a.includes(k));

function makeOperator(kind,model) {
  if (kind==='bond') return {kind,tensor:1};
  if (kind==='bond_energy') return {kind};
  if (kind==='onsite') {
    const matrices=model.sites.map(s=>{
      const d=dimension(s);
      return Array.from({length:d},(_,i)=>Array.from({length:d},(_,j)=>i===j?(d-1)/2-i:0));
    });
    return {kind,matrices};
  }
  return {kind,direction:axis(2)};
}

export function initialMeasurements() {
  return {
    probes:[{name:'mz',operator:makeOperator('spin')}], response:'all', pairs:new Set(),
    covariance:false, momenta:[[0,0,0]], excitation:false, dsf:false, mean:'', field:''
  };
}

export function restoreMeasurements(items,thermal) {
  const state=initialMeasurements();
  const probes=new Map(), selected=[];
  for (const item of items) {
    if (item.kind==='observable'||item.kind==='expectation') {
      probes.set(item.name,item.operator);
      if (!thermal) state.mean=item.name;
    } else if (item.kind==='susceptibility') selected.push(item);
    else if (item.kind==='static_response') {
      state.field=item.name||'source';
      probes.set(state.field,item.operator);
    } else if (item.kind==='covariances') {
      state.covariance=true;
      if (item.momenta?.length) state.momenta=item.momenta;
    } else if (item.kind==='excitations') state.excitation=true;
    else if (item.kind==='dynamical_structure_factor') {
      state.dsf=true;
      for (const [name,op] of Object.entries(item.probes)) probes.set(name,op);
    }
  }
  state.probes=Array.from(probes,([name,operator])=>({name,operator}));
  if (thermal && items.some(q=>q.kind==='expectation')) {
    const names=[...probes.keys()];
    const full=items.filter(q=>q.kind==='observable').map(q=>q.name);
    for (const [i,j] of pairs(state.probes)) if (full.includes(names[i]) && full.includes(names[j]))
      state.pairs.add(pairKey(i,j));
    for (const q of selected) state.pairs.add(pairKey(names.indexOf(q.first),names.indexOf(q.second||q.first)));
    state.response=state.pairs.size?'selected':'none';
  }
  return state;
}

function compatible(op,m) {
  if (op.weights && !sameKeys(Object.keys(op.weights),basis(m))) return false;
  if (op.bonds && !op.bonds.every(id=>m.bonds.some(b=>b.id===id))) return false;
  if (op.kind==='onsite') return canUseMatrices(m) && op.matrices.length===m.sites.length &&
    op.matrices.every((a,i)=>a.length===dimension(m.sites[i]));
  return true;
}

export function requests(state,m,exp) {
  const {probes,response,covariance,excitation,dsf}=state;
  const thermal=exp.kind==='high_temperature', items=[];
  const entries=probes.filter(p=>thermal || dsf || state.mean===p.name || state.field===p.name);
  if (new Set(entries.map(p=>p.name)).size!==entries.length) throw new Error('Give each operator a distinct name.');
  for (const {name,operator:op} of entries) {
    if (!name.trim()) throw new Error('Name each operator in Measure.');
    if (!compatible(op,m)) throw new Error('Reset '+name+' in Measure to match the edited model.');
    if (op.direction && !op.direction.some(Boolean)) throw new Error('Enter a non-zero direction for '+name+'.');
    if (op.weights && !Object.values(op.weights).some(Boolean)) throw new Error('Set a non-zero site weight for '+name+'.');
    if (op.kind.startsWith('bond') && !(op.bonds||m.bonds).length) throw new Error('Choose bonds for '+name+'.');
  }
  if (thermal) {
    if (exp.field_order!==2 && (probes.length!==1 || response!=='all'))
      throw new Error('For selective or multiple thermal sources use source field order 2.');
    for (const {name,operator} of probes)
      items.push({kind:response==='all'?'observable':'expectation',name,operator});
    if (response==='selected'||response==='diagonal') {
      for (const [i,j] of pairs(probes)) if (response==='diagonal'?i===j:state.pairs.has(pairKey(i,j)))
        items.push({kind:'susceptibility',first:probes[i].name,second:probes[j].name});
    }
    if (covariance) {
      if (!probes.length) throw new Error('Add an operator to measure covariances.');
      items.push({kind:'covariances',momenta:state.momenta});
    }
  } else {
    for (const {name,operator} of entries) {
      if (state.mean===name) items.push({kind:'observable',name,operator});
      if (state.field===name) items.push({kind:'static_response',name,operator});
    }
    if (excitation||dsf) items.push(exp.kind==='local_product'
      ? {kind:'excitations',levels:'lowest_multiplet'} : {kind:'excitations'});
    if (dsf) {
      if (!probes.length) throw new Error('Add a probe to measure the dynamical structure factor.');
      items.push({kind:'dynamical_structure_factor',probes:Object.fromEntries(probes.map(p=>[p.name,p.operator]))});
    }
  }
  return items;
}

function formula({name,operator:op}) {
  const lhs=opName(name)+'=';
  if (op.direction) {
    const kind=op.kind==='moment'?'\\boldsymbol\\mu':'\\mathbf S';
    const index=op.direction.findIndex((v,i)=>v===1&&op.direction.every((x,j)=>j===i||!x));
    const sum='\\sum_i '+(op.weights?'w_i\\,':'');
    return lhs+sum+(index>=0?kind+'_i^{'+ 'xyz'[index]+'}':coord(op.direction)+'\\cdot '+kind+'_i');
  }
  if (op.kind==='onsite') return lhs+'\\sum_i A_i';
  const pair='\\sum_{(i,j)\\in B} ';
  if (op.kind==='bond' && op.tensor===1) return lhs+pair+'\\mathbf S_i\\cdot\\mathbf S_j';
  return lhs+pair+'\\mathbf S_i^{\\mathsf T}'+(op.kind==='bond'?'\\mathsf A':'\\mathsf J_{ij}')+'\\mathbf S_j';
}

function projection(form,op,model,refresh) {
  const direction=row('Direction');
  for (let i=0;i<3;i++) {
    const b=button('',()=>{op.direction=axis(i);refresh();});
    b.setAttribute('aria-label','Along '+'xyz'[i]);
    b.setAttribute('aria-pressed',String(op.direction.every((x,j)=>x===Number(i===j))));
    b.append(tex('xyz'[i]));direction.append(b);
  }
  form.append(direction,vector('\\mathbf u',op.direction,'Direction',v=>{op.direction=v;refresh();}));
  if (op.kind==='moment') form.append(tex('\\boldsymbol\\mu_i=\\mu_{\\mathrm B}\\,\\mathsf g_i\\mathbf S_i'));
  const choices=[['uniform','All sites'],['custom','Site weights']];
  if (model.sites.length>1) choices.push(['staggered','Alternating signs']);
  for (const [i,s] of model.sites.entries()) choices.push([s.id,s.label||'Site '+(i+1)]);
  form.append(row('Sites',select('Site selection',choices,op.weights?'custom':'uniform',mode=>{
    if (mode==='uniform') delete op.weights;
    else op.weights=Object.fromEntries(basis(model).map((id,i)=>[id,mode==='custom'?1:mode==='staggered'?(i%2?-1:1):Number(mode===id)]));
    refresh();
  })));
  if (op.weights) for (const [i,s] of model.sites.entries())
    form.append(row(tex('w_{'+(i+1)+'}'),s.label||'Site '+(i+1),
      number(op.weights[s.id],'Site '+(i+1)+' weight',v=>{op.weights[s.id]=v;refresh();})));
}

function bondForm(form,op,model,refresh) {
  if (op.kind==='bond') {
    const custom=Array.isArray(op.tensor);
    form.append(row('Correlation',select('Correlation tensor',[['dot','Dot product'],['zz','Longitudinal'],['matrix','Custom matrix']],
      custom?'matrix':'dot',v=>{
        op.tensor=v==='dot'?1:matrix(v==='zz'?0:1);
        if (v==='zz') op.tensor[2][2]=1;
        refresh();
      })));
    if (custom) {
      const grid=el('div','','tensor');
      for (const [i,r] of op.tensor.entries()) for (const [j,value] of r.entries())
        grid.append(number(value,'A '+'xyz'[i]+'xyz'[j],v=>{r[j]=v;refresh();}));
      form.append(row(tex('\\mathsf A='),grid));
    }
    form.append(el('p','The same correlation tensor applies to each selected bond in its stored direction.'));
  } else form.append(el('p','Use the full exchange matrix from Model on each selected bond.'));
  const all=model.bonds.map(b=>b.id);
  form.append(check('All model bonds',!op.bonds,on=>{if (on) delete op.bonds; else op.bonds=[...all];refresh();}));
  if (op.bonds) for (const b of model.bonds) {
    const control=check('',op.bonds.includes(b.id),on=>{
      op.bonds=on?[...op.bonds,b.id]:op.bonds.filter(id=>id!==b.id);refresh();
    });
    control.append(tex(siteName(+b.a)+'\\to '+siteName(+b.b)+'\\quad '+coord(b.shift)));
    form.append(control);
  }
}

function onsiteForm(form,op,model,refresh,state) {
  const site=Math.min(state.site||0,model.sites.length-1);
  const a=op.matrices[site];
  form.append(row('Basis site',select('Matrix site',model.sites.map((s,i)=>[i,s.label||'Site '+(i+1)]),site,
    v=>{state.site=+v;refresh();})),el('p','Hermitian matrix in descending spin projection order. Edit the upper triangle.'),
    tex('A_{'+(site+1)+'}=A_{'+(site+1)+'}^{\\dagger}'));
  const table=el('div','','onsite-table');
  const heading=row(tex('m,m^\\prime'),tex('\\operatorname{Re} A'),tex('\\operatorname{Im} A'));
  table.append(heading);
  for (let i=0;i<a.length;i++) for (let j=i;j<a.length;j++) {
    const [re,im]=Array.isArray(a[i][j])?a[i][j]:[a[i][j],0];
    const set=(r,v)=>{
      a[i][j]=v?[r,v]:r;
      a[j][i]=v?[r,-v]:r;
      refresh();
    };
    const label='Entry '+(i+1)+' '+(j+1);
    const spin=(a.length-1)/2;
    table.append(row(tex(scalar(spin-i)+',\\,'+scalar(spin-j)),
      number(re,label+' real',v=>set(v,im)),
      i===j?tex('0'):number(im,label+' imaginary',v=>set(re,v))));
  }
  form.append(table);
}

export function renderMeasurements(state,model,kind,refresh) {
  const {probes}=state,thermal=kind==='high_temperature';
  const names=$('measure-summary'),list=$('probes'),options=$('extra-measures'),add=$('add-probe');
  const always=thermal?'Energy, heat capacity, entropy and free energy':'Ground-state energy';
  names.replaceChildren(el('p',always));
  $('thermal').replaceChildren(el('span',always),tex(thermal?'E,\\; C/k_{\\mathrm B},\\; S/k_{\\mathrm B},\\; F':'E_0'));
  options.replaceChildren(); list.replaceChildren(); add.replaceChildren();
  if (thermal) {
    const response=[['all','All pairs'],['diagonal','Diagonal only'],['selected','Choose pairs'],['none','Means only']];
    options.append(row('Susceptibility',select('Susceptibility',response,state.response,v=>{state.response=v;refresh();})));
    if (probes.length) {
      names.append(row('Susceptibility',response.find(([key])=>key===state.response)[1]));
      if (state.response==='selected') for (const [i,j] of pairs(probes)) {
        const key=pairKey(i,j);
        const field=check('',state.pairs.has(key),v=>{if(v)state.pairs.add(key);else state.pairs.delete(key);refresh();});
        field.firstChild.setAttribute('aria-label','Response '+probes[i].name+' '+probes[j].name);
        field.append(tex('\\chi_{'+opName(probes[i].name)+','+opName(probes[j].name)+'}'));
        options.append(field);
      }
    }
    options.append(check('Equal-time covariances',state.covariance,v=>{state.covariance=v;refresh();}));
    if (state.covariance) {
      names.append(el('p','Equal-time covariances'));
      options.append(el('p','Momenta in reciprocal lattice units'));
      state.momenta.forEach((q,i)=>{
        options.append(vector('\\mathbf q_{'+(i+1)+'}',q,'Momentum '+(i+1),v=>{state.momenta[i]=v;refresh();}));
        if (state.momenta.length>1) options.append(button('Remove momentum '+(i+1),()=>{state.momenta.splice(i,1);refresh();},'subtle'));
      });
      options.append(button('Add momentum',()=>{state.momenta.push([0,0,0]);refresh();}));
    }
  } else {
    const levels=kind==='local_product'?'Lowest excitation multiplet':'One-particle excitations';
    const entries=[['','None'],...probes.map(p=>[p.name,p.name])];
    for (const [key,label] of [['mean','Expectation'],['field','Static field response']]) {
      options.append(row(label,select(label,entries,state[key],v=>{state[key]=v;refresh();})));
      if (state[key]) names.append(row(label,tex(opName(state[key]))));
    }
    options.append(check(levels,state.excitation||state.dsf,v=>{state.excitation=v;if(!v)state.dsf=false;refresh();}),
      check('Dynamical structure factor',state.dsf,v=>{state.dsf=v;refresh();}));
    if (state.excitation||state.dsf) names.append(el('p',levels));
    if (state.dsf) names.append(el('p','Dynamical structure factor'));
  }
  const selected=Math.max(0,Math.min(state.selected||0,probes.length-1));
  function choose(index) {state.selected=index;state.site=0;refresh();}
  for (const [i,p] of probes.entries()) {
    const entry=button('',()=>choose(i),'list-button');
    entry.setAttribute('aria-pressed',String(i===selected));
    entry.append(types[p.operator.kind],tex(formula(p)));
    list.append(entry);
    if (thermal || state.dsf || [state.mean,state.field].includes(p.name))
      names.append(row(types[p.operator.kind],tex(formula(p))));
  }
  if (!probes.length) list.append(el('p','Choose an operator below to add a measurement.'));
  const form=$('operator-form');
  form.replaceChildren();
  const p=probes[selected];
  if (p) {
    const op=p.operator;
    const input=el('input');input.value=p.name;input.maxLength=40;input.setAttribute('aria-label','Operator name');
    input.onchange=()=>{
      const next=input.value.trim();
      if (!next || probes.some(other=>other!==p&&other.name===next)) {
        input.value=p.name;
        form.prepend(el('p','Use a distinct, nonempty operator name.'));return;
      }
      for (const k of ['mean','field']) if (state[k]===p.name) state[k]=next;
      p.name=next;refresh();
    };
    const remove=button('Remove',()=>{
      for (const k of ['mean','field']) if (state[k]===p.name) state[k]='';
      state.pairs=new Set([...state.pairs].flatMap(key=>{
        const [a,b]=key.split('/').map(Number);
        return [a,b].includes(selected)?[]:[pairKey(a-Number(a>selected),b-Number(b>selected))];
      }));
      probes.splice(selected,1);choose(selected-1);
    },'subtle');
    form.append(row('Name',input,remove));
    if (!compatible(op,model)) {
      form.append(el('p','The selection no longer matches this model.'));
      if (op.kind!=='onsite'||canUseMatrices(model)) form.append(button('Reset operator',()=>{p.operator=makeOperator(op.kind,model);refresh();}));
    } else if (op.direction) projection(form,op,model,refresh);
    else if (op.kind==='onsite') onsiteForm(form,op,model,refresh,state);
    else bondForm(form,op,model,refresh);
  }
  $('operator-help').textContent=thermal?'Every operator gives a mean. Choose the response pairs above.':
    'Choose an operator above for each measured quantity. Dynamics uses all listed operators.';
  for (const [type,title] of Object.entries(types)) {
    const b=button(title,()=>{
      const stem={spin:'S',moment:'M',bond:'B',bond_energy:'E',onsite:'A'}[type];
      let n=1;
      while(probes.some(p=>p.name===stem+n)) n++;
      const name=stem+n;
      probes.push({name,operator:makeOperator(type,model)});
      if (!thermal && !state.mean && !state.dsf && !state.field) state.mean=name;
      choose(probes.length-1);
    });
    if (type.startsWith('bond')&&!model.bonds.length) {b.disabled=true;b.title='Add bonds in Model first.';}
    if (type==='onsite'&&!canUseMatrices(model)) {b.disabled=true;b.title='Requires quantum sites of dimension at most 32.';}
    add.append(b);
  }
}

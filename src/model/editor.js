import {readNumber} from '../ui/arithmetic.js';
import { $, el, tex, coord, switches, parameterTex, scalar } from '../ui/math.js';
import { button, check, number, mathFields, row, select, vector } from '../ui/fields.js';
import { lattices, matrix, sameBond } from './lattices.js';
import { template, findShells, pairId, editable, validateCell, norm, dot, lengthOf,
  matrixOf, reverseBond, cartesian, fractional, sub } from './geometry.js';

const storage = 'glc-visual.model.2';
const clone = input => structuredClone(input);
const siteTex = id => 's_{'+(+id+1)+'}';
const bondTex = b => `${siteTex(b.a)}\\to ${siteTex(b.b)}\\;${coord(b.shift)}`;
const spinTex = site => site.kind==='spin' ? 'S='+site.spin.replace(/^(\d+)\/(\d+)$/,'\\tfrac{$1}{$2}') : '\\mathrm{cl.}';
const fmt = x => Number.isFinite(x) ? scalar(x) : '';
const kinds = [['spin','Quantum spin'],['classical_heisenberg','Classical Heisenberg'],
  ['classical_planar','Classical planar'],['classical_ising','Classical Ising'],['classical_spin','Classical O(n)']];
const empty = [0,0,0];
const direction = [0,0,1];
const addresses = sites => sites.map((s,i)=>[s.id, s.label || 'Site '+(i+1)]);
const listButton = (left,right,action,on=false) => {
  const b=button('',action,'list-button');
  b.append(left,right);
  b.setAttribute('aria-pressed', String(on));
  return b;
};
// Use a named coupling in the Hamiltonian only for a single scalar
// parameter multiplying the identity, with no fixed contribution.
function parameterOf({J}) {
  if (J.terms?.length!==1 || J.constant?.some(r=>r.some(Boolean))) return null;
  const [term]=J.terms;
  return term.matrix.every((r,i)=>r.every((v,j)=>v===Number(i===j)))?term.parameter:null;
}
const isotropic = (b, model) => {
  if (typeof b.J==='number') return b.J;
  const m=matrixOf(b,model), j=m[0][0];
  return m.every((r,i)=>r.every((v,k)=>v===(i===k?j:0))) ? j : null;
};

export function editor({download,read,notice,changed,inspect}) {
  let model, view, shells=[], count=4, isolated=0, selected, site='0', problem='', coords='fractional';
  let picked, openManual=false;
  const coupling=b=>isotropic(b,model);
  const past=[],future=[];
  const show = switches($('model-tabs'), id=>{
    if (id!=='bonds-tab' && openManual) {openManual=false;picked=null;renderBonds();}
    if (id!=='bonds-tab' && (isolated || selected)) { isolated=0; selected=null; paint(); renderBonds(); }
    if (id==='model-check') renderCheck();
  });
  function warn(message='') { $('model-error').textContent=message; }
  function remember() {
    try {
      localStorage.setItem(storage,JSON.stringify(model));
      $('draft-status').textContent='Saved on this device';
    } catch { $('draft-status').textContent='Draft in memory only'; }
    $('model-undo').disabled=!past.length;
    $('model-redo').disabled=!future.length;
    $('model-report').textContent='';
  }
  function replace(next,reset=true) {
    validateCell(next);
    if (model) { past.push(model); if (past.length>75) past.shift(); }
    future.length=0;
    model=next;
    if (reset) { site='0'; selected=null; picked=null; openManual=false; isolated=0; count=4; }
    render(reset);
    changed(reset);
  }
  function change(edit,geometry=false) {
    try {
      const next=clone(model);
      edit(next);
      if (geometry) { isolated=0; selected=null; }
      replace(next,false);
    } catch (error) { render(false); warn(error.message); }
  }
  function history(from,to) {
    if (!from.length) return;
    to.push(model);
    model=from.pop();
    site='0'; isolated=0; selected=null; picked=null; openManual=false;
    render(true);
    changed(true);
  }
  $('model-undo').onclick=()=>history(past,future);
  $('model-redo').onclick=()=>history(future,past);
  $('preview-center').onchange=()=>{paint(true);};
  function paint(reset=false) {
    $('preview-controls').hidden=!isolated;
    if (isolated && !$('preview-center').childElementCount) {
      $('preview-center').replaceChildren(...model.sites.map(s=>new Option('Site '+(+s.id+1),s.id,false,s.id===site)),
        new Option('All cells','all'));
    }
    if (!isolated) $('preview-center').replaceChildren();
    view?.update(model,shells,isolated,selected,reset);
    const {sites,bonds,cell}=model;
    $('model-title').textContent=model.name;
    $('inventory').textContent=`${cell.dimension}D · ${sites.length} basis site${sites.length===1?'':'s'} · ${bonds.length} bond${bonds.length===1?'':'s'} per cell`;
    const all = bonds.map(coupling);
    const uniform=all.length && all[0]!=null && all.every(x=>x===all[0]);
    const parameter=bonds.length && parameterOf(bonds[0]);
    const name=parameter && bonds.every(b=>parameterOf(b)===parameter) ? parameterTex(parameter) : 'J';
    const operators=sites.every(s=>s.kind==='spin') ? '\\mathbf S' : '\\mathbf s';
    let equation = uniform ? `${name}\\!\\sum_{\\langle ij\\rangle}${operators}_i\\cdot${operators}_j` :
      `\\sum_{(i,j)} ${operators}_i^{\\mathsf T}\\,\\mathsf{J}_{ij}\\,${operators}_j`;
    const extra=sites.some(s=>s.field || s.onsite) || model.field;
    if (extra) equation += '+\\mathcal H_{\\mathrm{local}}';
    $('hamiltonian').replaceChildren();
    if (isolated) {
      const sh=shells[isolated-1];
      const center=$('preview-center').value;
      const degrees=center==='all'?coord(sh.coordination):String(sh.coordination[center]);
      $('hamiltonian').append('Shell preview  ',tex(`d_{${isolated}}=${fmt(sh.distance)},\\quad z=${degrees}`),
        button('Show model',()=>{ isolated=0; paint(); renderBonds(); }));
    } else if (bonds.length) {
      $('hamiltonian').append(tex('\\mathcal H='+equation+(uniform?'\\qquad '+name+'='+fmt(all[0]):'')));
    } else $('hamiltonian').textContent=sites.length?'Add interactions in Bonds.':'Add a basis site to begin.';
  }
  function render(reset) {
    problem='';
    try { shells=findShells(model,count); }
    catch(error) { shells=[]; problem=error.message; }
    if (!shells[isolated-1]) isolated=0;
    if (!model.sites[site]) site='0';
    if (selected) selected=model.bonds.find(b=>sameBond(selected,b));
    warn(problem); remember();
    if (isolated) $('preview-center').replaceChildren();
    renderCell(); renderSites(); renderBonds(); renderParameters(); renderCheck();
    paint(reset);
  }
  function renderCell() {
    const {cell,sites}=model;
    $('model-name').value=model.name;
    for (const b of $('dims').children) {
      b.setAttribute('aria-pressed',String(+b.dataset.d===cell.dimension));
      b.onclick=()=>change(m=>{
        if (m.sites.some(s=>s.blockShift?.slice(+b.dataset.d).some(Boolean)))
          throw new Error('Remove block shifts along non-periodic axes first.');
        m.cell.dimension=+b.dataset.d;
        m.bonds=m.bonds.filter(link=>!link.shift.slice(m.cell.dimension).some(Boolean));
      },true);
    }
    const vectors=$('vectors');
    vectors.replaceChildren();
    for (const [i,v] of cell.vectors.entries()) {
      const name='abc'[i];
      const line=vector('\\mathbf '+name,v,'Vector '+name,next=>change(m=>{m.cell.vectors[i]=next;},true));
      if (i>=cell.dimension) {line.classList.add('embedding'); line.title='Embedding vector. No translations along this direction.';}
      vectors.append(line);
    }
    const [a,b,c]=cell.vectors;
    const angle=(p,q)=>fmt(Math.acos(Math.max(-1,Math.min(1,dot(p,q)/(norm(p)*norm(q)))))*180/Math.PI);
    tex(`a=${fmt(norm(a))},\\; b=${fmt(norm(b))},\\; c=${fmt(norm(c))},\\; \\gamma=${angle(a,b)}^\\circ`,$('metric'));
    $('basis').replaceChildren(...sites.map(s=>listButton(tex(siteTex(s.id)+'\\quad '+spinTex(s)),tex(coord(s.position)),()=>chooseSite(s.id))));
    mathFields($('lattice-tab'));
    if (!sites.length) $('basis').append(el('p','No sites. Add a site at the origin or load a lattice below.'));
  }
  function chooseSite(id,shift) {
    if (openManual && shift) {
      if (!picked) { picked={id,shift}; $('bond-a').value=id; $('pick-help').textContent='Choose the second site or a translated image.'; }
      else {
        $('bond-b').value=id;
        const delta=sub(shift,picked.shift);
        for (const [i,f] of [...$('translation').querySelectorAll('input')].entries()) f.value=delta[i];
        picked=null;
        $('pick-help').textContent='Check the endpoints and add the bond.';
      }
      return;
    }
    site=id;
    show('sites-tab'); renderSites();
  }
  function addSite() {
    site=String(model.sites.length);
    change(m=>{
      const position=[0,0,0];
      for (let i=0;i<=m.sites.length;i++) {
        position[0]=i/(m.sites.length+1);
        if (m.sites.every(s=>norm(sub(s.position,position))>1e-8)) break;
      }
      m.sites.push({id:site,position,kind:'spin',spin:'1/2'});
    },true);
    show('sites-tab');
  }
  $('add-site').onclick=$('quick-site').onclick=addSite;
  function renderSites() {
    const {sites,cell}=model;
    $('site-list').replaceChildren(...sites.map(s=>listButton(tex(siteTex(s.id)+'\\quad '+spinTex(s)),tex(coord(s.position)),
      ()=>chooseSite(s.id),s.id===site)));
    const form=$('site-form');
    form.replaceChildren();
    $('field').replaceChildren(vector('\\mathbf B',model.field || empty,'Uniform field',v=>change(m=>{
      if (v.some(Boolean)) m.field=v; else delete m.field;
    })));
    const s=sites[site];
    mathFields($('field'));
    if (!s) return;
    const edit=fn=>change(m=>fn(m.sites[site]));
    const name=el('input');
    name.value=s.label || ''; name.placeholder='Optional'; name.maxLength=48;
    name.onchange=()=>edit(x=>{if (name.value) x.label=name.value; else delete x.label;});
    const pos=coords==='fractional'?s.position:cartesian(cell,s.position);
    form.append(row(tex(siteTex(site)),name),row('Coordinates',select('Coordinates',
      [['fractional','Fractional'],['cartesian','Cartesian']],coords,value=>{coords=value;renderSites();})),
      vector('\\mathbf r',pos,'Position',v=>change(m=>{m.sites[site].position=coords==='fractional'?v:fractional(cell,v);},true)),
      row('Kind',select('Kind',kinds,s.kind,kind=>edit(x=>{
        x.kind=kind;
        for (const attr of ['axis','normal','n','spin']) delete x[attr];
        if (kind==='spin') x.spin='1/2';
        if (kind==='classical_spin') x.n=3;
      }))));
    if (s.kind==='spin') {
      const value=s.spin.split('/').map(Number);
      form.append(row(tex('S'),number(value[0]/(value[1]||1),'Spin',v=>edit(x=>{
        if (!(v>0 && Number.isInteger(2*v))) throw new Error('Spin must be a positive integer or half-integer.');
        x.spin=Number.isInteger(v)?String(v):2*v+'/2';
      }))));
    }
    if (s.kind==='classical_spin') form.append(row('Components',number(s.n,'Components',v=>edit(x=>{x.n=v;}))));
    if (['classical_planar','classical_ising'].includes(s.kind)) {
      const key=s.kind==='classical_planar'?'normal':'axis';
      form.append(vector('\\hat n',s[key]||direction,key,v=>edit(x=>{x[key]=v;})));
    }
    if (s.kind!=='classical_spin' || s.n===3) {
      const g=s.g ?? 1;
      form.append(row(tex('\\mathsf g'),select('Moment tensor',[['scalar','Scalar'],['matrix','Matrix']],
        typeof g==='number'?'scalar':'matrix',mode=>edit(x=>{x.g=mode==='scalar'?g[0][0]:matrix(g);}))));
      if (typeof g==='number') form.append(row(tex('g'),number(g,'g factor',v=>edit(x=>{x.g=v;}))));
      else form.append(tensorEditor('\\mathsf g','g',g,(r,c,n)=>edit(x=>{x.g[r][c]=n;})));
    }
    form.append(check('Override field',!!s.field,on=>edit(x=>{ if(on) x.field=[0,0,0]; else delete x.field; })));
    if (s.field) form.append(vector('\\mathbf B_i',s.field,'Site field',v=>edit(x=>{x.field=v;})));
    form.append(row('Local product block',number(s.block || +site+1,'Block index',v=>edit(x=>{
      if (!Number.isSafeInteger(v) || v<1) throw new Error('Use a positive block index.');
      x.block=v;
    }))),el('p','Assign the same block number to sites that form one reference unit.'));
    form.append(vector('\\Delta_i',s.blockShift||empty,'Block shift',v=>edit(x=>{
      if (!v.every(Number.isSafeInteger)||v.slice(cell.dimension).some(Boolean)) throw new Error('Use integer block shifts in periodic directions.');
      x.block ||= +site+1;
      if (v.some(Boolean)) x.blockShift=v; else delete x.blockShift;
    })));
    form.append(button('Remove site and its bonds',()=>change(m=>{
      m.sites.splice(+site,1);
      m.bonds=m.bonds.filter(b=>b.a!==site && b.b!==site);
      for (const link of m.bonds) {
        for (const k of ['a','b']) if (+link[k]>+site) link[k]=String(+link[k]-1);
        link.id=pairId(link);
      }
      m.sites.forEach((s,i)=>{s.id=String(i);});
      delete m.blocks;
    },true),'subtle'));
    mathFields(form);
  }
  function selectBond(link) {
    show('bonds-tab');
    selected=model.bonds.find(b=>sameBond(b,link));
    if (!selected) {
      openManual=true; picked=null; isolated=0; renderBonds(); paint();
      $('bond-a').value=link.a; $('bond-b').value=link.b;
      $('translation').querySelectorAll('input').forEach((field,i)=>{field.value=link.shift[i];});
    } else {
      openManual=false;isolated=0;renderBonds();paint();
    }
    $('bond-editor').scrollIntoView({block:'nearest'});
  }
  function renderBonds() {
    const holder=$('shells');
    holder.replaceChildren();
    if (!shells.length) holder.append(el('p',problem || 'Add a basis site to find neighbours.'));
    else holder.append(el('span','Use'),el('span','Distance'),el('span','Coord.'),el('span','Links'),tex('J'));
    for (const [i,group] of shells.entries()) {
      const index=i+1;
      const links = model.bonds.filter(b=>group.links.some(link=>sameBond(b,link)));
      const on=el('input');
      on.type='checkbox'; on.checked=links.length===group.links.length;
      on.indeterminate=!!links.length && !on.checked;
      on.setAttribute('aria-label','Enable shell '+index);
      const j=links.length ? coupling(links[0]) : index===1?1:.1;
      const mixed=j==null || links.some(b=>coupling(b)!==j);
      const linked=links.some(b=>b.J.terms?.length);
      const apply=value=>change(m=>{
        m.bonds=m.bonds.filter(b=>!group.links.some(link=>sameBond(b,link)));
        if (value!==null) for (const link of group.links) {
          const old=links.find(b=>sameBond(b,link));
          m.bonds.push(value===undefined && old ? old : {...link,id:pairId(link),J:value??j??1});
        }
        isolated=0;
      });
      on.onchange=()=>apply(on.checked?undefined:null);
      const distance=button('',()=>{ isolated=isolated===index?0:index;selected=null;renderBonds();paint(true); });
      distance.setAttribute('aria-pressed',String(isolated===index));
      distance.setAttribute('aria-label','Preview shell '+index);
      distance.append(tex('d_{'+index+'}='+fmt(group.distance)));
      const coordValues=[...new Set(group.coordination)];
      const field=number(j??1,'Exchange for shell '+index,v=>apply(v));
      if (mixed) {field.value='';field.placeholder='Mixed';}
      field.title='Set isotropic exchange for this entire shell';
      if (linked) {
        field.value=''; field.placeholder='Linked'; field.disabled=true;
        field.title='Edit linked values in Parameters or individual bonds in Bonds.';
      }
      const z=tex(coordValues.length===1?String(coordValues[0]):coord(group.coordination));
      z.title=group.coordination.map((v,k)=>'Site '+(k+1)+' · '+v).join(', ');
      holder.append(on,distance,z,tex(String(group.links.length)),field);
    }
    $('manual').onclick=()=>{openManual=!openManual;picked=null;renderBonds();};
    $('manual').textContent=openManual?'Close entry':'Add bond';
    const manual=$('new-bond');
    manual.hidden=!openManual;
    if (openManual) {
      const start=select('From site',addresses(model.sites),'0',()=>{});
      const end=select('To site',addresses(model.sites),'0',()=>{});
      start.id='bond-a';end.id='bond-b';
      const shift=vector('\\Delta',empty,'Shift',()=>{});
      shift.id='translation';
      const fields=[...shift.querySelectorAll('input')];
      fields.forEach((f,i)=>{ f.disabled=i>=model.cell.dimension; });
      const help=el('p','Choose two sites in the viewport or enter a translation.');
      help.id='pick-help';
      manual.replaceChildren(help,row('From',start,'to',end),shift,button('Insert bond',()=>{
        const link={a:start.value,b:end.value,shift:fields.map(f=>readNumber(f.value))};
        const other=model.bonds.find(b=>sameBond(b,link));
        if (other) {selectBond(other);warn('That bond is already present. Its stored direction is selected.');return;}
        if (!model.sites.length) {warn('Add a site first.');return;}
        selected=link;
        change(m=>m.bonds.push({...link,id:pairId(link),J:1}));
        if (selected) selectBond(link);
      }));
    }
    const editor=$('bond-editor');
    editor.replaceChildren();
    if (selected) {
      const i=model.bonds.indexOf(selected), b=selected;
      const update=fn=>change(m=>fn(m.bonds[i]));
      const values=matrixOf(b,model), terms=b.J.terms||[];
      editor.append(row(tex(bondTex(b)),tex('d='+fmt(lengthOf(model,b)))));
      if (terms.length) {
        editor.append(row(tex('\\mathsf J_{ij}='),tex(matrixTex(values))),
          el('p','The exchange is the constant matrix plus the weighted matrices below.'));
      }
      const fixed=typeof b.J==='number'?values:(b.J.constant||matrix(0));
      editor.append(tensorEditor(terms.length?'\\mathsf J_0':'\\mathsf J_{ij}','J',fixed,(r,c,n)=>update(link=>{
        const constant=fixed.map(line=>[...line]);
        constant[r][c]=n;
        link.J=terms.length?{...link.J,constant}:{constant};
      })));
      for (const [k,term] of terms.entries()) {
        editor.append(tensorEditor(parameterTex(term.parameter),'Coefficient '+term.parameter,term.matrix,
          (r,c,n)=>update(link=>{link.J.terms[k].matrix[r][c]=n;})),
          button('Remove term',()=>update(link=>{
            link.J.terms.splice(k,1);
            if (!link.J.terms.length) link.J={constant:fixed};
          })));
      }
      if (model.parameters?.length) {
        const source=select('Additional term',model.parameters.map(p=>[p.name,p.name]),null,()=>{});
        editor.append(row(source,button('Add matrix term',()=>update(link=>{
          link.J={constant:fixed,terms:[...terms,{parameter:source.value,matrix:matrix(1)}]};
        }))));
      }
      if (terms.length) editor.append(button('Fix at current values',()=>update(link=>{link.J={constant:values};})));
      editor.append(row(...(terms.length?[]:[
          button('Isotropic',()=>update(link=>{link.J=values[0][0];})),
          button('XXZ',()=>update(link=>{const m=matrix(values[0][0]);m[2][2]=values[2][2];link.J={constant:m};}))]),
          button('Reverse',()=>{selected=null;update(reverseBond);selectBond(model.bonds[i]);}),
          button('Remove',()=>change(m=>{m.bonds.splice(i,1);}))));
    }
    const list=$('bond-list');list.replaceChildren();
    for (const b of model.bonds) {
      const j=coupling(b);
      list.append(listButton(tex(bondTex(b)),tex(j==null?'\\mathsf{J}_{ij}':parameterTex(parameterOf(b)||'J')+'='+fmt(j)),()=>selectBond(b),b===selected));
    }
    mathFields($('bonds-tab'));
    if (!model.bonds.length) list.append(el('p','Enable a shell or add an individual bond.'));
  }
  function matrixTex(values) {
    return '\\begin{pmatrix}'+values.map(line=>line.map(scalar).join('&')).join('\\\\')+'\\end{pmatrix}';
  }
  function tensorEditor(symbol,label,values,edit) {
    const tensor=el('div','','tensor');
    for (const [r,line] of values.entries()) for (const [c,v] of line.entries()) {
      tensor.append(number(v,label+' '+'xyz'[r]+'xyz'[c],n=>edit(r,c,n)));
    }
    return row(tex(symbol+'='),tensor);
  }
  $('add-parameter').onclick=()=>change(m=>{
    m.parameters||=[];
    let i=1;
    while (m.parameters.some(p=>p.name==='J'+i)) i++;
    m.parameters.push({name:'J'+i,value:1});
  });
  function renderParameters() {
    const params=model.parameters||[], list=$('parameters');
    list.replaceChildren();
    $('bind-section').hidden=!params.length || !model.sites.length;
    for (const [i,param] of params.entries()) {
      const name=el('input');
      name.value=param.name;name.maxLength=18;name.setAttribute('aria-label','Parameter name '+(i+1));
      name.onchange=()=>change(m=>{
        const next=name.value.trim();
        m.parameters[i].name=next;
        for (const b of m.bonds) for (const t of b.J.terms||[]) if(t.parameter===param.name) t.parameter=next;
      });
      const count=model.bonds.filter(b=>b.J.terms?.some(t=>t.parameter===param.name)).length;
      const remove=button('Remove',()=>change(m=>m.parameters.splice(i,1)),'subtle');
      remove.disabled=count>0;
      if (count) remove.title='Fix linked exchanges at their current values in Bonds first.';
      list.append(row(tex(parameterTex(param.name)),name,
        number(param.value,'Value of '+param.name,v=>change(m=>{m.parameters[i].value=v;}))),
        row(el('small',count+' linked bond'+(count===1?'':'s')+' per cell'),remove));
    }
    mathFields(list);
    const target=$('bind-parameter');
    const ref=select('Parameter',params.map(p=>[p.name,p.name]),null,()=>{});
    const options=shells.map((group,i)=>[group.links,'Shell '+(i+1)+' · '+group.links.length+(group.links.length===1?' link':' links')]);
    for (const b of model.bonds) options.push([[b],'Site '+(+b.a+1)+' → '+(+b.b+1)+' ('+b.shift.join(', ')+')']);
    const destination=select('Apply to',options.map(([,label],i)=>[i,label]),0,()=>{});
    const apply=button('Assign exchange',()=>change(m=>{
      for (const link of options[destination.value][0]) {
        let bond=m.bonds.find(b=>sameBond(b,link));
        if (!bond) {bond={...link,id:pairId(link)};m.bonds.push(bond);}
        bond.J={terms:[{parameter:ref.value,matrix:matrix(1)}]};
      }
    }));
    apply.disabled=!options.length;
    target.replaceChildren(row('Parameter',ref),row('Apply to',destination),apply);
  }
  function renderCheck() {
    $('model-equation').replaceChildren();
    for (const b of model.bonds) {
      $('model-equation').append(row(tex(bondTex(b)),tex(matrixTex(matrixOf(b,model)))));
    }
    $('validation').textContent=problem || (model.sites.length?'Cell and bond directions checked.':'The basis is empty.');
  }
  $('check-model').onclick=()=>inspect($('model-report'));
  $('more-shells').onclick=()=>{count+=6;render(false);};
  $('blank').onclick=()=>replace(template('blank'));
  $('model-name').onchange=()=>change(m=>{m.name=$('model-name').value.trim() || 'Untitled model';});
  $('load-model').onclick=()=>$('model-file').click();
  $('model-file').onchange=async e=>{
    try {
      const data=JSON.parse(await e.target.files[0].text());
      replace(editable(data.modelSnapshot || data.input?.model || (typeof data.model==='object'?data.model:data)));
    } catch(error) { notice(error); }
    e.target.value='';
  };
  $('save-model').onclick=()=>download(model.name+'.model.json',JSON.stringify(snapshot(),null,2));
  for (const [id,[name,d]] of Object.entries(lattices)) {
    const b=button(name,()=>replace(template(id)));b.dataset.lattice=id;
    b.append(el('small',d+'D'));$('library').append(b);
  }
  function snapshot() {
    const next=clone(model);
    if (next.sites.some(s=>s.block!=null)) {
      const groups=new Map();
      for (const s of next.sites) {
        const key=String(s.block || +s.id+1);
        if (!groups.has(key)) groups.set(key,{id:key,members:[]});
        groups.get(key).members.push({site:s.id,shift:s.blockShift||[0,0,0]});
      }
      next.blocks=[...groups.values()];
    }
    return next;
  }
  async function start() {
    if (view) {paint();return;}
    try {
      const draft=JSON.parse(localStorage.getItem(storage));
      if (draft) {validateCell(draft);model=draft;}
    } catch { /* The library is available even with storage disabled. */ }
    model ||= template('honeycomb');
    const {latticeViewer}=await import('./viewer.js');
    view=latticeViewer({pickSite:chooseSite,pickBond:selectBond});
    show('lattice-tab');
    render(true);
  }
  return { start,snapshot,restore(data,overrides) {
    replace(editable(data,overrides));
    show('lattice-tab');
  }, clearSelection() {isolated=0; selected=null;paint();renderBonds();} };
}

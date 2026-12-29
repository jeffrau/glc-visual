"use strict";
// A parameter is an energy shared between any number of unconstrained
// tensors. Each term adds p times a dimensionless coefficient matrix.
function sharedExchanges(g) {
  const parameters=model.parameters||[],terms=g.formula?.terms||[];
  const rows=parameters.map(({name,value},i)=>{
    const used=model.groups.some(x=>x.formula?.terms.some(t=>t.parameter===name));
    const attached=terms.some(t=>t.parameter===name);
    return '<div class="parameter-row">'+textBox('parameters.'+i+'.name',name,'Parameter name')+
      num('parameters.'+i+'.value',value,'Value of '+name)+
      btn('attach:'+i,'Add term','small',attached?'disabled':'')+
      tool('removeParameter:'+i,'trash','Remove parameter',used)+'</div>';
  }).join('');
  return block('Shared parameters <small>('+Units.energy+')</small>',rows+
    (rows?'<p class="hint">Add a term to '+math_name(g.name)+'. Its value is shared by every exchange that uses it.</p>':''),
    plus('addParameter','Parameter'));
}
function formulaFields(g,prefix) {
  const f=g.formula;
  return field('Name',textBox(prefix+'.name',g.name,'Exchange name'))+
    '<div class="row"><h3>Constant tensor</h3>'+btn('freeze','Use current values','small')+'</div>'+
    tensor(prefix+'.formula.constant',f.constant??Model.matrix(0),'Constant')+
    f.terms.map(({parameter,matrix},i)=>'<div class="row"><h3>'+math_name(parameter)+tex('\\,\\times')+' matrix</h3>'+
      tool('dropTerm:'+i,'trash','Remove term '+parameter)+'</div>'+
      tensor(prefix+'.formula.terms.'+i+'.matrix',matrix,parameter+' coefficient')).join('')+
    '<div class="row"><h3>Evaluated tensor</h3>'+math_name(g.name)+'</div>'+
    '<div class="tensor-view matrix">'+g.J.flat().map(x=>'<span>'+tex(quantity(fmt(energy_value(x))))+'</span>').join('')+'</div>';
}
function changeCoupling(act,i) {
  if (!['addParameter','removeParameter','attach','dropTerm','freeze'].includes(act)) return false;
  edit(m=>{
    const params=m.parameters??=[],g=m.groups[group];
    if(act==='addParameter') {
      let j=1;
      while (params.some(p=>p.name==='p'+j)) j++;
      params.push({name:'p'+j,value:0});
    } else if(act==='removeParameter') params.splice(i,1);
    else if(act==='attach') {
      g.formula??={constant:Model.matrix(g.J),terms:[]};
      g.formula.terms.push({parameter:params[i].name,matrix:Model.matrix(1)});
      delete g.isotropic;delete g.editor;
    } else if(act==='freeze') delete g.formula;
    else {
      g.formula.terms.splice(i,1);
      if(!g.formula.terms.length) {
        g.J=g.formula.constant??0;
        delete g.formula;
      }
    }
  });
  if(act==='addParameter') $('panel').querySelector('[data-set="parameters.'+(model.parameters.length-1)+'.name"]').select();
  return true;
}
function renameParameter(i,value) {
  edit(m=>{
    const p=m.parameters[i];
    for(const g of m.groups) for(const term of g.formula?.terms??[])
      if (term.parameter===p.name) term.parameter=value;
    p.name=value;
  });
}

"use strict";
// Shared for formatting, typed input, vector paste and validation. Coordinates
// in reciprocal lattice units and the direction vectors of a plane are unitless.
function input_factor(path) {
  if (/^(parameters\.\d+\.value|groups\.\d+\.formula\.constant\.)/.test(path)) return Units.e;
  if (/^(lo|hi|delta|pinning|mu|mf_tol|(?:b_)?y_(min|max))$/.test(path)||
      /^(groups\.\d+\.J|draft\.J|parts|anisotropy|manual_coord|exchange_coord|symmetry\.terms\.\d+\.values|draft\.values)(\.|$)/.test(path)) return Units.e;
  if (path.startsWith('draft.coords.')&&tab==='sites'&&coordinateMode==='cartesian') return model.units*Units.l;
  if (/^sites\.\d+\.field\./.test(path)) return Units.b;
  if (/^symmetry\.params\.[αβγ]$/.test(path)) return Units.a;
  if (/^(cell\.vectors\.|symmetry\.params\.[abc]$)/.test(path)||
      path.startsWith('position.')&&tab==='sites'&&coordinateMode==='cartesian') return model.units*Units.l;
  if (/^draft\.(vector|extra)\./.test(path)&&draft?.wave_basis==='cartesian') return Units.q;
  if (/^sites\.\d+\.referenceStrength$/.test(path)) return Units.e;
  return 1;
}
(()=>{
  const form=$('units-form'),dialog=$('project-units'),scale=$('model-scale'),error=$('unit-error');
  const names={'Å':'Å · Ångström',nm:'nm · Nanometre',K:'K · Kelvin',energy:'Thermal energy',
    T:'T · Tesla',mT:'mT · Millitesla','μT':'μT · Microtesla',G:'G · Gauss',kG:'kG · Kilogauss',
    Oe:'Oe · Oersted',kOe:'kOe · Kilooersted','°':'° · Degrees',rad:'rad · Radians',
    meV:'meV','μeV':'μeV',eV:'eV',
    THz:'THz · Terahertz',GHz:'GHz · Gigahertz'};
  for (const [key,list] of Object.entries(Units.options)) if(form.elements.namedItem(key))
    for (const unit of Object.keys(list)) form.elements.namedItem(key).add(new Option(names[unit],unit));
  const selection=()=>Units.factors(Object.fromEntries(new FormData(form)));
  let physical,previous;
  function preview() {
    const u=selection(),freq=u.energy.endsWith('Hz'),oe=u.symbol==='H';
    if (previous!==u.length&&Number.isFinite(physical)) {
      scale.value=String(Units.scale(physical,u.l));
      previous=u.length;
    }

    $('units-momentum').innerHTML=tex(inverse_unit(u.length));
    $('unit-scale-value').innerHTML=Number.isFinite(physical)?with_unit(quantity(Units.scale(physical,u.l)),u.length):'—';
    $('unit-energy-name').innerHTML=with_unit('1','meV');
    $('unit-energy-value').innerHTML=with_unit(quantity(Number(u.e.toPrecision(8))),u.energy);
    $('field-unit-label').innerHTML='Field '+tex(u.symbol);
    $('unit-field-name').innerHTML=with_unit((oe?'\\mu_0 H':'B')+' = 1','T');
    $('unit-field-value').innerHTML=with_unit(quantity(u.b),u.field);
    $('unit-convention').innerHTML=[freq?'Frequency uses '+tex('E = h\\nu')+'.':'',
      oe?'Oersted measures '+tex('H')+'. GLC uses the vacuum equivalent '+tex('\\mu_0 H')+'.':''].filter(Boolean).join(' ');
  }
  $('units-button').onclick=()=>{
    for (const [key,value] of Object.entries(Units.snapshot())) if (form.elements.namedItem(key)) form.elements.namedItem(key).value=value;
    physical=model.units;previous=null;
    scale.disabled=workspace!=='model'||!!draft||calculation?.busy();
    $('unit-model').open=false;
    $('unit-model').hidden=scale.disabled;
    error.hidden=true;
    preview();dialog.showModal();
  };
  scale.oninput=()=>{
    previous=selection().length;
    try {physical=readNumber(scale.value)/selection().l;} catch {physical=NaN;}
    preview();
  };
  form.onchange=preview;
  form.onsubmit=event=>{
    event.preventDefault();
    try {
      ensure(!pending.size,'Finish or cancel the current edit before changing units.');
      ensure(Number.isFinite(physical)&&physical>0,'Enter a positive model scale.');
      const prefs=selection();
      if (physical!==model.units) replace({...clone(model),units:physical},false,plan,prefs);
      else {
        Units.set(prefs);persist();
        if (workspace==='results') resultsViewer.refresh_units();
        else render();
      }
      dialog.close();
    } catch (e) {error.textContent=e.message;error.hidden=false;}
  };
})();

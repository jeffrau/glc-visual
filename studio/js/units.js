"use strict";
// Display units per canonical unit. Neither a preference change nor a redraw
// rewrites the Hamiltonian, the measurement plan or a saved spectrum.
const Units=(()=>{
  // E = h nu (cyclic frequency), using the exact SI values of h and e.
  const mevTHz=6.62607015/1.602176634;
  const options={
    length:{'Å':1,nm:.1},
    energy:{meV:1,'μeV':1000,eV:.001,THz:1/mevTHz,GHz:1000/mevTHz},
    temp:{K:1,energy:1},
    // Oe and kOe describe H via the conventional vacuum equivalent mu_0 H.
    field:{T:1,mT:1000,'μT':1e6,G:1e4,kG:10,Oe:1e4,kOe:10},
    angle:{'°':1,rad:Math.PI/180}
  };
  function preferences(obj) {
    return Object.fromEntries(Object.entries(options).map(([key,list])=>
      [key,typeof obj?.[key]==='string'&&Object.hasOwn(list,obj[key])?obj[key]:Object.keys(list)[0]]));
  }
  function factors(obj) {
    const u=preferences(obj),l=options.length[u.length],q=1/l;
    return {...u,l,q,e:options.energy[u.energy],b:options.field[u.field],a:options.angle[u.angle],
      symbol:u.field.endsWith('Oe')?'H':'B',inverse:u.length+'⁻¹',
      qCSV:u.length==='Å'?'A^-1':'nm^-1',eCSV:u.energy==='μeV'?'ueV':u.energy};
  }
  const settings=factors();
  function set(obj) {Object.assign(settings,factors(obj));}
  const snapshot=()=>preferences(settings);
  const scale=(v,k)=>k===1?v:Number((v*k).toPrecision(12));
  const response=p=>p.observable==='first_moment'?settings.e:
    p.observable==='susceptibility'?1/settings.e:
    p.observable==='equal_time'||p.kind==='plane'||p.powder_integrated&&p.kind==='powder'?1:1/settings.e;
  return Object.assign(settings,{options,preferences,factors,snapshot,set,scale,response});
})();
if(typeof module!=='undefined') module.exports=Units;

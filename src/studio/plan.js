// Keep editor state JSON-safe. Only the active expansion and requested
// measurements belong in the solver input (and in its cache key).
import {budgets,defaultWorkspace,maxWorkspace,maxWorkspaceMiB} from '../compute/workspace.js';
import {initialMeasurements, restoreMeasurements, requests, types} from '../compute/measurements.js';

export const methods = {
  high_temperature:'High temperature',
  ising:'Ising',
  high_field:'High field'
};
export function defaultPlan() {
  const measurements=initialMeasurements();
  measurements.probes[0].autoName=true;
  return {
    kind:'high_temperature',order:6,field_order:2,auxiliary_field:0,customField:true,
    ...measurements,pairs:[],algorithms:{},
    limits:Object.fromEntries(budgets.map(key=>[key,defaultWorkspace])),
    path:[{label:'Γ',q:[0,0,0]},{label:'',q:[.5,0,0]}],pathSteps:24
  };
}

export function planFromRun(run) {
  if (run.studio?.plan) return structuredClone(run.studio.plan);
  const {expansion:exp,measurements=[]}=structuredClone(run);
  const p=defaultPlan();
  if (!Object.hasOwn(methods,exp.kind)) throw Error('This result uses a reference outside the spin editor.');
  const restored=restoreMeasurements(measurements,exp.kind==='high_temperature');
  Object.assign(p,restored,{pairs:[...restored.pairs],kind:exp.kind,order:exp.order,
    field_order:exp.field_order??2,auxiliary_field:exp.auxiliary_field??0,
    customField:exp.kind!=='high_field'||!!exp.reference_fields});
  Object.assign(p.limits,exp.limits);
  if (exp.algorithm) p.algorithms[exp.kind]=exp.algorithm;
  p.momenta=p.momenta.map(q=>[...q,0,0].slice(0,3));
  const points=measurements.find(m=>m.kind==='excitations')?.momenta;
  if (points?.length) {
    p.path=points.map(q=>({label:'',q:[...q,0,0].slice(0,3)}));
    p.pathSteps=1;
  }
  return p;
}

function requireValue(ok,reason) {
  if (!ok) throw Error(reason);
}
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const positive=n=>Number.isSafeInteger(n)&&n>0;

// A draft may still need inputs (e.g. an empty path). Check the structure
// on import so that incomplete drafts remain editable in all three panels.
export function validatePlan(p) {
  const array=Array.isArray,finite=Number.isFinite;
  const record=v=>!!v&&typeof v==='object'&&!array(v);
  const index=i=>Number.isSafeInteger(i)&&i>=0;
  requireValue(Object.hasOwn(methods,p.kind)&&index(p.order)&&index(p.field_order)&&
    (finite(p.auxiliary_field)||array(p.auxiliary_field)&&p.auxiliary_field.every(finite))&&
    record(p.algorithms)&&Object.values(p.algorithms).every(x=>typeof x==='string')&&
    record(p.limits)&&Object.entries(p.limits).every(([k,v])=>finite(v)||(k==='max_clusters'&&v===null)),'Invalid expansion or solver settings.');
  requireValue(array(p.path)&&p.path.every(pt=>vector(pt?.q)&&typeof pt.label==='string')&&
    positive(p.pathSteps)&&array(p.momenta)&&p.momenta.every(vector),'Invalid momenta in this plan.');
  requireValue(['none','all','diagonal','selected'].includes(p.response)&&array(p.pairs)&&
    p.pairs.every(x=>typeof x==='string')&&array(p.probes)&&index(p.selected??0)&&index(p.site??0)&&
    [p.mean,p.field].every(x=>typeof x==='string')&&[p.customField,p.excitation,p.dsf,p.neutron??false,p.covariance].every(x=>typeof x==='boolean'),
    'Invalid measurement settings.');
  for (const probe of p.probes) {
    const op=probe?.operator;
    requireValue(typeof probe?.name==='string'&&(probe.spectral==null||typeof probe.spectral==='boolean')&&Object.hasOwn(types,op?.kind),'Invalid operator in this plan.');
    if (op.kind==='spin'||op.kind==='moment') {
      requireValue(vector(op.direction)&&(op.weights==null||record(op.weights)&&Object.values(op.weights).every(finite)),
        'Invalid operator direction or weights.');
    } else if (op.kind==='onsite') {
      requireValue(array(op.matrices)&&op.matrices.every(a=>array(a)&&a.every(row=>array(row)&&row.length===a.length&&
        row.every(v=>finite(v)||array(v)&&v.length===2&&v.every(finite)))),'Invalid onsite matrix.');
    } else {
      requireValue(op.bonds==null||array(op.bonds)&&op.bonds.every(x=>typeof x==='string'),'Invalid bond selection.');
      const t=op.tensor;
      requireValue(op.kind==='bond_energy'||finite(t)||array(t)&&t.length===3&&t.every(vector),'Invalid correlation tensor.');
    }
  }
}

// Use the exact supplied endpoints once. Duplicate samples at a join
// would give a spurious extra index in the dispersion plot and its CSV.
export function samplePath(path,steps) {
  requireValue(Array.isArray(path)&&path.length>0,'Add a momentum to the path.');
  requireValue(positive(steps),'Use a positive integer number of intervals per segment.');
  requireValue((path.length-1)*steps<65536,'Use at most 65,536 sampled momenta in the browser.');
  requireValue(path.every(p=>vector(p.q)),'Enter valid momentum components.');
  const samples=[path[0].q.slice()];
  for (let i=1;i<path.length;i++) {
    const a=path[i-1].q,b=path[i].q;
    requireValue(a.some((v,k)=>v!==b[k]),'Consecutive waypoints must be distinct.');
    for (let s=1;s<steps;s++) samples.push(a.map((v,k)=>(1-s/steps)*v+s/steps*b[k]));
    samples.push(b.slice());
  }
  return samples;
}

export function algorithmsFor(model,p) {
  const choices={'':'Automatic',clusters:'Interaction clusters'};
  if (p.kind!=='high_temperature') choices.sites='Induced sites';
  if (model.sites.every(s=>s.kind==='spin')) choices.abstract_graphs='Abstract graphs';
  if (p.kind==='high_field') choices.virtual='Virtual configurations';
  return choices;
}

export function specification(model,studio,plan) {
  const m=model;
  requireValue(m.sites.length,'Add a basis site in Model.');
  const p={...defaultPlan(),...plan};
  const {kind,order,field_order}=p;
  requireValue(Object.hasOwn(methods,kind),'Choose a supported spin expansion.');
  const thermal=kind==='high_temperature';
  requireValue(thermal || m.sites.every(s=>s.kind==='spin'),'Choose high temperature for a classical model.');
  requireValue(Number.isSafeInteger(order)&&order>=0,'Enter a nonnegative integer expansion order.');
  if (thermal) requireValue(order>=2,'High-temperature expansions require order 2 or above.');
  const limits={...p.limits};
  for (const key of budgets) {
    limits[key]??=defaultWorkspace;
    requireValue(positive(limits[key])&&limits[key]<=maxWorkspace,'Set each workspace between 1 and '+maxWorkspaceMiB+' MiB.');
  }
  // Omission and JSON null both select automatic inventory budgeting.
  if (limits.max_clusters==null) delete limits.max_clusters;
  for (const key of ['max_clusters','max_states']) {
    if (limits[key]!=null) requireValue(positive(limits[key]),'Enter positive integer limits in Solver.');
  }
  requireValue(limits.max_clusters==null||limits.max_clusters<=0xffffffff,
    'Maximum clusters must fit the browser range of 1 to 4,294,967,295 or be blank for Automatic.');
  const expansion={kind,order,symmetry:false,limits};
  const dynamics=p.dsf||p.neutron;
  const algo=p.algorithms?.[kind]||'';
  requireValue(Object.hasOwn(algorithmsFor(m,p),algo),'Choose an available algorithm in Solver.');
  if (algo) expansion.algorithm=algo;
  if (thermal) {
    requireValue(positive(field_order)&&field_order>=2&&field_order<=order,
      'Set the field derivative order from 2 to the expansion order in Measurements.');
    expansion.field_order=field_order;
  } else if (kind==='ising'||p.customField) {
    const axes=studio.sites.map(s=>s.order);
    requireValue(axes.length===m.sites.length&&axes.every(v=>vector(v)&&v.some(Boolean)),
      'Set a reference direction on every site in Model.');
    if (kind==='ising') {
      expansion.axes=axes;
      const t=p.auxiliary_field;
      const shifts=Array.isArray(t)?t:axes.map(()=>t);
      requireValue(shifts.length===axes.length&&shifts.every(Number.isFinite),
        'Enter one auxiliary field per site or choose Uniform.');
      if (shifts.some(Boolean)) {
        requireValue(!p.field&&!dynamics&&(!algo||algo==='sites'),
          'A nonzero auxiliary field requires Automatic or Induced sites without static response or dynamics.');
        expansion.auxiliary_field=t;
      }
    } else {
      expansion.reference_fields=studio.sites.map(s=>s.order.map(x=>x*(s.referenceStrength??1)));
      requireValue(expansion.reference_fields.every(h=>vector(h)&&h.some(Boolean)),
        'Specify a nonzero high-field reference at each site in Model.');
    }
  }
  if (algo==='virtual') requireValue(p.excitation&&!dynamics&&!p.mean&&!p.field,
    'Virtual configurations require one-particle excitations alone. Choose Automatic for other measurements.');
  if (algo==='sites'&&kind==='high_field') requireValue(p.customField&&!p.excitation&&!dynamics&&!p.mean&&!p.field,
    'Induced sites require independent reference fields and energy only. Choose Automatic for other settings.');
  if (!thermal) for (const label of [p.mean,p.field]) {
    requireValue(!label||p.probes.some(probe=>probe.name===label),'Choose an existing operator in Measurements.');
  }
  const measurements=requests({...p,pairs:new Set(p.pairs)},m,expansion);
  // GLC 0.32.4 defaults all static responses to interaction clusters.
  // Studio's onsite fields repeat within each magnetic cell. They fit the
  // induced-site curvature solver, which can use up to order + 1 sites.
  const response=measurements.find(item=>item.kind==='static_response');
  if (!algo&&kind==='ising'&&order<23&&!dynamics&&
      ['spin','moment','onsite'].includes(response?.operator.kind)) expansion.algorithm='sites';
  if (thermal&&p.covariance) requireValue(p.momenta?.length&&p.momenta.every(vector),
    'Add a momentum for equal-time covariances.');
  // Equal-time covariances are part of the calculation. A dispersion
  // path is a view of the stored hopping and transition series only.
  for (const item of measurements) {
    if (item.momenta) item.momenta=solverMomenta(item.momenta,studio.cell);
  }
  return structuredClone({schema:1,id:m.id,model:m.id,modelSnapshot:m,expansion,measurements});
}

// Keep hkl in the original cell in the editor. GLC uses periodic axes first.
export function solverMomenta(points,cell) {
  if (!cell?.open?.some(Boolean)) return points;
  const axes=[0,1,2],periodic=axes.filter(i=>i<cell.dimension&&!cell.open[i]);
  const basis=periodic.concat(axes.filter(i=>!periodic.includes(i)));
  return points.map(v=>basis.map(i=>v[i]));
}

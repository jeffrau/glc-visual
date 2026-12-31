// Editor recipes. Each selection creates a fresh ordinary model and plan.
// Only explicit model and measurement data cross the solver boundary.
import {defaultPlan,methods} from './plan.js';
import {expandModel} from './model.js';

const diag=(x,y,z)=>[[x,0,0],[0,y,0],[0,0,z]];
const spin=(name='mz',direction=[0,0,1],weights)=>({name,operator:{kind:'spin',direction,
  ...(weights?{weights:Object.fromEntries(weights.map((w,i)=>[i,w]))}:{})}});
const staggered=()=>spin('ms',[0,0,1],[1,-1]);
const moment='observable_per_site';
const ising='ising',field='high_field',thermal='high_temperature';

export const calculations=[
  {id:'square-neel',title:'Square Néel state',name:'Square Heisenberg · Néel order',
    kind:ising,order:8,source:'square_af',
    cue:'Explore the dispersion, staggered moment and its susceptibility.',
    setup:()=>({excitation:true,mean:'ms',field:'ms',probes:[staggered()]})},
  {id:'kitaev-neutrons',title:'Kitaev in a $[111]$ field',name:'Honeycomb Kitaev · [111] field',
    kind:field,order:6,source:'kitaev',
    cue:'Compare the one-particle neutron intensities at $M$ and $M^\\prime$.',
    setup:()=>({excitation:true,neutron:true})},
  {id:'kagome-correlations',title:'Kagome correlations',name:'Kagome antiferromagnet · equal-time correlations',
    kind:thermal,order:11,algorithm:'abstract_graphs',lattice:'kagome',
    cue:'Compare the covariance at $\\Gamma$, $K$, $M$ and $\\Gamma^\\prime$ in that order.',
    setup(m) {
      m.groups[0].J=1;
      return {covariance:true,momenta:[[0,0,0],[2/3,1/3,0],[.5,0,0],[1,0,0]],initial_series:'static_structure_q1_probe0'};
    }},
  {id:'mixed-spin',title:'Mixed-spin chain',name:'Alternating chain · S = ½ and 1',
    kind:ising,order:12,lattice:'chain',
    cue:'Compare the two branches for alternating $S=1/2$ and $S=1$ sites.',
    setup(m) {
      m.sites.push({...structuredClone(m.sites[0]),name:'B',position:[.5,0,0],spin:1,order:[0,0,-1]});
      m.groups[0].links=[{a:0,b:1,shift:[0,0,0]},{a:0,b:1,shift:[-1,0,0]}];
      m.groups[0].J=diag(.4,.4,1);
      return {excitation:true,mean:'ms',probes:[staggered()]};
    }},
  {id:'honeycomb-dm',title:'Honeycomb DM gap',name:'Honeycomb ferromagnet · DM gap',
    kind:field,order:3,source:'honeycomb_dm',
    cue:'Inspect $S^{xx}(\\mathbf q,\\omega)$ at $K$, then turn off the DM interaction.',
    setup:()=>({excitation:true,dsf:true,probes:[{...spin('Sx',[1,0,0]),spectral:true}]})},
  {id:'triangular-120',title:'Triangular $120^\\circ$ order',name:'Triangular antiferromagnet · 120° order',
    kind:ising,order:7,source:'triangular_af',
    cue:'Measure the ordered moment along three different local spin directions.',
    setup(m) {
      m.spin=.5;
      // Matrix of n · S in the Sz basis of each spin-1/2 site.
      const matrices=m.sites.map(({order:[x,y,z]})=>[[z/2,[x/2,-y/2]],[[x/2,y/2],-z/2]]);
      return {mean:'m120',probes:[{name:'m120',operator:{kind:'onsite',matrices}}],initial_series:moment};
    }},
  {id:'classical-spin-ice',title:'Classical spin ice',name:'Classical spin ice · pyrochlore',
    kind:thermal,order:10,lattice:'pyrochlore',
    cue:'Inspect the pyrochlore $\\langle111\\rangle$ axes, then follow susceptibility and entropy.',
    setup(m) {
      m.classical=true;
      m.classicalSpace='classical_ising';
      m.groups[0].J=-1;
      const axes=[[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1]];
      m.sites.forEach((s,i)=>s.constraintAxis=axes[i].map(n=>n/Math.sqrt(3)));
      return {initial_series:'susceptibility_per_site'};
    }},
  {id:'transverse-ising',title:'Transverse-field Ising chain',name:'Transverse-field Ising chain',
    kind:field,order:17,algorithm:'abstract_graphs',lattice:'chain',
    cue:'Follow the single band from the zone centre to the zone edge.',
    setup(m) {
      m.groups[0].J=diag(-1,0,0);
      m.sites[0].field=[0,0,.375]; // g = 2 gives a splitting of 0.75 meV.
      return {excitation:true};
    }},
  {id:'iridium-supercell',title:'$\\mathrm{K_2IrCl_6}$ · type III',name:'K₂IrCl₆ · type-III reference',
    kind:ising,order:5,source:'k2ircl6',
    cue:'Vary the auxiliary field and compare the four-site dispersion at fixed order.',
    setup:()=>({auxiliary_field:1,excitation:true})},
  {id:'spin-one',title:'Spin-1 chain',name:'Spin-1 chain · dipoles and quadrupoles',
    kind:thermal,order:8,lattice:'chain',spin:1,
    cue:'Compare the susceptibilities of $S^z$ and $(S^z)^2-2/3$.',
    setup(m) {
      m.groups[0].J=diag(.5,.5,1);
      m.sites[0].anisotropy=diag(0,0,.25);
      const quadrupole={name:'Qzz',operator:{kind:'onsite',matrices:[diag(1/3,-2/3,1/3)]}};
      return {probes:[quadrupole,spin()],response:'diagonal',initial_series:'susceptibility_0_0_per_site'};
    }},
  {id:'yb-neutrons',title:'$\\mathrm{Yb_2Ti_2O_7}$ · $8$ T along $[001]$',name:'Yb₂Ti₂O₇ · 8 T along [001]',
    kind:field,order:4,source:'yb',
    cue:'Toggle the $\\mathrm{Yb}^{3+}$ form factor and compare weights at fixed energy.',
    setup(m) {
      for(const s of m.sites) s.field=[0,0,.05788382*8];
      return {excitation:true,neutron:true};
    }},
  {id:'stripe-bonds',title:'Square $J_1$–$J_2$ stripes',name:'Square J₁–J₂ · stripe correlations',
    kind:ising,order:6,source:'stripe',
    cue:'Measure $\\mathbf S_i\\cdot\\mathbf S_j$ along a stripe. Try the bonds across it next.',
    setup(m,model) {
      const bonds=expandModel(m,model).bonds.filter(b=>b.a===b.b).map(b=>b.id);
      return {mean:'Cy',probes:[{name:'Cy',operator:{kind:'bond',tensor:1,bonds}}],initial_series:moment};
    }},
  {id:'canted-square',title:'Canted square lattice',name:'Canted square antiferromagnet',
    kind:field,order:5,source:'square_field',
    cue:'Expand the magnetization from tilted reference fields into a uniform physical field.',
    setup(m) {
      for(const s of m.sites) s.referenceStrength=6;
      return {customField:true,mean:'mz',initial_series:moment};
    }},
  {id:'square-thermal',title:'Square thermodynamics',name:'Square Heisenberg · thermodynamics',
    kind:thermal,order:13,algorithm:'abstract_graphs',source:'thermal',
    cue:'Compare heat capacity, uniform susceptibility and nearby Padé approximants.'}
];

export function example_project(id,originals,model_api) {
  const entry=calculations.find(e=>e.id===id);
  if(!entry) throw Error('Unknown calculation example.');
  const {source,lattice,spin=.5,name,kind,order,setup}=entry;
  const original=source&&originals.project(source,{});
  const model=original?.model??originals.lattice(lattice,spin);
  model.name=name;
  const plan={...defaultPlan(),kind,order,customField:false,...setup?.(model,model_api)};
  if(entry.algorithm) plan.algorithms[kind]=entry.algorithm;
  if(plan.excitation&&original?.plan.path) plan.path=original.plan.path;
  return {model,plan};
}

export {methods};

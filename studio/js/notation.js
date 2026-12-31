"use strict";
// Controls use the UI face. All plotted text uses the same STIX face in
// canvas previews, PNG and PDF. Mathematical labels have STIX outlines.
const ui_family=getComputedStyle(document.documentElement).fontFamily;
const canvas_font=(size,weight=400)=>weight+' '+size+'px '+ui_family;
const plot_font=size=>size+'px SwimPlot,serif';
const plot_ready=document.fonts.load(plot_font(16));

// Only authored formulas, numeric output and validated symbols enter KaTeX.
// Its visible HTML is hidden from assistive technology in favour of MathML.
const tex=(source,displayMode=false)=>katex.renderToString(source,{
  output:'htmlAndMathml',strict:'error',trust:false,displayMode
});
const scalar=x=>({α:'\\alpha',β:'\\beta',γ:'\\gamma',δ:'\\delta',Γ:'\\Gamma',Δ:'\\Delta'}[x]||x);
const quantity=x=>String(x).replaceAll('−','-').replaceAll('√3','\\sqrt{3}').replace(/e([+-]?\d+)$/i,'\\times 10^{$1}');
const tuple=v=>'('+v.map(x=>quantity(Model.format(x))).join(',\\,')+')';
const bold=k=>'\\mathbf{'+scalar(k)+'}';
const vector_symbol=k=>k==='n'?'\\hat{'+bold(k)+'}':bold(k);
const component=name=>scalar(name[0])+(name.length>1?'_{'+name.slice(1)+'}':'');
const energy_value=x=>Units.scale(x,Units.e);
const q_value=x=>Units.scale(x,Units.q);
const length_value=x=>Units.scale(x,model.units*Units.l);
const length_label=()=>' <small>('+tex(unit_tex(Units.length))+')</small>';
const angle_label=x=>Units.angle==='°'?decimal(x)+'^\\circ':decimal(x*Units.a)+'\\,\\mathrm{rad}';
const unit_tex=u=>u==='Å'?'\\text{\\char"00C5}':'\\mathrm{'+u.replace('μ','\\mu ')+'}';
const inverse_unit=(u=Units.length)=>unit_tex(u)+'^{-1}';
const reciprocal_unit=()=>'<span class="reciprocal-unit">'+tex(inverse_unit())+'</span>';
const with_unit=(expression,u)=>tex(expression+'\\,'+unit_tex(u));
const distance_label=d=>with_unit('d = '+quantity(fmt(length_value(d))),Units.length);
// Canvas text and plain status messages cannot contain a KaTeX node.
const scientific=value=>String(value).replace(/^(-?[\d.]+)e\+?(-?\d+)$/i,(_,v,e)=>
  v+'×10'+e.replace(/[-0-9]/g,c=>'⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]));
const plain_crystal=info=>info.hm.replaceAll(' ','').replace(/_(\d)/g,(_,i)=>'₀₁₂₃₄₅₆₇₈₉'[i]);
function crystal_label(name) {
  if (!/^[A-Za-z0-9./ _-]+$/.test(name)) return esc(name);
  return tex('\\mathrm{'+name.replaceAll(' ','').replace(/-(\d)/g,'\\overline{$1}')+'}');
}
const magnitude='\\lvert\\mathbf{Q}\\rvert';
function math_name(name) {
  if (/^\([0-9 +−-]+\)$/.test(name)) return tex(quantity(name).replaceAll(' ','\\,'));
  const m=/^([A-Za-zΓΔ])([0-9₀-₉]*)([′']*)$/u.exec(name);
  if (!m && /^[A-Za-z]\d+[a-z]$/.test(name)) return tex(component(name));
  if (!m) return esc(name);
  const index=m[2].replace(/[₀-₉]/g,c=>'₀₁₂₃₄₅₆₇₈₉'.indexOf(c));
  return tex(component(m[1]+index)+m[3].replaceAll('′',"'"));
}
// Example descriptions are authored with inline TeX. Keep titles editable
// and recognize only literal indices, directions, angles and simple symbols.
function example_text(text) {
  return text.split('$').map((s,i)=>i%2?tex(s):esc(s)).join('');
}
function math_title(name,source) {
  // A user title is literal, even if it includes LaTeX delimiters.
  if (source?.symmetry) {
    const group=Symmetry.byModel(source);
    const plain=group&&plain_crystal(group);
    if (group&&name===plain+' model') return crystal_label(group.hm)+' model';
  }
  if (typeof studioApi!=='undefined'&&studioApi?.calculations?.some(c=>c.name===name)) {
    const [title,detail]=name.split(' · ');
    if (detail) return math_title(title)+' · '+example_text(detail
      .replace('S = ½ and 1','$S=1/2$ and $1$').replace('120°','$120^\\circ$')
      .replace('[111]','$[111]$').replace('[001]','$[001]$'));
  }
  const example=Examples.entries.find(e=>name===e.name+' · '+e.subtitle);
  if (example) return math_title(example.name)+' · '+math_title(example.subtitle);
  if (!Examples.entries.some(e=>e.name===name||e.subtitle===name)) return esc(name);
  if (/^(?:[A-Z][a-z]?[₀-₉]*){2,}$/u.test(name)&&/[₀-₉]/u.test(name))
    return tex('\\mathrm{'+name.replace(/[₀-₉]+/gu,s=>'_{'+Array.from(s,c=>'₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join('')+'}')+'}');
  return name.split(/((?<![\p{L}\p{N}])[A-Zψ][₀-₉]+(?![\p{L}\p{N}])|\[\d{3}\]|\d+°|\b[a-z] = \d+\b)/u).map((s,i)=>{
    if (!(i%2)) return esc(s);
    if (s.endsWith('°')) return tex(s.slice(0,-1)+'^\\circ');
    if (/^[A-Zψ]/u.test(s)) return tex((s[0]==='ψ'?'\\psi':s[0])+'_{'+
      [...s.slice(1)].map(c=>'₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join('')+'}');
    return tex(s);
  }).join('');
}
function field_label(field) {
  return math_coord(Model.field_tesla(field).map(x=>Units.scale(x,Units.b)),Units.symbol)+' '+Units.field;
}
function math_coord(v,key) {
  return tex((key?vector_symbol(key)+' = ':'')+tuple(v));
}
// Static TeX outlines keep the same subscripts and accents when a canvas is
// rotated, scaled for high-DPI screens, or exported as an image.
function plot_key(key) {
  if (Units.length==='nm'&&['inverse','powder','Qx','Qy','Qz'].includes(key)) return key+':nm';
  if (Units.energy!=='meV'&&/^(first_moment|symmetrized|both_forms|susceptibility)_(spin|moment)$/.test(key)) return key+':'+Units.energy;
  return key;
}
// Compose the editable HKL expression on a common TeX baseline. Use the
// same outlines in the preview, on the canvas and in vector PDF figures.
function plot_symbol(key) {
  if (!key.startsWith('[')) return plot_tex.symbols[key];
  const paths=[];
  let width=0;
  for (const token of [...key,' ','unit']) {
    if (token===' ') {width+=175;continue;}
    const part=plot_tex.symbols['plane:'+token];
    for (const [id,sx,sy,x,y] of part.paths) paths.push([id,sx,sy,x+width,y]);
    width+=part.bounds[2];
  }
  return {paths,bounds:[0,-716,width,932]};
}
const draw_tex=(()=>{
  const cache=new Map();
  return function(ctx,key,x,y,size,colour='#292929',outline=false) {
    key=plot_key(key);
    const symbol=plot_symbol(key);
    if (!symbol) return false;
    let path=cache.get(key);
    if (!path) {
      path=new Path2D();
      for (const [id,sx,sy,tx,ty] of symbol.paths)
        path.addPath(new Path2D(plot_tex.glyphs[id]),new DOMMatrix([sx,0,0,sy,tx,ty]));
      if (!key.startsWith('[')) cache.set(key,path);
    }
    const [l,t,w,h]=symbol.bounds;
    ctx.save();ctx.translate(x,y);ctx.scale(size/1000,size/1000);ctx.translate(-l-w/2,-t-h/2);
    if (outline) {
      ctx.lineWidth=4000/size;ctx.strokeStyle='white';ctx.lineJoin='round';ctx.stroke(path);
    }
    ctx.fillStyle=colour;ctx.fill(path);ctx.restore();
    return true;
  };
})();
function draw_plane_axis(ctx,label,x,y,room) {
  if (label.startsWith('[')) return draw_tex(ctx,label,x,y,Math.min(16,room*1000/plot_symbol(label).bounds[2]));
  const key=label.split(' ')[0];
  if (key!=='Q') return draw_tex(ctx,key,x,y,16);
  // Oblique Cartesian slabs use a direction projected onto the plane.
  const text=label.slice('Q · '.length,-' (Å⁻¹)'.length);
  ctx.save();ctx.font=plot_font(16);ctx.fillStyle='#292929';
  ctx.textBaseline='middle';ctx.textAlign='center';
  const width=ctx.measureText(text).width;
  draw_tex(ctx,'dot',x-width/2-18,y,16);
  ctx.fillText(text,x-6,y);
  draw_tex(ctx,'inverse',x+width/2+14,y,16);
  ctx.restore();
}

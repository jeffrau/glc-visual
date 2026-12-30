import {presets} from './layout.js';

// Keep Swim Studio's export controls while rendering with Visual's own
// typesetter, trace geometry and vector writers.
const sizes={one:'journal-single',two:'journal-double',screen:'screen',slide:'slide'};
const formats=['PDF','SVG','PNG','TIFF'];

function make_dialog() {
  const dialog=document.createElement('dialog');
  dialog.id='plot-export';
  dialog.setAttribute('aria-labelledby','figure-title');
  dialog.innerHTML=
    '<div class="figure-head">'+
      '<h2 id="figure-title" tabindex="-1" autofocus>Export plot</h2>'+
      '<button class="icon" aria-label="Close" data-close>'+icon('close')+'</button>'+
    '</div>'+
    '<div class="figure-body">'+
      '<div class="figure-left">'+
        '<div id="figure-view"><img id="figure-paper" alt="Preview of the exported figure" hidden></div>'+
        '<div class="figure-details"><span id="figure-caption"></span><output id="figure-info"></output></div>'+
      '</div>'+
      '<fieldset class="figure-controls">'+
        '<div>Format<div class="figure-segment" role="group" aria-label="File format">'+
          formats.map(f=>'<button data-format="'+f.toLowerCase()+'">'+f+'</button>').join('')+
        '</div></div>'+
        '<label>Figure size<select id="figure-size">'+
          '<option value="one">APS single column · 3.375 in</option>'+
          '<option value="two">APS two columns · 7 in</option>'+
          '<option value="screen">Screen · 8 in</option>'+
          '<option value="slide">Slide · 12 in</option>'+
          '<option value="custom">Custom</option>'+
        '</select></label>'+
        '<div class="figure-dims">'+
          '<label>Width<input type="number" id="figure-width" step="any" aria-label="Width in inches"><span>in</span></label>'+
          '<label>Height<input type="number" id="figure-height" step="any" aria-label="Height in inches"><span>in</span></label>'+
        '</div>'+
        '<label>Resolution<select id="figure-dpi"><option value="300">300 dpi</option><option value="600">600 dpi</option></select></label>'+
        '<div class="figure-checks">'+
          '<label><input type="checkbox" id="figure-grid">Grid</label>'+
          '<label><input type="checkbox" id="figure-key">Legend</label>'+
        '</div>'+
        '<div id="figure-warning" role="status" hidden></div>'+
      '</fieldset>'+
    '</div>'+
    '<div class="figure-footer">'+
      '<button id="figure-reset">'+icon('undo')+'Reset</button>'+
      '<button data-close>Cancel</button>'+
      '<button id="figure-save" class="primary" disabled>'+icon('save')+'<span id="figure-action"></span></button>'+
    '</div>';
  document.body.append(dialog);
  return dialog;
}

export function open_plot_export({figure,format,name,download,notice,dpi}) {
  if (!figure||document.querySelector('#plot-export[open]')) return;
  const {spec,render}=figure.print_snapshot();
  const panel=spec.panels[0];
  const dialog=make_dialog();
  const field=id=>dialog.querySelector('#figure-'+id);
  const size=field('size'),width=field('width'),height=field('height'),resolution=field('dpi');
  const paper=field('paper'),info=field('info'),save=field('save'),controls=dialog.querySelector('fieldset');
  const grid=field('grid'),legend=field('key'),warning=field('warning');
  let printer,url,frame,selected,font;
  field('caption').textContent=spec.name;
  legend.parentElement.hidden=!panel.legend?.at;
  function reset() {
    selected=format;
    width.value=spec.size.width;
    height.value=spec.size.height;
    font=spec.style.fontSize;
    size.value=Object.keys(sizes).find(k=>{
      const [w,h]=presets[sizes[k]];
      return w===spec.size.width&&h===spec.size.height;
    })??'custom';
    resolution.value=+(dpi??spec.dpi)===600?'600':'300';
    grid.checked=!!spec.style.grid;
    legend.checked=!!panel.legend?.show;
    update();
  }
  function dispose() {
    cancelAnimationFrame(frame);
    printer?.destroy();
    printer=null;
    if (url) URL.revokeObjectURL(url);
    url=null;
  }
  function warn(message) {
    warning.textContent=message;
    warning.hidden=!message;
  }
  function update() {
    dispose();
    warn('');
    save.disabled=true;
    const raster=selected==='PNG'||selected==='TIFF';
    resolution.parentElement.hidden=!raster;
    for (const button of dialog.querySelectorAll('[data-format]'))
      button.setAttribute('aria-pressed',String(button.dataset.format===selected.toLowerCase()));
    field('action').textContent='Save '+selected;
    const w=width.valueAsNumber,h=height.valueAsNumber,density=Number(resolution.value);
    const x=Math.round(w*density),y=Math.round(h*density);
    const memory=(navigator.deviceMemory||2)*1024**3;
    let error='';
    if (!(w*72>font*6&&h*72>font*4.5)) error='Increase the width or height to leave room for the axis labels.';
    else if (raster&&(x*y*8>memory/2||Math.max(x,y)>32767))
      error='This image is too large. Reduce its dimensions or resolution.';
    if (error) {
      paper.hidden=true;
      info.textContent='';
      warn(error);
      return;
    }
    const layout={...spec,preset:sizes[size.value]??'custom',size:{...spec.size,width:w,height:h},dpi:density,
      style:{...spec.style,fontSize:font,grid:grid.checked},
      panels:[{...panel,legend:{...panel.legend,show:legend.checked}}]};
    info.textContent=raster?x+' × '+y+' px':w+' × '+h+' in';
    frame=requestAnimationFrame(async()=>{
      const preview=printer=render(layout);
      try {
        const svg=await preview.toSVG();
        if (printer!==preview||!dialog.open) return;
        url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
        paper.style.setProperty('--paper-ratio',w/h);
        paper.src=url;
        paper.hidden=false;
        save.disabled=false;
      } catch (error) {
        if (printer!==preview||!dialog.open) return;
        paper.hidden=true;
        warn(error.message);
      }
    });
  }
  field('reset').onclick=reset;
  for (const button of dialog.querySelectorAll('[data-format]')) button.onclick=()=>{
    selected=button.dataset.format.toUpperCase();
    update();
  };
  controls.oninput=({target})=>{
    if (target===size&&size.value!=='custom') {
      [width.value,height.value,font]=presets[sizes[size.value]];
    }
    if (target===width||target===height) size.value='custom';
    update();
  };
  save.onclick=async()=>{
    if (save.disabled||!printer) return;
    save.disabled=controls.disabled=field('reset').disabled=true;
    try {
      const output=await printer['to'+selected]({dpi:Number(resolution.value)});
      if (!dialog.open) return;
      const blob=selected==='SVG'?new Blob([output],{type:'image/svg+xml'}):output;
      download(name+'.'+selected.toLowerCase(),blob);
      dialog.close();
    } catch (error) {
      if (dialog.open) warn(error.message);
    } finally {
      save.disabled=controls.disabled=field('reset').disabled=false;
    }
  };
  dialog.onclose=()=>{dispose();dialog.remove();};
  dialog.showModal();
  reset();
}

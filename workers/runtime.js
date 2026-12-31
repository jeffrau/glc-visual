import createGLC from '../wasm/glc.mjs';
import {digest} from './model-hash.js';
import {cell_geometry,prepare} from './request.js';
import {Results} from './results.js';
import {findShells} from '../src/model/geometry.js';

function shells(model) {
  const {dimension,lattice,position}=cell_geometry(model.cell);
  const sites=model.sites.map((s,i)=>({id:String(i),position:position(s.position)}));
  return findShells({sites,cell:{vectors:lattice,dimension}},3).map(({links})=>
    links.map(({a,b,shift})=>({a:model.sites[a].id,b:model.sites[b].id,shift})));
}

// The browser and Node load the same compiled module and use the same protocol.
export async function startRuntime(manifest, wasmBinary) {
  if (wasmBinary.length!==manifest.bytes || digest(wasmBinary)!==manifest.sha256)
    throw Error('GLC WebAssembly checksum mismatch. Reload the page to update the solver.');
  const engine=await createGLC({wasmBinary});
  const results=new Results();

  // Heap strings also work for large spectra and do not use the Wasm stack.
  function call(request, progress) {
    const pointer=engine.stringToNewUTF8(JSON.stringify(request));
    if (!pointer) throw Error('Insufficient memory to send the request to GLC');
    try {
      engine.progress=progress;
      const text=engine.UTF8ToString(engine._glc_dispatch(pointer));
      if (engine._glc_failed()) throw new Error(text);
      return text;
    } finally {
      engine.progress=null;
      engine._free(pointer);
    }
  }
  const analyze=request=>JSON.parse(call(request));
  const capabilities=analyze({op:'capabilities'});
  if (capabilities.glc!==manifest.glc || capabilities.glcCommit!==manifest.glcCommit ||
      capabilities.arithmetic!=='quad' || capabilities.has_spglib || capabilities.has_openmp)
    throw Error('The GLC build does not match its manifest');
  capabilities.moduleBytes=manifest.bytes;
  capabilities.sha256=manifest.sha256;
  capabilities.emscripten=manifest.emscripten;

  function handle(request, progress) {
    switch(request.op) {
      case 'init':
      case 'capabilities': return capabilities;
      case 'shells': return shells(request.model);
      case 'check': {
        const {description,request:native}=prepare(request.run,
          model=>analyze({op:'classical_info',input:model}));
        return {description,request:native};
      }
      case 'run': {
        const {request:native,sitesText}=prepare(request.run);
        native.limits={...native.limits,threads:1};
        const start=performance.now();
        const text=call({op:'run',input:native},progress);
        return {text,sitesText:sitesText??null,seconds:(performance.now()-start)/1000};
      }
      default: return results.dispatch(request,analyze);
    }
  }

  function dispatch(request,progress) {
    try {
      const value=handle(request,progress);
      return {type:request.op==='init'?'ready':'done',value};
    } catch (error) {
      return {type:'error',error:{type:error.name,message:error.message,traceback:error.stack}};
    }
  }
  return {dispatch,capabilities};
}

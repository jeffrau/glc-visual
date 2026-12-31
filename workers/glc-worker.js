import {startRuntime} from './runtime.js';

async function read(path) {
  const response=await fetch(new URL('../wasm/'+path,import.meta.url),{cache:'no-cache'});
  if (!response.ok) throw Error('Cannot load '+path+' ('+response.status+')');
  return response;
}
async function start() {
  const [manifest,bytes]=await Promise.all([
    read('manifest.json').then(r=>r.json()),read('glc.wasm').then(r=>r.arrayBuffer())
  ]);
  return startRuntime(manifest,new Uint8Array(bytes));
}

let runtime;
async function handle(request) {
  const {id}=request;
  try {
    runtime??=await start();
    const startTime=performance.now();
    const reply=runtime.dispatch(request,(size,count)=>{
      self.postMessage({id,type:'progress',size,count,elapsed:(performance.now()-startTime)/1000});
    });
    self.postMessage({id,...reply});
  } catch (error) {
    self.postMessage({id,type:'error',error:{type:error.name,message:error.message,traceback:error.stack}});
  }
}

// A second request can arrive while the first one is loading the solver.
let queue=Promise.resolve();
self.onmessage=({data})=>{queue=queue.then(()=>handle(data));};

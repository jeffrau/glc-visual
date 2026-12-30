import {persist, recent, getResult, clearHistory} from '../core/database.js';
import {makeProject, resultRecord, pack, unpack} from '../core/store.js';
import {readResult} from '../io/results.js';

const last='glc-visual.studio.last';
const entryId=(key,id)=>JSON.stringify([key,id]);
const uuid=()=>crypto.randomUUID();

// Cache keys omit unused order directions, display units, names and view settings.
// Bond orientation, active operators, limits, fields and site ordering all matter.
export function inputKey({modelSnapshot:m,expansion,measurements,overrides}) {
  const {cell,sites,bonds,mu_b,parameters,field}=m;
  const data={cell,mu_b,parameters,field,sites:sites.map(({label,...s})=>s),
    bonds:bonds.map(({name,...b})=>b),expansion,measurements,overrides};
  return JSON.stringify(data,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}

export function createHistory({manifest,go,download,error}) {
  let current,selected;
  const volatile=new Map(), deleted=new Set();
  try {selected=localStorage.getItem(last);} catch {}
  function select(id) {
    selected=id;
    try {if(id) localStorage.setItem(last,id);else localStorage.removeItem(last);} catch {}
  }
  async function write(key,project,records=[],remove=[]) {
    try {
      if(volatile.has(key)) throw Error('Temporary project');
      await persist(key,project,records,remove);
    } catch {
      if(!project) {volatile.delete(key);return;}
      if(!volatile.has(key)) error('Browser storage unavailable or full. This result is in memory. Export the project before leaving.');
      const files=volatile.get(key)?.records||new Map();
      for (const f of records) files.set(f.id,f);
      for (const id of remove) files.delete(id);
      volatile.set(key,{key,project,records:files,updated:Date.now()});
    }
  }
  const file=(key,id)=>volatile.get(key)?.records.get(id)??getResult(key,id);
  async function history() {
    const saved=await recent().catch(()=>[]);
    const rows=[...volatile.values(),...saved.filter(x=>!volatile.has(x.key))];
    return rows.flatMap(({key,project,updated})=>project.results.map(ref=>{
      const run=project.runs.find(r=>r.result===ref.id);
      const id=entryId(key,ref.id);
      return {id,key,ref,run,project,updated:run?.created||ref.created||updated,name:ref.name||project.name};
    })).filter(e=>!deleted.has(e.id)).sort((a,b)=>b.updated-a.updated);
  }
  async function get(id) {
    const item=(await history()).find(e=>e.id===id);
    if(!item) throw Error('This result is no longer in History.');
    const record=await file(item.key,item.ref.id);
    if(!record) throw Error('Missing saved result.');
    return {...item,record,data:readResult(record.text,record.sitesText)};
  }
  async function open(id,display_ion) {
    current=await get(id);
    if (display_ion!==undefined) current.display_ion=display_ion;
    select(id);go('results');
  }
  async function add(entries,run) {
    const project=makeProject(entries[0].ref.name);
    project.results=entries.map(e=>({...e.ref,created:Date.now()}));
    if(run) project.runs.push({...run,result:project.results[0].id});
    await write(project.id,project,entries.map(e=>e.record));
    await open(entryId(project.id,project.results[0].id));
  }
  async function remove(id) {
    const {project,key,ref,record}=await get(id);
    const next={...project,results:project.results.filter(r=>r.id!==ref.id),
      runs:project.runs.filter(r=>r.result!==ref.id),figures:project.figures.filter(f=>f.result!==ref.id)};
    deleted.add(id);
    await write(key,next.results.length?next:null,[],[ref.id]);
    const active=id===selected;
    if(active) {current=null;select(null);}
    else if(current?.key===key) current.project=next;
    return async()=>{
      const saved=(await history()).find(item=>item.key===key)?.project;
      const restored=saved?{...saved,results:[...saved.results,ref],
        figures:[...saved.figures,...project.figures.filter(f=>f.result===ref.id)],
        runs:[...saved.runs,...project.runs.filter(r=>r.result===ref.id)]}:project;
      await write(key,restored,[record]);
      deleted.delete(id);
      if(active) {current=await get(id);select(id);}
      else if(current?.key===key) current.project=restored;
    };
  }
  return {
    history,get,open,remove,
    async clearAll() {
      const entries=await history();
      await clearHistory().catch(err=>{
        if (entries.some(item=>!volatile.has(item.key))) throw err;
      });
      for (const entry of entries) deleted.add(entry.id);
      volatile.clear();
      current=null;select(null);
    },
    async current() {
      if(current) return current;
      const list=await history();
      const id=list.find(e=>e.id===selected)?.id||list[0]?.id;
      if(id) {current=await get(id);select(id);}
      return current;
    },
    async complete(reply,spec,studio) {
      const entry=resultRecord(reply.text,reply.sitesText);
      await add([entry],{...spec,studio,id:uuid(),status:'complete',seconds:reply.seconds,created:Date.now(),
        revision:manifest.glcCommit,version:manifest.glc,solver:manifest.sha256,input:inputKey(spec)});
    },
    async match(spec,display_ion) {
      const input=inputKey(spec);
      const hit=(await history()).find(({run})=>run?.status==='complete'&&
        run.revision===manifest.glcCommit&&run.solver===manifest.sha256&&run.input===input);
      return hit?()=>open(hit.id,display_ion):null;
    },
    async savePath({key,id,record},path) {
      if (deleted.has(id)) return;
      const {project}=await get(id);
      project.settings.paths={...project.settings.paths,[record.id]:path};
      if (!deleted.has(id)) await write(key,project);
    },
    async saveFigure({key,id},figure) {
      if(deleted.has(id)) return;
      const project=(await history()).find(item=>item.id===id)?.project;
      if(!project) return;
      project.figures=[...project.figures.filter(f=>f.id!==figure.id),figure];
      if(!deleted.has(id)) {
        await write(key,project);
        if(current?.key===key) current.project=project;
      }
    },
    async exportProject({key,id,record}) {
      const {project}=await get(id);
      const files=await Promise.all(project.results.map(ref=>ref.id===record.id?record:file(key,ref.id)));
      download(project.name+'.glcproj',await pack(project,files));
    },
    async importArchive(blob) {
      const {project,records}=await unpack(blob),key=uuid();
      if(!project.results.length) throw Error('This archive has no results.');
      await write(key,project,records);
      await open(entryId(key,project.results[0].id));
    },
    async importResults(files) {
      const entries=[];
      for(const file of files) {
        if(file.name.endsWith('.sites.json')) continue;
        const map=files.find(f=>f.name===file.name+'.sites.json');
        entries.push(resultRecord(await file.text(),map?await map.text():null));
      }
      if(!entries.length) throw Error('Select a result with its companion .sites.json file.');
      await add(entries);
    }
  };
}

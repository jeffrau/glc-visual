import {readFile,copyFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const [glc,glcCommit,emscripten,dir]=process.argv.slice(2);
const bytes=await readFile(dir+'/glc.wasm');
const sha256=createHash('sha256').update(bytes).digest('hex');
const manifest={glc,glcCommit,emscripten,bytes:bytes.length,sha256};
for(const file of ['glc.mjs','glc.wasm']) await copyFile(dir+'/'+file,'wasm/'+file);
await writeFile('wasm/manifest.json',JSON.stringify(manifest,null,2)+'\n');

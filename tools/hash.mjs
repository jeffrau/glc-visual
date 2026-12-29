// Small synchronous digest for native grouped-site maps and solver validation.
import {build} from 'esbuild';
import {copyFile} from 'node:fs/promises';

await build({
  stdin:{contents:"export {sha256} from '@noble/hashes/sha2.js';",resolveDir:process.cwd()},
  outfile:'vendor/sha256.js',format:'esm',bundle:true,minify:true,target:'es2022',
  banner:{js:'// @noble/hashes — see noble-hashes-LICENSE.txt'}
});
await copyFile('node_modules/@noble/hashes/LICENSE','vendor/noble-hashes-LICENSE.txt');

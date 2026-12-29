// Refresh the browser files in the website root after updating package-lock.json.
import './mathjax.mjs';
import './three.mjs';
import './hash.mjs';
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

await mkdir('vendor/fonts',{recursive:true});
for (const pkg of ['katex','@fontsource/stix-two-text']) {
  await copyFile('node_modules/'+pkg+'/LICENSE','vendor/'+pkg.split('/').at(-1)+'-LICENSE.txt');
}

await build({
  entryPoints: {
    katex:'node_modules/katex/dist/katex.mjs'
  },
  supported:{'template-literal':false},
  outdir:'vendor', format:'esm', target:'es2022', minify:true, legalComments:'inline'
});

const css = await readFile('node_modules/katex/dist/katex.min.css','utf8');
await writeFile('vendor/katex.css',css.replace(/,url\([^)]+\.(woff|ttf)\) format\("[^"]+"\)/g,''));
const stix = await readFile('katex-stix.css','utf8');
for (const dir of ['node_modules/katex/dist/fonts','node_modules/@fontsource/stix-two-text/files']) {
  for (const name of await readdir(dir)) {
    if (name.endsWith('.woff2') && (css.includes(name) || stix.includes(name)))
      await copyFile(dir+'/'+name,'vendor/fonts/'+name);
  }
}

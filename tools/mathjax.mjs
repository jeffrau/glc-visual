// Bundle the same SVG/TeX renderer and glyphs under the app's own path, so
// plot labels and completed result files work without contacting a CDN.
import {copyFile, mkdir, readdir} from 'node:fs/promises';
const root='vendor/mathjax/';
const stix='@mathjax/mathjax-stix2-font';
for (const sub of ['input/tex/extensions','svg/dynamic','sre/mathmaps']) await mkdir(root+sub,{recursive:true});
const copy=(pkg,file,name=file)=>copyFile('node_modules/'+pkg+'/'+file,root+name);
await copy('mathjax','LICENSE','LICENSE.txt');
await copy('@fontsource/stix-two-text','LICENSE','STIX-LICENSE.txt');
await copy(stix,'tex-mml-svg-mathjax-stix2.js');
await copy('mathjax','sre/speech-worker.js');
for (const name of ['base','en','nemeth']) await copy('mathjax','sre/mathmaps/'+name+'.json');
for (const name of await readdir('node_modules/'+stix+'/svg/dynamic')) {
  if (name.endsWith('.js')) await copy(stix,'svg/dynamic/'+name);
}
for (const name of ['boldsymbol','braket','textmacros']) await copy('mathjax','input/tex/extensions/'+name+'.js');

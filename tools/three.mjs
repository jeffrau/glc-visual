// Bundle the subset used in GLC Visual / Vista as a classic script for file://.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {copyFileSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const dir=resolve(process.argv[2]||'node_modules');
const {buildSync}=createRequire(import.meta.url)(resolve(dir,'esbuild'));
const pkg=JSON.parse(readFileSync(resolve(dir,'three/package.json')));
if(pkg.version!=='0.170.0') throw Error('This viewer uses three@0.170.0.');
const dest=fileURLToPath(new URL('../studio/js/',import.meta.url));
buildSync({
  stdin:{resolveDir:resolve(dir,'..'),contents:`export {
    WebGLRenderer, Scene, Color, HemisphereLight, DirectionalLight, OrthographicCamera,
    SphereGeometry, CylinderGeometry, ConeGeometry, TorusGeometry, MeshPhongMaterial,
    InstancedMesh, InstancedBufferAttribute, Raycaster, Vector2, Vector3, Matrix4, Matrix3, Quaternion
  } from 'three';`},
  format:'iife',globalName:'StudioThree',bundle:true,minify:true,legalComments:'inline',
  outfile:resolve(dest,'three.js'),banner:{js:'// three.js r170. See Three-LICENSE.txt. Rebuild via tools/three.mjs.'}
});
copyFileSync(resolve(dir,'three/LICENSE'),resolve(dest,'Three-LICENSE.txt'));

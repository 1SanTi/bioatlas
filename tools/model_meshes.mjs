/* node tools/model_meshes.mjs <temporary output directory>, from the project root.
   Reuse the same unlit geometry recipes and coordinate system as the offline fallback. */
import * as THREE from '../vendor/three.module.min.js';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';
const dir = process.argv[2];
mkdirSync(dir,{recursive:true});
const src=readFileSync('models3d.js','utf8');
const recipes=src.slice(src.indexOf('  const S = (o)'),src.indexOf('  const META ='));
const builders=vm.runInNewContext(recipes+'\nBUILDERS', {THREE,clamp:THREE.MathUtils.clamp});
for(const [id,build] of Object.entries(builders)) {
  if (id.endsWith('-cell')) continue;
  const g=new THREE.Group(), groups=new Map();
  build(g);
  g.updateMatrixWorld();
  const point=new THREE.Vector3(), rgb=new THREE.Color(), transform=new THREE.Matrix4();
  g.traverse(o=>{
    if (!o.isMesh) return;
    const m=o.material, geo=o.geometry, pos=geo.attributes.position;
    for(let i=0;i<(o.isInstancedMesh?o.count:1);i++) {
      if (o.isInstancedMesh) {
        o.getMatrixAt(i,transform);
        transform.premultiply(o.matrixWorld);
        o.getColorAt(i,rgb);
      } else {
        transform.copy(o.matrixWorld);
        rgb.copy(m.color);
      }
      const color=[...rgb.toArray(),m.transparent?m.opacity:1], key=color.join(',');
      if (!groups.has(key)) groups.set(key,{color,verts:[],faces:[]});
      const {verts,faces}=groups.get(key),offset=verts.length;
      for (let k=0;k<pos.count;k++){
        point.fromBufferAttribute(pos,k).applyMatrix4(transform);
        verts.push([point.x,-point.z,point.y].map(x=>+x.toFixed(6)));
      }
      for(let k=0;k<(geo.index?.count||pos.count);k+=3){
        faces.push([k,k+1,k+2].map(n=>offset+(geo.index?geo.index.getX(n):n)));
      }
    }
  });
  writeFileSync(join(dir,id+'.json'),JSON.stringify([...groups.values()]));
}

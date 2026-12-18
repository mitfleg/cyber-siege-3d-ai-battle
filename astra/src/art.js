import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function seeded(seed=17) {
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
export function texture(w,h,draw) {
  const el=document.createElement('canvas');
  el.width=w; el.height=h;
  draw(el.getContext('2d'),w,h);
  const tex=new T.CanvasTexture(el);
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=8;
  return tex;
}
export function gradient(c,x,y,r,color,falloff=0.35) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color+'ff');
  g.addColorStop(falloff,color+'58');
  g.addColorStop(1,color+'00');
  c.fillStyle=g;
  c.fillRect(x-r,y-r,r*2,r*2);
}
export const soft=texture(128,128,c=>gradient(c,64,64,64,'#ffffff',0.22));
const glowColors=new Map();
export function glow(parent,color,size,x=0,y=0,z=0,alpha=0.65){
  const key=color+'-'+alpha;
  if(!glowColors.has(key)) glowColors.set(key,new T.SpriteMaterial({
    map:soft,color,opacity:alpha,transparent:true,blending:T.AdditiveBlending,depthWrite:false
  }));
  const sp=new T.Sprite(glowColors.get(key));
  sp.scale.setScalar(size);
  sp.position.set(x,y,z);
  parent.add(sp);
  return sp;
}

const boxes=new Map(), mats=new Map();
export const plain=(color,lit=false)=>{
  const key=color+'-'+lit;
  if(!mats.has(key)) mats.set(key,lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:0.58,metalness:0.26}));
  return mats.get(key);
};
export function mesh(parent,geo,mat,x=0,y=0,z=0){
  const obj=new T.Mesh(geo,mat);
  obj.position.set(x,y,z);
  parent.add(obj);
  return obj;
}
export const cube = new T.BoxGeometry();
export function box(parent,s,mat,x=0,y=0,z=0,r=0){
  const key=s+'-'+r;
  if(r && !boxes.has(key)) boxes.set(key,new RoundedBoxGeometry(...s,1,r));
  const obj=mesh(parent,r?boxes.get(key):cube,mat,x,y,z);
  if(!r) obj.scale.set(...s);
  return obj;
}
export const cyan=plain(0x69faff,true), amber=plain(0xff962c,true), red=plain(0xff2537,true);
export const graphite=plain(0x192339), black=plain(0x080e1a), alloy=plain(0x657a93);

// Bake only rigid, untextured trim. Its two materials differ just in lighting.
// Geometry shared with physics models is never transformed in place.
export function bakeTrim(group){
  group.updateMatrixWorld(true);
  const batches=new Map(),parts=[];
  group.traverse(obj=>{
    if(!obj.isMesh||obj.material.map)return;
    const key=obj.material.type;
    if(!batches.has(key)){
      const material=obj.material.clone();
      material.color.set(0xffffff);
      material.vertexColors=true;
      batches.set(key,{material,shapes:[]});
    }
    const geometry=obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry.clone();
    geometry.applyMatrix4(obj.matrixWorld);
    const colors=new Float32Array(3*geometry.attributes.position.count);
    for(let i=0;i<colors.length;i+=3)obj.material.color.toArray(colors,i);
    geometry.setAttribute('color',new T.BufferAttribute(colors,3));
    batches.get(key).shapes.push(geometry);
    parts.push(obj);
  });
  for(const part of parts)part.removeFromParent();
  for(const {material,shapes} of batches.values())mesh(group,mergeGeometries(shapes),material);
}

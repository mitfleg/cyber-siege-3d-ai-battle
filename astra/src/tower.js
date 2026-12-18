import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { texture, plain, gradient, cube, glow, cyan, graphite, amber } from './art.js';
import { surface } from './models.js';

// Emissive details live on the surfaces, not in thousands of trim meshes.
function facade(){
  return texture(256,224,(c,w,h)=>{
    const fill=c.createLinearGradient(0,0,0,h);
    for(const [p,col] of [[0,'#6dfdff'],[0.09,'#0aadf0'],[0.32,'#065fa8'],[0.76,'#102d68'],[1,'#11bfff']])fill.addColorStop(p,col);
    c.fillStyle=fill;c.fillRect(0,0,w,h);
    c.strokeStyle='#7feeff61';c.lineWidth=1.4;
    for(let i=0;i<12;i++)for(let j=-1;j<9;j++){
      c.beginPath();
      for(let k=0;k<=6;k++)c.lineTo(i*24+16*Math.cos(k*Math.PI/3),(j+i%2*0.5)*27.71+16*Math.sin(k*Math.PI/3));
      c.stroke();
    }
    c.fillStyle='#97faff26';c.beginPath();
    c.moveTo(148,0);c.lineTo(209,0);c.lineTo(88,h);c.lineTo(27,h);c.fill();
    c.lineWidth=8;c.strokeStyle='#9affff';c.strokeRect(4,4,w-8,h-8);
    c.fillStyle='#baffff';c.fillRect(125,0,6,h);
    c.fillStyle='#21b6dc';c.fillRect(132,0,2,h);
  });
}

function deck(){
  return texture(512,64,(c,w,h)=>{
    c.fillStyle='#111d30';c.fillRect(0,0,w,h);
    c.lineWidth=7;c.strokeStyle='#536984';c.beginPath();
    for(let x=0;x<=w;x+=32)c.lineTo(x,x%64===0?12:52);
    c.stroke();c.fillStyle='#8594ae';c.fillRect(0,2,w,4);
    c.fillStyle='#071222';c.fillRect(0,h-11,w,12);
    c.fillStyle='#55fdff';c.fillRect(0,h-9,w,5);
    for(const x of [0,416]){
      c.fillStyle='#202f40';c.fillRect(x,0,96,h);
      c.save();c.translate(x+9,15);c.transform(1,0,-0.43,1,0,0);
      c.fillStyle='#ff9e23';
      for(let i=0;i<5;i++)c.fillRect(11+i*15,0,9,29);
      c.restore();
    }
  });
}

function reactor(){
  return texture(256,256,(c,w,h)=>{
    c.fillStyle='#251930';c.fillRect(0,0,w,h);
    c.translate(128,128);
    for(const [r,col] of [[122,'#75122b'],[113,'#ff3a43'],[102,'#410c21'],[91,'#ff0615'],[72,'#ffa26f'],[65,'#fe1234'],[42,'#fff6b0']]){
      c.fillStyle=col;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();
    }
    for(let i=0;i<4;i++){
      c.rotate(Math.PI/2);
      c.fillStyle='#09121e';c.fillRect(62,62,58,58);
      c.fillStyle='#ff4560';c.fillRect(76,78,34,13);
    }
    gradient(c,0,0,94,'#ffffff');
  });
}

function crest(){
  return texture(512,192,(c,w,h)=>{
    c.fillStyle='#142339';c.fillRect(0,0,w,h);
    c.strokeStyle='#657790';c.lineWidth=16;c.strokeRect(0,0,w,h);
    c.fillStyle='#ff9729';c.fillRect(20,16,10,160);c.fillRect(482,16,10,160);
    c.font='900 172px Arial,sans-serif';c.textAlign='center';c.fillStyle='#eaffff';
    c.fillText('500',256,157);
  });
}

const matrix=new T.Matrix4(),quat=new T.Quaternion(),size=new T.Vector3(),position=new T.Vector3();
const paint=map=>new T.MeshBasicMaterial({map});
const bevel=new RoundedBoxGeometry(1,1,1,1,0.064);

export class TowerView {
  constructor(){
    this.group=new T.Group();
    this.batches=[];
    const batch=(geo,mat,limit,shadows=false)=>{
      const instances=new T.InstancedMesh(geo,mat,limit);
      instances.instanceMatrix.setUsage(T.DynamicDrawUsage);
      instances.frustumCulled=false;
      instances.count=0;
      instances.castShadow=shadows;
      this.group.add(instances);
      this.batches.push(instances);
      return instances;
    };
    this.concrete=batch(bevel,surface('pier',0.84,2.2,0),200,true);
    this.steel=batch(bevel,paint(deck()),50,true);
    this.glass=batch(cube,new T.MeshBasicMaterial({map:facade(),transparent:true,opacity:0.78}),240);
    this.core=batch(bevel,paint(reactor()),10,true);
    this.chips=batch(new T.TetrahedronGeometry(0.7),cyan,112);
    this.armor=batch(bevel,plain(0x54647c),48);
    this.posts=batch(cube,graphite,20);
    this.lights=batch(cube,amber,24);
    this.badge=batch(bevel,paint(crest()),1);
    this.flare=Array.from({length:10},()=>glow(this.group,0xff1528,4.2,0,0,0,0.76));
    this.dirty=true;
  }
  write(batch){
    matrix.compose(position,quat,size);
    batch.setMatrixAt(batch.count++,matrix);
  }
  trim(batch,x,y,z,w,h,d){
    position.set(x,y,z).applyQuaternion(quat).add(this.origin);
    size.set(w,h,d);
    this.write(batch);
  }
  draw(b,time){
    this.origin=b.position;
    position.copy(b.position);
    quat.copy(b.quaternion);
    size.set(b.size[0],b.size[1],b.size[2]);
    if(b.kind==='core'){
      if(b.fuse)size.multiplyScalar(1+0.06*Math.sin(time*63));
      const sprite=this.flare[this.core.count];
      sprite.visible=true;
      sprite.position.set(0,0,1.12).applyQuaternion(quat).add(position);
    }
    this.write(b.kind==='debris'?this.chips:this[b.kind]);
    if(b.style==='spire'){
      for(const s of [-1,1]){
        this.trim(this.armor,1.52*s,0.53,0,0.89,0.6,4.72);
        this.trim(this.lights,1.52*s,0.53,2.37,0.64,0.12,0.026);
      }
      const x=Math.sign(b.home.x)*1.48;
      this.trim(this.posts,x,1.82,-1.1,0.11,2.1,0.11);
      this.trim(this.lights,x,2.89,-1.1,0.15,0.19,0.15);
    }else if(b.style==='crest'){
      this.trim(this.badge,0,1,-0.2,4.2,1.54,4.5);
      this.trim(this.lights,0,1.81,-0.2,4.32,0.11,4.6);
    }
  }
  sync(sim){
    if(!this.dirty && !sim.shots)return;
    this.dirty=false;
    for(const batch of this.batches)batch.count=0;
    for(const sprite of this.flare)sprite.visible=false;
    for(const set of [sim.blocks,sim.rubble,sim.debris]){
      for(const body of set)this.draw(body,sim.time);
    }
    for(const batch of this.batches){
      if(batch.count)batch.instanceMatrix.needsUpdate=true;
      batch.visible=batch.count>0;
    }
  }
}

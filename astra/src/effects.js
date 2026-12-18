import * as T from 'three';
import { glow, mesh, soft, plain } from './art.js';
import { ammoColors } from './models.js';
const ring=new T.TorusGeometry(1,0.019,6,56);
const sphere=new T.SphereGeometry(1,24,16);
const random=()=>Math.random()*2-1;

// A pair of very bright fronts with a wide, soft luminous wake. All
// bursts share the same buffers and shaders, including chain reactions.
const shell=new T.RingGeometry(0.58,1,112,1);
function shockMaterial(color){
  return new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color(color)},opacity:{value:1}},
    side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 xy;
      void main(){
        xy=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 xy;
      uniform vec3 tint;
      uniform float opacity;
      void main(){
        float r=length(xy);
        float rim=exp(-abs(r-.929)*150.);
        float glow=exp(-abs(r-.929)*26.);
        float echo=exp(-abs(r-.817)*134.);
        gl_FragColor=vec4(tint*(glow*1.2+echo*.48)+vec3(1.,.95,.84)*rim,opacity);
      }`
  });
}
const fireWave=shockMaterial(0xff5314),ionWave=shockMaterial(0x008aff);

// Camera-facing quads for the high-volume particles in the stress test.
const billboard=new T.PlaneGeometry();
function sprites(scene,light){
  const mat=new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false,
    blending:light?T.AdditiveBlending:T.NormalBlending,
    color:light?0xffffff:0x282f45,opacity:light?0.89:0.64});
  const batch=new T.InstancedMesh(billboard,mat,light?960:224);
  batch.frustumCulled=false;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  batch.count=0;
  batch.visible=false;
  scene.add(batch);
  return batch;
}
const forward=new T.Vector3(0,0,1),direction=new T.Vector3();
export class Effects {
  constructor(scene){
    this.group=new T.Group();scene.add(this.group);
    this.light=new T.PointLight(0xff7020,0,16);scene.add(this.light);
    this.parts=[];
    this.shake=0;this.kick=0;
    this.smoke=new T.SpriteMaterial({map:soft,color:0x282f45,opacity:0.64,transparent:true,depthWrite:false});
    this.sparks=new T.InstancedMesh(new T.BoxGeometry(0.041,0.041,0.31),plain(0xffffff,true),450);
    this.sparks.frustumCulled=false;
    this.sparks.count=0;
    this.temp=new T.Object3D();
    this.trails=sprites(scene,true);
    this.clouds=sprites(scene,false);
    this.inks=ammoColors.map(c=>new T.Color(c));
    scene.add(this.sparks);
  }
  clear(){
    this.group.clear();
    this.trails.count=this.clouds.count=0;
    this.trails.visible=this.clouds.visible=false;
    this.parts.length=this.sparks.count=this.light.intensity=this.shake=this.kick=0;
  }
  add(obj,p,life,size,v,type){
    if(obj){
      obj.position.copy(p);obj.scale.setScalar(size);
      this.group.add(obj);
    }
    this.parts.push({obj,p:new T.Vector3().copy(p),life,max:life,size,v,type});
  }
  flash(p,life,size,color){
    if(!this.fast){
      this.add(glow(this.group,color,1,0,0,0,1),p,life,size,null,'flash');
      return;
    }
    this.add(null,p,life,size,null,'flash');
    this.parts.at(-1).color=color.isColor?color:new T.Color(color);
  }
  event(name,p){
    if(name==='shoot'){
      this.shake=0.052;this.kick=0.48;
      this.flash(p,0.15,3.4,0xff821a);return;
    }
    if(name==='well'){
      const center=new T.Group();
      mesh(center,sphere,plain(0x070112,true));
      glow(center,0x9413ff,7,0,0,0,1);
      for(let i=0;i<6;i++){
        const hoop=mesh(center,ring,plain(i%2?0xc066ff:0x6921ff,true));
        hoop.scale.setScalar(1.15+i*0.25);
        hoop.rotation.set(0.5+i*0.33,i*0.2,i);
      }
      this.add(center,p,1.2,1,null,'well');
      return;
    }
    if(name==='warning')return;
    const energy=name==='shieldBreak'||name==='intercept';
    const violent=name==='reactor'||name==='bossDown';
    const big=violent||energy||['blast','lost','playerHit'].includes(name);
    const glass=name==='shatter';
    const color=energy||glass||name==='split'?0x73edff:0xff9827;
    if(big){
      this.shake=violent?0.32:0.16;
      this.light.color.set(energy?0x3fcdff:0xff7020);
      this.light.position.copy(p);this.light.intensity=330;
      this.flash(p,0.68,22,energy?0x0a95ff:0xff4513);
      this.flash(p,0.4,13,energy?0xa8faff:0xffde89);
      if(violent||energy){
        const size=name==='bossDown'?16:violent?11:6;
        for(const tilt of [0.28,1.35]){
          const wave=mesh(this.group,shell,energy?ionWave:fireWave);
          wave.rotation.set(tilt,0.21,0);
          wave.onBeforeRender=()=>{
            wave.material.uniforms.opacity.value=wave.userData.opacity;
            wave.material.uniformsNeedUpdate=true;
          };
          this.add(wave,p,tilt>1?0.53:0.4,size*(tilt>1?1:0.78),null,'wave');
        }
      }else{
        const wave=mesh(this.group,ring,plain(0xffc477,true));wave.rotation.x=Math.PI/2;
        this.add(wave,p,0.31,8,null,'ring');
      }
    }
    if(this.parts.length>700&&!big)return;
    for(let i=0;i<(violent?125:big?70:glass?11:7);i++){
      const v=new T.Vector3(random(),random()+0.42,random()).multiplyScalar((big?19:8)*Math.random()+2);
      this.add(null,p,0.15+Math.random()*(big?1:0.45),Math.random()+0.55,v,'spark');
      this.parts.at(-1).color=new T.Color(i%4===0?0xfffbe6:color);
    }
    if(!glass&&!energy&&name!=='plasma') for(let i=0;i<(big?11:3);i++){
      this.add(this.fast?null:new T.Sprite(this.smoke),p,0.72+Math.random()*1.1,big?7:3,
        new T.Vector3(random(),1.1+Math.random(),random()).multiplyScalar(1.7),'smoke');
    }
  }
  update(dt,projectiles,camera){
    this.light.intensity*=Math.exp(-dt*7);
    this.shake*=Math.exp(-dt*6);
    this.kick*=Math.exp(-dt*9);
    for(const b of projectiles){
      if(b.spent||b.sleepState===2) continue;
      if(this.fast){
        this.flash(b.position,0.31,b.size[0]*4,this.inks[b.ammo]);
        continue;
      }
      const trail=glow(this.group,ammoColors[b.ammo],1,0,0,0,0.86);
      this.add(trail,b.position,0.31,b.size[0]*4,null,'flash');
    }
    const temp=this.temp;
    this.trails.count=this.clouds.count=0;
    let count=0;
    this.parts=this.parts.filter(o=>{
      o.life-=dt;
      if(o.life<=0){if(o.obj)this.group.remove(o.obj);return false}
      const t=o.life/o.max;
      if(o.v)o.p.addScaledVector(o.v,dt);
      if(o.type==='spark'){
        if(count>=450)return false;
        o.v.y-=dt*14;
        temp.position.copy(o.p);
        temp.quaternion.setFromUnitVectors(forward,direction.copy(o.v).normalize());
        temp.scale.setScalar(o.size*Math.sqrt(t));temp.updateMatrix();
        this.sparks.setMatrixAt(count,temp.matrix);this.sparks.setColorAt(count++,o.color);
      }else if(!o.obj){
        const smoke=o.type==='smoke';
        const batch=smoke?this.clouds:this.trails;
        if(batch.count>=batch.instanceMatrix.count)return false;
        temp.position.copy(o.p);temp.quaternion.copy(camera.quaternion);
        temp.scale.setScalar(o.size*(smoke?Math.sin(Math.PI*t):t));temp.updateMatrix();
        if(!smoke)batch.setColorAt(batch.count,o.color);
        batch.setMatrixAt(batch.count++,temp.matrix);
      }else if(o.type==='wave'){
        o.obj.scale.setScalar(o.size*(1-t*t));
        o.obj.userData.opacity=Math.min(1,3*t);
      }else if(o.type==='well'){
        o.obj.rotation.y+=dt*6;o.obj.rotation.z+=dt*3;
        o.obj.scale.setScalar(1+Math.sin(t*39)*0.11);
      }else{
        o.obj.position.copy(o.p);
        o.obj.scale.setScalar(o.size*(o.type==='ring'?1-t:o.type==='smoke'?Math.sin(Math.PI*t):t));
      }
      return true;
    });
    for(const batch of [this.trails,this.clouds]){
      batch.visible=batch.count>0;
      if(!batch.visible)continue;
      batch.instanceMatrix.clearUpdateRanges();
      batch.instanceMatrix.addUpdateRange(0,batch.count*16);
      batch.instanceMatrix.needsUpdate=true;
      if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
    }
    this.sparks.count=count;
    this.sparks.instanceMatrix.needsUpdate=true;
    if(count)this.sparks.instanceColor.needsUpdate=true;
  }
}

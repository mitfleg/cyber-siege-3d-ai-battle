import * as T from 'three';
import { gravity, solution, splitTime, submunition, ballRadius } from './physics.js';
import { plain, glow } from './art.js';
import { cannon } from './models.js';
import { el } from './hud.js';

const offset=new T.Vector3(),point=new T.Vector3(),local=new T.Ray();
const ray=new T.Ray(),hit=new T.Vector3(),target=new T.Vector3();
const up=new T.Vector3(0,1,0);
const bounds=new T.Box3(),half=new T.Vector3();
const delta=new T.Vector3();
const floor=new T.Plane(up,0);

function cast(origin,dir,limit,blocks,radius){
  ray.set(origin,dir);
  floor.constant=-radius;
  if(ray.intersectPlane(floor,point)){
    const d=origin.distanceTo(point);
    if(d<limit)limit=d;
  }
  for(const b of blocks){
    const reach=limit+b.boundingRadius+radius;
    if(origin.distanceToSquared(b.position)>reach*reach)continue;
    local.origin.subVectors(origin,b.position).applyQuaternion(b.inverse);
    local.direction.copy(dir).applyQuaternion(b.inverse);
    half.set(...b.size).multiplyScalar(0.5).addScalar(radius);
    bounds.min.copy(half).negate();bounds.max.copy(half);
    if(local.intersectBox(bounds,hit))limit=Math.min(limit,local.origin.distanceTo(hit));
  }
  return limit;
}
function at(path,t,out){
  return out.copy(path.start).addScaledVector(path.vel,t).addScaledVector(up,-gravity*t*t/2);
}

// Walk short arc segments in local box coordinates, including shot radius.
function track(path,blocks,radius,end){
  let t=0;
  end.copy(path.start);
  for(let i=0;i<140;i++){
    const dt=0.036;
    at(path,t+dt,point);
    delta.subVectors(point,end);
    const len=delta.length();
    delta.normalize();
    const d=cast(end,delta,len,blocks,radius);
    end.addScaledVector(delta,d);
    t+=dt*d/len;
    if(d<len-1e-6)break;
  }
  return t;
}

const axis=new T.Vector3(0,0,-1);
const rotation=new T.Quaternion();
const middle=new T.Vector3(),childEnd=new T.Vector3();
const sightPlane=new T.Vector3(0,4,0);
// Solve for the first time at which the ball and the travelling charge
// can occupy the same point. The outgoing ball still uses normal gravity.
function intercept(muzzle,plasma,power,remaining){
  const future=new T.Vector3();
  const gap=t=>{
    future.copy(plasma.position).addScaledVector(plasma.velocity,t);
    return solution(muzzle,future,power).time-t;
  };
  let a=0,b=0;
  do{
    a=b;b=Math.min(remaining,b+0.04);
    if(gap(b)<=0){
      for(let i=0;i<12;i++){
        const m=(a+b)/2;
        if(gap(m)>0)a=m;
        else b=m;
      }
      gap(b);
      const shot=solution(muzzle,future,power);
      return shot.reachable?shot:null;
    }
  }while(b<remaining);
  return null;
}

export class Aim {
  constructor(scene){
    this.gun=cannon();
    this.dots=new T.InstancedMesh(new T.SphereGeometry(1,8,6),plain(0xb6ffff,true),192);
    this.dots.frustumCulled=false;
    this.dot=new T.Object3D();
    this.marker=glow(scene,0x24efff,1.25,0,0,0,0.98);
    scene.add(this.gun,this.dots);
    this.ndc=new T.Vector2();
    this.end=new T.Vector3();
    this.muzzle=new T.Vector3();
    this.reticle=el('reticle');
    this.pointer=el('pointer');
    this.notice=el('notice');
    this.spread=[-1,1].map(()=>glow(scene,0x14eeff,1.55,0,0,0,0.97));
  }
  reset(){
    this.ndc.set(0,-0.014);
  }
  update(sim,cam,ammo,kick,time){
    // Broken concrete and steel still obstruct the shot after the collapse.
    const targets=sim.rubble.size?[...sim.blocks,...sim.rubble]:sim.blocks;
    for(const b of targets){
      b.inverse??=new T.Quaternion();
      b.inverse.copy(b.quaternion).invert();
    }
    const forward=offset.set(this.ndc.x,this.ndc.y,0.5).unproject(cam).sub(cam.position).normalize();
    const max=cam.position.distanceTo(sightPlane);
    const depth=cast(cam.position,forward,max+16,targets,0);
    target.copy(cam.position).addScaledVector(forward,depth===max+16?max:depth);
    const power=Number(el('power').value);
    const plasma=sim.duel?.plasma;
    const scale=Math.tan(cam.fov*Math.PI/360)/Math.tan(19*Math.PI/180);
    this.gun.scale.setScalar(scale);
    if(sim.duel)this.muzzle.copy(sim.duel.player);
    else this.muzzle.set(0,-2.13*scale,-9.6).applyQuaternion(cam.quaternion).add(cam.position);
    let interception=null;
    if(plasma){
      ray.set(cam.position,forward);
      if(ray.distanceToPoint(point.copy(plasma.position))<1.36){
        interception=intercept(this.muzzle,plasma,power,plasma.expires-sim.time);
      }
    }
    const path=this.path=interception??solution(this.muzzle,target,power);
    const dir=offset.copy(path.vel).normalize();
    this.gun.position.copy(this.muzzle).addScaledVector(dir,-kick);
    // Keep the barrel upright even on the far side of the arena.
    dir.applyQuaternion(rotation.copy(cam.quaternion).invert());
    this.gun.quaternion.setFromUnitVectors(axis,dir).premultiply(cam.quaternion);
    const end=this.end;
    let t=track(path,targets,ballRadius[ammo],end);
    if(interception && t>=path.time){
      t=path.time;
      at(path,t,end);
    }else interception=null;
    this.marker.position.copy(end);
    const screen=offset.copy(end).project(cam);
    this.reticle.style.left=(screen.x+1)*50+'%';
    this.reticle.style.top=(1-screen.y)*50+'%';
    this.reticle.style.color=interception?'#52ffff':target.distanceTo(end)>2?'#ffb046':'#fff';
    this.pointer.hidden=Math.hypot((screen.x-this.ndc.x)*innerWidth,(screen.y-this.ndc.y)*innerHeight)<56;
    if(!this.pointer.hidden){
      this.pointer.style.left=(this.ndc.x+1)*50+'%';
      this.pointer.style.top=(1-this.ndc.y)*50+'%';
    }
    const hint=sim.cluster?'Нажмите ещё раз, чтобы разделить залп':
      interception?'Перехват · Стреляйте':!path.reachable?'До цели не хватает мощности':'';
    if(this.notice.textContent!==hint)this.notice.textContent=hint;
    this.dots.count=0;
    this.plot(path,t,Math.min(89,Math.round(12+t*16)),time,1);
    const split=splitTime(path);
    const fan=ammo===1&&split<t;
    for(const m of this.spread)m.visible=fan;
    if(fan){
      at(path,split,middle);
      const v=offset.copy(path.vel).addScaledVector(up,-gravity*split);
      for(let j=0;j<2;j++){
        const child=submunition(middle,v,j===0?-1:1);
        const duration=track(child,targets,ballRadius[3],childEnd);
        this.spread[j].position.copy(childEnd);
        this.plot(child,duration,Math.min(46,Math.ceil(5+duration*20)),time,0.8);
      }
    }
    this.dots.instanceMatrix.needsUpdate=true;
  }
  plot(path,t,dots,time,scale){
    for(let i=1;i<dots;i++){
      const f=(i+time*2%1)/dots;
      const s=(Math.pow(1.6,f)-1)/0.6;
      at(path,t*s,this.dot.position);
      this.dot.scale.setScalar((0.043+0.032*f)*scale);
      this.dot.updateMatrix();
      this.dots.setMatrixAt(this.dots.count++,this.dot.matrix);
    }
  }
}

import * as C from 'cannon-es';
import { layout, levels } from './levels.js';
import { configureTower, limitFloorPenetration } from './stress-physics.js';
import { Duel } from './duel.js';

export const step = 1/120, gravity = 16;
const V = C.Vec3;
const attributes = {
  // mass, friction, restitution, breaking speed
  concrete: [22, 0.76, 0.08, 10.8],
  steel: [15, 0.49, 0.23, 15],
  glass: [3.8, 0.38, 0.14, 2.7],
  core: [10, 0.55, 0.19, 5.3],
  guardian: [148, 0.87, 0.03, Infinity],
  floor: [0, 0.8, 0.44, Infinity],
  shot: [1, 0.31, 0.22, Infinity],
  debris: [0.24, 0.46, 0.62, Infinity]
};
const random = () => 2*Math.random()-1;
export const ballRadius = [0.31,0.24,0.34,0.21];

export function solution(start, target, power) {
  const delta = new V(target.x-start.x,target.y-start.y,target.z-start.z);
  const d = Math.hypot(delta.x,delta.z);
  const speed = 13 + power*0.29;
  const v2 = speed*speed;
  const disc = v2*v2 - gravity*(gravity*d*d + 2*delta.y*v2);
  const tan = (v2-Math.sqrt(Math.max(0,disc))) / (gravity*Math.max(d,0.001));
  const forward = speed / Math.hypot(1,tan);
  const time = Math.max(0.001,d/forward);
  const vel = new V(delta.x/time,forward*tan,delta.z/time);
  return {start:new V(start.x,start.y,start.z),vel,time,reachable:disc>=0};
}

export const splitTime=path=>Math.max(0,Math.ceil(path.time*0.64/step)-1)*step;

// Same lateral velocity and offsets for the physical bodies and the preview.
export function submunition(pos,velocity,side,remaining=0){
  const v=new V(velocity.x,velocity.y,velocity.z);
  const lateral=new V(v.z,0,-v.x);
  lateral.normalize();
  const spread=Math.min(17,4.1/Math.max(0.32,remaining+0.32));
  const vel=v.vadd(lateral.scale(side*spread));
  if(side)vel.y+=0.68;
  const start=new V(pos.x,pos.y,pos.z).vadd(lateral.scale(side*0.38));
  return {start,vel};
}

export class Simulation {
  constructor(index, events) {
    this.events=events;
    this.stress=!!levels[index].stress;
    this.blocks=new Set();
    this.projectiles=new Set();
    this.debris=new Set();
    this.rubble=new Set();
    this.wells=[];
    this.shots=0;
    this.cores=0;
    this.time=0;
    this.score=0;
    this.cooldown=0;
    this.win=false;
    this.lose=false;
    this.world=new C.World({gravity:new V(0,-gravity,0),allowSleep:true});
    if(this.stress)configureTower(this.world);
    else {
      this.world.broadphase=new C.SAPBroadphase(this.world);
      this.world.solver.iterations=15;
    }
    this.world.defaultContactMaterial.contactEquationStiffness=1e8;
    this.world.defaultContactMaterial.contactEquationRelaxation=4;
    this.materials={};
    for(const [kind,[,friction,restitution]] of Object.entries(attributes)){
      this.materials[kind]=new C.Material({friction,restitution});
    }
    const floor=new C.Body({mass:0,material:this.materials.floor,shape:new C.Plane()});
    floor.quaternion.setFromEuler(-Math.PI/2,0,0);
    floor.kind='floor';
    this.world.addBody(floor);
    this.impacts=[];
    const contact=({target,body,contact})=>{
      if (body.kind==='shot' || (target.kind!=='shot' && body.kind!=='floor' &&
          target.id>body.id && !this.rubble.has(body))) return;
      const speed=Math.abs(contact.getImpactVelocityAlongNormal());
      // Cannon dispatches this before solving contacts. The shield absorbs
      // the same fraction of incoming momentum as of direct damage.
      if(target.kind==='shot' && body.kind==='guardian' && this.duel.shield){
        target.velocity.scale(1-this.duel.shield/100,target.velocity);
      }
      if(speed>2 || target.kind==='shot') this.impacts.push({a:target,b:body,speed});
    };
    this.contact=contact;
    layout(index,(type,pos,size,style)=>{
      const b=this.body(type,new V(...pos),size,attributes[type][0]);
      b.home=b.position.clone();
      b.style=style;
      b.top=[];
      b.damage=0;
      b.sleep();
      b.addEventListener('collide',contact);
      this.blocks.add(b);
      if(type==='core') this.cores++;
      this.events('add',b);
    });
    this.duel=levels[index].duel?new Duel(this,levels[index]):null;
    this.total=this.blocks.size;
    if(this.stress&&this.total!==500)throw new Error('В башне должно быть 500 блоков');
    this.totalCores=this.cores;
    // Store the initial support graph. Removal of a sleeping support must
    // wake its load, even when no contact would otherwise be generated.
    for(const a of this.blocks) for(const b of this.blocks){
      const p=a.home, q=b.home;
      if(Math.abs(q.y-p.y-(a.size[1]+b.size[1])/2)<0.001 &&
        Math.abs(q.x-p.x)<(a.size[0]+b.size[0])/2 &&
        Math.abs(q.z-p.z)<(a.size[2]+b.size[2])/2) a.top.push(b);
    }
  }

  body(kind,pos,size,mass){
    const b=new C.Body({
      mass,position:pos,material:this.materials[kind],
      shape:kind==='shot'? new C.Sphere(size[0]) : new C.Box(new V(...size).scale(0.5)),
      fixedRotation:kind==='guardian',
      linearDamping:kind==='shot'?0:kind==='guardian'?0.54:0.075,angularDamping:0.31,
      sleepSpeedLimit:0.22,sleepTimeLimit:0.7,
      collisionFilterGroup:kind==='debris'?2:kind==='shot'?4:1,
      collisionFilterMask:kind==='debris'?1:kind==='shot'?9:5
    });
    b.kind=kind;
    b.size=size;
    this.world.addBody(b);
    return b;
  }

  wakeAbove(b){
    for(const other of b.top.splice(0)){
      if(other.gone) continue;
      other.wakeUp();
      this.wakeAbove(other);
    }
  }

  remove(b){
    if(b.gone) return;
    b.gone=true;
    if(b.top) this.wakeAbove(b);
    b.removeEventListener('collide',this.contact);
    this.world.removeBody(b);
    this.blocks.delete(b);
    this.debris.delete(b);
    this.projectiles.delete(b);
    this.events('remove',b);
  }

  breakApart(b){
    const glass=b.kind==='glass';
    this.remove(b);
    this.events(glass?'shatter':'crack',b.position);
    if(this.stress&&!glass){
      // A fractured column or deck leaves a solid piece of wreckage.
      // It keeps colliding with the tower, projectiles and other rubble.
      const size=b.size.map((v,i)=>v*(i===1?0.78:0.59));
      const chunk=this.body(b.kind,b.position,size,b.mass*0.36);
      chunk.quaternion.copy(b.quaternion);
      chunk.velocity.copy(b.velocity);
      chunk.angularVelocity.copy(b.angularVelocity);
      chunk.style='rubble';
      this.rubble.add(chunk);
      this.events('add',chunk);
      return;
    }
    const n=this.stress?6:(glass?16:6);
    for(let i=0;i<n;i++){
      if(this.stress&&this.debris.size>=112)break;
      if(this.debris.size>=112) this.remove(this.debris.values().next().value);
      const pos=b.quaternion.vmult(new V(...b.size.map(x=>random()*x*0.42))).vadd(b.position);
      const s=0.09+Math.random()*(glass?0.24:0.39);
      const chip=this.body('debris',pos,glass?[s,s*1.6,0.055]:[s,s*0.82,s*1.23],glass?0.07:0.55);
      chip.source=b.kind;
      chip.velocity.set(random()*5,Math.random()*6,random()*5);
      chip.velocity.vadd(b.velocity.scale(0.48),chip.velocity);
      chip.angularVelocity.set(random()*16,random()*14,random()*17);
      chip.ttl=2+Math.random()*2.4;
      this.debris.add(chip);
      this.events('add',chip);
    }
  }

  damage(b,amount){
    if(!this.blocks.has(b)||b.kind==='guardian') return;
    if(b.kind==='core'){
      if(amount>=1) this.ignite(b,0.02);
    } else if(amount>=0.1){
      b.damage+=amount;
      if(b.damage>=1) this.breakApart(b);
    }
  }

  ignite(b,delay){
    // An armed core keeps its initial delay even if debris hits it again.
    b.fuse??=this.time+delay;
  }

  blast(pos,radius,force,chain=false,event=chain?'reactor':'blast'){
    this.events(event,pos);
    const duel=this.duel;
    if(duel && !this.win){
      duel.onBlast(pos,radius,force,chain);
      if(duel.plasma?.position.distanceTo(pos)<radius*0.78)duel.intercept();
    }
    for(const b of [...this.blocks,...this.debris,...this.rubble]){
      const dir=b.position.vsub(pos);
      const dist=dir.length();
      const factor=1-dist/radius;
      if(factor<=0) continue;
      dir.y+=1.15;
      dir.normalize();
      const push=force*(0.09+factor)*Math.sqrt(Math.min(1,b.mass/9));
      const impulse=this.stress?Math.min(push,b.mass*18):push;
      const arm=this.stress?Math.min(1,b.size[0]*0.82):1;
      b.applyImpulse(dir.scale(impulse),new V(random()*arm*0.44,random()*arm*0.38,random()*arm*0.36));
      if(b.kind==='core' && (dist < (chain?7.55:3.35))) this.ignite(b,0.09+dist*0.034);
      if(b.kind==='glass') this.damage(b,factor*4);
      if(b.kind==='concrete'||b.kind==='steel') this.damage(b,factor*push/(b.kind==='steel'?275:167));
    }
  }

  get cluster(){
    for(const b of this.projectiles) if(b.ammo===1) return b;
  }

  shoot(path,ammo){
    if(this.win||this.lose) return;
    if(this.cluster){
      for(const b of this.projectiles)if(b.ammo===1)this.split(b);
      return;
    }
    if(this.cooldown>0) return;
    this.shots++;
    this.cooldown=0.43;
    this.launch(path,ammo);
  }

  volley(start){
    if(!this.stress||this.cooldown>0)return;
    // Aim at the original load paths so the shot pattern is repeatable.
    // All ten rounds share one launch tick and collide independently.
    const fan=[
      [-3,1,2],[-2,4,1],[-1,7,1],[-1,2,0],[0,0,0],
      [0,8,0],[1,2,0],[1,7,1],[2,4,1],[3,1,2]
    ];
    for(const [column,floor,ammo] of fan){
      const x=4.56*column,z=Math.abs(column)*0.93;
      const target={x,y:2.7*floor+1.02,z:z+(column?2.3:1.1)};
      const path=solution(start,target,100);
      this.launch(path,ammo);
    }
    this.cooldown=1;
    this.shots+=fan.length;
  }

  launch(path,ammo){
    // Cannon uses semi-implicit Euler. Half a gravity step keeps the sampled
    // curve and the simulated centres coincident on every fixed tick.
    const v=path.vel.clone();
    v.y+=gravity*step/2;
    const b=this.projectile(path.start,v,ammo);
    b.splitIn=splitTime(path);
    this.events('shoot',b);
  }

  projectile(pos,vel,ammo){
    const b=this.body('shot',pos,[ballRadius[ammo]],[39,3,6,3][ammo]);
    b.velocity.copy(vel);
    b.ammo=ammo;
    b.ttl=5;
    b.addEventListener('collide',this.contact);
    this.projectiles.add(b);
    this.events('add',b);
    return b;
  }

  split(b){
    this.remove(b);
    this.events('split',b.position);
    for(let i=-1;i<=1;i++){
      const {start,vel}=submunition(b.position,b.velocity,i,b.splitIn);
      this.projectile(start,vel,3);
    }
  }

  impact({a,b,speed}){
    if(a.gone||b.gone) return;
    if(a.kind==='shot'){
      if(b.kind==='plasma'){
        if(b!==this.duel.plasma)return;
        this.duel.intercept();
        this.remove(a);
        return;
      }
      if(b.kind==='guardian'&&!a.spent){
        this.duel.direct(a);
        if(a.ammo===0){
          this.events('strike',a.position);
          this.remove(a);
          return;
        }
      }
      if(a.ammo===0){
        if(!a.spent) this.events('strike',a.position);
        a.spent=true;
        this.damage(b,Math.max(b.kind==='core'?1:0,speed/(b.kind==='steel'?33:13)));
        a.ttl=Math.min(a.ttl,1.7);
      }else{
        if(a.ammo===1) return this.split(a);
        this.remove(a);
        if(b.kind==='core') this.ignite(b,0.08);
        if(a.ammo===3) this.blast(a.position,5.6,158);
        else{
          const pos=a.position.clone();
          pos.y=Math.max(pos.y,1.45);
          this.wells.push({pos,life:1.2});
          this.events('well',pos);
        }
      }
      return;
    }
    for(const [one,other] of [[a,b],[b,a]]){
      if(!this.blocks.has(one)) continue;
      const ratio=other.mass?Math.min(1.23,2*other.mass/(one.mass+other.mass)):1;
      const amount=speed*ratio/attributes[one.kind][3];
      if(amount>0.34) this.damage(one,amount*amount);
    }
  }

  dispose(){
    this.duel?.clearPlasma();
    for(const b of [...this.world.bodies]){
      b.removeEventListener('collide',this.contact);
      this.world.removeBody(b);
      b.view=null;
    }
    this.blocks.clear();
    this.projectiles.clear();
    this.debris.clear();
    this.rubble.clear();
    this.impacts.length=this.wells.length=0;
    this.duel=null;
  }

  tick(){
    if(!this.shots&&!this.duel)return;
    if(!this.win&&!this.lose)this.duel?.move(step);
    this.time+=step;
    this.cooldown-=step;
    for(const b of this.projectiles){
      if(b.ammo===1 && b.splitIn<1e-8) this.split(b);
      else if(b.ammo===1) b.splitIn-=step;
      else if((b.ttl-=step)<=0) this.remove(b);
    }
    for(const b of this.debris) if((b.ttl-=step)<=0) this.remove(b);
    for(const well of [...this.wells]){
      if((well.life-=step)<1e-8){
        this.wells.splice(this.wells.indexOf(well),1);
        this.blast(well.pos,10.5,385);
        continue;
      }
      for(const set of [this.blocks,this.rubble])for(const b of set){
        const v=well.pos.vsub(b.position);
        const d=v.length();
        if(d>9.6) continue;
        v.scale(67*step/(d+0.65),v);
        v.y+=gravity*step;
        v.vsub(b.velocity.scale(2.5*step),v);
        b.applyImpulse(v.scale(b.mass));
      }
    }
    this.world.step(step);
    for(const hit of this.impacts) this.impact(hit);
    this.impacts.length=0;
    let lost=this.total-this.blocks.size;
    for(const b of this.blocks){
      if(b.fuse<=this.time){
        this.cores--;
        this.remove(b);
        this.duel?.generatorLost();
        this.blast(b.position,9.4,305,true);
        continue;
      }
      const distance=b.position.distanceTo(b.home);
      const tilt=1-Math.abs(b.quaternion.w);
      if(distance>0.065 || tilt>0.0008) this.wakeAbove(b);
      if(distance>1.35 || tilt>0.082) b.dislodged=true;
      if(b.dislodged) lost++;
      if(b.kind==='core' && distance>18) this.ignite(b,0.05);
    }
    if(this.stress)limitFloorPenetration(this.world);
    this.score=Math.max(this.score,Math.min(100,Math.round(100*lost/this.total)));
    if(this.duel)this.duel.tick(step);
    else if(!this.stress)this.win=this.score>=85 || this.cores===0;
  }
}

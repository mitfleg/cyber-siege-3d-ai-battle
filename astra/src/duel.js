import * as C from 'cannon-es';

const V=C.Vec3;
const warning=1.55, flight=1.6;
const shotDamage=[26,7,15,10];

export function railRadius(level){
  return (level.distance-9.6)*Math.cos(level.pitch)+2.13*Math.sin(level.pitch);
}

export class Duel {
  constructor(sim,level){
    this.sim=sim;
    this.body=[...sim.blocks].find(b=>b.kind==='guardian');
    this.hp=100;
    this.integrity=100;
    this.shield=75;
    this.fallen=false;
    this.flash=0;
    this.nextLock=2.8;
    this.lock=null;
    this.plasma=null;
    this.status='';
    this.messageUntil=0;
    this.angle=level.yaw;
    this.drive=0;
    this.travel=0;
    // The rail is fixed in world space. Moving the camera cannot dodge a shot.
    const d=level.distance-9.6;
    this.radius=railRadius(level);
    this.height=level.focus+d*Math.sin(level.pitch)-2.13*Math.cos(level.pitch);
    this.player=new V();
    this.placeGun();
  }

  placeGun(){
    this.player.set(this.radius*Math.sin(this.angle),this.height,this.radius*Math.cos(this.angle));
  }

  move(dt){
    if(this.drive)this.travel=this.drive*0.13;
    const delta=Math.sign(this.travel)*Math.min(Math.abs(this.travel),dt*0.64);
    this.travel-=delta;
    this.angle+=delta;
    this.placeGun();
  }

  say(text){
    this.status=text;
    this.messageUntil=this.sim.time+1.38;
  }

  setShield(amount){
    const previous=this.shield;
    this.shield=Math.min(previous,amount);
    if(previous && !this.shield){
      this.sim.events('shieldBreak',this.body.position);
      this.say('Щит разрушен');
    }
  }

  hurt(damage,critical=false,bypass=false){
    if(!this.hp || !this.integrity)return;
    const loss=Math.max(1,Math.round(damage*(bypass?1:1-this.shield/100)));
    this.hp=Math.max(0,this.hp-loss);
    this.flash=0.18;
    if(this.lastHit!==this.sim.time)this.hitTotal=0;
    this.hitTotal+=loss;
    this.lastHit=this.sim.time;
    this.say((critical?'Критический удар':'Попадание')+'  −'+this.hitTotal);
    if(critical && this.hp)this.sim.events('critical',this.body.position);
  }

  direct(shot){
    const offset=shot.position.vsub(this.body.position);
    // Distance to the centre of the exposed eye, projected on the turret face.
    const facing=(this.lock?.target??this.player).vsub(this.body.position);
    const lateral=(offset.x*facing.z-offset.z*facing.x)/Math.hypot(facing.x,facing.z);
    const critical=Math.hypot(lateral,offset.y-0.18)<0.91;
    this.hurt(shotDamage[shot.ammo]*(critical?1.65:1),critical);
  }

  generatorLost(){
    const broken=this.shield>0 && this.sim.cores===0;
    this.setShield(this.sim.cores*25);
    this.hurt(broken?22:11,broken,true);
  }

  onBlast(p,radius,force,reactor){
    const distance=this.body.position.distanceTo(p);
    if(distance>radius)return;
    this.hurt((1-distance/radius)*force*0.087,reactor,reactor);
  }

  clearPlasma(){
    if(!this.plasma)return;
    this.sim.world.removeBody(this.plasma);
    this.plasma=null;
  }

  intercept(){
    if(!this.plasma)return;
    this.sim.events('intercept',this.plasma.position);
    this.clearPlasma();
    this.say('Заряд перехвачен');
  }

  launch(){
    const pos=this.body.position.clone();
    pos.y+=0.18;
    const dir=this.lock.target.vsub(pos);
    const b=this.plasma=new C.Body({
      type:C.Body.KINEMATIC,shape:new C.Sphere(0.72),position:pos,
      collisionFilterGroup:8,collisionFilterMask:4,collisionResponse:false
    });
    b.kind='plasma';
    b.velocity.copy(dir.scale(1/flight));
    b.expires=this.sim.time+flight+0.08;
    this.sim.world.addBody(b);
    this.sim.events('plasma',pos);
    this.nextLock=this.sim.time+3.54;
    this.lock=null;
  }

  tick(dt){
    const {sim,body}=this;
    if(sim.win || sim.lose)return;
    this.flash=Math.max(0,this.flash-dt);
    if(!this.fallen && body.home.y-body.position.y>1.42){
      this.fallen=true;
      this.setShield(0);
      this.hurt(34,true,true);
    }
    if(!this.hp){
      sim.win=true;
      this.lock=null;
      this.clearPlasma();
      sim.remove(body);
      sim.blast(body.position,11,345,false,'bossDown');
      return;
    }
    if(this.plasma){
      if(this.plasma.position.distanceTo(this.player)<1.65){
        this.integrity=Math.max(0,this.integrity-25);
        this.clearPlasma();
        this.say('Орудие повреждено  −25');
        sim.lose=this.integrity===0;
        sim.events(sim.lose?'lost':'playerHit',this.player);
      }else if(sim.time>=this.plasma.expires){
        this.clearPlasma();
        this.say('Успешный манёвр');
      }
    }else if(this.lock){
      if(sim.time>=this.lock.until)this.launch();
    }else if(sim.time>=this.nextLock){
      this.lock={target:this.player.clone(),until:sim.time+warning};
      sim.events('warning',body.position);
    }
  }
}

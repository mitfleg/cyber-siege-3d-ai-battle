import * as T from 'three';
import { makeArena, makeContacts } from './arena.js';
import { model } from './models.js';
import { TowerView } from './tower.js';
import { Telemetry } from './telemetry.js';
import { levels, stressIndex } from './levels.js';
import { Simulation, step } from './physics.js';
import { Effects } from './effects.js';
import { Aim } from './aim.js';
import { railRadius } from './duel.js';
import { GuardianView } from './guardian.js';
import { BattleClock } from './time.js';
import { Synth } from './sound.js';
import { hud, el } from './hud.js';

const canvas=el('scene');
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
const scene=new T.Scene(), camera=new T.PerspectiveCamera(38,1,0.07,220);
scene.background=new T.Color(0x06112b);
const synth=new Synth(),arena=makeArena(scene),fx=new Effects(scene),aim=new Aim(scene);
const contacts=makeContacts(scene);
const clock=new BattleClock();
const steering=new Map();
let guardian,tower;
const telemetry=new Telemetry();
const bodies=new T.Group();scene.add(bodies);
const controls=hud({
  load,select,reset:()=>load(index),next:()=>load((index+1)%stressIndex),
  view,fire,volley,tactical,steer,toggle:()=>synth.toggle()
});
let sim,index=0,ammo=0,yaw,pitch,zoom,drag,victoryAt;
let last=performance.now(),elapsed=0,acc=0;
const dialog=el('victory');

function event(name,obj){
  if(levels[index].stress&&(name==='add'||name==='remove')&&obj.kind!=='shot')return;
  if(name==='add'){
    const group=obj.view=obj.kind==='guardian'?guardian.model:model(obj,index);
    group.position.copy(obj.position);
    bodies.add(group);
  }else if(name==='remove')bodies.remove(obj.view);
  else{
    if(['reactor','critical','shieldBreak','bossDown'].includes(name)){
      clock.trigger();
      synth.speed(clock.scale);
    }
    fx.event(name,name==='shoot'?obj.position:obj);
    synth.play(name);
  }
}
function view(){
  const level=levels[index];
  yaw=level.duel?0:level.yaw;pitch=level.pitch;zoom=1;
  aim.reset();
  if(sim.duel)aim.ndc.y=0.42;
}
function select(i){ammo=i;controls.select(i)}
function load(i){
  sim?.dispose();
  guardian?.reset();
  steering.clear();
  synth.reset();
  clock.reset();
  const qualityChanged=levels[index].stress!==levels[i].stress;
  index=i;
  drag=null;
  canvas.classList.remove('drag');
  if(levels[i].duel){
    synth.unlock();
    guardian??=new GuardianView(railRadius(levels[i]));
    guardian.yaw.rotation.y=levels[i].yaw;
    scene.add(guardian.rig);
  }
  victoryAt=Infinity;
  acc=0;
  fx.clear();
  bodies.clear();
  const level=levels[i];
  arena.scale(level.radius);
  camera.fov=level.fov??38;
  if(qualityChanged)resize();
  fx.fast=!!level.stress;
  if(level.stress){
    tower??=new TowerView();
    tower.dirty=true;
    bodies.add(tower.group);
    telemetry.reset();
  }
  sim=new Simulation(index,event);
  view();
  controls.load(i);
  controls.update(sim,clock);
  select(ammo);
}
function frameCamera(){
  const level=levels[index];
  const distance=level.distance*zoom*Math.max(1,1.47/camera.aspect);
  const horizontal=distance*Math.cos(pitch);
  const angle=yaw+(sim.duel?.angle??0);
  camera.position.set(horizontal*Math.sin(angle),level.focus+distance*Math.sin(pitch),horizontal*Math.cos(angle));
  camera.lookAt(0,level.focus,0);
  camera.updateMatrixWorld();
  arena.update(camera);
  aim.update(sim,camera,ammo,fx.kick,elapsed);
  if(fx.shake>0.001){
    const jitter=()=>fx.shake*(Math.random()-0.5);
    camera.position.add(new T.Vector3(jitter(),jitter(),jitter()));
  }
}
function resize(){
  renderer.setPixelRatio(Math.min(devicePixelRatio,levels[index].stress?1:1.6));
  renderer.setSize(innerWidth,innerHeight,false);
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  if(dialog.open)renderer.render(scene,camera);
}
function tactical(){
  if(dialog.open||sim.win||sim.lose||!clock.trigger(true))return;
  synth.unlock();
  synth.speed(clock.scale);
  synth.play('tactical');
}
function steer(key,direction){
  if(!sim.duel||dialog.open||sim.win||sim.lose)return;
  if(direction){
    steering.set(key,direction);
    sim.duel.travel=direction*0.13;
    // Reattach the view to the carriage after a free inspection orbit.
    yaw=0;pitch=levels[index].pitch;zoom=1;
  }else steering.delete(key);
  sim.duel.drive=Math.sign([...steering.values()].reduce((sum,n)=>sum+n,0));
}
function volley(){
  if(dialog.open||!sim.stress||sim.cooldown>0)return;
  synth.unlock();
  frameCamera();
  sim.volley(aim.muzzle);
  controls.update(sim,clock);
}
function fire(){
  if(dialog.open||sim.win||sim.lose)return;
  synth.unlock();
  frameCamera();
  sim.shoot(aim.path,ammo);
  controls.update(sim,clock);
}
function moveAim(e){
  aim.ndc.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2);
}
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
  if(drag)return;
  drag={x:e.clientX,y:e.clientY,id:e.pointerId,startYaw:yaw,startPitch:pitch,orbit:e.button!==0};
  canvas.setPointerCapture(e.pointerId);
  if(!drag.orbit)moveAim(e);
});
canvas.addEventListener('pointermove',e=>{
  if(!drag){moveAim(e);return}
  if(e.pointerId!==drag.id)return;
  const x=e.clientX-drag.x,y=e.clientY-drag.y;
  if(Math.hypot(x,y)>5)drag.orbit=true;
  if(!drag.orbit)return;
  canvas.classList.add('drag');
  yaw=drag.startYaw-x*0.006;
  pitch=T.MathUtils.clamp(drag.startPitch+y*0.004,-0.014,1.16);
  aim.reset();
});
canvas.addEventListener('pointerup',e=>{
  if(drag?.id===e.pointerId&&!drag.orbit){moveAim(e);fire()}
  drag=null;canvas.classList.remove('drag');
});
canvas.addEventListener('lostpointercapture',()=>{drag=null;canvas.classList.remove('drag')});
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  zoom=T.MathUtils.clamp(zoom*Math.exp(e.deltaY*0.001),0.76,1.52);
},{passive:false});
const directions={KeyA:-1,ArrowLeft:-1,KeyD:1,ArrowRight:1};
window.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.code==='KeyR'){load(index);return}
  if(dialog.open)return;
  if(directions[e.code] && sim.duel){
    e.preventDefault();
    if(!e.repeat)steer(e.code,directions[e.code]);
  }
  if((e.key==='Shift'||e.code==='ShiftLeft'||e.code==='ShiftRight')&&!e.repeat)tactical();
  if(e.code==='KeyF'&&!e.repeat)volley();
  if(e.code==='Space'){
    e.preventDefault();
    if(!e.repeat)fire();
  }
  if(/^Digit[123]$/.test(e.code))select(+e.code.at(-1)-1);
});
window.addEventListener('keyup',e=>{if(directions[e.code])steer(e.code,0)});
window.addEventListener('blur',()=>{
  steering.clear();
  if(sim.duel)sim.duel.drive=sim.duel.travel=0;
});
window.addEventListener('resize',resize);
dialog.addEventListener('cancel',e=>{e.preventDefault();load(index)});
function frame(now){
  const realDt=Math.max(0,Math.min(0.1,(now-last)/1000));
  last=now;
  if(!dialog.open){
    const dt=clock.advance(realDt);
    synth.speed(clock.scale);
    elapsed+=dt;
    acc+=dt;
    while(acc>=step){
      sim.tick();
      acc-=step;
    }
    if(sim.stress)tower.sync(sim);
    const sets=sim.stress?[sim.projectiles]:[sim.blocks,sim.debris,sim.projectiles];
    for(const set of sets)for(const b of set){
      b.view.position.copy(b.position);
      b.view.quaternion.copy(b.quaternion);
      if(b.kind==='core')b.view.scale.setScalar(b.fuse?1+Math.sin(sim.time*58)*0.046:1);
    }
    if(sim.duel)guardian.update(sim.duel,sim.time,dt);
    contacts(sim.blocks,sim.rubble);
    fx.update(dt,sim.projectiles,camera);
    controls.update(sim,clock);
    frameCamera();
    if(sim.win||sim.lose){
      if(!Number.isFinite(victoryAt))victoryAt=sim.time+(sim.lose?0.6:sim.duel?1:1.7);
      if(sim.time>=victoryAt&&!sim.wells.length)controls.victory(index,sim);
    }
    renderer.render(scene,camera);
    if(sim.stress)telemetry.sample(now,sim.world,renderer.info.render.calls);
  }
  requestAnimationFrame(frame);
}
resize();
load(0);
requestAnimationFrame(frame);

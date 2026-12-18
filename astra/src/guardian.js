import * as T from 'three';
import { mesh, box, plain, glow, texture, alloy, graphite, black, cyan } from './art.js';

const polar=plain(0xbacfe6),purple=plain(0x523476),iris=plain(0xff1764,true);
const hot=plain(0xffe1ad,true),ion=plain(0xf783ff,true),blue=plain(0x388fff,true);
const circle=new T.TorusGeometry(1,0.042,8,56);
const ball=new T.SphereGeometry(1,32,20);
const axis=new T.Vector3(0,0,1),direction=new T.Vector3();
function child(parent,x=0,y=0,z=0){
  const g=new T.Group();
  parent.add(g);g.position.set(x,y,z);
  return g;
}
function disc(parent,r,h,y,mat){
  const obj=mesh(parent,new T.CylinderGeometry(r,r,h,16),mat,0,y);
  obj.castShadow=true;
  return obj;
}

function turret(root){
  // Fixed collar, yaw bearing and independently pitching upper assembly.
  disc(root,2.55,0.42,-1.71,graphite);
  disc(root,2.32,0.085,-1.46,ion);
  disc(root,2.02,0.36,-1.25,black);
  const yaw=child(root),head=child(yaw,0,0.18,0);
  disc(yaw,1.77,0.19,-1.04,alloy);
  box(head,[3.48,2.7,2.62],graphite,0,0,0,0.46).castShadow=true;
  box(head,[2.81,1.67,1.07],purple,0,0,-1.34,0.29);
  box(head,[2.4,0.36,1.9],polar,0,1.32,0,0.15);
  const eye=child(head,0,0,1.37);
  for(const [radius,depth,z,mat] of [[1.39,0.46,0,black],[1.26,0.28,0.17,alloy],[1.16,0.31,0.29,graphite],[1,0.22,0.4,iris],[0.82,0.26,0.46,black]]){
    disc(eye,radius,depth,0,mat).rotation.x=Math.PI/2;
    eye.children.at(-1).position.z=z;
  }
  const lens=mesh(eye,ball,iris,0,0,0.64);
  lens.scale.set(0.73,0.73,0.39);
  mesh(eye,circle,hot,0,0,1).scale.setScalar(0.52);
  mesh(eye,ball,hot,0,0,1.02).scale.set(0.34,0.41,0.15);
  const pulse=glow(eye,0xff1746,5.8,0,0,1.22,1);
  glow(eye,0xff5423,3.4,0,0,1.32,1);
  const irisRing=child(eye,0,0,0.57);
  for(let i=0;i<8;i++){
    const tooth=child(irisRing);tooth.rotation.z=i*Math.PI/4;
    box(tooth,[0.2,0.33,0.14],black,0,1.14,0,0.035);
    box(tooth,[0.09,0.21,0.025],ion,0,1.15,0.074);
  }
  for(const s of [-1,1]){
    const pod=child(head,s*2.07,0,0);
    box(pod,[1.14,2.44,2.45],black,0,0,0,0.21).castShadow=true;
    const fin=child(pod,0,0.7,-0.32);
    fin.rotation.z=-s*0.32;
    box(fin,[0.81,2.34,1.65],polar,0,0.39,0,0.17);
    box(fin,[0.5,1.98,1.32],graphite,0,0.48,0.23,0.08);
    box(fin,[0.16,1.71,0.05],iris,0,0.54,0.92);
    box(fin,[0.33,1.27,0.62],black,0,1.61,-0.3,0.06);
    box(fin,[0.25,0.47,0.45],ion,0,2.17,-0.28);
    const arm=child(pod,s*0.2,-0.2,1.3);
    arm.rotation.x=Math.PI/2;
    for(const [r,h,y,m] of [[0.83,1.78,0,graphite],[0.77,0.24,0.74,polar],[0.68,0.09,0.91,iris],[0.7,0.34,1.13,black],[0.49,0.06,1.31,iris],[0.28,0.08,1.35,hot]]){
      disc(arm,r,h,y,m);
    }
    glow(arm,0xff0945,2.35,0,1.45,0,0.84);
    box(pod,[0.52,1.67,2.3],alloy,s*0.78,0,0,0.18);
    for(let j=0;j<3;j++)box(pod,[0.12,0.79,0.26],ion,s*1.04,0,j*0.45-0.4);
    const brow=box(head,[1.44,0.35,0.47],polar,s*0.89,1.31,1.48,0.09);
    brow.rotation.z=s*0.24;
  }
  return {yaw,head,pulse,irisRing};
}

function shields(root){
  const globe=mesh(root,new T.SphereGeometry(3.79,48,32),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying float edge;
      void main(){
        vec4 v=modelViewMatrix*vec4(position,1.);
        edge=1.-max(0.,dot(normalize(normalMatrix*normal),normalize(-v.xyz)));
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying float edge;
      void main(){
        gl_FragColor=vec4(.04,.6,1.,.05+pow(edge,3.)*.8);
      }`
  }));
  globe.scale.y=0.87;
  const orbits=[];
  for(let i=0;i<3;i++){
    const tilt=child(root),orbit=child(tilt);
    tilt.rotation.x=[0.39,1.07,1.3][i];
    tilt.rotation.z=[0,-0.47,0.45][i];
    const radius=[3.7,3.95,4.06][i];
    const mat=[cyan,blue,ion][i];
    const arc=new T.TorusGeometry(radius,0.048,8,30,1.69);
    const edge=new T.TorusGeometry(radius-0.13,0.018,5,24,1.18);
    for(let k=0;k<3;k++){
      const part=child(orbit);part.rotation.z=2*k*Math.PI/3;
      mesh(part,arc,mat);mesh(part,edge,mat);
      const gem=mesh(part,new T.OctahedronGeometry(0.21),mat,radius);
      gem.scale.y=1.7;
      glow(part,[0x1bfaff,0x496eff,0xce44ff][i],1.86,radius,0,0,0.86);
    }
    orbits.push({tilt,orbit});
  }
  return {orbits,globe};
}

function laser(parent){
  const beam=child(parent);
  for(const [w,color,opacity] of [[0.033,0xfff6c1,1],[0.078,0xff1239,0.85],[0.18,0xff0033,0.16]]){
    const mat=new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,blending:T.AdditiveBlending});
    mesh(beam,new T.CylinderGeometry(w,w,1,8),mat,0,0,0.5).rotation.x=Math.PI/2;
  }
  return beam;
}
function plasma(parent){
  const orb=child(parent);
  mesh(orb,ball,iris).scale.setScalar(0.68);
  mesh(orb,ball,hot,0,0,0.25).scale.setScalar(0.56);
  glow(orb,0xff0738,5,0,0,0.68,1);
  glow(orb,0xff741c,2,0,0,0.82,1);
  for(let j=0;j<4;j++){
    const arc=mesh(orb,circle,j%2?ion:hot);
    arc.rotation.set(0.76,j*1.39,j);
    arc.scale.setScalar(0.81);
  }
  for(let j=0;j<6;j++)glow(orb,0xff1147,2.3-j*0.3,0,0,-0.54*j,0.7);
  return orb;
}

// A short visible sector of the orbital track. Its seams stay in world
// coordinates while the carriage advances along the circle.
function track(parent,radius){
  const rail=child(parent);
  const map=texture(1024,96,(c,w,h)=>{
    c.fillStyle='#0c1729';c.fillRect(0,0,w,h);
    c.fillStyle='#374766';c.fillRect(0,0,w,12);
    c.fillStyle='#08baff';c.fillRect(0,13,w,9);
    c.fillStyle='#afffff';c.fillRect(0,14,w,3);
    for(let i=0;i<w;i+=128){
      c.fillStyle='#293b55';c.fillRect(i+3,31,122,38);
      c.fillStyle='#607490';c.fillRect(i+3,31,122,3);
      c.fillStyle='#091628';c.fillRect(i+15,41,93,18);
      c.fillStyle='#ff9331';c.fillRect(i+22,46,36,6);
    }
    c.fillStyle='#415475';c.fillRect(0,76,w,4);
  });
  map.wrapS=T.RepeatWrapping;
  const theta=Math.PI/7;
  const face=new T.CylinderGeometry(radius,radius,0.58,60,1,true,-theta/2,theta);
  mesh(rail,face,new T.MeshBasicMaterial({map}));
  const top=mesh(rail,new T.RingGeometry(radius-0.53,radius,60,1,-Math.PI/2-theta/2,theta),alloy,0,0.29);
  top.rotation.x=-Math.PI/2;
  const light=mesh(rail,new T.TorusGeometry(radius-0.46,0.033,5,60,theta),cyan,0,0.3);
  light.rotation.set(-Math.PI/2,0,-Math.PI/2-theta/2);
  return {rail,map};
}

// One reusable rig. Only the current arena owns its scene nodes.
export class GuardianView {
  constructor(radius){
    this.model=new T.Group();
    this.rig=new T.Group();
    this.track=track(this.rig,radius);
    Object.assign(this,turret(this.model),shields(this.model));
    this.beam=laser(this.rig);
    this.orb=plasma(this.rig);
    this.target=glow(this.rig,0xff0939,2.4,0,0,0,1);
    this.eyeLight=new T.PointLight(0xff124f,0,8);
    this.model.add(this.eyeLight);
    this.eyeLight.position.set(0,0.2,2.8);
  }
  reset(){
    this.rig.removeFromParent();
    this.model.removeFromParent();
    this.beam.visible=this.target.visible=this.orb.visible=false;
  }
  update(duel,t,dt){
    if(duel.sim.win||duel.sim.lose){
      this.rig.visible=false;
      return;
    }
    this.rig.visible=true;
    const {lock,player,body,plasma,shield,flash}=duel;
    this.track.rail.position.y=player.y-1.06;
    this.track.rail.rotation.y=duel.angle;
    this.track.map.offset.x=duel.angle*7/Math.PI;
    direction.copy(lock?.target??player).sub(body.position);
    direction.y-=0.18;
    const yaw=Math.atan2(direction.x,direction.z)+(lock?0:Math.sin(t*1.7)*0.185);
    const pitch=-Math.atan2(direction.y,Math.hypot(direction.x,direction.z));
    const phase=yaw-this.yaw.rotation.y;
    this.yaw.rotation.y+=Math.atan2(Math.sin(phase),Math.cos(phase))*Math.min(1,dt*11);
    this.head.rotation.x=pitch+(lock?0:Math.cos(t*2.8)*0.048);
    this.irisRing.rotation.z=t*(lock?3:1);
    this.pulse.scale.setScalar((lock?7:4.8)+Math.sin(t*6)*0.56+flash*21);
    this.eyeLight.intensity=(lock?16:4)+flash*60;
    this.globe.visible=shield>0;
    this.orbits.forEach(({tilt,orbit},i)=>{
      tilt.visible=shield>25*i;
      tilt.rotation.y=Math.sin(t*0.72+i)*0.48;
      orbit.rotation.z=t*(i===1?-1:1)*(0.54+i*0.38);
    });
    this.beam.visible=this.target.visible=!!lock;
    if(lock){
      this.beam.position.copy(body.position);this.beam.position.y+=0.18;
      this.beam.quaternion.setFromUnitVectors(axis,direction.clone().normalize());
      const width=1.15+Math.sin(t*32)*0.24;
      this.beam.scale.set(width,width,direction.length());
      this.target.position.copy(lock.target);
    }
    this.orb.visible=!!plasma;
    if(plasma){
      this.orb.position.copy(plasma.position);
      this.orb.quaternion.setFromUnitVectors(axis,direction.copy(plasma.velocity).normalize());
      this.orb.rotateZ(t*6);
    }
  }
}

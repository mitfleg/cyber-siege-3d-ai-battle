import * as T from 'three';
import { bakeTrim, box, mesh, plain, seeded, texture, glow, graphite, black, alloy, red, cyan, amber, cube } from './art.js';

export function surface(style,w,h,num){
  const width=Math.round(96*w),height=Math.round(96*h);
  const isBeam=['girder','truss','crown'].includes(style);
  const paint=texture(width,height,(c,W,H)=>{
    const rand=seeded(64);
    const rect=(color,...args)=>{c.fillStyle=color;c.fillRect(...args)};
    const panel=(x,y,a,b)=>{
      rect('#101b2c',x,y,a,b);
      rect('#e1edff',x+2,y+2,a-4,b-4);
      rect('#76859a',x+2,y+4,a-4,b-6);
    };
    rect(isBeam?'#182434':'#8492a5',0,0,W,H);
    for(let i=0;i<W*H/13;i++){
      rect(rand()<0.5?'#e4efff23':'#0a173225',rand()*W,rand()*H,rand()*3,1.6);
    }
    rect('#18253b',0,0,W,4);
    rect('#18253b',0,H-5,W,5);
    if(isBeam){
      rect('#071125',0,9,W,H-18);
      rect('#566e84',0,4,W,4);
      rect('#394954',0,H-9,W,4);
      for(let x=8;x<W;x+=62){
        c.beginPath();c.strokeStyle='#536679';c.lineWidth=8;
        c.moveTo(x-3,H-10);c.lineTo(x+24,10);c.lineTo(x+50,H-10);c.stroke();
      }
      for(const x of [6,W-77]){
        rect('#23324a',x,1,71,H-2);
        for(let i=0;i<5;i++){
          c.save();c.translate(x+6+i*12,H/2-8);c.transform(1,0,-0.42,1,0,0);
          rect('#ff9d31',6,0,7,17);c.restore();
        }
      }
    } else if(style==='number'){
      panel(0,0,W,H);
      rect('#243246',W*0.25,7,W*0.5,H-14);
      rect('#0e1c31',W*0.26,9,W*0.48,H-18);
      c.textAlign='center';c.textBaseline='middle';c.fillStyle='#effbff';
      c.font='900 '+H*0.93+'px Arial, sans-serif';c.fillText('0'+(num+1),W/2,H*0.54);
      for(const x of [W*0.06,W*0.8]){
        for(let i=0;i<6;i++) rect('#162139',x,H*0.3+10*i,W*0.14,5);
      }
    } else if(style==='pier'){
      rect('#222f47',7,0,4,H);rect('#222f47',W-11,0,4,H);
      for(const y of [0,H-39]){
        rect('#233043',0,y,W,39);
        rect('#0c1828',0,y+5,W,3);
        rect('#536178',0,y+32,W,3);
        for(const x of [9,W-13])rect('#8696a9',x,y+15,5,5);
      }
      rect('#4b6177',0,H*0.62,W,2);
      rect('#a8b9cd',0,H*0.62+2,W,1);
      for(const y of [53,H-56,H*0.62+10,H*0.62-13]){
        for(const x of [18,W-21])rect('#28354b',x,y,4,4);
      }
      rect('#31435a',W/2-9,38,18,0.28*H);
      rect('#101d2b',W/2-6,38,12,0.28*H-3);
      rect('#78faff',W/2-3,43,6,0.28*H-14);
      for(let i=0;i<4;i++)rect('#324258',W/2-13,H-81+6*i,26,3);
    } else {
      for(let x=0;x<W;x+=W/4) panel(x,0,W/4,H);
      for(let x=12;x<W;x+=W/4)rect('#26354a',x,9,6,6);
    }
  });
  return new T.MeshStandardMaterial({map:paint,metalness:isBeam?0.46:0.19,roughness:isBeam?0.43:0.81});
}

function glassPanel(group,w,h,d,style){
  const dome=style==='dome';
  const W=Math.max(w,d);
  const tex=texture(256,384,(c,A,B)=>{
    const g=c.createLinearGradient(0,0,0,B);
    g.addColorStop(0,'#24cfff');g.addColorStop(0.21,'#0879b4');g.addColorStop(0.62,'#063c75');g.addColorStop(1,'#03c6f7');
    c.fillStyle=g;c.fillRect(0,0,A,B);
    const r=19;
    c.lineWidth=1.5;c.strokeStyle='#4fe6ff85';
    for(let j=-1;j<14;j++)for(let i=-1;i<12;i++){
      c.beginPath();
      for(let k=0;k<7;k++)c.lineTo(i*r*1.5+r*Math.cos(k*Math.PI/3),(j+i%2*0.5)*r*1.732+r*Math.sin(k*Math.PI/3));
      c.stroke();
    }
    c.fillStyle='#70e9ff39';
    c.transform(1,0,-0.46,1,0,0);
    c.fillRect(158,0,42,B);c.fillRect(209,0,8,B);
  });
  const mat=new T.MeshBasicMaterial({map:tex,transparent:true,opacity:style==='shield'?0.45:0.63,side:style==='shield'?T.FrontSide:T.DoubleSide,depthWrite:false});
  if(dome){
    const cap=mesh(group,new T.SphereGeometry(w/2,24,10,0,2*Math.PI,0,Math.PI/2),mat,0,-h/2);
    cap.add(new T.LineSegments(new T.WireframeGeometry(new T.SphereGeometry(w/2,12,4,0,2*Math.PI,0,Math.PI/2)),new T.LineBasicMaterial({color:0x64faff})));
    return;
  }
  const pane=box(group,[w,h,d],mat);
  const edge=new T.LineSegments(new T.EdgesGeometry(cube),new T.LineBasicMaterial({color:0x4bffff}));
  pane.add(edge);
  for(const s of [-1,1]){
    const front=w>d;
    box(group,front?[0.044,h,d+0.025]:[w+0.025,h,0.044],cyan,front?s*(W/2-0.04):0,0,front?0:s*(W/2-0.04));
    box(group,[w+0.012,0.056,d+0.014],cyan,0,s*(h/2-0.035));
  }
  glow(group,0x00bfff,W*1.35,0,0,0,0.28);
}

const ringGeo=new T.TorusGeometry(1,0.045,8,48);
const sphere=new T.SphereGeometry(1,28,20);
function core(group){
  const shell=plain(0x440a1a);
  const face=box(group,[2.2,2.2,2.2],shell,0,0,0,0.27);
  face.castShadow=true;
  for(let i=0;i<4;i++){
    const side=new T.Group();
    group.add(side);side.rotation.y=i*Math.PI/2;
    box(side,[2,2,0.1],graphite,0,0,1.065,0.05);
    const inner=mesh(side,sphere,plain(0xfa0618,true),0,0,1.1);
    inner.scale.set(0.83,0.83,0.36);
    for(const r of [0.91,0.7,0.48]){
      const ring=mesh(side,ringGeo,r===0.7?black:plain(0xff6960,true),0,0,r===0.91?1.14:1.405);
      ring.scale.setScalar(r);
    }
    for(let k=0;k<4;k++){
      const clip=new T.Group();side.add(clip);clip.rotation.z=Math.PI/2*k+Math.PI/4;
      box(clip,[0.43,0.5,0.16],black,0,0.97,1.165,0.04);
      box(clip,[0.27,0.13,0.03],red,0,0.99,1.258);
    }
    const heart=mesh(side,sphere,plain(0xffdbac,true),0,0,1.44);
    heart.scale.set(0.28,0.28,0.1);
    glow(side,0xff1808,5.9,0,0,1.55,1);
    glow(side,0xff3421,3.1,0,0,1.6,0.97);
  }
}

const models=new Map();
function buildBlock(b,index){
  const group=new T.Group(),[w,h,d]=b.size;
  if(b.kind==='glass') glassPanel(group,w,h,d,b.style);
  else if(b.kind==='core') core(group);
  else{
    const style=b.style;
    const main=box(group,[w-0.018,h-0.012,d-0.018],surface(style,w,h,index),0,0,0,Math.min(0.09,h*0.19));
    main.castShadow=main.receiveShadow=true;
    for(const s of [-1,1]){
      if(style==='pier'){
        box(group,[w+0.07,0.25,d+0.065],graphite,0,s*(h/2-0.17),0,0.042);
        box(group,[0.052,h*0.21,0.03],cyan,0,h*0.24,s*d/2);
      }else if(b.kind==='steel'){
        box(group,[w-0.28,0.045,d+0.015],style==='truss'?amber:cyan,0,s*(h/2-0.08));
        if(style!=='crown') box(group,[0.7,h, d+0.076],graphite,s*w*0.27,0,0,0.055);
      }else if(style==='number'){
        box(group,[0.1,h*0.78,d+0.044],cyan,s*w*0.257);
      }else if(style==='rim'||style==='mast'){
        box(group,[w*0.74,0.19,d+0.045],graphite,0,0);
        box(group,[w*0.56,0.063,0.042],amber,0,0,s*(d/2+0.03));
      }
    }
    if(style==='mast'){
      for(const [offset,height] of [[-0.18,1.25],[0.14,2.3]]){
        box(group,[0.16,0.63,0.23],graphite,offset,0.42,-1);
        box(group,[0.052,height,0.052],black,offset,height/2+0.3,-1);
        box(group,[0.074,0.14,0.074],red,offset,height+0.3,-1);
        glow(group,0xff0c20,0.86,offset,height+0.36,-1,1);
      }
    }
  }
  return group;
}
export const ammoColors=[0xff8a18,0x00eaff,0xae52ff,0x00eaff];
const chipGeo=new T.TetrahedronGeometry(0.7);
export function model(b,index){
  if(b.kind==='debris'){
    const glass=b.source==='glass';
    const chip=new T.Mesh(glass?chipGeo:cube,glass?cyan:alloy);
    chip.scale.set(...b.size);return chip;
  }
  if(b.kind==='shot'){
    const obj=new T.Group();
    mesh(obj,sphere,plain(ammoColors[b.ammo],true)).scale.setScalar(b.size[0]);
    glow(obj,ammoColors[b.ammo],2.1);
    return obj;
  }
  const key=b.kind+b.size+b.style+(b.style==='number'?index:'');
  if(!models.has(key))models.set(key,buildBlock(b,index));
  return models.get(key).clone();
}

// The view model's muzzle coincides with the origin of the trajectory.
export function cannon(){
  const gun=new T.Group();
  const hot=plain(0xff9e29,true);
  const plate=plain(0x39485c);
  const stripe=plain(0xe96f12);
  const cylinder=(r,t,z,length,mat,sides=12)=>{
    const obj=mesh(gun,new T.CylinderGeometry(r,t,length,sides),mat,0,0,z);
    obj.rotation.x=-Math.PI/2;obj.rotation.y=0;
    obj.geometry.rotateY(Math.PI/sides);
    return obj;
  };
  cylinder(0.37,0.49,0.98,1.93,black);
  cylinder(0.445,0.445,0.24,0.37,plate);
  cylinder(0.448,0.448,0.05,0.095,graphite);
  cylinder(0.449,0.449,0.405,0.054,hot);
  cylinder(0.46,0.46,0.51,0.13,graphite);
  cylinder(0.424,0.465,1.02,0.86,stripe);
  for(let i=0;i<8;i++){
    const g=new T.Group();gun.add(g);g.rotation.z=i*Math.PI/4;
    box(g,[0.254,0.124,1.08],graphite,0,0.445,1.08,0.048);
    box(g,[0.069,0.014,0.8],hot,0,0.51,1.03);
    box(g,[0.21,0.16,0.36],black,0,0.453,1.48,0.034);
  }
  cylinder(0.538,0.63,1.85,0.57,plate);
  cylinder(0.636,0.636,2.1,0.14,black);
  cylinder(0.642,0.642,2.21,0.074,hot);
  cylinder(0.643,0.835,2.65,0.8,graphite);
  for(const s of [-1,1]){
    box(gun,[0.41,0.78,1.7],plate,s*0.695,-0.03,2.38,0.09);
    box(gun,[0.287,0.15,1.42],black,s*0.695,0.39,2.5,0.05);
    box(gun,[0.11,0.025,0.81],hot,s*0.695,0.47,2.54);
    for(let i=0;i<4;i++) box(gun,[0.29,0.13,0.08],alloy,s*0.685,0.43,1.94+i*0.115);
  }
  box(gun,[0.45,0.16,0.75],graphite,0,0.65,2.7,0.05);
  for(let i=0;i<4;i++)box(gun,[0.26,0.03,0.058],cyan,0,0.741,2.49+i*0.11);
  bakeTrim(gun);
  return gun;
}

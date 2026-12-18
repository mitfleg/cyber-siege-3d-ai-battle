import * as T from 'three';
import { bakeTrim, texture, seeded, gradient, mesh, glow, plain, box, graphite, cyan, amber } from './art.js';

// A seamless panoramic sky. Fine details and distant districts are drawn
// once at load, so they need no extra draw calls while the camera orbits.
function panorama(){
  const rand=seeded(441);
  const tex=texture(3072,2048,(c,w,h)=>{
    let g=c.createLinearGradient(0,0,0,h);
    for(const [stop,col] of [[0,'#020513'],[0.28,'#071029'],[0.42,'#0b1b40'],[0.50,'#24467e'],[0.55,'#a768b4'],[0.64,'#374b85'],[1,'#071024']]) g.addColorStop(stop,col);
    c.fillStyle=g;c.fillRect(0,0,w,h);
    c.globalCompositeOperation='lighter';
    gradient(c,820,1110,820,'#311743',0.46);
    gradient(c,2230,1040,795,'#053558',0.5);
    for(let i=0;i<2600;i++){
      c.globalAlpha=rand()*0.87;
      const x=rand()*w,y=rand()*1100,r=rand()**4*1.9+0.65;
      c.fillStyle='#bbdfff';c.fillRect(x,y,r,r);
      if(r>2.37) gradient(c,x,y,rand()*9+4,'#4385cc');
    }
    c.globalAlpha=1;
    const mx=2175,my=894,R=96;
    gradient(c,mx,my,R*2.3,'#417ac5',0.48);
    c.globalCompositeOperation='source-over';
    c.save();c.beginPath();c.arc(mx,my,R,0,2*Math.PI);c.clip();
    g=c.createRadialGradient(mx+38,my+31,21,mx+31,my+32,R*1.42);
    g.addColorStop(0,'#1c386b');g.addColorStop(0.56,'#305591');g.addColorStop(0.88,'#79bbee');g.addColorStop(1,'#d9fcff');
    c.fillStyle=g;c.fillRect(mx-R,my-R,2*R,2*R);
    for(let i=0;i<4800;i++){
      const x=mx+(rand()-0.5)*2*R,y=my+(rand()-0.5)*2*R;
      c.globalAlpha=rand()*0.12;
      gradient(c,x,y,rand()**6*29+2,rand()>0.55?'#a4d6ff':'#152663');
    }
    c.globalAlpha=1;c.lineWidth=4;c.strokeStyle='#b1e9ff';c.stroke();
    c.restore();
    for(let i=0;i<115;i++){
      c.save();c.translate(rand()*w,rand()*330+795);c.scale(1,0.035+rand()*0.085);c.globalAlpha=rand()*0.13;
      gradient(c,0,0,rand()*350+70,'#90b9fa');c.restore();
    }
    for(let l=0;l<4;l++){
      let left=0;
      while(left<w){
        const width=20+rand()*50+l*13;
        const y=1095+l*40-rand()**2*(175+l*24);
        const col=['#38588a','#2a4778','#1a315d','#101f44'][l];
        c.fillStyle=col;
        c.fillRect(left,y,width,1540-y);
        c.fillRect(left+width*0.2,y-13,width*0.5,15);
        c.fillStyle='#06143250';c.fillRect(left,y,width*0.28,1540-y);
        for(let j=left+4;j<left+width-4;j+=8){
          for(let i=y+6;i<1340;i+=10){
            if(rand()<0.66) continue;
            c.fillStyle=rand()<0.91?'#6bd4ff55':'#ffa8db77';
            c.fillRect(j,i,3+rand()*2,rand()*4+1);
          }
        }
        if(rand()>0.57){
          c.fillStyle=col;c.fillRect(left+width/2,y-55,3,46);
          gradient(c,left+width/2,y-55,8,'#ff2e8b');
          c.fillStyle=rand()>0.5?'#22e0ff99':'#f85cde99';
          c.fillRect(left+4,y+1,3,rand()*84+24);
        }
        left+=width+1;
      }
    }
  });
  tex.wrapS=T.RepeatWrapping;tex.repeat.x=-4;tex.offset.x=2.5;
  return tex;
}

function city(scene){
  const rand=seeded(215);
  const windows=texture(512,512,(c,w,h)=>{
    c.fillStyle='#081227'; c.fillRect(0,0,w,h);
    for(let i=0;i<32;i++) for(let j=0;j<54;j++){
      c.fillStyle=rand()<0.33?['#2c5684','#0a89bd','#184576','#415790','#87609e'][Math.floor(rand()*5)]:'#0c1935';
      c.fillRect(i*16+1,j*10,10,2.2);
    }
    for(let i=0;i<6;i++){c.fillStyle='#060e25';c.fillRect(rand()*500,0,9,512)}
  });
  const wall=new T.MeshBasicMaterial({map:windows});
  const buildings=new T.InstancedMesh(new T.BoxGeometry(),wall,150);
  const lights=new T.InstancedMesh(new T.BoxGeometry(),plain(0xffffff,true),600);
  let n=0,m=0;
  const M=new T.Matrix4();
  function block(x,y,z,w,h,d,color){
    M.makeScale(w,h,d).setPosition(x,y,z);
    if(color) { lights.setMatrixAt(m,M);lights.setColorAt(m++,new T.Color(color)); }
    else buildings.setMatrixAt(n++,M);
  }
  for(let i=0;i<70;i++){
    const a=i*2*Math.PI/70, r=55+rand()*35;
    const x=Math.cos(a)*r,z=Math.sin(a)*r, w=3+rand()*5;
    const top=(rand()**2*13+0.5)*(0.42+0.58*Math.min(1,Math.abs(Math.cos(a+0.245))*2.1));
    block(x,top-19,z,w,38,w);
    block(x,top+0.45,z,w*0.75,0.9,w*0.75);
    const col=[0x38e6ff,0x287aff,0xea47dc,0x5781ff][i%4];
    for(let j=0;j<3;j++){
      const h=rand()*16+1;
      block(x+(j-1)*w*0.4,top-h/2,z-Math.sign(z)*w*0.51,0.09,h,0.08,col);
    }
    block(x-Math.sign(x)*w*0.51,top-4,z-w*0.38,0.08,7.9,0.16,col);
    block(x,top+2.5,z,0.09,4,0.09,0x192544);
    block(x,top+4.5,z,0.15,0.16,0.15,0xff264d);
  }
  buildings.count=n;lights.count=m;
  scene.add(buildings,lights);
}

function deckTexture(){
  return texture(2048,2048,(c,w,h)=>{
    const rand=seeded(44);
    c.translate(w/2,h/2);
    c.fillStyle='#122342';c.fillRect(-1024,-1024,w,h);
    const ring=(r,b,color,start=0,end=2*Math.PI)=>{
      c.beginPath();c.strokeStyle=color;c.lineWidth=b;c.arc(0,0,r,start,end);c.stroke();
    };
    for(let i=0;i<36;i++){
      ring(900,230,i%2?'#1e3451':'#213959',0,Math.PI/18-0.006);
      ring(939,72,'#0b182e',0.007,Math.PI/18-0.012);
      ring(942,55,'#182d47',0.012,Math.PI/18-0.017);
      c.rotate(Math.PI/18);
    }
    for(let i=-16;i<=16;i++){
      const a=i*64;
      c.fillStyle=i%4===0?'#4882a9':'#244769';
      c.fillRect(a,-1024,1.8,h);c.fillRect(-1024,a,w,1.8);
    }
    for(let i=0;i<80000;i++){
      c.fillStyle=rand()<0.45?'#bcdfff13':'#0004101f';
      c.fillRect(rand()*2048-1024,rand()*2048-1024,rand()*4,1);
    }
    for(const r of [281,550,765,818,889,973,1001]){
      ring(r,6,'#051128');ring(r+5,1.8,'#4a6b8a');
    }
    ring(791,3,'#189cd4');ring(989,6,'#3adaff');
    for(let i=0;i<360;i++){
      c.fillStyle=i%5===0?'#94c8ec':'#3f6581';
      c.fillRect(0,824,i%5===0?4:2,i%5===0?24:12);
      c.rotate(Math.PI/180);
    }
    for(let i=0;i<12;i++){
      c.shadowColor='#00cbff';c.shadowBlur=22;
      ring(872,9,'#07caff',0.018,0.387);ring(872,4,'#afffff',0.018,0.387);
      c.shadowBlur=0;
      for(let k=0;k<5;k++)ring(872,10,'#ff9136',0.414+k*0.019,0.425+k*0.019);
      c.rotate(Math.PI/6);
    }
    const g=c.createRadialGradient(0,0,0,0,0,900);
    g.addColorStop(0,'#010719b0');g.addColorStop(1,'#01071900');
    c.fillStyle=g;c.fillRect(-1024,-1024,w,h);
  });
}

export function makeArena(scene){
  scene.fog=new T.FogExp2(0x325389,0.008);
  const sky=mesh(scene,new T.CylinderGeometry(124,124,130,128,1,true),
    new T.MeshBasicMaterial({map:panorama(),side:T.BackSide,fog:false,depthWrite:false}));
  sky.rotation.y=0.245;
  sky.renderOrder=-5;
  city(scene);
  const floorTex=texture(512,512,(c)=>{
    c.fillStyle='#030819';c.fillRect(0,0,512,512);
    for(let i=0;i<512;i+=64){
      c.fillStyle=i?'#163665':'#2263a4';c.fillRect(i,0,1.8,512);c.fillRect(0,i,512,1.8);
    }
    c.fillStyle='#3ea6e0';c.fillRect(0,0,5,5);
  });
  floorTex.wrapS=floorTex.wrapT=T.RepeatWrapping;floorTex.repeat.set(10,10);
  const floor=mesh(scene,new T.PlaneGeometry(108,108),new T.MeshBasicMaterial({map:floorTex}),0,-0.035,0);
  floor.rotation.x=-Math.PI/2;
  // Low perimeter lights mark the edge of the rooftop.
  const rail=mesh(scene,new T.CylinderGeometry(40,40,0.84,80,1,true),new T.MeshBasicMaterial({color:0x0c1a35,side:T.DoubleSide}));
  rail.position.y=0.38;
  for(let j=0;j<2;j++){
    const band=mesh(scene,new T.TorusGeometry(40,0.055,5,80),plain(j?0x1888d3:0x166bb2,true),0,0.25+j*0.51);
    band.rotation.x=Math.PI/2;
  }
  const beacons=new T.InstancedMesh(new T.BoxGeometry(1.85,0.17,0.32),plain(0x8edefe,true),64);
  const dummy=new T.Object3D();
  for(let i=0;i<64;i++){
    const a=i*Math.PI/32;
    dummy.position.set(39.9*Math.sin(a),0.51,39.9*Math.cos(a));dummy.rotation.y=a;
    dummy.updateMatrix();beacons.setMatrixAt(i,dummy.matrix);
  }
  scene.add(beacons);
  const platform=new T.Group();scene.add(platform);
  mesh(platform,new T.CylinderGeometry(12,12.16,0.5,128),graphite,0,-0.27);
  const top=mesh(platform,new T.CircleGeometry(12,128),new T.MeshStandardMaterial({
    map:deckTexture(),roughness:0.63,metalness:0.13
  }));
  top.rotation.x=-Math.PI/2;top.receiveShadow=true;
  const trim=new T.Group();platform.add(trim);
  for(let i=0;i<24;i++){
    const g=new T.Group();trim.add(g);g.rotation.y=i*Math.PI/12;
    box(g,[2.88,0.088,0.1],cyan,0,-0.036,12.01);
    if(i%2===1){
      box(g,[1.62,0.22,0.43],graphite,0,0,11.3,0.05);
      box(g,[1.3,0.028,0.14],i%4===1?cyan:amber,0,0.113,11.3);
      glow(g,i%4===1?0x00beff:0xff6020,2,0,0.18,11.3,0.48);
    }
  }
  bakeTrim(trim);
  const hemi=new T.HemisphereLight(0xcde8ff,0x869dce,1.35);
  const sun=new T.DirectionalLight(0xfff1de,2.28);
  sun.position.set(13,20,6);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-19,right:19,top:19,bottom:-19,near:0.5,far:65});
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.normalBias=0.026;sun.shadow.bias=-0.00025;sun.shadow.radius=3;
  const rim=new T.DirectionalLight(0x5bb3ff,3.35);rim.position.set(-10,11,-12);
  scene.add(sun,hemi,rim);
  return {
    update(camera){sky.position.copy(camera.position)},
    scale(r){platform.scale.set(r/12,1,r/12)}
  };
}

// Local contact shadows and diffuse light from the glass on the floor.
export function makeContacts(scene){
  const map=texture(128,128,c=>{
    c.fillStyle='#ffffff';c.filter='blur(12px)';c.fillRect(25,25,78,78);
  });
  const pools=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map,transparent:true,opacity:0.7,depthWrite:false
  }),500);
  pools.frustumCulled=false;
  pools.renderOrder=-1;
  scene.add(pools);
  const obj=new T.Object3D(),rot=new T.Matrix4(),ink=new T.Color(0x010414),shine=new T.Color(0x008acb);
  obj.rotation.x=-Math.PI/2;
  return (...sets)=>{
    let i=0;
    for(const blocks of sets)for(const b of blocks){
      const p=b.position;
      if(p.y>4.5)continue;
      const a=rot.makeRotationFromQuaternion(obj.quaternion.copy(b.quaternion)).elements;
      const [x,y,z]=b.size;
      const span=k=>Math.abs(a[k])*x+Math.abs(a[k+4])*y+Math.abs(a[k+8])*z;
      const factor=1-Math.max(0,p.y-span(1)*0.5)*0.85;
      if(factor<0.02)continue;
      obj.position.set(p.x,0.012,p.z);
      obj.scale.set((span(0)+1.3)*factor,(span(2)+1.3)*factor,1);
      obj.updateMatrix();
      pools.setMatrixAt(i,obj.matrix);
      pools.setColorAt(i++,b.kind==='glass'?shine:ink);
    }
    pools.count=i;pools.instanceMatrix.needsUpdate=true;
    if(i)pools.instanceColor.needsUpdate=true;
  };
}

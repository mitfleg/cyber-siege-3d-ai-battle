// Coordinates are in metres. Every part is specified by its bottom elevation.
export const stressIndex=4;
export const levels = [
  {name:'Аванпост', distance:32, focus:4.2, yaw:0.245, pitch:0.142, radius:12},
  {name:'Кристальный купол', distance:46, focus:6.72, yaw:-0.24, pitch:0.123, radius:14},
  {name:'Цитадель реакторов', distance:44, focus:5.1, yaw:0.3, pitch:0.145, radius:16},
  {name:'Бастион Стража', distance:44, focus:6.45, yaw:0.11, pitch:0.119, radius:16, duel:true},
  {name:'Стресс-тест: 500 блоков', distance:54, focus:11.5, yaw:0.235, pitch:0.16, radius:19, fov:51, stress:true}
];

export function layout(index, add) {
  function part(kind, x, y, z, w, h, d, style = '') {
    add(kind, [x, y + h/2, z], [w,h,d], style);
  }
  const stone = (...args) => part('concrete', ...args);
  const beam = (...args) => part('steel', ...args);
  const glass = (...args) => part('glass', ...args);
  const core = (x,y,z) => part('core',x,y,z,2.26,2.26,2.26);
  const signs = [-1,1];

  function bay(x,y,z,w,d,h,upper=false) {
    const p = upper ? 0.86 : 1.12;
    for (const a of signs) for (const b of signs) {
      stone(x+a*(w-p)/2,y,z+b*(d-1.2)/2,p,h,1.2,'pier');
    }
    for (const a of signs) glass(x+a*(w-0.23)/2,y,z,0.32,h,d-2.43);
    if (!upper) {
      const pane=(w-2*p)/2;
      for (const s of signs) glass(x+s*pane/2,y,z+d/2-0.28,pane-0.034,h,0.34);
    }
    glass(x,y,z-d/2+0.25,w-2*p-0.04,h,0.34);
    beam(x,y+h,z,w+0.24,0.62,d+0.24,'girder');
    return y+h+0.62;
  }

  function roof(x,y,z,w,d,antenna=0) {
    stone(x,y,z,w-0.26,0.52,d-0.3,'cap');
    for (const a of signs) {
      stone(x+a*(w/2-0.72),y+0.52,z,1,0.42,d-0.6,a===antenna?'mast':'rim');
    }
  }
  function bridge(x,y,z,w,depth) {
    beam(x,y,z,w,0.56,depth,'truss');
    for (const s of signs) glass(x,y+0.56,z+s*(depth/2-0.14),w-0.1,0.83,0.22);
  }
  if(index===0) {
    for (const s of signs) {
      const x = s*5.97;
      const y=bay(x,0,0.85,5.2,5.4,3.14);
      const top=bay(x,y,0.85,5.2,5.4,2.94,true);
      core(x,y,2.14);
      roof(x,top,0.85,5.2,5.4,s);
      stone(s*2.37,0,-0.15,1.27,3.14,4,'pier');
      stone(s*2.32,3.76,-1.18,1.36,3.58,3.8,'pier');
    }
    beam(0,3.14,-0.15,6.45,0.62,5.94,'truss');
    glass(0,3.76,-2.88,3.22,3.58,0.36);
    for(const s of signs) glass(s*0.815,3.76,0.51,1.59,3.58,0.33);
    beam(0,7.34,-1.18,6.4,0.62,4.22,'girder');
    stone(0,7.96,-1.18,5.05,1.85,3.68,'number');
    beam(0,9.81,-1.18,5.52,0.38,4,'crown');
  } else if(index===1) {
    let y=0;
    for (let i=0;i<4;i++) {
      const w=7.1-i*0.64, d=6.4-i*0.52;
      if(i===3) core(0,y,-0.62);
      y=bay(0,y,-1.34,w,d,3.05,i===3);
      if(i===3) glass(0,y-3.67,-1.34+d/2-0.2,w-1.8,3.05,0.26,'shield');
    }
    stone(0,y,-1.34,4.95,0.94,4.4,'number');
    glass(0,y+0.94,-1.34,3.9,1.95,3.9,'dome');
    for (const s of signs) {
      const x=8.36*s;
      let base = bay(x,0,1.9,4.48,4.6,3.05);
      core(x,base,2.2);
      glass(x,base,4.02,2.7,3.05,0.31,'shield');
      base=bay(x,base,1.9,4.48,4.6,3.05,true);
      roof(x,base,1.9,4.48,4.6,s);
      // Cantilevers rest on top of both projecting deck edges.
      bridge(4.675*s,3.67,0.87,2.76,1.32);
      bridge(4.84*s,7.34,0.34,2.78,1.14);
    }
  } else if(index===2) {
    for (let i=-2;i<=2;i++) {
      const x=i*5.26, z=2.35*Math.abs(i)-2.55;
      let y=0;
      for(let j=0;j<2-Math.abs(i);j++) y=bay(x,y,z,4.91,5.15,3.06);
      core(x,y,z+0.82);
      y=bay(x,y,z,4.91,5.15,3.06,true);
      if(i===0) stone(0,y,z,4.5,1.56,4.8,'number');
      roof(x,y+(i===0?1.56:0),z,4.91,5.15,Math.sign(i));
      if(i!==0) {
        stone(x,0,z+3.33,3.7,1.02,1.2,'cap');
        glass(x,1.02,z+3.33,3.45,1.58,0.38,'shield');
      }
    }
  } else if(index===3) {
    const z=-1.7;
    let y=bay(0,0,z,7.64,6.8,2.96);
    core(0,y,z+1.37);
    y=bay(0,y,z,6.96,6.08,2.85,true);
    y=bay(0,y,z,6.35,5.46,2.73);
    beam(0,y,z,7,0.6,5.84,'crown');
    part('guardian',0,y+0.6,z,5.18,3.84,3.58);
    for(const s of signs){
      // Two independent outer power stations and load-bearing buttresses.
      const x=s*6.38;
      let h=bay(x,0,0.1,4.38,5.14,2.96);
      h=bay(x,h,0.1,4.38,5.14,2.37);
      roof(x,h,0.1,4.38,5.14,s);
      const outer=11.32*s;
      core(outer,0,3.52);
      const base=bay(outer,0,2.82,4.88,5.02,2.96,true);
      roof(outer,base,2.82,4.88,5.02,0);
      stone(2.86*s,0,3.44,1.43,2.96,2.58,'pier');
      stone(2.86*s,2.96,3.44,1.6,0.62,2.74,'cap');
    }
  } else if(index===stressIndex) {
    // 3 × 7 + 4 × 5 + 3 × 3 bays. Each has 4 load-bearing piers,
    // 2 side and 2 back panes, a front pane or core, and a steel deck.
    const widths=[3,3,3,2,2,2,2,1,1,1];
    for(const [floor,half] of widths.entries()){
      const y=floor*2.7;
      for(let column=-half;column<=half;column++){
        const x=column*4.56, z=Math.abs(column)*0.93;
        for(const side of signs){
          for(const end of signs)stone(x+side*1.72,y,z+end*1.96,0.84,2.2,1.06,'pier');
          glass(x+side*1.97,y,z,0.3,2.16,2.81);
          glass(x+side*0.65,y,z-2.28,1.26,2.16,0.32);
        }
        if(column===0)part('core',x,y,z+1.08,2.04,2.04,2.04);
        else glass(x,y,z+2.28,2.56,2.16,0.32);
        const roofEdge=Math.abs(column)>(widths[floor+1]??-1);
        beam(x,y+2.2,z,4.47,0.5,5.2,roofEdge?(column?'spire':'crest'):'girder');
      }
    }
  }
}

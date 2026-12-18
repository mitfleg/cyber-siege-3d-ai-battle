import { Body } from 'cannon-es';

const colors=fps=>fps>=55?'#52f4a8':fps>=35?'#ffd663':'#ff576d';
const get=id=>document.getElementById(id);
function print(id,value){
  const node=get(id);
  if(node.textContent!==String(value))node.textContent=value;
}

export class Telemetry {
  constructor(){
    this.ctx=get('history').getContext('2d');
    this.panel=get('telemetry');
    this.samples=[];
  }
  reset(){
    this.start=null;
    this.frames=0;
    this.samples.length=0;
    print('fps','—');print('frametime','—');
    this.panel.style.removeProperty('--rate');
    this.plot();
  }
  sample(now,world,calls){
    // Use the actual spacing of rendered frames. No simulation multiplier,
    // delta clamp, nominal monitor frequency or synthetic frames.
    if(this.start===null){
      this.start=now;
    }else{
      this.frames++;
      if(now-this.start<240)return;
      const ms=(now-this.start)/this.frames;
      const fps=Math.round(1000/ms);
      this.panel.style.setProperty('--rate',colors(fps));
      print('fps',fps);
      print('frametime',ms.toFixed(1).replace('.',','));
      this.samples.push(fps);
      if(this.samples.length>60)this.samples.shift();
      this.plot();
      this.start=now;
      this.frames=0;
    }
    let moving=0,sleeping=0,fixed=0;
    for(const b of world.bodies){
      if(b.type===Body.STATIC)fixed++;
      else if(b.sleepState===Body.SLEEPING)sleeping++;
      else moving++; // SLEEPY bodies are still integrated by Cannon.
    }
    print('body-total',world.bodies.length);
    print('awake',moving);print('sleeping',sleeping);print('static',fixed);
    print('calls',calls);
  }
  plot(){
    const g=this.ctx,w=g.canvas.width,h=g.canvas.height;
    const ceiling=Math.max(70,...this.samples);
    g.clearRect(0,0,w,h);
    g.lineWidth=1;
    g.strokeStyle='#324964';
    g.beginPath();
    for(let x=0;x<=w;x+=w/12){g.moveTo(x,0);g.lineTo(x,h)}
    for(let y=0;y<=h;y+=h/3){g.moveTo(0,y);g.lineTo(w,y)}
    g.stroke();
    if(!this.samples.length)return;
    const dx=w/60;
    const y=f=>h-3-f*(h-9)/ceiling;
    let x=w-dx*this.samples.length;
    let last=y(this.samples[0]);
    for(const f of this.samples){
      const color=colors(f),next=y(f);
      g.fillStyle=color+'26';
      g.beginPath();g.moveTo(x,h);g.lineTo(x,last);g.lineTo(x+dx,next);g.lineTo(x+dx,h);g.fill();
      g.strokeStyle=color;g.lineWidth=3;
      g.beginPath();g.moveTo(x,last);g.lineTo(x+dx,next);g.stroke();
      x+=dx;last=next;
    }
  }
}

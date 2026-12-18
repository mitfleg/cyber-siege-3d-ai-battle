// Short synthesised voices share a compressor and a reversible master gain.
export class Synth {
  enabled=true;
  last={};
  voices=new Set();
  cents=0;
  reset(){
    for(const source of this.voices)source.stop();
    this.voices.clear();
    this.last={};
    this.cents=0;
  }
  speed(scale){
    // Shift both oscillators and filtered noise. Keep bass above the
    // sub-audible range even when the simulation is running at 22%.
    const cents=600*Math.log2(scale);
    if(cents===this.cents)return;
    this.cents=cents;
    for(const voice of this.voices)voice.detune.setTargetAtTime(cents,this.ctx.currentTime,0.032);
  }
  unlock(){
    if(!this.enabled || !window.AudioContext || navigator.userActivation?.hasBeenActive===false) return;
    if(!this.ctx){
      const c=this.ctx=new AudioContext();
      this.master=c.createGain();
      this.master.gain.value=0.61;
      this.master.connect(c.createDynamicsCompressor()).connect(c.destination);
      this.buffer=c.createBuffer(1,c.sampleRate*2,c.sampleRate);
      const data=this.buffer.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    }
    if(this.ctx.state==='suspended') this.ctx.resume().catch(()=>{});
  }
  toggle(){
    this.enabled=!this.enabled;
    this.unlock();
    if(this.ctx) this.master.gain.setTargetAtTime(this.enabled?0.61:0,this.ctx.currentTime,0.012);
    return this.enabled;
  }
  play(event){
    if(!this.enabled||!this.ctx) return;
    const c=this.ctx, now=c.currentTime;
    if(now-(this.last[event]??-1)<0.055)return;
    this.last[event]=now;
    const note=(type,from,to,duration,volume,delay=0,attack=0.004)=>{
      const t=now+delay;
      const env=c.createGain();
      let source,freq;
      if(type==='noise'){
        source=c.createBufferSource();source.buffer=this.buffer;
        const filter=c.createBiquadFilter();
        filter.type='lowpass';freq=filter.frequency;
        source.connect(filter).connect(env);
      }else{
        source=c.createOscillator();source.type=type;
        freq=source.frequency;
        source.connect(env);
      }
      freq.setValueAtTime(from,t);freq.exponentialRampToValueAtTime(to,t+duration);
      env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(volume,t+attack);
      env.gain.exponentialRampToValueAtTime(0.0001,t+duration);
      env.connect(this.master);
      source.detune.value=this.cents;
      this.voices.add(source);
      source.onended=()=>this.voices.delete(source);
      source.start(t);source.stop(t+duration+0.01);
    };
    switch(event){
      case 'warning':
        note('sine',198,980,1.56,0.32,0,1.44);
        note('triangle',204,993,1.55,0.18,0,1.43);break;
      case 'plasma':
        note('sawtooth',710,71,0.64,0.17);note('noise',4200,290,0.41,0.49);break;
      case 'intercept':case 'shieldBreak':
        note('triangle',1920,142,0.72,0.32);note('noise',7200,520,0.85,0.57);
        note('sine',210,63,0.69,0.79);break;
      case 'tactical':
        note('sine',1020,185,0.5,0.33);note('triangle',630,104,0.6,0.19);break;
      case 'critical':
        note('triangle',365,56,0.55,0.84);note('sine',1010,830,0.41,0.31);break;
      case 'shoot':
        note('noise',9200,180,0.4,0.95);note('triangle',225,38,0.56,1.2);note('sine',92,34,0.46,0.82);break;
      case 'split':
        for(let i=0;i<3;i++)note('triangle',450+i*175,1550,0.17,0.26,i*0.043);break;
      case 'well':
        for(const n of [43,46,88,134])note('triangle',n,n*3,1.32,0.37,0,0.9);
        note('noise',240,1200,1.21,0.34,0,1.08);break;
      case 'shatter':
        note('noise',12600,2500,0.26,0.33);
        for(const f of [1680,2200,3940,5260,6350])note('sine',f,f*0.8,0.36,0.077,Math.random()*0.09);break;
      case 'strike':case 'crack':
        note('noise',1800,120,0.5,0.69);note('triangle',125,47,0.34,0.39);
        note('noise',720,80,0.37,0.56,0.104);break;
      case 'playerHit':case 'lost':case 'bossDown':case 'blast':case 'reactor':
        note('noise',4500,72,1.6,1.1);
        note('noise',520,50,1.65,1.1,0.155);
        note('sine',146,26,1.4,1.5);
        note('triangle',89,25,1.25,0.84,0.067);
        if(event==='reactor'||event==='bossDown')note('sine',62,29,1.85,1.34,0.17);
    }
  }
}

export const recharge=7;
const hold=1.15, recovery=0.28;
export class BattleClock {
  constructor(){this.reset()}
  reset(){
    this.remaining=0;
    this.cooldown=0;
    this.scale=1;
  }
  trigger(manual=false){
    if(manual){
      if(this.cooldown>0||this.remaining>0)return false;
      this.cooldown=recharge;
    }
    this.remaining=hold+recovery;
    this.scale=0.22;
    return true;
  }
  // Cooldown and the speed ramp use wall time, independent of the fixed physics tick.
  advance(seconds){
    this.cooldown=Math.max(0,this.cooldown-seconds);
    this.remaining=Math.max(0,this.remaining-seconds);
    const t=1-Math.min(1,this.remaining/recovery);
    this.scale=0.22+0.78*t*t*(3-2*t);
    return seconds*this.scale;
  }
}

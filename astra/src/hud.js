import { recharge } from './time.js';
import { levels, stressIndex } from './levels.js';

const rounds=[
  ['Кинетическое ядро','#ffa02d','Пробивает бетонные опоры'],
  ['Кассетный залп ×3','#2cdeff','Повторный выстрел разделяет кассету в воздухе'],
  ['Грави-бомба','#bd76ff','Магнит стягивает блоки на 1,2 секунды и разбрасывает их']
];

function artwork(i,color){
  const casing='url(#metal'+i+')', flare='url(#flare'+i+')';
  const bullet=`
    <path fill="${flare}" d="M-97-10H0v21h-119z"/>
    <path fill="${color}" d="M-79 0-30-2v4zM-56-9l29-2v3zM-65 10l40 1v1z"/>
    <path fill="#060d1a" d="M-39-14H7Q30-14 49 0 31 14 7 14h-46Z"/>
    <path fill="${casing}" d="M-37-13H4v26h-41zM9-13Q30-13 47 0 30 12 9 13Z"/>
    <path fill="#0b152a" d="M-32-14h7v28h-7zM-19-14h3v28h-3zM-2-13H9v26H-2Z"/>
    <path fill="${color}" d="M-31-13h3v26h-3zM1-14h5v28H1zM15-11Q31-10 46 0 34-6 15-6Z"/>
    <path fill="white" d="M-31-9h3v3h-3zM1-9h5v4H1zM13-8q13 0 24 4L13-6Z"/>
    <path fill="#152133" d="M-23-3H0v7h-23zM-35-10l-11-10h13l12 10zM-35 10l-11 10h13l12-10Z"/>
    <path fill="${color}" d="M-21-1h14v2h-14zM-44-19h10l2 2h-10zM-44 19h10l2-2h-10Z"/>
  `;
  const art=i===0?`<g transform="translate(90 45) rotate(-29) scale(1.14 1.28)">${bullet}</g>`:i===1?
    [[63,37],[90,45],[112,56]].map(([x,y],j)=>`<g transform="translate(${x} ${y}) rotate(-39) scale(${j===1?0.78:0.62})">${bullet}</g>`).join(''):
    `<g transform="translate(84 44) rotate(-32)">
      <ellipse fill="none" stroke="#9861ff" stroke-width="1" rx="55" ry="15"/>
      <circle fill="${casing}" r="31"/><circle fill="#0a091e" r="27"/>
      <circle fill="#6c28cf" stroke="${color}" stroke-width="2" r="22"/>
      <circle fill="#160638" stroke="#edbcff" stroke-width="1.7" r="17"/>
      ${[0,90,180,270].map(a=>`<g transform="rotate(${a})"><path fill="${casing}" d="M-13-29-9-34H9l4 5-4 16-9 3-9-3Z"/><path fill="#1b1b3f" d="M-6-31H6L4-15H-4Z"/><path fill="${color}" d="M-2-28h4v11h-4Z"/></g>`).join('')}
      <circle fill="#9e45ff" r="10"/><circle fill="white" r="5"/>
      <path fill="none" stroke="#d5a5ff" stroke-width="2" d="M-55 0C-55 24 55 20 55 0"/>
    </g>`;
  return `<svg viewBox="0 0 160 88" aria-hidden="true"><defs>
    <linearGradient id="metal${i}" x2="0" y2="1">
      ${['#243954','#8599b8','#f6fbff','#7389a6','#34425b','#172032','#344964','#070f1d','#9bafc7'].map((v,n)=>`<stop offset="${n/8}" stop-color="${v}"/>`).join('')}
    </linearGradient><linearGradient id="flare${i}"><stop stop-color="${color}" stop-opacity="0"/><stop offset="1" stop-color="${color}"/></linearGradient>
  </defs>${art}</svg>`;
}

export const el=id=>document.getElementById(id);
export function hud(actions){
  const choices=el('ammo'),tabs=el('levels'),power=el('power');
  el('stress').onclick=()=>actions.load(stressIndex);
  el('volley').onclick=actions.volley;
  levels.slice(0,stressIndex).forEach(({name},i)=>{
    const btn=document.createElement('button');
    btn.innerHTML=`<b>0${i+1}</b> ${name}`;
    btn.onclick=()=>actions.load(i);
    tabs.append(btn);
  });
  rounds.forEach(([name,color,hint],i)=>{
    const btn=document.createElement('button');
    btn.title=hint;
    btn.style.setProperty('--tint',color);
    btn.innerHTML=`<kbd>${i+1}</kbd>${artwork(i,color)}<span>${name}</span>`;
    btn.onclick=()=>actions.select(i);
    choices.append(btn);
  });
  function setPower(n){
    power.value=n;
    power.style.setProperty('--fill',100*(power.value-10)/90+'%');
    el('amount').textContent=power.value+'%';
  }
  power.oninput=()=>setPower(power.value);
  el('minus').onclick=()=>setPower(Number(power.value)-5);
  el('plus').onclick=()=>setPower(Number(power.value)+5);
  setPower(75);
  const choose=(parent,i)=>Array.from(parent.children).forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
  el('sound').onclick=()=>{
    const on=actions.toggle();
    const btn=el('sound');
    btn.setAttribute('aria-pressed',on);
    btn.title=on?'Выключить звук':'Включить звук';
    btn.setAttribute('aria-label',btn.title);
    btn.querySelector('use').setAttribute('href',on?'#audio':'#muted');
  };
  el('view').onclick=actions.view;
  el('restart').onclick=el('replay').onclick=actions.reset;
  el('fire').onclick=actions.fire;
  el('tactical').onclick=actions.tactical;
  for(const [key,dir] of [['left',-1],['right',1]]){
    const button=el(key);
    button.onpointerdown=e=>{
      button.setPointerCapture(e.pointerId);
      actions.steer(key,dir);
    };
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=()=>actions.steer(key,0);
    button.onclick=e=>{
      if(!e.detail){actions.steer(key,dir);actions.steer(key,0)}
    };
  }
  function set(id,text){
    const node=el(id);
    if(node.textContent!==text)node.textContent=text;
  }
  function battle(d){
    set('health',d.hp+'%');
    set('armor',d.integrity+'%');
    el('boss-bar').style.width=d.hp+'%';
    el('gun-bar').style.width=d.integrity+'%';
    el('left').classList.toggle('driving',d.drive<0);
    el('right').classList.toggle('driving',d.drive>0);
    set('shield-status',d.shield?'Щит поглощает '+d.shield+'% урона':'Щит разрушен');
    el('protection').classList.toggle('broken',!d.shield);
    const warning=d.lock?'Лазерный захват · Уклоняйтесь':d.plasma?'Плазма · Сбейте заряд':'';
    const status=d.sim.time<d.messageUntil?d.status:'';
    set('signal',warning||status);
    el('signal').classList.toggle('danger',!!warning);
    el('game').classList.toggle('targeted',!!d.lock);
  }
  let previous='';
  return {
    select:i=>choose(choices,i),
    load(i){
      el('victory').close();
      choose(tabs,i);
      el('duel').hidden=!levels[i].duel;
      el('telemetry').hidden=!levels[i].stress;
      el('stress').setAttribute('aria-pressed',!!levels[i].stress);
      el('game').classList.remove('targeted');
      set('core-label',levels[i].duel?'Генераторы':'Реакторы');
      el('next').onclick=levels[i].duel?actions.reset:actions.next;
      el('replay').onclick=levels[i].duel?actions.next:actions.reset;
    },
    update(sim,clock){
      if(sim.duel)battle(sim.duel);
      if(sim.stress)el('volley').disabled=sim.cooldown>0;
      const active=clock.remaining>0;
      const slow=el('tactical');
      slow.disabled=active||clock.cooldown>0||sim.win||sim.lose;
      slow.style.setProperty('--charge',100*(1-clock.cooldown/recharge)+'%');
      set('recharge',clock.cooldown>0?clock.cooldown.toFixed(1).replace('.',',')+' с':'Shift');
      set('time-label',active?'Время ×'+clock.scale.toFixed(2).replace('.',','):'Замедление');
      slow.classList.toggle('slowing',active);
      el('game').classList.toggle('slow',active);
      const values=[sim.score,sim.cores,sim.totalCores,sim.shots,!!sim.cluster].join();
      if(previous===values) return;
      previous=values;
      el('damage').textContent=sim.score+'%';
      el('progress').firstElementChild.style.width=sim.score+'%';
      el('remaining').textContent=sim.cores;
      el('total').textContent=sim.totalCores;
      el('shots-count').textContent=sim.shots;
      el('fire').querySelector('span').textContent=sim.cluster?'Разделить':'Выстрел';
    },
    victory(i,sim){
      el('result').textContent='0'+(i+1)+' · '+levels[i].name;
      const duel=sim.duel;
      el('victory').classList.toggle('defeat',sim.lose);
      el('victory').querySelector('h2').textContent=sim.lose?'Орудие уничтожено':duel?'Страж повержен':'Уровень пройден';
      const report=duel?(sim.lose?'Страж '+duel.hp+'%':'Прочность орудия '+duel.integrity+'%'):'Разрушено '+sim.score+'%';
      set('summary',report+' · Выстрелов '+sim.shots);
      set('next',duel?'Реванш':'Следующий уровень');
      set('replay',duel?'К первому уровню':'Сыграть ещё раз');
      el('victory').showModal();
    }
  };
}

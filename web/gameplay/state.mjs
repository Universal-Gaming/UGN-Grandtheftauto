export const initial=()=>({money:0,health:100,armor:0,wanted:0,heat:0,mission:null,completed:[]});
export function tick(s,dt){if(!Number.isFinite(dt)||dt<0)return;s.heat=Math.max(0,s.heat-dt);if(!s.heat&&s.wanted){s.wanted--;s.heat=s.wanted?30:0;}}
export function crime(s,severity=1){s.wanted=Math.min(6,s.wanted+Math.max(1,Math.floor(severity)));s.heat=30;}
export function credit(s,n){if(Number.isSafeInteger(n)&&n>=0&&Number.isSafeInteger(s.money+n))s.money+=n;}
export function spend(s,n){if(!Number.isSafeInteger(n)||n<0||n>s.money)return false;s.money-=n;return true;}
export function start(s,id){if(s.mission||s.completed.includes(id)||!Object.hasOwn(missions,id))return false;s.mission=id;return true;}
export const missions={arrival:{title:'First arrival',reward:250,x:40,z:40}};
export function updateMission(s,p){const m=missions[s.mission];if(m&&Math.hypot(p.x-m.x,p.z-m.z)<4){credit(s,m.reward);s.completed.push(s.mission);s.mission=null;return true;}return false;}
export function save(s,storage=localStorage){storage.setItem('ugn.gameplay.v1',JSON.stringify(s));}
export function load(storage=localStorage){try{const v=JSON.parse(storage.getItem('ugn.gameplay.v1'));if(!v||!Number.isSafeInteger(v.money)||v.money<0)return initial();const s=initial();for(const k of ['health','armor','wanted','heat'])if(Number.isFinite(v[k]))s[k]=Math.max(0,Math.min(k==='wanted'?6:k==='heat'?30:100,v[k]));s.money=v.money;s.completed=Array.isArray(v.completed)?[...new Set(v.completed.filter(k=>Object.hasOwn(missions,k)))]:[];s.mission=Object.hasOwn(missions,v.mission)&&!s.completed.includes(v.mission)?v.mission:null;return s;}catch{return initial();}}

// Compatibility entry: every mutation uses the authoritative v2 engine.
// Legacy money arguments are whole fictional dollars; canonical cash is cents.
import {createGame,initialState} from './core/game-state.mjs';
import {createSaveManager,migrateLegacy} from './persistence/save-manager.mjs';
import {MISSIONS} from './content/catalog.mjs';
export {createGame,initialState,validateState} from './core/game-state.mjs';
export const missions=MISSIONS;
const sessions=new WeakMap();
function attach(source){const position={x:0,y:0,z:0},adapter={has:name=>name==='snapshot',snapshot:()=>({ok:true,value:{position,heading:0,velocity:{x:0,y:0,z:0},vehicle:null}}),request:name=>({ok:false,code:'unavailable',message:`Renderer capability unavailable: ${name}`})};const game=createGame({state:source,adapter});Object.defineProperty(game.state,'money',{get(){return this.cash/100;},enumerable:false});const session={game,position};sessions.set(game.state,session);return session;}
function session(state){const found=sessions.get(state);if(!found)throw new TypeError('Use initial() or await load() to create a validated gameplay state.');return found;}
export function initial(){return attach(initialState()).game.state;}
export function tick(state,dt){session(state).game.tick(dt);}
export function credit(state,dollars){return Number.isSafeInteger(dollars)&&dollars>=0&&session(state).game.act('economy.credit',{amount:dollars*100}).ok;}
export function spend(state,dollars){return Number.isSafeInteger(dollars)&&dollars>=0&&session(state).game.act('economy.spend',{amount:dollars*100}).ok;}
export function crime(state,severity=1){return session(state).game.act('crime.report',{severity,witnessed:true});}
export function start(state,id){return session(state).game.act('mission.start',{id}).ok;}
export function updateMission(state,p){if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.z))return false;const s=session(state),before=state.missions.completed.length;Object.assign(s.position,{x:p.x,y:p.y??0,z:p.z});s.game.tick(.001);s.game.act('mission.interact');return state.missions.completed.length>before;}
// Structured saves use IndexedDB; these legacy convenience functions are async.
export async function save(state){const manager=createSaveManager();try{return await manager.save('legacy-api',state);}finally{manager.close();}}
export async function load(storage=globalThis.localStorage){const manager=createSaveManager({storage});try{const result=await manager.load('legacy-api');if(result.ok)return attach(result.value).game.state;const legacy=storage?.getItem('ugn.gameplay.v1');return attach(legacy?migrateLegacy(JSON.parse(legacy)):initialState()).game.state;}catch{return initial();}finally{manager.close();}}

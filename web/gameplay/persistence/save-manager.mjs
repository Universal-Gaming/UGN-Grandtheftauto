import { initialState,validateState } from '../core/game-state.mjs';
const failure=(code,error)=>({ok:false,code,message:String(error?.message??error)});
const slotValid=slot=>typeof slot==='string'&&/^[a-z0-9_-]{1,32}$/.test(slot);
export function migrateLegacy(value){
  if(!value || !Number.isSafeInteger(value.money)||value.money<0||!Number.isSafeInteger(value.money*100))throw new TypeError('Invalid legacy balance.');
  const s=initialState();s.cash=value.money*100;
  for(const key of ['health','armor'])if(Number.isFinite(value[key]))s[key]=Math.min(100,Math.max(0,value[key]));
  // Legacy crime heat was a time-to-decay counter, not witnessed police evidence.
  // Clear it on migration rather than inventing a sighting or world entity.
  if(Array.isArray(value.completed)&&value.completed.includes('arrival')){s.missions.completed=['arrival'];s.missions.rewards=['arrival'];}
  if(value.mission==='arrival'&&!s.missions.completed.includes('arrival'))s.missions.active={id:'arrival',kind:'mission',stage:0,run:0};
  return validateState(s);
}
export function createSaveManager(options={}){
  const idb=options.indexedDB??globalThis.indexedDB;let storage;try{storage=options.storage??globalThis.localStorage;}catch{}let pending=null,db=null;
  async function open(){if(db)return db;if(pending)return pending;if(!idb)throw new Error('IndexedDB is unavailable.');pending=new Promise((resolve,reject)=>{const request=idb.open('ugn-gameplay',2);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('slots'))request.result.createObjectStore('slots',{keyPath:'slot'});};request.onerror=()=>reject(request.error);request.onblocked=()=>reject(new Error('Close other gameplay tabs before upgrading saves.'));request.onsuccess=()=>{db=request.result;db.onversionchange=()=>{db.close();db=null;pending=null;};resolve(db);};});try{return await pending;}catch(error){pending=null;throw error;}}
  async function read(slot){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('slots','readonly'),r=slot?tx.objectStore('slots').get(slot):tx.objectStore('slots').getAll();let value;r.onsuccess=()=>value=r.result;tx.oncomplete=()=>resolve(value);tx.onabort=tx.onerror=()=>reject(tx.error??r.error);});}
  function decode(record){if(!record||record.schemaVersion!==2)throw new Error('Incompatible save version.');return validateState(record.state);}
  async function save(slot,state){
    if(!slotValid(slot))return failure('invalid','Invalid save slot.');
    let valid;try{valid=validateState(state);}catch(error){return failure('invalid',error);}
    try{const db=await open();const record=await new Promise((resolve,reject)=>{const tx=db.transaction('slots','readwrite'),store=tx.objectStore('slots'),r=store.get(slot);let value;tx.onerror=tx.onabort=()=>reject(tx.error??new Error('Save transaction aborted. Previous save retained.'));r.onsuccess=()=>{const previous=r.result;if(previous?.schemaVersion && previous.schemaVersion!==2){tx.abort();return;}value={slot,schemaVersion:2,savedAt:new Date().toISOString(),name:slot==='auto'?'Autosave':`Slot ${slot}`,playSeconds:valid.statistics.playSeconds,state:valid,backup:null};if(previous){try{decode(previous);value.backup={...previous,backup:null};}catch{value.backup=previous.backup??null;}}store.put(value);};tx.oncomplete=()=>resolve(value);});return {ok:true,value:record};}catch(error){return failure(error?.name==='QuotaExceededError'?'quota':'storage',error);}
  }
  async function load(slot){if(!slotValid(slot))return failure('invalid','Invalid save slot.');try{const record=await read(slot);if(!record)return failure('missing','No save in this slot.');try{return {ok:true,value:decode(record)};}catch(error){if(record.schemaVersion!==2)return failure('incompatible',error);if(record.backup){try{return {ok:true,value:decode(record.backup),recovered:true};}catch{}}return failure('corrupt',error);}}catch(error){return failure('storage',error);}}
  return {save,load,
    async list(){try{return {ok:true,value:(await read()).map(({slot,savedAt,name,playSeconds,schemaVersion})=>({slot,savedAt,name,playSeconds,schemaVersion})).sort((a,b)=>b.savedAt.localeCompare(a.savedAt))};}catch(error){return failure('storage',error);}},
    async delete(slot){if(!slotValid(slot))return failure('invalid','Invalid save slot.');try{const db=await open();await new Promise((resolve,reject)=>{const tx=db.transaction('slots','readwrite');tx.objectStore('slots').delete(slot);tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);});return {ok:true};}catch(error){return failure('storage',error);}},
    async export(slot){const result=await load(slot);return result.ok?{ok:true,value:JSON.stringify({format:'ugn-gameplay-save',version:2,state:result.value},null,2)}:result;},
    async import(slot,text){try{if(typeof text!=='string'||text.length>4*1024*1024)throw new Error('Import exceeds the 4 MB save limit.');const data=JSON.parse(text);if(data.format!=='ugn-gameplay-save'||data.version!==2)throw new Error('Unsupported import format.');return await save(slot,validateState(data.state));}catch(error){return failure('invalid',error);}},
    async migrateLegacy(){try{const raw=storage?.getItem('ugn.gameplay.v1');if(!raw)return {ok:true,value:null};const existing=await read('legacy');if(existing)return {ok:true,value:'legacy'};const result=await save('legacy',migrateLegacy(JSON.parse(raw)));return result.ok?{ok:true,value:'legacy'}:result;}catch(error){return failure('migration',error);}},
    close(){db?.close();db=null;pending=null;}
  };
}

import {validateIronhavenState, initialIronhavenState} from './runtime.mjs';

// Separate database and schema: old renderer/gameplay saves are never overwritten.
export function createIronhavenSaves(content, {indexedDB: idb = globalThis.indexedDB, storage = globalThis.localStorage} = {}) {
  let connection;
  const fail = error => ({ok:false,message:String(error?.message ?? error)});
  async function open() {
    if(connection)return connection;
    connection=await new Promise((resolve,reject)=>{
      const request=idb.open('ugn-ironhaven',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('slots',{keyPath:'id'});
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(new Error('Close other Ironhaven tabs before updating saves.'));
      request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();connection=null;};resolve(db);};
    });return connection;
  }
  async function record(id='continue') {
    const db=await open();return new Promise((resolve,reject)=>{
      const tx=db.transaction('slots','readonly'),request=tx.objectStore('slots').get(id);let value;
      request.onsuccess=()=>value=request.result;tx.oncomplete=()=>resolve(value);tx.onerror=tx.onabort=()=>reject(tx.error);
    });
  }
  function compatible(value){return value?.schemaVersion===1&&value.state?.schemaVersion===1&&value.state?.contentVersion==='1';}
  function decode(value){if(!compatible(value))throw new Error('Unsupported Ironhaven save version. Original retained.');return validateIronhavenState(value.state,content);}
  async function save(state,id='continue') {
    try {
      const valid=validateIronhavenState(state,content),db=await open();
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('slots','readwrite'),store=tx.objectStore('slots'),request=store.get(id);
        tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error??new Error('Save aborted; previous save retained.'));
        request.onsuccess=()=>{const old=request.result;if(old&&!compatible(old)){tx.abort();return;}
          let backup=old?.backup??null;try{if(old){decode(old);backup={...old,backup:null};}}catch{}
          store.put({id,schemaVersion:1,state:valid,savedAt:new Date().toISOString(),backup});};
      });return {ok:true};
    }catch(error){return fail(error);}
  }
  async function load(id='continue') {
    try {const value=await record(id);if(!value)return fail('No Ironhaven save on this device.');
      try{return {ok:true,value:decode(value)};}catch(error){if(!compatible(value)||!value.backup)throw error;return {ok:true,value:decode(value.backup),recovered:true};}
    }catch(error){return fail(error);}
  }
  return {save,load,record,
    async migrateLegacy() {
      try {
        if(await record('legacy-original'))return {ok:true};
        const raw=storage.getItem('ugn-save');if(!raw)return {ok:true};const old=JSON.parse(raw);
        if(old.version!==1||!Number.isSafeInteger(old.money)||old.money<0||!Number.isSafeInteger(old.money*100))return fail('Legacy save retained: unsupported balance or version.');
        const state=initialIronhavenState(content);state.cashCents=old.money*100;
        if(old.player&&[old.player.x,old.player.z,old.player.yaw].every(Number.isFinite)){state.position={x:old.player.x,y:0,z:old.player.z};state.heading=old.player.yaw;}
        // No invented equivalence between Port Meridian and Ironhaven missions.
        return save(state,'legacy-original');
      }catch(error){return fail(error);}
    },
    close(){connection?.close();connection=null;}
  };
}

import {createRendererAdapter} from './renderer-adapter.mjs';
// Explicit optional bridge; never mutates the renderer's implementation.
export function createDevelopmentAdapter(frame){
  const host=frame.contentWindow.ugnCity,bridge=frame.contentWindow.ugnGameplayBridge,base=createRendererAdapter(host);
  const available={pause:!!bridge,controls:!!bridge,restorePlayer:!!bridge};
  return {...base,capabilities:Object.freeze({...base.capabilities,...available}),has(name){return available[name]??base.has(name);},request(name,payload){
    if(name==='pause'&&bridge)return bridge.pause(payload.paused);
    if(name==='controls'&&bridge)return bridge.controls(payload);
    if(name==='restorePlayer'&&bridge){const hit=base.collision(payload.position);if(!hit.ok||hit.value.blocked)return {ok:false,code:'collision',message:'Saved position is blocked in this world.'};return bridge.restore(payload);}
    return base.request(name,payload);
  },interact(){return bridge?.interact()??{ok:false,message:'Vehicle interaction unavailable.'};}};
}

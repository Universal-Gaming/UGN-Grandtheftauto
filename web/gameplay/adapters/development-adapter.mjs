import {createRendererAdapter} from './renderer-adapter.mjs';
// The same bridge supports the public renderer hooks and older local previews.
export function createDevelopmentAdapter(frame){
  const host=frame.contentWindow.ugnCity,bridge=frame.contentWindow.ugnGameplayBridge,base=createRendererAdapter(host);
  const available={pause:typeof bridge?.pause==='function'||base.has('pause'),controls:typeof bridge?.controls==='function'||typeof host?.gameplayControls==='function',restorePlayer:typeof bridge?.restore==='function'||typeof host?.gameplayRestore==='function'};
  return {...base,capabilities:Object.freeze({...base.capabilities,...available}),has(name){return available[name]??base.has(name);},request(name,payload){
    if(name==='pause'&&bridge)return bridge.pause(payload.paused);
    if(name==='controls'&&bridge)return bridge.controls(payload);
    if(name==='restorePlayer'&&bridge){const hit=base.collision(payload.position);if(!hit.ok||hit.value.blocked)return {ok:false,code:'collision',message:'Saved position is blocked in this world.'};return bridge.restore(payload);}
    if(name==='controls'&&typeof host?.gameplayControls==='function')return host.gameplayControls(payload);
    if(name==='restorePlayer'&&typeof host?.gameplayRestore==='function')return host.gameplayRestore(payload);
    return base.request(name,payload);
  },rendererSettings(){const keys=['preset','weather','hour','distance','sensitivity','firstPerson','fpsLimit'];return Object.fromEntries(keys.filter(key=>Object.hasOwn(host?.settings??{},key)).map(key=>[key,host.settings[key]]));},interact(){return bridge?.interact()??host?.gameplayInteract?.()??{ok:false,message:'Vehicle interaction unavailable.'};}};
}

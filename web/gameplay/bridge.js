// Optional development entry only. The shared renderer is loaded unchanged.
(() => {
  // Ironhaven has its own authoritative save store. Suppress the inherited
  // renderer's cosmetic autosave in this frame so legacy originals stay intact.
  // The native Original City entry and optional gameplay entry keep their saves.
  const originalSetItem=Storage.prototype.setItem;
  const isolatedSave=location.pathname.endsWith('/ironhaven/world.html');
  if(isolatedSave)Storage.prototype.setItem=function(name,value){if(this===localStorage&&name==='ugn-save')return;return originalSetItem.call(this,name,value);};
  const nativeFrame=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
  const queued=new Map(),nativeIds=new Map(),held=new Map();let next=0,paused=false,external=false,disposed=false;
  window.requestAnimationFrame=callback=>{const id=++next;queued.set(id,callback);if(!paused)schedule(id);return id;};
  function schedule(id){nativeIds.set(id,nativeFrame(time=>{nativeIds.delete(id);if(paused||disposed)return;const cb=queued.get(id);queued.delete(id);cb?.(time);}));}
  window.cancelAnimationFrame=id=>{nativeCancel(nativeIds.get(id));nativeIds.delete(id);queued.delete(id);};
  function nativeKey(type,key,code){external=true;try{(window.ugnCity?.renderer?.domElement??document.body).dispatchEvent(new KeyboardEvent(type,{key,code,bubbles:true}));}finally{external=false;}}
  function key(action,pressed){const values={forward:['w','KeyW'],backward:['s','KeyS'],left:['a','KeyA'],right:['d','KeyD'],sprint:['Shift','ShiftLeft'],jump:[' ','Space'],interact:['e','KeyE']},value=values[action];if(!value)return;const before=held.has(action);if(before===pressed)return;if(pressed)held.set(action,value);else held.delete(action);nativeKey(pressed?'keydown':'keyup',value[0],value[1]);}
  function clear(){for(const action of [...held.keys()])key(action,false);for(const [keyName,code] of [['w','KeyW'],['a','KeyA'],['s','KeyS'],['d','KeyD'],['Shift','ShiftLeft'],[' ','Space']])nativeKey('keyup',keyName,code);}
  function pause(value){if(typeof value!=='boolean')return {ok:false,message:'Invalid pause state.'};clear();paused=value;if(window.ugnCity)window.ugnCity.state.paused=value;for(const id of nativeIds.values())nativeCancel(id);nativeIds.clear();if(!paused)for(const id of queued.keys())schedule(id);return {ok:true,value:{paused}};}
  for(const type of ['keydown','keyup'])addEventListener(type,e=>{
    if(external)return;
    if(e.ctrlKey||e.metaKey||/^F\d+$/.test(e.code))return;
    e.preventDefault();e.stopImmediatePropagation();
    parent.dispatchEvent(new KeyboardEvent(type,{key:e.key,code:e.code,repeat:e.repeat,shiftKey:e.shiftKey,bubbles:true,cancelable:true}));
  },true);
  addEventListener('blur',clear);
  window.ugnGameplayBridge={
    version:1,
    pause,
    controls({held:actions=[]}){if(paused){clear();return {ok:false,code:'paused',message:'World is paused.'};}const wanted=new Set(actions);for(const action of ['forward','backward','left','right','sprint','jump'])key(action,wanted.has(action));return {ok:true};},
    interact(){if(paused)return {ok:false,message:'World is paused.'};if(window.ugnCity?.state.driving&&Math.abs(window.ugnCity.state.speed)>2)return {ok:false,message:'Stop before exiting the vehicle.'};key('interact',true);key('interact',false);return {ok:true};},
    restore({position,heading=0}){if(!position||![position.x,position.y,position.z,heading].every(Number.isFinite)||!window.ugnCity)return {ok:false,message:'Invalid restore point.'};const s=window.ugnCity.state;if(s.driving)return {ok:false,code:'unavailable',message:'Exit the current vehicle before loading a position.'};s.player.x=position.x;s.player.y=position.y;s.player.z=position.z;s.player.yaw=heading;s.speed=0;clear();return {ok:true};},
    clear,
    dispose(){clear();disposed=true;for(const id of nativeIds.values())nativeCancel(id);nativeIds.clear();queued.clear();if(isolatedSave)Storage.prototype.setItem=originalSetItem;}
  };
})();

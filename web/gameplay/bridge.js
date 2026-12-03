// The iframe forwards keyboard input to the gameplay shell. Native renderer
// hooks own simulation controls; synthetic keys are only an older-host fallback.
(() => {
  const nativeFrame=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
  const queued=new Map(),nativeIds=new Map(),held=new Map();let next=0,paused=false,external=false,disposed=false,nativeFrames=false;
  window.requestAnimationFrame=callback=>{const id=++next;queued.set(id,callback);if(!paused)schedule(id);return id;};
  function schedule(id){nativeIds.set(id,nativeFrame(time=>{nativeIds.delete(id);if(paused&&!nativeFrames||disposed)return;const cb=queued.get(id);queued.delete(id);cb?.(time);}));}
  window.cancelAnimationFrame=id=>{nativeCancel(nativeIds.get(id));nativeIds.delete(id);queued.delete(id);};
  function useNativeFrames(){if(nativeFrames)return;nativeFrames=true;window.requestAnimationFrame=nativeFrame;window.cancelAnimationFrame=nativeCancel;}
  function nativeKey(type,key,code){external=true;try{(window.ugnCity?.renderer?.domElement??document.body).dispatchEvent(new KeyboardEvent(type,{key,code,bubbles:true}));}finally{external=false;}}
  const keyValues={forward:['w','KeyW'],backward:['s','KeyS'],left:['a','KeyA'],right:['d','KeyD'],sprint:['Shift','ShiftLeft'],jump:[' ','Space'],walk:['Alt','AltLeft'],crouch:['Control','ControlLeft'],interact:['e','KeyE']};
  function key(action,pressed){const value=keyValues[action];if(!value)return;const before=held.has(action);if(before===pressed)return;if(pressed)held.set(action,value);else held.delete(action);nativeKey(pressed?'keydown':'keyup',value[0],value[1]);}
  const neutral=()=>({held:[],axes:{moveX:0,moveY:0,lookX:0,lookY:0,accelerate:0,brake:0}});
  function clear(){const host=window.ugnCity;if(typeof host?.gameplayControls==='function'){host.gameplayControls(neutral());return;}for(const action of [...held.keys()])key(action,false);for(const [keyName,code]of Object.values(keyValues))nativeKey('keyup',keyName,code);}
  function pause(value){
    if(typeof value!=='boolean')return {ok:false,message:'Invalid pause state.'};clear();const host=window.ugnCity;
    if(typeof host?.setPaused==='function'){useNativeFrames();host.setPaused(value);paused=host.state.paused===true;return paused===value?{ok:true,value:{paused}}:{ok:false,message:'Renderer did not acknowledge pause.'};}
    paused=value;if(host)host.state.paused=value;for(const id of nativeIds.values())nativeCancel(id);nativeIds.clear();if(!paused)for(const id of queued.keys())schedule(id);return {ok:true,value:{paused}};
  }
  function forwardKey(e){
    if(external||e.metaKey||/^F\d+$/.test(e.code))return;
    e.preventDefault();e.stopImmediatePropagation();
    parent.dispatchEvent(new KeyboardEvent(e.type,{key:e.key,code:e.code,repeat:e.repeat,shiftKey:e.shiftKey,altKey:e.altKey,ctrlKey:e.ctrlKey,bubbles:true,cancelable:true}));
  }
  for(const type of ['keydown','keyup'])addEventListener(type,forwardKey,true);
  addEventListener('blur',clear);
  function reportError(event){const error=event.error??event.reason;window.ugnGameplayBridge.error=String(error?.message??event.message??error??'The city renderer failed.');}
  addEventListener('error',reportError);addEventListener('unhandledrejection',reportError);
  window.ugnGameplayBridge={
    version:1,pause,
    controls(payload={}){
      if(paused){clear();return {ok:false,code:'paused',message:'World is paused.'};}
      const host=window.ugnCity;if(typeof host?.gameplayControls==='function')return host.gameplayControls(payload);
      const wanted=new Set(payload.held??[]),axes=payload.axes??{};
      if(axes.moveX<-.2)wanted.add('left');if(axes.moveX>.2)wanted.add('right');if(axes.moveY<-.2||axes.accelerate>.2)wanted.add('forward');if(axes.moveY>.2||axes.brake>.2)wanted.add('backward');
      for(const action of Object.keys(keyValues))if(action!=='interact')key(action,wanted.has(action));return {ok:true};
    },
    interact(){const host=window.ugnCity;if(paused)return {ok:false,message:'World is paused.'};if(typeof host?.gameplayInteract==='function')return host.gameplayInteract();if(host?.state.driving&&Math.abs(host.state.speed)>2)return {ok:false,message:'Stop before exiting the vehicle.'};key('interact',true);key('interact',false);return {ok:true};},
    restore(payload){
      const {position,heading=0}=payload??{},host=window.ugnCity;
      if(!position||![position.x,position.y??0,position.z,heading].every(Number.isFinite)||!host)return {ok:false,message:'Invalid restore point.'};
      if(typeof host.gameplayRestore==='function'){clear();return host.gameplayRestore(payload);}
      const s=host.state;if(s.driving)return {ok:false,code:'unavailable',message:'Exit the current vehicle before loading a position.'};Object.assign(s.player,{x:position.x,y:position.y??0,z:position.z,yaw:heading,vy:0});s.speed=0;clear();return {ok:true};
    },
    clear,
    dispose(){clear();disposed=true;for(const id of nativeIds.values())nativeCancel(id);nativeIds.clear();queued.clear();for(const type of ['keydown','keyup'])removeEventListener(type,forwardKey,true);removeEventListener('blur',clear);removeEventListener('error',reportError);removeEventListener('unhandledrejection',reportError);}
  };
})();

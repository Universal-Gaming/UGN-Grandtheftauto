export const DEFAULT_BINDINGS=Object.freeze({pause:'Escape',map:'KeyM',phone:'ArrowUp',inventory:'Tab',interact:'KeyE',secondary:'KeyF',forward:'KeyW',backward:'KeyS',left:'KeyA',right:'KeyD',sprint:'ShiftLeft',jump:'Space'});
const continuous=new Set(['forward','backward','left','right','sprint','jump','walk','crouch']);
const secondaryBindings={KeyV:'view',AltLeft:'walk',ControlLeft:'crouch'};
const validCode=code=>typeof code==='string'&&/^(Key[A-Z]|Digit[0-9]|Escape|Tab|Arrow(?:Up|Down|Left|Right)|Space|ShiftLeft|AltLeft|ControlLeft)$/.test(code);
const neutralAxes=()=>({moveX:0,moveY:0,lookX:0,lookY:0,accelerate:0,brake:0});
export function createInputManager({target=window,onAction=()=>{},adapter,getGamepads=()=>globalThis.navigator?.getGamepads?.()??[]}={}){
  const held=new Set(),bindings={...DEFAULT_BINDINGS},touch=new Set(),keyboard=new Set(),gamepadHeld=new Set();let context='game',previousButtons=[],axes=neutralAxes(),disposed=false;
  const forward=()=>{if(adapter?.has('controls'))adapter.request('controls',{held:[...new Set([...held,...gamepadHeld])],axes:{...axes}});};
  const clear=()=>{held.clear();touch.clear();keyboard.clear();gamepadHeld.clear();axes=neutralAxes();previousButtons=[];forward();};
  function key(e){const action=Object.keys(bindings).find(a=>bindings[a]===e.code)??secondaryBindings[e.code];if(!action)return;const editing=/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName);if(editing&&action!=='pause')return;if(context==='menu'&&action!=='pause')return;if(e.metaKey)return;e.preventDefault();e.stopImmediatePropagation();if(context==='menu'){if(e.type==='keydown'&&!e.repeat)onAction('pause',{source:'keyboard'});return;}if(continuous.has(action)){if(e.type==='keydown'){keyboard.add(action);held.add(action);}else{keyboard.delete(action);if(!touch.has(action))held.delete(action);}forward();}else if(e.type==='keydown'&&!e.repeat)onAction(action,{source:'keyboard'});}
  target.addEventListener('keydown',key,true);target.addEventListener('keyup',key,true);target.addEventListener('blur',clear);target.addEventListener('gamepaddisconnected',clear);
  function setTouch(action,pressed){if(!continuous.has(action)){if(pressed&&context==='game')onAction(action,{source:'touch'});return;}if(pressed&&context==='game'){touch.add(action);held.add(action);}else{touch.delete(action);if(!keyboard.has(action))held.delete(action);}forward();}
  return {held,bindings,setTouch,clear,
    setContext(value){context=value;clear();},
    rebind(action,code){if(!Object.hasOwn(bindings,action)||!validCode(code)||Object.entries(bindings).some(([a,c])=>a!==action&&c===code))return {ok:false,message:'Choose an unused keyboard key.'};bindings[action]=code;clear();return {ok:true};},
    setBindings(value){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!Object.hasOwn(DEFAULT_BINDINGS,k)))return {ok:false,message:'Invalid saved keybindings.'};const next={...DEFAULT_BINDINGS,...value};if(Object.values(next).some(c=>!validCode(c))||new Set(Object.values(next)).size!==Object.keys(next).length)return {ok:false,message:'Saved keybindings contain invalid or duplicate keys.'};Object.assign(bindings,next);clear();return {ok:true};},
    pollGamepad(){if(disposed)return;const pad=Array.from(getGamepads()).find(Boolean);if(!pad){gamepadHeld.clear();axes=neutralAxes();previousButtons=[];if(context==='game')forward();return;}const down=i=>!!pad.buttons[i]?.pressed,previousContext=context;
      for(const [i,action]of(context==='game'?[[9,'pause'],[12,'phone'],[3,'interact'],[2,'inventory']]:[[9,'pause'],[1,'pause']]))if(down(i)&&!previousButtons[i]){onAction(action,{source:'controller'});if(context!==previousContext)break;}
      if(context==='menu'&&previousContext==='menu'){
        const doc=target.document??globalThis.document,root=doc?.querySelector('#menu'),nodes=root?[...root.querySelectorAll('button:not(:disabled),input,select,textarea,a')]:[];
        for(const [i,delta]of[[12,-1],[13,1],[14,-1],[15,1]])if(down(i)&&!previousButtons[i]&&nodes.length){const index=nodes.indexOf(doc.activeElement);nodes[(index+delta+nodes.length)%nodes.length]?.focus();}
        if(down(0)&&!previousButtons[0])doc?.activeElement?.click();
      }
      if(context==='game'){
        const axis=i=>Number.isFinite(pad.axes[i])&&Math.abs(pad.axes[i])>.2?Math.max(-1,Math.min(1,pad.axes[i])):0,trigger=i=>Math.max(0,Math.min(1,Number(pad.buttons[i]?.value)||0));
        axes={moveX:axis(0),moveY:axis(1),lookX:axis(2),lookY:axis(3),accelerate:trigger(7),brake:trigger(6)};gamepadHeld.clear();if(down(0))gamepadHeld.add('jump');if(down(10))gamepadHeld.add('sprint');forward();
      }
      previousButtons=pad.buttons.map(b=>b.pressed);
    },
    dispose(){disposed=true;clear();target.removeEventListener('keydown',key,true);target.removeEventListener('keyup',key,true);target.removeEventListener('blur',clear);target.removeEventListener('gamepaddisconnected',clear);}
  };
}

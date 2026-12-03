import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {serveGameplay} from '../tools/serve-gameplay.mjs';
await mkdir('artifacts/gameplay',{recursive:true});
const server=process.env.UGN_GAMEPLAY_URL?{url:process.env.UGN_GAMEPLAY_URL,close:async()=>{}}:await serveGameplay(),errors=[],evidence={capturedAt:new Date().toISOString(),checks:[],browser:'Chromium',url:process.env.UGN_GAMEPLAY_URL??'local production build'};let browser;
const options={headless:true,channel:'chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']};if(process.env.UGN_TEST_SOFTWARE==='1')options.args.push('--use-gl=angle','--use-angle=swiftshader');if(!existsSync(chromium.executablePath())&&process.platform==='win32')options.channel='msedge';
function observe(page,label){page.on('pageerror',e=>errors.push(`${label}: ${e.message}`));page.on('console',m=>{if(m.type()==='error')errors.push(`${label}: ${m.text()}`);});page.on('requestfailed',r=>errors.push(`${label}: ${r.url()} ${r.failure()?.errorText}`));page.on('response',r=>{if(r.status()>=400)errors.push(`${label}: HTTP ${r.status()} ${r.url()}`);});page.on('request',r=>{const origin=new URL(server.url).origin;if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'+origin+'/'))errors.push(`External dependency: ${r.url()}`);});}
async function withHeldFrame(page,action){
  // Keep real UI input from waiting behind a software GPU's render queue.
  // Simulation, touch movement and physics assertions run outside this helper.
  const previous=await page.evaluate(()=>{const host=document.querySelector('#world').contentWindow.ugnCity;if(!host||!('captureFrame'in host))throw new Error('Native frame capture helper unavailable');const value=host.captureFrame;host.captureFrame=true;return value;});
  try{
    await page.evaluate(()=>Promise.race([new Promise(resolve=>requestAnimationFrame(resolve)),new Promise(resolve=>setTimeout(resolve,250))]));
    return await action();
  }finally{await page.evaluate(value=>{document.querySelector('#world').contentWindow.ugnCity.captureFrame=value;},previous);}
}
async function withRunningFrames(page,name,action){
  const started=Date.now();
  const before=await page.evaluate(()=>{const host=document.querySelector('#world').contentWindow.ugnCity,previous=host.captureFrame;host.captureFrame=false;return {previous,frames:host.metrics.renderedFrames};});
  try{return await action();}
  finally{
    const after=await page.evaluate(previous=>{const host=document.querySelector('#world').contentWindow.ugnCity,result={frames:host.metrics.renderedFrames,captureFrame:host.captureFrame};host.captureFrame=previous;return result;},before.previous);
    assert.equal(after.captureFrame,false,'The native frame guard must be released for real observations.');
    (evidence.runningPhases??=[]).push({name,elapsedMs:Date.now()-started,renderedFrames:after.frames-before.frames});
  }
}
const screenshot=(page,name)=>withHeldFrame(page,()=>page.screenshot({path:`artifacts/gameplay/${name}.png`}));
const uiClick=(page,button,options)=>withHeldFrame(page,()=>button.click(options));
const uiTap=(page,button)=>withHeldFrame(page,()=>button.tap());
const uiKey=(page,key)=>withHeldFrame(page,()=>page.keyboard.press(key));
async function uiBatch(page,name,action){
  if(!evidence.renderer.softwareRenderer)return action();
  const started=Date.now();
  return withHeldFrame(page,async()=>{
    const before=await page.evaluate(()=>document.querySelector('#world').contentWindow.ugnCity.metrics.renderedFrames);
    const result=await action();
    const after=await page.evaluate(()=>document.querySelector('#world').contentWindow.ugnCity.metrics.renderedFrames);
    assert.equal(after,before,'Non-render UI batches must preserve the outer frame hold.');
    (evidence.uiBatches??=[]).push({name,elapsedMs:Date.now()-started,renderedFramesDuringHold:after-before});
    return result;
  });
}
async function saveTimestamp(page,slot,previous){
  // waitForFunction treats an async predicate's Promise as truthy before its
  // IndexedDB result resolves. Await each read and require an actual record.
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){
    const timestamp=await page.evaluate(async slot=>{const result=await ugnGameplay.saves.list();if(!result.ok)throw new Error(result.message);return result.value.find(save=>save.slot===slot)?.savedAt??null;},slot);
    if(typeof timestamp==='string'&&timestamp!==previous)return timestamp;
    await page.waitForTimeout(50);
  }
  assert.fail(`IndexedDB slot ${slot} did not contain ${previous?'a new':'an actual'} save within 30000ms.`);
}
const state=page=>page.evaluate(()=>structuredClone(ugnGameplay.game.state));
async function ready(page){
  await page.waitForFunction(()=>globalThis.ugnGameplay?.ready&&document.querySelector('#world')?.contentWindow?.ugnCity?.metrics?.renderedFrames>0,null,{timeout:120000});
  const fixture=await page.evaluate(()=>{
    const host=document.querySelector('#world').contentWindow.ugnCity;if(!host.softwareRenderer)return null;
    host.captureFrame=true;
    const target={preset:'low',weather:'clear',hour:16,fpsLimit:30},current=ugnGameplay.adapter.rendererSettings();
    if(Object.entries(target).some(([key,value])=>current[key]!==value)){
      const result=ugnGameplay.adapter.request('settings',target);if(!result.ok)throw new Error(result.message);
    }
    const {preset,weather,hour,fpsLimit}=ugnGameplay.adapter.rendererSettings();return {preset,weather,hour,fpsLimit};
  });
  if(fixture){assert.deepEqual(fixture,{preset:'low',weather:'clear',hour:16,fpsLimit:30});(evidence.softwareFixtures??=[]).push(fixture);}
}
try{
  const initialViewport=process.env.CI==='true'||process.env.UGN_TEST_SOFTWARE==='1'?{width:640,height:360}:{width:1440,height:900};
  browser=await chromium.launch(options);const page=await browser.newPage({viewport:initialViewport});observe(page,'desktop');page.setDefaultTimeout(30000);await page.addInitScript(()=>{if(!localStorage.getItem('ugn-save'))localStorage.setItem('ugn-save','legacy-original-save-preserved');});await page.goto(new URL('../',server.url).href);await page.locator('a[href="./gameplay/"]').first().click();await ready(page);evidence.browser=await browser.version();evidence.renderer=await page.evaluate(()=>{const host=document.querySelector('#world').contentWindow.ugnCity;return {assets:!!host.assets,world:!!host.world,gpu:host.gpuName??null,softwareRenderer:host.softwareRenderer,embedded:host.embeddedGameplay};});
  const desktopViewport=evidence.renderer.softwareRenderer?{width:640,height:360}:{width:1440,height:900};
  if(page.viewportSize().width!==desktopViewport.width||page.viewportSize().height!==desktopViewport.height){
    const frame=await page.evaluate(()=>document.querySelector('#world').contentWindow.ugnCity.metrics.renderedFrames);await page.setViewportSize(desktopViewport);
    await withRunningFrames(page,'resized desktop frame',()=>page.waitForFunction(frame=>document.querySelector('#world').contentWindow.ugnCity.metrics.renderedFrames>frame,frame));
  }
  evidence.viewport=page.viewportSize();assert(evidence.renderer.assets&&evidence.renderer.world&&evidence.renderer.embedded,'Production gameplay must use the licensed renderer and explicit embedded input contract.');await screenshot(page,'main-menu');assert(await page.getByRole('button',{name:'Continue game',exact:true}).isDisabled());
  await uiBatch(page,'new-game menus',async()=>{await uiClick(page,page.getByRole('button',{name:'New game',exact:true}));await uiClick(page,page.getByRole('button',{name:'Begin new game',exact:true}));});await page.waitForFunction(()=>!ugnGameplay.game.state.paused);await screenshot(page,'hud');
  const mapBefore=await page.locator('#minimap').evaluate(c=>c.toDataURL()),before=(await state(page)).player.position;await withRunningFrames(page,'walking and live minimap',async()=>{await page.keyboard.down('w');await page.waitForFunction(p=>ugnGameplay.game.state.player.position.z>p.z+.5,before);await page.keyboard.up('w');await page.waitForTimeout(150);assert.notEqual(await page.locator('#minimap').evaluate(c=>c.toDataURL()),mapBefore);});evidence.checks.push('main menu, real renderer, HUD, live minimap and keyboard movement');
  // Renderer and authoritative gameplay clocks must both freeze on pause.
  await uiKey(page,'Escape');await page.waitForFunction(()=>ugnGameplay.game.state.paused);const paused=await state(page),worldBefore=await page.evaluate(()=>({p:{...document.querySelector('#world').contentWindow.ugnCity.state.player},traffic:document.querySelector('#world').contentWindow.ugnCity.traffic.map(v=>({x:v.x,z:v.z}))}));await withRunningFrames(page,'actual pause and timer freeze',async()=>{await page.waitForTimeout(300);assert.equal((await state(page)).statistics.playSeconds,paused.statistics.playSeconds);assert.deepEqual(await page.evaluate(()=>({p:{...document.querySelector('#world').contentWindow.ugnCity.state.player},traffic:document.querySelector('#world').contentWindow.ugnCity.traffic.map(v=>({x:v.x,z:v.z}))})),worldBefore);});await screenshot(page,'pause-map');
  await uiBatch(page,'paused map and mission menus',async()=>{
  await uiClick(page,page.getByRole('button',{name:'Center player',exact:true}));const map=page.locator('#world-map');await uiClick(page,map,{position:{x:220,y:140}});await page.waitForFunction(()=>ugnGameplay.navigation.state.waypoint!==null);assert.equal(await page.evaluate(()=>ugnGameplay.navigation.state.travelDistance),null);assert.match(await page.locator('#route-status').textContent(),/GPS disabled/);evidence.checks.push('actual pause of renderer and timers, interactive map, waypoint, unavailable GPS');
  await uiClick(page,page.getByRole('button',{name:'Missions',exact:true}));await uiClick(page,page.getByRole('button',{name:'Start mission',exact:true}).first());await screenshot(page,'missions');
  });
  await uiClick(page,page.getByRole('button',{name:'Resume',exact:true}));await withRunningFrames(page,'mission interaction without vehicle input leakage',async()=>{await page.keyboard.press('e');const deliveredFrame=await page.evaluate(()=>document.querySelector('#world').contentWindow.ugnCity.metrics.renderedFrames);await page.waitForFunction(()=>ugnGameplay.game.state.missions.completed.includes('arrival'));await page.waitForFunction(frame=>document.querySelector('#world').contentWindow.ugnCity.metrics.renderedFrames>frame,deliveredFrame);assert.equal((await state(page)).cash,30000);assert.equal(await page.evaluate(()=>document.querySelector('#world').contentWindow.ugnCity.state.driving),false);await page.waitForFunction(()=>document.querySelector('#cash').textContent==='$300.00');});evidence.checks.push('mission objective interaction and actual HUD reward without vehicle input leakage');
  let savedCash;
  await uiBatch(page,'phone shops inventory settings and saves',async()=>{
  await uiKey(page,'ArrowUp');await uiClick(page,page.getByRole('button',{name:'Banking',exact:true}));await screenshot(page,'phone-banking');await uiClick(page,page.getByRole('button',{name:'Deposit',exact:true}));await page.waitForFunction(()=>ugnGameplay.game.state.bank===2500);await uiClick(page,page.getByRole('button',{name:'Withdraw',exact:true}));assert.equal((await state(page)).cash,30000);evidence.checks.push('smartphone banking with nearby ATM and ledger');
  await uiClick(page,page.getByRole('button',{name:'All apps',exact:true}));await screenshot(page,'phone-apps');await uiClick(page,page.getByRole('button',{name:'Contacts',exact:true}));await screenshot(page,'phone-contacts');await uiClick(page,page.getByRole('button',{name:'Resume',exact:true}));await uiKey(page,'f');await page.waitForSelector('#menu h2:text("Nightjar Market")');await uiClick(page,page.getByRole('button',{name:'Buy · $12.00',exact:true}));assert.equal((await state(page)).inventory[0].id,'meal');await uiClick(page,page.getByRole('button',{name:'Buy · $12.00',exact:true}));assert.equal((await state(page)).inventory[0].quantity,2);await screenshot(page,'shop');
  await uiClick(page,page.getByRole('button',{name:'Resume',exact:true}));await uiKey(page,'Tab');await screenshot(page,'inventory');assert.match(await page.locator('#menu').textContent(),/Harbor lunch/);for(const name of ['Properties','Businesses','Vehicles','Statistics','Controls']){await uiClick(page,page.getByRole('button',{name,exact:true}));await screenshot(page,name.toLowerCase());}await uiClick(page,page.getByRole('button',{name:'Settings',exact:true}));await page.getByRole('checkbox',{name:'Rotate minimap',exact:true}).check();await page.getByRole('slider',{name:'HUD scale',exact:true}).fill('1.2');await screenshot(page,'settings');evidence.checks.push('functional shop, inventory, supported settings');
  await uiClick(page,page.getByRole('button',{name:'Saves',exact:true}));await uiClick(page,page.getByRole('button',{name:'Save here',exact:true}).first());await saveTimestamp(page,'1');await screenshot(page,'saves');savedCash=(await state(page)).cash;
  // Exercise transactional IndexedDB, validation, backup recovery and interrupted writes in Chromium.
  evidence.persistence=await page.evaluate(async()=>{const {saves,game}=ugnGameplay,original=structuredClone(game.state);const assert=(v,m)=>{if(!v)throw new Error(m);};
    assert((await saves.save('backup',original)).ok,'first backup save');const changed=structuredClone(original);changed.cash+=100;assert((await saves.save('backup',changed)).ok,'second backup save');
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('ugn-gameplay',2);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    async function mutate(slot,fn,abort=false){return new Promise((resolve,reject)=>{const tx=db.transaction('slots','readwrite'),store=tx.objectStore('slots'),r=store.get(slot);r.onsuccess=()=>{const value=r.result;fn(value);store.put(value);if(abort)tx.abort();};tx.oncomplete=resolve;tx.onabort=()=>abort?resolve():reject(tx.error??new Error('Transaction aborted'));tx.onerror=()=>{if(!abort)reject(tx.error??new Error('Transaction failed'));};});}
    await mutate('backup',v=>v.state.cash=-10);const recovered=await saves.load('backup');assert(recovered.ok&&recovered.recovered&&recovered.value.cash===original.cash,'corrupt primary must recover previous valid save');
    await saves.save('interrupt',original);await mutate('interrupt',v=>v.state.cash=123,true);assert((await saves.load('interrupt')).value.cash===original.cash,'aborted transaction preserves previous state');
    await saves.save('future',original);await mutate('future',v=>v.schemaVersion=999);assert(!(await saves.load('future')).ok,'future schema must reject');assert(!(await saves.save('future',original)).ok,'incompatible slot must not overwrite');
    const invalid=JSON.stringify({format:'ugn-gameplay-save',version:2,state:{...original,cash:-1}});assert(!(await saves.import('1',invalid)).ok,'invalid imported balance');assert((await saves.load('1')).value.cash===original.cash,'invalid import must preserve prior slot');
    localStorage.setItem('ugn.gameplay.v1',JSON.stringify({money:123,health:80,armor:10,completed:['arrival']}));assert((await saves.migrateLegacy()).ok,'legacy migration');assert((await saves.load('legacy')).value.cash===12300,'legacy currency conversion');assert(localStorage.getItem('ugn.gameplay.v1')!==null,'legacy source retained');
    const exported=await saves.export('1');assert(exported.ok&&(await saves.import('imported',exported.value)).ok,'export import roundtrip');db.close();return ['transactional save','backup recovery','aborted save','future schema protection','invalid import','legacy migration','export/import'];
  });
  });
  await page.reload();await ready(page);await uiClick(page,page.getByRole('button',{name:'Continue game',exact:true}));await page.waitForFunction(()=>!ugnGameplay.game.state.paused);assert.equal((await state(page)).cash,savedCash);assert.equal((await state(page)).settings.hudScale,1.2);assert.equal((await state(page)).settings.minimapRotation,true);assert((await state(page)).missions.completed.includes('arrival'));evidence.checks.push('save reload, migration, backup, interrupted writes and settings persistence');
  for(let i=0;i<3;i++){await uiKey(page,'Escape');await page.waitForFunction(()=>ugnGameplay.game.state.paused);await uiClick(page,page.getByRole('button',{name:'Resume',exact:true}));await page.waitForFunction(()=>!ugnGameplay.game.state.paused);}await screenshot(page,'restored-hud');evidence.checks.push('repeated pause/resume');
  await withRunningFrames(page,'vehicle entry driving braking and exit',async()=>{await page.keyboard.press('e');await page.waitForFunction(()=>document.querySelector('#world').contentWindow.ugnCity.state.driving);await page.keyboard.down('w');await page.waitForFunction(()=>document.querySelector('#world').contentWindow.ugnCity.state.speed>2);await page.keyboard.up('w');await screenshot(page,'vehicle-hud');await page.keyboard.down('Space');await page.waitForFunction(()=>Math.abs(document.querySelector('#world').contentWindow.ugnCity.state.speed)<.5);await page.keyboard.up('Space');await page.keyboard.press('e');await page.waitForFunction(()=>!document.querySelector('#world').contentWindow.ugnCity.state.driving);});evidence.checks.push('existing vehicle entry, driving, braking, vehicle HUD and exit');
  await uiKey(page,'Escape');await uiBatch(page,'key-binding menu',async()=>{await uiClick(page,page.getByRole('button',{name:'Controls',exact:true}));await uiClick(page,page.getByRole('button',{name:'KeyW',exact:true}));await page.keyboard.press('q');});await uiClick(page,page.getByRole('button',{name:'Resume',exact:true}));const rebindingStart=(await state(page)).player.position;await withRunningFrames(page,'rebound key movement',async()=>{await page.keyboard.down('q');await page.waitForFunction(p=>Math.hypot(ugnGameplay.game.state.player.position.x-p.x,ugnGameplay.game.state.player.position.z-p.z)>.2,rebindingStart);await page.keyboard.up('q');});await page.reload();await ready(page);await uiClick(page,page.getByRole('button',{name:'Continue game',exact:true}));const restoredBinding=(await state(page)).player.position;await withRunningFrames(page,'rebound key after reload',async()=>{await page.keyboard.down('q');await page.waitForFunction(p=>Math.hypot(ugnGameplay.game.state.player.position.x-p.x,ugnGameplay.game.state.player.position.z-p.z)>.2,restoredBinding);await page.keyboard.up('q');});evidence.checks.push('rebound key reaches native renderer and survives reload');
  // Advance the public engine clock in valid fixed steps; the actual UI loop
  // must write IndexedDB autosaves and reset its schedule for a new session.
  // Holding native 3D frames does not stop that parent loop or real IDB writes.
  await page.evaluate(()=>{for(let i=0;i<31;i++)ugnGameplay.game.tick(1);});const autoBefore=await saveTimestamp(page,'auto');await uiKey(page,'Escape');await uiBatch(page,'new-session menus',async()=>{await uiClick(page,page.getByRole('button',{name:'Main menu',exact:true}));await uiClick(page,page.getByRole('button',{name:'New game',exact:true}));await uiClick(page,page.getByRole('button',{name:'Begin new game',exact:true}));});await page.evaluate(()=>{for(let i=0;i<31;i++)ugnGameplay.game.tick(1);});await saveTimestamp(page,'auto',autoBefore);evidence.checks.push('actual IndexedDB autosave after new-game clock reset');
  assert.equal(await page.evaluate(()=>localStorage.getItem('ugn-save')),'legacy-original-save-preserved');assert.equal(await page.evaluate(()=>document.querySelector('#world').contentWindow.ugnCity.save()),false);await page.context().close();const mobile=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1});observe(mobile,'mobile');await mobile.goto(server.url);await ready(mobile);await uiTap(mobile,mobile.getByRole('button',{name:'Free roam',exact:true}));const start=(await state(mobile)).player.position;const forward=mobile.getByRole('button',{name:'Forward',exact:true}),bounds=await forward.boundingBox(),cdp=await mobile.context().newCDPSession(mobile);await withRunningFrames(mobile,'mobile touch movement and cancellation',async()=>{await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2}]});await mobile.waitForFunction(p=>ugnGameplay.game.state.player.position.z>p.z+.2,start);await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await screenshot(mobile,'mobile-hud');await mobile.waitForTimeout(100);const stop=(await state(mobile)).player.position,cancellationFrame=await mobile.evaluate(()=>document.querySelector('#world').contentWindow.ugnCity.metrics.renderedFrames);await mobile.waitForTimeout(250);await mobile.waitForFunction(frame=>document.querySelector('#world').contentWindow.ugnCity.metrics.renderedFrames>frame,cancellationFrame);assert.deepEqual((await state(mobile)).player.position,stop);});await uiTap(mobile,mobile.getByRole('button',{name:'Phone',exact:true}).last());await screenshot(mobile,'mobile-phone');assert(await mobile.getByRole('button',{name:'Banking',exact:true}).isVisible());evidence.checks.push('mobile movement, pointer cancellation and actual smartphone touch with last frame held');
  assert.deepEqual([...new Set(errors)],[]);evidence.errors=errors;await writeFile('artifacts/gameplay/results.json',JSON.stringify(evidence,null,2));console.log(`PASS gameplay Chromium: ${evidence.checks.join('; ')}`);
}catch(error){evidence.errors=errors;evidence.failure=error.stack;for(const [i,page]of(browser?.contexts().flatMap(c=>c.pages())??[]).entries()){await screenshot(page,`failure-${i}`).catch(()=>{});evidence[`page${i}`]=await page.evaluate(()=>document.body.innerText).catch(()=>null);}await writeFile('artifacts/gameplay/results.json',JSON.stringify(evidence,null,2));throw error;
}finally{await browser?.close();await server.close();}

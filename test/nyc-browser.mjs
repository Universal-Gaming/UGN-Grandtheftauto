import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser, servePublic } from './browser-support.mjs';

await mkdir('artifacts/nyc-browser',{recursive:true});
const server=await servePublic(), browser=await launchBrowser();
const evidence={startedAt:new Date().toISOString(),checks:[],errors:[]};
const page=await browser.newPage({viewport:{width:640,height:360}});
page.on('pageerror',error=>evidence.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')evidence.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)evidence.errors.push(`HTTP ${response.status()} ${response.url()}`);});
page.on('requestfailed',request=>evidence.errors.push(`${request.failure()?.errorText} ${request.url()}`));
async function capture(name) {
  const previous=await page.evaluate(()=>{const previous=ugnCity.captureFrame;ugnCity.captureFrame=true;return previous;});
  try { await page.screenshot({path:`artifacts/nyc-browser/${name}.png`,timeout:60000}); }
  finally { await page.evaluate(previous=>{ugnCity.captureFrame=previous;},previous); }
}
// Native motion/effect/frame measurements run live. Other assertions keep the
// last completed frame instead of rendering during each test-driver round trip.
async function withRunningFrames(action) {
  await page.evaluate(()=>{ugnCity.captureFrame=false;});
  try { return await action(); }
  finally { await page.evaluate(()=>{ugnCity.captureFrame=true;}); }
}
try {
  await page.goto(`${server.url}original/?world=nyc`);
  await page.waitForFunction(()=>window.ugnCity?.ready || window.ugnCity?.error,null,{timeout:180000});
  assert.equal(await page.evaluate(()=>ugnCity.error),undefined);
  if(!await page.evaluate(()=>ugnCity.softwareRenderer)) await page.setViewportSize({width:1280,height:720});
  await page.waitForFunction(()=>ugnCity.metrics.renderedFrames>3,null,{timeout:120000});
  await page.evaluate(()=>{ugnCity.captureFrame=true;});
  evidence.initial=await page.evaluate(()=>({mode:ugnCity.mode,world:ugnCity.world.snapshot(),coverage:ugnCity.world.coverage,gpu:ugnCity.gpuName,settings:ugnCity.settings}));
  assert.equal(evidence.initial.mode,'nyc');
  evidence.checks.push('actual manifest, worker geometry, measured buildings and terrain loaded');
  await capture('day');
  const carStart=await page.evaluate(()=>({...ugnCity.state.car}));
  await page.keyboard.press('e');assert.equal(await page.evaluate(()=>ugnCity.state.driving),true);
  await page.keyboard.down('w');
  await withRunningFrames(()=>page.waitForFunction(p=>Math.hypot(ugnCity.state.car.x-p.x,ugnCity.state.car.z-p.z)>1,carStart,{timeout:30000}));
  await page.keyboard.up('w');await page.keyboard.down(' ');
  await withRunningFrames(()=>page.waitForFunction(()=>Math.abs(ugnCity.state.speed)<.5,null,{timeout:30000}));
  await page.keyboard.up(' ');await page.keyboard.press('e');
  assert.equal(await page.evaluate(()=>ugnCity.state.driving),false);
  evidence.checks.push('vehicle entry, actual source-road driving, braking and safe exit');
  const before=await page.evaluate(()=>({...ugnCity.state.player}));
  await page.keyboard.down('w');
  await withRunningFrames(()=>page.waitForFunction(p=>Math.hypot(ugnCity.state.player.x-p.x,ugnCity.state.player.z-p.z)>.6,before,{timeout:30000}));
  await page.keyboard.up('w');
  assert.equal(await page.evaluate(()=>ugnCity.world.blocked(ugnCity.state.player.x,ugnCity.state.player.z,.3)),false);
  evidence.checks.push('keyboard movement follows actual collision/terrain coverage');
  const outside=await page.evaluate(()=>ugnCity.teleport({longitude:-75,latitude:42}));
  assert.equal(outside.ok,false); assert.equal(outside.code,'unavailable-coverage');
  const restored=await page.evaluate(()=>ugnCity.teleport({longitude:ugnCity.world.manifest.spawn.longitude,latitude:ugnCity.world.manifest.spawn.latitude}));
  assert.equal(restored.ok,true);
  assert.equal(await page.evaluate(()=>ugnCity.save()),true);
  assert.equal(await page.evaluate(()=>ugnCity.load()),true);
  evidence.checks.push('coordinate teleport, unavailable coverage rejection and separate NYC save/load');
  const route=await page.evaluate(()=>{
    const road=ugnCity.world.nearestRoad(ugnCity.state.player)?.road;
    for(const point of road?.points||[]) { const result=ugnCity.routeTo(ugnCity.world.worldToGeographic(point)); if(result.ok && result.meters>5)return result; }
    return null;
  });
  assert(route?.ok && route.edges.length>0,'A displayed route must follow actual directed imported edges.');
  evidence.checks.push('coordinate waypoint computes a route on actual directed source roads');
  const distant=await page.evaluate(()=>{
    for(const road of ugnCity.world.loadedRoads) for(const point of road.points) {
      const origin=ugnCity.world.floatingOrigin;
      if(road.drivable && Math.hypot(point.x-origin.offset.x,point.z-origin.offset.z)>origin.threshold+32 && !ugnCity.world.blocked(point.x,point.z,.5)) return ugnCity.world.worldToGeographic(point);
    }
    return null;
  });
  assert(distant,'Imported roads must provide a real coordinate across the rebase threshold.');
  assert((await page.evaluate(geo=>ugnCity.teleport(geo),distant)).ok);
  await withRunningFrames(()=>page.waitForFunction(()=>ugnCity.world.snapshot().rebases>0,null,{timeout:30000}));
  const rebaseCheck=await page.evaluate(()=>{
    const expected=ugnCity.world.toRender(ugnCity.state.player), actual=ugnCity.playerModel.position;
    return {error:Math.hypot(actual.x-expected.x,actual.z-expected.z),carError:Math.hypot(ugnCity.carModel.position.x-ugnCity.world.toRender(ugnCity.state.car).x,ugnCity.carModel.position.z-ugnCity.world.toRender(ugnCity.state.car).z),world:ugnCity.world.snapshot()};
  });
  assert(rebaseCheck.error<.01 && rebaseCheck.carError<.01);
  assert(rebaseCheck.world.residentTiles<=25 && !rebaseCheck.world.budgetExceeded);
  evidence.rebase={error:rebaseCheck.error,carError:rebaseCheck.carError,rebases:rebaseCheck.world.rebases};
  assert((await page.evaluate(()=>ugnCity.teleport({longitude:ugnCity.world.manifest.spawn.longitude,latitude:ugnCity.world.manifest.spawn.latitude}))).ok);
  evidence.checks.push('real road travel across floating-origin threshold preserves player/car geometry and residency budget');
  await page.evaluate(()=>{ugnCity.applySettings({preset:ugnCity.softwareRenderer?'low':'high',weather:'rain',weatherCycle:false,dayCycle:false,hour:18});ugnCity.atmosphere.clock.transitionTo('rain',0);ugnCity.atmosphere.clock.update(20);});
  const rendered=await page.evaluate(()=>ugnCity.metrics.renderedFrames);
  await withRunningFrames(()=>page.waitForFunction(n=>ugnCity.metrics.renderedFrames>n+2,rendered,{timeout:120000}));
  evidence.rain=await page.evaluate(()=>({weather:ugnCity.atmosphere.state,rain:ugnCity.atmosphere.rain.visible,puddle:ugnCity.atmosphere.puddle.visible,road:ugnCity.world.nearestRoad(ugnCity.state.player)?.name}));
  assert(evidence.rain.rain && evidence.rain.weather.wetness>.5);
  if(!await page.evaluate(()=>ugnCity.softwareRenderer))assert(evidence.rain.puddle,'High preset reflects the actual scene on an imported road.');
  await capture('rain');
  evidence.checks.push('dynamic rain, accumulated wetness, sky and scene reflection shaders render');
  await page.evaluate(()=>ugnCity.applySettings({hour:23}));
  await withRunningFrames(()=>page.waitForFunction(()=>ugnCity.atmosphere.state.night,null,{timeout:30000}));
  await capture('night');
  await page.locator('#map').click();
  await withRunningFrames(()=>page.waitForFunction(()=>document.querySelector('#minimap').width>180));
  await capture('five-borough-map');
  await page.locator('#settings-open').click();
  await page.getByText('Geographic inspector & coverage',{exact:true}).click();
  // The native details toggle dispatches asynchronously. Require its actual
  // geographic output rather than reading the pre-toggle empty element.
  await page.waitForFunction(()=>document.querySelector('#geo-readout')?.textContent.includes('EPSG:32618'),null,{timeout:30000});
  assert.match(await page.locator('#geo-readout').textContent(),/^40\.\d{6}, -7[34]\.\d{6}\nElevation /);
  await capture('geographic-inspector');
  evidence.checks.push('night lighting, all-five-borough map and accessible geographic inspector');
  await page.locator('#settings-close').click();
  const software=await page.evaluate(()=>ugnCity.softwareRenderer);
  await page.evaluate(software=>ugnCity.applySettings({preset:software?'low':'medium',weather:'clear',hour:16,dayCycle:false,weatherCycle:false}),software);
  // Software coverage verifies functioning frames; it is not a smooth-FPS claim.
  const warmCount=software?3:20,sampleCount=software?6:30;
  const warm=await page.evaluate(()=>ugnCity.metrics.renderedFrames);
  await withRunningFrames(()=>page.waitForFunction(({n,count})=>ugnCity.metrics.renderedFrames>n+count,{n:warm,count:warmCount},{timeout:120000}));
  await page.evaluate(()=>{ugnCity.metrics.frames.length=0;});
  evidence.performance=await withRunningFrames(async()=>{
    const sampleStart=await page.evaluate(()=>({frames:ugnCity.metrics.renderedFrames,time:performance.now()}));
    await page.waitForFunction(({n,count})=>ugnCity.metrics.renderedFrames>n+count,{n:sampleStart.frames,count:sampleCount},{timeout:180000});
    return page.evaluate(start=>({metrics:ugnCity.metrics,wallFps:(ugnCity.metrics.renderedFrames-start.frames)*1000/(performance.now()-start.time),world:ugnCity.world.snapshot(),memory:ugnCity.renderer.info.memory,viewport:{width:innerWidth,height:innerHeight},preset:ugnCity.settings.preset}),sampleStart);
  });
  assert(evidence.performance.wallFps<=66,'The configured60FPS cap must not over-render.');
  assert.deepEqual(evidence.errors,[]);
  evidence.status='passed';
} catch(error) { evidence.status='failed'; evidence.failure=error.stack; throw error; }
finally {
  await writeFile('artifacts/nyc-browser/report.json',JSON.stringify(evidence,null,2));
  await browser.close(); await server.close();
}
console.log('NYC browser validation passed; measured report and screenshots in artifacts/nyc-browser.');

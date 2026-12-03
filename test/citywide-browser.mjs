import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser, servePublic } from './browser-support.mjs';
import { createBoroughMap } from '../web/original/nyc/map.mjs';
import { projectedToWorld, worldToGeographic } from '../web/original/nyc/coordinates.mjs';
const manifest=JSON.parse(await readFile('public/world/manifest.json','utf8'));
assert.equal(manifest.coverage.generatedBoroughs,5,'Build the compiled all-five-borough world before running this optional check.');
const nav=JSON.parse(await readFile('public/world/navigation.json','utf8'));
const boroughs=createBoroughMap(JSON.parse(await readFile('public/world/boroughs.json','utf8')),manifest.origin);
const {pointInPolygon}=await import('../web/original/nyc/navigation.mjs');
const controls=boroughs.boroughs.map(borough=>{
  const center={x:(borough.bounds[0]+borough.bounds[2])/2,z:(borough.bounds[1]+borough.bounds[3])/2};
  const candidates=nav.nodes.map(node=>({...projectedToWorld({easting:node.point[0],northing:node.point[1],elevation:node.point[2]},manifest.origin),id:node.id}))
    .filter(p=>p.x>=borough.bounds[0]&&p.x<=borough.bounds[2]&&p.z>=borough.bounds[1]&&p.z<=borough.bounds[3]&&borough.polygons.some(polygon=>pointInPolygon(p,polygon)))
    .sort((a,b)=>Math.hypot(a.x-center.x,a.z-center.z)-Math.hypot(b.x-center.x,b.z-center.z)).slice(0,12);
  assert(candidates.length,`${borough.name} must have actual at-grade source road endpoints.`);
  return {name:borough.name,candidates};
});
await mkdir('artifacts/citywide-browser',{recursive:true});
const server=await servePublic(),browser=await launchBrowser(),errors=[],evidence={checks:[],coverage:manifest.coverage};
const page=await browser.newPage({viewport:{width:1280,height:720}});
page.on('pageerror',error=>errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)errors.push(`${response.status()} ${response.url()}`);});
try {
  await page.goto(`${server.url}original/?world=nyc`);
  await page.waitForFunction(()=>window.ugnCity?.ready||window.ugnCity?.error,null,{timeout:180000});
  assert.equal(await page.evaluate(()=>ugnCity.error),undefined);
  for(const control of controls) {
    let result,selected;
    for(const candidate of control.candidates) {
      result=await page.evaluate(geo=>ugnCity.teleport(geo),worldToGeographic(candidate,manifest.origin));
      if(result.ok){selected=candidate;break;}
    }
    assert(result?.ok,`${control.name}: ${result?.message}`);
    const start=await page.evaluate(()=>ugnCity.metrics.renderedFrames);
    await page.waitForFunction(n=>ugnCity.metrics.renderedFrames>n+2,start,{timeout:120000});
    await page.waitForFunction(()=>{const s=ugnCity.world.snapshot();return s.activeRequests===0 && s.queuedTiles===0;},null,{timeout:120000});
    await page.evaluate(()=>{ugnCity.metrics.frames.length=0;});
    const sample=await page.evaluate(()=>({frames:ugnCity.metrics.renderedFrames,time:performance.now()}));
    await page.waitForFunction(n=>ugnCity.metrics.renderedFrames>n+30,sample.frames,{timeout:120000});
    const state=await page.evaluate(start=>({world:ugnCity.world.snapshot(),geometry:ugnCity.renderer.info.memory,position:{...ugnCity.state.player},metrics:{fps:ugnCity.metrics.fps,frameMs:ugnCity.metrics.frameMs,wallFps:(ugnCity.metrics.renderedFrames-start.frames)*1000/(performance.now()-start.time),drawCalls:ugnCity.metrics.drawCalls,triangles:ugnCity.metrics.triangles},gpu:ugnCity.gpuName,preset:ugnCity.settings.preset}),sample);
    assert(state.metrics.wallFps<=66,'The configured60FPS cap must not over-render.');
    assert(state.world.residentBuildings>0 && state.world.directedRoadEdges>0);
    assert(state.world.residentTiles<=25 && !state.world.budgetExceeded);
    await page.evaluate(()=>{ugnCity.captureFrame=true;});
    await page.screenshot({path:`artifacts/citywide-browser/${control.name.replaceAll(' ','-')}.png`,timeout:60000});
    await page.evaluate(()=>{ugnCity.captureFrame=false;});
    evidence.checks.push({borough:control.name,sourceNode:selected.id,result,state});
    if(control.name==='Bronx') {
      const restored=await page.evaluate(async()=>{
        ugnCity.setPaused(true); Object.assign(ugnCity.state,{money:0,health:72,stamina:23});
        const expected={...ugnCity.state.player};ugnCity.save();Object.assign(ugnCity.state,{money:250,stamina:100});
        const ok=await ugnCity.load(), result={ok,money:ugnCity.state.money,stamina:ugnCity.state.stamina,health:ugnCity.state.health,driving:ugnCity.state.driving,ground:ugnCity.world.groundHeight(ugnCity.state.player.x,ugnCity.state.player.z),error:Math.hypot(ugnCity.state.player.x-expected.x,ugnCity.state.player.z-expected.z)};
        ugnCity.setPaused(false);return result;
      });
      assert(restored.ok && restored.money===0 && restored.stamina===23 && restored.health===72 && !restored.driving && restored.ground!==null && restored.error<.01);
      evidence.onFootRestore=restored;
    }
    if(control.name==='Brooklyn') {
      const restored=await page.evaluate(async()=>{
        ugnCity.setPaused(true); const expected={...ugnCity.state.player},spawn=ugnCity.world.manifest.spawn;
        ugnCity.state.car={x:expected.x,z:expected.z,yaw:expected.yaw};ugnCity.state.player={x:spawn.x,z:spawn.z,yaw:spawn.yaw,y:0,vy:0};ugnCity.state.driving=true;
        ugnCity.save();ugnCity.state.driving=false;const ok=await ugnCity.load();
        const result={ok,driving:ugnCity.state.driving,ground:ugnCity.world.groundHeight(ugnCity.state.car.x,ugnCity.state.car.z),error:Math.hypot(ugnCity.state.car.x-expected.x,ugnCity.state.car.z-expected.z)};
        ugnCity.setPaused(false);return result;
      });
      assert(restored.ok && restored.driving && restored.ground!==null && restored.error<.01);evidence.drivingRestore=restored;
    }
  }
  assert.deepEqual(errors,[]);evidence.status='passed';
} catch(error) {evidence.status='failed';evidence.failure=error.stack;throw error;}
finally {evidence.errors=errors;await writeFile('artifacts/citywide-browser/report.json',JSON.stringify(evidence,null,2));await browser.close();await server.close();}
console.log('All five boroughs loaded actual geographic tiles in the browser with bounded residency.');

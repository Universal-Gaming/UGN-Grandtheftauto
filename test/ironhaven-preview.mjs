import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {launchBrowser,servePublic} from './browser-support.mjs';

const output='artifacts/ironhaven-preview-evidence';
await mkdir(output,{recursive:true});
const preview='artifacts/ironhaven-preview/UGN-Grandtheftauto';
const server=await servePublic(preview);
const evidence={startedAt:new Date().toISOString(),checks:[],errors:[]};
let browser,page;
function observe(target){
  target.on('pageerror',error=>evidence.errors.push(`page: ${error.message}`));
  target.on('console',message=>{if(message.type()==='error')evidence.errors.push(`console: ${message.text()}`);});
  target.on('requestfailed',request=>evidence.errors.push(`request: ${request.url()}: ${request.failure()?.errorText}`));
  target.on('response',response=>{if(response.status()>=400)evidence.errors.push(`HTTP ${response.status()}: ${response.url()}`);});
  target.on('request',request=>{if(!request.url().startsWith(server.url)&&!/^(data:|blob:)/.test(request.url()))evidence.errors.push(`external request: ${request.url()}`);});
}
async function screenshot(name){
  await page.evaluate(()=>{const host=document.querySelector('#world')?.contentWindow?.ugnCity;if(host)host.captureFrame=true;});
  try{await page.screenshot({path:join(output,`${name}.png`),timeout:60000});}
  finally{await page.evaluate(()=>{const host=document.querySelector('#world')?.contentWindow?.ugnCity;if(host)host.captureFrame=false;}).catch(()=>{});}
}
try{
  const publicManifest=JSON.parse(await readFile('public/ironhaven/content/artwork/manifest.json','utf8'));
  assert.equal(publicManifest.publication.allowed,false);
  for(const asset of publicManifest.assets)for(const format of ['svg','png'])assert.equal(existsSync(join('public/ironhaven/content/artwork',asset[format])),false,`Artwork leaked to public: ${asset[format]}`);
  evidence.checks.push('public artwork permission remains false and all 352 media files remain excluded');

  const manifest=JSON.parse(await readFile(join(preview,'ironhaven/content/artwork/manifest.json'),'utf8'));
  assert.equal(manifest.publication.allowed,true);
  assert.equal(manifest.publication.scope,'local-preview-only');
  assert.equal(manifest.publication.author,'UGN Studios');
  const resources=manifest.assets.flatMap(asset=>['svg','png'].map(format=>({path:asset[format],sha256:asset[`sha256_${format}`]})));
  for(let offset=0;offset<resources.length;offset+=8)await Promise.all(resources.slice(offset,offset+8).map(async resource=>{
    const response=await fetch(new URL(`ironhaven/content/artwork/${resource.path}`,server.url));
    assert.equal(response.status,200,resource.path);
    assert.equal(createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex'),resource.sha256,resource.path);
  }));
  evidence.checks.push('352 private SVG/PNG resources fetched at the Pages subpath and matched supplied SHA256');

  browser=await launchBrowser();
  page=await browser.newPage({viewport:{width:1440,height:1200},deviceScaleFactor:1});
  page.setDefaultTimeout(45000);observe(page);
  const originalSave=JSON.stringify({version:1,money:123,health:80,stamina:100,player:{x:0,z:0,yaw:0},car:{x:3,z:0,yaw:0}});
  await page.addInitScript(original=>{if(window===window.top&&location.protocol==='http:'&&!localStorage.getItem('ironhaven-preview-seeded')){localStorage.setItem('ugn-save',original);localStorage.setItem('ironhaven-preview-seeded','true');}},originalSave);
  await page.goto(`${server.url}ironhaven/`);
  await page.waitForFunction(()=>globalThis.ugnIronhaven?.ready,null,{timeout:150000});
  assert.deepEqual(await page.evaluate(()=>({allowed:ugnIronhaven.content.artwork.publication.allowed,scope:ugnIronhaven.content.artwork.publication.scope})),{allowed:true,scope:'local-preview-only'});
  await page.getByRole('button',{name:'Start Brickhaven',exact:true}).click();
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(()=>document.querySelectorAll('.phone-grid>button').length===20);
  await page.waitForFunction(()=>[...document.querySelectorAll('.phone-grid img')].every(image=>image.complete&&image.naturalWidth>0));
  assert.equal(await page.locator('.phone-grid img').count(),20);
  await screenshot('phone-supplied-artwork');
  const apps=await page.evaluate(()=>ugnIronhaven.content.data.phone.apps.map(app=>({id:app.id,name:app.name})));
  for(let index=0;index<apps.length;index++){
    await page.locator('.phone-grid>button').nth(index).click();
    assert.equal(await page.getByRole('heading',{name:apps[index].name,exact:true}).isVisible(),true,apps[index].id);
    await page.getByRole('button',{name:'All apps',exact:true}).click();
  }
  evidence.checks.push('all twenty real phone apps opened and returned, including null-source settings/clock and gated actions');
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation',{name:'Pause menu',exact:true}).getByRole('button',{name:'Directory',exact:true}).click();
  await page.getByRole('combobox',{name:'Content collection',exact:true}).selectOption('artwork/assets');
  assert.equal(await page.locator('.rows .row').count(),176);
  await page.waitForFunction(()=>[...document.querySelectorAll('.row img')].filter(image=>image.getBoundingClientRect().top<innerHeight).every(image=>image.complete&&image.naturalWidth>0));
  await screenshot('directory-supplied-artwork');
  evidence.checks.push('176 authored artwork designs listed with actual local graphics and SVG/PNG links');

  evidence.saveProtection=await page.evaluate(async()=>{
    const assert=(value,message)=>{if(!value)throw new Error(message);};
    const {saves,game}=ugnIronhaven,state=game.serialize();
    assert((await saves.save(state,'future-nested')).ok,'initial future-slot fixture save');
    assert((await saves.save(state,'future-nested')).ok,'create a valid backup behind future state fixture');
    const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('ugn-ironhaven',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    await new Promise((resolve,reject)=>{const tx=db.transaction('slots','readwrite'),store=tx.objectStore('slots'),request=store.get('future-nested');request.onsuccess=()=>{const record=request.result;record.state.schemaVersion=999;store.put(record);};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});
    assert(!(await saves.load('future-nested')).ok,'nested future state must reject load');
    assert(!(await saves.save(state,'future-nested')).ok,'nested future state must reject overwrite');
    const preserved=await saves.record('future-nested');
    assert(preserved.state.schemaVersion===999,'nested future record must remain untouched');
    assert(preserved.backup.state.schemaVersion===1,'a valid old backup must remain without silently loading it behind a future state');
    db.close();
    return ['future nested state load rejected','future nested state overwrite rejected','future state retained'];
  });
  evidence.checks.push('IndexedDB nested state schema 999 is protected from load, backup fallback and overwrite');

  await page.getByRole('button',{name:'Resume',exact:true}).click();
  const started=await page.evaluate(()=>ugnIronhaven.game.state.playedSeconds);
  const waitStart=performance.now();
  while(await page.evaluate(()=>ugnIronhaven.game.state.playedSeconds)<started+31){
    assert(performance.now()-waitStart<90000,'31 active seconds did not elapse during legacy-save protection test');
    await page.waitForTimeout(1000);
  }
  assert.equal(await page.evaluate(()=>localStorage.getItem('ugn-save')),originalSave);
  const migrated=await page.evaluate(async()=>ugnIronhaven.saves.load('legacy-original'));
  assert.equal(migrated.ok,true);assert.equal(migrated.value.cashCents,12300);
  evidence.checks.push('original ugn-save retained byte-for-byte after more than 31 active seconds and migration retained in separate slot');
  assert.deepEqual(evidence.errors,[]);
  evidence.completedAt=new Date().toISOString();
  await writeFile(join(output,'results.json'),JSON.stringify(evidence,null,2));
  console.log(`PASS Ironhaven private preview: ${evidence.checks.join('; ')}`);
}catch(error){
  evidence.failure=error.stack;
  if(page){await screenshot('failure').catch(()=>{});evidence.page=await page.evaluate(()=>document.body.innerText).catch(()=>null);}
  await writeFile(join(output,'results.json'),JSON.stringify(evidence,null,2));throw error;
}finally{await browser?.close();await server.close();}

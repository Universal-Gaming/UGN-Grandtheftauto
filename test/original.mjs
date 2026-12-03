import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
const server=spawn(process.execPath,['node_modules/http-server/bin/http-server','.','-p','4175','-c-1'],{stdio:'ignore'});
let browser;
try{
for(let i=0;i<50;i++){try{if((await fetch('http://localhost:4175/web/menu.html')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
browser=await chromium.launch({headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader']});
const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('https://cdn.jsdelivr.net/npm/three@0.185.1/build/**',route=>route.fulfill({path:'node_modules/three/build/'+new URL(route.request().url()).pathname.split('/').pop(),contentType:'application/javascript'}));
await page.goto('http://localhost:4175/web/menu.html');await page.getByText('Original City — Play').click();await page.waitForFunction(()=>window.ugnCity?.renderer.info.render.calls>0);
await page.keyboard.press('e');assert.equal(await page.evaluate(()=>ugnCity.state.driving),true);
await page.keyboard.down('w');await page.waitForFunction(()=>ugnCity.state.speed>2);await page.keyboard.up('w');await page.keyboard.press('e');assert.equal(await page.evaluate(()=>ugnCity.state.driving),false);
const before=await page.evaluate(()=>ugnCity.state.player.z);await page.keyboard.down('w');await page.waitForFunction(z=>ugnCity.state.player.z>z+.2,before);await page.keyboard.up('w');assert.deepEqual(errors,[]);console.log('PASS original city gameplay');
}finally{await browser?.close();server.kill();}

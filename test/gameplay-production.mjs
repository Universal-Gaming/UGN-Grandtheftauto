import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser, servePublic } from './browser-support.mjs';

const output = 'artifacts/gameplay-production';
const started = performance.now();
const desktopViewport = { width: 1280, height: 720 }, softwareViewport = { width: 640, height: 360 };
const initialViewport = process.env.UGN_TEST_SOFTWARE === '1' || process.env.CI ? softwareViewport : desktopViewport;
await mkdir(output, { recursive: true });
const server = process.env.UGN_GAMEPLAY_URL ? null : await servePublic();
const gameplayURL = new URL(process.env.UGN_GAMEPLAY_URL ?? `${server.url}gameplay/`);
if (!gameplayURL.pathname.endsWith('/')) gameplayURL.pathname += '/';
const rootURL = new URL('../', gameplayURL).href;
const sentinel = JSON.stringify({ version: 1, note: 'production integration must preserve this original save' });
const evidence = { capturedAt: new Date().toISOString(), url: gameplayURL.href, checks: [], normalLogs: [], faultLogs: [] };
let browser, context;

function observe(page, logs) {
  page.on('pageerror', error => logs.push({ kind: 'pageerror', message: error.message }));
  page.on('console', message => { if (message.type() === 'error') logs.push({ kind: 'console', message: message.text() }); });
  page.on('requestfailed', request => logs.push({ kind: 'requestfailed', url: request.url(), message: request.failure()?.errorText }));
  page.on('response', response => { if (response.status() >= 400) logs.push({ kind: 'response', url: response.url(), status: response.status() }); });
  page.on('request', request => {
    const url = request.url();
    if (!url.startsWith(`${gameplayURL.origin}/`) && !url.startsWith('data:') && !url.startsWith(`blob:${gameplayURL.origin}/`)) logs.push({ kind: 'external', url });
  });
}

async function withCaptureState(page, held, action) {
  const previous = await page.evaluate(held => {
    const host = document.querySelector('#world')?.contentWindow?.ugnCity;
    if (!host) return null;
    const previous = host.captureFrame; host.captureFrame = held; return { value: previous };
  }, held);
  try {
    if (held && previous && !previous.value) await page.evaluate(() => Promise.race([new Promise(resolve => requestAnimationFrame(resolve)), new Promise(resolve => setTimeout(resolve, 250))]));
    return await action();
  } finally {
    if (previous) await page.evaluate(previous => { document.querySelector('#world').contentWindow.ugnCity.captureFrame = previous.value; }, previous);
  }
}
const withHeldFrame = (page, action) => withCaptureState(page, true, action);
const withRunningFrames = (page, action) => withCaptureState(page, false, action);
const screenshot = (page, name) => withHeldFrame(page, () => page.screenshot({ path: `${output}/${name}.png` }));

async function pad(page, changes) {
  await page.evaluate(changes => {
    const gamepad = window.__ugnProductionPads[0];
    for (const [index, value] of Object.entries(changes.axes ?? {})) gamepad.axes[Number(index)] = value;
    for (const [index, value] of Object.entries(changes.buttons ?? {})) gamepad.buttons[Number(index)] = { pressed: value > .5, touched: value > 0, value };
  }, changes);
}

async function hostState(page) {
  return page.evaluate(() => {
    const host = document.querySelector('#world').contentWindow.ugnCity;
    return { player: { ...host.state.player }, driving: host.state.driving, speed: host.state.speed, orbit: host.state.orbit, camera: host.camera.position.toArray(), settings: { ...host.settings }, frames: host.metrics.renderedFrames };
  });
}

async function movementSample(page, modifier, sampleFrames) {
  const before = await withHeldFrame(page, async () => {
    await page.evaluate(() => {
      const host = document.querySelector('#world').contentWindow.ugnCity;
      const result = host.gameplayRestore({ position: { x: 0, y: 0, z: 0 }, heading: 0 });
      if (!result.ok) throw new Error(result.message);
    });
    if (modifier) await page.keyboard.down(modifier);
    const before = await hostState(page);
    await page.keyboard.down('w');
    return before;
  });
  // The complete movement sample runs with the real simulation and rendering
  // active; only setup and readback are held to avoid incidental GPU frames.
  await withRunningFrames(page, () => page.waitForFunction(({ frame, count }) => {
    const host = document.querySelector('#world').contentWindow.ugnCity;
    const complete = host.metrics.renderedFrames >= frame + count;
    if (complete && host.softwareRenderer) host.captureFrame = true;
    return complete;
  }, { frame: before.frames, count: sampleFrames }));
  const after = await withHeldFrame(page, async () => {
    await page.keyboard.up('w');
    if (modifier) await page.keyboard.up(modifier);
    return hostState(page);
  });
  return { distance: Math.hypot(after.player.x - before.player.x, after.player.z - before.player.z), frames: after.frames - before.frames };
}

try {
  browser = await launchBrowser();
  evidence.browser = await browser.version();
  context = await browser.newContext({ viewport: initialViewport });
  await context.addInitScript(({ sentinel }) => {
    const owner = window.top;
    owner.__ugnProductionPads ??= [{ id: 'UGN production QA gamepad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) }];
    window.__ugnProductionPads = owner.__ugnProductionPads;
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => owner.__ugnProductionPads });
    localStorage.setItem('ugn-save', sentinel);
  }, { sentinel });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  observe(page, evidence.normalLogs);
  await page.goto(rootURL);
  const primary = page.locator('a[href="./gameplay/"]').first();
  assert.equal(await primary.getAttribute('href'), './gameplay/');
  await primary.click();
  await page.waitForFunction(() => {
    const host = document.querySelector('#world')?.contentWindow?.ugnCity;
    if (!globalThis.ugnGameplay?.ready || !host?.metrics.renderedFrames) return false;
    // After the first real rendered frame, software rendering is held between
    // functional samples instead of submitting another frame per remote call.
    if (host.softwareRenderer) host.captureFrame = true;
    return true;
  }, null, { timeout: 120000 });
  evidence.renderer = await page.evaluate(() => {
    const world = document.querySelector('#world').contentWindow, host = world.ugnCity;
    return { embedded: host.embeddedGameplay, character: host.assets.character, vehicle: host.assets.vehicle, skinnedMeshes: host.assets.skinnedMeshes, animations: [...host.assets.animations], renderedFrames: host.metrics.renderedFrames, gpu: host.gpuName, softwareRenderer:host.softwareRenderer, sharedPad: navigator.getGamepads() === world.navigator.getGamepads() };
  });
  assert(evidence.renderer.embedded && evidence.renderer.character && evidence.renderer.vehicle && evidence.renderer.skinnedMeshes > 0 && evidence.renderer.animations.length > 0 && evidence.renderer.renderedFrames > 0 && evidence.renderer.sharedPad);
  if(evidence.renderer.softwareRenderer){
    if (page.viewportSize().width !== softwareViewport.width) await page.setViewportSize(softwareViewport);
    evidence.softwareFixture=await page.evaluate(()=>{
      const target={preset:'low',weather:'clear',hour:16,fpsLimit:30},current=ugnGameplay.adapter.rendererSettings();
      if(Object.entries(target).some(([key,value])=>current[key]!==value)){
        const result=ugnGameplay.adapter.request('settings',target);if(!result.ok)throw new Error(result.message);
      }
      const {preset,weather,hour,fpsLimit}=ugnGameplay.adapter.rendererSettings();return {preset,weather,hour,fpsLimit};
    });
    assert.deepEqual(evidence.softwareFixture,{preset:'low',weather:'clear',hour:16,fpsLimit:30});
    assert.equal(await page.evaluate(() => document.querySelector('#world').contentWindow.ugnCity.captureFrame), true);
  } else if (page.viewportSize().width !== desktopViewport.width) await page.setViewportSize(desktopViewport);
  evidence.viewport=page.viewportSize();
  await withHeldFrame(page, async () => {
    await screenshot(page, 'main-menu');
    evidence.checks.push('public primary link, actual rig and embedded renderer with shared gamepad');
    await page.getByRole('button', { name: 'Free roam', exact: true }).click();
    await page.waitForFunction(() => !ugnGameplay.game.state.paused);
  });
  await pad(page, { buttons: { 3: 1 } });
  await withRunningFrames(page, async () => {
    await page.waitForFunction(() => document.querySelector('#world').contentWindow.ugnCity.state.driving);
    await page.waitForTimeout(500);
  });
  assert.equal((await hostState(page)).driving, true, 'Holding Y must enter once and remain seated.');
  await pad(page, { buttons: { 3: 0 } });
  await withRunningFrames(page, () => page.waitForTimeout(150));
  const initialOrbit = (await hostState(page)).orbit;
  await pad(page, { axes: { 2: .6 } });
  await withRunningFrames(page, () => page.waitForFunction(orbit => document.querySelector('#world').contentWindow.ugnCity.state.orbit < orbit - .15, initialOrbit));
  const movingOrbit = (await hostState(page)).orbit;
  await withRunningFrames(page, () => page.waitForFunction(orbit => document.querySelector('#world').contentWindow.ugnCity.state.orbit < orbit - .15, movingOrbit));
  await pad(page, { axes: { 2: 0 }, buttons: { 7: .4 } });
  await withRunningFrames(page, () => page.waitForFunction(() => document.querySelector('#world').contentWindow.ugnCity.state.speed > .5));
  await screenshot(page, 'analog-driving');
  await pad(page, { buttons: { 7: 0, 0: 1 } });
  await withRunningFrames(page, () => page.waitForFunction(() => Math.abs(document.querySelector('#world').contentWindow.ugnCity.state.speed) < .3));
  await pad(page, { buttons: { 0: 0, 3: 1 } });
  await withRunningFrames(page, async () => {
    await page.waitForFunction(() => !document.querySelector('#world').contentWindow.ugnCity.state.driving);
    await page.waitForTimeout(500);
  });
  assert.equal((await hostState(page)).driving, false, 'Holding Y must exit once and remain on foot.');
  await pad(page, { buttons: { 3: 0 } });
  await withRunningFrames(page, () => page.waitForTimeout(150));
  evidence.checks.push('held Y enters/exits once, sustained analog camera, fractional trigger acceleration and braking');

  await withHeldFrame(page, async () => {
    const firstPerson = (await hostState(page)).settings.firstPerson;
    await page.keyboard.press('v');
    await page.waitForFunction(before => document.querySelector('#world').contentWindow.ugnCity.settings.firstPerson !== before, firstPerson);
    await page.keyboard.press('v');
    await page.waitForFunction(before => document.querySelector('#world').contentWindow.ugnCity.settings.firstPerson === before, firstPerson);
  });
  evidence.sampleFrames = evidence.renderer.softwareRenderer ? 6 : 12;
  evidence.movement = { regular: await movementSample(page, null, evidence.sampleFrames), walk: await movementSample(page, 'Alt', evidence.sampleFrames), slow: await movementSample(page, 'Control', evidence.sampleFrames) };
  for (const name of ['walk', 'slow']) assert(evidence.movement[name].distance > 0 && evidence.movement[name].distance < evidence.movement.regular.distance * .8, `${name} modifier must reach the renderer and slow movement.`);
  evidence.checks.push('V view, Alt walk and Control slow movement retain native behavior');

  await withHeldFrame(page, async () => {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => ugnGameplay.game.state.paused);
    await page.evaluate(() => ugnGameplay.adapter.request('settings', { preset: 'medium' }));
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('combobox', { name: 'Graphics preset', exact: true }).selectOption('low');
    await page.getByRole('combobox', { name: 'Weather', exact: true }).selectOption('rain');
    await page.getByRole('slider', { name: 'Time of day', exact: true }).fill('7');
    await page.getByRole('checkbox', { name: 'First person', exact: true }).setChecked(true);
    await page.getByRole('combobox', { name: 'FPS limit', exact: true }).selectOption('30');
    await page.waitForFunction(() => {
      const { settings, state } = document.querySelector('#world').contentWindow.ugnCity;
      return state.paused && settings.preset === 'low' && settings.weather === 'rain' && settings.hour === 7 && settings.firstPerson && settings.fpsLimit === 30;
    });
  });
  await withRunningFrames(page, async () => {
    assert.equal(await page.evaluate(() => document.querySelector('#world').contentWindow.ugnCity.captureFrame), false, 'Pause verification must run without a test render/simulation hold.');
    const pausedBefore = await page.evaluate(() => ({ seconds: ugnGameplay.game.state.statistics.playSeconds, business: structuredClone(ugnGameplay.game.state.businesses), native: { ...document.querySelector('#world').contentWindow.ugnCity.state.player }, traffic: document.querySelector('#world').contentWindow.ugnCity.traffic.map(({ x, z }) => ({ x, z })) }));
    await page.waitForTimeout(450);
    assert.deepEqual(await page.evaluate(() => ({ seconds: ugnGameplay.game.state.statistics.playSeconds, business: structuredClone(ugnGameplay.game.state.businesses), native: { ...document.querySelector('#world').contentWindow.ugnCity.state.player }, traffic: document.querySelector('#world').contentWindow.ugnCity.traffic.map(({ x, z }) => ({ x, z })) })), pausedBefore);
  });
  evidence.checks.push('pause freezes native population and gameplay timers while supported settings apply');
  await withHeldFrame(page, async () => {
    await screenshot(page, 'paused-settings');
    evidence.settings = (await hostState(page)).settings;
    evidence.restore = await page.evaluate(() => {
      const host = document.querySelector('#world').contentWindow.ugnCity;
      host.state.player.vy = 9; host.camera.position.set(1000, 1000, 1000);
      const restored = host.gameplayRestore({ position: { x: 0, y: 0, z: 0 }, heading: .3 });
      const position = { ...host.state.player }, frames = host.metrics.renderedFrames;
      const blocked = host.gameplayRestore({ position: { x: 20, y: 0, z: 20 }, heading: 0 });
      return { restored, position, blocked, retained: { ...host.state.player }, frames, saved: host.save(), legacy: localStorage.getItem('ugn-save') };
    });
    assert(evidence.restore.restored.ok && evidence.restore.position.vy === 0 && evidence.restore.position.yaw === .3);
    assert.equal(evidence.restore.blocked.ok, false);
    assert.deepEqual(evidence.restore.retained, evidence.restore.position);
    assert.equal(evidence.restore.saved, false);
    assert.equal(evidence.restore.legacy, sentinel);
  });
  await withRunningFrames(page, () => page.waitForFunction(frame => {
    const host = document.querySelector('#world').contentWindow.ugnCity;
    const complete = host.metrics.renderedFrames > frame && host.camera.position.length() < 20;
    if (complete && host.softwareRenderer) host.captureFrame = true;
    return complete;
  }, evidence.restore.frames));
  evidence.checks.push('native restore resets vertical velocity/camera, rejects collision, and preserves the original save namespace');
  assert.deepEqual(evidence.normalLogs, []);
  await context.close(); context = null;

  // A fresh context ensures the model is fetched rather than served from cache.
  context = await browser.newContext({ viewport: evidence.renderer.softwareRenderer ? softwareViewport : desktopViewport });
  await context.route('**/original/assets/player.glb', route => route.abort('failed'));
  const faultPage = await context.newPage();
  faultPage.setDefaultTimeout(30000);
  observe(faultPage, evidence.faultLogs);
  const faultStart = Date.now();
  await faultPage.goto(gameplayURL.href);
  await faultPage.getByRole('button', { name: 'Reload game', exact: true }).waitFor({ state: 'visible' });
  assert(await faultPage.getByRole('link', { name: 'Return to main menu', exact: true }).isVisible());
  assert.match(await faultPage.locator('#menu').textContent(), /Unable to load the city|player\.glb|Failed to fetch/i);
  evidence.faultDelayMs = Date.now() - faultStart;
  assert(evidence.faultDelayMs < 30000, 'Missing models should show an error promptly, without waiting for the startup timeout.');
  await screenshot(faultPage, 'missing-player');
  assert(evidence.faultLogs.some(log => log.kind === 'requestfailed' && log.url.endsWith('/player.glb')));
  const unexpectedFaultLogs = evidence.faultLogs.filter(log => log.kind === 'requestfailed' ? !log.url.endsWith('/player.glb') : ['pageerror', 'console'].includes(log.kind) ? !/player\.glb|Failed to fetch|Failed to load resource|ERR_FAILED/i.test(log.message) : true);
  assert.deepEqual(unexpectedFaultLogs, []);
  evidence.checks.push('missing player model produces prompt parent recovery UI and isolated expected fault logs');
  await context.close(); context = null;
  evidence.passed = true;
  console.log(`PASS production gameplay: ${evidence.checks.join('; ')}`);
} catch (error) {
  evidence.failure = error.stack;
  for (const [index, page] of (context?.pages() ?? []).entries()) {
    await screenshot(page, `failure-${index}`).catch(() => {});
    evidence[`failurePage${index}`] = await page.evaluate(() => document.body.innerText).catch(() => null);
  }
  throw error;
} finally {
  evidence.durationMs = Math.round(performance.now() - started);
  await writeFile(`${output}/results.json`, JSON.stringify(evidence, null, 2));
  await context?.close();
  await browser?.close();
  await server?.close();
}

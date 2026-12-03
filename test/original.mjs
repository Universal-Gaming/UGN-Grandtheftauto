import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser, servePublic } from './browser-support.mjs';
import './original-physics.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

await mkdir('artifacts/original', { recursive: true });
const server = await servePublic();
let browser;
const failures = [];
const evidence = { capturedAt: new Date().toISOString(), deploymentSubpath: '/UGN-Grandtheftauto/', checks: [] };

function observe(page, label) {
  page.on('pageerror', error => failures.push(`${label}: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') failures.push(`${label}: ${message.text()}`); });
  page.on('requestfailed', request => {
    const error = request.failure()?.errorText;
    (evidence.requestFailures ??= []).push({ page: label, url: request.url(), error, phase: evidence.checks.at(-1), requestStartedAt: request.timing().startTime, occurredAt: Date.now() });
    failures.push(`${label}: ${request.url()} ${error}`);
  });
  page.on('response', response => { if (response.status() >= 400) failures.push(`${label}: HTTP ${response.status()} ${response.url()}`); });
  page.on('request', request => {
    if (!request.url().startsWith(server.url) && !/^(?:data:|blob:)/.test(request.url())) failures.push(`${label}: nonlocal runtime dependency ${request.url()}`);
  });
}

async function ready(page) {
  await page.waitForFunction(() => window.ugnCity?.ready === true && ugnCity.renderer.info.render.calls > 0, null, { timeout: 120000 });
  await page.waitForLoadState('networkidle');
}

async function withHeldFrame(page, action) {
  const previous = await page.evaluate(async () => {
    if (!window.ugnCity?.ready) return false;
    const previous = ugnCity.captureFrame;
    ugnCity.captureFrame = true;
    await Promise.race([new Promise(resolve => requestAnimationFrame(resolve)), new Promise(resolve => setTimeout(resolve, 250))]);
    return previous;
  });
  try { return await action(); }
  finally { await page.evaluate(previous => { if (window.ugnCity) ugnCity.captureFrame = previous; }, previous).catch(() => {}); }
}
// Keep the last real frame between assertions. Run the native simulation and
// renderer whenever measuring motion, animation, effects or frame performance.
// This avoids spending software-GPU frames on unrelated Playwright round trips.
async function withRunningFrames(page, action) {
  await page.evaluate(() => { ugnCity.captureFrame = false; });
  try { return await action(); }
  finally { await page.evaluate(() => { ugnCity.captureFrame = true; }); }
}
const screenshot = (page, name) => withHeldFrame(page, () => page.screenshot({ path: `artifacts/original/${name}.png`, timeout: 60000 }));
const position = page => page.evaluate(() => ({ x: ugnCity.state.player.x, z: ugnCity.state.player.z }));

try {
  browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(30000);
  observe(page, 'desktop');
  await page.goto(server.url);
  await screenshot(page, 'menu');
  await page.setViewportSize({ width: 640, height: 360 });
  await page.locator('a[href="./original/"]').first().click();
  await ready(page);
  const gameplayViewport = await page.evaluate(() => ugnCity.softwareRenderer) ? { width: 640, height: 360 } : { width: 1280, height: 720 };
  await page.evaluate(() => { ugnCity.captureFrame = true; });
  const firstViewportFrame = await page.evaluate(() => ugnCity.metrics.renderedFrames);
  await page.setViewportSize(gameplayViewport);
  await withRunningFrames(page, () => page.waitForFunction(frame => ugnCity.metrics.renderedFrames > frame, firstViewportFrame));
  evidence.gameplayViewport = gameplayViewport;
  evidence.checks.push('public menu and GitHub Pages subpath load');

  evidence.assets = await page.evaluate(() => {
    let skinnedMeshes = 0, bones = 0, triangles = 0;
    ugnCity.scene.traverse(object => {
      if (object.isSkinnedMesh) { skinnedMeshes++; bones = Math.max(bones, object.skeleton.bones.length); }
      if (object.isMesh) triangles += (object.geometry.index?.count ?? object.geometry.attributes.position?.count ?? 0) / 3;
    });
    return { skinnedMeshes, bones, triangles, traffic: ugnCity.traffic.length, pedestrians: ugnCity.pedestrians.length };
  });
  assert(evidence.assets.skinnedMeshes > 0, 'A loaded skinned character must be present in the scene.');
  assert(evidence.assets.bones >= 15, 'The character must have an articulated humanoid skeleton.');
  assert(evidence.assets.traffic > 0 && evidence.assets.pedestrians > 0, 'Ambient traffic and pedestrians must spawn.');
  await screenshot(page, 'street');

  // Bone changes and world movement are measured separately: moving an unanimated
  // model must not pass the skeletal animation check.
  const skeletonBefore = await page.evaluate(() => {
    const samples = [];
    ugnCity.playerModel.traverse(object => { if (object.isSkinnedMesh) samples.push(object.skeleton.bones.map(bone => bone.quaternion.toArray())); });
    return samples;
  });
  const before = await position(page);
  await page.keyboard.down('w');
  await withRunningFrames(page, () => page.waitForFunction(before => Math.hypot(ugnCity.state.player.x - before.x, ugnCity.state.player.z - before.z) > 0.6, before));
  const skeletonChanged = await page.evaluate(before => {
    const samples = [];
    ugnCity.playerModel.traverse(object => { if (object.isSkinnedMesh) samples.push(object.skeleton.bones.map(bone => bone.quaternion.toArray())); });
    return samples.some((mesh, i) => mesh.some((quaternion, j) => quaternion.some((value, k) => Math.abs(value - (before[i]?.[j]?.[k] ?? value)) > 0.005)));
  }, skeletonBefore);
  await page.keyboard.up('w');
  assert(skeletonChanged, 'The player skeleton must animate while walking.');
  evidence.checks.push('walking and skeletal animation');

  const orbitBefore = await page.evaluate(() => ugnCity.state.orbit);
  await page.mouse.move(gameplayViewport.width * .65, gameplayViewport.height * .46);
  await page.mouse.down();
  await page.mouse.move(gameplayViewport.width * .77, gameplayViewport.height * .5, { steps: 8 });
  await page.mouse.up();
  assert.notEqual(await page.evaluate(() => ugnCity.state.orbit), orbitBefore, 'Dragging must orbit the camera.');
  evidence.checks.push('mouse orbit camera');

  // Walking can cover extra distance while software rendering warms up.
  // Give vehicle interaction its own nearby starting position, then use E.
  await page.evaluate(() => {
    Object.assign(ugnCity.state.player, { x: ugnCity.state.car.x - 2, z: ugnCity.state.car.z, y: 0, vy: 0 });
  });

  await page.keyboard.press('e');
  await withRunningFrames(page, () => page.waitForFunction(() => ugnCity.state.driving === true));
  const carBefore = await page.evaluate(() => ({ x: ugnCity.state.car.x, z: ugnCity.state.car.z, yaw: ugnCity.state.car.yaw }));
  await page.keyboard.down('w');
  await withRunningFrames(page, () => page.waitForFunction(before => ugnCity.state.speed > 2 && Math.hypot(ugnCity.state.car.x - before.x, ugnCity.state.car.z - before.z) > 0.3, carBefore));
  await page.keyboard.down('a');
  await withRunningFrames(page, () => page.waitForFunction(before => Math.abs(ugnCity.state.car.yaw - before) > 0.03, carBefore.yaw));
  await page.keyboard.up('a'); await page.keyboard.up('w');
  await screenshot(page, 'driving');
  const speedBeforeBrake = await page.evaluate(() => Math.abs(ugnCity.state.speed));
  await page.keyboard.down(' ');
  await withRunningFrames(page, () => page.waitForFunction(speed => Math.abs(ugnCity.state.speed) < Math.min(1, speed * 0.5), speedBeforeBrake));
  await page.keyboard.up(' ');
  await page.keyboard.press('e');
  await withRunningFrames(page, () => page.waitForFunction(() => ugnCity.state.driving === false));
  evidence.checks.push('vehicle entry, acceleration, displacement, steering, braking and exit');

  const npcBefore = await page.evaluate(() => ({ pedestrian: { x: ugnCity.pedestrians[0].x, z: ugnCity.pedestrians[0].z }, traffic: { x: ugnCity.traffic[0].x, z: ugnCity.traffic[0].z } }));
  await withRunningFrames(page, () => page.waitForFunction(before => Math.hypot(ugnCity.pedestrians[0].x - before.pedestrian.x, ugnCity.pedestrians[0].z - before.pedestrian.z) > 0.1 && Math.hypot(ugnCity.traffic[0].x - before.traffic.x, ugnCity.traffic[0].z - before.traffic.z) > 0.1, npcBefore));
  evidence.checks.push('pedestrian and traffic movement');

  evidence.performance = await withRunningFrames(page, () => page.evaluate(async () => {
    const intervals = []; let previous = performance.now(), previousFrame = ugnCity.metrics.renderedFrames;
    const start = performance.now();
    while (intervals.length < 40 && performance.now() - start < 15000) {
      const now = await new Promise(resolve => requestAnimationFrame(resolve));
      const frame = ugnCity.metrics.renderedFrames;
      if (frame === previousFrame) continue;
      intervals.push(now - previous); previous = now; previousFrame = frame;
    }
    if (!intervals.length) throw new Error('No rendered frames were observed during performance sampling.');
    const sorted = [...intervals].sort((a, b) => a - b);
    const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
    return { samples: intervals.length, meanFrameMs: +mean.toFixed(2), p50FrameMs: +sorted[Math.floor(sorted.length * .5)].toFixed(2), p95FrameMs: +sorted[Math.floor(sorted.length * .95)].toFixed(2), measuredFps: +(1000 / mean).toFixed(1), gameFrameMs: +ugnCity.metrics.frameMs.toFixed(2), preset: ugnCity.settings.preset, gpu: ugnCity.gpuName, softwareRenderer: ugnCity.softwareRenderer, drawCalls: ugnCity.renderer.info.render.calls, triangles: ugnCity.renderer.info.render.triangles, userAgent: navigator.userAgent };
  }));

  // The fixed pause button requires no scrolling; actual coordinate input
  // avoids headless-shell scroll-into-view waiting on software GPU frames.
  await withHeldFrame(page, async () => {
    const pauseButton = await page.getByRole('button', { name: 'Open settings', exact: true }).boundingBox();
    await page.mouse.click(pauseButton.x + pauseButton.width / 2, pauseButton.y + pauseButton.height / 2);
  });
  await page.locator('#settings').waitFor({ state: 'visible' });
  await page.getByLabel('Graphics preset').selectOption('low');
  assert.equal(await page.evaluate(() => ugnCity.settings.preset), 'low');
  assert.equal(await page.evaluate(() => ugnCity.renderer.shadowMap.enabled), false);
  assert(await page.evaluate(() => ugnCity.renderer.getPixelRatio() <= .75));
  await withRunningFrames(page, () => page.waitForFunction(() => ugnCity.world.chunks.filter(c => c.resident).length < 16));
  // Exercise expensive effect shaders at a bounded resolution on software CI
  // GPUs; the normal menu/gameplay/mobile captures retain their full viewport.
  await page.setViewportSize({ width: 640, height: 360 });
  for (const preset of ['high', 'ultra']) {
    const before = await page.evaluate(() => ugnCity.metrics.renderedFrames);
    await page.getByLabel('Graphics preset').selectOption(preset);
    await withRunningFrames(page, () => page.waitForFunction(before => ugnCity.metrics.renderedFrames > before, before));
  }
  await page.getByLabel('Graphics preset').selectOption('medium');
  await page.setViewportSize(gameplayViewport);
  await page.getByLabel('Weather', { exact: true }).selectOption('rain');
  assert.equal(await page.evaluate(() => ugnCity.settings.weather), 'rain');
  await page.getByRole('button', { name: 'Resume game', exact: true }).click();
  await withRunningFrames(page, () => page.waitForFunction(() => ugnCity.scene.fog.density > .008));
  await screenshot(page, 'rain');
  await page.evaluate(() => ugnCity.applySettings({ weather: 'clear', hour: 23 }));
  await withRunningFrames(page, () => page.waitForFunction(() => ugnCity.scene.background.getHex() === 0x101c2c));
  await screenshot(page, 'night');
  await page.evaluate(() => ugnCity.applySettings({ weather: 'clear', hour: 16 }));
  // CPU rendering checks compatibility. Restore its actual Low preset after
  // verifying Medium weather and the High/Ultra effect shaders above.
  await page.evaluate(() => { if(ugnCity.softwareRenderer)ugnCity.applySettings({preset:'low'}); });
  evidence.checks.push('graphics settings, resolution scale, shadow toggle, rain and night lighting');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save game', exact: true }).focus();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#settings').isHidden(), true, 'Escape must resume even when a pause-menu control owns focus.');
  evidence.checks.push('pause menu focus and Escape resume');

  assert.equal(await page.evaluate(() => ugnCity.save()), true);
  const saved = await position(page);
  await page.goto(`${server.url}original/?continue=1`); await ready(page);
  await page.evaluate(() => { ugnCity.captureFrame = true; });
  const restored = await position(page);
  assert(Math.hypot(restored.x - saved.x, restored.z - saved.z) < .01, 'Continue must restore the saved world position after navigation.');
  assert.equal(await page.evaluate(() => ugnCity.load()), true);
  evidence.checks.push('save, continue and load persisted game');
  await page.close();

  const mobile = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  observe(mobile, 'mobile');
  await mobile.goto(`${server.url}original/`); await ready(mobile);
  await mobile.evaluate(() => { ugnCity.captureFrame = true; });
  const controllerStart = await position(mobile);
  await mobile.evaluate(() => {
    window.testPad = { axes: [0, -1, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [window.testPad] });
  });
  await withRunningFrames(mobile, () => mobile.waitForFunction(before => Math.hypot(ugnCity.state.player.x - before.x, ugnCity.state.player.z - before.z) > .3, controllerStart));
  const stoppedControllerFrame = await mobile.evaluate(() => { window.testPad.axes[1] = 0; return ugnCity.metrics.renderedFrames; });
  await withRunningFrames(mobile, () => mobile.waitForFunction(frame => ugnCity.metrics.renderedFrames > frame + 1, stoppedControllerFrame));
  evidence.checks.push('emulated gamepad movement');
  const touchPoints = await withHeldFrame(mobile, () => mobile.evaluate(() => {
    const center = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    return { forward: center('[data-key="w"]'), interact: center('[data-key="e"]') };
  }));
  const touchStart = await position(mobile);
  const touchSession = await mobile.context().newCDPSession(mobile);
  await touchSession.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoints.forward] });
  await withRunningFrames(mobile, () => mobile.waitForFunction(before => Math.hypot(ugnCity.state.player.x - before.x, ugnCity.state.player.z - before.z) > .25, touchStart));
  await touchSession.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  evidence.checks.push('held touch movement');
  const tapInteract = async () => {
    await touchSession.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoints.interact] });
    await touchSession.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await tapInteract(); await withRunningFrames(mobile, () => mobile.waitForFunction(() => ugnCity.state.driving === true));
  await tapInteract(); await withRunningFrames(mobile, () => mobile.waitForFunction(() => ugnCity.state.driving === false));
  await touchSession.detach();
  await screenshot(mobile, 'mobile');
  evidence.checks.push('touchscreen vehicle interaction and mobile layout');
  await mobile.close();

  // This page intentionally loses a production model; expected network errors
  // belong to this fault injection and are kept outside the normal error log.
  const missing = await browser.newPage();
  await missing.route('**/assets/player.glb', route => route.abort('failed'));
  await missing.goto(`${server.url}original/`);
  await missing.waitForFunction(() => typeof window.ugnCity?.error === 'string', null, { timeout: 120000 });
  await missing.locator('#loading.error').waitFor({ state: 'visible' });
  assert.match(await missing.locator('#loading-message').innerText(), /player\.glb.*reload/i);
  assert.notEqual(await missing.evaluate(() => ugnCity.ready), true);
  await screenshot(missing, 'missing-asset'); await missing.close();
  evidence.checks.push('missing model produces actionable loading error without placeholder substitution');

  assert.deepEqual([...new Set(failures)], [], 'Unexpected browser errors, missing assets or external runtime requests.');
  evidence.errors = failures;
  await writeFile('artifacts/original/results.json', JSON.stringify(evidence, null, 2));
  console.log(`PASS original city: ${evidence.checks.join('; ')}.`);
  console.log(`Measured browser performance: ${JSON.stringify(evidence.performance)}`);
} catch (error) {
  evidence.errors = failures; evidence.failure = error.stack;
  for (const [index, page] of (browser?.contexts().flatMap(context => context.pages()) ?? []).entries()) {
    await screenshot(page, `failure-${index}`).catch(() => {});
    evidence[`page${index}`] = await page.evaluate(() => ({ url: location.href, text: document.body.innerText })).catch(() => null);
  }
  await writeFile('artifacts/original/results.json', JSON.stringify(evidence, null, 2));
  throw error;
} finally {
  await browser?.close();
  await server.close();
}

// The existing Pages gate tests the actual public gameplay package too. Keep
// existing workflow permissions, deploy protections and original regressions.
if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url) && existsSync('public/gameplay/index.html')) {
  for (const args of [['--test', 'test/gameplay-core.test.mjs'], ['test/gameplay-browser.mjs'], ['test/gameplay-production.mjs']]) {
    const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
    if (result.status !== 0) throw new Error(`Gameplay release gate failed: ${args.join(' ')}`);
  }
}
if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url) && existsSync('public/world/manifest.json')) {
  const result = spawnSync(process.execPath, ['test/nyc.mjs'], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('NYC geographic/runtime/browser validation failed.');
}

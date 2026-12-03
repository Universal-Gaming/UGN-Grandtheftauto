import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser, servePublic } from './browser-support.mjs';

// Independent UI coverage: leave the main NYC suite's screenshots untouched.
const software = process.env.UGN_TEST_SOFTWARE === '1';
const directory = `artifacts/nyc-accessibility/${software ? 'software' : 'hardware'}`;
await mkdir(directory, { recursive: true });
const server = await servePublic();
const browser = await launchBrowser();
const context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const page = await context.newPage();
const evidence = { startedAt: new Date().toISOString(), forcedSoftware: software, checks: [], errors: [] };
page.on('pageerror', error => evidence.errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') evidence.errors.push(message.text()); });
page.on('response', response => { if (response.status() >= 400) evidence.errors.push(`HTTP ${response.status()} ${response.url()}`); });
page.on('requestfailed', request => evidence.errors.push(`${request.failure()?.errorText} ${request.url()}`));
async function capture(name) {
  await page.evaluate(() => { ugnCity.captureFrame = true; });
  try { await page.screenshot({ path: `${directory}/${name}.png`, timeout: 60000 }); }
  finally { await page.evaluate(() => { ugnCity.captureFrame = false; }); }
}
async function rendered(count = 1) {
  const before = await page.evaluate(() => ugnCity.metrics.renderedFrames);
  await page.waitForFunction(({ before, count }) => ugnCity.metrics.renderedFrames >= before + count, { before, count }, { timeout: 120000 });
}
try {
  await page.goto(`${server.url}original/?world=nyc`);
  await page.waitForFunction(() => window.ugnCity?.ready || window.ugnCity?.error, null, { timeout: 180000 });
  assert.equal(await page.evaluate(() => ugnCity.error), undefined);
  await page.waitForFunction(() => ugnCity.metrics.renderedFrames > 2, null, { timeout: 120000 });
  evidence.initial = await page.evaluate(() => ({ gpu: ugnCity.gpuName, softwareRenderer: ugnCity.softwareRenderer, settings: { ...ugnCity.settings }, world: ugnCity.world.snapshot() }));
  if (software) assert(evidence.initial.softwareRenderer, 'The software test must actually use a software renderer.');
  assert.equal(evidence.initial.settings.preset, 'low', 'Touch/software coverage keeps the measured Low preset.');
  assert.equal(await page.title(), 'UGN · New York City');
  assert.equal(await page.locator('.wordmark').innerText(), 'NEW YORK CITY');
  const images = await page.locator('img').evaluateAll(items => items.map(image => ({ source: image.getAttribute('src'), decoded: image.complete && image.naturalWidth > 0 })));
  assert(images.every(image => image.decoded));
  evidence.brandImages = images;
  for (const asset of ['ugn-symbol.svg', 'ugn-wordmark.svg', 'loading-emblem.svg', 'game-icon.svg', 'ugn-billboard.svg', 'ugn-street-banner.svg', 'branding.css']) {
    const response = await context.request.get(`${server.url}original/branding/${asset}`);
    assert.equal(response.status(), 200, `Brand asset must resolve under the Pages prefix: ${asset}`);
  }
  evidence.checks.push('real NYC manifest, Low software renderer and all seven original brand assets resolve under the Pages subpath');
  await capture('day-low');

  await page.getByRole('button', { name: 'Open settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Take a breath.' });
  await dialog.waitFor({ state: 'visible' });
  assert.equal(await dialog.getAttribute('aria-modal'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-close');
  assert(await page.locator('#hud').evaluate(element => element.inert));
  assert(await page.locator('#touch-controls').evaluate(element => element.inert));
  await page.getByText('Geographic inspector & coverage', { exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#geo-readout').textContent.length > 100);
  assert.equal(await page.locator('#geo-readout').evaluate(element => getComputedStyle(element).fontSize), '13px');
  assert.match(await page.locator('#geo-readout').textContent(), /EPSG:32618/);
  assert.match(await dialog.innerText(), /Borough outlines cover all five boroughs; playable coverage follows the generated tile manifest/);
  // Check both ends of the actual focus sequence, including the open form.
  const focusables = await dialog.locator('button,a,input,select,summary').evaluateAll(elements => elements.filter(element => !element.disabled && element.getClientRects().length).map(element => ({ tag: element.tagName, id: element.id, text: element.textContent.trim().slice(0, 60) })));
  await dialog.getByRole('link', { name: 'Main menu', exact: true }).focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Graphics preset');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Main menu');
  const traversed = [];
  for (let index = 0; index < focusables.length + 1; index++) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => ({ inside: !!document.activeElement.closest('#settings'), id: document.activeElement.id, name: document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim().slice(0, 40) }));
    assert(focus.inside, 'Tab focus must remain in the pause dialog.');
    traversed.push(focus);
  }
  evidence.focusTraversal = traversed;
  evidence.checks.push('pause dialog takes focus, makes HUD/touch controls inert, traps forward/backward Tab and exposes a readable geographic inspector');

  const latitude = page.getByLabel('Latitude', { exact: true });
  const longitude = page.getByLabel('Longitude', { exact: true });
  await latitude.fill('42'); await longitude.fill('-75');
  const beforeUnavailable = await page.evaluate(() => ({ x: ugnCity.state.player.x, z: ugnCity.state.player.z }));
  await page.getByRole('button', { name: 'Load geographic position' }).click();
  await page.waitForFunction(() => document.querySelector('#geo-result').textContent.length > 0);
  evidence.unavailableFeedback = await page.locator('#geo-result').textContent();
  assert.match(evidence.unavailableFeedback, /boundary data|no generated|unavailable|outside/i);
  assert.deepEqual(await page.evaluate(() => ({ x: ugnCity.state.player.x, z: ugnCity.state.player.z })), beforeUnavailable);
  await latitude.fill('');
  assert.equal(await latitude.evaluate(element => element.validity.valueMissing), true);
  const spawn = await page.evaluate(() => ugnCity.world.manifest.spawn);
  await latitude.fill(String(spawn.latitude)); await longitude.fill(String(spawn.longitude));
  await page.getByRole('button', { name: 'Load geographic position' }).click();
  await page.waitForFunction(() => document.querySelector('#geo-result').textContent === 'Position loaded from geographic data.');
  await longitude.focus();
  await capture('geographic-form');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => ugnCity.state.paused), false);
  assert.equal(await page.locator('#settings').isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Real New York City development world');
  evidence.checks.push('labeled coordinate form rejects unavailable coverage without moving, validates required values, loads the real spawn and Escape resumes from an input');

  await page.setViewportSize({ width: 844, height: 390 });
  await rendered(2);
  assert.equal(await page.locator('#touch-controls').isVisible(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const touchTargets = await page.locator('#touch-controls button').evaluateAll(buttons => buttons.map(button => {
    const bounds = button.getBoundingClientRect();
    return { label: button.getAttribute('aria-label'), width: bounds.width, height: bounds.height, inViewport: bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight };
  }));
  assert(touchTargets.every(button => button.width >= 44 && button.height >= 44 && button.inViewport));
  evidence.touchTargets = touchTargets;
  const forward = await page.getByRole('button', { name: 'Move forward', exact: true }).boundingBox();
  const touch = await context.newCDPSession(page);
  const beforeTouch = await page.evaluate(() => ({ ...ugnCity.state.player }));
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: forward.x + forward.width / 2, y: forward.y + forward.height / 2, id: 1 }] });
  try { await page.waitForFunction(before => Math.hypot(ugnCity.state.player.x - before.x, ugnCity.state.player.z - before.z) > .25, beforeTouch, { timeout: 30000 }); }
  finally { await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  evidence.checks.push('844×390 mobile landscape has no horizontal overflow, seven reachable 44px touch targets and actual held touch movement');
  await capture('mobile-landscape');
  await page.getByRole('button', { name: 'Toggle full map' }).click();
  await rendered();
  evidence.mobileMap = await page.locator('#minimap').evaluate(canvas => ({ backingWidth: canvas.width, cssWidth: canvas.getBoundingClientRect().width }));
  await capture('mobile-five-borough-map');
  await page.getByRole('button', { name: 'Toggle full map' }).click();

  await page.evaluate(() => { ugnCity.applySettings({ preset: 'low', weather: 'rain', weatherCycle: false, dayCycle: false, hour: 18 }); ugnCity.atmosphere.clock.transitionTo('rain', 0); ugnCity.atmosphere.clock.update(20); });
  await rendered(2);
  evidence.rain = await page.evaluate(() => ({ weather: ugnCity.atmosphere.state, visible: ugnCity.atmosphere.rain.visible, planarReflectionVisible: ugnCity.atmosphere.puddle.visible, settings: { ...ugnCity.settings } }));
  assert(evidence.rain.visible && evidence.rain.weather.wetness > .5);
  assert.equal(evidence.rain.planarReflectionVisible, false, 'Low preset avoids expensive planar reflections.');
  await capture('mobile-rain-low');
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByText('Geographic inspector & coverage', { exact: true }).scrollIntoViewIfNeeded();
  await latitude.scrollIntoViewIfNeeded(); await latitude.focus();
  await capture('mobile-geographic-form');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  evidence.checks.push('rain accumulation renders at Low without planar reflection cost; mobile pause and geographic form remain scrollable/reachable');
  evidence.final = await page.evaluate(() => ({ settings: { ...ugnCity.settings }, metrics: ugnCity.metrics, world: ugnCity.world.snapshot() }));
  assert.equal(evidence.final.world.budgetExceeded, false);
  assert.deepEqual(evidence.errors, []);
  evidence.status = 'passed';
} catch (error) {
  evidence.status = 'failed'; evidence.failure = error.stack;
  try { await capture('failure'); } catch {}
  throw error;
} finally {
  evidence.completedAt = new Date().toISOString();
  await writeFile(`${directory}/report.json`, JSON.stringify(evidence, null, 2));
  await browser.close(); await server.close();
}
console.log(`NYC independent UI validation passed; evidence in ${directory}.`);

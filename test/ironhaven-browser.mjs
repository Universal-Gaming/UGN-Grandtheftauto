import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { launchBrowser, servePublic } from './browser-support.mjs';

// These tests use actual browser input and the production build at the Pages
// prefix. --full-shift waits for the canonical 720 active seconds; no clock or
// mission-state mutation is used to make the wage test pass.
const fullShift = process.argv.includes('--full-shift');
const evidence = { fullShift, startedAt: new Date().toISOString(), checks: [], errors: [] };
const errors = evidence.errors;
await mkdir('artifacts/ironhaven', { recursive: true });
const server = await servePublic();
let browser;
const state = page => page.evaluate(() => structuredClone(ugnIronhaven.game.state));
async function ready(page) {
  await page.waitForFunction(() => globalThis.ugnIronhaven?.ready, null, { timeout: 150000 });
}
function observe(page, name) {
  page.on('console', message => { if (message.type() === 'error') errors.push(`${name}: console: ${message.text()}`); });
  page.on('pageerror', error => errors.push(`${name}: page: ${error.message}`));
  page.on('requestfailed', request => errors.push(`${name}: request: ${request.url()}: ${request.failure()?.errorText}`));
  page.on('response', response => { if (response.status() >= 400) errors.push(`${name}: HTTP ${response.status()}: ${response.url()}`); });
  page.on('request', request => { if (!request.url().startsWith(server.url) && !/^(data:|blob:)/.test(request.url())) errors.push(`${name}: external request: ${request.url()}`); });
}
async function screenshot(page, name) {
  await page.evaluate(() => { const host = document.querySelector('#world')?.contentWindow?.ugnCity; if (host) host.captureFrame = true; });
  try { await page.screenshot({ path: `artifacts/ironhaven/${name}.png`, timeout: 60000 }); }
  finally { await page.evaluate(() => { const host = document.querySelector('#world')?.contentWindow?.ugnCity; if (host) host.captureFrame = false; }).catch(() => {}); }
}
async function travel(page, axis, target) {
  const before = (await state(page)).position;
  const positive = target > before[axis];
  const key = axis === 'z' ? positive ? 'w' : 's' : positive ? 'a' : 'd';
  await page.keyboard.down(key);
  try {
    await page.waitForFunction(({ axis, target, positive }) => positive ? ugnIronhaven.game.state.position[axis] >= target : ugnIronhaven.game.state.position[axis] <= target,
      { axis, target, positive }, { timeout: 60000 });
  } finally { await page.keyboard.up(key); }
}
async function menuTab(page, name) {
  if (!(await state(page)).paused) await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Pause menu', exact: true }).getByRole('button', { name, exact: true }).click();
}
async function resume(page) { await page.getByRole('button', { name: 'Resume', exact: true }).click(); }
async function fixturePosition(page, position) {
  assert.equal(await page.evaluate(position => ugnIronhaven.adapter.request('restorePlayer', { position, heading: 0 }).ok, position), true);
  await page.waitForFunction(position => Math.hypot(ugnIronhaven.game.state.position.x - position.x, ugnIronhaven.game.state.position.z - position.z) < .1, position);
}

try {
  browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(45000);
  observe(page, 'desktop');
  await page.addInitScript(() => {
    if (window !== window.top || localStorage.getItem('ugn-save')) return;
    const original = JSON.stringify({ version: 1, money: 123, player: { x: 0, y: 0, z: 0, yaw: 0 }, car: { x: 3, z: 0, yaw: 0 } });
    localStorage.setItem('ugn-save', original);
    localStorage.setItem('ironhaven-browser-original-save', original);
  });
  await page.goto(`${server.url}ironhaven/`);
  await ready(page);
  await screenshot(page, 'menu');
  assert.equal(await page.title(), 'Ironhaven · Brickhaven · UGN');
  await page.getByRole('button', { name: 'Start Brickhaven', exact: true }).click();
  const starting = await state(page);
  assert.equal(starting.cashCents, await page.evaluate(() => ugnIronhaven.content.data.economy.policy.starting_cash_cents));
  await page.keyboard.press('m');
  await page.getByRole('button', { name: 'Start mission', exact: true }).first().click();
  assert.equal((await state(page)).active.id, 'm001');
  await resume(page);
  // All three content sites are reached through real collision-aware WASD
  // movement, along the existing accessible corridor between building faces.
  await travel(page, 'z', 20);
  await travel(page, 'x', 6.4);
  await page.waitForFunction(() => ugnIronhaven.game.state.completedMissions.includes('m001'));
  let current = await state(page);
  assert.equal(current.cashCents, starting.cashCents + 17500);
  assert.deepEqual(current.rental, { propertyId: 'brickhaven-starter-flat', tenure: 'starter_rental' });
  await screenshot(page, 'brickhaven-arrival');
  await menuTab(page, 'Contacts');
  await page.locator('button:not(:disabled)').filter({ hasText: /^Talk$/ }).first().click();
  assert((await state(page)).contacts.includes('mara-voss'));
  await menuTab(page, 'Home');
  await page.getByRole('button', { name: 'Rest at entrance', exact: true }).click();
  assert((await state(page)).checkpoint);
  await screenshot(page, 'starter-rental');
  await resume(page);
  await page.evaluate(() => {
    const before = ugnIronhaven.game.state.cashCents;
    if (ugnIronhaven.game.act('mission.start', { id: 'm001' }).ok || ugnIronhaven.game.state.cashCents !== before) throw new Error('Mission replay paid twice.');
  });
  evidence.checks.push('real keyboard travel to bound Mara entrance, contact dialogue, m001 reward exactly once, starter rental checkpoint');

  await travel(page, 'x', -6.4);
  await menuTab(page, 'Shops');
  const beforePurchase = (await state(page)).cashCents;
  await page.getByRole('button', { name: 'Buy $9.49', exact: true }).click();
  current = await state(page);
  assert.equal(current.cashCents, beforePurchase - 949);
  assert.equal(current.inventory[0].productId, 'flame-regent-01');
  await page.evaluate(() => {
    const game = ugnIronhaven.game, receipt = game.state.receipts.at(-1), before = JSON.stringify(game.state.inventory), cash = game.state.cashCents;
    const replay = game.act('purchase', { brandId: 'flame-regent', productId: 'flame-regent-01', requestId: receipt });
    if (replay.ok || cash !== game.state.cashCents || before !== JSON.stringify(game.state.inventory)) throw new Error('Duplicate purchase mutated state.');
  });
  await screenshot(page, 'flame-regent-shop');
  await resume(page);
  evidence.checks.push('real walk to Flame Regent, canonical 949-cent UI purchase, inventory and replay protection');

  await travel(page, 'x', 6.4);
  await travel(page, 'z', -20);
  await menuTab(page, 'Work');
  await page.getByRole('button', { name: 'Accept shift', exact: true }).first().click();
  assert.equal((await state(page)).active.id, 'job-01');
  await resume(page);
  for (let order = 1; order <= 3; order++) {
    await page.keyboard.press('e');
    await page.waitForFunction(() => ugnIronhaven.game.state.active.prepared);
    await page.keyboard.press('e');
    await page.waitForFunction(order => ugnIronhaven.game.state.active.orders === order, order);
  }
  assert.equal(await page.evaluate(() => ugnIronhaven.game.act('job.claim').ok), false);
  await page.waitForFunction(() => document.querySelector('#prompt').textContent.includes('3/3'));
  await screenshot(page, 'bun-borough-orders');
  await page.keyboard.press('Escape');
  const paused = await state(page);
  const frozenWorld = await page.evaluate(() => ({ player: { ...document.querySelector('#world').contentWindow.ugnCity.state.player }, traffic: document.querySelector('#world').contentWindow.ugnCity.traffic.map(v => ({ x: v.x, z: v.z })) }));
  await page.waitForTimeout(500);
  assert.equal((await state(page)).active.elapsed, paused.active.elapsed);
  assert.deepEqual(await page.evaluate(() => ({ player: { ...document.querySelector('#world').contentWindow.ugnCity.state.player }, traffic: document.querySelector('#world').contentWindow.ugnCity.traffic.map(v => ({ x: v.x, z: v.z })) })), frozenWorld);
  evidence.checks.push('real walk to Bun Borough, keyboard prepare/serve for three orders, early wage rejection, pause freezes world and shift');

  await menuTab(page, 'Saves');
  await page.getByRole('button', { name: 'Save Ironhaven', exact: true }).click();
  await page.waitForFunction(async () => (await ugnIronhaven.saves.load()).ok);
  const saved = await page.evaluate(async () => (await ugnIronhaven.saves.load()).value);
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Continue Ironhaven', exact: true }).click();
  await page.waitForFunction(() => !ugnIronhaven.game.state.paused);
  current = await state(page);
  assert.equal(current.cashCents, saved.cashCents);
  assert.deepEqual(current.inventory, saved.inventory);
  assert.equal(current.active.id, 'job-01');
  assert.equal(current.active.orders, 3);
  assert(current.active.elapsed >= saved.active.elapsed && current.active.elapsed < saved.active.elapsed + 2);
  await screenshot(page, 'restored-hud');
  evidence.checks.push('transactional UI save and page reload retain mission, rental, purchase and active shift without offline accrual');

  // Freeze the world while exercising real IndexedDB corruption and aborted
  // transactions, so incidental simulation time cannot affect assertions.
  await page.keyboard.press('Escape');
  evidence.persistence = await page.evaluate(async () => {
    const { saves, game } = ugnIronhaven, original = game.serialize(), checks = [];
    const check = (value, message) => { if (!value) throw new Error(message); };
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('ugn-ironhaven', 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    async function mutate(id, fn, abort = false) {
      return new Promise((resolve, reject) => { const tx = db.transaction('slots', 'readwrite'), store = tx.objectStore('slots'), request = store.get(id); request.onsuccess = () => { const record = request.result; fn(record); store.put(record); if (abort) tx.abort(); }; tx.oncomplete = resolve; tx.onabort = () => abort ? resolve() : reject(tx.error ?? new Error('Unexpected transaction abort')); tx.onerror = () => { if (!abort) reject(tx.error); }; });
    }
    check((await saves.save(original, 'backup-test')).ok, 'initial backup save');
    const changed = structuredClone(original); changed.cashCents += 100;
    check((await saves.save(changed, 'backup-test')).ok, 'second backup save');
    await mutate('backup-test', r => r.state.cashCents = -1);
    const recovered = await saves.load('backup-test');
    check(recovered.ok && recovered.recovered && recovered.value.cashCents === original.cashCents, 'corrupt primary recovers backup'); checks.push('corrupt primary backup recovery');
    check((await saves.save(original, 'aborted-test')).ok, 'interrupted save fixture');
    await mutate('aborted-test', r => r.state.cashCents = 1, true);
    check((await saves.load('aborted-test')).value.cashCents === original.cashCents, 'aborted transaction retains original'); checks.push('interrupted transaction retains prior state');
    check((await saves.save(original, 'future-test')).ok, 'future save fixture');
    await mutate('future-test', r => r.schemaVersion = 999);
    check(!(await saves.load('future-test')).ok, 'future version rejected');
    check(!(await saves.save(original, 'future-test')).ok, 'future version protected from overwrite'); checks.push('future schema retained and rejected');
    for (const field of ['schemaVersion', 'contentVersion']) {
      const id = `future-state-${field}`;
      check((await saves.save(original, id)).ok, 'nested future fixture');
      await mutate(id, r => r.state[field] = field === 'schemaVersion' ? 999 : '999');
      check(!(await saves.load(id)).ok, 'nested future version rejected');
      check(!(await saves.save(original, id)).ok, 'nested future version protected from overwrite');
      check((await saves.record(id)).state[field] === (field === 'schemaVersion' ? 999 : '999'), 'nested future state retained');
    }
    checks.push('nested schema and content versions protected');
    check(localStorage.getItem('ugn-save') === localStorage.getItem('ironhaven-browser-original-save'), 'embedded renderer retains existing Original City save');
    localStorage.setItem('ugn-save', JSON.stringify({ version: 1, money: 123, player: { x: 0, z: 0, yaw: 0 } }));
    const legacyRaw = localStorage.getItem('ugn-save');
    const priorMigration = await saves.load('legacy-original');
    if (priorMigration.ok) {
      check((await saves.migrateLegacy()).ok, 'existing legacy migration');
      check((await saves.load('legacy-original')).value.cashCents === priorMigration.value.cashCents, 'existing legacy slot is not overwritten');
      // This is a fresh browser test context. Remove only its migration fixture
      // to exercise a new conversion as well as protection of an existing slot.
      await new Promise((resolve, reject) => { const tx = db.transaction('slots', 'readwrite'); tx.objectStore('slots').delete('legacy-original'); tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error); });
    }
    check((await saves.migrateLegacy()).ok, 'legacy migration');
    const migrated = await saves.load('legacy-original');
    check(migrated.ok && migrated.value.cashCents === 12300 && localStorage.getItem('ugn-save') === legacyRaw, 'legacy dollar conversion and original retained'); checks.push('legacy migration retains source and converts cents');
    check(!(await saves.save({ ...original, cashCents: -1 }, 'continue')).ok, 'invalid save rejected');
    check((await saves.load()).value.cashCents === original.cashCents, 'invalid save leaves continue intact'); checks.push('invalid save preserves continue');
    db.close(); return checks;
  });
  await resume(page);

  if (fullShift) {
    const began = Date.now();
    while ((await state(page)).active.elapsed < 720) {
      const active = (await state(page)).active;
      assert(Date.now() - began < 20 * 60 * 1000, 'A 12-minute active shift must finish within the 20-minute browser test deadline.');
      assert.equal((await state(page)).paused, false, 'Unexpected pauses must not leave the full-shift test waiting indefinitely.');
      console.log(`Ironhaven real shift: ${active.elapsed.toFixed(1)}/720 active seconds; ${((Date.now() - began) / 1000).toFixed(0)}s since reload.`);
      await writeFile('artifacts/ironhaven/progress.json', JSON.stringify({ activeSeconds: active.elapsed, requiredSeconds: 720, checkedAt: new Date().toISOString() }, null, 2));
      await page.waitForFunction(() => ugnIronhaven.game.state.active.elapsed >= 720, null, { timeout: 45000 }).catch(error => { if (error.name !== 'TimeoutError') throw error; });
      assert.deepEqual(errors, []);
    }
    const cashBeforeWages = (await state(page)).cashCents;
    await menuTab(page, 'Work');
    await page.getByRole('button', { name: 'Claim wages', exact: true }).click();
    current = await state(page);
    const wages = await page.evaluate(() => { const job = ugnIronhaven.content.data.economy.jobs.find(j => j.id === 'job-01'), tax = Math.floor(job.base_reward_cents * ugnIronhaven.content.data.economy.policy.taxes.job_withholding_bps / 10000); return { net: job.base_reward_cents - tax, tax }; });
    assert.equal(current.cashCents, cashBeforeWages + wages.net);
    assert.equal(current.ledger[0].taxCents, wages.tax);
    assert.equal(current.completedShifts['job-01'], 1);
    assert.equal(await page.evaluate(() => ugnIronhaven.game.act('job.claim').ok), false);
    await screenshot(page, 'verified-full-shift-wages');
    evidence.fullShiftResult = { activeSeconds: 720, orders: 3, netCents: wages.net, withholdingCents: wages.tax, paidOnce: true };
    evidence.checks.push('canonical 720-second real active shift, actual UI wage payout with withholding, idempotent claim');
    await resume(page);
  } else {
    assert.equal(await page.evaluate(() => ugnIronhaven.game.act('job.abandon').ok), true);
    evidence.checks.push('full 720-second browser wage check requires --full-shift; deterministic completion is covered separately');
  }

  // Explicit fixture placement only for independent sedan coverage. Mission,
  // purchase and job sites above were all reached by actual keyboard travel.
  await fixturePosition(page, { x: 0, y: 0, z: 0 });
  await page.keyboard.press('e');
  await page.waitForFunction(() => document.querySelector('#world').contentWindow.ugnCity.state.driving);
  const carBefore = await page.evaluate(() => ({ ...document.querySelector('#world').contentWindow.ugnCity.state.car }));
  await page.keyboard.down('w');
  await page.waitForFunction(before => { const state = document.querySelector('#world').contentWindow.ugnCity.state; return state.speed > 3 && state.car.z > before.z + 1; }, carBefore);
  await page.keyboard.up('w');
  await screenshot(page, 'driving');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => Math.abs(document.querySelector('#world').contentWindow.ugnCity.state.speed) < .5);
  await page.keyboard.up('Space');
  await page.keyboard.press('e');
  await page.waitForFunction(() => !document.querySelector('#world').contentWindow.ugnCity.state.driving);
  evidence.checks.push('existing sedan entry, physical displacement, speed HUD, braking and exit');
  evidence.renderer = await page.evaluate(() => {
    const host = document.querySelector('#world').contentWindow.ugnCity;
    return { gpu: host.gpuName, softwareRenderer: host.softwareRenderer, preset: host.settings.preset,
      rollingFrameMs: host.metrics.frameMs, rollingFps: host.metrics.fps, drawCalls: host.metrics.drawCalls,
      viewport: { width: innerWidth, height: innerHeight }, userAgent: navigator.userAgent,
      context: 'Local headless Chromium desktop development sample; rolling metrics include scene compilation and pause/resume. Not a hardware benchmark or 60 FPS claim.' };
  });
  await page.keyboard.press('ArrowUp');
  await screenshot(page, 'phone');
  assert.equal(await page.getByRole('heading', { name: 'Ironhaven phone', exact: true }).isVisible(), true);
  await page.close();

  const mobile = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  observe(mobile, 'mobile');
  await mobile.goto(`${server.url}ironhaven/`);
  await ready(mobile);
  await mobile.getByRole('button', { name: 'Start Brickhaven', exact: true }).tap();
  const mobileStart = (await state(mobile)).position;
  const box = await mobile.getByRole('button', { name: 'Forward', exact: true }).boundingBox();
  const cdp = await mobile.context().newCDPSession(mobile);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
  await mobile.waitForFunction(position => ugnIronhaven.game.state.position.z > position.z + .3, mobileStart);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await mobile.waitForTimeout(150);
  const stopped = (await state(mobile)).position;
  await mobile.waitForTimeout(300);
  assert.deepEqual((await state(mobile)).position, stopped);
  await screenshot(mobile, 'mobile-gameplay');
  await mobile.locator('#touch').getByRole('button', { name: 'Phone', exact: true }).tap();
  await screenshot(mobile, 'mobile-phone');
  assert.equal(await mobile.getByRole('heading', { name: 'Ironhaven phone', exact: true }).isVisible(), true);
  evidence.checks.push('mobile held movement, pointer cancellation stops movement, touch phone');
  assert.deepEqual(errors, []);
  evidence.completedAt = new Date().toISOString();
  await writeFile('artifacts/ironhaven/results.json', JSON.stringify(evidence, null, 2));
  console.log(`PASS Ironhaven Chromium: ${evidence.checks.join('; ')}`);
} catch (error) {
  evidence.failure = error.stack;
  for (const [index, page] of (browser?.contexts().flatMap(context => context.pages()) ?? []).entries()) {
    await screenshot(page, `failure-${index}`).catch(() => {});
    evidence[`page${index}`] = await page.evaluate(() => document.body.innerText).catch(() => null);
  }
  await writeFile('artifacts/ironhaven/results.json', JSON.stringify(evidence, null, 2));
  throw error;
} finally {
  await browser?.close();
  await server.close();
}

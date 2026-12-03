import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createIronhaven, initialIronhavenState, validateIronhavenState } from '../web/ironhaven/runtime.mjs';
import { WORLD_BINDINGS } from '../web/ironhaven/world-bindings.mjs';
import { blocked } from '../web/original/city.mjs';

const data = {};
for (const name of ['vehicles', 'brands', 'campaign', 'characters', 'properties', 'economy', 'radio', 'public_services', 'phone', 'city']) data[name] = JSON.parse(await readFile(new URL(`../content/ironhaven/data/${name}.json`, import.meta.url), 'utf8'));
const content = { data };
function fixture(saved) {
  let position = { x: 0, y: 0, z: 0 }, paused = false, vehicle = null;
  const adapter = { version: 1, has: name => ['snapshot', 'pause', 'controls', 'restorePlayer'].includes(name),
    snapshot: () => ({ ok: true, value: { position, heading: 0, paused, vehicle, nearbyVehicles: [{ id: 'original-sedan', x: 3, y: 0, z: 0 }] } }),
    request(name, p) { if (name === 'pause') { paused = p.paused; return { ok: true }; } return { ok: false }; },
    interact() { vehicle = vehicle ? null : { id: 'original-sedan' }; return { ok: true }; } };
  const game = createIronhaven({ content, adapter, state: saved });
  return { game, adapter, at(name) { position = { ...WORLD_BINDINGS.locations[name] }; game.tick(0); },
    drive() { vehicle = { id: 'original-sedan' }; }, exit() { vehicle = null; },
    finishArrival() { assert(game.act('mission.start', { id: 'm001' }).ok); this.at('mara'); assert(game.state.completedMissions.includes('m001')); } };
}

test('world bindings are derived from actual accessible licensed module footprints and retain no routing claims', () => {
  for (const p of Object.values(WORLD_BINDINGS.locations)) { assert.equal(blocked(p.x, p.z, .6), false); assert.equal(p.graphNodeId, null); }
  assert.equal(WORLD_BINDINGS.graph, null);
  assert.equal(WORLD_BINDINGS.locations.bunBorough.district, 'Capital Square');
  assert.equal(WORLD_BINDINGS.vehicles['bravern-marshal'].useCatalogPhysics, false);
});

test('canonical first mission unlocks starter rental and grants integer reward exactly once after real reach', () => {
  const f = fixture(), { game } = f;
  assert.equal(game.state.cashCents, data.economy.policy.starting_cash_cents);
  assert(game.act('mission.start', { id: 'm001' }).ok);
  game.tick(.5); assert.equal(game.state.completedMissions.length, 0);
  assert.equal(game.act('contact.talk', { id: 'mara-voss' }).ok, false);
  f.at('mara');
  assert.equal(game.state.cashCents, data.economy.policy.starting_cash_cents + data.campaign.missions[0].reward_cents);
  assert.deepEqual(game.state.rental, { propertyId: 'brickhaven-starter-flat', tenure: 'starter_rental' });
  const paid = game.state.cashCents;
  assert.equal(game.act('mission.start', { id: 'm001' }).ok, false);
  assert.equal(game.act('mission.interact').ok, false);
  for (let i = 0; i < 10; i++) game.tick(.1);
  assert.equal(game.state.cashCents, paid);
  assert(game.act('contact.talk', { id: 'mara-voss' }).ok);
  assert(game.act('home.rest').ok);
  assert.equal(game.act('home.enter').code, 'unavailable');
});

test('product purchases commit balances, stacks and receipts atomically and reject replay/distant/insufficient-funds commands', () => {
  const f = fixture(), { game } = f, product = data.brands.brands.find(b => b.id === 'flame-regent').products[0];
  const payload = { brandId: 'flame-regent', productId: product.id, requestId: 'order:1' };
  assert.equal(game.act('purchase', payload).ok, false);
  f.at('flameRegent');
  assert(game.act('purchase', payload).ok);
  assert.equal(game.state.cashCents, data.economy.policy.starting_cash_cents - product.price_cents);
  const state = game.serialize();
  assert.equal(game.act('purchase', payload).ok, false); assert.deepEqual(game.serialize(), state);
  const poor = fixture({ ...initialIronhavenState(content), cashCents: 1 }); poor.at('flameRegent');
  const before = poor.game.serialize(); assert.equal(poor.game.act('purchase', payload).ok, false); assert.deepEqual(poor.game.serialize(), before);
  assert.equal(game.act('purchase', { ...payload, productId: '__proto__' }).ok, false);
});

test('canonical job requires unlock, physical counter, prepare/serve protocol, all 720 active seconds, 8% tax and one payout', () => {
  const f = fixture(), { game } = f;
  assert.equal(game.act('job.start', { id: 'job-01' }).ok, false);
  f.finishArrival();
  assert.equal(game.act('job.start', { id: 'job-01' }).ok, false);
  f.at('bunBorough'); assert(game.act('job.start', { id: 'job-01' }).ok);
  assert.equal(game.act('job.serve', { requestId: 'serve:0' }).ok, false);
  for (let i = 0; i < 3; i++) {
    assert(game.act('job.prepare', { requestId: `prepare:${i}` }).ok);
    assert.equal(game.act('job.prepare', { requestId: `prepare:${i}` }).ok, false);
    assert(game.act('job.serve', { requestId: `serve:${i}` }).ok);
  }
  assert.equal(game.act('job.claim').ok, false);
  assert(game.act('pause', { paused: true }).ok); game.tick(1); assert.equal(game.state.active.elapsed, 0);
  assert.equal(game.act('job.prepare', { requestId: 'paused' }).ok, false);
  assert(game.act('pause', { paused: false }).ok);
  f.at('mara'); game.tick(1); assert.equal(game.state.active.elapsed, 0);
  f.at('bunBorough'); f.drive(); game.tick(1); assert.equal(game.state.active.elapsed, 0); f.exit();
  assert.equal(game.tick(720).ok, false, 'a single unbounded UI delta cannot skip the shift');
  for (let i = 0; i < 719; i++) assert(game.tick(1).ok);
  assert.equal(game.act('job.claim').ok, false);
  game.tick(1);
  const before = game.state.cashCents; assert(game.act('job.claim').ok);
  const job = data.economy.jobs.find(j => j.id === 'job-01');
  const tax = Math.floor(job.base_reward_cents * data.economy.policy.taxes.job_withholding_bps / 10000);
  assert.equal(game.state.cashCents, before + job.base_reward_cents - tax);
  assert.equal(game.state.ledger[0].taxCents, tax);
  assert.equal(game.state.completedShifts['job-01'], 1);
  const paid = game.serialize(); assert.equal(game.act('job.claim').ok, false); assert.deepEqual(game.serialize(), paid);
});

test('saved ongoing shifts retain exact remaining time, orders and run receipts without offline accrual', () => {
  const f = fixture(); f.finishArrival(); f.at('bunBorough'); f.game.act('job.start', { id: 'job-01' });
  f.game.act('job.prepare', { requestId: 'prep' }); f.game.act('job.serve', { requestId: 'serve' });
  for (let i = 0; i < 50; i++) f.game.tick(1);
  const saved = f.game.serialize(), loaded = fixture(saved);
  assert.equal(loaded.game.state.active.elapsed, 50); assert.equal(loaded.game.state.active.orders, 1);
  assert.equal(loaded.game.act('job.claim').ok, false);
  assert.deepEqual(validateIronhavenState(saved, content), saved);
  for (const mutate of [s => s.cashCents = -1, s => s.cashCents = 1.5, s => s.schemaVersion = 99,
    s => s.active.elapsed = 721, s => s.active.id = 'job-25', s => s.receipts.push(s.receipts[0]),
    s => s.inventory.push({ brandId: 'flame-regent', productId: 'missing', quantity: 1 }), s => s.rental.propertyId = 'unknown']) {
    const corrupted = structuredClone(saved); mutate(corrupted); assert.throws(() => validateIronhavenState(corrupted, content));
  }
});

test('missing interior, audio, specialized models, graph routes and later objectives are explicitly capability gated', () => {
  const { game } = fixture();
  for (const [database, collection, id, reason] of [
    ['campaign', 'missions', 'm002', /interior/], ['campaign', 'missions', 'm003', /unbound/],
    ['economy', 'jobs', 'job-24', /Specialized/], ['radio', 'stations', 'radio-01', /recording/],
    ['public_services', 'transit_routes', 'hmt-bus-1', /graph/], ['vehicles', 'vehicles', 'bravern-riot', /unassigned/]
  ]) { const gate = game.availability(database, collection, id); assert.equal(gate.available, false); assert.match(gate.reasons.join(' '), reason); }
  assert(game.act('radio.select', { id: 'radio-01' }).ok); assert.equal(game.state.stationId, 'radio-01');
  assert.equal(game.act('radio.play', { id: 'radio-01' }).ok, false);
  for (const id of ['contacts', 'maps', 'missions', 'jobs', 'wallet']) assert(game.act('phone.action', { id }).ok);
  for (const id of ['bank', 'motors', 'homes', 'transit', 'connect', 'clock']) assert.equal(game.act('phone.action', { id }).code, 'unavailable');
});

test('live sedan demonstrator interaction uses adapter and driving saves reject unsupported vehicle restoration', () => {
  const f = fixture(); assert(f.game.act('vehicle.interact').ok);
  assert.throws(() => f.game.serialize(), /exit the vehicle/);
  f.exit(); assert.doesNotThrow(() => f.game.serialize());
  f.at('mara'); assert.equal(f.game.act('vehicle.interact').ok, false);
});

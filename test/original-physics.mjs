import assert from 'node:assert/strict';
import { blocked, move, step, toggle } from '../web/original/city.mjs';

const state = () => ({ player: { x: 0, z: 0, yaw: 0, y: 0, vy: 0 }, car: { x: 3, z: 0, yaw: 0 }, speed: 0, steer: 0, orbit: 0, driving: false, stamina: 100 });
const advance = (s, keys, seconds, wet = false) => { for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += .02) step(s, keys, .02, wet); };

// A long movement must stop before the facade instead of tunnelling through it.
const pedestrian = { x: 0, z: 20 };
move(pedestrian, 50, 0, .4);
assert(pedestrian.x > 0 && pedestrian.x < 8 && !blocked(pedestrian.x, pedestrian.z, .4));
const boundary = { x: 0, z: 0 };
move(boundary, 500, 0, .4);
assert(boundary.x <= 95.6 && !blocked(boundary.x, boundary.z, .4));

const s = state();
s.player.x = -20;
toggle(s); assert.equal(s.driving, false, 'Entering a distant car must be rejected.');
s.player.x = 0;
toggle(s); assert.equal(s.driving, true);
advance(s, new Set(['w']), .6);
assert(s.speed > 2 && s.car.z > .5, 'Throttle must produce speed and displacement.');
toggle(s); assert.equal(s.driving, true, 'Exiting a moving car must be rejected.');
advance(s, new Set([' ']), 1);
assert(Math.abs(s.speed) < .1);
toggle(s); assert.equal(s.driving, false);
assert(!blocked(s.player.x, s.player.z), 'Vehicle exit must place the character outside walls.');

const dry = state(), wet = state();
for (const sample of [dry, wet]) { sample.driving = true; sample.speed = 12; }
advance(dry, new Set([' ']), .3);
advance(wet, new Set([' ']), .3, true);
assert(dry.speed >= 0 && wet.speed > dry.speed, 'Wet-road braking must take longer.');

const walker = state();
step(walker, new Set([' ']), .02);
assert(walker.player.y > 0, 'Jump must leave the ground.');
advance(walker, new Set(), 2);
assert.equal(walker.player.y, 0); assert.equal(walker.player.vy, 0);
advance(walker, new Set(['w', 'shift']), .5);
assert(walker.stamina < 100, 'Sprinting must consume stamina.');
const recovering = walker.stamina;
advance(walker, new Set(), .5);
assert(walker.stamina > recovering);

console.log('PASS original city collision boundaries, interaction safety, braking, jump and stamina.');

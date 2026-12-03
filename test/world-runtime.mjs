import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Scene, Texture } from 'three';
import { createNYCWorld } from '../web/original/nyc/index.mjs';

const scene = new Scene(), requested = [];
const fetcher = async input => {
  const url = new URL(String(input)), path = url.pathname.replace('/world/', 'assets/world/'); requested.push(path);
  try { return new Response(await fs.readFile(path)); } catch { return new Response('missing', { status: 404 }); }
};
const world = await createNYCWorld(scene, { texture: async () => new Texture() }, { workers: 0, manifestUrl: 'http://localhost/world/manifest.json', fetcher });
const snapshot = world.snapshot(), spawn = world.getSpawn();
assert.ok(snapshot.residentTiles >= 9); assert.ok(snapshot.residentBuildings > 100); assert.ok(snapshot.directedRoadEdges > 50);
assert.equal(snapshot.geometryWorkers, 0); assert.equal(snapshot.coverage.boundaryBoroughs, 5); assert.equal(snapshot.coverage.generatedBoroughs, 1);
assert.equal(world.blocked(spawn.player.x, spawn.player.z), false); assert.equal(world.blocked(spawn.car.x, spawn.car.z, 1.1), false);
assert.ok(Math.hypot(spawn.player.x - spawn.car.x, spawn.player.z - spawn.car.z) < 4.5, 'Initial car must remain reachable from safe sidewalk spawn.');
assert.ok(world.groundHeight(spawn.player.x, spawn.player.z) > 0); assert.equal(world.groundHeight(20000, 20000), null);
assert.equal(world.blocked(20000, 20000), true); assert.ok(world.collisionMeshes.length > 0);
assert.ok(world.boroughMap.boroughs.length === 5); assert.equal(world.boroughMap.contains(world.initialSpawn), true);
const valid = await world.teleport({ longitude: world.initialSpawn.longitude, latitude: world.initialSpawn.latitude }); assert.equal(valid.ok, true);
assert.equal((await world.teleport({ longitude: -73.9857, latitude: 40.7484 })).code, 'unavailable-coverage');
assert.equal((await world.teleport({ longitude: 200, latitude: 100 })).code, 'invalid-coordinate');
const residentBuilding = [...world.collisionMeshes][0].userData.featureRanges[0]; assert.equal(residentBuilding.estimatedFacade, true);
let population = 0;
for (let i = 0; i < 16; i++) { const p = world.stepPopulation({}, .016, i, i % 2 ? 'pedestrian' : 'vehicle'); if (p) { assert.ok(Number.isFinite(p.y)); population++; } }
assert.ok(population > 10);
const before = world.snapshot().residentBytes; assert.ok(before > 0);
world.dispose(); assert.equal(scene.children.length, 0); assert.equal(world.collisionMeshes.length, 0); assert.equal(world.snapshot().residentBytes, 0);
assert.ok(!requested.some(path => path.includes('world/world/')), 'Manifest directory resolution must never duplicate world/.');
console.log(`World runtime: ${snapshot.residentTiles} verified tiles, ${snapshot.residentBuildings} buildings, safe spawn/teleport/population and complete resource disposal passed.`);

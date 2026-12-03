import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Scene, Texture } from 'three';
import { createNYCWorld } from '../web/original/nyc/index.mjs';
import { projectedToWorld } from '../web/original/nyc/coordinates.mjs';
import { pointInPolygon } from '../web/original/nyc/navigation.mjs';

const scene = new Scene(), requested = []; let failTileId = null;
const fetcher = async input => {
  const url = new URL(String(input)), path = url.pathname.replace('/world/', 'assets/world/'); requested.push(path);
  if (failTileId && path.includes(`/${failTileId}.json`)) return new Response('intentional fetch failure', { status: 404 });
  try { return new Response(await fs.readFile(path)); } catch { return new Response('missing', { status: 404 }); }
};
const world = await createNYCWorld(scene, { texture: async () => new Texture() }, { workers: 0, manifestUrl: 'http://localhost/world/manifest.json', fetcher });
const snapshot = world.snapshot(), spawn = world.getSpawn();
assert.ok(snapshot.residentTiles >= 9); assert.ok(snapshot.residentBuildings > 100); assert.ok(snapshot.directedRoadEdges > 50);
assert.equal(snapshot.geometryWorkers, 0); assert.equal(snapshot.coverage.boundaryBoroughs, 5); assert.equal(snapshot.coverage.generatedBoroughs, 1);
assert.equal(world.blocked(spawn.player.x, spawn.player.z), false); assert.equal(world.blocked(spawn.car.x, spawn.car.z, 1.1), false);
assert.ok(Math.hypot(spawn.player.x - spawn.car.x, spawn.player.z - spawn.car.z) < 4.5, 'Initial car must remain reachable from safe sidewalk spawn.');
if (world.surfaceCoverageAt(spawn.player).sidewalk) assert.equal(world.surfaceAt(spawn.player)?.kind, 'sidewalk', 'Initial player prefers the mapped supported sidewalk.');
if (world.surfaceCoverageAt(spawn.car).roadbed) assert.equal(world.surfaceAt(spawn.car)?.kind, 'roadbed', 'Initial car stays on a mapped supported roadbed.');
assert.ok(world.groundHeight(spawn.player.x, spawn.player.z) > 0); assert.equal(world.groundHeight(20000, 20000), null);
assert.equal(world.blocked(20000, 20000), true); assert.ok(world.collisionMeshes.length > 0);
assert.ok(world.boroughMap.boroughs.length === 5); assert.equal(world.boroughMap.contains(world.initialSpawn), true);
const valid = await world.teleport({ longitude: world.initialSpawn.longitude, latitude: world.initialSpawn.latitude }); assert.equal(valid.ok, true);
assert.equal((await world.teleport({ longitude: -73.9857, latitude: 40.7484 })).code, 'unavailable-coverage');
assert.equal((await world.teleport({ longitude: 200, latitude: 100 })).code, 'invalid-coordinate');
// Use an actual distant source building so the rejected trial load must evict
// and then restore the current terrain tile, rather than a mocked collision.
let blockedDestination = null;
for (const metadata of world.manifest.tiles) {
  if (Math.hypot((metadata.bounds[0] + metadata.bounds[2]) / 2 - world.initialSpawn.x, (metadata.bounds[1] + metadata.bounds[3]) / 2 - world.initialSpawn.z) < 600) continue;
  const tile = JSON.parse(await fs.readFile(`assets/world/${metadata.url}`));
  for (const building of tile.buildings) {
    const rings = building.polygon.map(ring => ring.map(([easting, northing]) => projectedToWorld({ easting, northing }, world.manifest.origin))), outer = rings[0];
    const minX = Math.min(...outer.map(p => p.x)), maxX = Math.max(...outer.map(p => p.x)), minZ = Math.min(...outer.map(p => p.z)), maxZ = Math.max(...outer.map(p => p.z));
    for (let x = minX + .5; x < maxX; x += 2) for (let z = minZ + .5; z < maxZ; z += 2) if (!blockedDestination && pointInPolygon({ x, z }, rings)) blockedDestination = { position: { x, z }, tileId: metadata.id };
    if (blockedDestination) break;
  }
  if (blockedDestination) break;
}
assert.ok(blockedDestination, 'Pilot must contain a distant source building for residency failure checks.');
const sourceGround = world.groundHeight(world.initialSpawn.x, world.initialSpawn.z), sourceTile = world.inspectAt(world.initialSpawn).tile.id;
const sourceRequestsBefore = requested.filter(path => path.includes(`/${sourceTile}.json`)).length;
assert.equal((await world.teleport(world.worldToGeographic(blockedDestination.position))).code, 'blocked');
assert.equal(world.groundHeight(world.initialSpawn.x, world.initialSpawn.z), sourceGround);
assert.equal(world.blocked(world.initialSpawn.x, world.initialSpawn.z), false);
assert.ok(requested.filter(path => path.includes(`/${sourceTile}.json`)).length > sourceRequestsBefore, 'Rejected distant teleport must reload the source terrain after actual eviction.');
failTileId = blockedDestination.tileId;
assert.equal((await world.teleport(world.worldToGeographic(blockedDestination.position))).code, 'tile-error');
assert.equal(world.groundHeight(world.initialSpawn.x, world.initialSpawn.z), sourceGround);
assert.equal(world.blocked(world.initialSpawn.x, world.initialSpawn.z), false); failTileId = null;
const residentBuilding = [...world.collisionMeshes][0].userData.featureRanges[0]; assert.equal(residentBuilding.estimatedFacade, true);
let population = 0;
for (let i = 0; i < 16; i++) { const p = world.stepPopulation({}, .016, i, i % 2 ? 'pedestrian' : 'vehicle'); if (p) { assert.ok(Number.isFinite(p.y)); if (i % 2 && world.surfaceCoverageAt(p).sidewalk) { assert.equal(world.surfaceAt(p)?.kind, 'sidewalk'); assert.equal(world.surfaceAt(p)?.pedestrianAccessVerified, false); } population++; } }
assert.ok(population > 10);
const before = world.snapshot().residentBytes; assert.ok(before > 0);
world.dispose(); assert.equal(scene.children.length, 0); assert.equal(world.collisionMeshes.length, 0); assert.equal(world.snapshot().residentBytes, 0);
assert.ok(!requested.some(path => path.includes('world/world/')), 'Manifest directory resolution must never duplicate world/.');
console.log(`World runtime: ${snapshot.residentTiles} verified tiles, ${snapshot.residentBuildings} buildings, safe spawn/teleport/population and complete resource disposal passed.`);

import assert from 'node:assert/strict';
import { wgs84ToUtm18, utm18ToWgs84, FloatingOrigin, projectedToWorld, worldToProjected } from '../web/original/nyc/coordinates.mjs';
import { CollisionRegistry, RoadNetwork, pointInPolygon } from '../web/original/nyc/navigation.mjs';
import { compileTile, sampleTerrain } from '../web/original/nyc/geometry-data.mjs';
import { ShapeUtils, Vector2 } from 'three';

// Independent ArcGIS GeometryServer EPSG:4326 -> EPSG:32618 controls.
const controls = [
  [-73.9857, 40.7484, 585628.40908778354, 4511322.4474961348],
  [-74.0114, 40.7075, 583509.86981910153, 4506757.5164117049],
  [-74.2, 40.55, 567737.0772443451, 4489112.1924483106]
];
for (const [longitude, latitude, easting, northing] of controls) {
  const p = wgs84ToUtm18(longitude, latitude);
  assert.ok(Math.hypot(p.easting - easting, p.northing - northing) < .001, 'Forward projection must agree within 1 mm.');
  const inverse = utm18ToWgs84(easting, northing);
  assert.ok(Math.abs(inverse.longitude - longitude) < 1e-8 && Math.abs(inverse.latitude - latitude) < 1e-8);
}
assert.throws(() => wgs84ToUtm18(0, 40), RangeError);
const origin = { easting: 583509.869819, northing: 4506757.51656, elevation: 0 };
const global = { x: 17563.87282918, y: 13.337, z: -22497.7132931 };
const restored = projectedToWorld(worldToProjected(global, origin), origin);
assert.ok(Math.hypot(restored.x - global.x, restored.y - global.y, restored.z - global.z) < 1e-8, 'Double world/projected conversion stays below 10 nanometres.');
const floating = new FloatingOrigin(), previous = floating.toRender(global), rebase = floating.update(global);
assert.ok(rebase && Math.hypot(...[floating.toRender(global).x, floating.toRender(global).z]) < 182);
assert.deepEqual(floating.fromRender(floating.toRender(global)), global);
assert.equal(previous.x + rebase.delta.x, floating.toRender(global).x);
assert.equal(previous.z + rebase.delta.z, floating.toRender(global).z);
assert.equal(floating.update(global), null);

const polygon = [[[0, 0], [20, 0], [20, -20], [0, -20], [0, 0]], [[5, -5], [5, -15], [15, -15], [15, -5], [5, -5]]];
const zero = { easting: 0, northing: 0, elevation: 0 }, tile = { id: 'test', origin: [0, 0], buildings: [{ id: 'source:0', sourceId: 'source', polygon, height: 12, groundElevation: 3, tier: 'C' }], roads: [] };
const registry = new CollisionRegistry(zero); registry.addTile(tile);
assert.ok(registry.hit({ x: 2, z: 2 })); assert.equal(registry.hit({ x: 10, z: 10 }), null, 'Building courtyards remain holes.');
assert.ok(registry.hit({ x: 20.2, z: 2 }, .4), 'Collision radius must reach real polygon walls.');
assert.equal(pointInPolygon({ x: 10, z: 10 }, registry.features.get('source:0').rings), false);
registry.removeTile(tile.id); assert.equal(registry.features.size, 0); assert.equal(registry.cells.size, 0);
const compiled = compileTile(tile, zero, (outer, holes) => ShapeUtils.triangulateShape(outer.map(p => new Vector2(...p)), holes.map(ring => ring.map(p => new Vector2(...p)))));
const roof = compiled.meshes.roof; let roofArea = 0;
for (let i = 0; i < roof.indices.length; i += 3) {
  const points = [...roof.indices.slice(i, i + 3)].map(j => [...roof.positions.slice(j * 3, j * 3 + 3)]);
  roofArea += Math.abs((points[1][0] - points[0][0]) * (points[2][2] - points[0][2]) - (points[2][0] - points[0][0]) * (points[1][2] - points[0][2])) / 2;
}
assert.equal(roofArea, 300, 'Roof triangulation must preserve the actual 100 m² courtyard.');
const terrain = { columns: 2, rows: 2, spacing: 32, origin: [0, 32], heights: [0, 2, 4, 8], landMask: [true, true, false, true] };
assert.equal(sampleTerrain(terrain, 24, 24), 3); assert.equal(sampleTerrain(terrain, 8, 8), null); assert.equal(sampleTerrain(terrain, 40, 24), null);

const network = new RoadNetwork(zero);
network.addTile({ id: 'roads', roads: [
  { id: 'one', points: [[0, 0, 3], [0, -100, 3]], drivable: true, oneway: 'FT', fromNode: 'A', toNode: 'B', width: 8 },
  { id: 'grade-separated', points: [[0, -100, 12], [100, -100, 12]], drivable: false, oneway: 'TW', fromNode: 'B:bridge', toNode: 'C:bridge', width: 8 }
] });
assert.equal(network.edges.size, 1); assert.equal(network.nodes.get('B').outgoing.length, 0);
const actor = network.seed(0); actor.distance = 99; network.advance(actor, .2, 20); assert.equal(actor.stopped, true); assert.equal(actor.distance, 100);
const forwardRoute = network.route({ x: 0, z: 20 }, { x: 0, z: 80 });
assert.equal(forwardRoute.ok, true); assert.equal(forwardRoute.meters, 60, 'Routes measure only the requested partial road span.');
assert.equal(forwardRoute.points[0].z, 20); assert.equal(forwardRoute.points.at(-1).z, 80);
assert.equal(network.route({ x: 0, z: 80 }, { x: 0, z: 20 }).ok, false, 'Routing must never travel backward on a one-way street.');
network.removeTile('roads'); assert.equal(network.edges.size, 0);

const surfaceTerrain = { columns: 2, rows: 2, spacing: 32, origin: [0, 32], heights: [1, 4, 8, 14], landMask: [true, true, true, true] };
const surfaces = compileTile({ id: 'cross-slope', origin: [0, 32], terrain: surfaceTerrain, roads: [{ id: 'sloping-road', drivable: true, points: [[4, 28, 1.8], [28, 4, 12]], width: 6 }], buildings: [] }, zero, () => []);
for (const [name, lift] of [['road', .055], ['sidewalk', .18]]) {
  const points = surfaces.meshes[name].positions; assert.ok(points.length > 12, `${name} must be clipped at the real DEM diagonal.`);
  for (let i = 0; i < points.length; i += 3) assert.ok(Math.abs(points[i + 1] - sampleTerrain(surfaceTerrain, points[i], 32 - points[i + 2]) - lift) < 2e-6, `${name} must retain its shallow lift across the DEM cross-slope.`);
}
console.log('World geography: independent projection controls, floating origin, polygon holes, DEM masking, and grade/one-way navigation passed.');

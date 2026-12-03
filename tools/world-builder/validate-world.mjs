import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { wgs84ToUtm18, utm18ToWgs84, projectedToWorld, worldToProjected } from '../../web/original/nyc/coordinates.mjs';
import { bounds, pointInPolygon, polygonArea, round, validateRing } from './geometry.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), location = args.indexOf('--world');
const directory = resolve(root, location < 0 ? 'assets/world' : args[location + 1]);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const controls = await json(resolve(root, 'tools/world-builder/projection-controls.json'));
let maximumProjectionError = 0, maximumFootprintError = 0;
for (const point of controls.points) {
  const projected = wgs84ToUtm18(point.longitude, point.latitude);
  const error = Math.hypot(projected.easting - point.easting, projected.northing - point.northing);
  maximumProjectionError = Math.max(error, maximumProjectionError);
  assert(error < controls.toleranceMeters, 'Independent geographic control projection error exceeds 1mm.');
  const geographic = utm18ToWgs84(point.easting, point.northing);
  assert(Math.abs(geographic.longitude - point.longitude) < 1e-8 && Math.abs(geographic.latitude - point.latitude) < 1e-8, 'Inverse projection control error.');
}
const manifest = await json(resolve(directory, 'manifest.json'));
assert.equal(manifest.schemaVersion, 1); assert.equal(manifest.projection, 'EPSG:32618'); assert.equal(manifest.geographicCrs, 'EPSG:4326');
assert.equal(manifest.tileSize, 256); assert.equal(manifest.gridCoordinates, 'utm-easting-northing');
const metre = projectedToWorld({easting:manifest.origin.easting + 1,northing:manifest.origin.northing - 1,elevation:3}, manifest.origin);
assert.equal(metre.x, 1); assert.equal(metre.z, 1);
assert.deepEqual(worldToProjected(metre, manifest.origin), {easting:manifest.origin.easting + 1,northing:manifest.origin.northing - 1,elevation:3});
let totalBytes = 0;
let compressedBytes = 0;
async function asset(entry) {
  const path = resolve(directory, entry.url);
  assert(path.startsWith(directory + sep), 'Manifest asset escaped the world directory.');
  const bytes = await readFile(path); totalBytes += bytes.length;
  assert.equal(bytes.length, entry.bytes, `Byte count mismatch: ${entry.url}`);
  assert.equal(digest(bytes), entry.sha256, `SHA256 mismatch: ${entry.url}`);
  return JSON.parse(bytes);
}
const boroughs = await asset(manifest.boroughs), coverage = await asset(manifest.coverage), provenance = await asset(manifest.provenance), navigation = await asset(manifest.navigation);
assert.equal(boroughs.features.length, 5); assert.equal(boroughs.municipal.features.length, 5);
assert.deepEqual(boroughs.features.map(f => Number(f.properties.borocode)).sort(), [1,2,3,4,5]);
assert(coverage.landAreaKm2 > 775 && coverage.landAreaKm2 < 790 && coverage.municipalAreaKm2 > 1200 && coverage.municipalAreaKm2 < 1230);
assert.equal(coverage.sourceBuildingCount, coverage.generatedBuildingCount + coverage.missingBuildingCount);
if (coverage.missingBuildingCount > 0) assert(coverage.status.includes('partial'),'Incomplete source coverage must be reported.');
assert(coverage.boroughs.every(b => b.completedPlayableAreaKm2 === null));
for (const key of ['buildings','roads','land','municipal','terrain']) {
  const source = provenance.sources[key];
  assert(source?.author && source.sourceVersion && source.license && source.licenseUrl && /^[0-9a-f]{64}$/.test(source.metadataSha256), `Missing source provenance: ${key}`);
  if (key !== 'terrain') assert.equal(source.metadataLicenseId, null, 'Unspecified NYC dataset license must not be falsely relabeled.');
}
assert.equal(provenance.sources.buildings.id, '5zhs-2jue');
const landPolygons = boroughs.features.flatMap(f => f.projectedGeometry.coordinates).map(polygon => ({polygon, bounds:bounds(polygon[0])}));
const onLand = point => landPolygons.some(entry => point[0] >= entry.bounds[0] && point[0] <= entry.bounds[2] && point[1] >= entry.bounds[1] && point[1] <= entry.bounds[3] && pointInPolygon(point, entry.polygon));
const tiles = new Map(), buildings = new Set(), buildingSources = new Set(), roads = new Map();
let terrainSamples = 0, landSamples = 0, estimatedHeights = 0, measuredHeights = 0, verifiedLandSamples=0, spawnInsideBuilding=false;
const large=args.includes('--allow-large');
for (const entry of manifest.tiles) {
  assert.equal(entry.id, `${entry.x}_${entry.n}`); assert(!tiles.has(entry.id));
  const tile = await asset(entry); tiles.set(tile.id, {id:tile.id,x:tile.x,n:tile.n,origin:tile.origin,terrain:tile.terrain});
  if(entry.compressed){
    const packed=await readFile(resolve(directory,entry.compressed.url));compressedBytes+=packed.length;
    assert.equal(entry.compressed.encoding,'gzip');assert.equal(packed.length,entry.compressed.bytes);assert.equal(digest(packed),entry.compressed.sha256);
    const raw=gunzipSync(packed);assert.equal(raw.length,entry.bytes);assert.equal(digest(raw),entry.sha256,'Compressed geometry differs from canonical source tile.');
  }
  assert.deepEqual(tile.origin, [entry.x * 256,(entry.n + 1) * 256]);
  assert(Math.abs(tile.bounds[2] - tile.bounds[0] - 256) < .0011 && Math.abs(tile.bounds[3] - tile.bounds[1] - 256) < .0011);
  assert.equal(tile.buildings.length, entry.buildings); assert.equal(tile.roads.length, entry.roads);
  for (const building of tile.buildings) {
    assert(!buildings.has(building.id), `Duplicate building part ${building.id}`); buildings.add(building.id); buildingSources.add(building.sourceId);
    assert.equal(building.id.split(':')[0], building.sourceId); assert(building.properties.featureCode !== 1003);
    if(pointInPolygon([manifest.spawn.easting,manifest.spawn.northing],building.polygon))spawnInsideBuilding=true;
    assert(building.height > 0 && building.height < 1000 && Number.isFinite(building.groundElevation));
    assert(['C','D'].includes(building.tier) && building.facadeEstimated === true);
    assert.equal(building.heightEstimated, building.tier === 'D');
    if (building.tier === 'C') { assert(Math.abs(building.height - Number(building.properties.sourceHeightFeet) * .3048) <= .00051); measuredHeights++; }
    else estimatedHeights++;
    if (!building.groundElevationEstimated) assert(Math.abs(building.groundElevation - Number(building.properties.sourceGroundFeet) * .3048) <= .00051);
    assert.equal(building.polygon.length, building.geographicPolygon.length); assert(polygonArea(building.polygon) > .01);
    for (let ring = 0; ring < building.polygon.length; ring++) {
      const original = building.geographicPolygon[ring], projected = building.polygon[ring]; validateRing(original, building.id);
      assert.equal(original.length, projected.length, 'Source footprint ring vertex count changed.');
      for (let i = 0; i < original.length; i++) {
        const p = wgs84ToUtm18(...original[i]), error = Math.hypot(p.easting - projected[i][0],p.northing - projected[i][1]);
        maximumFootprintError = Math.max(maximumFootprintError,error); assert(error < .00071, 'Footprint differs beyond documented 1mm serialization.');
      }
    }
  }
  for (const road of tile.roads) {
    assert(!roads.has(road.id)); roads.set(road.id,{id:road.id,drivable:road.drivable,fromLevel:road.fromLevel,toLevel:road.toLevel,fromNode:road.fromNode,toNode:road.toNode,oneway:road.oneway});
    assert(road.sourceId && road.name && road.points.length >= 2 && road.width > 0);
    if (road.drivable) assert(road.fromLevel === 13 && road.toLevel === 13 && road.hasCompleteElevationProfile && road.verticalGeometryVerified && ['FT','TF','TW'].includes(road.oneway), 'False connection to unverified bridge/tunnel/nonvehicle source.');
    for (let i = 1; i < road.points.length; i++) assert(Math.hypot(road.points[i][0]-road.points[i-1][0],road.points[i][1]-road.points[i-1][1]) <= 16.002, 'Road elevation profile is too sparse.');
    const projectedVertices=new Set(road.points.map(point=>`${point[0]},${point[1]}`));
    for(const point of road.geographicPoints){const projected=wgs84ToUtm18(...point);assert(projectedVertices.has(`${round(projected.easting)},${round(projected.northing)}`),'Original source street vertex was lost or moved.');}
    assert.equal(road.nodeIdKind, 'derived-coordinate-and-grade');
  }
  const terrain = tile.terrain; assert.equal(terrain.rows,9); assert.equal(terrain.columns,9); assert.equal(terrain.spacing,32);
  assert.equal(terrain.heights.length,81); assert.equal(terrain.landMask.length,81);
  assert.equal(terrain.complete,terrain.heights.every(Number.isFinite)); assert(terrain.complete,'Missing terrain must be reported before this verification region ships.');
  const context=tile.terrainContext;
  if(context){
    assert.equal(context.spacing,32);assert.equal(context.rowOrder,'north-to-south');assert.equal(context.heights.length,context.rows*context.columns);assert.equal(context.landMask.length,context.heights.length);
    assert.equal(context.complete,context.heights.every(Number.isFinite));assert(context.origin.every(value=>value%32===0));
    for(let row=0;row<9;row++)for(let column=0;column<9;column++){
      const x=(tile.origin[0]+column*32-context.origin[0])/32,y=(context.origin[1]-tile.origin[1]+row*32)/32;
      if(x>=0&&y>=0&&x<context.columns&&y<context.rows){assert.equal(context.heights[y*context.columns+x],terrain.heights[row*9+column]);assert.equal(context.landMask[y*context.columns+x],terrain.landMask[row*9+column]);}
    }
  }
  for (let row = 0; row < 9; row++) for (let column = 0; column < 9; column++) {
    const index = row*9+column; terrainSamples++; if (terrain.landMask[index]) landSamples++;
    if(!large || (entry.x*97+entry.n*193+index)%257===0){assert.equal(terrain.landMask[index],onLand([tile.origin[0]+column*32,tile.origin[1]-row*32]),'Coastline mask differs from authoritative land polygons.');verifiedLandSamples++;}
  }
}
let seams = 0;
for (const tile of tiles.values()) {
  const east = tiles.get(`${tile.x+1}_${tile.n}`), north = tiles.get(`${tile.x}_${tile.n+1}`);
  if (east) for (let row = 0; row < 9; row++) { assert.equal(tile.terrain.heights[row*9+8],east.terrain.heights[row*9]); assert.equal(tile.terrain.landMask[row*9+8],east.terrain.landMask[row*9]); seams++; }
  if (north) for (let column = 0; column < 9; column++) { assert.equal(tile.terrain.heights[column],north.terrain.heights[72+column]); assert.equal(tile.terrain.landMask[column],north.terrain.landMask[72+column]); seams++; }
}
const nodes = new Map(navigation.nodes.map(node => [node.id,node]));
for (const edge of navigation.edges) {
  const road = roads.get(edge.roadId); assert(road?.drivable && nodes.has(edge.from) && nodes.has(edge.to));
  assert.equal(nodes.get(edge.from).level,13); assert.equal(nodes.get(edge.to).level,13);
  if (edge.id.endsWith(':FT')) { assert(road.oneway !== 'TF'); assert.equal(edge.from,road.fromNode); assert.equal(edge.to,road.toNode); }
  else { assert(road.oneway !== 'FT'); assert.equal(edge.from,road.toNode); assert.equal(edge.to,road.fromNode); }
}
assert.equal(buildings.size,coverage.generatedBuildingPartCount); assert.equal(buildingSources.size,coverage.generatedBuildingCount); assert.equal(roads.size,coverage.generatedRoadSegmentCount);
assert.equal(measuredHeights,coverage.buildingAccuracy.C); assert.equal(estimatedHeights,coverage.buildingAccuracy.D);
assert.equal(tiles.size,coverage.availableTileCount); assert.equal(totalBytes,manifest.outputBytes);
assert(totalBytes+compressedBytes < 20*1024*1024 || args.includes('--allow-large'),'Committed pilot asset budget exceeded20MiB.');
const spawnRoad = roads.get(manifest.spawn.roadId); assert(spawnRoad?.drivable && onLand([manifest.spawn.easting,manifest.spawn.northing]));
assert(!spawnInsideBuilding, 'Spawn is inside a source building.');
console.log(JSON.stringify({status:'passed',tiles:tiles.size,uniqueBuildings:buildingSources.size,buildingParts:buildings.size,roadParts:roads.size,navigationEdges:navigation.edges.length,terrainTileVertices:terrainSamples,landTileVertices:landSamples,verifiedLandSamples,landValidation:large?'deterministic 1/257 vertex sample plus all shared-seam values':'every vertex',verifiedSharedSamples:seams,maximumProjectionErrorMeters:maximumProjectionError,maximumFootprintSerializationErrorMeters:maximumFootprintError,verifiedAssetBytes:totalBytes,compressedTileBytes:compressedBytes,verifiedVariantBytes:totalBytes+compressedBytes,manifestSha256:digest(await readFile(resolve(directory,'manifest.json')))},null,2));

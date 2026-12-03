import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { wgs84ToUtm18, utm18ToWgs84 } from '../../web/original/nyc/coordinates.mjs';
import { BOROUGHS, NYC_OPEN_DATA_TERMS, NYC_OPEN_DATA_POLICY, WORLD_SCHEMA, sources } from './sources.mjs';
import { bounds, clippedPolygonArea, pointInPolygon, polygonArea, projectPoint, round, validateRing } from './geometry.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const refresh = args.includes('--refresh');
assert(!args.includes('--citywide'), 'Use citywide-build.mjs to compile verified citywide catalogs in bounded chunks.');
const output = resolve(root, option('--output', 'assets/world'));
assert(output.startsWith(root + '/') || output.startsWith(root + '\\'), 'Output must remain inside this checkout.');
const cache = join(root, 'assets/world/.cache/downloads');
await mkdir(cache, { recursive: true }); await mkdir(join(output, 'tiles'), { recursive: true });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const canonical = value => JSON.stringify(value) + '\n';
const receipts = new Map();
const localInputs = {};
async function inputFeatures(key, order) {
  const filename = option(`--input-${key}`, null);
  if (!filename) return downloadFeatures(key, order);
  const path = resolve(root, filename), bytes = await readFile(path), collection = JSON.parse(bytes);
  assert(collection.type === 'FeatureCollection' && Array.isArray(collection.features), `Invalid local ${key} collection.`);
  if (collection.sourceVersion !== undefined) assert.equal(collection.sourceVersion, sourceMeta[key].rowsUpdatedAt, `Local ${key} snapshot differs from source metadata.`);
  localInputs[key] = { path: relative(root,path).replaceAll('\\','/'), sha256:digest(bytes), bytes:bytes.length, sourceCatalog:collection.sourceCatalog || null };
  return collection;
}
async function fetchJSON(name, url, body) {
  const requestKey = digest(canonical({ url, body: body || null })).slice(0, 14);
  const path = join(cache, `${name}-${requestKey}.json`), receiptPath = path + '.receipt.json';
  if (!refresh) {
    try {
      const bytes = await readFile(path), receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
      assert.equal(digest(bytes), receipt.sha256, `Cached download checksum changed: ${name}`);
      receipts.set(name, receipt); return JSON.parse(bytes);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  let result, bytes;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      result = await fetch(url, body ? { method: 'POST', body: new URLSearchParams(body), signal: AbortSignal.timeout(90000) } : { signal: AbortSignal.timeout(90000) });
      assert(result.ok, `${name}: HTTP ${result.status}`);
      bytes = Buffer.from(await result.arrayBuffer());
      const parsed = JSON.parse(bytes);
      assert(!parsed.error && parsed.errorCode !== 'query.soql.no-such-column', `${name}: ${JSON.stringify(parsed.error || parsed)}`);
      const receipt = { url, method: body ? 'POST' : 'GET', body: body || null, sha256: digest(bytes), bytes: bytes.length, etag: result.headers.get('etag'), lastModified: result.headers.get('last-modified') };
      await writeFile(path + '.part', bytes); await rename(path + '.part', path);
      await writeFile(receiptPath, canonical(receipt)); receipts.set(name, receipt);
      console.log(`Downloaded ${name}: ${bytes.length} bytes`); return parsed;
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise(r => setTimeout(r, 300 * (attempt + 1)));
    }
  }
}
function sodaURL(id, format, params = {}) {
  const url = new URL(`https://data.cityofnewyork.us/resource/${id}.${format}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.href;
}
const sourceMeta = {};
for (const [key, source] of Object.entries(sources)) {
  sourceMeta[key] = await fetchJSON(`metadata-${key}`, source.id ? `https://data.cityofnewyork.us/api/views/${source.id}.json` : source.url + '?f=json');
}
const sourceSnapshots = {};
for (const [key, source] of Object.entries(sources)) {
  sourceSnapshots[key] = { ...source, url: source.id ? `https://data.cityofnewyork.us/d/${source.id}` : source.url, sourceVersion: sourceMeta[key].rowsUpdatedAt || sourceMeta[key].copyrightText, licenseUrl: source.licenseUrl || NYC_OPEN_DATA_TERMS, metadataSha256: receipts.get(`metadata-${key}`).sha256, metadataLicenseId: sourceMeta[key].licenseId || null };
}
const seed = option('--center', '-74.0114,40.7075').split(',').map(Number);
const center = wgs84ToUtm18(seed[0], seed[1]);
const tileSize = 256, span = Number(option('--span', '5'));
assert(Number.isInteger(span) && span > 0 && span <= 1024, 'Invalid tile span.');
let westTile = Math.floor(center.easting / tileSize) - Math.floor(span / 2), southTile = Math.floor(center.northing / tileSize) - Math.floor(span / 2);
let columns = span, rows = span;
if (option('--grid', null)) {
  [westTile,southTile,columns,rows] = option('--grid').split(',').map(Number);
  assert([westTile,southTile,columns,rows].every(Number.isInteger) && columns > 0 && rows > 0 && columns <= 64 && rows <= 64,'Invalid bounded UTM grid.');
}
const selectionBounds = [westTile * tileSize, southTile * tileSize, (westTile + columns) * tileSize, (southTile + rows) * tileSize];
const corners = [[selectionBounds[0], selectionBounds[1]], [selectionBounds[2], selectionBounds[1]], [selectionBounds[0], selectionBounds[3]], [selectionBounds[2], selectionBounds[3]]].map(p => utm18ToWgs84(...p));
const geographicBounds = [Math.min(...corners.map(p => p.longitude)), Math.min(...corners.map(p => p.latitude)), Math.max(...corners.map(p => p.longitude)), Math.max(...corners.map(p => p.latitude))];
const whereBox = `within_box(the_geom,${geographicBounds[3]},${geographicBounds[0]},${geographicBounds[1]},${geographicBounds[2]})`;
async function downloadFeatures(key, order) {
  const features = [];
  for (let offset = 0; ; offset += 5000) {
    const part = await fetchJSON(`${key}-${sourceMeta[key].rowsUpdatedAt}-${offset}`, sodaURL(sources[key].id, 'geojson', { '$where': whereBox, '$order': order, '$limit': '5000', '$offset': String(offset) }));
    assert(part.type === 'FeatureCollection' && Array.isArray(part.features), `Invalid ${key} feature collection.`);
    features.push(...part.features);
    if (part.features.length < 5000) break;
    assert(features.length < 100000, 'Region response exceeds bounded compiler capacity; choose a smaller grid.');
  }
  return { type: 'FeatureCollection', features };
}
const land = await fetchJSON('land-boundaries', sodaURL(sources.land.id, 'geojson', { '$order': 'borocode', '$limit': '5' }));
const municipal = await fetchJSON('municipal-boundaries', sodaURL(sources.municipal.id, 'geojson', { '$order': 'borocode', '$limit': '5' }));
assert.equal(land.features.length, 5); assert.equal(municipal.features.length, 5);
const buildingsSource = await inputFeatures('buildings', 'doitt_id');
const roadsSource = await inputFeatures('roads', 'physicalid,objectid');
const sourceBuildingCounts = {};
const sourceBuildingCountResult = await fetchJSON(`building-count-total-${sourceMeta.buildings.rowsUpdatedAt}`, sodaURL(sources.buildings.id, 'json', { '$select': 'count(*) AS count' }));
const sourceBuildingCount = Number(sourceBuildingCountResult[0].count);
for (let code = 1; code <= 5; code++) {
  const count = await fetchJSON(`building-count-${code}-${sourceMeta.buildings.rowsUpdatedAt}`, sodaURL(sources.buildings.id, 'json', { '$select': 'count(*) AS count', '$where': `bin >= ${code * 1000000} AND bin < ${(code + 1) * 1000000}` }));
  sourceBuildingCounts[code] = Number(count[0].count);
}
function geodesicAreas(document) {
  const child = spawnSync(process.env.PYTHON || 'python', [join(root, 'tools/world-builder/geodesic-area.py')], { input: canonical(document), encoding: 'utf8', windowsHide: true, maxBuffer: 10 * 1024 * 1024 });
  assert.equal(child.status, 0, `GeographicLib preprocessing failed. Install tools/world-builder/requirements.txt into assets/world/.cache/python.\n${child.stderr}`);
  return JSON.parse(child.stdout);
}
const landAreas = geodesicAreas(land), municipalAreas = geodesicAreas(municipal);
const originSeed = option('--origin', null)?.split(',').map(Number);
const origin = { ...(originSeed ? wgs84ToUtm18(...originSeed) : center), elevation:0 };
const sceneBounds = b => [round(b[0] - origin.easting), round(origin.northing - b[3]), round(b[2] - origin.easting), round(origin.northing - b[1])];
const projectGeometry = geometry => ({ type: geometry.type, coordinates: geometry.coordinates.map(polygon => polygon.map(ring => ring.map(projectPoint))) });
const boroughs = {
  schemaVersion: WORLD_SCHEMA, type: 'FeatureCollection', projection: 'EPSG:32618', source: sourceSnapshots.land,
  features: land.features.map(feature => ({ ...feature, properties: { ...feature.properties, landAreaM2: landAreas[feature.properties.borocode], municipalAreaM2: municipalAreas[feature.properties.borocode] }, projectedGeometry: projectGeometry(feature.geometry) })),
  municipal: { type: 'FeatureCollection', source: sourceSnapshots.municipal, features: municipal.features.map(feature => ({ ...feature, projectedGeometry: projectGeometry(feature.geometry) })) },
  areaMethod: 'GeographicLib 2.1 WGS84 ellipsoidal geodesic polygon area, holes subtracted; no Web Mercator shape-area fields used.'
};
const landPolygons = boroughs.features.flatMap(feature => feature.projectedGeometry.coordinates).map(polygon => ({ polygon, bounds: bounds(polygon[0]) }));
const onLand = point => landPolygons.some(entry => point[0] >= entry.bounds[0] && point[0] <= entry.bounds[2] && point[1] >= entry.bounds[1] && point[1] <= entry.bounds[3] && pointInPolygon(point, entry.polygon));
const tiles = new Map();
for (let n = southTile; n < southTile + rows; n++) for (let x = westTile; x < westTile + columns; x++) {
  const id = `${x}_${n}`, tileBounds = [x * tileSize, n * tileSize, (x + 1) * tileSize, (n + 1) * tileSize];
  tiles.set(id, { schemaVersion: WORLD_SCHEMA, id, x, n, origin: [tileBounds[0], tileBounds[3]], bounds: sceneBounds(tileBounds), buildings: [], roads: [] });
}
const validation = { repairs: [], skippedBuildings: [], duplicateBuildings: [], duplicateRoads: [], excludedRoads: [], missingHeights: [], missingGroundElevation: [] };
const seenBuildings = new Set(), seenRoads = new Set(), generatedBuildingIds = new Set(), allRoads = [];
function tileForBounds(b) { return `${Math.floor((b[0] + b[2]) / 2 / tileSize)}_${Math.floor((b[1] + b[3]) / 2 / tileSize)}`; }
const sourceFeet = value => Number.isFinite(Number(value)) && value !== null && value !== undefined && value !== '' ? Number(value) * .3048 : null;
for (const feature of buildingsSource.features) {
  const p = feature.properties, sourceId = String(p.doitt_id || '');
  if (!sourceId || seenBuildings.has(sourceId)) { validation.duplicateBuildings.push(sourceId); continue; }
  seenBuildings.add(sourceId);
  if (Number(p.feature_code) === 1003) { validation.skippedBuildings.push({ sourceId, reason: 'Official placeholder triangle is not verified footprint geometry.' }); continue; }
  const polygons = feature.geometry?.type === 'MultiPolygon' ? feature.geometry.coordinates : feature.geometry?.type === 'Polygon' ? [feature.geometry.coordinates] : [];
  for (let part = 0; part < polygons.length; part++) {
    try {
      const original = polygons[part]; original.forEach((ring, index) => validateRing(ring, `${sourceId}:${part}:${index}`));
      const polygon = original.map(ring => ring.map(projectPoint)), b = bounds(polygon.flat());
      if (polygonArea(polygon) < .01) throw new Error('Degenerate projected area.');
      const tile = tiles.get(tileForBounds(b));
      if (!tile) { validation.skippedBuildings.push({ sourceId, part, reason: 'Owner tile outside requested projected selection; complete source geometry was not clipped.' }); continue; }
      const roof = sourceFeet(p.height_roof), measuredHeight = roof !== null && roof > 0 && roof < 1000;
      if (!measuredHeight) validation.missingHeights.push(sourceId);
      const ground = sourceFeet(p.ground_elevation);
      if (ground === null) validation.missingGroundElevation.push(sourceId);
      tile.buildings.push({ id: `${sourceId}:${part}`, sourceId, polygon, geographicPolygon: original, bounds: b.map(v => round(v)), height: round(measuredHeight ? roof : 12), groundElevation: ground === null ? null : round(ground), tier: measuredHeight ? 'C' : 'D', heightEstimated: !measuredHeight, facadeEstimated: true, properties: { bin: p.bin || null, constructionYear: Number(p.construction_year) || null, featureCode: Number(p.feature_code), geometrySource: p.geom_source || null, baseBbl: p.base_bbl || null, lastEdited: p.last_edited_date || null, sourceHeightFeet: p.height_roof || null, sourceGroundFeet: p.ground_elevation || null } });
      generatedBuildingIds.add(sourceId);
    } catch (error) { validation.skippedBuildings.push({ sourceId, part, reason: error.message }); }
  }
}
const nodeKey = (point, level) => `${round(point[0], 2)},${round(point[1], 2)},L${level ?? 'unknown'}`;
for (const feature of roadsSource.features) {
  const p = feature.properties, sourceId = String(p.physicalid || p.objectid || ''), sourceRecordId = String(p.objectid || p.globalid || sourceId);
  if (!sourceId || seenRoads.has(sourceRecordId)) { validation.duplicateRoads.push({sourceId,sourceRecordId}); continue; }
  seenRoads.add(sourceRecordId);
  const paths = feature.geometry?.type === 'MultiLineString' ? feature.geometry.coordinates : feature.geometry?.type === 'LineString' ? [feature.geometry.coordinates] : [];
  for (let part = 0; part < paths.length; part++) {
    const line = paths[part];
    if (line.length < 2 || line.some(point => !Number.isFinite(point[0]) || !Number.isFinite(point[1]))) continue;
    const originalProjected = line.map(projectPoint), points = [];
    for (let i = 0; i < originalProjected.length - 1; i++) {
      const a = originalProjected[i], b = originalProjected[i + 1], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 16));
      for (let j = 0; j < steps; j++) points.push([round(a[0] + (b[0] - a[0]) * j / steps), round(a[1] + (b[1] - a[1]) * j / steps), null]);
    }
    points.push([...originalProjected.at(-1), null]);
    const b = bounds(points), tile = tiles.get(tileForBounds(b));
    if (!tile) continue;
    const width = sourceFeet(p.streetwidth), fromLevel = p.from_level_code ? Number(p.from_level_code) : null, toLevel = p.to_level_code ? Number(p.to_level_code) : null;
    const classification = Number(p.rw_type), constructed = String(p.status) === '2';
    const drivable = constructed && fromLevel === 13 && toLevel === 13 && ['FT', 'TF', 'TW'].includes(p.trafdir) && [1, 2, 8, 10, 13].includes(classification);
    const road = { id: `${sourceId}:${sourceRecordId}:${part}`, sourceId, sourceRecordId, name: p.full_street_name || p.stname_label || p.street_name || 'Unnamed source street', points, geographicPoints: line, width: round(width > 0 && width < 150 ? width : 8), widthEstimated: !(width > 0 && width < 150), oneway: p.trafdir || null, layer: fromLevel === 13 && toLevel === 13 ? 0 : null, fromLevel, toLevel, fromNode: nodeKey(points[0], fromLevel), toNode: nodeKey(points.at(-1), toLevel), nodeIdKind: 'derived-coordinate-and-grade', classification, laneCount: Number(p.number_travel_lanes) || null, parkingLaneCount: Number(p.number_park_lanes) || null, drivable, verticalGeometryVerified: fromLevel === 13 && toLevel === 13, elevationProfileSource: 'USGS 3DEP global sampled grid; XY densified at <=16m along original source line', properties: { objectId: p.objectid, sourceStreetWidthFeet: p.streetwidth || null, postedSpeedMph: Number(p.posted_speed) || null, status: p.status, collectionMethod: p.collectionmethod || null } };
    tile.roads.push(road); allRoads.push(road);
    if (!drivable) validation.excludedRoads.push({ sourceId, reason: !constructed ? 'Not a constructed street' : !road.verticalGeometryVerified ? 'Bridge/tunnel/grade geometry has no verified elevation profile' : 'Non-vehicle or unsupported roadway type', classification, fromLevel, toLevel });
  }
}
assert(generatedBuildingIds.size > 0 || allRoads.length > 0 || args.includes('--allow-empty'), 'No real footprint/road data were generated.');
const spacing = 32, sampleColumns = columns * 8 + 1, sampleRows = rows * 8 + 1;
const samplePoints = [];
for (let row = 0; row < sampleRows; row++) for (let column = 0; column < sampleColumns; column++) samplePoints.push([selectionBounds[0] + column * spacing, selectionBounds[3] - row * spacing]);
const heights = new Array(samplePoints.length).fill(null), rasterIds = new Set(), resolutions = new Set();
let terrainInput = null, externalElevationAt = null, externalLandAt = null;
if (option('--terrain-grid',null)) {
  const path = resolve(root,option('--terrain-grid')), bytes = await readFile(path), receipt = JSON.parse(bytes), gridPath = resolve(dirname(path),receipt.grid.path), grid = await readFile(gridPath);
  assert.equal(digest(grid),receipt.grid.sha256,'Citywide DEM checksum changed.'); assert.equal(grid.length,receipt.grid.bytes);
  assert.equal(receipt.projection,'EPSG:32618'); assert.equal(receipt.spacing,32); assert.equal(receipt.rowOrder,'north-to-south');
  terrainInput = {...receipt,receiptSha256:digest(bytes),receiptPath:relative(root,path).replaceAll('\\','/')};
  if (receipt.landMask) {
    const mask = await readFile(resolve(dirname(path),receipt.landMask.path));
    assert.equal(mask.length,receipt.landMask.bytes); assert.equal(digest(mask),receipt.landMask.sha256,'Citywide land mask checksum changed.');
    assert.equal(mask.length,receipt.rows*receipt.columns);
    externalLandAt = (e,n) => {
      const u=(e-receipt.sampleOrigin[0])/spacing,v=(receipt.sampleOrigin[1]-n)/spacing,x=Math.round(u),y=Math.round(v);
      assert(Math.abs(u-x)<1e-7 && Math.abs(v-y)<1e-7,'Land mask can only be sampled at original terrain grid vertices.');
      return x>=0 && y>=0 && x<receipt.columns && y<receipt.rows && mask[y*receipt.columns+x]===1;
    };
  }
  const at = (column,row) => { const value = grid.readFloatLE((row * receipt.columns + column) * 4); return Number.isFinite(value) ? value : null; };
  externalElevationAt = (e,n) => {
    const u = (e - receipt.sampleOrigin[0]) / spacing, v = (receipt.sampleOrigin[1] - n) / spacing;
    if (u < 0 || v < 0 || u > receipt.columns-1 || v > receipt.rows-1) return null;
    const x = Math.min(receipt.columns-2,Math.floor(u)), y = Math.min(receipt.rows-2,Math.floor(v)), a = u-x, b = v-y;
    const sample = [at(x,y),at(x+1,y),at(x,y+1),at(x+1,y+1)];
    return sample.every(Number.isFinite) ? round(sample[0]*(1-a)*(1-b)+sample[1]*a*(1-b)+sample[2]*(1-a)*b+sample[3]*a*b) : null;
  };
  for (let index = 0; index < samplePoints.length; index++) heights[index] = externalElevationAt(...samplePoints[index]);
} else for (let offset = 0; offset < samplePoints.length; offset += 400) {
  const points = samplePoints.slice(offset, offset + 400);
  const data = await fetchJSON(`terrain-${westTile}-${southTile}-${columns}-${rows}-${offset}`, sources.terrain.url + '/getSamples', { f: 'json', geometryType: 'esriGeometryMultipoint', geometry: JSON.stringify({ points, spatialReference: { wkid: 32618 } }), returnFirstValueOnly: 'true', interpolation: 'RSP_BilinearInterpolation' });
  for (const sample of data.samples || []) {
    const value = Number(sample.value), index = offset + Number(sample.locationId);
    if (Number.isFinite(value) && value > -1000 && value < 10000) heights[index] = round(value);
    if (sample.rasterId !== undefined) rasterIds.add(sample.rasterId);
    if (sample.resolution !== undefined) resolutions.add(sample.resolution);
  }
}
function globalElevationAt(e, n) {
  if (externalElevationAt) return externalElevationAt(e,n);
  const u = (e - selectionBounds[0]) / spacing, v = (selectionBounds[3] - n) / spacing;
  if (u < 0 || v < 0 || u > sampleColumns - 1 || v > sampleRows - 1) return null;
  const x = Math.min(sampleColumns - 2, Math.floor(u)), y = Math.min(sampleRows - 2, Math.floor(v)), a = u - x, b = v - y;
  const sample = [heights[y * sampleColumns + x], heights[y * sampleColumns + x + 1], heights[(y + 1) * sampleColumns + x], heights[(y + 1) * sampleColumns + x + 1]];
  if (sample.some(v => !Number.isFinite(v))) return null;
  return round(sample[0] * (1 - a) * (1 - b) + sample[1] * a * (1 - b) + sample[2] * (1 - a) * b + sample[3] * a * b);
}
for (const tile of tiles.values()) {
  const values = [], landMask = [];
  const firstColumn = (tile.x - westTile) * 8, firstRow = (southTile + rows - 1 - tile.n) * 8;
  for (let row = 0; row < 9; row++) for (let column = 0; column < 9; column++) {
    values.push(heights[(firstRow + row) * sampleColumns + firstColumn + column]);
    const e=tile.origin[0] + column * spacing,n=tile.origin[1] - row * spacing;
    landMask.push(externalLandAt ? externalLandAt(e,n) : onLand([e,n]));
  }
  tile.terrain = { rows: 9, columns: 9, spacing, origin: tile.origin, heights: values, landMask, complete: values.every(Number.isFinite), source: 'USGS-3DEP', sourceResolutionsMeters: [...resolutions].sort((a, b) => a - b), verticalDatum: 'NAVD88 (3DEP CONUS DEM reference; source product metadata retained)', sampleMethod: 'Bilinear sample of USGS bare-earth DEM at a 32m grid; mesh interpolation between samples is estimated.', coastlineMethod: 'Authoritative DCP land polygon tests at mesh vertices; only triangles with three land vertices render. Coarse shoreline gaps up to one 32m grid cell remain.' };
  for (const road of tile.roads) {
    for (const point of road.points) point[2] = globalElevationAt(point[0], point[1]);
    road.hasCompleteElevationProfile = road.points.every(p => Number.isFinite(p[2]));
    if (!road.hasCompleteElevationProfile) { road.drivable = false; validation.excludedRoads.push({ sourceId: road.sourceId, reason: 'Source road extends beyond available terrain; no flat fallback.' }); }
  }
  const surfaceRoads=tile.roads.filter(road=>road.verticalGeometryVerified && road.hasCompleteElevationProfile);
  if(surfaceRoads.length){
    const surfaceBounds=surfaceRoads.reduce((result,road)=>{
      const b=bounds(road.points),margin=road.width/2+8;
      return [Math.min(result[0],b[0]-margin),Math.min(result[1],b[1]-margin),Math.max(result[2],b[2]+margin),Math.max(result[3],b[3]+margin)];
    },[Infinity,Infinity,-Infinity,-Infinity]);
    const west=Math.floor(surfaceBounds[0]/spacing)*spacing,north=Math.ceil(surfaceBounds[3]/spacing)*spacing,contextColumns=Math.ceil(surfaceBounds[2]/spacing)-west/spacing+1,contextRows=north/spacing-Math.floor(surfaceBounds[1]/spacing)+1;
    assert(contextColumns<=512 && contextRows<=512,'Source road context exceeds a bounded16km terrain patch.');
    const contextHeights=[],contextMask=[];
    for(let row=0;row<contextRows;row++)for(let column=0;column<contextColumns;column++){
      const e=west+column*spacing,n=north-row*spacing,value=globalElevationAt(e,n);contextHeights.push(value);contextMask.push(value!==null && (externalLandAt?externalLandAt(e,n):onLand([e,n])));
    }
    tile.terrainContext={origin:[west,north],columns:contextColumns,rows:contextRows,spacing,heights:contextHeights,landMask:contextMask,complete:contextHeights.every(Number.isFinite),rowOrder:'north-to-south',source:'USGS-3DEP',purpose:'Same global DEM nodes covering full verified at-grade road geometry plus half source width and8m sidewalk margin; null means outside acquired DEM, never flat fallback.'};
  }
  for (const building of tile.buildings) if (building.groundElevation === null) { const b = building.bounds; const value = globalElevationAt((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); building.groundElevation = value === null ? null : round(value); building.groundElevationEstimated = true; building.groundElevationSource = 'USGS-3DEP sampled/interpolated at footprint center; original source ground missing'; }
}
const nodes = new Map(), edges = [];
for (const road of allRoads.filter(r => r.drivable)) {
  for (const [id, point, level] of [[road.fromNode, road.points[0], road.fromLevel], [road.toNode, road.points.at(-1), road.toLevel]]) if (!nodes.has(id)) nodes.set(id, { id, point, level });
  const length = road.points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - road.points[i][0], p[1] - road.points[i][1]), 0);
  if (road.oneway !== 'TF') edges.push({ id: road.id + ':FT', roadId: road.id, from: road.fromNode, to: road.toNode, lengthMeters: round(length) });
  if (road.oneway !== 'FT') edges.push({ id: road.id + ':TF', roadId: road.id, from: road.toNode, to: road.fromNode, lengthMeters: round(length) });
}
const candidates = allRoads.filter(r => r.drivable && r.points.every(p => Number.isFinite(p[2]))).sort((a, b) => {
  const score = road => { const p = road.points[Math.floor(road.points.length / 2)]; return Math.hypot(p[0] - center.easting, p[1] - center.northing) + (road.name.includes('BROAD ST') ? 0 : 1000); };
  return score(a) - score(b);
});
assert(candidates.length || args.includes('--allow-empty'), 'No source-backed spawn road has valid terrain.');
if (!candidates.length) candidates.push({id:null,name:null,oneway:'TW',points:[[center.easting,center.northing,globalElevationAt(center.easting,center.northing)],[center.easting,center.northing,globalElevationAt(center.easting,center.northing)]]});
const spawnRoad = candidates[0], spawnPointA = spawnRoad.points[0], spawnPointB = spawnRoad.points.at(-1);
const spawnPosition = [(spawnPointA[0] + spawnPointB[0]) / 2, (spawnPointA[1] + spawnPointB[1]) / 2, (spawnPointA[2] + spawnPointB[2]) / 2];
const spawnGeo = utm18ToWgs84(spawnPosition[0], spawnPosition[1]);
const sign = spawnRoad.oneway === 'TF' ? -1 : 1;
const heading = Math.atan2((spawnPointB[0] - spawnPointA[0]) * sign, -(spawnPointB[1] - spawnPointA[1]) * sign);
async function writeChanged(path,content) {
  const bytes=Buffer.isBuffer(content)?content:Buffer.from(content); await mkdir(dirname(path),{recursive:true});
  try{if((await readFile(path)).equals(bytes))return;}catch(error){if(error.code!=='ENOENT')throw error;}
  await writeFile(path+'.part',bytes);await rename(path+'.part',path);
}
async function emit(path, data) { const content = canonical(data); await writeChanged(path,content); return { bytes: Buffer.byteLength(content), sha256: digest(content) }; }
const boroughFile = await emit(join(output, 'boroughs.json'), boroughs);
const navigationFile = await emit(join(output, 'navigation.json'), { schemaVersion: WORLD_SCHEMA, projection: 'EPSG:32618', nodeIdKind: 'derived-coordinate-and-grade', connectivity: 'Only common source endpoints with identical grade codes; no planar crossing auto-intersections.', nodes: [...nodes.values()], edges });
const terrainProducts = terrainInput ? {source:terrainInput.source, rasterExport:terrainInput} : await fetchJSON('terrain-source-products', sources.terrain.url + '/query', { f: 'json', objectIds: [...rasterIds].join(','), outFields: '*', returnGeometry: 'false' });
const tileEntries = [];
for (const tile of [...tiles.values()].sort((a, b) => a.x - b.x || a.n - b.n)) {
  tile.buildings.sort((a, b) => a.id.localeCompare(b.id)); tile.roads.sort((a, b) => a.id.localeCompare(b.id));
  const features = [...tile.buildings.flatMap(b => b.polygon.flat()), ...tile.roads.flatMap(r => r.points)];
  tile.featureBounds = features.length ? sceneBounds(bounds(features)) : tile.bounds;
  const receipt = await emit(join(output, 'tiles', tile.id + '.json'), tile);
  const compressed=gzipSync(Buffer.from(canonical(tile)),{level:9});
  await writeChanged(join(output,'tiles',tile.id+'.json.gz'),compressed);
  tileEntries.push({ id: tile.id, x: tile.x, n: tile.n, origin: tile.origin, url: `tiles/${tile.id}.json`, bounds: tile.bounds, featureBounds: tile.featureBounds, ...receipt, compressed:{url:`tiles/${tile.id}.json.gz`,encoding:'gzip',bytes:compressed.length,sha256:digest(compressed)}, buildings: tile.buildings.length, roads: tile.roads.length, terrainComplete: tile.terrain.complete });
}
const boroughCoverage = Object.entries(BOROUGHS).map(([code, name]) => {
  const feature = boroughs.features.find(f => String(f.properties.borocode) === code);
  const coveredLandM2 = feature.projectedGeometry.coordinates.reduce((sum, polygon) => sum + clippedPolygonArea(polygon, selectionBounds), 0);
  const generated = [...tiles.values()].flatMap(t => t.buildings).filter(b => String(b.properties.bin || '')[0] === code);
  const count = new Set(generated.map(b => b.sourceId)).size;
  return { code: Number(code), name, boundaryImported: true, landAreaKm2: round(landAreas[code] / 1e6, 6), municipalAreaKm2: round(municipalAreas[code] / 1e6, 6), sourceBuildingCount: sourceBuildingCounts[code], generatedBuildingCount: count, missingBuildingCount: Math.max(0, sourceBuildingCounts[code] - count), generatedLandKm2: round(coveredLandM2 / 1e6, 6), generatedLandPercent: round(coveredLandM2 / landAreas[code] * 100, 6), completedPlayableAreaKm2: null };
});
const coverage = { schemaVersion: WORLD_SCHEMA, status: 'partial-verified-geographic-import', scale: '1 projected metre = 1 engine metre; UTM grid scale distortion is not a city-size compression', boundaryBoroughs: 5, generatedBoroughs: boroughCoverage.filter(b => b.generatedBuildingCount > 0).length, landAreaKm2: round(Object.values(landAreas).reduce((a, b) => a + b, 0) / 1e6, 6), municipalAreaKm2: round(Object.values(municipalAreas).reduce((a, b) => a + b, 0) / 1e6, 6), generatedTileAreaKm2: tiles.size * tileSize ** 2 / 1e6, generatedLandKm2: round(boroughCoverage.reduce((sum, b) => sum + b.generatedLandKm2, 0), 6), sourceBuildingCount, unassignedBoroughSourceBuildingCount: sourceBuildingCount - Object.values(sourceBuildingCounts).reduce((a, b) => a + b, 0), queriedBuildingCount: buildingsSource.features.length, generatedBuildingCount: generatedBuildingIds.size, generatedBuildingPartCount: [...tiles.values()].reduce((a, t) => a + t.buildings.length, 0), missingBuildingCount: sourceBuildingCount - generatedBuildingIds.size, buildingAccuracy: { A: 0, B: 0, C: [...tiles.values()].flatMap(t => t.buildings).filter(b => b.tier === 'C').length, D: [...tiles.values()].flatMap(t => t.buildings).filter(b => b.tier === 'D').length }, queriedRoadSegmentCount: roadsSource.features.length, generatedRoadSegmentCount: allRoads.length, drivableRoadSegmentCount: allRoads.filter(r => r.drivable).length, connectedBridgeCount: 0, connectedTunnelCount: 0, landmarkCompletionCount: 0, availableTileCount: tiles.size, missingTileCount: null, terrainSampleCount: heights.length, missingTerrainSamples: heights.filter(v => v === null).length, boroughs: boroughCoverage, limitations: ['Five borough boundaries are not five completed playable boroughs.', 'The pilot is an expandable import region, not the final world boundary.', 'Facades, roof shapes and entrances are estimated unless a future Tier A/B model supplies them.', 'Terrain is sampled at 32m from USGS DEM, not full-resolution LiDAR.', 'Coastline mesh is conservatively masked on the 32m terrain grid; full original shoreline rings remain available for geographic tests.', 'Bridge/tunnel geometry and inter-borough connectivity are not implemented.', 'Building source feet subtype is unspecified; international feet are used, with an explicit 2ppm ambiguity relative to US survey feet.'] };
const coverageFile = await emit(join(output, 'coverage.json'), coverage);
const provenanceFile = await emit(join(output, 'provenance.json'), { schemaVersion: WORLD_SCHEMA, sources: sourceSnapshots, localInputs, downloads: Object.fromEntries([...receipts].sort(([a], [b]) => a.localeCompare(b))), terrainSourceProducts: terrainProducts, transformations: { horizontal: 'Socrata WGS84 GeoJSON -> WGS84 / UTM zone 18N EPSG:32618, serialized to 1mm', buildingVertical: 'source feet * 0.3048; unspecified foot subtype retained as 2ppm ambiguity', roadWidth: 'source paved streetwidth feet * 0.3048', terrainVertical: 'USGS metres; 32m sampled mesh from underlying resolution recorded per response', geometry: 'Full footprint rings/holes and street polyline vertices preserved; no random placement, no geometry clipping. Owner-tile assignment is deterministic.' }, licensing: { nyc: { name: 'NYC Open Data Terms', url: NYC_OPEN_DATA_TERMS, policyEvidence: NYC_OPEN_DATA_POLICY, note: 'Source metadata licenseId is unspecified; do not relabel these datasets CC0. Reuse is based on NYC open-data program terms and published technical standards. No NYC trademarks/logos are imported.' }, usgs: { name: 'US federal public-domain data', url: sources.terrain.licenseUrl } }, validation });
const allLandPoints = boroughs.features.flatMap(f => f.projectedGeometry.coordinates.flat(2));
const worldBounds = sceneBounds(bounds(allLandPoints));
const manifest = { schemaVersion: WORLD_SCHEMA, name: 'UGN New York City — verified geographic foundation', projection: 'EPSG:32618', geographicCrs: 'EPSG:4326', gridCoordinates: 'utm-easting-northing', axisConvention: 'x=easting-origin.easting; z=origin.northing-northing; y=NAVD88 metres', tileSize, origin, spawn: { ...spawnGeo, easting: spawnPosition[0], northing: spawnPosition[1], elevation: spawnPosition[2], x: round(spawnPosition[0] - origin.easting), z: round(origin.northing - spawnPosition[1]), y: round(spawnPosition[2]), yaw: heading, roadId: spawnRoad.id, roadName: spawnRoad.name, verified: spawnRoad.id !== null, source: spawnRoad.id === null ? 'No verified spawn in this chunk; parent manifest must select a verified road' : 'Constructed at-grade CSCL road centerline + USGS DEM', carOffsetMeters: 3 }, selection: { geographicBounds, projectedBounds: selectionBounds, bounds: sceneBounds(selectionBounds), purpose: option('--purpose','Geographic verification region; not the city boundary') }, worldBounds, boroughs: { url: 'boroughs.json', ...boroughFile }, navigation: { url: 'navigation.json', ...navigationFile }, coverage: { url: 'coverage.json', ...coverageFile, ...coverage }, provenance: { url: 'provenance.json', ...provenanceFile }, tiles: tileEntries, assetBaseUrl: './world/', defaultStreamingRadius: 1, outputBytes: tileEntries.reduce((a, t) => a + t.bytes, 0) + boroughFile.bytes + navigationFile.bytes + coverageFile.bytes + provenanceFile.bytes };
manifest.compressedTileBytes = tileEntries.reduce((sum,tile)=>sum+tile.compressed.bytes,0);
manifest.variantAssetBytes = manifest.outputBytes + manifest.compressedTileBytes;
manifest.outputBytesDefinition = 'Canonical JSON assets excluding this manifest; variantAssetBytes additionally counts gzip alternatives.';
await emit(join(output, 'manifest.json'), manifest);
console.log(`Generated ${tiles.size} real tiles, ${generatedBuildingIds.size} source buildings, ${allRoads.length} roads. Land ${coverage.landAreaKm2}km² / municipal ${coverage.municipalAreaKm2}km². Output ${manifest.outputBytes} bytes.`);

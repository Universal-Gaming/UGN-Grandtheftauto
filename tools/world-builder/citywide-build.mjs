import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import { projectPoint, bounds, round } from './geometry.mjs';
import { BOROUGHS, WORLD_SCHEMA, NYC_OPEN_DATA_TERMS, sources } from './sources.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), option = (key, fallback) => args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const dataRoot = resolve(root, option('--catalog-root', 'artifacts/nyc-citywide'));
const output = resolve(root, option('--output', 'artifacts/nyc-citywide/compiled'));
for (const path of [dataRoot, output]) assert(relative(root, path) && !relative(root, path).startsWith('..'), 'Paths must remain inside this checkout.');
const chunkSize = Number(option('--chunk-size', '16'));
assert(Number.isInteger(chunkSize) && chunkSize > 0 && chunkSize <= 32);
const origin = option('--origin', '-74.0114,40.7075');
const allowPartial = args.includes('--allow-partial');
const digest = value => createHash('sha256').update(value).digest('hex');
const serial = value => JSON.stringify(value) + '\n';
async function readJSON(path) { try { return JSON.parse(await readFile(path, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } }
async function atomic(path, value) { await mkdir(dirname(path), { recursive: true }); await writeFile(path + '.part', value); await rename(path + '.part', path); }
async function emit(path, value) { const bytes = Buffer.from(serial(value)); await atomic(path, bytes); return { bytes: bytes.length, sha256: digest(bytes) }; }
const terrainPath = join(dataRoot, 'terrain/citywide-receipt.json'), terrainBytes = await readFile(terrainPath), terrain = JSON.parse(terrainBytes);
assert.equal(terrain.spacing, 32); assert.equal(terrain.projection, 'EPSG:32618');
const [west, south, east, north] = terrain.tileBounds;
const chunkForTile = (x, n) => x < west || x >= east || n < south || n >= north ? null : `${west + Math.floor((x - west) / chunkSize) * chunkSize}_${south + Math.floor((n - south) / chunkSize) * chunkSize}`;
const chunks = [];
for (let x = west; x < east; x += chunkSize) for (let n = south; n < north; n += chunkSize) chunks.push({ id: `${x}_${n}`, grid: [x, n, Math.min(chunkSize, east - x), Math.min(chunkSize, north - n)] });
const partitionPath = join(dataRoot, 'partition-checkpoint.json');
let partition = await readJSON(partitionPath);
if (!partition) partition = { schemaVersion: 1, tileBounds: terrain.tileBounds, chunkSize, pages: {}, chunks: {}, outsideOwnerParts: { buildings: 0, roads: 0 } };
assert.equal(partition.chunkSize, chunkSize, 'Resume requires the same chunk size.');
assert.deepEqual(partition.tileBounds, terrain.tileBounds, 'DEM tile bounds changed.');

// A source feature can contain parts with different owner tiles. Put its exact
// original feature into every required chunk; the primary importer filters each
// complete part by its deterministic projected owner without clipping geometry.
function ownerChunks(feature, key) {
  const geometry = feature.geometry;
  const parts = key === 'buildings' ? geometry?.type === 'MultiPolygon' ? geometry.coordinates : geometry?.type === 'Polygon' ? [geometry.coordinates] : [] : geometry?.type === 'MultiLineString' ? geometry.coordinates : geometry?.type === 'LineString' ? [geometry.coordinates] : [];
  const owners = new Set();
  for (const part of parts) {
    const points = (key === 'buildings' ? part.flat() : part).map(projectPoint);
    if (!points.length) continue;
    const b = bounds(points), x = Math.floor((b[0] + b[2]) / 512), n = Math.floor((b[1] + b[3]) / 512), chunk = chunkForTile(x, n);
    if (chunk) owners.add(chunk); else partition.outsideOwnerParts[key]++;
  }
  return owners;
}

const catalogs = {};
for (const key of ['buildings', 'roads']) {
  const path = join(dataRoot, `${key}-checkpoint.json`), bytes = await readFile(path), catalog = JSON.parse(bytes);
  assert(catalog.complete || allowPartial, `${key} download is incomplete; use --partition-only --allow-partial to preprocess completed pages.`);
  catalogs[key] = { path, sha256: digest(bytes), data: catalog };
  for (const page of catalog.pages) {
    const pageKey = `${key}:${page.offset}`;
    if (partition.pages[pageKey]) { assert.equal(partition.pages[pageKey].sourceSha256, page.sha256, 'Source page changed after partitioning.'); continue; }
    const compressed = await readFile(join(dataRoot, page.path)); assert.equal(digest(compressed), page.sha256);
    const bytes = gunzipSync(compressed); assert.equal(digest(bytes), page.uncompressedSha256);
    const lines = bytes.toString('utf8').trimEnd().split('\n'); assert.equal(lines.length, page.records);
    const buckets = new Map();
    for (const line of lines) {
      const feature = JSON.parse(line);
      for (const id of ownerChunks(feature, key)) { if (!buckets.has(id)) buckets.set(id, []); buckets.get(id).push(line); }
    }
    const entries = [];
    for (const [id, records] of buckets) {
      const path = `spool/${id}/${key}-${String(page.offset).padStart(10, '0')}.ndjson.gz`, bytes = gzipSync(records.join('\n') + '\n');
      await atomic(join(dataRoot, path), bytes);
      const entry = { source: key, offset: page.offset, path, bytes: bytes.length, sha256: digest(bytes), records: records.length };
      (partition.chunks[id] ||= []).push(entry); entries.push({ chunk: id, ...entry });
    }
    partition.pages[pageKey] = { sourceSha256: page.sha256, sourceRecords: page.records, chunkRecords: entries.reduce((sum, entry) => sum + entry.records, 0), partsOutsideDemGrid: partition.outsideOwnerParts[key] };
    partition.lastCheckpointAt = new Date().toISOString();
    await emit(partitionPath, partition);
    console.log(`Partitioned ${key} ${page.offset}+${page.records}: ${buckets.size} bounded chunks; ${Object.keys(partition.pages).length} completed source pages`);
  }
}
if (args.includes('--partition-only')) { console.log('Partition checkpoint ready; original source downloads may continue independently.'); process.exit(0); }
assert(!allowPartial, 'A full city build requires complete source catalogs.');
assert.equal(Object.values(partition.pages).reduce((sum, page) => sum + page.sourceRecords, 0), catalogs.buildings.data.records + catalogs.roads.data.records);

const buildPath = join(dataRoot, 'build-checkpoint.json');
let build = await readJSON(buildPath);
if (!build) build = { schemaVersion: 1, chunkSize, origin, terrainSha256: digest(terrainBytes), sourceVersions: Object.fromEntries(Object.entries(catalogs).map(([key, value]) => [key, value.data.source.sourceVersion])), completedChunks: {}, complete: false };
assert.equal(build.chunkSize, chunkSize); assert.equal(build.origin, origin); assert.equal(build.terrainSha256, digest(terrainBytes), 'Terrain receipt changed during city build.');
await mkdir(join(output, 'tiles'), { recursive: true });
const maxChunks = Number(option('--max-chunks', String(chunks.length)));
const workers = Number(option('--workers', '2'));
assert(Number.isInteger(workers) && workers > 0 && workers <= 3, 'Use one to three bounded compiler workers.');
const pendingChunks = chunks.filter(chunk => !build.completedChunks[chunk.id]).slice(0, maxChunks);
let checkpointQueue = Promise.resolve();
async function compileChunk(chunk) {
  const chunkRoot = join(dataRoot, 'work/chunks', chunk.id), inputRoot = join(chunkRoot, '.inputs');
  await mkdir(inputRoot, { recursive: true });
  const inputs = {};
  for (const key of ['buildings', 'roads']) {
    const features = [];
    for (const page of (partition.chunks[chunk.id] || []).filter(page => page.source === key)) {
      const bytes = await readFile(join(dataRoot, page.path)); assert.equal(digest(bytes), page.sha256);
      const lines = gunzipSync(bytes).toString('utf8').trimEnd().split('\n'); assert.equal(lines.length, page.records);
      features.push(...lines.map(line => JSON.parse(line)));
      assert(features.length <= 100000, 'Chunk exceeds bounded feature limit; restart in a new output with a smaller chunk size.');
    }
    inputs[key] = join(inputRoot, `${key}.geojson`);
    await emit(inputs[key], { type: 'FeatureCollection', sourceVersion: catalogs[key].data.source.sourceVersion, sourceCatalog: { path: relative(root, catalogs[key].path).replaceAll('\\', '/'), sha256: catalogs[key].sha256, complete: true, records: catalogs[key].data.records, source: catalogs[key].data.source }, features });
  }
  console.log(`Compiling city chunk ${chunk.id} [${chunk.grid.join(',')}] (${Object.keys(build.completedChunks).length + 1}/${chunks.length})`);
  const status = await new Promise((resolveStatus, reject) => {
    const child = spawn(process.execPath, [join(root, 'tools/world-builder/import-nyc.mjs'), '--output', chunkRoot, '--grid', chunk.grid.join(','), '--input-buildings', inputs.buildings, '--input-roads', inputs.roads, '--terrain-grid', terrainPath, '--origin', origin, '--allow-empty', '--purpose', 'Bounded all-five-borough citywide acquisition chunk; complete source geometry retained'], { cwd: root, stdio: 'inherit', windowsHide: true });
    child.once('error', reject); child.once('close', resolveStatus);
  });
  assert.equal(status, 0, `Primary importer failed for ${chunk.id}.`);
  const manifest = await readJSON(join(chunkRoot, 'manifest.json'));
  const buildingIds = {};
  for (const tile of manifest.tiles) {
    const bytes = await readFile(join(chunkRoot, tile.url)); assert.equal(digest(bytes), tile.sha256);
    const payload = JSON.parse(bytes);
    for (const building of payload.buildings) buildingIds[building.sourceId] = String(building.properties.bin || '')[0] || 'unknown';
    await atomic(join(output, tile.url), bytes);
    if (tile.compressed) { const packed = await readFile(join(chunkRoot, tile.compressed.url)); assert.equal(digest(packed), tile.compressed.sha256); await atomic(join(output, tile.compressed.url), packed); }
  }
  const statsPath = `work/chunks/${chunk.id}/generated-building-ids.json`, statsReceipt = await emit(join(dataRoot, statsPath), buildingIds);
  build.completedChunks[chunk.id] = { manifest: relative(dataRoot, join(chunkRoot, 'manifest.json')).replaceAll('\\', '/'), sha256: digest(await readFile(join(chunkRoot, 'manifest.json'))), generatedIds: { path: statsPath, ...statsReceipt }, tiles: manifest.tiles.length, buildings: manifest.coverage.generatedBuildingCount, roads: manifest.coverage.generatedRoadSegmentCount, compiledAt: new Date().toISOString() };
  build.lastCheckpointAt = new Date().toISOString();
  checkpointQueue = checkpointQueue.then(() => emit(buildPath, build));
  await checkpointQueue;
}
let nextChunk = 0;
const results = await Promise.allSettled(Array.from({ length: workers }, async () => {
  while (nextChunk < pendingChunks.length) { const chunk = pendingChunks[nextChunk++]; await compileChunk(chunk); }
}));
for (const result of results) if (result.status === 'rejected') throw result.reason;
if (Object.keys(build.completedChunks).length !== chunks.length) { console.log(serial({ complete: false, completedChunks: Object.keys(build.completedChunks).length, expectedChunks: chunks.length, resume: 'node tools/world-builder/citywide-build.mjs' }).trim()); process.exit(0); }

// Merge only manifests and the bounded navigation records, never city geometry.
// Tile payloads remain individual source-backed streamable files.
const nodes = new Map(), edges = new Map(), tiles = [], coverageParts = [], chunkReceipts = [], generatedBuildingIds = new Map();
let template = null, chosenSpawn = null, spawnDistance = Infinity;
let primaryProvenance = null;
for (const chunk of chunks) {
  const path = join(dataRoot, build.completedChunks[chunk.id].manifest), bytes = await readFile(path);
  assert.equal(digest(bytes), build.completedChunks[chunk.id].sha256);
  const manifest = JSON.parse(bytes); template ||= manifest; tiles.push(...manifest.tiles); coverageParts.push(manifest.coverage);
  primaryProvenance ||= await readJSON(join(dirname(path), 'provenance.json'));
  const idsBytes = await readFile(join(dataRoot, build.completedChunks[chunk.id].generatedIds.path));
  assert.equal(digest(idsBytes), build.completedChunks[chunk.id].generatedIds.sha256);
  for (const [id, borough] of Object.entries(JSON.parse(idsBytes))) generatedBuildingIds.set(id, borough);
  const nav = await readJSON(join(dirname(path), 'navigation.json'));
  nav.nodes.forEach(node => nodes.set(node.id, node)); nav.edges.forEach(edge => edges.set(edge.id, edge));
  if (manifest.spawn.verified !== false && manifest.spawn.roadId && Math.hypot(manifest.spawn.x, manifest.spawn.z) < spawnDistance) { chosenSpawn = manifest.spawn; spawnDistance = Math.hypot(manifest.spawn.x, manifest.spawn.z); }
  chunkReceipts.push({ id: chunk.id, manifest: build.completedChunks[chunk.id].manifest, sha256: build.completedChunks[chunk.id].sha256 });
}
assert(chosenSpawn, 'No verified citywide source road spawn exists.');
assert.equal(new Set(tiles.map(tile => tile.id)).size, tiles.length, 'Chunk tile overlap found.');
assert.equal(tiles.length, (east - west) * (north - south));
const summed = key => coverageParts.reduce((sum, coverage) => sum + (coverage[key] || 0), 0);
const boroughs = JSON.parse(await readFile(join(root, 'assets/world/boroughs.json'), 'utf8'));
const boroughCoverage = Object.entries(BOROUGHS).map(([code, name]) => {
  const boundary = boroughs.features.find(feature => String(feature.properties.borocode) === code), generated = [...generatedBuildingIds.values()].filter(borough => borough === code).length;
  const sourceBuildingCount = template.coverage.boroughs.find(borough => borough.code === Number(code)).sourceBuildingCount;
  return { code: Number(code), name, boundaryImported: true, landAreaKm2: round(boundary.properties.landAreaM2 / 1e6, 6), municipalAreaKm2: round(boundary.properties.municipalAreaM2 / 1e6, 6), sourceBuildingCount, generatedBuildingCount: generated, missingBuildingCount: Math.max(0, sourceBuildingCount - generated), generatedLandKm2: round(boundary.properties.landAreaM2 / 1e6, 6), generatedLandPercent: 100, completedPlayableAreaKm2: null };
});
const coverage = {
  ...template.coverage, status: 'partial-citywide-geographic-foundation', boundaryBoroughs: 5, generatedBoroughs: boroughCoverage.filter(borough => borough.generatedBuildingCount).length,
  generatedTileAreaKm2: tiles.length * 256 ** 2 / 1e6, generatedLandKm2: template.coverage.landAreaKm2,
  sourceBuildingCount: catalogs.buildings.data.records, queriedBuildingCount: catalogs.buildings.data.records,
  generatedBuildingCount: generatedBuildingIds.size, generatedBuildingPartCount: summed('generatedBuildingPartCount'),
  missingBuildingCount: catalogs.buildings.data.records - generatedBuildingIds.size,
  buildingAccuracy: { A: 0, B: 0, C: coverageParts.reduce((sum, coverage) => sum + coverage.buildingAccuracy.C, 0), D: coverageParts.reduce((sum, coverage) => sum + coverage.buildingAccuracy.D, 0) },
  queriedRoadSegmentCount: catalogs.roads.data.records, generatedRoadSegmentCount: summed('generatedRoadSegmentCount'), drivableRoadSegmentCount: summed('drivableRoadSegmentCount'),
  availableTileCount: tiles.length, missingTileCount: 0, terrainSampleCount: terrain.columns * terrain.rows, missingTerrainSamples: terrain.missingSamples,
  boroughs: boroughCoverage,
  limitations: ['Citywide source footprint/road geometry and coarse DEM are imported; this is not a completed, photorealistic or fully connected playable city.', 'Placeholder triangles, invalid source geometry, unsupported road classes, bridges and tunnels are excluded or non-drivable and recorded per chunk.', 'USGS exports select 1-arc-second source DEMs at a 32m output spacing; finer pilot terrain is not substituted into this citywide build.', '32m land mesh masks conservatively approximate shorelines; exact DCP source rings are preserved.', 'Building heights come from official source feet; unavailable heights use a clearly marked estimate. Facades, roofs and entrances are estimated.', 'Source survey vintages vary; acquisition date does not imply current construction/survey completeness.', 'Building source feet subtype is unspecified; international feet introduce a documented 2ppm ambiguity versus US survey feet.']
};
delete coverage.url; delete coverage.bytes; delete coverage.sha256;
const boroughReceipt = await emit(join(output, 'boroughs.json'), boroughs);
const navigationReceipt = await emit(join(output, 'navigation.json'), { schemaVersion: WORLD_SCHEMA, projection: 'EPSG:32618', nodeIdKind: 'derived-coordinate-and-grade', connectivity: 'Common source endpoints with identical verified grade codes; no planar crossing auto-intersections, bridge or tunnel elevation invention.', nodes: [...nodes.values()], edges: [...edges.values()] });
const coverageReceipt = await emit(join(output, 'coverage.json'), coverage);
const provenanceReceipt = await emit(join(output, 'provenance.json'), { schemaVersion: WORLD_SCHEMA, acquiredAt: new Date().toISOString(), sources: primaryProvenance.sources, transformations: primaryProvenance.transformations, licensing: primaryProvenance.licensing, sourceCatalogs: Object.fromEntries(Object.entries(catalogs).map(([key, value]) => [key, { path: relative(root, value.path).replaceAll('\\', '/'), sha256: value.sha256, source: value.data.source, pages: value.data.pages }])), terrain: { receipt: terrain, sha256: digest(terrainBytes) }, chunks: chunkReceipts, partition: { source: relative(root, partitionPath).replaceAll('\\', '/'), sha256: digest(await readFile(partitionPath)), outsideOwnerParts: partition.outsideOwnerParts }, licenses: { nyc: NYC_OPEN_DATA_TERMS, usgs: sources.terrain.licenseUrl }, scope: coverage.status });
const manifest = { ...template, name: 'UGN New York City — citywide geographic foundation', spawn: chosenSpawn, selection: { projectedBounds: terrain.projectedBounds, bounds: [terrain.projectedBounds[0] - template.origin.easting, template.origin.northing - terrain.projectedBounds[3], terrain.projectedBounds[2] - template.origin.easting, template.origin.northing - terrain.projectedBounds[1]].map(value => round(value)), purpose: 'All-five-borough authoritative source geometry + coarse32m terrain; development staging, not a public release' }, boroughs: { url: 'boroughs.json', ...boroughReceipt }, navigation: { url: 'navigation.json', ...navigationReceipt }, coverage: { url: 'coverage.json', ...coverageReceipt, ...coverage }, provenance: { url: 'provenance.json', ...provenanceReceipt }, tiles: tiles.sort((a, b) => a.x - b.x || a.n - b.n) };
manifest.outputBytes = tiles.reduce((sum, tile) => sum + tile.bytes, 0) + boroughReceipt.bytes + navigationReceipt.bytes + coverageReceipt.bytes + provenanceReceipt.bytes;
manifest.compressedTileBytes = tiles.reduce((sum, tile) => sum + (tile.compressed?.bytes || 0), 0);
manifest.variantAssetBytes = manifest.outputBytes + manifest.compressedTileBytes;
manifest.outputBytesDefinition = 'Canonical JSON assets excluding this manifest; variantAssetBytes additionally counts gzip alternatives.';
await emit(join(output, 'manifest.json'), manifest);
build.complete = true; build.completedAt = new Date().toISOString(); build.output = relative(root, output).replaceAll('\\', '/'); build.outputBytes = manifest.outputBytes;
await emit(buildPath, build);
console.log(serial({ complete: true, tiles: tiles.length, buildings: coverage.generatedBuildingCount, roads: coverage.generatedRoadSegmentCount, output: build.output, outputBytes: manifest.outputBytes }).trim());

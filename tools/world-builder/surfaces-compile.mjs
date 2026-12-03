import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, resolve, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { utm18ToWgs84 } from '../../web/original/nyc/coordinates.mjs';
import { loadCatalog, catalogFeatures, geometryBounds } from './catalog.mjs';
import { atomic, digest, emit, json, serial, normalizeSurface, triangulateSurfaceCells, supportRoadParts, terrainSampler, tileBounds, intersectsBounds, sanitizeDerivedMesh } from './surfaces-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const world = resolve(root, option('--world', 'assets/world'));
const catalogRoot = resolve(root, option('--catalog-root', 'artifacts/nyc-planimetric/citywide-stable-rows'));
for (const path of [world, catalogRoot]) assert(relative(root, path) && !relative(root, path).startsWith('..'), 'Surface paths must remain within this checkout.');
const originalBytes = await readFile(join(world, 'manifest.json')), manifest = JSON.parse(originalBytes);
assert.equal(manifest.projection, 'EPSG:32618'); assert.equal(manifest.tileSize, 256);
const entries = new Map(manifest.tiles.map(entry => [entry.id, entry]));
const extent = [Math.min(...manifest.tiles.map(entry => entry.x)), Math.min(...manifest.tiles.map(entry => entry.n)), Math.max(...manifest.tiles.map(entry => entry.x)) + 1, Math.max(...manifest.tiles.map(entry => entry.n)) + 1];
const projectedExtent = extent.map(value => value * 256);
const geographicCorners = [[projectedExtent[0], projectedExtent[1]], [projectedExtent[0], projectedExtent[3]], [projectedExtent[2], projectedExtent[1]], [projectedExtent[2], projectedExtent[3]]].map(point => utm18ToWgs84(...point));
const geographicExtent = [Math.min(...geographicCorners.map(point => point.longitude)), Math.min(...geographicCorners.map(point => point.latitude)), Math.max(...geographicCorners.map(point => point.longitude)), Math.max(...geographicCorners.map(point => point.latitude))];
const catalogs = Object.fromEntries(await Promise.all(['roadbed', 'sidewalk'].map(async kind => [kind, await loadCatalog(join(catalogRoot, `${kind}-checkpoint.json`))])));
const baseFingerprint = digest(serial({ projection: manifest.projection, origin: manifest.origin, tiles: manifest.tiles.map(({ id, x, n, url, bytes, sha256, featureBounds }) => ({ id, x, n, url, bytes, sha256, featureBounds })) }));
const importId = digest(serial({ baseFingerprint, sourceCatalogs: Object.fromEntries(Object.entries(catalogs).map(([kind, catalog]) => [kind, catalog.sha256])), format: 'indexed-cell-mesh-original-packs-v1' })).slice(0, 16);
const prefix = `surfaces/planimetric-${importId}`, work = join(root, 'artifacts/nyc-planimetric/surfaces-work', importId), checkpointPath = join(work, 'checkpoint.json');
await mkdir(work, { recursive: true });
let checkpoint;
try { checkpoint = await json(checkpointPath); } catch (error) { if (error.code !== 'ENOENT') throw error; checkpoint = { schemaVersion: 1, baseFingerprint, importId, originalManifestSha256: digest(originalBytes), pages: {}, chunks: {}, archives: [], stats: {} }; }
assert.equal(checkpoint.baseFingerprint, baseFingerprint);
const chunkFor = id => { const [x, n] = id.split('_').map(Number); return `${extent[0] + Math.floor((x - extent[0]) / 16) * 16}_${extent[1] + Math.floor((n - extent[1]) / 16) * 16}`; };
const chunks = new Map();
for (const entry of entries.values()) { const chunk = chunkFor(entry.id); if (!chunks.has(chunk)) chunks.set(chunk, []); chunks.get(chunk).push(entry); }

for (const [kind, catalog] of Object.entries(catalogs)) {
  checkpoint.stats[kind] ||= { sourceRecords: 0, sourceParts: 0, selectedSourceParts: 0, sourceVertices: 0, sourceHoles: 0, cellFragments: 0, clippedTriangles: 0, selectedAreaM2: 0, maximumTriangulationAreaDifferenceM2: 0 };
  const stats = checkpoint.stats[kind];
  for (const page of catalog.data.pages) {
    const key = `${kind}:${page.offset}`;
    if (checkpoint.pages[key]) { assert.equal(checkpoint.pages[key].sourceSha256, page.sha256); continue; }
    const packed = await readFile(join(catalog.base, page.path)); assert.equal(digest(packed), page.sha256);
    const raw = gunzipSync(packed); assert.equal(digest(raw), page.uncompressedSha256);
    const lines = raw.toString('utf8').trimEnd().split('\n'); assert.equal(lines.length, page.records);
    const archiveFeatures = [], fragments = [], pageStats = { sourceRecords: 0, sourceParts: 0, selectedSourceParts: 0, sourceVertices: 0, sourceHoles: 0, cellFragments: 0, clippedTriangles: 0, selectedAreaM2: 0, maximumTriangulationAreaDifferenceM2: 0 };
    for (const line of lines) {
      const feature = JSON.parse(line); pageStats.sourceRecords++;
      const sourceParts = feature.geometry?.type === 'MultiPolygon' ? feature.geometry.coordinates.length : 1;
      pageStats.sourceParts += sourceParts;
      if (!intersectsBounds(geometryBounds(feature.geometry), geographicExtent)) continue;
      for (const surface of normalizeSurface(feature, kind, catalog.data.source)) {
        const result = triangulateSurfaceCells(surface, entries, extent);
        if (!result.cells.size) continue;
        const featureIndex = archiveFeatures.length, featureSha256 = digest(serial(surface));
        archiveFeatures.push(surface);
        pageStats.selectedSourceParts++; pageStats.sourceVertices += surface.polygon.reduce((sum, ring) => sum + ring.length, 0); pageStats.sourceHoles += surface.polygon.length - 1;
        pageStats.maximumTriangulationAreaDifferenceM2 = Math.max(pageStats.maximumTriangulationAreaDifferenceM2, result.validation.areaDifferenceM2);
        pageStats.selectedAreaM2 += result.validation.retainedCellAreaM2;
        const { polygon, geographicPolygon, ...metadata } = surface;
        for (const [tileId, mesh] of result.cells) { fragments.push({ tileId, fragment: { ...metadata, mesh }, featureIndex, featureSha256 }); pageStats.cellFragments++; pageStats.clippedTriangles += mesh.indices.length / 3; }
      }
    }
    let archive = null;
    if (archiveFeatures.length) {
      const archiveRaw = Buffer.from(serial({ schemaVersion: 1, projection: 'EPSG:32618', geographicCrs: 'EPSG:4326', source: catalog.data.source, features: archiveFeatures })), bytes = gzipSync(archiveRaw, { level: 9 });
      const url = `${prefix}/originals/${kind}-${String(page.offset).padStart(10, '0')}.json.gz`;
      await atomic(join(world, url), bytes);
      archive = { url, encoding: 'gzip', bytes: bytes.length, sha256: digest(bytes), uncompressedBytes: archiveRaw.length, uncompressedSha256: digest(archiveRaw), features: archiveFeatures.length, kind, sourceOffset: page.offset };
      checkpoint.archives.push(archive);
      const buckets = new Map();
      for (const entry of fragments) {
        const chunk = chunkFor(entry.tileId); if (!buckets.has(chunk)) buckets.set(chunk, []);
        entry.fragment.sourceGeometry = { ...archive, featureId: entry.fragment.id, featureIndex: entry.featureIndex, featureSha256: entry.featureSha256 };
        buckets.get(chunk).push({ tileId: entry.tileId, surface: entry.fragment });
      }
      for (const [chunk, records] of buckets) {
        const path = `spool/${chunk}/${kind}-${page.offset}.ndjson.gz`, bytes = gzipSync(records.map(serial).join(''));
        await atomic(join(work, path), bytes);
        (checkpoint.chunks[chunk] ||= []).push({ path, bytes: bytes.length, sha256: digest(bytes), records: records.length });
      }
    }
    for (const [name, value] of Object.entries(pageStats)) stats[name] = name.startsWith('maximum') ? Math.max(stats[name], value) : stats[name] + value;
    checkpoint.pages[key] = { sourceSha256: page.sha256, stats: pageStats, archive };
    await emit(checkpointPath, checkpoint);
    if (stats.sourceRecords % 10000 === 0 || stats.sourceRecords === catalog.data.records) console.log(`Surface source ${kind}: ${stats.sourceRecords}/${catalog.data.records} rows; ${stats.selectedSourceParts} selected originals; ${stats.cellFragments} cell fragments`);
  }
  assert.equal(stats.sourceRecords, catalog.data.records);
}
if (args.includes('--prepare-only')) { console.log(serial({ prepared: true, work: relative(root, work), stats: checkpoint.stats }).trim()); process.exit(0); }

// Read the small authoritative street catalog rather than rebuilding or parsing
// the 1.3GB immutable footprint tiles. Cross-owner segments are indexed to every
// relevant cell with a48m corridor margin plus half the source street width.
const supportCatalog = await loadCatalog(resolve(root, option('--support-catalog', 'artifacts/nyc-citywide/roads-checkpoint.json')));
const terrain = await terrainSampler(resolve(root, option('--terrain-grid', 'artifacts/nyc-citywide/terrain/citywide-receipt.json')));
const supportByTile = new Map(); let supportParts = 0;
for await (const feature of catalogFeatures(supportCatalog)) for (const road of supportRoadParts(feature, terrain.elevationAt)) {
  supportParts++;
  const margin = 48 + road.width / 2, b = road.bounds.map((value, index) => value + (index < 2 ? -margin : margin));
  for (let x = Math.max(extent[0], Math.floor(b[0] / 256)); x <= Math.min(extent[2] - 1, Math.floor(b[2] / 256)); x++) for (let n = Math.max(extent[1], Math.floor(b[1] / 256)); n <= Math.min(extent[3] - 1, Math.floor(b[3] / 256)); n++) {
    const id = `${x}_${n}`; if (!entries.has(id)) continue;
    (supportByTile.get(id) || (supportByTile.set(id, []), supportByTile.get(id))).push(road);
  }
}
console.log(`Indexed ${supportParts} eligible CSCL support parts to ${supportByTile.size} target cells.`);
const surfaceEntries = new Map(); let canonicalTileBytes = 0, compressedTileBytes = 0;
const emittedLayers = { roadbed: { cellFragments: 0, clippedTriangles: 0 }, sidewalk: { cellFragments: 0, clippedTriangles: 0 } };
let discardedZeroAreaTriangles = 0;
for (const [chunk, targetEntries] of chunks) {
  const perTile = new Map(targetEntries.map(entry => [entry.id, []]));
  for (const page of checkpoint.chunks[chunk] || []) {
    const bytes = await readFile(join(work, page.path)); assert.equal(digest(bytes), page.sha256);
    const lines = gunzipSync(bytes).toString('utf8').trimEnd().split('\n'); assert.equal(lines.length, page.records);
    for (const line of lines) { const record = JSON.parse(line); perTile.get(record.tileId).push(record.surface); }
  }
  for (const entry of targetEntries) {
    const surfaces = perTile.get(entry.id).flatMap(surface => {
      const cleaned = sanitizeDerivedMesh(surface.mesh); discardedZeroAreaTriangles += cleaned.discardedTriangles;
      if (!cleaned.mesh.indices.length) return [];
      emittedLayers[surface.kind].cellFragments++; emittedLayers[surface.kind].clippedTriangles += cleaned.mesh.indices.length / 3;
      return [{ ...surface, mesh: cleaned.mesh, subCode: surface.properties.subCode, featureCode: surface.properties.featureCode }];
    }).sort((a, b) => a.id.localeCompare(b.id));
    assert.equal(new Set(surfaces.map(surface => surface.id)).size, surfaces.length);
    const bounds = surfaces.reduce((b, surface) => [Math.min(b[0], surface.bounds[0]), Math.min(b[1], surface.bounds[1]), Math.max(b[2], surface.bounds[2]), Math.max(b[3], surface.bounds[3])], [Infinity, Infinity, -Infinity, -Infinity]);
    const payload = { schemaVersion: 1, tileId: entry.id, projection: 'EPSG:32618', coverage: { roadbed: true, sidewalk: true }, captureYear: 2022, sourceFeatureBounds: surfaces.length ? bounds : null, renderedBounds: tileBounds(entry.x, entry.n), surfaces, supportRoads: supportByTile.get(entry.id) || [], verticalPlacement: 'estimated-dem-drape', verticalGeometryVerified: false, supportPolicy: 'Render only land triangles within conservative verified-CSCL ground corridors. No new navigation edges or bridge/tunnel grade inference.' };
    const raw = Buffer.from(serial(payload)), packed = gzipSync(raw, { level: 9 }), url = `${prefix}/tiles/${entry.id}.json`, compressedURL = url + '.gz';
    await atomic(join(world, url), raw); await atomic(join(world, compressedURL), packed);
    const receipt = { url, bytes: raw.length, sha256: digest(raw), compressed: { url: compressedURL, bytes: packed.length, sha256: digest(packed), encoding: 'gzip' }, roadbed: surfaces.filter(surface => surface.kind === 'roadbed').length, sidewalk: surfaces.filter(surface => surface.kind === 'sidewalk').length, coverage: payload.coverage };
    surfaceEntries.set(entry.id, receipt); canonicalTileBytes += raw.length; compressedTileBytes += packed.length;
  }
  console.log(`Emitted surface chunk ${chunk}; ${surfaceEntries.size}/${entries.size} cells, ${(canonicalTileBytes / 1e6).toFixed(1)} MB canonical sidecars.`);
}
const archiveBytes = checkpoint.archives.reduce((sum, archive) => sum + archive.bytes, 0);
const sources = Object.fromEntries(Object.entries(catalogs).map(([kind, catalog]) => [kind, { ...catalog.data.source, catalogPath: relative(root, catalog.path).replaceAll('\\', '/'), catalogSha256: catalog.sha256, complete: true }]));
const provenance = { schemaVersion: 1, sources, archives: checkpoint.archives, sourceCatalogPages: Object.fromEntries(Object.entries(catalogs).map(([kind, catalog]) => [kind, catalog.data.pages])), support: { source: supportCatalog.data.source, catalogSha256: supportCatalog.sha256, terrainReceiptSha256: terrain.sha256, eligibleParts: supportParts, selection: 'STATUS2, both endpoint level13, drivable classes1/2/8/10/13 or NV pedestrian candidates5/6/7/10 excluding NONPED V. Interior grade/access remains unverified.', pedestrianMetadata: 'https://s-media.nyc.gov/agencies/dcp/assets/files/pdf/data-tools/bytes/lion_metadata.pdf' }, transformations: { projectedCrs: 'EPSG:32618', originalGeography: 'Complete original EPSG:4326 rings/holes preserved losslessly in gzip feature packs; each source part stored once per target world.', sourceProjectionSerialization: '1mm', triangulation: 'Three.js0.185.1 Earcut; once per complete polygon including holes; source rings unchanged.', displayGeometry: 'Earcut triangles clipped to each256m cell without simplification; derived intersection vertices serialized to1micrometre; noZ added by compiler.', vertical: 'Runtime estimated USGS DEM drape with land+CSCL support clipping; not measured roadbed/sidewalk elevation, bridge structure or new drivability.' }, baseWorld: { fingerprint: baseFingerprint, originalManifestSha256: checkpoint.originalManifestSha256, canonicalBuildingTilesChanged: false }, licensing: { nyc: { license: 'NYC-Open-Data-Terms', licenseURL: 'https://opendata.cityofnewyork.us/overview/#termsofuse', metadataLicenseId: null } } };
const provenanceURL = `${prefix}/provenance.json`, provenanceReceipt = await emit(join(world, provenanceURL), provenance);
const summary = { schemaVersion: 1, importId, status: 'complete-source-selection-vertically-estimated-surfaces', projection: 'EPSG:32618', captureYear: 2022, tiles: entries.size, sourceCoverage: { roadbed: true, sidewalk: true }, layers: Object.fromEntries(Object.entries(checkpoint.stats).map(([kind, stats]) => [kind, { ...stats, ...emittedLayers[kind] }])), canonicalTileBytes, compressedTileBytes, losslessOriginalArchiveBytes: archiveBytes, archiveCount: checkpoint.archives.length, originalSourceParts: checkpoint.archives.reduce((sum, archive) => sum + archive.features, 0), supportSourceParts: supportParts, supportedCellCount: supportByTile.size, verifiedVerticalSurfaceCount: 0, inferredBridgeCount: 0, navigationChanges: 0, ...(discardedZeroAreaTriangles ? { derivedZeroAreaTrianglesDiscarded: discardedZeroAreaTriangles } : {}), limitations: ['2022 planimetric capture; source updated2024, not a current ground survey.', 'Complete source selection is distinct from known ground support or pedestrian access.', 'Ungraded source polygons do not verify bridges, tunnels or elevated decks.', 'Unsupported triangles are omitted by runtime and counted; original geometry remains available in the source archive.'] };
const summaryURL = `${prefix}/summary.json`, summaryReceipt = await emit(join(world, summaryURL), summary);
const staged = { ...manifest, tiles: manifest.tiles.map(entry => ({ ...entry, surfaces: surfaceEntries.get(entry.id) })), surfaces: { schemaVersion: 1, importId, summary: { url: summaryURL, ...summaryReceipt }, provenance: { url: provenanceURL, ...provenanceReceipt } }, surfaceAssetBytes: canonicalTileBytes + archiveBytes + provenanceReceipt.bytes + summaryReceipt.bytes, surfaceCompressedBytes: compressedTileBytes };
staged.totalVariantAssetBytes = (manifest.variantAssetBytes ?? manifest.outputBytes) + staged.surfaceAssetBytes + staged.surfaceCompressedBytes;
staged.surfaceBytesDefinition = 'surfaceAssetBytes counts canonical cell JSON, compressed-only lossless original archives, summary and provenance; surfaceCompressedBytes adds gzip cell alternatives. Base outputBytes/variantAssetBytes unchanged. Master manifest excluded.';
const stagePath = join(work, 'staged-manifest.json'); await emit(stagePath, staged);
if (args.includes('--stage-only')) { console.log(serial({ staged: true, manifest: relative(root, stagePath), summary }).trim()); process.exit(0); }
const validation = spawnSync(process.execPath, [join(root, 'tools/world-builder/surfaces-validate.mjs'), '--world', world, '--manifest', stagePath, ...(entries.size > 25 ? ['--allow-large'] : [])], { cwd: root, encoding: 'utf8', windowsHide: true });
if (validation.stdout) process.stdout.write(validation.stdout); if (validation.stderr) process.stderr.write(validation.stderr);
assert.equal(validation.status, 0, 'Surface validation failed; the active manifest was not changed.');
await atomic(join(work, 'validation.json'), validation.stdout);
const current = await readFile(join(world, 'manifest.json')); assert.equal(digest(current), digest(originalBytes), 'World manifest changed concurrently; surface files are staged but not activated.');
const backup = join(root, 'artifacts/nyc-planimetric/integration-backups', `${digest(originalBytes)}.manifest.json`); await atomic(backup, originalBytes);
await atomic(join(world, 'manifest.json'), await readFile(stagePath));
checkpoint.activated = true; checkpoint.activatedAt = new Date().toISOString(); checkpoint.newManifestSha256 = digest(await readFile(stagePath)); checkpoint.backupManifest = relative(root, backup).replaceAll('\\', '/'); await emit(checkpointPath, checkpoint);
console.log(serial({ activated: true, world: relative(root, world), manifestSha256: checkpoint.newManifestSha256, surfaceAssetBytes: staged.surfaceAssetBytes, surfaceCompressedBytes: staged.surfaceCompressedBytes, totalVariantAssetBytes: staged.totalVariantAssetBytes, summary, backup: checkpoint.backupManifest }).trim());

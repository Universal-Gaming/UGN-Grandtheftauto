import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { Earcut } from 'three/src/extras/Earcut.js';
import { wgs84ToUtm18 } from '../../web/original/nyc/coordinates.mjs';
import { clipRingToRectangle, pointInRing } from './geometry.mjs';
import { digest, serial, safeAsset, stablePolygonArea, triangleArea, tileBounds } from './surfaces-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const directory = resolve(root, option('--world', 'assets/world')), manifestPath = resolve(root, option('--manifest', `${directory}/manifest.json`));
const manifestBytes = await readFile(manifestPath), manifest = JSON.parse(manifestBytes);
if (!manifest.surfaces) {
  assert(!manifest.tiles.some(entry => entry.surfaces), 'Surface tile refs exist without global provenance.');
  console.log(serial({ status: 'not-installed', world: directory }).trim()); process.exit(0);
}
assert.equal(manifest.projection, 'EPSG:32618'); assert.equal(manifest.tileSize, 256);
assert.equal(manifest.surfaces.schemaVersion, 1);
let verifiedAssetBytes = 0, compressedTileBytes = 0, maximumProjectionErrorMeters = 0;
async function asset(receipt, count = true) {
  const bytes = await readFile(safeAsset(directory, receipt.url));
  assert.equal(bytes.length, receipt.bytes, `Surface asset byte count changed: ${receipt.url}`);
  assert.equal(digest(bytes), receipt.sha256, `Surface asset SHA256 changed: ${receipt.url}`);
  if (count) verifiedAssetBytes += bytes.length;
  return bytes;
}
const summary = JSON.parse(await asset(manifest.surfaces.summary)), provenance = JSON.parse(await asset(manifest.surfaces.provenance));
assert.equal(summary.captureYear, 2022); assert.equal(summary.tiles, manifest.tiles.length);
assert.equal(summary.verifiedVerticalSurfaceCount, 0); assert.equal(summary.inferredBridgeCount, 0); assert.equal(summary.navigationChanges, 0);
for (const kind of ['roadbed', 'sidewalk']) {
  const source = provenance.sources[kind];
  assert(source.complete && source.author && source.sourceVersion && source.metadataSha256 && source.captureYear === 2022);
  assert.equal(source.license, 'NYC-Open-Data-Terms'); assert.equal(source.metadataLicenseId, null);
  assert(source.licenseURL.startsWith('https://opendata.cityofnewyork.us/'));
  assert.equal(summary.layers[kind].sourceRecords, source.count, 'Incomplete catalog cannot establish complete spatial selection.');
  assert(source.id === (kind === 'roadbed' ? 'i36f-5ih7' : '52n9-sdep'));
}
const extent = [Math.min(...manifest.tiles.map(entry => entry.x)) * 256, Math.min(...manifest.tiles.map(entry => entry.n)) * 256, (Math.max(...manifest.tiles.map(entry => entry.x)) + 1) * 256, (Math.max(...manifest.tiles.map(entry => entry.n)) + 1) * 256];
assert.equal(manifest.tiles.length, (extent[2] - extent[0]) * (extent[3] - extent[1]) / 256 ** 2, 'This validator expects a complete rectangular tile selection.');
const parts = new Map(), archiveReceipts = new Map();
const counts = { roadbed: { originals: 0, holes: 0, fragments: 0, triangles: 0 }, sidewalk: { originals: 0, holes: 0, fragments: 0, triangles: 0 } };
function clippedArea(polygon) {
  const outer = clipRingToRectangle(polygon[0], extent); if (outer.length < 4) return 0;
  const holes = polygon.slice(1).map(ring => clipRingToRectangle(ring, extent)).filter(ring => ring.length >= 4);
  return stablePolygonArea([outer, ...holes]);
}
function holeProbe(ring) {
  const points = ring.slice(0, -1), origin = points[0], flat = points.flatMap(point => [point[0] - origin[0], point[1] - origin[1]]), triangles = Earcut.triangulate(flat, [], 2);
  for (let i = 0; i < triangles.length; i += 3) {
    const triangle = [points[triangles[i]], points[triangles[i + 1]], points[triangles[i + 2]]];
    if (triangleArea(...triangle) < 1e-12) continue;
    const point = [(triangle[0][0] + triangle[1][0] + triangle[2][0]) / 3, (triangle[0][1] + triangle[1][1] + triangle[2][1]) / 3];
    if (pointInRing(point, ring)) return point;
  }
  return null;
}
for (const archive of provenance.archives) {
  assert(!archiveReceipts.has(archive.url)); archiveReceipts.set(archive.url, archive);
  const packed = await asset(archive); assert.equal(archive.encoding, 'gzip');
  const raw = gunzipSync(packed); assert.equal(raw.length, archive.uncompressedBytes); assert.equal(digest(raw), archive.uncompressedSha256);
  const pack = JSON.parse(raw); assert.equal(pack.features.length, archive.features);
  assert.equal(pack.projection, 'EPSG:32618'); assert.equal(pack.geographicCrs, 'EPSG:4326');
  for (let index = 0; index < pack.features.length; index++) {
    const feature = pack.features[index], source = provenance.sources[feature.kind];
    assert(source); assert(!parts.has(feature.id), `Original source part stored more than once: ${feature.id}`);
    assert.equal(feature.sourceDatasetId, source.id); assert.equal(feature.sourceVersion, source.sourceVersion); assert.equal(feature.captureYear, 2022);
    assert(feature.sourceRecordId && feature.id.startsWith(`${source.id}:${feature.sourceRecordId}:`));
    assert.equal(feature.verticalGeometryVerified, false); assert.equal(feature.verticalEstimated, true); assert.equal(feature.verticalPlacement, 'estimated-dem-drape');
    assert.equal(feature.polygon.length, feature.geographicPolygon.length);
    let perimeter = 0;
    for (let ringIndex = 0; ringIndex < feature.polygon.length; ringIndex++) {
      const geographic = feature.geographicPolygon[ringIndex], projected = feature.polygon[ringIndex];
      assert.equal(projected.length, geographic.length); assert(projected.length >= 4); assert.deepEqual(projected[0], projected.at(-1)); assert.deepEqual(geographic[0], geographic.at(-1));
      for (let i = 0; i < geographic.length; i++) {
        assert(geographic[i].length >= 2 && Number.isFinite(geographic[i][0]) && Number.isFinite(geographic[i][1]));
        const expected = wgs84ToUtm18(...geographic[i]), error = Math.hypot(expected.easting - projected[i][0], expected.northing - projected[i][1]);
        maximumProjectionErrorMeters = Math.max(maximumProjectionErrorMeters, error); assert(error < .00071, 'Surface source projection differs beyond1mm serialization.');
        if (i) perimeter += Math.hypot(projected[i][0] - projected[i - 1][0], projected[i][1] - projected[i - 1][1]);
      }
    }
    const expectedArea = clippedArea(feature.polygon);
    assert(expectedArea > 0, 'An archived source original has no area in this target world.');
    parts.set(feature.id, { kind: feature.kind, archiveURL: archive.url, archiveSha256: archive.sha256, index, featureSha256: digest(serial(feature)), expectedArea, actualArea: 0, tolerance: Math.max(.000001, perimeter * .000002, expectedArea * 1e-8), holeProbes: feature.polygon.slice(1).map(holeProbe).filter(Boolean), subCode: feature.properties.subCode });
    counts[feature.kind].originals++; counts[feature.kind].holes += feature.polygon.length - 1;
  }
}
let supportParts = 0, verifiedHoleProbes = 0, largestSidecarBytes = 0;
const supportIds = new Set();
function pointInTriangle(point, x0, y0, x1, y1, x2, y2) {
  const a = (x1 - x0) * (point[1] - y0) - (y1 - y0) * (point[0] - x0);
  const b = (x2 - x1) * (point[1] - y1) - (y2 - y1) * (point[0] - x1);
  const c = (x0 - x2) * (point[1] - y2) - (y0 - y2) * (point[0] - x2);
  return a > 1e-10 && b > 1e-10 && c > 1e-10 || a < -1e-10 && b < -1e-10 && c < -1e-10;
}
for (const entry of manifest.tiles) {
  assert(entry.surfaces, `Missing authoritative surface completeness record: ${entry.id}`);
  const raw = await asset(entry.surfaces), tile = JSON.parse(raw); largestSidecarBytes = Math.max(largestSidecarBytes, raw.length);
  if (entry.surfaces.compressed) { const packed = await asset(entry.surfaces.compressed, false); compressedTileBytes += packed.length; const decoded = gunzipSync(packed); assert.equal(decoded.length, raw.length); assert.equal(digest(decoded), digest(raw)); }
  assert.equal(tile.tileId, entry.id); assert.equal(tile.projection, 'EPSG:32618'); assert.deepEqual(tile.renderedBounds, tileBounds(entry.x, entry.n));
  assert.deepEqual(tile.coverage, { roadbed: true, sidewalk: true }); assert.deepEqual(entry.surfaces.coverage, tile.coverage);
  assert.equal(tile.verticalGeometryVerified, false); assert.equal(tile.verticalPlacement, 'estimated-dem-drape');
  const seen = new Set();
  for (const surface of tile.surfaces) {
    assert(!seen.has(surface.id), 'Duplicate surface part within one cell.'); seen.add(surface.id);
    const original = parts.get(surface.id); assert(original, 'Derived geometry has no preserved source original.');
    const ref = surface.sourceGeometry;
    assert.equal(ref.url, original.archiveURL); assert.equal(ref.sha256, original.archiveSha256); assert.equal(ref.featureIndex, original.index); assert.equal(ref.featureId, surface.id); assert.equal(ref.featureSha256, original.featureSha256);
    assert.equal(surface.kind, original.kind); assert.equal(surface.subCode, original.subCode); assert.equal(surface.captureYear, 2022); assert.equal(surface.verticalGeometryVerified, false); assert.equal(surface.verticalEstimated, true);
    assert.equal(surface.sourceVersion, provenance.sources[surface.kind].sourceVersion);
    assert(!surface.polygon && !surface.geographicPolygon, 'Runtime payload must use indexed cell geometry and deduplicated original archive.');
    const { positions, indices } = surface.mesh; assert(positions.length % 2 === 0 && indices.length % 3 === 0);
    const rectangle = tile.renderedBounds;
    for (let i = 0; i < positions.length; i += 2) assert(Number.isFinite(positions[i]) && Number.isFinite(positions[i + 1]) && positions[i] >= rectangle[0] - .000001 && positions[i] <= rectangle[2] + .000001 && positions[i + 1] >= rectangle[1] - .000001 && positions[i + 1] <= rectangle[3] + .000001, 'Derived surface escaped its rendered cell.');
    for (const index of indices) assert(Number.isInteger(index) && index >= 0 && index < positions.length / 2);
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 2, b = indices[i + 1] * 2, c = indices[i + 2] * 2;
      const x0 = positions[a], y0 = positions[a + 1], x1 = positions[b], y1 = positions[b + 1], x2 = positions[c], y2 = positions[c + 1];
      const area = Math.abs((x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)) / 2;
      assert(area > 0, 'Degenerate derived surface triangle.'); original.actualArea += area;
      if (original.holeProbes.length) {
        const xmin = Math.min(x0, x1, x2), xmax = Math.max(x0, x1, x2), ymin = Math.min(y0, y1, y2), ymax = Math.max(y0, y1, y2);
        for (const point of original.holeProbes) {
          // Bounding-box rejection proves exclusion before an exact barycentric
          // test and avoids allocations across tens of millions of triangles.
          if (point[0] >= xmin && point[0] <= xmax && point[1] >= ymin && point[1] <= ymax) assert(!pointInTriangle(point, x0, y0, x1, y1, x2, y2), `Derived triangle filled a preserved source hole: ${surface.id}`);
          verifiedHoleProbes++;
        }
      }
    }
    counts[surface.kind].fragments++; counts[surface.kind].triangles += indices.length / 3;
  }
  assert.equal(entry.surfaces.roadbed, tile.surfaces.filter(surface => surface.kind === 'roadbed').length); assert.equal(entry.surfaces.sidewalk, tile.surfaces.filter(surface => surface.kind === 'sidewalk').length);
  for (const road of tile.supportRoads) {
    assert(road.id && road.sourceId && road.sourceRecordId && road.points.length >= 2 && road.width > 0 && road.width < 150);
    assert.equal(road.sourceStatus, '2'); assert.equal(road.fromLevel, 13); assert.equal(road.toLevel, 13); assert.equal(road.verticalGeometryVerified, true); assert.equal(road.hasCompleteElevationProfile, true);
    const drivable = ['FT', 'TF', 'TW'].includes(road.oneway) && [1, 2, 8, 10, 13].includes(road.classification), pedestrian = road.oneway === 'NV' && [5, 6, 7, 10].includes(road.classification) && road.nonped !== 'V';
    assert.equal(road.drivable, drivable); assert.equal(road.pedestrianCandidate, pedestrian); assert(drivable || pedestrian);
    assert.equal(road.pedestrianAccessibleCandidate, road.nonped === 'D' || pedestrian);
    assert(road.points.every(point => point.length === 3 && point.every(Number.isFinite)));
    supportParts++; supportIds.add(road.id);
  }
}
let maximumAreaDifferenceM2 = 0;
for (const [id, part] of parts) { const error = Math.abs(part.expectedArea - part.actualArea); maximumAreaDifferenceM2 = Math.max(maximumAreaDifferenceM2, error); assert(error <= part.tolerance, `Clipped triangle area differs from retained source including holes: ${id}, error${error}, tolerance${part.tolerance}`); }
for (const kind of ['roadbed', 'sidewalk']) {
  assert.equal(counts[kind].originals, summary.layers[kind].selectedSourceParts); assert.equal(counts[kind].holes, summary.layers[kind].sourceHoles); assert.equal(counts[kind].fragments, summary.layers[kind].cellFragments); assert.equal(counts[kind].triangles, summary.layers[kind].clippedTriangles);
}
assert.equal(parts.size, summary.originalSourceParts); assert.equal(verifiedAssetBytes, manifest.surfaceAssetBytes); assert.equal(compressedTileBytes, manifest.surfaceCompressedBytes);
assert.equal(manifest.totalVariantAssetBytes, (manifest.variantAssetBytes ?? manifest.outputBytes) + manifest.surfaceAssetBytes + manifest.surfaceCompressedBytes);
assert(verifiedAssetBytes + compressedTileBytes < 20 * 1024 ** 2 || args.includes('--allow-large'), 'Pilot surface assets exceed20MiB; inspect measured bytes before raising the budget.');
console.log(JSON.stringify({ status: 'passed', tiles: manifest.tiles.length, sourceOriginals: parts.size, counts, archivedOriginals: archiveReceipts.size, supportPartReferences: supportParts, uniqueSupportParts: supportIds.size, verifiedHoleTriangleTests: verifiedHoleProbes, maximumProjectionErrorMeters, maximumAreaDifferenceM2, largestSidecarBytes, verifiedSurfaceAssetBytes: verifiedAssetBytes, compressedTileBytes, verifiedSurfaceVariantBytes: verifiedAssetBytes + compressedTileBytes, baseCanonicalAssetBytesUnchanged: manifest.outputBytes, manifestSha256: digest(manifestBytes) }, null, 2));

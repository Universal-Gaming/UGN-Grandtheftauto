import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { bounds, clippedPolygonArea, polygonArea, projectPoint, round, validateRing } from './geometry.mjs';
import { clipRingToRectangle } from './geometry.mjs';
import { Earcut } from 'three/src/extras/Earcut.js';

export const digest = value => createHash('sha256').update(value).digest('hex');
export const serial = value => JSON.stringify(value) + '\n';
export async function atomic(path, bytes) { await mkdir(dirname(path), { recursive: true }); await writeFile(path + '.part', bytes); await rename(path + '.part', path); }
export async function emit(path, value) { const bytes = Buffer.from(serial(value)); await atomic(path, bytes); return { bytes: bytes.length, sha256: digest(bytes) }; }
export async function json(path) { return JSON.parse(await readFile(path, 'utf8')); }
export function safeAsset(directory, path) { const absolute = resolve(directory, path); assert(absolute.startsWith(resolve(directory) + sep), 'Surface asset escaped its world directory.'); return absolute; }
export const tileBounds = (x, n) => [x * 256, n * 256, (x + 1) * 256, (n + 1) * 256];
export const intersectsBounds = (a, b) => a[2] >= b[0] && a[0] <= b[2] && a[3] >= b[1] && a[1] <= b[3];

export function normalizeSurface(feature, kind, source) {
  assert.equal(feature.type, 'Feature');
  const p = feature.properties, recordId = String(p.soda_row_id || '');
  assert(recordId, 'A planimetric source row has no stable Socrata system ID.');
  const parts = feature.geometry?.type === 'MultiPolygon' ? feature.geometry.coordinates : feature.geometry?.type === 'Polygon' ? [feature.geometry.coordinates] : [];
  assert(parts.length, `Unexpected ${kind} source geometry: ${recordId}`);
  return parts.map((geographicPolygon, part) => {
    geographicPolygon.forEach((ring, index) => {
      const name = `${kind}:${recordId}:${part}:${index}`;
      assert(Array.isArray(ring) && ring.length >= 4, `Invalid source ring: ${name}`);
      assert(ring.every(point => point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]) && point[0] >= -180 && point[0] <= 180 && point[1] >= -90 && point[1] <= 90), `Invalid WGS84 source position: ${name}`);
      assert.deepEqual(ring[0], ring.at(-1), `Unclosed source ring: ${name}`);
      // Small legitimate planimetric slivers can cancel to zero when absolute
      // longitude/latitude products are subtracted. Translate before shoelace.
      assert(stablePolygonArea([ring]) > 0, `Degenerate source ring: ${name}`);
    });
    const polygon = geographicPolygon.map(ring => ring.map(projectPoint)), b = bounds(polygon.flat());
    assert(stablePolygonArea(polygon) > 0, `Non-positive projected ${kind} area: ${recordId}:${part}`);
    return {
      id: `${source.id}:${recordId}:${part}`, kind, sourceId: p.source_id ?? null,
      sourceRecordId: recordId, sourceDatasetId: source.id, sourceVersion: source.sourceVersion,
      captureYear: source.captureYear, polygon, geographicPolygon, bounds: b.map(value => round(value)),
      verticalGeometryVerified: false, verticalEstimated: true, verticalPlacement: 'estimated-dem-drape',
      supportRequired: true, gradeClassification: 'Unclassified 2D source; no source Z, bridge layer or pedestrian-access assertion.',
      properties: { featureCode: p.feat_code ?? null, subCode: p.sub_code ?? null, status: p.status ?? null, sourceShapeLength: p.shape_leng ?? null, sourceShapeArea: p.shape_area ?? null }
    };
  });
}

export function surfaceCells(surface, entries, extent) {
  const b = surface.bounds, result = [];
  for (let x = Math.max(extent[0], Math.floor(b[0] / 256)); x <= Math.min(extent[2] - 1, Math.floor(b[2] / 256)); x++) {
    for (let n = Math.max(extent[1], Math.floor(b[1] / 256)); n <= Math.min(extent[3] - 1, Math.floor(b[3] / 256)); n++) {
      const id = `${x}_${n}`;
      if (entries.has(id) && clippedPolygonArea(surface.polygon, tileBounds(x, n)) > .000001) result.push(id);
    }
  }
  return result;
}

export function stablePolygonArea(rings) {
  const origin = rings[0][0];
  const area = ring => {
    let result = 0;
    for (let i = 1; i < ring.length; i++) result += (ring[i - 1][0] - origin[0]) * (ring[i][1] - origin[1]) - (ring[i][0] - origin[0]) * (ring[i - 1][1] - origin[1]);
    return Math.abs(result) / 2;
  };
  return area(rings[0]) - rings.slice(1).reduce((sum, ring) => sum + area(ring), 0);
}
export const triangleArea = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;

// Earcut runs once against the complete polygon including its holes. The
// derived display triangles are then clipped to cells; the original remains
// untouched in a separately checksummed, losslessly compressed feature pack.
export function sanitizeDerivedMesh(mesh) {
  let kept = null, discardedTriangles = 0;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = mesh.indices[i] * 2, b = mesh.indices[i + 1] * 2, c = mesh.indices[i + 2] * 2;
    const area = Math.abs((mesh.positions[b] - mesh.positions[a]) * (mesh.positions[c + 1] - mesh.positions[a + 1]) - (mesh.positions[b + 1] - mesh.positions[a + 1]) * (mesh.positions[c] - mesh.positions[a])) / 2;
    assert(Number.isFinite(area), 'Non-finite derived surface triangle.');
    if (area === 0) { kept ||= mesh.indices.slice(0, i); discardedTriangles++; }
    else if (kept) kept.push(mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]);
  }
  return { mesh: discardedTriangles ? { ...mesh, indices: kept } : mesh, discardedTriangles };
}

export function triangulateSurfaceCells(surface, entries, extent, { onSerializedDegenerate } = {}) {
  const origin = surface.polygon[0][0], coordinates = [], holes = [], points = [];
  surface.polygon.forEach((ring, index) => {
    if (index) holes.push(points.length);
    for (const point of ring.slice(0, -1)) { coordinates.push(point[0] - origin[0], point[1] - origin[1]); points.push(point); }
  });
  const indices = Earcut.triangulate(coordinates, holes, 2), cells = new Map();
  assert.equal(indices.length % 3, 0);
  let triangulatedArea = 0, retainedArea = 0;
  const add = (id, polygon) => {
    let mesh = cells.get(id);
    if (!mesh) { mesh = { positions: [], indices: [], vertices: new Map() }; cells.set(id, mesh); }
    const vertex = point => {
      // One-micrometre output serialization does not simplify any source ring.
      // Source projected vertices are already recorded to one millimetre.
      const e = round(point[0], 6), n = round(point[1], 6), key = `${e},${n}`;
      if (!mesh.vertices.has(key)) { mesh.vertices.set(key, mesh.positions.length / 2); mesh.positions.push(e, n); }
      return mesh.vertices.get(key);
    };
    for (let i = 1; i < polygon.length - 1; i++) {
      const area = triangleArea(polygon[0], polygon[i], polygon[i + 1]);
      if (area === 0) continue;
      const triangle = [vertex(polygon[0]), vertex(polygon[i]), vertex(polygon[i + 1])];
      if (new Set(triangle).size < 3) continue;
      const serialized = triangle.map(index => [mesh.positions[index * 2], mesh.positions[index * 2 + 1]]);
      if (triangleArea(...serialized) === 0) {
        onSerializedDegenerate?.({ sourceId: surface.id, tileId: id, originalTriangle: [polygon[0], polygon[i], polygon[i + 1]], serializedTriangle: serialized, originalAreaM2: area, serializedAreaM2: 0 });
        continue;
      }
      mesh.indices.push(...triangle); retainedArea += area;
    }
  };
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]], b = bounds(triangle);
    triangulatedArea += triangleArea(...triangle);
    const x0 = Math.max(extent[0], Math.floor(b[0] / 256)), x1 = Math.min(extent[2] - 1, Math.floor(b[2] / 256));
    const n0 = Math.max(extent[1], Math.floor(b[1] / 256)), n1 = Math.min(extent[3] - 1, Math.floor(b[3] / 256));
    for (let x = x0; x <= x1; x++) for (let n = n0; n <= n1; n++) {
      const id = `${x}_${n}`; if (!entries.has(id)) continue;
      const rectangle = tileBounds(x, n);
      if (b[0] >= rectangle[0] && b[1] >= rectangle[1] && b[2] <= rectangle[2] && b[3] <= rectangle[3]) add(id, triangle);
      else { const clipped = clipRingToRectangle([...triangle, triangle[0]], rectangle); if (clipped.length >= 4) add(id, clipped.slice(0, -1)); }
    }
  }
  const originalArea = stablePolygonArea(surface.polygon), error = Math.abs(originalArea - triangulatedArea);
  assert(error <= Math.max(.002, originalArea * 1e-7), `Triangulation changed area of ${surface.id}: ${originalArea} versus ${triangulatedArea}`);
  for (const [id, mesh] of cells) { delete mesh.vertices; if (!mesh.indices.length) cells.delete(id); }
  return { cells, validation: { originalAreaM2: originalArea, triangulatedAreaM2: triangulatedArea, retainedCellAreaM2: retainedArea, sourceTriangles: indices.length / 3, areaDifferenceM2: error } };
}

const validNumber = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
export function supportRoadParts(feature, elevationAt) {
  const p = feature.properties, fromLevel = Number(p.from_level_code), toLevel = Number(p.to_level_code), classification = Number(p.rw_type);
  const supportedGrade = String(p.status) === '2' && fromLevel === 13 && toLevel === 13;
  const drivable = supportedGrade && ['FT', 'TF', 'TW'].includes(p.trafdir) && [1, 2, 8, 10, 13].includes(classification);
  const pedestrianCandidate = supportedGrade && p.trafdir === 'NV' && [5, 6, 7, 10].includes(classification) && p.nonped !== 'V';
  if (!drivable && !pedestrianCandidate) return [];
  const sourceId = String(p.physicalid || ''), recordId = String(p.objectid || '');
  assert(sourceId && recordId, 'CSCL support road has no stable source identifiers.');
  const parts = feature.geometry?.type === 'MultiLineString' ? feature.geometry.coordinates : feature.geometry?.type === 'LineString' ? [feature.geometry.coordinates] : [];
  return parts.flatMap((line, part) => {
    if (line.length < 2) return [];
    const original = line.map(projectPoint), points = [];
    for (let i = 0; i < original.length - 1; i++) {
      const a = original[i], b = original[i + 1], count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 16));
      for (let j = 0; j < count; j++) { const e = round(a[0] + (b[0] - a[0]) * j / count), n = round(a[1] + (b[1] - a[1]) * j / count); points.push([e, n, elevationAt(e, n)]); }
    }
    points.push([...original.at(-1), elevationAt(...original.at(-1))]);
    if (!points.every(point => Number.isFinite(point[2]))) return [];
    const measuredWidth = validNumber(p.streetwidth) ? Number(p.streetwidth) * .3048 : null, width = measuredWidth > 0 && measuredWidth < 150 ? round(measuredWidth) : 8;
    return [{ id: `${sourceId}:${recordId}:${part}`, sourceId, sourceRecordId: recordId, sourceStatus: String(p.status), points, width, widthEstimated: !(measuredWidth > 0 && measuredWidth < 150), geographicPoints: line, bounds: bounds(points).map(value => round(value)), verticalGeometryVerified: true, hasCompleteElevationProfile: true, drivable, pedestrianCandidate, pedestrianAccessibleCandidate: p.nonped === 'D' || pedestrianCandidate, oneway: p.trafdir, fromLevel, toLevel, classification, nonped: p.nonped || null, groundEligibility: 'Conservative CSCL endpoint-grade/class corridor estimate; source does not independently verify interior grade or pedestrian access.', elevationProfileSource: 'Existing citywide USGS 3DEP 32m sampled grid; estimated terrain interpolation' }];
  });
}

export async function terrainSampler(receiptPath) {
  const bytes = await readFile(receiptPath), receipt = JSON.parse(bytes), grid = await readFile(resolve(dirname(receiptPath), receipt.grid.path));
  assert.equal(digest(grid), receipt.grid.sha256); assert.equal(grid.length, receipt.columns * receipt.rows * 4); assert.equal(receipt.projection, 'EPSG:32618');
  const elevationAt = (e, n) => {
    const u = (e - receipt.sampleOrigin[0]) / receipt.spacing, v = (receipt.sampleOrigin[1] - n) / receipt.spacing;
    if (u < 0 || v < 0 || u > receipt.columns - 1 || v > receipt.rows - 1) return null;
    const x = Math.min(receipt.columns - 2, Math.floor(u)), y = Math.min(receipt.rows - 2, Math.floor(v)), a = u - x, b = v - y;
    const values = [grid.readFloatLE((y * receipt.columns + x) * 4), grid.readFloatLE((y * receipt.columns + x + 1) * 4), grid.readFloatLE(((y + 1) * receipt.columns + x) * 4), grid.readFloatLE(((y + 1) * receipt.columns + x + 1) * 4)];
    if (values.some(value => !Number.isFinite(value))) return null;
    return round(values[0] * (1 - a) * (1 - b) + values[1] * a * (1 - b) + values[2] * (1 - a) * b + values[3] * a * b);
  };
  return { receipt, sha256: digest(bytes), elevationAt };
}

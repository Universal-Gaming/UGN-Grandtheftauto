import { projectedToWorld } from './coordinates.mjs';
import { pointInPolygon } from './navigation.mjs';

export const surfaceLift = Object.freeze({ roadbed: .055, sidewalk: .18 });
export const supportMargin = Object.freeze({ roadbed: 3, sidewalk: 14 });

export function createGroundSupport(layer, frameEasting, frameNorthing) {
  const cells = new Map(); let count = 0;
  for (const road of layer?.supportRoads ?? []) {
    if (road.verticalGeometryVerified !== true || road.hasCompleteElevationProfile !== true || Number(road.fromLevel) !== 13 || Number(road.toLevel) !== 13 || !(road.drivable === true || road.oneway === 'NV') || !road.points?.every(p => p.length >= 3 && p.slice(0, 3).every(Number.isFinite))) continue;
    const halfWidth = Number(road.width) / 2; if (!(halfWidth > 0 && halfWidth <= 100)) continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = [road.points[i - 1][0] - frameEasting, frameNorthing - road.points[i - 1][1]], b = [road.points[i][0] - frameEasting, frameNorthing - road.points[i][1]], dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz;
      if (length2 < .0025) continue;
      const segment = { a, b, dx, dz, length2, halfWidth, sidewalkGround: road.nonped !== 'V', pedestrianAccess: road.nonped !== 'V' && (road.pedestrianEligible === true || road.pedestrianAccessibleCandidate === true || road.pedestrianCandidate === true) }, radius = halfWidth + supportMargin.sidewalk; count++;
      for (let x = Math.floor((Math.min(a[0], b[0]) - radius) / 64); x <= Math.floor((Math.max(a[0], b[0]) + radius) / 64); x++) for (let z = Math.floor((Math.min(a[1], b[1]) - radius) / 64); z <= Math.floor((Math.max(a[1], b[1]) + radius) / 64); z++) { const key = `${x}_${z}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(segment); }
    }
  }
  return {
    segments: count,
    test(point, kind, extra = 0, requirePedestrianAccess = false) {
      for (let x = Math.floor((point[0] - extra) / 64); x <= Math.floor((point[0] + extra) / 64); x++) for (let z = Math.floor((point[1] - extra) / 64); z <= Math.floor((point[1] + extra) / 64); z++) for (const segment of cells.get(`${x}_${z}`) ?? []) {
        if (kind === 'sidewalk' && (!segment.sidewalkGround || requirePedestrianAccess && !segment.pedestrianAccess)) continue;
        const t = Math.max(0, Math.min(1, ((point[0] - segment.a[0]) * segment.dx + (point[1] - segment.a[1]) * segment.dz) / segment.length2)), dx = point[0] - segment.a[0] - t * segment.dx, dz = point[1] - segment.a[1] - t * segment.dz, radius = segment.halfWidth + supportMargin[kind] + extra;
        if (dx * dx + dz * dz <= radius * radius) return true;
      }
      return false;
    }
  };
}

export function validateSurfaceLayer(layer, tileId) {
  if (!layer || layer.schemaVersion !== 1 || layer.tileId !== tileId || layer.projection !== 'EPSG:32618' || !Array.isArray(layer.surfaces)) throw new Error('Invalid authoritative surface tile identity or projection.');
  for (const kind of ['roadbed', 'sidewalk']) if (typeof layer.coverage?.[kind] !== 'boolean') throw new Error('Surface coverage must explicitly identify each imported layer.');
  if (layer.supportRoads !== undefined && (!Array.isArray(layer.supportRoads) || layer.supportRoads.some(road => !Array.isArray(road.points) || road.points.some(point => !Array.isArray(point) || point.length < 3)))) throw new Error('Invalid CSCL surface support geometry.');
  const ids = new Set();
  for (const surface of layer.surfaces) {
    if (!Object.hasOwn(surfaceLift, surface.kind) || typeof surface.id !== 'string' || !surface.id || ids.has(surface.id)) throw new Error('Invalid or duplicate authoritative surface feature.');
    ids.add(surface.id);
    if (surface.verticalGeometryVerified !== false) throw new Error('Two-dimensional surface polygons cannot claim verified vertical geometry.');
    if (surface.mesh) {
      const { positions, indices } = surface.mesh;
      if (!Array.isArray(positions) || positions.length % 2 || !Array.isArray(indices) || indices.length % 3 || positions.some((v, i) => !Number.isFinite(v) || v < (i % 2 ? 0 : 100000) || v > (i % 2 ? 10000000 : 900000)) || indices.some(i => !Number.isInteger(i) || i < 0 || i >= positions.length / 2)) throw new Error('Invalid authoritative indexed surface mesh.');
      if (!surface.sourceGeometry?.url || !/^[0-9a-f]{64}$/i.test(surface.sourceGeometry.sha256 ?? '')) throw new Error('Derived surface meshes must reference the complete canonical source geometry.');
    } else if (!Array.isArray(surface.polygon) || !surface.polygon.length || surface.polygon.some(ring => !Array.isArray(ring) || ring.length < 3 || ring.some(p => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || p[0] < 100000 || p[0] > 900000 || p[1] < 0 || p[1] > 10000000))) throw new Error('Invalid authoritative projected surface rings.');
  }
  return layer;
}

export function surfaceCoverage(layer) { return { roadbed: layer?.coverage?.roadbed === true, sidewalk: layer?.coverage?.sidewalk === true }; }

/** Classifies the exact source footprint, including holes; no CSCL width guesses. */
export class SurfaceRegistry {
  constructor(origin) { this.origin = origin; this.tiles = new Map(); }
  addTile(tile, compiled = null) {
    if (!tile.surfaces) return 0;
    const layer = tile.surfaces, entries = [];
    for (const source of layer.surfaces) {
      const rings = source.polygon?.map(ring => ring.map(([easting, northing]) => projectedToWorld({ easting, northing }, this.origin))) ?? null;
      const bounds = [Infinity, Infinity, -Infinity, -Infinity], add = (x, z) => { bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], z); bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], z); };
      if (source.mesh) for (let i = 0; i < source.mesh.positions.length; i += 2) add(source.mesh.positions[i] - this.origin.easting, this.origin.northing - source.mesh.positions[i + 1]);
      else for (const p of rings.flat()) add(p.x, p.z);
      entries.push({ source, rings, bounds });
    }
    // Source sidewalk polygons intentionally overlap some driveway polygons.
    entries.sort((a, b) => Number(b.source.kind === 'sidewalk') - Number(a.source.kind === 'sidewalk'));
    const cells = new Map(), sourceMeshCells = new Map(), minX = tile.origin[0] - this.origin.easting, minZ = this.origin.northing - tile.origin[1];
    for (const entry of entries) {
      const b = entry.bounds;
      for (let x = Math.floor(Math.max(minX, b[0]) / 32); x <= Math.floor(Math.min(minX + 256, b[2]) / 32); x++) for (let z = Math.floor(Math.max(minZ, b[1]) / 32); z <= Math.floor(Math.min(minZ + 256, b[3]) / 32); z++) { const key = `${x}_${z}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(entry); }
    }
    for (let entryIndex = 0; entryIndex < entries.length; entryIndex++) {
      const mesh = entries[entryIndex].source.mesh; if (!mesh) continue;
      for (let i = 0; i < mesh.indices.length; i += 3) {
        const points = [0, 1, 2].map(offset => { const p = mesh.indices[i + offset] * 2; return [mesh.positions[p] - this.origin.easting, this.origin.northing - mesh.positions[p + 1]]; });
        for (let x = Math.floor(Math.max(minX, Math.min(...points.map(p => p[0]))) / 32); x <= Math.floor(Math.min(minX + 256, Math.max(...points.map(p => p[0]))) / 32); x++) for (let z = Math.floor(Math.max(minZ, Math.min(...points.map(p => p[1]))) / 32); z <= Math.floor(Math.min(minZ + 256, Math.max(...points.map(p => p[1]))) / 32); z++) { const key = `${x}_${z}`; if (!sourceMeshCells.has(key)) sourceMeshCells.set(key, []); sourceMeshCells.get(key).push(entryIndex, i); }
      }
    }
    const renderedCells = compiled ? new Map() : null, byId = new Map(entries.map((entry, i) => [entry.source.id, i]));
    if (compiled) for (const range of compiled.surfaceRanges) {
      const mesh = compiled.meshes[range.material], material = range.material === 'road' ? 0 : 1, source = byId.get(range.id);
      for (let i = range.startIndex; i < range.endIndex; i += 3) {
        const points = [0, 1, 2].map(offset => { const p = mesh.indices[i + offset] * 3; return [mesh.positions[p] + minX, mesh.positions[p + 2] + minZ]; });
        const x0 = Math.min(...points.map(p => p[0])), x1 = Math.max(...points.map(p => p[0])), z0 = Math.min(...points.map(p => p[1])), z1 = Math.max(...points.map(p => p[1]));
        for (let x = Math.floor(x0 / 32); x <= Math.floor(x1 / 32); x++) for (let z = Math.floor(z0 / 32); z <= Math.floor(z1 / 32); z++) { const key = `${x}_${z}`; if (!renderedCells.has(key)) renderedCells.set(key, []); renderedCells.get(key).push(material, i, source); }
      }
    }
    const buffers = compiled ? [compiled.meshes.road, compiled.meshes.sidewalk] : null;
    const renderedParts = compiled ? compiled.surfaceRanges.filter(range => range.endIndex > range.startIndex).length : 0;
    this.tiles.set(tile.id, { coverage: surfaceCoverage(layer), entries, cells, sourceMeshCells, renderedCells, buffers, renderedParts, offset: [minX, minZ], support: createGroundSupport(layer, this.origin.easting, this.origin.northing) });
    return [...sourceMeshCells.values(), ...(renderedCells?.values() ?? [])].reduce((n, values) => n + values.length * 8, 0);
  }
  removeTile(id) { this.tiles.delete(id); }
  coverageAt(tileId) { return this.tiles.get(tileId)?.coverage ?? { roadbed: false, sidewalk: false }; }
  pedestrianCandidateAt(point, tileId) { return this.tiles.get(tileId)?.support.test([point.x, point.z], 'sidewalk', 0, true) === true; }
  candidates(kind, center, radius = 230, maximum = 160) {
    const material = kind === 'sidewalk' ? 1 : 0, found = [], occupied = new Set();
    for (const tile of this.tiles.values()) {
      if (!tile.renderedCells) continue;
      const seen = new Set(), mesh = tile.buffers[material];
      for (const bin of tile.renderedCells.values()) for (let i = 0; i < bin.length; i += 3) {
        const start = bin[i + 1]; if (bin[i] !== material || seen.has(start)) continue; seen.add(start);
        let x = 0, z = 0;
        for (let j = 0; j < 3; j++) { const vertex = mesh.indices[start + j] * 3; x += mesh.positions[vertex] / 3; z += mesh.positions[vertex + 2] / 3; }
        x += tile.offset[0]; z += tile.offset[1]; const distance = Math.hypot(x - center.x, z - center.z), key = `${Math.floor(x / 6)}_${Math.floor(z / 6)}`;
        if (distance <= radius && !occupied.has(key)) { const source = tile.entries[bin[i + 2]].source; occupied.add(key); found.push({ x, z, distance, kind, id: source.id, sourceId: source.sourceId, sourceRecordId: source.sourceRecordId, subCode: source.subCode ?? source.sub_code ?? source.properties?.subCode ?? source.properties?.sub_code }); }
      }
    }
    return found.sort((a, b) => a.distance - b.distance).slice(0, maximum);
  }
  at(point, tileId, requireSupport = true) {
    const tile = this.tiles.get(tileId);
    if (requireSupport && tile?.renderedCells) {
      const matches = tile.renderedCells.get(`${Math.floor(point.x / 32)}_${Math.floor(point.z / 32)}`) ?? [];
      // Walk sidewalk triangles first, matching their higher rendered surface
      // where the source intentionally overlaps driveway roadbed polygons.
      for (const material of [1, 0]) for (let i = 0; i < matches.length; i += 3) {
        if (matches[i] !== material) continue;
        const mesh = tile.buffers[material], start = matches[i + 1], x = point.x - tile.offset[0], z = point.z - tile.offset[1];
        const a = mesh.indices[start] * 3, b = mesh.indices[start + 1] * 3, c = mesh.indices[start + 2] * 3;
        const ax = mesh.positions[a], az = mesh.positions[a + 2], bx = mesh.positions[b], bz = mesh.positions[b + 2], cx = mesh.positions[c], cz = mesh.positions[c + 2];
        const d1 = (bx - ax) * (z - az) - (bz - az) * (x - ax), d2 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx), d3 = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
        if (d1 >= -1e-6 && d2 >= -1e-6 && d3 >= -1e-6 || d1 <= 1e-6 && d2 <= 1e-6 && d3 <= 1e-6) return tile.entries[matches[i + 2]].source;
      }
      return null;
    }
    const key = `${Math.floor(point.x / 32)}_${Math.floor(point.z / 32)}`;
    return tile?.cells.get(key)?.find(entry => {
      const b = entry.bounds;
      if (point.x < b[0] || point.x > b[2] || point.z < b[1] || point.z > b[3] || requireSupport && (entry.source.groundSurfaceEligible === false || !tile.support.test([point.x, point.z], entry.source.kind))) return false;
      if (entry.rings) return pointInPolygon(point, entry.rings);
      const candidates = tile.sourceMeshCells.get(key) ?? [], mesh = entry.source.mesh, x = point.x + this.origin.easting, y = this.origin.northing - point.z;
      for (let i = 0; i < candidates.length; i += 2) {
        if (tile.entries[candidates[i]] !== entry) continue;
        const start = candidates[i + 1], a = mesh.indices[start] * 2, b = mesh.indices[start + 1] * 2, c = mesh.indices[start + 2] * 2;
        const ax = mesh.positions[a], ay = mesh.positions[a + 1], bx = mesh.positions[b], by = mesh.positions[b + 1], cx = mesh.positions[c], cy = mesh.positions[c + 1];
        const d1 = (bx - ax) * (y - ay) - (by - ay) * (x - ax), d2 = (cx - bx) * (y - by) - (cy - by) * (x - bx), d3 = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
        if (d1 >= -1e-6 && d2 >= -1e-6 && d3 >= -1e-6 || d1 <= 1e-6 && d2 <= 1e-6 && d3 <= 1e-6) return true;
      }
      return false;
    })?.source ?? null;
  }
  snapshot() {
    let roadbed = 0, sidewalk = 0, verticalUnverified = 0, renderedParts = 0;
    for (const tile of this.tiles.values()) for (const { source } of tile.entries) { source.kind === 'roadbed' ? roadbed++ : sidewalk++; if (!source.verticalGeometryVerified) verticalUnverified++; }
    for (const tile of this.tiles.values()) renderedParts += tile.renderedParts;
    return { tiles: this.tiles.size, residentRoadbedParts: roadbed, residentSidewalkParts: sidewalk, renderedParts, unrenderedParts: roadbed + sidewalk - renderedParts, verticalUnverifiedParts: verticalUnverified, verticalPlacement: 'estimated-dem-drape', supportPolicy: { roadbedMarginMeters: supportMargin.roadbed, sidewalkMarginMeters: supportMargin.sidewalk, maximumUnsupportedBoundaryTriangleEdgeMeters: 4, sourceGrade: 13 }, pedestrianRouting: 'Fictional ambient pedestrians use rendered, ground-supported source sidewalks. This is physical placement, not a certified access route. Sidewalk access can remain unknown; actors stop at missing sidewalks and unverified crossings.', preservation: 'Complete source geometry remains in the sidecar or its hash-referenced canonical source pack; derived triangles render once per tile.' };
  }
}

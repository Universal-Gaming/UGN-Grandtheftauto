// Deterministic, worker-safe geometry preparation. Geographic coordinates are
// never rounded until they have been made local to a 256 m tile.
import { createGroundSupport, surfaceCoverage, surfaceLift } from './surfaces.mjs';
const normal = (x, z) => { const n = Math.hypot(x, z) || 1; return [x / n, z / n]; };
const number = value => Number.isFinite(value) ? value : 0;
const polygonArea = ring => ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
function bucket() { return { positions: [], normals: [], uvs: [], indices: [] }; }
function vertex(b, p, n, uv) { b.positions.push(...p); b.normals.push(...n); b.uvs.push(...uv); }
function quad(b, points, n, uvs = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
  const start = b.positions.length / 3;
  for (let i = 0; i < 4; i++) vertex(b, points[i], n, uvs[i]);
  const a = points[0], p = points[1], q = points[2];
  const cross = [(p[1] - a[1]) * (q[2] - a[2]) - (p[2] - a[2]) * (q[1] - a[1]), (p[2] - a[2]) * (q[0] - a[0]) - (p[0] - a[0]) * (q[2] - a[2]), (p[0] - a[0]) * (q[1] - a[1]) - (p[1] - a[1]) * (q[0] - a[0])];
  const flip = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] < 0;
  for (const i of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) b.indices.push(start + i);
}
function finish(b) { return { positions: new Float32Array(b.positions), normals: new Float32Array(b.normals), uvs: new Float32Array(b.uvs), indices: new Uint32Array(b.indices) }; }
function cleanRing(ring) { const out = ring.map(p => [p[0], p[1]]); if (out.length > 1 && out[0][0] === out.at(-1)[0] && out[0][1] === out.at(-1)[1]) out.pop(); return out; }

function clipToTriangle(polygon, triangle) {
  const area = (triangle[1][0] - triangle[0][0]) * (triangle[2][1] - triangle[0][1]) - (triangle[1][1] - triangle[0][1]) * (triangle[2][0] - triangle[0][0]);
  const orientation = Math.sign(area);
  for (let i = 0; i < 3 && polygon.length; i++) {
    const a = triangle[i], b = triangle[(i + 1) % 3], distance = p => orientation * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    const output = [];
    for (let j = 0; j < polygon.length; j++) {
      const p = polygon[j], q = polygon[(j + 1) % polygon.length], dp = distance(p), dq = distance(q), inP = dp >= -1e-8, inQ = dq >= -1e-8;
      if (inP) output.push(p);
      if (inP !== inQ) { const t = dp / (dp - dq); output.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    polygon = output;
  }
  return polygon;
}

// Cut road/sidewalk ribbons at the actual DEM triangle boundaries. Merely
// draping the centreline lets sloping terrain cut through the ribbon edges.
function terrainSurface(target, polygon, terrain, tileE, tileN, originY, lift, uv, supported = null) {
  const stats = { omittedSupportTriangles: 0 };
  if (!terrain?.heights) return stats;
  const cols = terrain.columns ?? terrain.cols, rows = terrain.rows, sx = Array.isArray(terrain.spacing) ? terrain.spacing[0] : terrain.spacing, sz = Array.isArray(terrain.spacing) ? terrain.spacing[1] : terrain.spacing;
  const ox = terrain.origin[0] - tileE, oz = tileN - terrain.origin[1];
  const minX = Math.max(0, Math.floor((Math.min(...polygon.map(p => p[0])) - ox) / sx)), maxX = Math.min(cols - 2, Math.floor((Math.max(...polygon.map(p => p[0])) - ox) / sx));
  const minZ = Math.max(0, Math.floor((Math.min(...polygon.map(p => p[1])) - oz) / sz)), maxZ = Math.min(rows - 2, Math.floor((Math.max(...polygon.map(p => p[1])) - oz) / sz));
  for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
    const indices = [z * cols + x, z * cols + x + 1, (z + 1) * cols + x + 1, (z + 1) * cols + x];
    const points = [[ox + x * sx, oz + z * sz], [ox + (x + 1) * sx, oz + z * sz], [ox + (x + 1) * sx, oz + (z + 1) * sz], [ox + x * sx, oz + (z + 1) * sz]];
    for (const tri of [[0, 2, 1], [0, 3, 2]]) {
      if (tri.some(i => !Number.isFinite(terrain.heights[indices[i]]) || terrain.landMask && !terrain.landMask[indices[i]])) continue;
      const triangle = tri.map(i => points[i]), clipped = clipToTriangle(polygon, triangle); if (clipped.length < 3) continue;
      const heights = tri.map(i => terrain.heights[indices[i]] - originY + lift), [a, b, c] = triangle;
      const determinant = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      const height = p => { const u = ((b[1] - c[1]) * (p[0] - c[0]) + (c[0] - b[0]) * (p[1] - c[1])) / determinant, v = ((c[1] - a[1]) * (p[0] - c[0]) + (a[0] - c[0]) * (p[1] - c[1])) / determinant; return u * heights[0] + v * heights[1] + (1 - u - v) * heights[2]; };
      const v1 = [b[0] - a[0], heights[1] - heights[0], b[1] - a[1]], v2 = [c[0] - a[0], heights[2] - heights[0], c[1] - a[1]], n = [v1[1] * v2[2] - v1[2] * v2[1], v1[2] * v2[0] - v1[0] * v2[2], v1[0] * v2[1] - v1[1] * v2[0]], magnitude = Math.hypot(...n);
      const emit = (a, b, c) => {
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(area) < 1e-8) return;
        if (supported) {
          const center = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], points = [a, b, c], lengths = points.map((p, i) => (p[0] - points[(i + 1) % 3][0]) ** 2 + (p[1] - points[(i + 1) % 3][1]) ** 2), longest = Math.max(...lengths);
          if (!points.every(p => supported(p)) || !supported(center)) {
            const radius = Math.max(...points.map(p => Math.hypot(p[0] - center[0], p[1] - center[1])));
            if (longest <= 16 || !supported(center, radius)) { stats.omittedSupportTriangles++; return; }
            const edge = lengths.indexOf(longest), p = points[edge], q = points[(edge + 1) % 3], r = points[(edge + 2) % 3], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
            emit(p, mid, r); emit(mid, q, r); return;
          }
        }
        const start = target.positions.length / 3;
        for (const p of [a, b, c]) vertex(target, [p[0], height(p), p[1]], n.map(value => value / magnitude), uv(p));
        target.indices.push(...(area < 0 ? [start, start + 1, start + 2] : [start, start + 2, start + 1]));
      };
      for (let i = 1; i < clipped.length - 1; i++) {
        emit(clipped[0], clipped[i], clipped[i + 1]);
      }
    }
  }
  return stats;
}

export function sampleTerrain(terrain, easting, northing) {
  if (!terrain || !Array.isArray(terrain.heights) || !terrain.origin) return null;
  const columns = terrain.columns ?? terrain.cols, rows = terrain.rows;
  const sx = Array.isArray(terrain.spacing) ? terrain.spacing[0] : terrain.spacing;
  const sz = Array.isArray(terrain.spacing) ? terrain.spacing[1] : terrain.spacing;
  if (!(columns > 1 && rows > 1 && sx > 0 && sz > 0)) return null;
  let x = (easting - terrain.origin[0]) / sx, z = (terrain.origin[1] - northing) / sz;
  if (x < -1e-6 || z < -1e-6 || x > columns - 1 + 1e-6 || z > rows - 1 + 1e-6) return null;
  x = Math.max(0, Math.min(columns - 1, x)); z = Math.max(0, Math.min(rows - 1, z));
  const ix = Math.min(columns - 2, Math.floor(x)), iz = Math.min(rows - 2, Math.floor(z));
  const h = [terrain.heights[iz * columns + ix], terrain.heights[iz * columns + ix + 1], terrain.heights[(iz + 1) * columns + ix], terrain.heights[(iz + 1) * columns + ix + 1]];
  if (!h.every(Number.isFinite)) return null;
  const u = x - ix, v = z - iz;
  const indices = u >= v ? [iz * columns + ix, iz * columns + ix + 1, (iz + 1) * columns + ix + 1] : [iz * columns + ix, (iz + 1) * columns + ix, (iz + 1) * columns + ix + 1];
  if (terrain.landMask && indices.some(index => !terrain.landMask[index])) return null;
  // Same diagonal and barycentric interpolation as the rendered terrain mesh.
  return u >= v ? h[0] * (1 - u) + h[1] * (u - v) + h[3] * v : h[0] * (1 - v) + h[2] * (v - u) + h[3] * u;
}

export function compileTile(data, worldOrigin, triangulate) {
  if (!data.origin || data.origin.length < 2) throw new Error(`Tile ${data.id} is missing its projected origin.`);
  const tileE = data.origin[0], tileN = data.origin[1], originY = worldOrigin.elevation ?? 0;
  const local = p => [p[0] - tileE, tileN - p[1]];
  const buckets = { brick: bucket(), stone: bucket(), glass: bucket(), roof: bucket(), road: bucket(), sidewalk: bucket(), terrain: bucket(), trim: bucket() };
  const panes = [], frames = [], railings = [], doors = [], featureRanges = [];
  let facadeWindows = 0;
  for (const building of data.buildings ?? []) {
    if (!(Number.isFinite(building.height) && building.height > 0 && Number.isFinite(building.groundElevation))) continue;
    const sourceRings = building.polygon ?? building.rings;
    if (!sourceRings?.length) continue;
    const rings = sourceRings.map(r => cleanRing(r.map(local))).filter(r => r.length >= 3);
    if (!rings.length) continue;
    const height = building.height, ground = building.groundElevation - originY;
    const year = Number(building.constructionYear ?? building.properties?.constructionYear ?? building.properties?.construction_year ?? building.properties?.cnstrct_yr ?? 0);
    const style = year && year < 1950 && height < 70 ? 'brick' : year >= 1970 && height > 55 ? 'glass' : 'stone';
    const wall = buckets[style], startIndex = wall.indices.length;
    const outer = rings[0], holes = rings.slice(1), flat = [outer, ...holes].flat();
    for (const triangle of triangulate(outer, holes)) {
      const points = triangle.map(i => flat[i]);
      if (points.some(p => !p)) throw new Error(`Invalid roof triangulation for ${building.id}`);
      const offset = buckets.roof.positions.length / 3;
      points.forEach(p => vertex(buckets.roof, [p[0], ground + height, p[1]], [0, 1, 0], [p[0] / 4, p[1] / 4]));
      const area = (points[1][0] - points[0][0]) * (points[2][1] - points[0][1]) - (points[1][1] - points[0][1]) * (points[2][0] - points[0][0]);
      buckets.roof.indices.push(...(area > 0 ? [offset, offset + 2, offset + 1] : [offset, offset + 1, offset + 2]));
    }
    rings.forEach((ring, ringIndex) => {
      const orientation = (polygonArea(ring) > 0 ? 1 : -1) * (ringIndex ? -1 : 1);
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length], dx = q[0] - p[0], dz = q[1] - p[1], length = Math.hypot(dx, dz);
        if (length < .15) continue;
        const [nx, nz] = normal(orientation * dz, -orientation * dx), yaw = Math.atan2(nx, nz);
        quad(wall, [[p[0], ground, p[1]], [q[0], ground, q[1]], [q[0], ground + height, q[1]], [p[0], ground + height, p[1]]], [nx, 0, nz], [[0, 0], [length / 2.7, 0], [length / 2.7, height / 3.2], [0, height / 3.2]]);
        // Cornice and roof parapet stay within the verified maximum height.
        const bandLow = Math.max(ground, ground + height - .35);
        quad(buckets.trim, [[p[0] + nx * .055, bandLow, p[1] + nz * .055], [q[0] + nx * .055, bandLow, q[1] + nz * .055], [q[0] + nx * .055, ground + height, q[1] + nz * .055], [p[0] + nx * .055, ground + height, p[1] + nz * .055]], [nx, 0, nz]);
        const columns = Math.floor((length - .7) / 2.7), floors = Math.max(0, Math.floor((height - 1.5) / 3.2));
        const width = 1.3;
        // Every facade has a repeating PBR window atlas; geometric recesses
        // and frames are reserved for street-level floors in the near LOD.
        for (let floor = 0; floor < Math.min(floors, 4); floor++) {
          for (let col = 0; col < columns; col++) {
            const t = (1.35 + col * 2.7) / length, y = ground + floor * 3.2 + 1.9;
            if (y + .8 > ground + height - .45) continue;
            const x = p[0] + dx * t + nx * .065, z = p[1] + dz * t + nz * .065;
            panes.push(x, y, z, yaw, width, 1.6, (col + floor + i) % 4 ? 0 : 1);
            // Near LOD uses actual shallow window frames, not painted squares.
            frames.push(x, y, z, yaw, width, 1.6);
            facadeWindows++;
          }
        }
        if (!ringIndex && i === 0 && length >= 3) doors.push((p[0] + q[0]) / 2 + nx * .075, ground + 1.3, (p[1] + q[1]) / 2 + nz * .075, yaw, 1.2, 2.6);
        // Estimated pre-war fire escapes are architectural detail only, never
        // represented as a verified reconstruction of an actual facade.
        if (!ringIndex && i === 1 && style === 'brick' && height < 28 && length > 7) {
          const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2;
          for (let y = ground + 6.2; y < ground + height - 2; y += 3.2) railings.push(x + nx * .6, y, z + nz * .6, yaw, 2.4, 1.1);
        }
      }
    });
    featureRanges.push({ id: building.id, material: style, startIndex, endIndex: wall.indices.length, sourceId: building.sourceId, tier: building.tier, estimatedFacade: true });
  }
  const terrain = data.terrain;
  if (terrain?.heights) {
    const columns = terrain.columns ?? terrain.cols, rows = terrain.rows;
    const sx = Array.isArray(terrain.spacing) ? terrain.spacing[0] : terrain.spacing, sz = Array.isArray(terrain.spacing) ? terrain.spacing[1] : terrain.spacing;
    const terrainOrigin = local(terrain.origin);
    for (let z = 0; z < rows - 1; z++) for (let x = 0; x < columns - 1; x++) {
      const values = [terrain.heights[z * columns + x], terrain.heights[z * columns + x + 1], terrain.heights[(z + 1) * columns + x + 1], terrain.heights[(z + 1) * columns + x]];
      if (!values.every(Number.isFinite)) continue;
      const points = [[terrainOrigin[0] + x * sx, values[0] - originY, terrainOrigin[1] + z * sz], [terrainOrigin[0] + (x + 1) * sx, values[1] - originY, terrainOrigin[1] + z * sz], [terrainOrigin[0] + (x + 1) * sx, values[2] - originY, terrainOrigin[1] + (z + 1) * sz], [terrainOrigin[0] + x * sx, values[3] - originY, terrainOrigin[1] + (z + 1) * sz]];
      const masks = [z * columns + x, z * columns + x + 1, (z + 1) * columns + x + 1, (z + 1) * columns + x];
      for (const tri of [[0, 2, 1], [0, 3, 2]]) {
        if (terrain.landMask && tri.some(index => !terrain.landMask[masks[index]])) continue;
        const p = tri.map(index => points[index]), u = p[1].map((v, i) => v - p[0][i]), v = p[2].map((value, i) => value - p[0][i]);
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], magnitude = Math.hypot(...n) || 1;
        const start = buckets.terrain.positions.length / 3;
        p.forEach(point => vertex(buckets.terrain, point, n.map(value => value / magnitude), [point[0] / 4, point[2] / 4]));
        buckets.terrain.indices.push(start, start + 1, start + 2);
      }
    }
  }
  const authoritative = surfaceCoverage(data.surfaces), surfaceRanges = [], groundSupport = createGroundSupport(data.surfaces, tileE, tileN);
  for (const surface of data.surfaces?.surfaces ?? []) {
    if (surface.groundSurfaceEligible === false) continue;
    const rings = surface.polygon?.map(ring => cleanRing(ring.map(local))).filter(ring => ring.length >= 3);
    if (!surface.mesh && !rings?.length) continue;
    const flat = surface.mesh ? Array.from({ length: surface.mesh.positions.length / 2 }, (_, i) => local(surface.mesh.positions.slice(i * 2, i * 2 + 2))) : rings.flat();
    const triangles = surface.mesh ? function* () { for (let i = 0; i < surface.mesh.indices.length; i += 3) yield surface.mesh.indices.slice(i, i + 3); }() : triangulate(rings[0], rings.slice(1));
    const target = buckets[surface.kind === 'roadbed' ? 'road' : 'sidewalk'], startIndex = target.indices.length; let omittedSupportTriangles = 0;
    const uv = p => [(p[0] + tileE - worldOrigin.easting) / 4, (p[1] + worldOrigin.northing - tileN) / 4];
    for (const triangle of triangles) {
      const polygon = triangle.map(i => flat[i]);
      if (polygon.some(p => !p)) throw new Error(`Invalid authoritative surface triangulation for ${surface.id}`);
      // Source polygons are repeated intact in intersecting tile sidecars.
      // Clip only rendered triangles to this tile's supported DEM; this keeps
      // holes and avoids double-rendered surfaces at adjacent tile boundaries.
      const stats = terrainSurface(target, polygon, terrain, tileE, tileN, originY, surfaceLift[surface.kind], uv, (p, extra) => groundSupport.test(p, surface.kind, extra)); omittedSupportTriangles += stats.omittedSupportTriangles;
    }
    surfaceRanges.push({ id: surface.id, sourceId: surface.sourceId, sourceRecordId: surface.sourceRecordId, sourceVersion: surface.sourceVersion, kind: surface.kind, material: surface.kind === 'roadbed' ? 'road' : 'sidewalk', startIndex, endIndex: target.indices.length, omittedSupportTriangles, horizontalGeometry: 'authoritative-source-polygon', verticalGeometryVerified: false, verticalPlacement: 'estimated-dem-drape' });
  }
  for (const road of data.roads ?? []) {
    if (authoritative.roadbed && authoritative.sidewalk) break;
    if (!road.points?.length || road.drivable === false && !(road.verticalGeometryVerified && road.hasCompleteElevationProfile && road.oneway === 'NV')) continue;
    const width = Number(road.width) > 0 ? Number(road.width) : 8;
    for (let i = 1; i < road.points.length; i++) {
      const originalA = road.points[i - 1], originalB = road.points[i], a = local(originalA), b = local(originalB);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]); if (length < .05) continue;
      const [nx, nz] = normal(-(b[1] - a[1]), b[0] - a[0]);
      const groundA = Number.isFinite(originalA[2]) ? originalA[2] : sampleTerrain(terrain, originalA[0], originalA[1]);
      const groundB = Number.isFinite(originalB[2]) ? originalB[2] : sampleTerrain(terrain, originalB[0], originalB[1]);
      // Missing height data leaves a reported gap rather than a made-up road.
      if (!Number.isFinite(groundA) || !Number.isFinite(groundB)) continue;
      const half = width / 2, surfaceTerrain = data.terrainContext ?? terrain;
      const uv = p => [((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length / 4, ((p[0] - a[0]) * nx + (p[1] - a[1]) * nz) / 4];
      if (!authoritative.roadbed) terrainSurface(buckets.road, [[a[0] - nx * half, a[1] - nz * half], [b[0] - nx * half, b[1] - nz * half], [b[0] + nx * half, b[1] + nz * half], [a[0] + nx * half, a[1] + nz * half]], surfaceTerrain, tileE, tileN, originY, .055, uv);
      if (authoritative.sidewalk) continue;
      for (const sign of [-1, 1]) {
        const inner = sign * half, outer = sign * (half + 2.2);
        terrainSurface(buckets.sidewalk, [[a[0] + nx * inner, a[1] + nz * inner], [b[0] + nx * inner, b[1] + nz * inner], [b[0] + nx * outer, b[1] + nz * outer], [a[0] + nx * outer, a[1] + nz * outer]], surfaceTerrain, tileE, tileN, originY, .18, uv);
        for (let j = 0, steps = authoritative.roadbed ? 0 : Math.ceil(length / 2); j < steps; j++) {
          const t0 = j / steps, t1 = (j + 1) / steps, x0 = a[0] + (b[0] - a[0]) * t0 + nx * inner, z0 = a[1] + (b[1] - a[1]) * t0 + nz * inner, x1 = a[0] + (b[0] - a[0]) * t1 + nx * inner, z1 = a[1] + (b[1] - a[1]) * t1 + nz * inner;
          const y0 = sampleTerrain(surfaceTerrain, tileE + x0, tileN - z0), y1 = sampleTerrain(surfaceTerrain, tileE + x1, tileN - z1); if (y0 === null || y1 === null) continue;
          quad(buckets.trim, [[x0, y0 - originY + .055, z0], [x1, y1 - originY + .055, z1], [x1, y1 - originY + .18, z1], [x0, y0 - originY + .18, z0]], [-nx * sign, 0, -nz * sign]);
        }
      }
    }
  }
  const meshes = Object.fromEntries(Object.entries(buckets).map(([name, b]) => [name, finish(b)]));
  return { id: data.id, meshes, panes: new Float32Array(panes), frames: new Float32Array(frames), railings: new Float32Array(railings), doors: new Float32Array(doors), featureRanges, surfaceRanges, surfaceCoverage: authoritative, facadeWindows, terrainVerified: !!terrain?.heights, origin: [tileE, tileN] };
}

export function transferables(compiled) {
  const list = [];
  for (const mesh of Object.values(compiled.meshes)) for (const buffer of Object.values(mesh)) list.push(buffer.buffer);
  for (const name of ['panes', 'frames', 'railings', 'doors']) list.push(compiled[name].buffer);
  return list;
}

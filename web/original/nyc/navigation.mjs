import { projectedToWorld } from './coordinates.mjs';

export function squaredDistanceToSegment(point, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, length2 = dx * dx + dz * dz;
  const t = length2 ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / length2)) : 0;
  const x = a.x + dx * t, z = a.z + dz * t;
  return { squaredDistance: (point.x - x) ** 2 + (point.z - z) ** 2, t, x, z };
}
export function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.z > point.z) !== (b.z > point.z) && point.x < (b.x - a.x) * (point.z - a.z) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}
export function pointInPolygon(point, rings) { return !!rings.length && pointInRing(point, rings[0]) && !rings.slice(1).some(ring => pointInRing(point, ring)); }

export class CollisionRegistry {
  constructor(origin, cellSize = 64) { this.origin = origin; this.cellSize = cellSize; this.features = new Map(); this.cells = new Map(); this.tileIds = new Map(); }
  addTile(tile) {
    const ids = [];
    for (const source of tile.buildings ?? []) {
      const rings = (source.polygon ?? source.rings ?? []).map(ring => ring.map(([easting, northing]) => projectedToWorld({ easting, northing }, this.origin)));
      if (!rings.length) continue;
      if (this.features.has(source.id)) throw new Error(`Duplicate resident building ${source.id}`);
      const points = rings.flat(), minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x)), minZ = Math.min(...points.map(p => p.z)), maxZ = Math.max(...points.map(p => p.z));
      const feature = { ...source, rings, bounds: [minX, minZ, maxX, maxZ], tileId: tile.id, estimatedFacade: true };
      this.features.set(source.id, feature); ids.push(source.id);
      for (let x = Math.floor(minX / this.cellSize); x <= Math.floor(maxX / this.cellSize); x++) for (let z = Math.floor(minZ / this.cellSize); z <= Math.floor(maxZ / this.cellSize); z++) {
        const key = `${x}_${z}`; if (!this.cells.has(key)) this.cells.set(key, new Set()); this.cells.get(key).add(source.id);
      }
    }
    this.tileIds.set(tile.id, ids);
  }
  removeTile(id) {
    for (const featureId of this.tileIds.get(id) ?? []) {
      const feature = this.features.get(featureId); if (!feature) continue;
      const b = feature.bounds;
      for (let x = Math.floor(b[0] / this.cellSize); x <= Math.floor(b[2] / this.cellSize); x++) for (let z = Math.floor(b[1] / this.cellSize); z <= Math.floor(b[3] / this.cellSize); z++) {
        const key = `${x}_${z}`, cell = this.cells.get(key); cell?.delete(featureId); if (!cell?.size) this.cells.delete(key);
      }
      this.features.delete(featureId);
    }
    this.tileIds.delete(id);
  }
  nearby(point, radius = 1) {
    const ids = new Set();
    for (let x = Math.floor((point.x - radius) / this.cellSize); x <= Math.floor((point.x + radius) / this.cellSize); x++) for (let z = Math.floor((point.z - radius) / this.cellSize); z <= Math.floor((point.z + radius) / this.cellSize); z++) for (const id of this.cells.get(`${x}_${z}`) ?? []) ids.add(id);
    return [...ids].map(id => this.features.get(id));
  }
  hit(point, radius = 0) {
    return this.nearby(point, radius).find(feature => pointInPolygon(point, feature.rings) || radius > 0 && feature.rings.some(ring => ring.some((a, i) => squaredDistanceToSegment(point, a, ring[(i + 1) % ring.length]).squaredDistance < radius * radius))) ?? null;
  }
  inspect(point, radius = 12) {
    const hit = this.hit(point); if (hit) return hit;
    let nearest = null, distance = radius * radius;
    for (const feature of this.nearby(point, radius)) for (const ring of feature.rings) for (let i = 0; i < ring.length; i++) {
      const d = squaredDistanceToSegment(point, ring[i], ring[(i + 1) % ring.length]).squaredDistance;
      if (d < distance) { distance = d; nearest = feature; }
    }
    return nearest ? { ...nearest, distance: Math.sqrt(distance) } : null;
  }
}

function segmentLengths(points) { const out = [0]; for (let i = 1; i < points.length; i++) out.push(out.at(-1) + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)); return out; }
function pointOn(edge, distance, offset = 0) {
  distance = Math.max(0, Math.min(edge.length, distance));
  let i = 1; while (i < edge.lengths.length - 1 && edge.lengths[i] < distance) i++;
  const a = edge.points[i - 1], b = edge.points[i], t = (distance - edge.lengths[i - 1]) / (edge.lengths[i] - edge.lengths[i - 1] || 1);
  const dx = b.x - a.x, dz = b.z - a.z, norm = Math.hypot(dx, dz) || 1;
  return { x: a.x + dx * t - dz / norm * offset, y: a.y + (b.y - a.y) * t + .055, z: a.z + dz * t + dx / norm * offset, heading: Math.atan2(dx, dz), width: edge.width, id: edge.sourceId, roadId: edge.id, drivable: edge.drivable, offsetEstimated: true };
}
export class RoadNetwork {
  constructor(origin) { this.origin = origin; this.roads = new Map(); this.tiles = new Map(); this.edges = new Map(); this.nodes = new Map(); this.segmentCells = new Map(); this.segments = []; }
  addTile(tile) {
    const ids = [];
    for (const source of tile.roads ?? []) {
      if (source.points?.length < 2) continue;
      const points = source.points.map(([easting, northing, elevation]) => ({ ...projectedToWorld({ easting, northing, elevation: Number.isFinite(elevation) ? elevation : this.origin.elevation ?? 0 }, this.origin), elevationKnown: Number.isFinite(elevation) }));
      const road = { ...source, points, tileId: tile.id, width: Number(source.width) || 8, drivable: source.drivable !== false && points.every(p => p.elevationKnown) };
      this.roads.set(source.id, road); ids.push(source.id);
    }
    this.tiles.set(tile.id, ids); this.rebuild();
  }
  removeTile(id) { for (const road of this.tiles.get(id) ?? []) this.roads.delete(road); this.tiles.delete(id); this.rebuild(); }
  rebuild() {
    this.edges.clear(); this.nodes.clear(); this.segmentCells.clear(); this.segments.length = 0;
    const nodeId = (point, level = '0') => `${point.x.toFixed(2)}:${point.z.toFixed(2)}:${level}`;
    for (const road of this.roads.values()) {
      if (!road.drivable) continue;
      let along = 0;
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1], b = road.points[i], length = Math.hypot(b.x - a.x, b.z - a.z), segment = { a, b, road, length, along };
        along += length; this.segments.push(segment);
        for (let x = Math.floor(Math.min(a.x, b.x) / 64); x <= Math.floor(Math.max(a.x, b.x) / 64); x++) for (let z = Math.floor(Math.min(a.z, b.z) / 64); z <= Math.floor(Math.max(a.z, b.z) / 64); z++) {
          const key = `${x}_${z}`; if (!this.segmentCells.has(key)) this.segmentCells.set(key, new Set()); this.segmentCells.get(key).add(segment);
        }
      }
      const from = road.fromNode ?? nodeId(road.points[0], road.fromLevel), to = road.toNode ?? nodeId(road.points.at(-1), road.toLevel);
      const add = (id, points, start, end) => {
        const lengths = segmentLengths(points), edge = { ...road, id, sourceId: road.sourceId ?? road.id, from: start, to: end, points, lengths, length: lengths.at(-1) };
        if (edge.length < .1) return;
        this.edges.set(id, edge); if (!this.nodes.has(start)) this.nodes.set(start, { point: points[0], outgoing: [] }); this.nodes.get(start).outgoing.push(edge);
        if (!this.nodes.has(end)) this.nodes.set(end, { point: points.at(-1), outgoing: [] });
      };
      if (['FT', 'TW'].includes(road.oneway)) add(`${road.id}:f`, road.points, from, to);
      if (['TF', 'TW'].includes(road.oneway)) add(`${road.id}:r`, [...road.points].reverse(), to, from);
    }
  }
  nearest(point, maxDistance = Infinity) {
    const radius = Number.isFinite(maxDistance) ? maxDistance : 128, candidates = new Set();
    for (let x = Math.floor((point.x - radius) / 64); x <= Math.floor((point.x + radius) / 64); x++) for (let z = Math.floor((point.z - radius) / 64); z <= Math.floor((point.z + radius) / 64); z++) for (const segment of this.segmentCells.get(`${x}_${z}`) ?? []) candidates.add(segment);
    let nearest = null, best = radius * radius;
    const inspect = segment => {
      const { a, b, road, length, along } = segment, hit = squaredDistanceToSegment(point, a, b);
      if (hit.squaredDistance < best) { best = hit.squaredDistance; nearest = { ...hit, y: a.y + (b.y - a.y) * hit.t + .055, heading: Math.atan2(b.x - a.x, b.z - a.z), width: road.width, id: road.sourceId ?? road.id, roadId: road.id, distance: Math.sqrt(best), along: along + length * hit.t, drivable: true, name: road.name, road }; }
    };
    for (const segment of candidates) inspect(segment);
    if (!nearest && !Number.isFinite(maxDistance)) { best = Infinity; for (const segment of this.segments) inspect(segment); }
    return nearest;
  }
  seed(index, type = 'vehicle', center = { x: 0, z: 0 }) {
    const edges = [...this.edges.values()].filter(edge => Math.hypot(edge.points[0].x - center.x, edge.points[0].z - center.z) < 300).sort((a, b) => a.id.localeCompare(b.id));
    if (!edges.length) return null;
    const edge = edges[Math.abs(index) % edges.length], distance = edge.length * (.12 + (index % 5) * .16);
    const offset = type === 'pedestrian' ? edge.width / 2 + 1.1 : Math.min(2.4, edge.width / 4);
    return { edgeId: edge.id, distance, offset, type, stopped: false, ...pointOn(edge, distance, offset) };
  }
  advance(actor, dt, speed, canStand = () => true) {
    let edge = this.edges.get(actor.edgeId); if (!edge) return null;
    let stopped = false;
    let distance = actor.distance + Math.max(0, speed) * Math.max(0, Math.min(.25, dt));
    while (distance > edge.length) {
      distance -= edge.length;
      const outgoing = (this.nodes.get(edge.to)?.outgoing ?? []).filter(next => next.to !== edge.from);
      if (!outgoing.length) { stopped = true; distance = edge.length; break; }
      edge = outgoing[Math.floor(actor.distance + edge.length) % outgoing.length]; actor.edgeId = edge.id;
    }
    const candidate = pointOn(edge, distance, actor.offset);
    if (!canStand(candidate, actor.type === 'pedestrian' ? .4 : 1.2)) { actor.stopped = true; return actor; }
    Object.assign(actor, candidate, { edgeId: edge.id, distance, stopped }); return actor;
  }
  route(start, end) {
    const a = this.nearest(start, 40), b = this.nearest(end, 40); if (!a || !b) return { ok: false, reason: 'No resident drivable road within 40 metres of the requested route.' };
    const starts = [...this.edges.values()].filter(edge => edge.id === `${a.roadId}:f` || edge.id === `${a.roadId}:r`), targets = [...this.edges.values()].filter(edge => edge.id === `${b.roadId}:f` || edge.id === `${b.roadId}:r`);
    const directedDistance = (edge, along) => edge.id.endsWith(':f') ? along : edge.length - along;
    const queue = starts.map(edge => ({ node: edge.to, cost: edge.length - directedDistance(edge, a.along), segments: [{ id: edge.id, start: directedDistance(edge, a.along), end: edge.length }] })), seen = new Map();
    let best = null;
    for (const edge of starts) if (targets.includes(edge)) {
      const from = directedDistance(edge, a.along), to = directedDistance(edge, b.along);
      if (to >= from && (!best || to - from < best.cost)) best = { cost: to - from, segments: [{ id: edge.id, start: from, end: to }] };
    }
    while (queue.length) {
      queue.sort((x, y) => x.cost - y.cost); const item = queue.shift();
      if (best && item.cost >= best.cost) continue;
      if (seen.has(item.node) && seen.get(item.node) <= item.cost) continue; seen.set(item.node, item.cost);
      for (const edge of targets) if (edge.from === item.node) { const endDistance = directedDistance(edge, b.along), cost = item.cost + endDistance; if (!best || cost < best.cost) best = { cost, segments: [...item.segments, { id: edge.id, start: 0, end: endDistance }] }; }
      for (const edge of this.nodes.get(item.node)?.outgoing ?? []) queue.push({ node: edge.to, cost: item.cost + edge.length, segments: [...item.segments, { id: edge.id, start: 0, end: edge.length }] });
    }
    if (best) {
      const points = best.segments.flatMap(segment => { const edge = this.edges.get(segment.id); return [pointOn(edge, segment.start), ...edge.points.filter((p, i) => edge.lengths[i] > segment.start && edge.lengths[i] < segment.end).map(p => ({ ...p, y: p.y + .055 })), pointOn(edge, segment.end)]; });
      return { ok: true, edges: best.segments.map(segment => segment.id), meters: best.cost, points, startSnapMeters: a.distance, endSnapMeters: b.distance, coverage: 'resident imported directed road graph only' };
    }
    return { ok: false, reason: 'The imported resident road graph has no directed connection between these points.' };
  }
}

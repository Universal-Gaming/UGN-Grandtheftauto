import { FloatingOrigin, geographicToWorld, worldToGeographic, worldToProjected, projectedToWorld } from './coordinates.mjs';
import { sampleTerrain } from './geometry-data.mjs';
import { TileStream } from './tile-stream.mjs';
import { CollisionRegistry, RoadNetwork } from './navigation.mjs';
import { GeometryCompiler, createMaterials, createTileVisual } from './tile-visual.mjs';
import { createBoroughMap, drawNYCMap } from './map.mjs';
import { createStreetDetails } from './street-details.mjs';
import { SurfaceRegistry, surfaceLift } from './surfaces.mjs';

async function fetchJSON(url, metadata, fetcher) {
  const response = await fetcher(url); if (!response.ok) throw new Error(response.status===409?'World dataset changed. Restart the Windows launcher.':`${url}: HTTP ${response.status}`);
  const buffer = await response.arrayBuffer();
  if (metadata?.bytes && metadata.bytes !== buffer.byteLength) throw new Error('Geographic metadata byte length differs from manifest.');
  if (metadata?.sha256) {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))].map(v => v.toString(16).padStart(2, '0')).join('');
    if (hash !== metadata.sha256) throw new Error('Geographic metadata SHA-256 differs from manifest.');
  }
  return JSON.parse(new TextDecoder().decode(buffer));
}

/** World state uses double precision projected metres; only tile-local GPU buffers use Float32. */
export async function createNYCWorld(scene, assets, options = {}) {
  const manifestUrl = options.manifestUrl ?? new URL('../../world/manifest.json', import.meta.url).href;
  const fetcher = (options.fetcher ?? globalThis.fetch).bind(globalThis);
  const manifest = await fetchJSON(manifestUrl, null, fetcher);
  const baseUrl = new URL(options.assetBaseUrl ?? '.', manifestUrl).href;
  const boroughData = await fetchJSON(new URL(manifest.boroughs.url, baseUrl).href, manifest.boroughs, fetcher);
  const boroughMap = createBoroughMap(boroughData, manifest.origin);
  const shared = await createMaterials(assets), compiler = new GeometryCompiler(options);
  const floatingOrigin = new FloatingOrigin(options.floatingOrigin), collision = new CollisionRegistry(manifest.origin), network = new RoadNetwork(manifest.origin);
  const surfaces = new SurfaceRegistry(manifest.origin);
  const collisionMeshes = [], visuals = new Map(); let disposed = false, lastPopulationCenter = manifest.spawn, streetscape = null;
  const placeVisual = (visual, metadata) => {
    const origin = metadata.origin ?? [metadata.x * 256, ((metadata.n ?? metadata.z) + 1) * 256];
    const p = floatingOrigin.toRender(projectedToWorld({ easting: origin[0], northing: origin[1], elevation: manifest.origin.elevation }, manifest.origin));
    visual.group.position.set(p.x, p.y, p.z);
  };
  const stream = new TileStream(manifest, {
    ...options, manifestUrl, assetBaseUrl: baseUrl, fetcher,
    async onLoad(tile, metadata) {
      const compiled = await compiler.compile(tile, manifest.origin);
      const visual = createTileVisual(compiled, shared);
      if (disposed) { visual.dispose(); throw new Error('World was disposed during tile preparation.'); }
      collision.addTile(tile); network.addTile(tile); visual.estimatedBytes += surfaces.addTile(tile, compiled); placeVisual(visual, metadata); scene.add(visual.group);
      collisionMeshes.push(...visual.collisionMeshes); visuals.set(tile.id, visual); return visual;
    },
    onUnload(visual, metadata) {
      collision.removeTile(metadata.id); network.removeTile(metadata.id); surfaces.removeTile(metadata.id); visuals.delete(metadata.id);
      for (const mesh of visual.collisionMeshes) { const i = collisionMeshes.indexOf(mesh); if (i >= 0) collisionMeshes.splice(i, 1); }
      visual.dispose();
    }
  });
  const terrainHeight = p => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return null;
    const record = stream.tileAt(p); if (record?.status !== 'ready') return null;
    if (!boroughMap.contains(p)) return null;
    const projected = worldToProjected(p, manifest.origin);
    return sampleTerrain(record.data.terrain, projected.easting, projected.northing);
  };
  const groundHeight = (x, z) => {
    const p = typeof x === 'object' ? x : { x, z }, terrain = terrainHeight(p); if (terrain === null) return null;
    const tileId = stream.tileAt(p).metadata.id, source = surfaces.at(p, tileId), coverage = surfaces.coverageAt(tileId);
    if (source) return terrain - (manifest.origin.elevation ?? 0) + surfaceLift[source.kind];
    if (coverage.roadbed && coverage.sidewalk) return terrain - (manifest.origin.elevation ?? 0);
    const road = network.nearest(p, 24);
    if (road && (!coverage.roadbed && road.distance <= road.width / 2 || !coverage.sidewalk && road.distance > road.width / 2 && road.distance <= road.width / 2 + 2.2)) return terrain - (manifest.origin.elevation ?? 0) + (road.distance > road.width / 2 ? .18 : .055);
    return terrain - (manifest.origin.elevation ?? 0);
  };
  const blocked = (x, z, radius = .4) => {
    const p = { x, z };
    if (terrainHeight(p) === null || collision.hit(p, radius)) return true;
    if (streetscape?.obstacles?.some(obstacle => Math.hypot(x - obstacle.x, z - obstacle.z) < radius + obstacle.radius)) return true;
    for (const [dx, dz] of [[radius, 0], [-radius, 0], [0, radius], [0, -radius]]) if (terrainHeight({ x: x + dx, z: z + dz }) === null) return true;
    return false;
  };
  const world = {
    kind: 'nyc', manifest, coverage: manifest.coverage, boroughMap, floatingOrigin, collisionMeshes, roadMaterial: shared.materials.road,
    get initialSpawn() { return { ...manifest.spawn }; },
    get loadedRoads() { return [...network.roads.values()]; },
    get roadSegments() { return [...network.roads.values()].filter(road => road.drivable); },
    navigation: network,
    surfaceCandidates: (kind, center, radius, maximum) => surfaces.candidates(kind, center, radius, maximum),
    surfaceCoverageAt(x, z) { const p = typeof x === 'object' ? x : { x, z }; return surfaces.coverageAt(stream.tileAt(p)?.metadata.id); },
    surfaceAt(x, z) {
      const p = typeof x === 'object' ? x : { x, z }, record = stream.tileAt(p); if (record?.status !== 'ready' || terrainHeight(p) === null) return null;
      const source = surfaces.at(p, record.metadata.id); if (!source) return null;
      const pedestrianCandidate = source.kind === 'sidewalk' && surfaces.pedestrianCandidateAt(p, record.metadata.id);
      return { id: source.id, kind: source.kind, sourceId: source.sourceId, sourceRecordId: source.sourceRecordId, sourceVersion: source.sourceVersion, captureYear: source.captureYear, sourceGeometry: source.sourceGeometry, subCode: source.subCode ?? source.sub_code ?? source.properties?.subCode ?? source.properties?.sub_code, horizontalGeometry: 'authoritative-source-polygon', groundSupported: true, pedestrianAccessibleCandidate: pedestrianCandidate, pedestrianAccess: pedestrianCandidate ? 'source-candidate' : 'unknown', pedestrianAccessVerified: false, verticalGeometryVerified: false, verticalPlacement: 'estimated-dem-drape' };
    },
    toRender: p => floatingOrigin.toRender(p), fromRender: p => floatingOrigin.fromRender(p),
    worldToGeographic: p => worldToGeographic(p, manifest.origin),
    geographicToWorld: (longitude, latitude) => geographicToWorld(longitude, latitude, manifest.origin),
    blocked, groundHeight, elevation: p => terrainHeight(p), nearestRoad: p => {
      const road = network.nearest(p); if (!road) return null;
      const height = terrainHeight(road); if (height !== null) road.y = height - (manifest.origin.elevation ?? 0) + .055;
      return road;
    },
    getSpawn() {
      const spawn = manifest.spawn, road = network.nearest(spawn), yaw = spawn.yaw ?? road?.heading ?? 0;
      const nx = -Math.cos(yaw), nz = Math.sin(yaw), half = (road?.width ?? 8) / 2;
      const coverage = world.surfaceCoverageAt(spawn);
      if (coverage.sidewalk) {
        const cars = [1, -1].map(side => ({ x: spawn.x + nx * side * Math.max(1.5, half - 1.35), z: spawn.z + nz * side * Math.max(1.5, half - 1.35), yaw }));
        cars.push({ x: spawn.x, z: spawn.z, yaw }, ...world.surfaceCandidates('roadbed', spawn, 8, 32).map(p => ({ x: p.x, z: p.z, yaw })));
        for (const car of cars) {
          if (blocked(car.x, car.z, 1.1) || coverage.roadbed && world.surfaceAt(car)?.kind !== 'roadbed') continue;
          const foot = world.surfaceCandidates('sidewalk', car, 4.49, 160).find(p => world.surfaceAt(p)?.kind === 'sidewalk' && !blocked(p.x, p.z, .4));
          if (foot) return { player: { x: foot.x, z: foot.z, yaw, y: 0, vy: 0 }, car };
        }
      }
      if (!coverage.sidewalk) {
      for (const side of [1, -1]) {
        const car = { x: spawn.x + nx * side * Math.max(1.5, half - 1.35), z: spawn.z + nz * side * Math.max(1.5, half - 1.35), yaw };
        const player = { x: spawn.x + nx * side * (half + 1.1), z: spawn.z + nz * side * (half + 1.1), yaw, y: 0, vy: 0 };
        if (!blocked(car.x, car.z, 1.1) && !blocked(player.x, player.z, .4)) return { player, car };
      }
      }
      for (const side of [1, -1]) {
        const car = { x: spawn.x + nx * side * 3, z: spawn.z + nz * side * 3, yaw };
        if (!blocked(spawn.x, spawn.z, .4) && !blocked(car.x, car.z, 1.1) && (!coverage.roadbed || world.surfaceAt(car)?.kind === 'roadbed')) return { player: { x: spawn.x, z: spawn.z, y: 0, vy: 0, yaw }, car };
      }
      throw new Error('No safe initial placement is supported by the available source geography.');
    },
    update(position, drawDistance = 256, night = 0, wet = 0, direction) {
      lastPopulationCenter = position;
      const rebase = floatingOrigin.update(position);
      if (rebase) for (const [id, visual] of visuals) placeVisual(visual, stream.tiles.get(id).metadata);
      stream.update(position, Math.max(256, drawDistance + 128), direction);
      streetscape?.update();
      shared.materials.litPane.emissiveIntensity = Math.max(0, night) * 1.5;
      for (const name of ['brick', 'stone', 'glass']) shared.materials[name].emissiveIntensity = Math.max(0, night) * .6;
      shared.materials.road.roughness = .92 - Math.min(1, Math.max(0, wet)) * .66;
      for (const [id, visual] of visuals) {
        const bounds = stream.tiles.get(id).metadata.bounds;
        visual.detail.visible = Math.hypot((bounds[0] + bounds[2]) / 2 - position.x, (bounds[1] + bounds[3]) / 2 - position.z) < 150;
      }
      return rebase;
    },
    stepPopulation(actor, dt, index, type = 'vehicle') {
      // Ambient characters use physically supported source sidewalks. CSCL
      // road access flags do not certify access to a separate sidewalk layer.
      const pedestrianPlacement = p => world.surfaceAt(p)?.kind === 'sidewalk';
      const supportedPlacement = p => !blocked(p.x, p.z, type === 'pedestrian' ? .4 : 1.2) && (type !== 'pedestrian' || !world.surfaceCoverageAt(p).sidewalk || pedestrianPlacement(p));
      if (type === 'pedestrian' && actor.route && world.surfaceCoverageAt(actor.route).sidewalk && !pedestrianPlacement(actor.route)) actor.route = null;
      if (!actor.route || !network.edges.has(actor.route.edgeId)) {
        for (let attempt = 0; attempt < 20; attempt++) {
          const route = network.seed(index + attempt * 13, type, lastPopulationCenter);
          if (route && supportedPlacement(route)) { actor.route = route; break; }
        }
      }
      if (!actor.route) return null;
      const route = network.advance(actor.route, dt, type === 'pedestrian' ? 1.2 + index % 4 * .12 : 5 + index % 6 * .5, supportedPlacement);
      if (!route) { actor.route = null; return null; }
      const y = groundHeight(route.x, route.z); if (y === null) return null;
      return { x: route.x, z: route.z, y, heading: route.heading, stopped: route.stopped, crossingPolicy: type === 'pedestrian' ? 'Stop where supported sidewalk ends; crosswalk routing is not verified.' : undefined };
    },
    async teleport({ longitude, latitude }) {
      let p;
      try { p = geographicToWorld(Number(longitude), Number(latitude), manifest.origin); } catch (error) { return { ok: false, code: 'invalid-coordinate', message: error.message }; }
      if (!stream.tileAt(p)) return { ok: false, code: 'unavailable-coverage', message: 'This coordinate has borough boundary data but no generated playable tile.' };
      const previousPosition = stream.lastPosition ? { ...stream.lastPosition } : null;
      const fail = async (code, message) => {
        // A rejected destination must not leave the active player standing in
        // terrain that the trial load evicted. Only residency changes here;
        // the caller retains ownership of player, car and camera state.
        if (previousPosition && !disposed) {
          try { await stream.ensure(previousPosition, 256); }
          catch (error) { message += ` Previous location could not be reloaded: ${error.message}`; }
        }
        return { ok: false, code, message };
      };
      try { await stream.ensure(p, 256); } catch (error) { return fail('tile-error', error.message); }
      if (blocked(p.x, p.z, .4)) return fail('blocked', 'This coordinate intersects a building, water, or terrain without verified coverage.');
      return { ok: true, position: { x: p.x, z: p.z, y: 0, vy: 0, yaw: network.nearest(p)?.heading ?? 0 }, groundHeight: groundHeight(p), geographic: worldToGeographic({ ...p, y: groundHeight(p) }, manifest.origin) };
    },
    drawMap(ctx, settings) { drawNYCMap(ctx, settings, world); },
    inspectAt(p) {
      const feature = collision.inspect(p), geographic = worldToGeographic({ ...p, y: groundHeight(p) ?? 0 }, manifest.origin);
      const tileId = stream.tileAt(p)?.metadata.id, sourceSurface = surfaces.at(p, tileId, false);
      return { geographic, projected: worldToProjected(p, manifest.origin), tile: stream.coverageAt(p), elevation: terrainHeight(p), surface: world.surfaceAt(p), sourceSurface: sourceSurface ? { id: sourceSurface.id, kind: sourceSurface.kind, sourceRecordId: sourceSurface.sourceRecordId, sourceVersion: sourceSurface.sourceVersion, captureYear: sourceSurface.captureYear, sourceGeometry: sourceSurface.sourceGeometry, verticalGeometryVerified: false, verticalPlacement: 'estimated-dem-drape', groundSupported: !!surfaces.at(p, tileId) } : null, surfaceCoverage: surfaces.coverageAt(tileId), building: feature ? { id: feature.id, sourceId: feature.sourceId, tier: feature.accuracyTier ?? feature.tier, height: feature.height, groundElevation: feature.groundElevation, constructionYear: feature.constructionYear, estimatedFacade: true, distance: feature.distance ?? 0 } : null, road: network.nearest(p, 40) };
    },
    snapshot() {
      const streaming = stream.snapshot();
      return { projection: manifest.projection, tileSize: 256, scale: '1:1 projected metres', origin: manifest.origin, floatingOrigin: { ...floatingOrigin.offset }, rebases: floatingOrigin.rebases, coverage: manifest.coverage, residentBuildings: collision.features.size, residentRoads: network.roads.size, directedRoadEdges: network.edges.size, authoritativeSurfaces: { ...surfaces.snapshot(), omittedSupportTriangles: [...visuals.values()].reduce((n, v) => n + v.surfaceRanges.reduce((s, surface) => s + surface.omittedSupportTriangles, 0), 0) }, facadeWindows: [...visuals.values()].reduce((n, v) => n + v.facadeWindows, 0), estimatedStreetDetails: streetscape?.count ?? 0, geometryWorkers: compiler.workers.length, ...streaming, budgetExceeded: streaming.residentBytes > streaming.budgetBytes };
    },
    dispose() { disposed = true; streetscape?.dispose(); stream.dispose(); compiler.dispose(); shared.dispose(); }
  };
  try { await stream.ensure(manifest.spawn, 256); } catch (error) { world.dispose(); throw error; }
  if (terrainHeight(manifest.spawn) === null || collision.hit(manifest.spawn, .4)) { world.dispose(); throw new Error('Source spawn does not have safe verified terrain.'); }
  try { streetscape = await createStreetDetails(scene, assets, world); streetscape.update(); } catch (error) { world.dispose(); throw error; }
  return world;
}

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { ShapeUtils, Vector2 } from 'three';
import { launchBrowser, servePublic } from './browser-support.mjs';

const output = 'artifacts/nyc-surfaces-browser';
await mkdir(output, { recursive: true });
const server = await servePublic(), browser = await launchBrowser();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();
const worldURL = new URL('world/', server.url);
const evidence = { startedAt: new Date().toISOString(), checks: [], errors: [], receipts: [] };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const archives = new Map(), layers = new Map();
page.on('pageerror', error => evidence.errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') evidence.errors.push(message.text()); });
page.on('response', response => { if (response.status() >= 400) evidence.errors.push(`HTTP ${response.status()} ${response.url()}`); });
page.on('requestfailed', request => evidence.errors.push(`${request.failure()?.errorText} ${request.url()}`));
page.on('request', request => {
  const url = request.url();
  if (!url.startsWith(server.url) && !url.startsWith('data:') && !url.startsWith(`blob:${new URL(server.url).origin}/`)) evidence.errors.push(`Outside Pages prefix: ${url}`);
});

async function fetchAsset(reference) {
  const url = new URL(reference.url, worldURL);
  assert(url.href.startsWith(worldURL.href), 'Source provenance must resolve within the deployed world directory.');
  const response = await context.request.get(url.href);
  assert.equal(response.status(), 200, `Missing deployed surface/provenance asset: ${url.href}`);
  const bytes = await response.body();
  assert.equal(bytes.length, reference.bytes, `Byte length: ${url.href}`);
  assert.equal(digest(bytes), reference.sha256, `SHA256: ${url.href}`);
  return bytes;
}

async function surfaceLayer(metadata) {
  assert(metadata?.surfaces, 'A supported surface must have an installed sidecar.');
  if (layers.has(metadata.id)) return layers.get(metadata.id);
  const compressed = await fetchAsset(metadata.surfaces.compressed);
  const bytes = gunzipSync(compressed);
  assert.equal(bytes.length, metadata.surfaces.bytes);
  assert.equal(digest(bytes), metadata.surfaces.sha256);
  const layer = JSON.parse(bytes);
  layers.set(metadata.id, layer);
  return layer;
}

async function sourceReceipt(sample, manifest) {
  const metadata = manifest.tiles.find(tile => tile.id === sample.inspect.tile.id);
  const layer = await surfaceLayer(metadata);
  const derived = layer.surfaces.find(surface => surface.id === sample.surface.id);
  assert(derived, 'Runtime source ID must exist in its actual tile sidecar.');
  const reference = derived.sourceGeometry;
  assert(reference?.url && reference.featureId === derived.id);
  if (!archives.has(reference.url)) {
    const packed = await fetchAsset(reference), raw = gunzipSync(packed);
    assert.equal(raw.length, reference.uncompressedBytes);
    assert.equal(digest(raw), reference.uncompressedSha256);
    const archive = JSON.parse(raw);
    assert.equal(archive.projection, 'EPSG:32618');
    assert.equal(archive.geographicCrs, 'EPSG:4326');
    archives.set(reference.url, archive);
  }
  const archive = archives.get(reference.url), original = archive.features[reference.featureIndex];
  assert.equal(archive.source.id, sample.surface.kind === 'roadbed' ? 'i36f-5ih7' : '52n9-sdep');
  assert.equal(archive.source.author, 'NYC Office of Technology and Innovation');
  assert.equal(archive.source.license, 'NYC-Open-Data-Terms');
  assert.equal(original?.id, reference.featureId);
  assert.equal(digest(JSON.stringify(original) + '\n'), reference.featureSha256);
  assert.equal(original.kind, sample.surface.kind);
  assert.equal(original.sourceId, sample.surface.sourceId);
  assert.equal(original.sourceRecordId, sample.surface.sourceRecordId);
  assert.equal(original.sourceVersion, sample.surface.sourceVersion);
  assert.equal(original.captureYear, 2022);
  assert.equal(sample.surface.captureYear, original.captureYear);
  assert.equal(Number(sample.surface.subCode), Number(original.properties.subCode));
  assert.equal(original.verticalGeometryVerified, false);
  evidence.receipts.push({ tileId: metadata.id, sidecar: metadata.surfaces, sourceGeometry: reference, sourceId: original.sourceId, sourceRecordId: original.sourceRecordId, sourceVersion: original.sourceVersion, sourceVersionUtc: new Date(original.sourceVersion * 1000).toISOString(), captureYear: original.captureYear, subCode: original.properties.subCode, sourceDatasetId: archive.source.id, sourceAuthor: archive.source.author, sourceLicense: archive.source.license });
  return original;
}

async function rendered(count = 2) {
  const before = await page.evaluate(() => ugnCity.metrics.renderedFrames);
  await page.waitForFunction(({ before, count }) => ugnCity.metrics.renderedFrames >= before + count, { before, count }, { timeout: 120000 });
}

async function capture(name) {
  const previous = await page.evaluate(() => { const previous = ugnCity.captureFrame; ugnCity.captureFrame = true; return previous; });
  try { await page.screenshot({ path: `${output}/${name}.png`, timeout: 60000 }); }
  finally { await page.evaluate(previous => { ugnCity.captureFrame = previous; }, previous); }
}

async function inspect(point) {
  return page.evaluate(point => {
    const world = ugnCity.world;
    return { point, geographic: world.worldToGeographic(point), surface: world.surfaceAt(point), coverage: world.surfaceCoverageAt(point), ground: world.groundHeight(point), dem: world.elevation(point), originElevation: world.manifest.origin.elevation ?? 0, inspect: world.inspectAt(point) };
  }, point);
}

function assertSurface(sample, kind) {
  assert.equal(sample.surface?.kind, kind);
  assert.equal(sample.surface.groundSupported, true);
  assert.equal(sample.surface.horizontalGeometry, 'authoritative-source-polygon');
  assert.equal(sample.surface.verticalGeometryVerified, false);
  assert.equal(sample.surface.verticalPlacement, 'estimated-dem-drape');
  assert(sample.surface.sourceRecordId && Number.isFinite(sample.surface.sourceVersion));
  assert(/^[a-f\d]{64}$/i.test(sample.surface.sourceGeometry.sha256));
  assert.deepEqual(sample.inspect.surface, sample.surface);
  assert.equal(sample.inspect.tile.ready, true);
  assert.deepEqual(sample.coverage, { roadbed: true, sidewalk: true });
  assert(Number.isFinite(sample.dem) && Number.isFinite(sample.ground));
  const lift = kind === 'roadbed' ? .055 : .18;
  assert(Math.abs(sample.ground + sample.originElevation - sample.dem - lift) < 1e-5, `${kind} ground support must follow DEM + ${lift} m.`);
}

function triangleCenters(rings, limit = 30) {
  const vectors = rings.map(ring => ring.slice(0, -1).map(point => new Vector2(...point)));
  if (!vectors[0]?.length) return [];
  const points = vectors.flat();
  return ShapeUtils.triangulateShape(vectors[0], vectors.slice(1)).map(indices => {
    const [a, b, c] = indices.map(index => points[index]);
    return { easting: (a.x + b.x + c.x) / 3, northing: (a.y + b.y + c.y) / 3, area: Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2 };
  }).sort((a, b) => b.area - a.area).slice(0, limit);
}

try {
  const manifestResponse = await context.request.get(new URL('manifest.json', worldURL).href);
  assert.equal(manifestResponse.status(), 200);
  const manifestBytes = await manifestResponse.body(), manifest = JSON.parse(manifestBytes);
  evidence.manifestSha256 = digest(manifestBytes);
  assert(manifest.tiles.some(tile => tile.surfaces), 'This test needs a freshly built authoritative-surface world.');
  await page.goto(`${server.url}original/?world=nyc`);
  await page.waitForFunction(() => window.ugnCity?.ready || window.ugnCity?.error, null, { timeout: 180000 });
  assert.equal(await page.evaluate(() => ugnCity.error), undefined);
  evidence.renderer = await page.evaluate(() => ({ gpu: ugnCity.gpuName, softwareRenderer: ugnCity.softwareRenderer, viewport: { width: innerWidth, height: innerHeight } }));
  assert.equal(evidence.renderer.softwareRenderer, false, 'This junction visual review requires actual hardware rendering.');
  await page.evaluate(() => ugnCity.applySettings({ preset: 'high', weather: 'clear', hour: 14, weatherCycle: false, dayCycle: false, distance: 12 }));
  await rendered(3);

  const junction = await page.evaluate(() => {
    const world = ugnCity.world, center = ugnCity.state.player;
    for (const point of world.surfaceCandidates('roadbed', center, 600, 2000)) {
      const surface = world.surfaceAt(point);
      if (Number(point.subCode) !== 350010 || surface?.kind !== 'roadbed' || world.blocked(point.x, point.z, .6)) continue;
      const cross = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].map(([x, z]) => ({ x: point.x + x, z: point.z + z }));
      if (cross.every(p => world.surfaceAt(p)?.id === surface.id)) return { point: { x: point.x, z: point.z }, cross, surface };
    }
    return null;
  });
  assert(junction, 'Installed official subCode 350010 must supply a clear, supported intersection interior.');
  const geo = await page.evaluate(point => ugnCity.world.worldToGeographic(point), junction.point);
  assert.equal((await page.evaluate(geo => ugnCity.teleport(geo), geo)).ok, true);
  await page.evaluate(() => { ugnCity.state.pitch = .5; ugnCity.state.orbit = ugnCity.world.nearestRoad(ugnCity.state.player)?.heading ?? 0; });
  await rendered(3);
  evidence.junction = await inspect(junction.point);
  assertSurface(evidence.junction, 'roadbed');
  assert.equal(Number(evidence.junction.surface.subCode), 350010);
  for (const point of junction.cross) {
    const sample = await inspect(point); assertSurface(sample, 'roadbed');
    assert.equal(sample.surface.id, evidence.junction.surface.id, 'An estimated sidewalk ribbon must not bisect the official intersection.');
  }
  await sourceReceipt(evidence.junction, manifest);
  evidence.checks.push('Geographic teleport into an official 350010 intersection; source identity/hash/vintage, exact rendered surface and DEM + 0.055m verified across its interior.');
  await capture('junction-day');

  const heading = await page.evaluate(point => {
    const world = ugnCity.world;
    for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const target = { x: point.x + Math.sin(heading), z: point.z + Math.cos(heading) };
      const actors = [ugnCity.state.car, ...ugnCity.traffic.filter(actor => actor.model.visible)];
      if (world.surfaceAt(target)?.kind === 'roadbed' && !world.blocked(target.x, target.z, .5) && actors.every(actor => Math.hypot(actor.x - target.x, actor.z - target.z) > 4)) return heading;
    }
    return null;
  }, junction.point);
  if (heading !== null) {
    await page.evaluate(heading => { ugnCity.state.orbit = heading; }, heading);
    await page.getByLabel('Real New York City development world', { exact: true }).focus();
    await page.keyboard.down('w');
    try { await page.waitForFunction(point => Math.hypot(ugnCity.state.player.x - point.x, ugnCity.state.player.z - point.z) > .25, junction.point, { timeout: 30000 }); }
    finally { await page.keyboard.up('w'); }
    const moved = await page.evaluate(() => ({ x: ugnCity.state.player.x, z: ugnCity.state.player.z }));
    assertSurface(await inspect(moved), 'roadbed');
    evidence.movement = { from: junction.point, to: moved, heading };
  } else evidence.movement = { attempted: false, reason: 'No one-metre roadbed direction clear of current vehicles.' };

  const sidewalk = await page.evaluate(center => {
    const world = ugnCity.world;
    for (const point of world.surfaceCandidates('sidewalk', center, 150, 1000)) if (world.surfaceAt(point)?.kind === 'sidewalk' && !world.blocked(point.x, point.z, .5)) return { x: point.x, z: point.z };
    return null;
  }, junction.point);
  assert(sidewalk, 'The junction must have a supported authoritative sidewalk sample.');
  const sidewalkGeo = await page.evaluate(point => ugnCity.world.worldToGeographic(point), sidewalk);
  assert.equal((await page.evaluate(geo => ugnCity.teleport(geo), sidewalkGeo)).ok, true);
  await rendered(2);
  evidence.sidewalk = await inspect(sidewalk);
  assertSurface(evidence.sidewalk, 'sidewalk');
  await sourceReceipt(evidence.sidewalk, manifest);
  await capture('sidewalk-day');
  evidence.checks.push('Geographic teleport onto supported source sidewalk; exact sidecar/source archive and DEM + 0.18m verified with vertical placement explicitly estimated.');

  const drape = await page.evaluate(center => {
    const world = ugnCity.world;
    return world.surfaceCandidates('roadbed', center, 230, 500).filter(point => world.surfaceAt(point)?.kind === 'roadbed').map(point => ({ point: { x: point.x, z: point.z }, dem: world.elevation(point), ground: world.groundHeight(point), origin: world.manifest.origin.elevation ?? 0 })).filter(sample => Number.isFinite(sample.dem));
  }, junction.point);
  assert(drape.length > 3);
  drape.sort((a, b) => a.dem - b.dem);
  evidence.drape = [drape[0], drape.at(-1)];
  assert(evidence.drape[1].dem - evidence.drape[0].dem > .05, 'Real sloping DEM samples must demonstrate draping rather than a single flat deck.');
  for (const sample of evidence.drape) assert(Math.abs(sample.ground + sample.origin - sample.dem - .055) < 1e-5);

  const sourcePoints = [], holes = [];
  for (const archive of archives.values()) for (const feature of archive.features) {
    if (!feature.polygon?.length) continue;
    const local = point => ({ x: point.easting - manifest.origin.easting, z: manifest.origin.northing - point.northing });
    const near = point => Math.hypot(point.x - junction.point.x, point.z - junction.point.z) < 500;
    for (const ring of feature.polygon.slice(1)) {
      const point = triangleCenters([ring], 1)[0];
      if (point && near(local(point))) holes.push({ id: feature.id, kind: feature.kind, point: local(point) });
    }
    const a = feature.polygon[0][0];
    if (Math.hypot(a[0] - manifest.origin.easting - junction.point.x, manifest.origin.northing - a[1] - junction.point.z) > 1500) continue;
    for (const point of triangleCenters(feature.polygon, 12)) if (near(local(point))) sourcePoints.push({ id: feature.id, kind: feature.kind, point: local(point) });
  }
  const residentHoles = await page.evaluate(holes => {
    const world = ugnCity.world, found = [];
    for (const hole of holes) {
      const info = world.inspectAt(hole.point);
      if (info.tile.ready && info.surfaceCoverage.roadbed && info.surfaceCoverage.sidewalk && Number.isFinite(info.elevation)) found.push({ ...hole, actual: info.surface, inspect: info });
    }
    return found;
  }, holes);
  for (const hole of residentHoles) {
    const metadata = manifest.tiles.find(tile => tile.id === hole.inspect.tile.id);
    if ((await surfaceLayer(metadata)).surfaces.some(surface => surface.id === hole.id)) { evidence.sourceHole = hole; break; }
  }
  assert(evidence.sourceHole, 'A retained actual source hole must be queryable in a resident surface tile.');
  assert.notEqual(evidence.sourceHole.actual?.id, evidence.sourceHole.id, 'A surface must not fill its own source hole; another legitimate source feature may overlap.');
  evidence.unsupported = await page.evaluate(points => {
    const world = ugnCity.world;
    for (const sample of points) {
      const info = world.inspectAt(sample.point);
      if (info.tile.ready && info.surfaceCoverage.roadbed && info.surfaceCoverage.sidewalk && Number.isFinite(info.elevation) && info.sourceSurface?.id === sample.id && !info.sourceSurface.groundSupported) return { ...sample, inspect: info, ground: world.groundHeight(sample.point), origin: world.manifest.origin.elevation ?? 0 };
    }
    return null;
  }, sourcePoints);
  assert(evidence.unsupported, 'A real unsupported 2D source portion must remain omitted instead of becoming a fabricated ground deck.');
  assert.equal(evidence.unsupported.inspect.surface, null);
  assert.equal(evidence.unsupported.inspect.sourceSurface.verticalGeometryVerified, false);
  assert(Math.abs(evidence.unsupported.ground + evidence.unsupported.origin - evidence.unsupported.inspect.elevation) < 1e-5);
  evidence.checks.push('Retained real source hole is not filled; unsupported source geometry remains omitted; supported road heights follow varying DEM samples.');

  assert.equal((await page.evaluate(geo => ugnCity.teleport(geo), geo)).ok, true);
  await page.evaluate(() => { ugnCity.applySettings({ weather: 'rain', hour: 18 }); ugnCity.atmosphere.clock.transitionTo('rain', 0); ugnCity.atmosphere.clock.update(20); });
  await rendered(3);
  evidence.rain = await page.evaluate(() => ({ state: ugnCity.atmosphere.state, rainVisible: ugnCity.atmosphere.rain.visible, puddleVisible: ugnCity.atmosphere.puddle.visible }));
  assert(evidence.rain.rainVisible && evidence.rain.state.wetness > .5);
  await capture('junction-rain');
  evidence.final = await page.evaluate(() => ({ world: ugnCity.world.snapshot(), metrics: ugnCity.metrics, rendererMemory: ugnCity.renderer.info.memory, jsHeapBytes: performance.memory?.usedJSHeapSize ?? null }));
  assert(evidence.final.world.residentTiles <= 25);
  assert(evidence.final.world.residentBytes <= evidence.final.world.budgetBytes);
  assert.equal(evidence.final.world.budgetExceeded, false);
  assert(evidence.final.world.authoritativeSurfaces.renderedParts > 0);
  assert.deepEqual(evidence.errors, []);
  evidence.checks.push('Hardware day/rain junction render under the Pages prefix; strict browser/network checks and tile/resident-memory limits passed.');
  evidence.status = 'passed';
} catch (error) {
  evidence.status = 'failed'; evidence.failure = error.stack;
  try { await capture('failure'); } catch {}
  throw error;
} finally {
  evidence.completedAt = new Date().toISOString();
  await writeFile(`${output}/report.json`, JSON.stringify(evidence, null, 2));
  await browser.close(); await server.close();
}
console.log(`NYC authoritative surfaces browser validation passed; evidence in ${output}.`);

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { TileStream } from '../web/original/nyc/tile-stream.mjs';

const origin = { easting: 512000, northing: 4500000, elevation: 0 }, hash = buffer => createHash('sha256').update(buffer).digest('hex');
const files = new Map(), tiles = [];
for (let i = 0; i < 3; i++) {
  const x = 2000 + i * 10, n = 17578, id = `${x}_${n}`, easting = x * 256, northing = (n + 1) * 256;
  const data = Buffer.from(JSON.stringify({ id, origin: [easting, northing], buildings: [], roads: [] })), gzip = gzipSync(data);
  files.set(`/world/${id}.json`, data); files.set(`/world/${id}.json.gz`, gzip);
  tiles.push({ id, x, n, origin: [easting, northing], bounds: [easting - origin.easting, origin.northing - northing, easting + 256 - origin.easting, origin.northing - northing + 256], url: `${id}.json`, bytes: data.length, sha256: hash(data), compressed: { url: `${id}.json.gz`, encoding: 'gzip', bytes: gzip.length, sha256: hash(gzip) } });
}
const manifest = { origin, tileSize: 256, projection: 'EPSG:32618', tiles };
const center = tile => ({ x: (tile.bounds[0] + tile.bounds[2]) / 2, z: (tile.bounds[1] + tile.bounds[3]) / 2 });
let calls = 0, loaded = 0, unloaded = 0, corrupt = false;
const stream = new TileStream(manifest, {
  manifestUrl: 'http://localhost/world/manifest.json', memoryBudgetBytes: 4096, maxResidentTiles: 2,
  fetcher: function(input) {
    assert.equal(this, globalThis, 'Native browser fetch requires its global receiver.');
    calls++; const file = files.get(new URL(input).pathname);
    return Promise.resolve(new Response(corrupt ? Buffer.from('corrupt bytes') : file));
  },
  onLoad: async data => { loaded++; return { id: data.id, estimatedBytes: 256 }; },
  onUnload: () => { unloaded++; }
});
assert.equal(stream.tileAt(center(tiles[0])).metadata.id, tiles[0].id, 'Grid lookup uses absolute UTM indices, independent of arbitrary scene origin.');
assert.equal(stream.coverageAt({ x: -10000, z: 0 }).available, false);
const firstEnsure = stream.ensure(center(tiles[0]), 0), duplicate = stream.request(tiles[0].id);
await Promise.all([firstEnsure, duplicate]);
assert.equal(calls, 1); assert.equal(loaded, 1); assert.equal(stream.snapshot().residentTiles, 1);
await stream.ensure(center(tiles[0]), 0); assert.equal(calls, 1, 'Resident data serves cache hits without fetching or compiling again.');
assert.ok(stream.downloadedBytes < files.get(`/world/${tiles[0].id}.json`).length + 50, 'Gzip response is decompressed and canonical bytes verified.');
await stream.ensure(center(tiles[1]), 0); assert.equal(stream.tiles.get(tiles[0].id).status, 'unloaded'); assert.equal(unloaded, 1);
corrupt = true;
await assert.rejects(stream.ensure(center(tiles[2]), 0), /differs from manifest/); assert.equal(stream.tiles.get(tiles[2].id).status, 'error');
assert.ok(stream.snapshot().errors.length === 1); assert.equal(stream.tiles.get(tiles[2].id).data, null);
corrupt = false; await stream.retry(tiles[2].id);
assert.equal(stream.tiles.get(tiles[2].id).status, 'ready'); assert.equal(loaded, 3, 'Retry only compiles a valid replacement.');
stream.dispose(); await Promise.resolve(); assert.equal(stream.snapshot().residentTiles, 0); assert.equal(stream.residentBytes, 0); assert.equal(unloaded, 3);
await assert.rejects(stream.request(tiles[0].id), /disposed/);
console.log('World streaming: native fetch binding, projected grid lookup, gzip/hash validation, resident cache, retry, unloading and disposal passed.');

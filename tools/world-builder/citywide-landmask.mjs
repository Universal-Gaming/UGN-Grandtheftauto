import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bounds, pointInPolygon } from './geometry.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), args = process.argv.slice(2);
const output = resolve(root, args.includes('--output') ? args[args.indexOf('--output') + 1] : 'artifacts/nyc-citywide/terrain');
assert(relative(root, output) && !relative(root, output).startsWith('..'), 'Mask output must remain inside this checkout.');
const digest = value => createHash('sha256').update(value).digest('hex');
const serial = value => JSON.stringify(value) + '\n';
async function atomic(name, bytes) { await writeFile(join(output, name + '.part'), bytes); await rename(join(output, name + '.part'), join(output, name)); }
const receipt = JSON.parse(await readFile(join(output, 'citywide-receipt.json'), 'utf8'));
const boundaryBytes = await readFile(join(root, 'assets/world/boroughs.json'));
const boundary = JSON.parse(boundaryBytes);
const polygons = boundary.features.flatMap(feature => feature.projectedGeometry.coordinates).map(polygon => ({ polygon, bounds: bounds(polygon[0]) }));
const mask = Buffer.alloc(receipt.columns * receipt.rows);
let landNodes = 0;
// Scan conversion tests all authoritative edges once per intersecting grid row.
// It has the same half-open ray-crossing semantics as pointInPolygon, including
// holes. It avoids millions of repeated scans of the detailed city shoreline.
for (let row = 0; row < receipt.rows; row++) {
  const northing = receipt.sampleOrigin[1] - row * receipt.spacing;
  for (const entry of polygons) {
    if (northing < entry.bounds[1] || northing > entry.bounds[3]) continue;
    const intersections = [];
    for (const ring of entry.polygon) for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1], b = ring[i];
      if ((a[1] > northing) !== (b[1] > northing)) intersections.push(a[0] + (b[0] - a[0]) * (northing - a[1]) / (b[1] - a[1]));
    }
    intersections.sort((a, b) => a - b);
    assert.equal(intersections.length % 2, 0, 'A closed polygon produced an odd scanline edge count.');
    for (let i = 0; i < intersections.length; i += 2) {
      const start = Math.max(0, Math.ceil((intersections[i] - receipt.sampleOrigin[0]) / receipt.spacing));
      const end = Math.min(receipt.columns, Math.ceil((intersections[i + 1] - receipt.sampleOrigin[0]) / receipt.spacing));
      for (let column = start; column < end; column++) mask[row * receipt.columns + column] = 1;
    }
  }
}
const direct = point => polygons.some(entry => point[0] >= entry.bounds[0] && point[0] <= entry.bounds[2] && point[1] >= entry.bounds[1] && point[1] <= entry.bounds[3] && pointInPolygon(point, entry.polygon));
let checked = 0, seed = 123456789;
for (let i = 0; i < 4096; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const index = seed % mask.length, row = Math.floor(index / receipt.columns), column = index % receipt.columns;
  const point = [receipt.sampleOrigin[0] + column * receipt.spacing, receipt.sampleOrigin[1] - row * receipt.spacing];
  assert.equal(Boolean(mask[index]), direct(point), `Scanline mask differs from exact source ring test at ${point}`); checked++;
}
for (const value of mask) landNodes += value;
await atomic('citywide-land-mask.u8', mask);
const validation = { verifiedAt: new Date().toISOString(), boundarySha256: digest(boundaryBytes), maskSha256: digest(mask), columns: receipt.columns, rows: receipt.rows, nodes: mask.length, landNodes, directPointComparisons: checked, differences: 0, method: 'Exact half-open ray crossing at each32m sample node, scan converted per source Polygon including holes. Triangle masking remains conservative at coastlines.' };
await atomic('land-mask-validation.json', serial(validation));
receipt.landMask = { path: 'citywide-land-mask.u8', bytes: mask.length, sha256: digest(mask), encoding: 'uint8;0=water,1=land', columns: receipt.columns, rows: receipt.rows, boundarySha256: digest(boundaryBytes), validation: { path: 'land-mask-validation.json', sha256: digest(serial(validation)), directPointComparisons: checked, differences: 0 } };
await atomic('citywide-receipt.json', serial(receipt));
console.log(serial(validation).trim());

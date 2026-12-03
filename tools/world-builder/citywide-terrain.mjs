import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sources } from './sources.mjs';
import { wgs84ToUtm18 } from '../../web/original/nyc/coordinates.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const output = resolve(root, option('--output', 'artifacts/nyc-citywide/terrain'));
assert(relative(root, output) && !relative(root, output).startsWith('..'), 'Terrain output must remain inside this checkout.');
await mkdir(output, { recursive: true });
const digest = value => createHash('sha256').update(value).digest('hex');
const serial = value => JSON.stringify(value) + '\n';
async function atomic(name, bytes) { await writeFile(join(output, name + '.part'), bytes); await rename(join(output, name + '.part'), join(output, name)); }
async function download(url, json = true) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(180000) });
      assert(response.ok, `HTTP ${response.status}: ${url}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      const value = json ? JSON.parse(bytes) : null;
      assert(!value?.error, serial(value?.error));
      return { bytes, value, url, sha256: digest(bytes), etag: response.headers.get('etag'), lastModified: response.headers.get('last-modified') };
    } catch (error) { if (attempt === 3) throw error; console.warn(`Terrain retry ${attempt + 1}: ${error.message}`); await new Promise(r => setTimeout(r, 1000 * (attempt + 1))); }
  }
}
function endpoint(path, params) { const url = new URL(sources.terrain.url + path); for (const [key, value] of Object.entries(params)) url.searchParams.set(key, typeof value === 'string' ? value : JSON.stringify(value)); return url.href; }

if (args.includes('--verify-grid')) {
  const receipt = JSON.parse(await readFile(join(output, 'citywide-receipt.json'), 'utf8'));
  const bytes = await readFile(join(output, receipt.grid.path));
  assert.equal(digest(bytes), receipt.grid.sha256);
  const locations = [[-74.0114, 40.7075], [-73.865, 40.85], [-73.96, 40.65], [-73.82, 40.73], [-74.15, 40.58]].map(([longitude, latitude]) => {
    const point = wgs84ToUtm18(longitude, latitude);
    const column = Math.round((point.easting - receipt.sampleOrigin[0]) / receipt.spacing), row = Math.round((receipt.sampleOrigin[1] - point.northing) / receipt.spacing);
    return { column, row, point: [receipt.sampleOrigin[0] + column * receipt.spacing, receipt.sampleOrigin[1] - row * receipt.spacing], gridElevation: bytes.readFloatLE((row * receipt.columns + column) * 4) };
  });
  const params = { f: 'json', geometryType: 'esriGeometryMultipoint', geometry: { points: locations.map(point => point.point), spatialReference: { wkid: 32618 } }, returnFirstValueOnly: 'true', interpolation: 'RSP_BilinearInterpolation', pixelSize: { x: 32, y: 32, spatialReference: { wkid: 32618 } } };
  const response = await download(endpoint('/getSamples', params));
  await atomic('grid-validation-source.json', response.bytes);
  const comparisons = response.value.samples.map(sample => ({ ...locations[Number(sample.locationId)], sourceElevation: Number(sample.value), difference: Number(sample.value) - locations[Number(sample.locationId)].gridElevation, rasterId: sample.rasterId, sourceResolution: sample.resolution }));
  assert.equal(comparisons.length, locations.length);
  const validation = { verifiedAt: new Date().toISOString(), gridSha256: receipt.grid.sha256, request: response.url, responseSha256: response.sha256, comparisons, maximumAbsoluteDifferenceMeters: Math.max(...comparisons.map(sample => Math.abs(sample.difference))) };
  assert(validation.maximumAbsoluteDifferenceMeters <= 1, 'Citywide export differs from matching-resolution USGS source samples by over one metre.');
  const productResponse = await download(endpoint('/query', { f: 'json', objectIds: [...new Set(comparisons.map(sample => sample.rasterId))].join(','), outFields: '*', returnGeometry: 'false' }));
  await atomic('validation-source-products.json', productResponse.bytes);
  validation.sampledSourceProducts = { path: 'validation-source-products.json', sha256: productResponse.sha256, scope: 'Products returned at the five independent borough validation locations; not a claim of every cell product ID.' };
  await atomic('grid-validation.json', serial(validation));
  receipt.independentValidation = { path: 'grid-validation.json', sha256: digest(serial(validation)), maximumAbsoluteDifferenceMeters: validation.maximumAbsoluteDifferenceMeters, checkedBoroughs: 5, sourceProducts: validation.sampledSourceProducts };
  receipt.underlyingProductResolution = '1 arc second (about 31m north/south), selected by USGS at 32m export resolution; not the finer pilot LiDAR products';
  receipt.sourceProducts = productResponse.value;
  await atomic('citywide-receipt.json', serial(receipt));
  console.log(serial(validation).trim());
  process.exit(0);
}

// Read only the simple uncompressed, single-band float TIFF we explicitly ask
// USGS to return. Reject alternate encodings rather than silently decoding bad
// elevations. TIFF values are pixel-center samples, not corner samples.
function floatTiff(bytes) {
  const little = bytes.toString('ascii', 0, 2) === 'II';
  assert(little || bytes.toString('ascii', 0, 2) === 'MM', 'Invalid TIFF byte order.');
  const u16 = offset => little ? bytes.readUInt16LE(offset) : bytes.readUInt16BE(offset);
  const u32 = offset => little ? bytes.readUInt32LE(offset) : bytes.readUInt32BE(offset);
  assert.equal(u16(2), 42, 'BigTIFF is not supported.');
  const directory = u32(4), tags = new Map();
  for (let index = 0; index < u16(directory); index++) {
    const entry = directory + 2 + index * 12, tag = u16(entry), type = u16(entry + 2), count = u32(entry + 4);
    const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8 }, size = sizes[type];
    assert(size, `Unsupported TIFF field type ${type}`);
    const start = count * size <= 4 ? entry + 8 : u32(entry + 8);
    let value;
    if (type === 2) value = bytes.toString('ascii', start, start + count).replace(/\0+$/, '');
    else value = Array.from({ length: count }, (_, i) => type === 3 ? u16(start + i * size) : type === 12 ? (little ? bytes.readDoubleLE(start + i * size) : bytes.readDoubleBE(start + i * size)) : u32(start + i * size));
    tags.set(tag, value);
  }
  const scalar = (tag, fallback) => tags.get(tag)?.[0] ?? fallback;
  const width = scalar(256), height = scalar(257);
  assert.equal(scalar(258), 32, 'Requested float32 TIFF was not returned.');
  assert.equal(scalar(259, 1), 1, 'TIFF compression must be explicitly disabled.');
  assert.equal(scalar(277, 1), 1, 'Expected one elevation band.');
  assert.equal(scalar(339, 1), 3, 'TIFF samples must be IEEE floating point.');
  assert.equal(scalar(284, 1), 1, 'Unsupported planar encoding.');
  const values = Buffer.alloc(width * height * 4);
  const offsets = tags.get(273), counts = tags.get(279);
  if (offsets?.length) {
    assert.equal(offsets.length, counts?.length, 'TIFF strip offsets/counts differ.');
    let cursor = 0;
    for (let i = 0; i < offsets.length; i++) { bytes.copy(values, cursor, offsets[i], offsets[i] + counts[i]); cursor += counts[i]; }
    assert.equal(cursor, values.length, 'TIFF strip size did not match dimensions.');
  } else {
    const tileOffsets = tags.get(324), tileCounts = tags.get(325), tileWidth = scalar(322), tileHeight = scalar(323);
    assert(tileOffsets?.length && tileOffsets.length === tileCounts?.length && tileWidth && tileHeight, 'Expected TIFF strips or tiles.');
    const across = Math.ceil(width / tileWidth);
    for (let index = 0; index < tileOffsets.length; index++) {
      assert.equal(tileCounts[index], tileWidth * tileHeight * 4, 'Uncompressed TIFF tile has an unexpected length.');
      const x = index % across * tileWidth, y = Math.floor(index / across) * tileHeight;
      for (let row = 0; row < Math.min(tileHeight, height - y); row++) {
        const sourceOffset = tileOffsets[index] + row * tileWidth * 4;
        bytes.copy(values, ((y + row) * width + x) * 4, sourceOffset, sourceOffset + Math.min(tileWidth, width - x) * 4);
      }
    }
  }
  if (!little) for (let i = 0; i < values.length; i += 4) values.writeFloatLE(values.readFloatBE(i), i);
  const noData = Number(tags.get(42113));
  let missing = 0, minimum = Infinity, maximum = -Infinity;
  for (let i = 0; i < values.length; i += 4) { const value = values.readFloatLE(i); if (!Number.isFinite(value) || value === noData || value < -1000 || value > 10000) { values.writeFloatLE(NaN, i); missing++; } else { minimum = Math.min(minimum, value); maximum = Math.max(maximum, value); } }
  return { width, height, values, missing, minimum, maximum, noData, tags: Object.fromEntries(tags) };
}

const metadata = await download(endpoint('', { f: 'json' }));
await atomic('service-metadata.json', metadata.bytes);
const boundaries = JSON.parse(await readFile(join(root, 'assets/world/boroughs.json'), 'utf8'));
const bounds = [Infinity, Infinity, -Infinity, -Infinity];
for (const feature of boundaries.features) for (const polygon of feature.projectedGeometry.coordinates) for (const ring of polygon) for (const point of ring) { bounds[0] = Math.min(bounds[0], point[0]); bounds[1] = Math.min(bounds[1], point[1]); bounds[2] = Math.max(bounds[2], point[0]); bounds[3] = Math.max(bounds[3], point[1]); }
const tileBounds = bounds.map((value, i) => i < 2 ? Math.floor(value / 256) : Math.ceil(value / 256));
const projectedBounds = tileBounds.map(value => value * 256), spacing = 32;
const columns = (projectedBounds[2] - projectedBounds[0]) / spacing + 1, rows = (projectedBounds[3] - projectedBounds[1]) / spacing + 1;
assert(columns <= metadata.value.maxImageWidth && rows <= metadata.value.maxImageHeight, 'City grid exceeds the official service export limits.');
const params = {
  f: 'json', bbox: projectedBounds.map((value, i) => value + (i < 2 ? -spacing / 2 : spacing / 2)).join(','),
  bboxSR: '32618', imageSR: '32618', size: `${columns},${rows}`,
  pixelType: 'F32', format: 'tiff', compression: 'None', noData: '-999999',
  interpolation: 'RSP_BilinearInterpolation', renderingRule: { rasterFunction: 'None' }
};
if (args.includes('--probe')) { params.bbox = '583504,4506736,583664,4506896'; params.size = '5,5'; }
const request = endpoint('/exportImage', params), exported = await download(request);
await atomic(args.includes('--probe') ? 'probe-export.json' : 'export.json', exported.bytes);
console.log(serial({ requestedGrid: { projectedBounds, tileBounds, columns, rows }, serviceLimits: [metadata.value.maxImageWidth, metadata.value.maxImageHeight], export: exported.value }).trim());
assert(exported.value.href?.startsWith('https://'), 'USGS did not return a raster URL.');
const raster = await download(exported.value.href, false);
const prefix = args.includes('--probe') ? 'probe' : 'citywide';
await atomic(`${prefix}.tiff`, raster.bytes);
const decoded = floatTiff(raster.bytes);
const scale = decoded.tags[33550], tie = decoded.tags[33922];
assert(scale?.length >= 2 && tie?.length >= 6, 'USGS TIFF must retain georeferencing.');
assert(Math.abs(scale[0] - spacing) < 1e-8 && Math.abs(scale[1] - spacing) < 1e-8, 'Unexpected DEM pixel spacing.');
assert(Math.abs(tie[3] - exported.value.extent.xmin) < 1e-6 && Math.abs(tie[4] - exported.value.extent.ymax) < 1e-6, 'TIFF georeferencing disagrees with export extent.');
assert.equal(exported.value.extent.spatialReference.wkid, 32618, 'Unexpected output projection.');
await atomic(`${prefix}.f32`, decoded.values);
const provenance = {
  schemaVersion: 1, source: sources.terrain, downloadedAt: new Date().toISOString(),
  projection: 'EPSG:32618', spacing,
  projectedBounds: [exported.value.extent.xmin + spacing / 2, exported.value.extent.ymin + spacing / 2, exported.value.extent.xmax - spacing / 2, exported.value.extent.ymax - spacing / 2],
  tileBounds: args.includes('--probe') ? null : tileBounds,
  columns: decoded.width, rows: decoded.height, rowOrder: 'north-to-south', columnOrder: 'west-to-east',
  sampleOrigin: [exported.value.extent.xmin + spacing / 2, exported.value.extent.ymax - spacing / 2], cellConvention: 'node samples at 32m; export extent padded by half a sample to align image pixel centers',
  exportRequest: request, exportResponse: exported.value, serviceMetadataSha256: metadata.sha256,
  raster: { path: `${prefix}.tiff`, bytes: raster.bytes.length, sha256: raster.sha256, etag: raster.etag, lastModified: raster.lastModified },
  grid: { path: `${prefix}.f32`, bytes: decoded.values.length, sha256: digest(decoded.values), encoding: 'little-endian IEEE754 Float32, NaN for source NoData' },
  missingSamples: decoded.missing, minimumElevation: decoded.minimum, maximumElevation: decoded.maximum,
  sourceNoData: decoded.noData, tiffTags: decoded.tags,
  verticalDatum: '3DEP CONUS NAVD88; source product metadata must be consulted for local accuracy',
  limitation: 'Resampled bare-earth DEM; this is not LiDAR-resolution terrain, bathymetry, verified bridge profiles, or a completed playable city.'
};
if (!args.includes('--probe')) { assert.equal(decoded.width, columns); assert.equal(decoded.height, rows); }
await atomic(`${prefix}-receipt.json`, serial(provenance));
console.log(serial({ raster: prefix, samples: decoded.width * decoded.height, missing: decoded.missing, range: [decoded.minimum, decoded.maximum], gridSha256: provenance.grid.sha256 }).trim());

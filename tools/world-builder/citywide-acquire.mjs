import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, stat } from 'node:fs/promises';
import { dirname, resolve, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { sources, NYC_OPEN_DATA_TERMS } from './sources.mjs';

// Full source downloads are deliberately separate from the small public build.
// Each page is independently verified and checkpointed; restart the same command
// after an interrupted request to continue at the first unfinished page.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const option = (key, fallback) => args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const output = resolve(root, option('--output', 'artifacts/nyc-citywide'));
assert(relative(root, output) && !relative(root, output).startsWith('..'), 'Output must remain inside this checkout.');
const pageSize = Number(option('--page-size', '10000'));
const maxPages = Number(option('--max-pages', args.includes('--all') ? '1000000' : '1'));
const maximumCompressedBytes = Number(option('--max-compressed-bytes', '1000000000'));
const concurrency = Number(option('--concurrency', '3'));
assert(Number.isInteger(pageSize) && pageSize >= 1 && pageSize <= 25000, 'Invalid page size.');
assert(Number.isInteger(maxPages) && maxPages > 0, 'Invalid page budget.');
assert(Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 3, 'Use at most three official API requests per source.');
const selected = option('--sources', 'buildings,roads').split(',');
assert(selected.every(key => ['buildings', 'roads'].includes(key)), 'Only official citywide buildings and roads are supported.');
const digest = value => createHash('sha256').update(value).digest('hex');
const serial = value => JSON.stringify(value) + '\n';
await mkdir(join(output, 'pages'), { recursive: true });
await mkdir(join(output, 'metadata'), { recursive: true });

async function atomic(path, bytes) {
  await writeFile(path + '.part', bytes);
  await rename(path + '.part', path);
}
async function jsonFile(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
async function fetchBytes(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
      assert(response.ok, `HTTP ${response.status}: ${url}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert(bytes.length <= 128 * 1024 * 1024, 'A source page exceeded the bounded memory limit.');
      const value = JSON.parse(bytes);
      assert(!value.error && !value.errorCode, serial(value));
      return { bytes, value, etag: response.headers.get('etag'), lastModified: response.headers.get('last-modified') };
    } catch (error) {
      if (attempt === 4) throw error;
      console.warn(`Retry ${attempt + 1}: ${error.message}`);
      await new Promise(resolveDelay => setTimeout(resolveDelay, 750 * (attempt + 1)));
    }
  }
}
function sodaURL(id, format, params = {}) {
  const url = new URL(`https://data.cityofnewyork.us/resource/${id}.${format}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.href;
}

async function acquire(key) {
  const source = sources[key], order = key === 'buildings' ? 'doitt_id' : 'objectid';
  const checkpointPath = join(output, `${key}-checkpoint.json`);
  const metadataURL = `https://data.cityofnewyork.us/api/views/${source.id}.json`;
  const metadataResponse = await fetchBytes(metadataURL), meta = metadataResponse.value;
  const sourceVersion = meta.rowsUpdatedAt;
  assert(Number.isInteger(sourceVersion), 'Source has no immutable update version.');
  const metadataPath = `metadata/${key}-${sourceVersion}-${digest(metadataResponse.bytes).slice(0, 12)}.json`;
  await atomic(join(output, metadataPath), metadataResponse.bytes);
  const countURL = sodaURL(source.id, 'json', { '$select': 'count(*) AS count' });
  const countResponse = await fetchBytes(countURL);
  const count = Number(countResponse.value[0]?.count);
  assert(Number.isSafeInteger(count) && count > 0, 'Invalid source count.');
  const snapshot = {
    ...source, sourceVersion, rowsUpdatedAt: new Date(sourceVersion * 1000).toISOString(),
    api: sodaURL(source.id, 'geojson'), metadataURL, metadataPath,
    metadataSha256: digest(metadataResponse.bytes), licenseURL: NYC_OPEN_DATA_TERMS,
    count, countURL, countResponseSha256: digest(countResponse.bytes),
    downloadedAt: new Date().toISOString(), order, pageSize
  };
  let state = await jsonFile(checkpointPath);
  if (state) {
    assert.equal(state.source.sourceVersion, sourceVersion, `${key} changed upstream. Choose a new --output to keep source versions separate.`);
    assert.equal(state.source.count, count, `${key} row count changed during source snapshot.`);
    assert.equal(state.source.pageSize, pageSize, 'Resume must use the original page size.');
  } else {
    state = { schemaVersion: 1, source: snapshot, complete: false, nextOffset: 0, records: 0, compressedBytes: 0, pages: [] };
  }
  // Validate persisted bytes before trusting a checkpoint. This reads one page at
  // a time and detects interrupted/manual edits without loading the entire city.
  for (const page of state.pages) {
    const bytes = await readFile(join(output, page.path));
    assert.equal(digest(bytes), page.sha256, `Cached page checksum mismatch: ${page.path}`);
    assert.equal((await stat(join(output, page.path))).size, page.bytes);
  }
  console.log(`${key}: source ${sourceVersion}; ${count.toLocaleString('en-US')} rows; resume ${state.nextOffset}; ${state.compressedBytes} compressed bytes`);
  let downloadedPages = 0;
  while (!state.complete && downloadedPages < maxPages) {
    const offsets = Array.from({ length: Math.min(concurrency, maxPages - downloadedPages) }, (_, index) => state.nextOffset + index * pageSize).filter(offset => offset < count);
    const batch = await Promise.all(offsets.map(async offset => {
      const url = sodaURL(source.id, 'geojson', { '$order': `${order} ASC`, '$limit': String(pageSize), '$offset': String(offset) });
      return { offset, url, response: await fetchBytes(url) };
    }));
    for (const { offset, url, response } of batch) {
    assert.equal(offset, state.nextOffset, 'Fetched batch is not in stable source order.');
    const collection = response.value;
    assert.equal(collection.type, 'FeatureCollection');
    assert(Array.isArray(collection.features) && collection.features.length > 0, `Unexpected empty page at ${offset}/${count}`);
    assert(collection.features.length <= pageSize);
    const raw = Buffer.from(collection.features.map(serial).join(''));
    const compressed = gzipSync(raw, { level: 6 });
    assert(state.compressedBytes + compressed.length <= maximumCompressedBytes, 'Compressed source budget reached; use the checkpoint to resume with an explicit larger budget.');
    const path = `pages/${key}-${String(offset).padStart(10, '0')}.ndjson.gz`;
    const page = {
      path, offset, records: collection.features.length, bytes: compressed.length,
      sha256: digest(compressed), uncompressedBytes: raw.length, uncompressedSha256: digest(raw),
      serverResponseSha256: digest(response.bytes), url,
      firstId: collection.features[0].properties[order], lastId: collection.features.at(-1).properties[order],
      etag: response.etag, lastModified: response.lastModified
    };
    await atomic(join(output, path), compressed);
    state.pages.push(page);
    state.records += page.records;
    state.compressedBytes += page.bytes;
    state.nextOffset += page.records;
    assert(state.records <= count, `More records than the source snapshot count: ${state.records}/${count}`);
    state.complete = state.records === count;
    state.lastCheckpointAt = new Date().toISOString();
    await atomic(checkpointPath, serial(state));
    console.log(`${key}: ${state.records}/${count} records, ${state.pages.length} pages, ${(state.compressedBytes / 1e6).toFixed(2)} MB gzip; last ID ${page.lastId}`);
    downloadedPages++;
    }
  }
  // Offset pagination is only a coherent snapshot if the source stayed stable.
  const end = (await fetchBytes(metadataURL)).value;
  assert.equal(end.rowsUpdatedAt, sourceVersion, `${key} changed during download; do not compile a mixed snapshot.`);
  state.sourceVersionVerifiedAt = new Date().toISOString();
  await atomic(checkpointPath, serial(state));
  return { source: key, complete: state.complete, records: state.records, expectedRecords: count, nextOffset: state.nextOffset, compressedBytes: state.compressedBytes, checkpoint: relative(root, checkpointPath) };
}

if (args.includes('--verify')) {
  for (const key of selected) {
    const state = await jsonFile(join(output, `${key}-checkpoint.json`));
    assert(state, `No ${key} checkpoint exists.`);
    assert.equal(digest(await readFile(join(output, state.source.metadataPath))), state.source.metadataSha256, `${key} source metadata checksum changed.`);
    const seen = new Set(); let records = 0, missingId = 0, duplicates = 0;
    const field = key === 'buildings' ? 'doitt_id' : 'objectid';
    for (const page of state.pages) {
      const bytes = await readFile(join(output, page.path));
      assert.equal(digest(bytes), page.sha256);
      const raw = gunzipSync(bytes); assert.equal(digest(raw), page.uncompressedSha256);
      const lines = raw.toString('utf8').trimEnd().split('\n');
      assert.equal(lines.length, page.records);
      for (const line of lines) {
        const feature = JSON.parse(line), id = feature.properties[field];
        if (id === null || id === undefined || id === '') missingId++;
        else if (seen.has(String(id))) duplicates++;
        else seen.add(String(id));
        records++;
      }
    }
    assert.equal(records, state.records); assert.equal(duplicates, 0, `${key} has repeated source IDs.`); assert.equal(missingId, 0, `${key} has missing source IDs.`);
    const verification = { verifiedAt: new Date().toISOString(), records, uniqueIds: seen.size, missingId, duplicates, complete: state.complete, sourceVersion: state.source.sourceVersion };
    await atomic(join(output, `${key}-verification.json`), serial(verification));
    console.log(serial({ source: key, ...verification }).trim());
  }
} else {
  // Each source has a small bounded request window, committed in stable source
  // order. At most three pages per source are held; no citywide request fan-out.
  const results = await Promise.all(selected.map(acquire));
  console.log(serial({ output: relative(root, output), results }).trim());
}

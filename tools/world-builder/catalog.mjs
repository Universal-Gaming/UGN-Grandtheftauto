import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import { createGunzip } from 'node:zlib';

export const digest = value => createHash('sha256').update(value).digest('hex');
export async function loadCatalog(path, allowPartial = false) {
  path=resolve(path);
  const bytes = await readFile(path), data = JSON.parse(bytes);
  assert.equal(data.schemaVersion,1); assert(Array.isArray(data.pages));
  assert(data.complete || allowPartial, 'Source catalog is incomplete. Resume citywide-acquire.mjs before compilation; --allow-partial is for explicitly partial diagnostics.');
  if (data.complete) assert.equal(data.records,data.source.count);
  const base = dirname(path), metadata = await readFile(resolve(base,data.source.metadataPath));
  assert.equal(digest(metadata),data.source.metadataSha256,'Source metadata SHA256 changed.');
  return {path,base,data,sha256:digest(bytes)};
}

// At most one compressed source page plus a decompression buffer is held in
// memory. Full-city feature arrays are never constructed in this reader.
export async function* catalogFeatures(catalog) {
  let records = 0;
  for (const page of catalog.data.pages) {
    const path = resolve(catalog.base,page.path); assert(path.startsWith(catalog.base + sep),'Catalog page escaped its directory.');
    const compressed = await readFile(path); assert.equal(compressed.length,page.bytes); assert.equal(digest(compressed),page.sha256,'Compressed source page SHA256 changed.');
    const rawHash = createHash('sha256'), decoder = new StringDecoder('utf8');
    let buffer = '', pageRecords = 0, rawBytes = 0;
    const stream = Readable.from([compressed]).pipe(createGunzip());
    for await (const chunk of stream) {
      rawHash.update(chunk); rawBytes += chunk.length; buffer += decoder.write(chunk);
      let end;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0,end); buffer = buffer.slice(end+1);
        if (!line) continue;
        const feature = JSON.parse(line); assert.equal(feature.type,'Feature'); pageRecords++; yield feature;
      }
    }
    buffer += decoder.end(); assert.equal(buffer,'','NDJSON source page lacks its final newline.');
    assert.equal(rawHash.digest('hex'),page.uncompressedSha256,'Uncompressed source page SHA256 changed.');
    assert.equal(rawBytes,page.uncompressedBytes); assert.equal(pageRecords,page.records); records += pageRecords;
  }
  assert.equal(records,catalog.data.records,'Catalog source record total changed.');
}
export function* geometryPoints(coordinates) {
  if (!Array.isArray(coordinates)) return;
  if (typeof coordinates[0] === 'number') { yield coordinates; return; }
  for (const child of coordinates) yield* geometryPoints(child);
}
export function geometryBounds(geometry) {
  let x0 = Infinity,y0 = Infinity,x1 = -Infinity,y1 = -Infinity;
  for (const point of geometryPoints(geometry?.coordinates)) { x0=Math.min(x0,point[0]);y0=Math.min(y0,point[1]);x1=Math.max(x1,point[0]);y1=Math.max(y1,point[1]); }
  return [x0,y0,x1,y1];
}

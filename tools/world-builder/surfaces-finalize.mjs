import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { atomic, digest, emit, json, serial, safeAsset, sanitizeDerivedMesh, triangleArea } from './surfaces-lib.mjs';

// Resume a fully emitted staged import after a derivative-only correction.
// This never writes a source archive, a building tile or the navigation graph.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), args = process.argv.slice(2);
const option = (key, fallback) => args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const world = resolve(root, option('--world', 'artifacts/nyc-citywide/compiled'));
assert(option('--manifest', null), 'Provide --manifest with the exact staged-manifest.json checkpoint.');
const stagePath = resolve(root, option('--manifest'));
for (const path of [world, stagePath]) assert(relative(root, path) && !relative(root, path).startsWith('..'));
const staged = await json(stagePath), summaryPath = safeAsset(world, staged.surfaces.summary.url), provenancePath = safeAsset(world, staged.surfaces.provenance.url);
const summary = await json(summaryPath), provenance = await json(provenancePath);
async function activateValidated() {
  const bytes = await readFile(stagePath), receipt = await json(join(dirname(stagePath), 'validation.json'));
  assert.equal(receipt.status, 'passed'); assert.equal(receipt.manifestSha256, digest(bytes), 'Validation receipt does not cover this staged manifest.');
  const current = await readFile(join(world, 'manifest.json'));
  assert.equal(digest(current), provenance.baseWorld.originalManifestSha256, 'Active world changed; inspect the staged result before activation.');
  const backup = join(root, 'artifacts/nyc-planimetric/integration-backups', `${digest(current)}.manifest.json`); await atomic(backup, current);
  await atomic(join(world, 'manifest.json'), bytes);
  const checkpointPath = join(dirname(stagePath), 'checkpoint.json'), checkpoint = await json(checkpointPath);
  Object.assign(checkpoint, { activated: true, activatedAt: new Date().toISOString(), newManifestSha256: digest(bytes), backupManifest: relative(root, backup).replaceAll('\\', '/') }); await emit(checkpointPath, checkpoint);
  console.log(serial({ activated: true, manifestSha256: digest(bytes), surfaceAssetBytes: staged.surfaceAssetBytes, surfaceCompressedBytes: staged.surfaceCompressedBytes, totalVariantAssetBytes: staged.totalVariantAssetBytes, repair: provenance.derivativeRepair || null, validation: relative(root, join(dirname(stagePath), 'validation.json')) }).trim());
}
if (args.includes('--activate-validated')) { await activateValidated(); process.exit(0); }
const counts = { roadbed: { cellFragments: 0, clippedTriangles: 0 }, sidewalk: { cellFragments: 0, clippedTriangles: 0 } };
const changedParts = new Set(), examples = [];
let discardedTriangles = 0, affectedSidecars = 0, removedEmptyFragments = 0, canonicalTileBytes = 0, compressedTileBytes = 0, scanned = 0;
for (const entry of staged.tiles) {
  const receipt = entry.surfaces;
  assert(receipt.url.startsWith('surfaces/') && receipt.url.includes('/tiles/'), 'Derivative repair must not write canonical building tiles.');
  const path = safeAsset(world, receipt.url), originalBytes = await readFile(path);
  assert.equal(digest(originalBytes), receipt.sha256); assert.equal(originalBytes.length, receipt.bytes);
  const tile = JSON.parse(originalBytes), kept = []; let changed = false;
  for (const surface of tile.surfaces) {
    const clean = sanitizeDerivedMesh(surface.mesh);
    if (clean.discardedTriangles) {
      changed = true; discardedTriangles += clean.discardedTriangles; changedParts.add(surface.id);
      if (examples.length < 8) for (let i = 0; i < surface.mesh.indices.length; i += 3) {
        const triangle = surface.mesh.indices.slice(i, i + 3).map(index => [surface.mesh.positions[index * 2], surface.mesh.positions[index * 2 + 1]]);
        if (triangleArea(...triangle) === 0) { examples.push({ tileId: entry.id, sourceId: surface.id, sourceGeometry: surface.sourceGeometry, serializedTriangle: triangle }); break; }
      }
    }
    if (!clean.mesh.indices.length) { removedEmptyFragments++; changed = true; continue; }
    counts[surface.kind].cellFragments++; counts[surface.kind].clippedTriangles += clean.mesh.indices.length / 3;
    kept.push(clean.discardedTriangles ? { ...surface, mesh: clean.mesh } : surface);
  }
  if (changed) {
    affectedSidecars++; tile.surfaces = kept;
    const raw = Buffer.from(serial(tile)), packed = gzipSync(raw, { level: 9 });
    await atomic(path, raw); await atomic(safeAsset(world, receipt.compressed.url), packed);
    entry.surfaces = { ...receipt, bytes: raw.length, sha256: digest(raw), compressed: { ...receipt.compressed, bytes: packed.length, sha256: digest(packed) }, roadbed: kept.filter(surface => surface.kind === 'roadbed').length, sidewalk: kept.filter(surface => surface.kind === 'sidewalk').length };
  }
  canonicalTileBytes += entry.surfaces.bytes; compressedTileBytes += entry.surfaces.compressed.bytes;
  if (++scanned % 4000 === 0) console.log(`Checked ${scanned}/${staged.tiles.length} cells; repaired ${affectedSidecars} sidecars / ${discardedTriangles} exact-zero-area faces.`);
}
for (const kind of ['roadbed', 'sidewalk']) Object.assign(summary.layers[kind], counts[kind]);
summary.canonicalTileBytes = canonicalTileBytes; summary.compressedTileBytes = compressedTileBytes;
if (discardedTriangles) {
  const repair = { algorithm: 'Discard only faces with exactly zero2D area after clipping serialization; keep every positive-area face and all original geometry.', discardedTriangles, affectedSidecars, affectedSourceParts: changedParts.size, removedEmptyFragments, positiveAreaRemovedM2: 0, sourceOriginalsChanged: 0, examples };
  provenance.derivativeRepair = repair; summary.derivedZeroAreaTrianglesDiscarded = discardedTriangles;
  await emit(join(dirname(stagePath), 'zero-area-repair.json'), repair);
}
const summaryReceipt = await emit(summaryPath, summary), provenanceReceipt = await emit(provenancePath, provenance);
staged.surfaces.summary = { url: staged.surfaces.summary.url, ...summaryReceipt }; staged.surfaces.provenance = { url: staged.surfaces.provenance.url, ...provenanceReceipt };
staged.surfaceAssetBytes = canonicalTileBytes + provenance.archives.reduce((sum, archive) => sum + archive.bytes, 0) + summaryReceipt.bytes + provenanceReceipt.bytes;
staged.surfaceCompressedBytes = compressedTileBytes;
staged.totalVariantAssetBytes = (staged.variantAssetBytes ?? staged.outputBytes) + staged.surfaceAssetBytes + staged.surfaceCompressedBytes;
await emit(stagePath, staged);
console.log(serial({ repaired: true, discardedTriangles, affectedSidecars, affectedSourceParts: changedParts.size, removedEmptyFragments, stagePath: relative(root, stagePath) }).trim());
if (args.includes('--repair-only')) process.exit(0);
const validation = spawnSync(process.execPath, [join(root, 'tools/world-builder/surfaces-validate.mjs'), '--world', world, '--manifest', stagePath, ...(staged.tiles.length > 25 ? ['--allow-large'] : [])], { cwd: root, encoding: 'utf8', windowsHide: true });
if (validation.stdout) process.stdout.write(validation.stdout); if (validation.stderr) process.stderr.write(validation.stderr);
assert.equal(validation.status, 0, 'Repaired surfaces failed validation; active manifest remains unchanged.');
await atomic(join(dirname(stagePath), 'validation.json'), validation.stdout);
await activateValidated();

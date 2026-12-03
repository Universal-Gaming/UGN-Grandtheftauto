import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetRoot = resolve(root, 'web/original/assets');
const manifestPath = resolve(assetRoot, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
assert(Array.isArray(manifest.assets) && manifest.assets.length > 0, 'Asset manifest must list production assets.');
const licensed = new Set(['CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0', 'MIT', 'Apache-2.0', 'BSD-3-Clause', 'BSD-2-Clause']);

export async function validateAssets() {
  const listed = new Set();
  for (const asset of manifest.assets) {
    assert(typeof asset.path === 'string' && asset.path.length > 0, 'An asset is missing its path.');
    assert(!asset.path.includes('\\') && !asset.path.startsWith('/') && !asset.path.split('/').includes('..'), `Unsafe asset path: ${asset.path}`);
    assert(!listed.has(asset.path), `Duplicate asset: ${asset.path}`);
    listed.add(asset.path);
    assert(licensed.has(asset.license), `Unreviewed license for ${asset.path}: ${asset.license}`);
    for (const key of ['source', 'author', 'licenseUrl', 'modifications']) {
      assert(typeof asset[key] === 'string' && asset[key].trim(), `Missing ${key} for ${asset.path}`);
    }
    assert(/^https:\/\//.test(asset.source) && /^https:\/\//.test(asset.licenseUrl), `Sources and license URLs must use HTTPS: ${asset.path}`);
    assert(/^[a-f0-9]{64}$/i.test(asset.sha256), `Missing SHA-256 for ${asset.path}`);
    const absolute = resolve(assetRoot, asset.path);
    assert(!relative(assetRoot, absolute).startsWith(`..${sep}`), `Asset escapes asset directory: ${asset.path}`);
    const stat = await lstat(absolute);
    assert(stat.isFile() && !stat.isSymbolicLink(), `Asset is not a regular file: ${asset.path}`);
    const bytes = await readFile(absolute);
    assert(bytes.length > 0, `Empty asset: ${asset.path}`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256.toLowerCase(), `SHA-256 mismatch: ${asset.path}`);
    if (/\.glb$/i.test(asset.path)) {
      assert.equal(bytes.readUInt32LE(0), 0x46546c67, `Invalid glTF binary: ${asset.path}`);
      assert.equal(bytes.readUInt32LE(4), 2, `Unsupported glTF version: ${asset.path}`);
      assert.equal(bytes.readUInt32LE(8), bytes.length, `Truncated glTF binary: ${asset.path}`);
    }
  }
  async function inspect(directory, prefix = '') {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const name = `${prefix}${entry.name}`;
      assert(!entry.isSymbolicLink(), `Symlinks are not allowed in assets: ${name}`);
      if (entry.isDirectory()) await inspect(resolve(directory, entry.name), `${name}/`);
      else assert(name === 'manifest.json' || listed.has(name), `Asset has no licensing/integrity entry: ${name}`);
    }
  }
  await inspect(assetRoot);
  const notice = await readFile(resolve(root, 'ASSET_LICENSES.md'), 'utf8');
  for (const asset of manifest.assets) assert(notice.includes(asset.path), `ASSET_LICENSES.md omits ${asset.path}`);
  console.log(`Verified ${listed.size} licensed assets and their SHA-256 checksums.`);
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await validateAssets();

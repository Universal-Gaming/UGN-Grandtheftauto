import assert from 'node:assert/strict';
import { readFile, lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const directory = resolve(dirname(fileURLToPath(import.meta.url)), '../web/original/branding');
export async function validateBranding() {
  const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8'));
  for (const asset of manifest.assets) {
    const path = resolve(directory, asset.path);
    assert(path.startsWith(directory + sep), 'Brand asset escaped its directory.');
    const info = await lstat(path); assert(info.isFile() && !info.isSymbolicLink());
    const bytes = await readFile(path);
    assert.equal(bytes.length, asset.bytes); assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256);
    assert.equal(asset.license, 'MIT'); assert.equal(asset.author, 'Universal Gaming Network');
    assert(!/<script|(?:href|src)=["'](?:https?:|\/\/)|<foreignObject/i.test(bytes.toString()), 'Branding must be self-contained.');
  }
  console.log(`Verified ${manifest.assets.length} original UGN brand assets.`);
  return manifest;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await validateBranding();

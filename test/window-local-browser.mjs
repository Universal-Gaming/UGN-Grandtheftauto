import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { launchBrowser } from './browser-support.mjs';
import { servePublicDirectory } from '../tools/serve-public.mjs';

// Exercise mapped asset delivery and the production iframe's base-URL pattern
// without copying a city dataset or replacing the shared public build.
const output = resolve('artifacts/window-local-browser');
const site = resolve(output, 'site'), source = resolve(output, 'local source');
for (const directory of [site, source, resolve(source, 'tiles'), resolve(site, 'world'), resolve(site, 'gameplay'), resolve(site, 'original')]) await mkdir(directory, { recursive: true });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const raw = Buffer.from(JSON.stringify({ source: 'NYC fixture — mapped source', coordinates: [-74.0109, 40.7067] }));
const compressed = gzipSync(raw);
const manifest = Buffer.from(JSON.stringify({ fixture: true, tile: { url: 'tiles/mapped.json.gz', bytes: compressed.length, sha256: digest(compressed), uncompressedBytes: raw.length, uncompressedSha256: digest(raw) } }));
await writeFile(resolve(source, 'manifest.json'), manifest);
await writeFile(resolve(site, 'world/manifest.json'), manifest);
await writeFile(resolve(source, 'tiles/mapped.json.gz'), compressed);
await writeFile(resolve(site, 'local-world.json'), JSON.stringify({ schemaVersion: 1, directory: relative(resolve('.'), source).split(sep).join('/'), manifestSha256: digest(manifest) }));
const icon = '<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E">';
await writeFile(resolve(site, 'index.html'), `<!doctype html><meta charset="utf-8">${icon}<a href="./gameplay/">Open delivery fixture</a>`);
await writeFile(resolve(site, 'gameplay/index.html'), `<!doctype html><meta charset="utf-8">${icon}<iframe id="world" src="./world.html" title="Mapped world delivery"></iframe>`);
await writeFile(resolve(site, 'gameplay/world.html'), '<!doctype html><meta charset="utf-8"><base href="../original/"><p id="status">Loading mapped asset</p><script type="module" src="./delivery.mjs"></script>');
await writeFile(resolve(site, 'original/delivery.mjs'), `
const hex = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
const manifestURL = new URL('../world/manifest.json', import.meta.url);
const manifestResponse = await fetch(manifestURL);
if (!manifestResponse.ok) throw new Error('Manifest HTTP ' + manifestResponse.status);
const manifest = await manifestResponse.json(), assetURL = new URL(manifest.tile.url, manifestURL);
const response = await fetch(assetURL);
if (!response.ok) throw new Error('Mapped asset HTTP ' + response.status);
const compressed = await response.arrayBuffer();
if (compressed.byteLength !== manifest.tile.bytes || await hex(compressed) !== manifest.tile.sha256) throw new Error('Compressed source mismatch');
const raw = await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
if (raw.byteLength !== manifest.tile.uncompressedBytes || await hex(raw) !== manifest.tile.uncompressedSha256) throw new Error('Decoded source mismatch');
const value = JSON.parse(new TextDecoder().decode(raw));
document.querySelector('#status').textContent = value.source;
window.delivery = { ready: true, value, manifestURL: manifestURL.href, assetURL: assetURL.href, cache: response.headers.get('cache-control'), contentLength: response.headers.get('content-length'), contentType: response.headers.get('content-type') };
`);

const browser = await launchBrowser();
const evidence = { startedAt: new Date().toISOString(), checks: [], prefixes: [], errors: [] };
try {
  for (const prefix of ['/', '/UGN-Grandtheftauto/']) {
    const server = await servePublicDirectory(site, { prefix });
    const page = await browser.newPage({ viewport: { width: 900, height: 500 } });
    page.on('pageerror', error => evidence.errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') evidence.errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) evidence.errors.push(`HTTP ${response.status()} ${response.url()}`); });
    page.on('requestfailed', request => evidence.errors.push(`${request.failure()?.errorText} ${request.url()}`));
    try {
      await page.goto(server.url);
      await page.getByRole('link', { name: 'Open delivery fixture' }).click();
      await page.waitForFunction(() => document.querySelector('#world')?.contentWindow?.delivery?.ready, null, { timeout: 30000 });
      const delivery = await page.evaluate(() => document.querySelector('#world').contentWindow.delivery);
      assert.deepEqual(delivery.value, JSON.parse(raw));
      assert.equal(delivery.manifestURL, `${server.url}world/manifest.json`);
      assert.equal(delivery.assetURL, `${server.url}world/tiles/mapped.json.gz`);
      assert.equal(delivery.cache, 'no-cache');
      assert.equal(delivery.contentLength, String(compressed.length));
      assert.equal(delivery.contentType, 'application/gzip');
      assert.equal(server.worldDirectory, source);
      await page.screenshot({ path: resolve(output, prefix === '/' ? 'root-prefix.png' : 'pages-prefix.png') });
      evidence.prefixes.push({ prefix, delivery });
      assert.deepEqual(evidence.errors, []);
      // A compiler can finish a new snapshot while the Windows server remains
      // open. Its old build marker must not silently expose that new manifest.
      await writeFile(resolve(source, 'manifest.json'), JSON.stringify({ fixture: true, changedWhileServing: true }));
      const changed = await page.request.get(`${server.url}world/manifest.json`);
      evidence.prefixes.at(-1).staleManifestStatus = changed.status();
      assert(changed.status() >= 400, 'An open local server must reject a source manifest changed after startup.');
      evidence.checks.push(`${prefix}: real Chromium iframe/module base URL, source-folder mapping with spaces, gzip byte/hash/decompression, cache headers and live-manifest guard`);
    } finally {
      await writeFile(resolve(source, 'manifest.json'), manifest);
      await page.close(); await server.close();
    }
  }
  evidence.status = 'passed';
} catch (error) {
  evidence.status = 'failed'; evidence.failure = error.stack; throw error;
} finally {
  evidence.completedAt = new Date().toISOString();
  await writeFile(resolve(output, 'report.json'), JSON.stringify(evidence, null, 2));
  await browser.close();
}
console.log('Windows local mapped delivery browser validation passed; evidence in artifacts/window-local-browser.');

import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';

export async function launchBrowser() {
  const options = { headless: true, channel: 'chromium', args: ['--no-sandbox', '--enable-unsafe-swiftshader'] };
  if (process.env.UGN_TEST_SOFTWARE === '1') options.args.push('--use-gl=angle', '--use-angle=swiftshader');
  if (!existsSync(chromium.executablePath()) && process.platform === 'win32') options.channel = 'msedge';
  return chromium.launch(options);
}

// Exercise GitHub Pages URLs without giving tests access to repository files.
export async function servePublic(directory = 'public', prefix = '/UGN-Grandtheftauto/') {
  const root = resolve(directory);
  const mime = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      if (!url.pathname.startsWith(prefix)) {
        response.writeHead(404); response.end('Outside deployment subpath'); return;
      }
      let path = resolve(root, decodeURIComponent(url.pathname.slice(prefix.length)));
      if (path !== root && !path.startsWith(root + sep)) {
        response.writeHead(403); response.end('Forbidden'); return;
      }
      if ((await stat(path)).isDirectory()) path = resolve(path, 'index.html');
      const data = await readFile(path);
      // Public static assets may be cached but must revalidate in this harness.
      // Chromium 151/153 misreports fully consumed no-store Fetch streams as
      // ERR_ABORTED (microsoft/playwright#42742); keep real failures strict.
      response.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-cache' });
      response.end(data);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500); response.end('Not found');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}${prefix}`, close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())) };
}

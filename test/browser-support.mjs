import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { servePublicDirectory } from '../tools/serve-public.mjs';

export async function launchBrowser() {
  const options = { headless: true, channel: 'chromium', args: ['--no-sandbox', '--enable-unsafe-swiftshader'] };
  if (process.env.UGN_TEST_SOFTWARE === '1') options.args.push('--use-gl=angle', '--use-angle=swiftshader');
  if (!existsSync(chromium.executablePath()) && process.platform === 'win32') options.channel = 'msedge';
  return chromium.launch(options);
}

// Exercise GitHub Pages URLs without giving tests access to repository files.
export async function servePublic(directory = 'public', prefix = '/UGN-Grandtheftauto/') {
  return servePublicDirectory(directory,{prefix});
}

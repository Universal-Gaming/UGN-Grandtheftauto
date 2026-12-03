import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, rm, writeFile, realpath } from 'node:fs/promises';
import { dirname, resolve, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { validateAssets } from './check-assets.mjs';
import { validateBranding } from './check-branding.mjs';
import { withinDirectory } from './path-boundary.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'public');
assert.equal(dirname(output), root, 'Build output must be directly inside the repository.');
const manifest = await validateAssets();
await validateBranding();
const worldSource = resolve(root, process.env.UGN_WORLD_SOURCE_DIR || 'assets/world');
assert(withinDirectory(root,worldSource), 'World source must stay inside this checkout.');
const [realRoot,realSource]=await Promise.all([realpath(root),realpath(worldSource)]);
const realOutput=await realpath(output).catch(error=>{if(error.code==='ENOENT')return output;throw error;});
assert(withinDirectory(realRoot,realSource),'World source must resolve inside this checkout.');
assert(!withinDirectory(realOutput,realSource,true),'World source cannot be inside the build output.');
execFileSync(process.execPath, [join(root, 'tools/world-builder/validate-world.mjs'), '--world', worldSource, ...(process.env.UGN_WORLD_SOURCE_DIR ? ['--allow-large'] : [])], { stdio: 'inherit' });
const selectedWorld=JSON.parse(await readFile(join(worldSource,'manifest.json'),'utf8'));
if(selectedWorld.tiles.some(tile=>tile.surfaces)) {
  execFileSync(process.execPath,[join(root,'tools/world-builder/surfaces-validate.mjs'),'--world',worldSource,...(process.env.UGN_WORLD_SOURCE_DIR?['--allow-large']:[])],{stdio:'inherit'});
}
const threeRoot = resolve(root, 'node_modules/three');
const threePackage = JSON.parse(await readFile(join(threeRoot, 'package.json'), 'utf8'));
const project = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
assert.equal(threePackage.version, project.dependencies.three, 'Run npm ci to install the pinned Three.js version.');
await rm(output, { recursive: true, force: true });
await mkdir(join(output, 'original/assets'), { recursive: true });

// Only the original game's source and explicitly reviewed assets are publishable.
// The classic viewer and extracted web/assets or web/data are never copied.
const original = join(root, 'web/original');
for (const entry of await readdir(original, { withFileTypes: true })) {
  if (entry.isFile() && /\.(?:html|mjs|js|css|json)$/.test(entry.name)) {
    let contents = await readFile(join(original, entry.name), 'utf8');
    contents = contents.replaceAll(`https://cdn.jsdelivr.net/npm/three@${threePackage.version}/build/three.module.js`, '../vendor/three/build/three.module.js');
    await writeFile(join(output, 'original', entry.name), contents);
  }
}
await cp(join(original, 'nyc'), join(output, 'original/nyc'), { recursive: true });
await cp(join(original, 'branding'), join(output, 'original/branding'), { recursive: true });
if(process.env.UGN_LOCAL_WORLD==='1') {
  // Windows serves the already validated large dataset directly. Normal static
  // builds still copy every world asset and are self-contained for hosting.
  await mkdir(join(output,'world'),{recursive:true});
  for(const entry of ['manifest.json','boroughs.json','navigation.json','coverage.json','provenance.json'])await cp(join(worldSource,entry),join(output,'world',entry));
  const manifestSha256=createHash('sha256').update(await readFile(join(worldSource,'manifest.json'))).digest('hex');
  await writeFile(join(output,'local-world.json'),JSON.stringify({schemaVersion:1,directory:relative(root,worldSource).split(sep).join('/'),manifestSha256}));
} else await cp(worldSource, join(output, 'world'), { recursive: true, filter: source => !source.split(sep).some(part=>['.cache','integration-backups'].includes(part)) });
await cp(join(root,'docs/world'), join(output,'docs/world'), {recursive:true});
for(const file of await readdir(join(output,'docs/world')))if(file.endsWith('.md')) {
  const geographicDocs=join(output,'docs/world',file);
  await writeFile(geographicDocs,(await readFile(geographicDocs,'utf8')).replaceAll('../../assets/world/','../../world/'));
}
await mkdir(join(output,'assets/world'), {recursive:true});
await cp(join(worldSource,'provenance.json'),join(output,'assets/world/provenance.json'));
for (const asset of manifest.assets) {
  const target = resolve(output, 'original/assets', asset.path);
  assert(!relative(join(output, 'original/assets'), target).startsWith(`..${sep}`), 'Invalid asset output.');
  await mkdir(dirname(target), { recursive: true });
  await cp(join(original, 'assets', asset.path), target);
}
await cp(join(original, 'assets/manifest.json'), join(output, 'original/assets/manifest.json'));
await mkdir(join(output, 'vendor/three'), { recursive: true });
await cp(join(threeRoot, 'build'), join(output, 'vendor/three/build'), { recursive: true });
// Copy the addon import closure rather than redistributing unrelated editors,
// physics engines, UI libraries and other example dependencies.
const addonRoot = join(threeRoot, 'examples/jsm');
const addons = new Set();
async function copyAddon(path) {
  if (addons.has(path)) return;
  addons.add(path);
  const contents = await readFile(join(addonRoot, path), 'utf8');
  const target = join(output, 'vendor/three/examples/jsm', path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, contents);
  for (const match of contents.matchAll(/(?:\bfrom\s*|\bimport\s*\()\s*['"]([^'"]+)['"]/g)) {
    if (match[1].startsWith('.') && match[1].endsWith('.js')) {
      const dependency = relative(addonRoot, resolve(addonRoot, dirname(path), match[1]));
      assert(!dependency.startsWith('..'), 'Addon import escapes the runtime directory.');
      await copyAddon(dependency);
    }
  }
}
async function scanAddons(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== 'assets') await scanAddons(join(directory, entry.name));
    else if (entry.isFile() && /\.(?:mjs|js)$/.test(entry.name)) {
      const source = await readFile(join(directory, entry.name), 'utf8');
      for (const match of source.matchAll(/from\s*['"]three\/addons\/([^'"]+)['"]/g)) await copyAddon(match[1]);
    }
  }
}
await scanAddons(original);
for (const decoder of ['basis', 'draco']) {
  await cp(join(addonRoot, 'libs', decoder), join(output, 'vendor/three/examples/jsm/libs', decoder), { recursive: true });
}
await cp(join(threeRoot, 'LICENSE'), join(output, 'vendor/three/LICENSE'));
await cp(join(root, 'THIRD_PARTY_LICENSES'), join(output, 'THIRD_PARTY_LICENSES'), { recursive: true });
for (const file of ['LICENSE', 'ASSET_NOTICE.md', 'ASSET_LICENSES.md']) {
  const contents=await readFile(join(root,file),'utf8');
  await writeFile(join(output,file),contents.replaceAll('](web/original/','](original/').replaceAll('](assets/world/','](world/'));
}
// Gameplay uses the same reviewed world, runtime and licenses as original mode.
// Test adapters and local evidence never enter the published package.
async function copyGameplay(directory, destination) {
  await mkdir(destination, { recursive: true });
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) await copyGameplay(join(directory, entry.name), join(destination, entry.name));
    else if (entry.isFile() && /\.(?:html|mjs|js|css)$/.test(entry.name) && entry.name !== 'test-adapter.mjs') await cp(join(directory, entry.name), join(destination, entry.name));
  }
}
await copyGameplay(join(root, 'web/gameplay'), join(output, 'gameplay'));
const commit = process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const originalPage = await readFile(join(output, 'original/index.html'), 'utf8');
const embeddedPage = originalPage.replace('<head>', '<head><base href="../original/"><script src="../gameplay/bridge.js"></script><style>body #hud,body #touch-controls,body #settings{display:none!important}</style>')
  // Existing standalone players may still have the old renderer in cache.
  .replace('src="./render.mjs"', `src="./render.mjs?v=${commit}"`);
assert.notEqual(embeddedPage, originalPage, 'The original page needs a head element for gameplay integration.');
await writeFile(join(output, 'gameplay/world.html'), embeddedPage);
await writeFile(join(output, 'version.json'), JSON.stringify({ commit, gameplayVersion: 2, builtAt: new Date().toISOString() }));
let menu = await readFile(join(root, 'web/menu.html'), 'utf8');
if(selectedWorld.coverage.generatedBoroughs===5) menu=menu.replace('Explore the current Lower Manhattan build, with real footprints and terrain, changing weather, and a full five-borough overview.','Explore geographic tiles across all five boroughs, with real footprints and terrain, changing weather, and estimated façades. Detailed reconstruction and connected crossings are in development.');
menu = menu.replace(/<a\b(?=[^>]*(?:data-classic-link|href=["']\.\/index\.html["']))[^>]*>[\s\S]*?<\/a>/gi, '<p>Classic Map Viewer is available from the Windows checkout with your own legally installed game assets.</p>');
await writeFile(join(output, 'menu.html'), menu);
await writeFile(join(output, 'index.html'), menu);
await writeFile(join(output, '.nojekyll'), '');
console.log(`Built the licensed public game in ${output}; Three.js ${threePackage.version} is bundled locally.`);

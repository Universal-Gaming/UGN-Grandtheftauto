import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, relative, sep } from 'node:path';
import { servePublicDirectory, selectedWorldDirectory } from '../tools/serve-public.mjs';
import { withinDirectory, samePath } from '../tools/path-boundary.mjs';
const root=resolve('.'),fixture=resolve('artifacts/local-world-server'),site=resolve(fixture,'public'),source=resolve(fixture,'source');
assert(withinDirectory(root,source));assert(!withinDirectory(root,resolve(root,'../outside')));assert(!withinDirectory(site,source,true));
if(process.platform==='win32'){assert(withinDirectory(root,source.toLowerCase()));assert(samePath(source,source.toLowerCase()));}
await mkdir(resolve(site,'world'),{recursive:true});await mkdir(resolve(source,'tiles'),{recursive:true});
const manifest=Buffer.from('{"schemaVersion":1,"fixture":true}');
await writeFile(resolve(source,'manifest.json'),manifest);await writeFile(resolve(site,'world/manifest.json'),manifest);
await writeFile(resolve(site,'index.html'),'<p>UGN test</p>');
await writeFile(resolve(source,'tiles/real.json'),'{"source":"verified"}');
const marker={schemaVersion:1,directory:relative(root,source).split(sep).join('/'),manifestSha256:createHash('sha256').update(manifest).digest('hex')};
await writeFile(resolve(site,'local-world.json'),JSON.stringify(marker));
assert.equal(await selectedWorldDirectory(site),source);
const server=await servePublicDirectory(site,{prefix:'/UGN-Grandtheftauto/'});
try {
  assert.match(await(await fetch(server.url)).text(),/UGN test/);
  const asset=await fetch(`${server.url}world/tiles/real.json`);
  assert.equal(asset.status,200);assert.deepEqual(await asset.json(),{source:'verified'});
  assert.equal(asset.headers.get('cache-control'),'no-cache');
  assert.equal(asset.headers.get('content-length'),String((await readFile(resolve(source,'tiles/real.json'))).length));
  assert.equal((await fetch(new URL('/outside/tiles/real.json',server.url))).status,404);
  assert([403,404].includes((await fetch(`${server.url}world/%5c..%5c..%5cREADME.md`)).status));
  await writeFile(resolve(source,'manifest.json'),'changed');
  const changed=await fetch(`${server.url}world/manifest.json`);assert.equal(changed.status,409);assert.match(await changed.text(),/Restart the Windows launcher/);
} finally {await server.close();}
await writeFile(resolve(source,'manifest.json'),'changed');
await assert.rejects(selectedWorldDirectory(site),/Local world changed/);
await writeFile(resolve(site,'local-world.json'),JSON.stringify({...marker,directory:'../outside-checkout'}));
await assert.rejects(selectedWorldDirectory(site),/stay inside/);
console.log('Local world server: source mapping, Pages prefix, complete responses, path boundary and stale-manifest checks passed.');

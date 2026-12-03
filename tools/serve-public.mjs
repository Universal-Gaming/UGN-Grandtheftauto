import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withinDirectory, samePath } from './path-boundary.mjs';
const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function selectedWorld(directory='public') {
  const root=resolve(directory);
  let marker;
  try { marker=JSON.parse(await readFile(resolve(root,'local-world.json'),'utf8')); }
  catch(error) { if(error.code==='ENOENT')return {directory:resolve(root,'world'),manifestSha256:null};throw error; }
  const world=resolve(project,marker.directory);
  assert(withinDirectory(project,world),'Local world must stay inside this checkout.');
  const [source,built]=await Promise.all([readFile(resolve(world,'manifest.json')),readFile(resolve(root,'world/manifest.json'))]);
  assert.equal(hash(source),marker.manifestSha256,'Local world changed; rebuild before serving it.');
  assert.equal(hash(built),marker.manifestSha256,'Local build world manifest changed; rebuild.');
  return {directory:world,manifestSha256:marker.manifestSha256};
}
export async function selectedWorldDirectory(directory='public') {return (await selectedWorld(directory)).directory;}
export async function servePublicDirectory(directory='public',{prefix='/',port=0}={}) {
  assert(prefix.startsWith('/')&&prefix.endsWith('/'));
  const root=resolve(directory),selected=await selectedWorld(directory),world=selected.directory;
  const pinnedManifest=selected.manifestSha256,mappedWorld=pinnedManifest!==null;
  const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.wasm':'application/wasm','.gz':'application/gzip'};
  const server=createServer(async(request,response)=>{
    try {
      const url=new URL(request.url,'http://127.0.0.1');
      if(!url.pathname.startsWith(prefix)){response.writeHead(404);response.end('Outside site prefix');return;}
      const relative=decodeURIComponent(url.pathname.slice(prefix.length));
      const mapped=relative.startsWith('world/'),base=mapped?world:root;
      let path=resolve(base,mapped?relative.slice(6):relative);
      if(!withinDirectory(base,path,true)){response.writeHead(403);response.end('Forbidden');return;}
      if((await stat(path)).isDirectory())path=resolve(path,'index.html');
      const data=await readFile(path);
      if(mappedWorld&&samePath(path,resolve(world,'manifest.json'))&&hash(data)!==pinnedManifest){response.writeHead(409,{'Content-Type':'text/plain'});response.end('World dataset changed. Restart the Windows launcher.');return;}
      // Revalidate rather than no-store: Chromium151 misreports fully consumed
      // no-store fetch streams as ERR_ABORTED (Playwright issue42742).
      response.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream','Content-Length':data.length,'Cache-Control':'no-cache'});response.end(data);
    }catch(error){response.writeHead(error.code==='ENOENT'?404:500);response.end('Not found');}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  return {url:`http://127.0.0.1:${server.address().port}${prefix}`,worldDirectory:world,close:()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()))};
}

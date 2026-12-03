import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
export async function serveGameplay({port=0}={}){
  const root=resolve('public'),prefix='/UGN-Grandtheftauto/',mime={'.html':'text/html','.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.wasm':'application/wasm'};
  const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://127.0.0.1');if(!url.pathname.startsWith(prefix)){res.writeHead(404);res.end('Outside deployment subpath');return;}let path=resolve(root,decodeURIComponent(url.pathname.slice(prefix.length)));if(path!==root&&!path.startsWith(root+sep)){res.writeHead(403);res.end();return;}if((await stat(path)).isDirectory())path=resolve(path,'index.html');const data=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]??'text/plain','Content-Length':data.length,'Cache-Control':'no-cache'});res.end(data);}catch(e){res.writeHead(e.code==='ENOENT'?404:500);res.end('Not found');}});
  await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
  return {url:`http://127.0.0.1:${server.address().port}/UGN-Grandtheftauto/gameplay/`,close:()=>new Promise(resolve=>server.close(resolve))};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const server=await serveGameplay({port:4176});console.log(server.url);}

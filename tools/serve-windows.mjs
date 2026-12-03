import { servePublicDirectory } from './serve-public.mjs';
import { spawn } from 'node:child_process';
const server=await servePublicDirectory('public',{port:4174});
console.log(`UGN is ready at ${server.url}`);
console.log('Keep this process running while playing. Press Ctrl+C to stop.');
if(process.platform==='win32'&&!process.env.UGN_NO_BROWSER) {
  const opener=spawn('cmd.exe',['/d','/c','start','',server.url],{windowsHide:true,stdio:'ignore'});
  opener.once('error',()=>console.log(`Open ${server.url} in your browser.`));opener.unref();
}

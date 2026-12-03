import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let reusable=false;
try {
  const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  const dirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim();
  const version=JSON.parse(await readFile(join(root,'public/version.json'),'utf8'));
  const source=resolve(root,process.env.UGN_WORLD_SOURCE_DIR||'assets/world');
  const [sourceWorld,builtWorld,sourceRenderer,builtRenderer]=await Promise.all([
    readFile(join(source,'manifest.json')),readFile(join(root,'public/world/manifest.json')),
    readFile(join(root,'web/original/render.mjs')),readFile(join(root,'public/original/render.mjs'))
  ]);
  await access(join(root,'public/index.html')); await access(join(root,'public/vendor/three/build/three.module.js'));
  reusable=!dirty&&version.commit===head&&hash(sourceWorld)===hash(builtWorld)&&hash(sourceRenderer)===hash(builtRenderer);
} catch { /* Missing or changed build is rebuilt with all normal checks. */ }
if(reusable) console.log('Starting the verified existing build. Use npm run build to force a complete rebuild.');
else execFileSync(process.execPath,[join(root,'tools/build-public.mjs')],{cwd:root,stdio:'inherit'});

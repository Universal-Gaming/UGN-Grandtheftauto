// Private, local-only artwork preview. Never used by the public/Pages builder.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cp,lstat,mkdir,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const publicRoot=join(root,'public');
const previewParent=join(root,'artifacts/ironhaven-preview');
const previewRoot=join(previewParent,'UGN-Grandtheftauto');
const contains=(parent,child)=>{const path=relative(parent,child);return path!==''&&!isAbsolute(path)&&!path.startsWith(`..${sep}`)&&path!=='..';};

if(!process.argv.includes('--reuse-public')) {
  const build=spawnSync(process.execPath,[join(root,'tools/build-public.mjs')],{cwd:root,stdio:'inherit'});
  assert.equal(build.status,0,'Public validation/build failed; local preview was not created.');
}
await mkdir(previewParent,{recursive:true});
const physicalRoot=await realpath(root),physicalParent=await realpath(previewParent);
assert(contains(physicalRoot,physicalParent),'Preview parent resolves outside this integration worktree.');
assert.equal(resolve(previewRoot),join(root,'artifacts','ironhaven-preview','UGN-Grandtheftauto'),'Unexpected preview output path.');
try {
  const stat=await lstat(previewRoot);
  assert(!stat.isSymbolicLink(),'Refusing to replace a linked preview directory.');
  const physicalOutput=await realpath(previewRoot);
  assert.equal(dirname(physicalOutput),physicalParent,'Preview output resolves outside its intended parent.');
  await rm(previewRoot,{recursive:true,force:true});
} catch(error) { if(error.code!=='ENOENT')throw error; }
await cp(publicRoot,previewRoot,{recursive:true});
// Refresh UI sources when reusing an already validated public runtime during QA.
await cp(join(root,'web/ironhaven'),join(previewRoot,'ironhaven'),{recursive:true});
await cp(join(root,'web/gameplay'),join(previewRoot,'gameplay'),{recursive:true});

const rights=JSON.parse(await readFile(join(root,'content/ironhaven-rights.json'),'utf8'));
assert.equal(rights.author,'UGN Studios','Record the user-confirmed author before building artwork preview.');
assert.equal(rights.artwork_publication_allowed,false,'This helper is exclusively for artwork with local-preview permission.');
const sourceRoot=join(root,'content/ironhaven/artwork');
const targetRoot=join(previewRoot,'ironhaven/content/artwork');
const manifest=JSON.parse(await readFile(join(sourceRoot,'manifest.json'),'utf8'));
let count=0;
for(const asset of manifest.assets)for(const extension of ['svg','png']){
  const path=asset[extension],source=resolve(sourceRoot,path),target=resolve(targetRoot,path);
  assert(contains(sourceRoot,source)&&contains(targetRoot,target),'Artwork path escapes the allowlisted preview directories.');
  assert.equal(createHash('sha256').update(await readFile(source)).digest('hex'),asset[`sha256_${extension}`],`Changed supplied artwork: ${path}`);
  await mkdir(dirname(target),{recursive:true});await cp(source,target);count++;
}
manifest.publication={allowed:true,scope:'local-preview-only',author:rights.author,license:null,reason:'User-supplied artwork shown only in local preview; redistribution terms remain unspecified.'};
await writeFile(join(targetRoot,'manifest.json'),JSON.stringify(manifest));
await writeFile(join(previewRoot,'IRONHAVEN_CONTENT_NOTICE.txt'),`Local preview only. Supplied Ironhaven artwork author: ${rights.author}. No redistribution license recorded. This ignored preview is never a Pages build or deployment artifact. See LICENSE and ASSET_LICENSES.md for the separately licensed source and 3D media.\n`);
assert.equal(count,352,'Expected 176 original SVG/PNG artwork pairs.');
console.log(`Built local-only Ironhaven preview with ${count} verified artwork files in ${previewRoot}`);

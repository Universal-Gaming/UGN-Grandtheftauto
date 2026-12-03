import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve,relative,dirname} from 'node:path';
import {DATABASES,createContent,playerContent} from '../web/ironhaven/content-loader.mjs';

// Allowlisted public output. Immutable design/source archives never enter it.
export async function buildIronhaven(root,output) {
  const source=join(root,'content/ironhaven'),readJSON=async name=>JSON.parse(await readFile(join(source,name),'utf8'));
  const baseline=await readJSON('package_checksums.json');
  for(const [path,sha256] of Object.entries(baseline.sha256)) {
    const file=resolve(source,path);assert(!relative(source,file).startsWith('..'),'Unsafe package baseline path.');
    assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'),sha256,`Changed supplied content: ${path}`);
  }
  const data=Object.fromEntries(await Promise.all(DATABASES.map(async name=>[name,await readJSON(`data/${name}.json`)])));
  const manifest=await readJSON('artwork/manifest.json');createContent(data,manifest);
  const rights=JSON.parse(await readFile(join(root,'content/ironhaven-rights.json'),'utf8'));
  // A studio attribution alone does not establish a redistribution license.
  assert.equal(rights.artwork_publication_allowed,false,'Artwork publication requires an independently reviewed asset-license manifest.');
  await cp(join(root,'web/gameplay'),join(output,'gameplay'),{recursive:true});
  await cp(join(root,'web/ironhaven'),join(output,'ironhaven'),{recursive:true});
  const content=join(output,'ironhaven/content');await mkdir(join(content,'data'),{recursive:true});
  for(const name of DATABASES)await writeFile(join(content,`data/${name}.json`),JSON.stringify(playerContent(data[name])));
  await mkdir(join(content,'artwork'),{recursive:true});
  await writeFile(join(content,'artwork/manifest.json'),JSON.stringify({...playerContent(manifest),publication:{author:rights.author,allowed:false,reason:'Artwork redistribution terms have not been supplied.'}}));
  let world=await readFile(join(output,'original/index.html'),'utf8');
  const bridge='<base href="../original/"><script src="../gameplay/bridge.js"></script><style>body #hud,body #touch-controls,body #settings,body #loading{display:none!important}</style>';
  world=world.replace(/<html([^>]*)>/i,`<html$1>${bridge}`);
  for(const mode of ['ironhaven','gameplay'])await writeFile(join(output,mode,'world.html'),world);
  await writeFile(join(output,'IRONHAVEN_CONTENT_NOTICE.txt'),`Ironhaven content supplied by ${rights.author}. Artwork withheld pending redistribution terms. Original MIT attribution: see LICENSE. 3D media: see ASSET_LICENSES.md.\n`);
  console.log(`Ironhaven: validated ${Object.keys(baseline.sha256).length} preserved source files; built ten sanitized databases; artwork publication gated.`);
}

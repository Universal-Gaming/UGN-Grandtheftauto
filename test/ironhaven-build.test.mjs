import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';

test('public Ironhaven build excludes archival sources, tests, inspiration metadata and unlicensed media',async()=>{
  const root='public/ironhaven/content';
  async function inventory(directory){const files=[];for(const entry of await readdir(directory,{withFileTypes:true})){const path=join(directory,entry.name);if(entry.isDirectory())files.push(...await inventory(path));else files.push(path);}return files;}
  const files=await inventory(root);
  assert.equal(files.length,11);
  assert.equal(files.filter(path=>path.endsWith('.json')).length,11);
  for(const path of files){const source=await readFile(path,'utf8');assert(!source.includes('design_reference'));assert(!source.includes('source_sha256'));assert(!/\.(?:zip|csv|py)$/.test(path));}
  const manifest=JSON.parse(await readFile(join(root,'artwork/manifest.json'),'utf8'));
  assert.equal(manifest.assets.length,176);assert.equal(manifest.publication.allowed,false);assert.equal(manifest.publication.author,'UGN Studios');
  const licenses=await readFile('public/LICENSE','utf8');assert(licenses.includes('MIT License'));assert(licenses.includes('Luckey'));
});

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {DATABASES,createContent,loadContent,playerContent} from '../web/ironhaven/content-loader.mjs';

const packageRoot = new URL('../content/ironhaven/',import.meta.url);
const read = async path => JSON.parse(await readFile(new URL(path,packageRoot),'utf8'));
const data = Object.fromEntries(await Promise.all(DATABASES.map(async database => [database,await read(`data/${database}.json`)])));
const manifest = await read('artwork/manifest.json');
const change = callback => { const next=structuredClone(data);callback(next);return next; };

test('loads all ten canonical databases and scoped collections without altering source',()=>{
  const content=createContent(data,manifest);
  assert.equal(content.registry.get('campaign','characters','alex-mercer').name,'Alex Mercer');
  assert.equal(content.registry.get('characters','characters','alex-mercer').occupation,'Customizable protagonist');
  assert.equal(content.registry.get('campaign','characters','alex-mercer').occupation,undefined);
  assert.equal(content.registry.list('vehicles','vehicles').length,150);
  assert.equal(content.registry.list('brands','locations').length,200);
  assert.equal(content.registry.list('city','districts').length,30);
  assert.equal(content.registry.get('campaign','missions','missing'),null);
  assert.equal(content.registry.has('campaign','missions','m001'),true);
  assert.equal(content.registry.key('campaign','missions','m001'),'campaign/missions/m001');
  assert.equal(content.artwork.assets.length,176);
  assert.equal(content.artwork.publication.allowed,false);
  assert.equal(content.artwork.publication.scope,'unlicensed');
  assert.ok(Object.isFrozen(content.artwork.publication));
  assert.equal(content.data.vehicles.manufacturers[0].design_reference,undefined);
  assert.ok(data.vehicles.manufacturers[0].design_reference);
  assert.ok(Object.isFrozen(content.data.campaign.missions[0]));
  assert.throws(()=>{content.registry.get('campaign','missions','m001').reward_cents=0;},TypeError);
});

test('artwork publication metadata distinguishes local preview from public output',()=>{
  const local=structuredClone(manifest);local.publication={allowed:true,scope:'local-preview-only',author:'UGN Studios',license:null};
  const content=createContent(data,local);
  assert.equal(content.artwork.publication.allowed,true);
  assert.equal(content.artwork.publication.scope,'local-preview-only');
  assert.equal(content.artwork.publication.author,'UGN Studios');
  assert.equal(content.artwork.publication.license,null);
  assert.ok(Object.isFrozen(content.artwork.publication));
  const published=structuredClone(manifest);published.publication={allowed:false,author:'UGN Studios',reason:'Missing redistribution license'};
  assert.equal(createContent(data,published).artwork.publication.allowed,false);
  for(const publication of [{allowed:'true'}, {allowed:true}, {allowed:true,scope:'public'}]){
    const corrupt=structuredClone(manifest);corrupt.publication=publication;assert.throws(()=>createContent(data,corrupt),TypeError);
  }
});

test('rejects bad types, unsafe cents, dangling references and cycles before registration',()=>{
  const invalid=[
    d=>d.campaign.missions[0].reward_cents='17500',
    d=>d.campaign.missions[0].reward_cents=Number.MAX_SAFE_INTEGER+1,
    d=>d.campaign.missions[0].reward_cents=-1,
    d=>d.campaign.missions[0].contact_id='missing',
    d=>d.campaign.missions[0].prerequisites=['m002'],
    d=>d.campaign.missions[0].objectives[0].required='true',
    d=>d.brands.brands[0].locations[0].district='Imaginary district',
    d=>d.vehicles.vehicles[0].price_cents++,
    d=>d.phone.apps[0].reference_ids=['missing'],
    d=>d.economy.jobs[0].employer_id='missing',
    d=>d.properties.properties[0].owner_character_id='missing',
    d=>d.public_services.transit_routes[0].vehicle_id='missing',
    d=>d.vehicles.vehicles[1].id=d.vehicles.vehicles[0].id,
    d=>delete d.city
  ];
  for(const corrupt of invalid)assert.throws(()=>createContent(change(corrupt),manifest),TypeError);
});

test('artwork resolves by source collection and rejects traversal or unregistered assets',()=>{
  const base='https://example.test/UGN-Grandtheftauto/content/ironhaven/';
  const content=createContent(data,manifest,base);
  const asset=content.artwork.find('vehicles','manufacturers','bravern');
  assert.equal(asset.id,'automotive/bravern');
  assert.equal(content.artwork.url(asset),'https://example.test/UGN-Grandtheftauto/content/ironhaven/artwork/automotive/bravern.svg');
  assert.equal(content.artwork.url(asset,'png'),'https://example.test/UGN-Grandtheftauto/content/ironhaven/artwork/automotive/bravern.png');
  assert.throws(()=>content.artwork.url({...asset}),/unknown artwork/);
  for(const path of ['../outside.svg','/absolute.svg','https://elsewhere.test/logo.svg','x%2f..%2fy.svg','x\\y.svg']){
    const corrupt=structuredClone(manifest);corrupt.assets[0].svg=path;assert.throws(()=>createContent(data,corrupt),TypeError);
  }
});

test('relative-subpath loader reports HTTP failure and loads validated content',async()=>{
  const requests=[];
  const fetcher=async url=>{requests.push(url.pathname);const path=url.pathname.split('/content/ironhaven/')[1];return {ok:true,status:200,json:()=>read(path)};};
  const content=await loadContent('https://example.test/UGN-Grandtheftauto/content/ironhaven/',{fetch:fetcher});
  assert.equal(content.data.campaign.missions.length,100);
  assert.equal(requests.length,11);
  assert.ok(requests.every(path=>path.startsWith('/UGN-Grandtheftauto/content/ironhaven/')));
  await assert.rejects(loadContent(packageRoot,{fetch:async()=>({ok:false,status:404})}),/request failed \(404\)/);
  assert.deepEqual(playerContent({design_reference:'do not expose',nested:[{source_sha256:'historical',name:'Fiction'}]}),{nested:[{name:'Fiction'}]});
});

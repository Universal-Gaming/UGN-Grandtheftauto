import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const args=process.argv.slice(2),option=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const output=resolve(root,option('--output','artifacts/nyc-planimetric/citywide-stable-rows'));
assert(relative(root,output)&&!relative(root,output).startsWith('..'),'Output must remain inside checkout.');
const sources={roadbed:'i36f-5ih7',sidewalk:'52n9-sdep',pavementEdge:'vs44-rznx'};
const selected=option('--sources','roadbed,sidewalk,pavementEdge').split(',');assert(selected.every(name=>sources[name]));
const pageSize=Number(option('--page-size','1000')),maxPages=Number(option('--max-pages',args.includes('--all')?'100000':'1'));
const maxBytes=Number(option('--max-compressed-bytes','500000000'));
assert(Number.isInteger(pageSize)&&pageSize>0&&pageSize<=5000);assert(Number.isInteger(maxPages)&&maxPages>0);
await mkdir(resolve(output,'pages'),{recursive:true});await mkdir(resolve(output,'metadata'),{recursive:true});
const hash=value=>createHash('sha256').update(value).digest('hex'),serial=value=>JSON.stringify(value)+'\n';
async function atomic(path,bytes){await writeFile(path+'.part',bytes);await rename(path+'.part',path);}
async function existing(path){try{return JSON.parse(await readFile(path,'utf8'));}catch(error){if(error.code==='ENOENT')return null;throw error;}}
async function request(url){
  for(let attempt=0;attempt<4;attempt++){
    try{const response=await fetch(url,{signal:AbortSignal.timeout(120000)});assert(response.ok,`HTTP${response.status}`);const bytes=Buffer.from(await response.arrayBuffer());assert(bytes.length<128*1024*1024,'Page exceeded bounded memory budget.');const value=JSON.parse(bytes);assert(!value.error&&!value.errorCode,serial(value));return{bytes,value,etag:response.headers.get('etag'),lastModified:response.headers.get('last-modified')};}
    catch(error){if(attempt===3)throw error;console.warn(`Retry${attempt+1}: ${error.message}`);await new Promise(done=>setTimeout(done,500*(attempt+1)));}
  }
}
function resource(id,format,params){const url=new URL(`https://data.cityofnewyork.us/resource/${id}.${format}`);for(const[key,value]of Object.entries(params))url.searchParams.set(key,value);return url.href;}
const states={};let reservedBytes=0;
for(const name of Object.keys(sources)){const state=await existing(resolve(output,`${name}-checkpoint.json`));if(state){states[name]=state;reservedBytes+=state.compressedBytes;}}
assert(reservedBytes<=maxBytes,'Existing source data exceeds explicit compressed-byte budget.');
async function verify(name){
  const state=states[name];assert(state,`Missing${name} checkpoint.`);const ids=new Set(),sourceIds=new Set();let records=0,rawBytes=0,repeatedSourceIds=0,zeroSourceIds=0;
  for(const page of state.pages){
    const bytes=await readFile(resolve(output,page.path));assert.equal(hash(bytes),page.sha256);assert.equal(bytes.length,page.bytes);
    const raw=gunzipSync(bytes);assert.equal(hash(raw),page.uncompressedSha256);assert.equal(raw.length,page.uncompressedBytes);rawBytes+=raw.length;
    const lines=raw.toString('utf8').trimEnd().split('\n');assert.equal(lines.length,page.records);
    for(const line of lines){const feature=JSON.parse(line),id=String(feature.properties.soda_row_id||'');assert(id&&!ids.has(id),`Missing/repeated Socrata row ID${name}:${id}`);ids.add(id);const sourceId=String(feature.properties.source_id||'');if(sourceIds.has(sourceId))repeatedSourceIds++;sourceIds.add(sourceId);if(Number(sourceId)===0)zeroSourceIds++;records++;}
  }
  assert.equal(records,state.records);if(state.complete)assert.equal(records,state.source.count);
  return{name,complete:state.complete,records,sourceCount:state.source.count,uniqueSocrataRowIds:ids.size,uniqueSourceIds:sourceIds.size,repeatedSourceIds,zeroSourceIds,compressedBytes:state.compressedBytes,uncompressedBytes:rawBytes};
}
async function acquire(name){
  const id=sources[name],metadataURL=`https://data.cityofnewyork.us/api/views/${id}.json`,meta=await request(metadataURL),sourceVersion=meta.value.rowsUpdatedAt;
  assert(meta.value.provenance==='official'&&meta.value.columns.some(column=>column.fieldName==='the_geom'));
  const countURL=resource(id,'json',{'$select':'count(*) AS count'}),countResponse=await request(countURL),count=Number(countResponse.value[0].count);
  const metadataPath=`metadata/${name}-${sourceVersion}.json`;await atomic(resolve(output,metadataPath),meta.bytes);
  const source={id,name,author:'NYC Office of Technology and Innovation',sourceVersion,rowsUpdatedAt:new Date(sourceVersion*1000).toISOString(),count,countURL,countResponseSha256:hash(countResponse.bytes),metadataURL,metadataPath,metadataSha256:hash(meta.bytes),metadataLicenseId:meta.value.licenseId||null,license:'NYC-Open-Data-Terms',licenseURL:'https://opendata.cityofnewyork.us/overview/#termsofuse',geometryCrs:'EPSG:4326',captureYear:2022,gradeClassification:'Not present in source schema; these are unclassified2D surfaces, not verified at-grade or navigable bridge geometry',order:'source_id ASC,:id ASC',selectedSystemId:'soda_row_id',pageSize};
  let state=states[name];
  if(state){assert.equal(state.source.sourceVersion,sourceVersion,'Source changed; choose a new output snapshot.');assert.equal(state.source.count,count);assert.equal(state.source.pageSize,pageSize);await verify(name);}
  else{state={schemaVersion:1,source,complete:false,nextOffset:0,records:0,compressedBytes:0,pages:[]};states[name]=state;}
  console.log(`${name}: source${sourceVersion};${count} total records; resume${state.nextOffset}.`);
  let downloaded=0;
  while(!state.complete&&downloaded<maxPages){
    const offset=state.nextOffset,url=resource(id,'geojson',{'$select':'*, :id AS soda_row_id','$order':'source_id ASC,:id ASC','$limit':String(pageSize),'$offset':String(offset)}),response=await request(url);
    assert.equal(response.value.type,'FeatureCollection');const features=response.value.features;assert(features.length>0&&features.length<=pageSize);
    const raw=Buffer.from(features.map(serial).join('')),packed=gzipSync(raw,{level:6});assert(reservedBytes+packed.length<=maxBytes,'500MB compressed data budget reached; checkpoint retained.');reservedBytes+=packed.length;
    const path=`pages/${name}-${String(offset).padStart(10,'0')}.ndjson.gz`,page={path,offset,records:features.length,bytes:packed.length,sha256:hash(packed),uncompressedBytes:raw.length,uncompressedSha256:hash(raw),serverResponseSha256:hash(response.bytes),url,firstId:features[0].properties.soda_row_id,lastId:features.at(-1).properties.soda_row_id,etag:response.etag,lastModified:response.lastModified};
    await atomic(resolve(output,path),packed);state.pages.push(page);state.records+=features.length;state.nextOffset=state.records;state.compressedBytes+=packed.length;assert(state.records<=count);state.complete=state.records===count;
    await atomic(resolve(output,`${name}-checkpoint.json`),serial(state));downloaded++;
    console.log(`${name}: ${state.records}/${count};${(state.compressedBytes/1e6).toFixed(2)}MB gzip.`);
  }
  const end=await request(metadataURL);assert.equal(end.value.rowsUpdatedAt,sourceVersion,'Source changed during download; mixed snapshot rejected.');
  return{name,complete:state.complete,records:state.records,sourceCount:count,compressedBytes:state.compressedBytes};
}
const results=await Promise.all(selected.map(args.includes('--verify')?verify:acquire));
await atomic(resolve(output,args.includes('--verify')?'verification.json':'acquisition.json'),serial({schemaVersion:1,results,totalCompressedBytes:reservedBytes,maximumCompressedBytes:maxBytes,license:'NYC-Open-Data-Terms',coverageMeaning:'Downloaded official2022 survey surface records, not a generated playable city, grade proof or runtime integration.'}));
console.log(serial(results));

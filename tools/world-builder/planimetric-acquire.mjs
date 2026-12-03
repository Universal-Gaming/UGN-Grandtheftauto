import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const args=process.argv.slice(2),option=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const output=resolve(root,option('--output','artifacts/nyc-planimetric'));
assert(relative(root,output)&&!relative(root,output).startsWith('..'),'Output must remain inside this checkout.');
await mkdir(output,{recursive:true});
const hash=value=>createHash('sha256').update(value).digest('hex');
const serial=value=>JSON.stringify(value)+'\n';
const receipts={};
async function fetchFile(name,url){
  const path=resolve(output,name),receiptPath=path+'.receipt.json';await mkdir(dirname(path),{recursive:true});
  if(!args.includes('--refresh')){
    try{const bytes=await readFile(path),receipt=JSON.parse(await readFile(receiptPath,'utf8'));assert.equal(hash(bytes),receipt.sha256);assert.equal(receipt.url,url);receipts[name]=receipt;return bytes;}catch(error){if(error.code!=='ENOENT')throw error;}
  }
  let error;
  for(let attempt=0;attempt<4;attempt++){
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(90000)});assert(response.ok,`HTTP${response.status}: ${url}`);
      const bytes=Buffer.from(await response.arrayBuffer());assert(bytes.length<20*1024*1024,'Bounded sample response exceeded20MiB.');
      const receipt={url,bytes:bytes.length,sha256:hash(bytes),etag:response.headers.get('etag'),lastModified:response.headers.get('last-modified')};
      await writeFile(path+'.part',bytes);await rename(path+'.part',path);await writeFile(receiptPath,serial(receipt));receipts[name]=receipt;return bytes;
    }catch(caught){error=caught;if(attempt<3)await new Promise(done=>setTimeout(done,300*(attempt+1)));}
  }
  throw error;
}
const datasets={roadbed:'i36f-5ih7',sidewalk:'52n9-sdep',pavementEdge:'vs44-rznx'};
const metadata={};
for(const [name,id]of Object.entries(datasets)){
  metadata[name]=JSON.parse(await fetchFile(`metadata/${name}-${id}.json`,`https://data.cityofnewyork.us/api/views/${id}.json`));
  assert(metadata[name].provenance==='official' && metadata[name].columns.some(column=>column.fieldName==='the_geom'),'Dataset must be an official queryable geometry table.');
  console.log(serial({name,id,viewType:metadata[name].viewType,displayType:metadata[name].displayType,rowsUpdatedAt:metadata[name].rowsUpdatedAt,columns:metadata[name].columns.map(column=>({name:column.fieldName,type:column.dataTypeName,count:column.cachedContents?.count}))}).trim());
}
if(args.includes('--inspect'))process.exit(0);
const documents={
  'documentation/README.md':'https://raw.githubusercontent.com/CityOfNewYork/nyc-planimetrics/main/README.md',
  'documentation/Capture_Rules.md':'https://raw.githubusercontent.com/CityOfNewYork/nyc-planimetrics/main/Capture_Rules.md',
  'documentation/NYC_OpenData_TechnicalStandardsManual.pdf':'https://www.nyc.gov/content/dam/nycgov/opendata/downloads/open-data-coordinators/NYC_OpenData_TechnicalStandardsManual.pdf'
};
for(const [path,url]of Object.entries(documents))await fetchFile(path,url);
const pilot=JSON.parse(await readFile(resolve(root,'assets/world/manifest.json'),'utf8'));
const bounds=option('--bounds',pilot.selection.geographicBounds.join(',')).split(',').map(Number);
assert(bounds.length===4 && bounds.every(Number.isFinite) && bounds[0]>=-74.3 && bounds[1]>=40.4 && bounds[2]<=-73.6 && bounds[3]<=41 && bounds[0]<bounds[2] && bounds[1]<bounds[3]);
assert((bounds[2]-bounds[0])*(bounds[3]-bounds[1])<.002,'Acquisition is restricted to a bounded sample.');
const polygon=`POLYGON ((${bounds[0]} ${bounds[1]},${bounds[2]} ${bounds[1]},${bounds[2]} ${bounds[3]},${bounds[0]} ${bounds[3]},${bounds[0]} ${bounds[1]}))`;
const where=`intersects(the_geom,'${polygon}')`;
function resourceURL(id,format,parameters){const url=new URL(`https://data.cityofnewyork.us/resource/${id}.${format}`);for(const[key,value]of Object.entries(parameters))url.searchParams.set(key,value);return url.href;}
const layers={};
for(const[name,id]of Object.entries(datasets)){
  const features=[];
  for(let offset=0;;offset+=1000){
    const url=resourceURL(id,'geojson',{'$select':'*, :id AS soda_row_id','$where':where,'$order':'source_id ASC,:id ASC','$offset':String(offset),'$limit':'1000'});
    const collection=JSON.parse(await fetchFile(`pages/${name}-${offset}-rowids.geojson`,url));
    assert.equal(collection.type,'FeatureCollection',serial(collection));assert(Array.isArray(collection.features));
    features.push(...collection.features);assert(features.length<=10000,'Sample record budget exceeded.');
    if(collection.features.length<1000)break;
  }
  const sourceVersion=metadata[name].rowsUpdatedAt;
  const collection={type:'FeatureCollection',name,source:{id,author:'NYC Office of Technology and Innovation',sourceVersion,sourceVersionUtc:new Date(sourceVersion*1000).toISOString(),license:'NYC-Open-Data-Terms',licenseUrl:'https://opendata.cityofnewyork.us/overview/#termsofuse',metadataLicenseId:metadata[name].licenseId||null,imageryCapture:'2022-03-18 for Manhattan; unchanged features can originate in prior captures',geometryCrs:'EPSG:4326'},selection:{geographicBounds:bounds,predicate:where,completeSourceGeometry:true},features};
  const bytes=Buffer.from(serial(collection)),path=`${name}.geojson`;await writeFile(resolve(output,path),bytes);
  const codes={},statuses={};for(const feature of features){const p=feature.properties;const code=`${p.feat_code}/${p.sub_code}`;codes[code]=(codes[code]||0)+1;statuses[p.status]=(statuses[p.status]||0)+1;}
  layers[name]={...collection.source,path,bytes:bytes.length,sha256:hash(bytes),records:features.length,geometryTypes:[...new Set(features.map(feature=>feature.geometry.type))],featureCodes:codes,statuses,metadataSha256:receipts[`metadata/${name}-${id}.json`].sha256};
  console.log(serial({layer:name,...layers[name]}).trim());
}
const manifest={schemaVersion:1,purpose:'Bounded authoritative surface geometry sample for intersection repair; not imported into the runtime',geographicBounds:bounds,projectedCrsForFutureProcessing:'EPSG:32618',layers,downloads:receipts,units:{sourceGeoJSON:'WGS84 longitude/latitude degrees; no foot conversion applied',nativeFileGeodatabase:'EPSG:2263 NAD83 State Plane Long Island US survey feet; horizontal conversion1200/3937m per US survey foot',nativeVertical:'NAVD88 where source hasZ; this SODA geometry sample may containXY only',areaLengthFields:'Source shape_area/shape_leng are not used as metre measurements; native/export units require verification'},licensing:{author:'NYC Office of Technology and Innovation',label:'NYC-Open-Data-Terms',metadataLicenseId:null,terms:'https://opendata.cityofnewyork.us/overview/#termsofuse',policyEvidence:documents['documentation/NYC_OpenData_TechnicalStandardsManual.pdf'],note:'Official public data; no CC0 or metadata-repository code-license relabeling. No NYC logos, aerial imagery or proprietary third-party imagery are included.'}};
await writeFile(resolve(output,'manifest.json'),serial(manifest));
console.log(`Saved authoritative sample to${relative(root,output)}.`);

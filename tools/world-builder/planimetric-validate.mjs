import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile,writeFile } from 'node:fs/promises';
import { dirname,relative,resolve,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wgs84ToUtm18 } from '../../web/original/nyc/coordinates.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),args=process.argv.slice(2),at=args.indexOf('--input');
const directory=resolve(root,at<0?'artifacts/nyc-planimetric':args[at+1]);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const manifest=JSON.parse(await readFile(resolve(directory,'manifest.json'),'utf8'));
assert.equal(manifest.schemaVersion,1);
let downloadedBytes=0;
for(const[path,receipt]of Object.entries(manifest.downloads)){
  const resolved=resolve(directory,path);assert(resolved.startsWith(directory+sep));const bytes=await readFile(resolved);assert.equal(hash(bytes),receipt.sha256,`Changed source receipt${path}`);assert.equal(bytes.length,receipt.bytes);downloadedBytes+=bytes.length;
}
function* points(coordinates){if(typeof coordinates?.[0]==='number'){yield coordinates;return;}for(const child of coordinates||[])yield*points(child);}
function area(ring){const origin=ring[0],local=ring.map(point=>[point[0]-origin[0],point[1]-origin[1]]);let sum=0;for(let i=1;i<local.length;i++)sum+=local[i-1][0]*local[i][1]-local[i][0]*local[i-1][1];return Math.abs(sum)/2;}
const results={};let intersectionCount=0;
for(const[name,layer]of Object.entries(manifest.layers)){
  const bytes=await readFile(resolve(directory,layer.path));assert.equal(hash(bytes),layer.sha256);assert.equal(bytes.length,layer.bytes);
  const collection=JSON.parse(bytes);assert.equal(collection.features.length,layer.records);assert.equal(collection.source.geometryCrs,'EPSG:4326');
  assert.equal(collection.source.license,'NYC-Open-Data-Terms');assert.equal(collection.source.metadataLicenseId,null);
  const rowIds=new Set(),sourceIds=new Set(),dimensions=new Set(),areaRatios=[];let repeatedSourceIds=0,ringCount=0,holes=0,vertices=0,nonPositivePolygonParts=0;
  for(const feature of collection.features){
    const p=feature.properties,rowId=String(p.soda_row_id||'');assert(rowId&&!rowIds.has(rowId),`Missing or duplicate authoritative row ID${name}:${rowId}`);rowIds.add(rowId);
    const sourceId=String(p.source_id??'');if(sourceIds.has(sourceId))repeatedSourceIds++;sourceIds.add(sourceId);
    assert(feature.geometry.type===(name==='pavementEdge'?'MultiLineString':'MultiPolygon'));
    for(const point of points(feature.geometry.coordinates)){assert(point[0]>-75&&point[0]<-73&&point[1]>40&&point[1]<42,'Source coordinates are not plausible WGS84 NYC degrees.');dimensions.add(point.length);vertices++;}
    if(name!=='pavementEdge'){
      let featureArea=0;
      for(const polygon of feature.geometry.coordinates){
        let polygonArea=0;
        for(let i=0;i<polygon.length;i++){
          const ring=polygon[i];assert(ring.length>=4);assert.deepEqual(ring[0],ring.at(-1),'Unclosed official polygon ring.');ringCount++;if(i)holes++;
          const projected=ring.map(point=>{const p=wgs84ToUtm18(point[0],point[1]);return[p.easting,p.northing];}),ringArea=area(projected);assert(ringArea>0);
          polygonArea+=(i?-1:1)*ringArea;
        }
        if(polygonArea<=0)nonPositivePolygonParts++;featureArea+=polygonArea;
      }
      if(featureArea>0&&Number(p.shape_area)>0)areaRatios.push(Number(p.shape_area)/featureArea);
    }
    if(name==='roadbed'&&Number(p.sub_code)===350010)intersectionCount++;
  }
  areaRatios.sort((a,b)=>a-b);
  results[name]={records:collection.features.length,uniqueSocrataRowIds:rowIds.size,uniqueSourceIds:sourceIds.size,repeatedSourceIds,dimensions:[...dimensions].sort(),vertices,ringCount,holes,nonPositivePolygonParts,medianSourceShapeAreaToUtmAreaRatio:areaRatios.length?areaRatios[Math.floor(areaRatios.length/2)]:null};
}
assert(intersectionCount>0,'No explicit official intersection geometry was acquired.');
const report={status:'passed',kind:'geographic schema, closure and checksum verification; not a complete polygon-topology or vertical-grade proof',sourceVintage:2022,intersectionPolygonCount:intersectionCount,downloadedSourceBytes:downloadedBytes,layers:results,sourceShapeAreaWarning:'Ratio is observed evidence only. Shape-area fields are not assumed to be square metres and are not used for world scaling.'};
await writeFile(resolve(directory,'validation.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));

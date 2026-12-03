import {readFile,writeFile}from'node:fs/promises';
import {dirname,resolve}from'node:path';
import {fileURLToPath}from'node:url';
import {loadCatalog,catalogFeatures}from'./catalog.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),args=process.argv.slice(2),at=args.indexOf('--input');
const directory=resolve(root,at<0?'artifacts/nyc-planimetric/citywide-stable-rows':args[at+1]),results={};
for(const name of['roadbed','sidewalk']){
  const catalog=await loadCatalog(resolve(directory,`${name}-checkpoint.json`));
  let records=0,polygonParts=0,totalVertices=0,totalHoles=0,maximumPolygonVertices=0,maximumRingVertices=0,maximumFeatureBytes=0,canonicalBytes=0,largestPolygonId=null;
  for await(const feature of catalogFeatures(catalog)){
    records++;const bytes=Buffer.byteLength(JSON.stringify(feature)+'\n');canonicalBytes+=bytes;maximumFeatureBytes=Math.max(maximumFeatureBytes,bytes);
    for(let part=0;part<feature.geometry.coordinates.length;part++){
      const polygon=feature.geometry.coordinates[part];polygonParts++;totalHoles+=Math.max(0,polygon.length-1);
      const count=polygon.reduce((sum,ring)=>sum+ring.length,0);totalVertices+=count;
      for(const ring of polygon)maximumRingVertices=Math.max(maximumRingVertices,ring.length);
      if(count>maximumPolygonVertices){maximumPolygonVertices=count;largestPolygonId=`${catalog.data.source.id}:${feature.properties.soda_row_id}:${part}`;}
    }
  }
  results[name]={records,polygonParts,totalVertices,totalHoles,maximumPolygonVertices,maximumRingVertices,maximumFeatureBytes,canonicalBytes,largestPolygonId,compressedBytes:catalog.data.compressedBytes,sourceVersion:catalog.data.source.sourceVersion,sourceCatalogSha256:catalog.sha256};
}
await writeFile(resolve(directory,'geometry-statistics.json'),JSON.stringify(results,null,2)+'\n');console.log(JSON.stringify(results,null,2));

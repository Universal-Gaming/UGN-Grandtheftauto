import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { wgs84ToUtm18, utm18ToWgs84 } from '../../web/original/nyc/coordinates.mjs';
import { catalogFeatures, digest, geometryBounds, loadCatalog } from './catalog.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), option = (key,fallback) => args.includes(key) ? args[args.indexOf(key)+1] : fallback;
const catalogRoot = resolve(root,option('--catalog-root','artifacts/nyc-citywide'));
const output = resolve(root,option('--output','assets/world/.cache/compiled-region'));
const center = option('--center','-74.0114,40.7075').split(',').map(Number), projected = wgs84ToUtm18(...center), span = Number(option('--span','5'));
assert(Number.isInteger(span) && span > 0 && span <= 64,'Region must span1..64 tiles; citywide compile uses bounded chunks.');
const grid = option('--grid',`${Math.floor(projected.easting/256)-Math.floor(span/2)},${Math.floor(projected.northing/256)-Math.floor(span/2)},${span},${span}`).split(',').map(Number);
assert(grid.length===4 && grid.every(Number.isInteger) && grid[2]>0 && grid[3]>0 && grid[2]<=64 && grid[3]<=64);
assert(relative(root,output) && !relative(root,output).startsWith('..'),'Output must remain within checkout.');
const projectedBounds = [grid[0]*256,grid[1]*256,(grid[0]+grid[2])*256,(grid[1]+grid[3])*256];
const corners = [[projectedBounds[0],projectedBounds[1]],[projectedBounds[2],projectedBounds[1]],[projectedBounds[0],projectedBounds[3]],[projectedBounds[2],projectedBounds[3]]].map(p=>utm18ToWgs84(...p));
const selection = [Math.min(...corners.map(p=>p.longitude)),Math.min(...corners.map(p=>p.latitude)),Math.max(...corners.map(p=>p.longitude)),Math.max(...corners.map(p=>p.latitude))];
const scratch = resolve(output,'.inputs'); await mkdir(scratch,{recursive:true});
const inputs = {};
for (const key of ['buildings','roads']) {
  const catalog = await loadCatalog(resolve(catalogRoot,`${key}-checkpoint.json`),args.includes('--allow-partial'));
  const features = []; let scanned = 0;
  for await (const feature of catalogFeatures(catalog)) {
    scanned++; const bounds = geometryBounds(feature.geometry);
    if (bounds[2]>=selection[0] && bounds[0]<=selection[2] && bounds[3]>=selection[1] && bounds[1]<=selection[3]) features.push(feature);
    assert(features.length<=100000,'Selected region exceeds bounded feature capacity; reduce --span.');
  }
  inputs[key] = resolve(scratch,`${key}.geojson`);
  await writeFile(inputs[key],JSON.stringify({type:'FeatureCollection',sourceVersion:catalog.data.source.sourceVersion,sourceCatalog:{path:relative(root,catalog.path).replaceAll('\\','/'),sha256:catalog.sha256,complete:catalog.data.complete,records:catalog.data.records,source:catalog.data.source},features})+'\n');
  console.log(`${key}: verified ${scanned} citywide source rows; selected ${features.length} intersecting source bounds.`);
}
const command = [resolve(root,'tools/world-builder/import-nyc.mjs'),'--output',output,'--center',center.join(','),'--grid',grid.join(','),'--input-buildings',inputs.buildings,'--input-roads',inputs.roads,'--terrain-grid',resolve(catalogRoot,'terrain/citywide-receipt.json'),'--purpose','Region compiled from verified citywide source catalogs and complete citywide32m DEM'];
if (option('--origin',null)) command.push('--origin',option('--origin'));
if (args.includes('--allow-empty')) command.push('--allow-empty');
const result = spawnSync(process.execPath,command,{cwd:root,stdio:'inherit',windowsHide:true}); assert.equal(result.status,0,'Region compiler failed.');
const manifest = await readFile(resolve(output,'manifest.json'));
console.log(JSON.stringify({compiledManifest:relative(root,resolve(output,'manifest.json')).replaceAll('\\','/'),sha256:digest(manifest),bytes:manifest.length}));

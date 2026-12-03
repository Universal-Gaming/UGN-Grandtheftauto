import assert from 'node:assert/strict';
import {readFile,writeFile}from'node:fs/promises';
import {dirname,resolve}from'node:path';
import {fileURLToPath}from'node:url';
import {wgs84ToUtm18}from'../../web/original/nyc/coordinates.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),args=process.argv.slice(2),option=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const directory=resolve(root,option('--input','artifacts/nyc-planimetric'));
const longitude=Number(option('--longitude','-74.0099')),latitude=Number(option('--latitude','40.7075')),span=Number(option('--span','260'));
assert(span>0&&span<=2000);const center=wgs84ToUtm18(longitude,latitude),scale=960/span;
const point=coordinates=>{const p=wgs84ToUtm18(coordinates[0],coordinates[1]);return[(p.easting-center.easting)*scale+500,(center.northing-p.northing)*scale+570];};
function* vertices(coordinates){if(typeof coordinates?.[0]==='number'){yield coordinates;return;}for(const child of coordinates||[])yield*vertices(child);}
const visible=coordinates=>{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const p of vertices(coordinates)){const[x,y]=point(p);x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}return x1>=20&&x0<=980&&y1>=90&&y0<=1050;};
const path=coordinates=>coordinates.map((ring,index)=>ring.map((p,i)=>{const[x,y]=point(p);return`${i?'L':'M'}${x.toFixed(3)} ${y.toFixed(3)}`;}).join(' ')+(index>=0?'Z':'')).join(' ');
const collections={};for(const name of ['roadbed','sidewalk','pavementEdge'])collections[name]=JSON.parse(await readFile(resolve(directory,`${name}.geojson`),'utf8'));
const polygons=(features,fill,stroke='none')=>features.flatMap(feature=>feature.geometry.coordinates.filter(visible).map(rings=>`<path d="${path(rings)}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" fill-rule="evenodd"><title>${feature.properties.soda_row_id} SOURCE_ID=${feature.properties.source_id} SUB_CODE=${feature.properties.sub_code}</title></path>`)).join('\n');
const edges=collections.pavementEdge.features.flatMap(feature=>feature.geometry.coordinates.filter(visible).map(line=>`<polyline points="${line.map(p=>point(p).map(v=>v.toFixed(3)).join(',')).join(' ')}" fill="none" stroke="#65dcda" stroke-width="0.8"/>`)).join('\n');
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1100" viewBox="0 0 1000 1100"><rect width="1000" height="1100" fill="#102128"/><defs><clipPath id="map"><rect x="20" y="90" width="960" height="960"/></clipPath></defs><g clip-path="url(#map)">${polygons(collections.roadbed.features,'#364b53')}${polygons(collections.sidewalk.features,'#d0d5c3')}${polygons(collections.roadbed.features.filter(feature=>Number(feature.properties.sub_code)===350010),'#526a75','#ffc06b')}${edges}</g><rect x="20" y="90" width="960" height="960" fill="none" stroke="#49616b"/><text x="24" y="35" font-family="sans-serif" font-size="24" fill="white">NYC official planimetric surfaces · 2022 imagery</text><text x="24" y="65" font-family="sans-serif" font-size="16" fill="#d0d5c3">Sidewalk polygons · <tspan fill="#ffc06b">intersection polygons</tspan> · <tspan fill="#65dcda">pavement edges</tspan></text><text x="24" y="1080" font-family="sans-serif" font-size="15" fill="#c6d3d7">${longitude.toFixed(6)}, ${latitude.toFixed(6)} · ${span}m viewport · NYC OTI Open Data · source geometry unchanged</text></svg>`;
await writeFile(resolve(directory,'surfaces.svg'),svg);console.log(resolve(directory,'surfaces.svg'));

// Canonical design content is immutable. World/model/audio bindings live elsewhere.
export const DATABASES = Object.freeze(['brands', 'campaign', 'characters', 'city', 'economy', 'phone', 'properties', 'public_services', 'radio', 'vehicles']);
const ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const check = (value, message) => { if (!value) throw new TypeError(`Ironhaven content: ${message}`); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sourceDB = source => typeof source === 'string' ? source.replace(/^ironhaven_/, '').replace(/\.json$/, '') : null;
const safePath = path => typeof path === 'string' && path.length > 0 && !path.includes('\\') && !path.startsWith('/') && !/^[a-z]+:/i.test(path) && path.split('/').every(part => part && part !== '.' && part !== '..') && !/[?#%]/.test(path);
function freeze(value) { if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); } return value; }
// These historical/editorial fields never enter player-facing content or save data.
export function playerContent(value) {
  if (Array.isArray(value)) return value.map(playerContent);
  if (!object(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !['design_reference', 'source_sha256'].includes(key)).map(([key, child]) => [key, playerContent(child)]));
}

/** Validate all normalized data before exposing collection-scoped lookups. */
export function createContent(input, inputManifest, baseURL = new URL('../../content/ironhaven/', import.meta.url)) {
  check(object(input), 'databases must be an object');
  const index = new Map();
  const key = (database, collection, id) => `${database}/${collection}/${id}`;
  const listKey = (database, collection) => `${database}/${collection}`;
  const lists = new Map();
  function register(database, collection, rows) {
    check(Array.isArray(rows), `${database}.${collection} must be an array`);
    const ids = new Set();
    for (const row of rows) {
      check(object(row) && typeof row.id === 'string' && ID.test(row.id), `${database}.${collection} has an invalid ID`);
      check(!ids.has(row.id), `duplicate ID ${key(database, collection, row.id)}`); ids.add(row.id);
      index.set(key(database, collection, row.id), row);
    }
    lists.set(listKey(database, collection), rows);
  }
  function walk(value, path) {
    if (Array.isArray(value)) return value.forEach((child, i) => walk(child, `${path}[${i}]`));
    if (!object(value)) return;
    for (const [name, child] of Object.entries(value)) {
      check(!['__proto__', 'constructor', 'prototype'].includes(name), `unsafe key ${path}.${name}`);
      if (name.endsWith('_cents') && child !== null) check(Number.isSafeInteger(child) && child >= 0, `${path}.${name} must be nonnegative integer cents`);
      if (name === 'required_capabilities') check(Array.isArray(child) && child.every(c => typeof c === 'string' && c), `${path}.${name} must contain strings`);
      if (name === 'coordinates' && ('district' in value || 'borough' in value)) check(child === null || object(child) && Number.isFinite(child.x) && Number.isFinite(child.z), `${path}.coordinates must be null or a finite world point`);
      walk(child, `${path}.${name}`);
    }
  }
  for (const database of DATABASES) {
    const data = input[database];
    check(object(data) && typeof data.schema_version === 'string' && data.universe === 'UGN: Ironhaven', `${database} has invalid schema/universe`);
    walk(data, database);
    for (const [collection, rows] of Object.entries(data)) if (Array.isArray(rows) && rows.length && rows.every(row => object(row) && 'id' in row)) register(database, collection, rows);
  }
  const get = (database, collection, id) => index.get(key(database, collection, id)) ?? null;
  const list = (database, collection) => lists.get(listKey(database, collection)) ?? [];
  const ref = (database, collection, id) => { if (id !== null) check(typeof id === 'string' && get(database, collection, id), `unresolved reference ${key(database, collection, id)}`); };
  for (const [database, collection, count] of [['vehicles','manufacturers',30],['vehicles','vehicles',150],['brands','brands',100],['campaign','missions',100],['campaign','chapters',10],['characters','characters',75],['properties','properties',100],['economy','jobs',25],['radio','stations',15],['public_services','agencies',5],['phone','apps',20],['city','boroughs',5]]) check(list(database, collection).length === count, `unexpected ${database}.${collection} count`);
  register('brands', 'locations', input.brands.brands.flatMap(brand => brand.locations));
  register('brands', 'products', input.brands.brands.flatMap(brand => brand.products));
  register('city', 'districts', input.city.boroughs.flatMap(borough => borough.districts));
  check(list('brands','locations').length === 200 && list('city','districts').length === 30, 'location/district counts');
  const districts = new Set(input.city.boroughs.flatMap(b => b.districts.map(d => `${b.name}/${d.name}`)));
  function locations(value) { if (Array.isArray(value)) return value.forEach(locations); if (!object(value)) return; if ('borough' in value && 'district' in value) check(districts.has(`${value.borough}/${value.district}`), 'unknown borough/district'); Object.values(value).forEach(locations); }
  Object.values(input).forEach(locations);
  for (const vehicle of input.vehicles.vehicles) { ref('vehicles','manufacturers',vehicle.manufacturer_id); check(Number.isSafeInteger(vehicle.price_usd) && vehicle.price_cents === vehicle.price_usd * 100, `vehicle currency ${vehicle.id}`); for (const name of ['top_speed_kmh','curb_mass_kg','acceleration_0_100_s']) check(Number.isFinite(vehicle[name]) && vehicle[name] > 0, `vehicle units ${vehicle.id}.${name}`); }
  for (const mission of input.campaign.missions) {
    ref('characters','characters',mission.contact_id); ref('vehicles','vehicles',mission.vehicle_id); ref('campaign','chapters',mission.chapter_id);
    check(object(mission.location) && Array.isArray(mission.prerequisites) && Array.isArray(mission.objectives) && mission.objectives.length > 0 && typeof mission.title === 'string', `invalid mission ${mission.id}`);
    ref('brands','brands',mission.location.business_id); ref('brands','locations',mission.location.business_location_id);
    for (const prerequisite of mission.prerequisites) { ref('campaign','missions',prerequisite); check(prerequisite < mission.id, `cyclic mission prerequisite ${mission.id}`); }
    const objectives = new Set(); for (const objective of mission.objectives) { check(object(objective) && typeof objective.id === 'string' && !objectives.has(objective.id) && typeof objective.type === 'string' && typeof objective.description === 'string' && typeof objective.required === 'boolean', `invalid objective ${mission.id}`); objectives.add(objective.id); }
  }
  for (const chapter of input.campaign.chapters) { check(Array.isArray(chapter.mission_ids), 'chapter mission list'); for (const id of chapter.mission_ids) { ref('campaign','missions',id); check(get('campaign','missions',id).chapter_id === chapter.id, 'chapter membership'); } }
  for (const character of input.characters.characters) { ref('characters','organizations',character.affiliation_id); for (const relation of character.relationships) ref('characters','characters',relation.character_id); for (const mission of character.mission_ids) ref('campaign','missions',mission); }
  for (const property of input.properties.properties) { ref('campaign','missions',property.unlock.mission_id); ref('characters','characters',property.owner_character_id); ref('brands','brands',property.owner_business_id); ref('brands','brands',property.nearby_business_id); ref('brands','locations',property.nearby_business_location_id); }
  for (const job of input.economy.jobs) { check(['brand','organization'].includes(job.employer_type) && Array.isArray(job.objectives) && job.objectives.length > 0 && job.objectives.every(o => object(o) && typeof o.type === 'string' && typeof o.description === 'string'), `invalid job ${job.id}`); ref(job.employer_type === 'brand' ? 'brands' : 'characters',job.employer_type === 'brand' ? 'brands' : 'organizations',job.employer_id); ref('campaign','missions',job.unlock_mission_id); ref('vehicles','vehicles',job.vehicle_reference_id); ref('brands','locations',job.location_id); }
  for (const ad of input.radio.advertisements) { ref('brands','brands',ad.brand_id); ref('brands','products',ad.product_id); check(get('brands','brands',ad.brand_id).products.some(p => p.id === ad.product_id), 'advertisement product/brand mismatch'); }
  for (const station of input.radio.stations) { check(get('characters','characters',station.host_id) || get('radio','new_radio_hosts',station.host_id), 'unresolved radio host'); for (const id of station.ad_ids) ref('radio','advertisements',id); }
  for (const venue of input.radio.venues) { ref('properties','properties',venue.property_id); ref('radio','stations',venue.station_id); }
  for (const app of input.phone.apps) { check(Array.isArray(app.reference_ids) && typeof app.action === 'string' && typeof app.required_capability === 'string', `invalid phone app ${app.id}`); for (const id of app.reference_ids) ref(sourceDB(app.source),app.collection,id); }
  for (const agency of input.public_services.agencies) for (const id of agency.character_ids) ref('characters','characters',id);
  for (const collection of ['facilities','vehicles','transit_routes','dispatch','activities']) for (const row of input.public_services[collection]) ref('public_services','agencies',row.agency_id);
  for (const vehicle of input.public_services.vehicles) ref('vehicles','vehicles',vehicle.base_vehicle_id);
  for (const route of input.public_services.transit_routes) ref('public_services','vehicles',route.vehicle_id);
  for (const activity of input.public_services.activities) ref('economy','jobs',activity.existing_job_id);
  check(object(inputManifest) && Array.isArray(inputManifest.assets) && inputManifest.assets.length === 176, 'artwork registry count');
  const artIDs = new Set();
  for (const asset of inputManifest.assets) {
    check(object(asset) && safePath(asset.id) && !artIDs.has(asset.id), 'duplicate/invalid artwork ID'); artIDs.add(asset.id);
    if (asset.source) ref(sourceDB(asset.source),asset.collection,asset.reference_id);
    for (const extension of ['svg','png']) check(safePath(asset[extension]) && asset[extension].endsWith(`.${extension}`) && /^[a-f0-9]{64}$/.test(asset[`sha256_${extension}`]), `invalid artwork ${asset.id}.${extension}`);
    check(Number.isSafeInteger(asset.width) && asset.width > 0 && Number.isSafeInteger(asset.height) && asset.height > 0, 'invalid artwork dimensions');
  }
  if ('publication' in inputManifest) {
    check(object(inputManifest.publication) && typeof inputManifest.publication.allowed === 'boolean', 'invalid artwork publication metadata');
    if (inputManifest.publication.allowed) check(inputManifest.publication.scope === 'local-preview-only', 'artwork has no reviewed public redistribution license');
  }
  // Rebuild indexes over sanitized immutable rows, never the original input.
  const data = freeze(playerContent(input)), manifest = freeze(playerContent(inputManifest)); index.clear(); lists.clear();
  for (const database of DATABASES) for (const [collection, rows] of Object.entries(data[database])) if (Array.isArray(rows) && rows.length && rows.every(row => object(row) && 'id' in row)) register(database,collection,rows);
  register('brands','locations',freeze(data.brands.brands.flatMap(b => b.locations))); register('brands','products',freeze(data.brands.brands.flatMap(b => b.products))); register('city','districts',freeze(data.city.boroughs.flatMap(b => b.districts)));
  const base = new URL(baseURL, globalThis.location?.href ?? import.meta.url);
  const publication = freeze(manifest.publication ?? {allowed:false,scope:'unlicensed',author:null,reason:'Artwork redistribution terms have not been supplied.'});
  const artwork = Object.freeze({ assets: manifest.assets, publication,
    find(database, collection, referenceID) { return manifest.assets.find(asset => sourceDB(asset.source) === database && asset.collection === collection && asset.reference_id === referenceID) ?? null; },
    url(asset, format = 'svg') { check(['svg','png'].includes(format) && manifest.assets.includes(asset), 'unknown artwork request'); return new URL(`artwork/${asset[format]}`,base).href; }
  });
  return Object.freeze({ data, registry: Object.freeze({get,has:(database,collection,id) => get(database,collection,id) !== null,list,key}), artwork });
}

export async function loadContent(baseURL = new URL('../../content/ironhaven/', import.meta.url), {fetch: fetcher = globalThis.fetch} = {}) {
  const base = new URL(baseURL, globalThis.location?.href ?? import.meta.url);
  const read = async path => { const response = await fetcher(new URL(path,base)); if (!response.ok) throw new Error(`Ironhaven content request failed (${response.status}): ${path}`); return response.json(); };
  const entries = await Promise.all(DATABASES.map(async name => [name,await read(`data/${name}.json`)]));
  const manifest = await read('artwork/manifest.json');
  return createContent(Object.fromEntries(entries),manifest,base);
}

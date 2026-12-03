import { buildings, blocked } from '../original/city.mjs';

// Binding revision 1 assigns existing licensed modules to content roles. These
// positions are derived from the current city's actual footprints, not the
// intentionally null design coordinates. Graph nodes remain unbound.
const facade = (index, side, name, district) => {
  const b = buildings[index];
  if (!b) throw new Error(`Missing original city building ${index}`);
  const point = { x: b.x + side * (b.w / 2 + 1.2), y: .16, z: b.z };
  if (blocked(point.x, point.z, .6)) throw new Error(`Blocked content facade ${name}`);
  return Object.freeze({ ...point, name, district, buildingIndex: index,
    source: 'web/original/city.mjs:buildings', graphNodeId: null,
    role: 'existing exterior facade; no interior asset assigned' });
};
const apartment = facade(10, -1, 'Brickhaven Starter Flat entrance', 'Brickhaven');
const mealShop = facade(9, 1, 'Flame Regent · Brickhaven', 'Brickhaven');
const foodCounter = facade(6, -1, 'Bun Borough · Capital Square', 'Capital Square');

export const WORLD_BINDINGS = Object.freeze({
  version: 1,
  worldSource: 'original-city-source',
  district: { name: 'Brickhaven', borough: 'Westport' },
  locations: Object.freeze({
    apartment,
    mara: Object.freeze({ ...apartment, name: 'Mara Voss · outside the apartment',
      presentation: 'text conversation at entrance; character model unassigned' }),
    flameRegent: mealShop,
    bunBorough: foodCounter
  }),
  missionObjectives: Object.freeze({ 'm001-01': 'mara' }),
  jobs: Object.freeze({ 'job-01': Object.freeze({ location: 'bunBorough',
    // Three orders is interaction tuning for the supplied serve_order handler,
    // not a replacement for the canonical 12-minute paid shift.
    ordersRequired: 3 }) }),
  properties: Object.freeze({ 'brickhaven-starter-flat': 'apartment' }),
  businesses: Object.freeze({ 'flame-regent-brickhaven': 'flameRegent',
    'bun-borough-capital-square': 'bunBorough' }),
  characters: Object.freeze({ 'mara-voss': 'mara' }),
  vehicles: Object.freeze({ 'bravern-marshal': Object.freeze({ entityId: 'original-sedan',
    modelAsset: 'car.glb', licenseManifest: '../original/assets/manifest.json',
    presentation: 'Existing licensed generic sedan demonstrator; catalog-specific model and handling unassigned',
    useCatalogPhysics: false }) }),
  graph: null
});

export function bindingLocation(key) { return WORLD_BINDINGS.locations[key] ?? null; }

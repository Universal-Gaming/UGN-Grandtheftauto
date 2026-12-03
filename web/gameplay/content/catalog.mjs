// Original Port Meridian content. All currency values are integer minor units.
export const SETTINGS_DEFAULTS = Object.freeze({ hudScale: 1, hudVisible: true, minimapRotation: false, minimapZoom: 1, reducedMotion: false, subtitleSize: 1, subtitleBackground: true, colorMode: 'standard', masterVolume: .7, musicVolume: .5, effectsVolume: .7, dialogueVolume: .8, sensitivity: 1, controllerSensitivity: 1, deadZone: .18, invertX: false, invertY: false, textSize: 1, theme: 'night', ringtone: 'meridian', notificationVolume: .5 });
export const ITEMS = Object.freeze({
  water: { id: 'water', name: 'Spring water', category: 'food', description: 'Restore 25 stamina.', price: 250, stack: 10, weight: .5, use: { stamina: 25 } },
  meal: { id: 'meal', name: 'Harbor lunch', category: 'food', description: 'Restore 25 health.', price: 1200, stack: 5, weight: .6, use: { health: 25 } },
  medical: { id: 'medical', name: 'First aid pack', category: 'medical', description: 'Restore 60 health.', price: 2500, stack: 5, weight: .4, use: { health: 60 } },
  vest: { id: 'vest', name: 'Protective vest', category: 'equipment', description: 'Restore armor to 100.', price: 8000, stack: 1, weight: 3, use: { armor: 100 } },
  jacket: { id: 'jacket', name: 'Meridian jacket', category: 'clothing', description: 'Owned clothing; visual appearance requires renderer support.', price: 5500, stack: 1, weight: 1, equip: true },
  courier_pack: { id: 'courier_pack', name: 'Courier satchel', category: 'tool', description: 'A lightweight satchel for local deliveries.', price: 1500, stack: 1, weight: .5, equip: true },
  training_sidearm: { id: 'training_sidearm', name: 'Arc emitter', category: 'fictional weapon', description: 'Fictional combat item. Hit detection requires renderer integration.', price: 15000, stack: 1, weight: 1, equip: true, magazine: 8, reload: 1.5, interval: .4 },
  energy_cell: { id: 'energy_cell', name: 'Emitter cell', category: 'ammunition', description: 'One fictional energy round.', price: 100, stack: 100, weight: .01 }
});
export const LOCATIONS = Object.freeze([
  { id: 'welcome', name: 'Meridian Welcome Desk', category: 'contact', x: 0, y: 0, z: 0 },
  { id: 'market', name: 'Nightjar Market', category: 'shop', x: 5, y: 0, z: 0 },
  { id: 'atm', name: 'Meridian Mutual ATM', category: 'bank', x: -5, y: 0, z: 0 },
  { id: 'hospital', name: 'Northlight Clinic', category: 'hospital', x: 0, y: 0, z: -40 },
  { id: 'garage', name: 'Canal Street Garage', category: 'garage', x: 0, y: 0, z: 40 },
  { id: 'dispatch', name: 'Blue Finch Dispatch', category: 'job', x: 40, y: 0, z: 0 },
  { id: 'foundry', name: 'Foundry Corner', category: 'landmark', x: -40, y: 0, z: 0 },
  { id: 'harbor', name: 'Harbor Steps', category: 'landmark', x: 40, y: 0, z: 40 },
  { id: 'civic', name: 'Civic Walk', category: 'landmark', x: -40, y: 0, z: 40 },
  { id: 'north', name: 'Northlight Junction', category: 'landmark', x: -40, y: 0, z: -40 },
  { id: 'east', name: 'Eastline Crossing', category: 'landmark', x: 40, y: 0, z: -40 }
]);
const reach = (location, text) => ({ type: 'reach', location, radius: 4, text });
const interact = (location, text) => ({ type: 'interact', location, radius: 5, text });
const definitions = [
  ['arrival', 'A place to begin', 'Mara Vale', 'Welcome to Meridian. Meet me at the desk; there is honest work here.', [interact('welcome', 'Speak to Mara at the welcome desk')]],
  ['market_round', 'The corner shop', 'Mara Vale', 'Nightjar keeps this district fed. Introduce yourself.', [reach('market', 'Find Nightjar Market'), interact('market', 'Meet shopkeeper Ellis')]],
  ['clinic_route', 'A clear route', 'Ellis Ward', 'Learn the route to Northlight Clinic before you need it.', [reach('hospital', 'Walk to Northlight Clinic')]],
  ['garage_intro', 'Room for wheels', 'Inez Cole', 'Canal Street has room for your first car, once you earn one.', [reach('garage', 'Find Canal Street Garage'), interact('garage', 'Meet garage keeper Inez')]],
  ['dispatch_intro', 'Blue Finch', 'Rafi Wynn', 'Good couriers know the city on foot first. Come by dispatch.', [reach('dispatch', 'Reach Blue Finch Dispatch'), interact('dispatch', 'Speak to Rafi')]],
  ['first_delivery', 'A small favor', 'Rafi Wynn', 'Take this sealed letter to Ellis. No rush; find your bearings.', [interact('dispatch', 'Collect Ellis’s letter'), reach('market', 'Carry the letter to Nightjar'), interact('market', 'Hand the letter to Ellis')]],
  ['foundry_walk', 'Foundry stories', 'Ellis Ward', 'The old foundry corner has seen a lot. Go take a look.', [reach('foundry', 'Visit Foundry Corner')]],
  ['harbor_walk', 'Waterline', 'Mara Vale', 'The harbor steps are a quiet place to think.', [reach('harbor', 'Find Harbor Steps')]],
  ['civic_notice', 'Community notice', 'Mara Vale', 'Help us get the neighborhood notice to Civic Walk.', [interact('welcome', 'Collect the community notice'), reach('civic', 'Reach Civic Walk'), interact('civic', 'Post the community notice')]],
  ['north_round', 'Northlight', 'Inez Cole', 'Our northern junction is an easy landmark. Learn it.', [reach('north', 'Visit Northlight Junction')]],
  ['east_round', 'Crossing paths', 'Rafi Wynn', 'Eastline Crossing links our whole delivery route.', [reach('east', 'Reach Eastline Crossing')]],
  ['clinic_supplies', 'Clinic supplies', 'Ellis Ward', 'The clinic asked for these forms. A short walk helps everyone.', [interact('market', 'Collect clinic forms'), reach('hospital', 'Bring the forms to Northlight'), interact('hospital', 'Leave the forms at reception')]],
  ['garage_note', 'A note for Inez', 'Rafi Wynn', 'Inez needs the dispatch schedule before the next shift.', [interact('dispatch', 'Collect the garage schedule'), reach('garage', 'Take the schedule to Canal Street'), interact('garage', 'Give Inez the schedule')]],
  ['district_loop', 'Know your district', 'Mara Vale', 'Take the long way around. The streets will start to feel familiar.', [reach('foundry', 'Pass Foundry Corner'), reach('north', 'Pass Northlight Junction'), reach('east', 'Pass Eastline Crossing'), reach('harbor', 'Pass Harbor Steps')]],
  ['homeward', 'Part of Meridian', 'Mara Vale', 'You have made a good start. Come back and tell me about your day.', [reach('welcome', 'Return to the welcome desk'), interact('welcome', 'Finish your first day with Mara')]]
];
export const MISSIONS = Object.freeze(Object.fromEntries(definitions.map(([id, title, contact, dialogue, objectives], index) => [id, { id, title, contact, dialogue, objectives, reward: 5000 + index * 1000, experience: 40 + index * 5, prerequisites: index ? [definitions[index - 1][0]] : [], capabilities: ['position'], repeatable: false }])));
export const JOBS = Object.freeze({
  courier: { id: 'courier', title: 'Blue Finch courier', description: 'Collect a parcel at dispatch, then hand it to Nightjar Market.', reward: 3500, experience: 30, capabilities: ['position'], objectives: [interact('dispatch', 'Collect the parcel at Blue Finch'), reach('market', 'Carry the parcel to Nightjar Market'), interact('market', 'Deliver the parcel')] },
  food_delivery: { id: 'food_delivery', title: 'Nightjar lunch run', description: 'Take a lunch order to the clinic.', reward: 3000, experience: 25, capabilities: ['position'], objectives: [interact('market', 'Collect the lunch order'), reach('hospital', 'Reach Northlight Clinic'), interact('hospital', 'Deliver the lunch order')] },
  exploration: { id: 'exploration', title: 'District survey', description: 'Visit four district corners and return to dispatch.', reward: 6000, experience: 50, capabilities: ['position'], objectives: [reach('dispatch', 'Begin at Blue Finch'), reach('foundry', 'Survey Foundry Corner'), reach('north', 'Survey Northlight Junction'), reach('east', 'Survey Eastline Crossing'), reach('harbor', 'Survey Harbor Steps'), reach('dispatch', 'Return your survey to Blue Finch')] },
  taxi: { id: 'taxi', title: 'Taxi service', description: 'Requires passenger spawning, boarding, and transport integration.', reward: 0, capabilities: ['passengers', 'vehicleControl'], objectives: [] },
  recovery: { id: 'recovery', title: 'Vehicle recovery', description: 'Requires stable vehicle spawning and delivery integration.', reward: 0, capabilities: ['spawnEntity', 'vehicleControl'], objectives: [] },
  race: { id: 'race', title: 'Street circuit', description: 'Requires race checkpoints and vehicle control integration.', reward: 0, capabilities: ['race', 'vehicleControl'], objectives: [] }
});
export const PROPERTIES = Object.freeze({
  canal_studio: { id: 'canal_studio', name: 'Canal Street studio', type: 'safehouse', price: 75000, location: 'garage', description: 'A small first home; includes a save location.' },
  foundry_flat: { id: 'foundry_flat', name: 'Foundry loft', type: 'apartment', price: 240000, location: 'foundry', description: 'A generous loft near the foundry.' },
  canal_garage: { id: 'canal_garage', name: 'Canal Street garage lease', type: 'garage', price: 50000, location: 'garage', capacity: 4, description: 'Secure storage for four owned vehicles.' }
});
export const BUSINESSES = Object.freeze({
  blue_finch: { id: 'blue_finch', name: 'Blue Finch Delivery share', price: 125000, location: 'dispatch', income: 1500, interval: 300, description: 'Earn $15 every five minutes of active play.' },
  nightjar: { id: 'nightjar', name: 'Nightjar Market share', price: 180000, location: 'market', income: 2000, interval: 300, description: 'Earn $20 every five minutes of active play.' }
});
export const VEHICLES = Object.freeze({
  meridian_sedan: { id: 'meridian_sedan', name: 'Meridian Saloon', model: 'sedan', price: 90000, description: 'A practical district sedan. Physical retrieval needs renderer support.' },
  courier_van: { id: 'courier_van', name: 'Finch Panel Van', model: 'van', price: 150000, description: 'A sturdy delivery van. Physical retrieval needs renderer support.' }
});
export const locationById = id => LOCATIONS.find(location => location.id === id);

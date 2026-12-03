import { createEventBus } from './event-bus.mjs';
import { ITEMS, MISSIONS, JOBS, PROPERTIES, BUSINESSES, VEHICLES, SETTINGS_DEFAULTS, locationById } from '../content/catalog.mjs';

const copy = value => structuredClone(value);
const integer = n => Number.isSafeInteger(n) && n >= 0;
const definition = (catalog,id) => typeof id === 'string' && Object.hasOwn(catalog,id) ? catalog[id] : null;
const point = p => p && ['x', 'y', 'z'].every(k => Number.isFinite(p[k]) && Math.abs(p[k]) <= 1e6);
const good = value => ({ ok: true, value });
const bad = message => ({ ok: false, code: 'invalid', message });
const clamp = (n, max = 100) => Math.min(max, Math.max(0, n));
export const formatMoney = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
export function initialState() {
  return { schemaVersion: 2, cash: 25000, bank: 0, health: 100, armor: 0, stamina: 100, dead: false, paused: false,
    player: { position: { x: 0, y: 0, z: 0 }, heading: 0, movement: 'idle', experience: 0, level: 1, reputation: 0, skills: { driving: 0, endurance: 0, strength: 0, combat: 0, stealth: 0, business: 0 } },
    wanted: { level: 0, phase: 'clear', heat: 0, lastKnown: null, unseenSeconds: 0, visible: null }, police: [],
    inventory: [], equipped: null, ammo: 0, combat: { phase: 'ready', remaining: 0 },
    missions: { active: null, completed: [], rewards: [], jobRuns: 0 }, vehicles: [], properties: [], businesses: [],
    settings: { ...SETTINGS_DEFAULTS }, statistics: { playSeconds: 0, distance: 0, missions: 0, jobs: 0, income: 0, expenses: 0, deaths: 0 },
    ledger: [], receipts: [], messages: [{ id: 'welcome', sender: 'Mara Vale', text: 'Welcome to Port Meridian. Find me at the welcome desk to begin your first day.' }], sequence: 0 };
}
export function validateSettings(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new TypeError('Invalid settings.');
  const value = { ...SETTINGS_DEFAULTS };
  for (const [key, fallback] of Object.entries(value)) {
    if (!(key in source)) continue;
    const next = source[key];
    if (typeof next !== typeof fallback || typeof next === 'number' && !Number.isFinite(next)) throw new TypeError(`Invalid setting: ${key}`);
    if (typeof next === 'number') {
      const range = key === 'hudScale' || key === 'textSize' || key === 'subtitleSize' ? [.75, 1.5] : key === 'minimapZoom' ? [.4, 4] : key.includes('ensitivity') ? [.2, 3] : [0, 1];
      if (next < range[0] || next > range[1]) throw new TypeError(`Setting out of range: ${key}`);
    }
    if (typeof next === 'string' && !({ theme: ['night', 'violet'], colorMode: ['standard', 'highContrast'], ringtone: ['meridian', 'quiet'] }[key] ?? [fallback]).includes(next)) throw new TypeError(`Unknown setting: ${key}`);
    value[key] = next;
  }
  return value;
}
export function validateState(source) {
  if (!source || source.schemaVersion !== 2) throw new TypeError('Unsupported save schema; original data was retained.');
  const s = copy(source);
  if (!integer(s.cash) || !integer(s.bank) || !integer(s.sequence) || s.sequence > 1e12) throw new TypeError('Invalid balances or sequence.');
  for (const key of ['health', 'armor', 'stamina']) if (!Number.isFinite(s[key]) || s[key] < 0 || s[key] > 100) throw new TypeError(`Invalid ${key}.`);
  if (typeof s.dead !== 'boolean' || typeof s.paused !== 'boolean' || !point(s.player?.position) || !Number.isFinite(s.player.heading)) throw new TypeError('Invalid player.');
  for (const key of ['experience', 'level', 'reputation']) if (!integer(s.player[key])) throw new TypeError('Invalid progression.');
  if (!s.player.skills || Object.values(s.player.skills).some(n => !Number.isFinite(n) || n < 0)) throw new TypeError('Invalid skills.');
  if (!s.statistics || Object.values(s.statistics).some(n => !Number.isFinite(n) || n < 0 || n > Number.MAX_SAFE_INTEGER)) throw new TypeError('Invalid statistics.');
  if (!integer(s.wanted?.level) || s.wanted.level > 6 || !['clear','investigate','pursue','search','arrested'].includes(s.wanted.phase) || !Number.isFinite(s.wanted.heat) || s.wanted.heat < 0 || s.wanted.heat > 600 || !Number.isFinite(s.wanted.unseenSeconds) || s.wanted.unseenSeconds < 0 || ![true,false,null].includes(s.wanted.visible) || s.wanted.lastKnown !== null && !point(s.wanted.lastKnown)) throw new TypeError('Invalid wanted state.');
  for (const key of ['inventory','vehicles','properties','businesses','ledger','receipts','messages','police']) if (!Array.isArray(s[key]) || s[key].length > (key === 'receipts' ? 4096 : key === 'ledger' ? 200 : 256)) throw new TypeError(`Invalid ${key}.`);
  if (new Set(s.inventory.map(i => i.id)).size !== s.inventory.length || s.inventory.some(i => !definition(ITEMS,i.id) || !integer(i.quantity) || i.quantity < 1 || i.quantity > ITEMS[i.id].stack)) throw new TypeError('Invalid inventory.');
  if (s.equipped !== null && !s.inventory.some(i => i.id === s.equipped && ITEMS[i.id].equip) || !integer(s.ammo) || s.ammo > 100) throw new TypeError('Invalid equipment.');
  if (!s.combat || !['ready','cooldown','reloading'].includes(s.combat.phase) || !Number.isFinite(s.combat.remaining) || s.combat.remaining < 0) throw new TypeError('Invalid combat.');
  if (!s.missions || !Array.isArray(s.missions.completed) || !Array.isArray(s.missions.rewards) || !integer(s.missions.jobRuns) || s.missions.completed.some(id => !definition(MISSIONS,id)) || s.missions.completed.length > Object.keys(MISSIONS).length || s.missions.rewards.some(id => !definition(MISSIONS,id)) || new Set(s.missions.completed).size !== s.missions.completed.length || new Set(s.missions.rewards).size !== s.missions.rewards.length) throw new TypeError('Invalid mission history.');
  const active = s.missions.active;
  if (active) { const def = definition(active.kind === 'job' ? JOBS : MISSIONS,active.id); if (!def || !integer(active.stage) || active.stage >= def.objectives.length || !integer(active.run) || active.kind !== 'job' && active.kind !== 'mission' || active.kind === 'mission' && s.missions.completed.includes(active.id)) throw new TypeError('Invalid active mission.'); }
  if (new Set(s.receipts).size !== s.receipts.length || s.receipts.some(id => typeof id !== 'string' || id.length > 128)) throw new TypeError('Invalid transaction receipts.');
  if (s.properties.some(id => !definition(PROPERTIES,id)) || new Set(s.properties).size !== s.properties.length || s.businesses.some(b => !definition(BUSINESSES,b.id) || !integer(b.accrued) || !Number.isFinite(b.elapsed) || b.elapsed < 0 || b.elapsed >= BUSINESSES[b.id].interval) || new Set(s.businesses.map(b => b.id)).size !== s.businesses.length) throw new TypeError('Invalid ownership.');
  if (s.vehicles.some(v => !definition(VEHICLES,v.model) || typeof v.id !== 'string' || !['stored','active'].includes(v.status) || !Number.isFinite(v.condition) || v.condition < 0 || v.condition > 100 || !definition(PROPERTIES,v.garageId) || PROPERTIES[v.garageId].type !== 'garage' || !s.properties.includes(v.garageId)) || new Set(s.vehicles.map(v => v.id)).size !== s.vehicles.length) throw new TypeError('Invalid vehicles.');
  for (const id of s.properties) if (PROPERTIES[id].capacity && s.vehicles.filter(v => v.garageId === id).length > PROPERTIES[id].capacity) throw new TypeError('Garage over capacity.');
  // Entity handles are valid only for their live renderer session.
  for (const vehicle of s.vehicles) if (vehicle.status === 'active') { vehicle.status = 'stored'; vehicle.entityId = null; }
  if (s.ledger.some(t => !integer(t.amount) || typeof t.id !== 'string' || typeof t.description !== 'string' || !['income','expense','transfer'].includes(t.type)) || s.messages.some(m => typeof m.id !== 'string' || typeof m.sender !== 'string' || typeof m.text !== 'string' || m.text.length > 4000)) throw new TypeError('Invalid history.');
  s.settings = validateSettings(s.settings); s.paused = false; s.police = []; // Live entities are never restored from save data.
  return s;
}

export function createGame({ adapter, state: source } = {}) {
  const state = source ? validateState(source) : initialState();
  const events = createEventBus(); let disposed = false, policeTimer = 0;
  const has = name => adapter?.has(name) === true;
  const request = (name, payload) => adapter?.request(name, payload) ?? { ok: false, code: 'unavailable', message: `Renderer capability unavailable: ${name}` };
  const notify = (type, result) => { events.emit({ type, result, state }); return result; };
  const near = id => { const l = locationById(id); return l && Math.hypot(state.player.position.x - l.x, state.player.position.z - l.z) <= 6; };
  const receipt = id => typeof id === 'string' && id.length <= 128 && !state.receipts.includes(id) && state.receipts.length < 4096;
  function transact(amount, type, description, id, account = 'cash') {
    if (!integer(amount) || amount === 0 || !receipt(id) || !['cash','bank'].includes(account)) return bad('Invalid or duplicate transaction.');
    const next = state[account] + (type === 'expense' ? -amount : amount);
    const stat = type === 'expense' ? 'expenses' : 'income';
    if (!integer(next) || !integer(state.statistics[stat] + amount)) return bad('Insufficient funds or balance limit.');
    state[account] = next; state.receipts.push(id); state.statistics[stat] += amount;
    state.ledger.unshift({ id, amount, type, description, account }); state.ledger.length = Math.min(200, state.ledger.length);
    return good(amount);
  }
  const nextId = prefix => `${prefix}:${++state.sequence}`;
  function activeDefinition() { const active = state.missions.active; return active && (active.kind === 'job' ? JOBS : MISSIONS)[active.id]; }
  function advance() {
    const active = state.missions.active, def = activeDefinition(); if (!active || !def) return bad('No active mission.');
    if (active.stage + 1 < def.objectives.length) { active.stage++; return good('Objective complete'); }
    const id = active.kind === 'job' ? `job:${active.id}:${active.run}` : `mission:${active.id}`;
    if (active.kind === 'mission' && state.missions.rewards.includes(active.id)) return bad('Reward already collected.');
    const result = transact(def.reward, 'income', def.title, id); if (!result.ok) return result;
    state.player.experience += def.experience; state.player.level = 1 + Math.floor(state.player.experience / 250); state.player.reputation += 1;
    state.statistics[active.kind === 'job' ? 'jobs' : 'missions']++;
    if (active.kind === 'mission') { state.missions.completed.push(active.id); state.missions.rewards.push(active.id); }
    state.messages.unshift({ id, sender: def.contact ?? 'Blue Finch', text: `${def.title} complete. ${formatMoney(def.reward)} received.` }); state.messages.length = Math.min(100, state.messages.length);
    state.missions.active = null; return good(`${def.title} complete · ${formatMoney(def.reward)}`);
  }
  function start(id, kind) {
    const def = definition(kind === 'job' ? JOBS : MISSIONS,id);
    if (!def || !def.objectives.length || state.dead || state.missions.active) return bad('Activity unavailable or another activity is active.');
    if (def.capabilities.some(name => !has(name === 'position' ? 'snapshot' : name))) return { ok: false, code: 'unavailable', message: 'Required world capabilities unavailable.' };
    if (kind === 'mission' && (state.missions.completed.includes(id) || def.prerequisites.some(p => !state.missions.completed.includes(p)))) return bad('Mission completed or prerequisites not met.');
    state.missions.active = { id, kind, stage: 0, run: kind === 'job' ? ++state.missions.jobRuns : 0 }; return good(def.dialogue ?? def.description);
  }
  function action(type, p) {
    if (disposed) return bad('Gameplay has been disposed.');
    if (!p || typeof p !== 'object' || Array.isArray(p)) return bad('Invalid action payload.');
    if (type === 'settings.update') { if(!Object.hasOwn(SETTINGS_DEFAULTS,p.key))return {ok:false,code:'unavailable',message:'Unsupported setting.'};try { state.settings = validateSettings({ ...state.settings, [p.key]: p.value }); return good(state.settings); } catch (error) { return bad(error.message); } }
    if (type === 'settings.reset') { state.settings = { ...SETTINGS_DEFAULTS }; return good(state.settings); }
    if (type === 'game.pause') { if (typeof p.paused !== 'boolean') return bad('Invalid pause value.'); const result = request('pause', p); if (result.ok) state.paused = p.paused; return result; }
    if (type === 'mission.start' || type === 'job.start') return start(p.id, type.startsWith('job') ? 'job' : 'mission');
    if (type === 'mission.abandon' || type === 'job.abandon') { state.missions.active = null; return good(); }
    if (type === 'mission.retry') { const a = state.missions.active; if (!a) return bad('No active mission.'); a.stage = 0; return good(); }
    if (type === 'mission.interact') { const def = activeDefinition(), a = state.missions.active, objective = def?.objectives[a?.stage]; return objective?.type === 'interact' && near(objective.location) ? advance() : bad('Move closer to the objective to interact.'); }
    if (type.startsWith('economy.')) {
      if (!['economy.deposit','economy.withdraw','economy.credit','economy.spend'].includes(type)) return bad('Unknown economy action.');
      if (['economy.deposit','economy.withdraw'].includes(type)) {
        if (!near('atm')) return bad('Visit a Meridian Mutual ATM to transfer funds.');
        if (!integer(p.amount) || p.amount === 0) return bad('Enter a positive amount in cents.');
        const from = type.endsWith('deposit') ? 'cash' : 'bank', to = from === 'cash' ? 'bank' : 'cash', id = p.id ?? nextId('transfer');
        if (!receipt(id) || state[from] < p.amount || !integer(state[to] + p.amount)) return bad('Insufficient funds or duplicate transfer.');
        state[from] -= p.amount; state[to] += p.amount; state.receipts.push(id); state.ledger.unshift({ id, amount: p.amount, type: 'transfer', description: from === 'cash' ? 'ATM deposit' : 'ATM withdrawal', account: from }); state.ledger.length = Math.min(state.ledger.length, 200); return good(p.amount);
      }
      return transact(p.amount, type === 'economy.spend' ? 'expense' : 'income', String(p.description ?? 'Gameplay transaction').slice(0,160), p.id ?? nextId('transaction'));
    }
    if (type.startsWith('inventory.')) {
      const item = definition(ITEMS,p.id), entry = state.inventory.find(i => i.id === p.id), n = p.quantity ?? 1;
      if (!item || !integer(n) || n < 1) return bad('Invalid item or quantity.');
      if (type === 'inventory.buy') {
        if (!near('market')) return bad('Visit Nightjar Market to shop.');
        if ((entry?.quantity ?? 0) + n > item.stack || !entry && state.inventory.length >= 24) return bad('Inventory limit reached.');
        const result = transact(item.price * n, 'expense', item.name, p.requestId ?? nextId('purchase'));
        if (result.ok) { state.sequence++; if (entry) entry.quantity += n; else state.inventory.push({ id: item.id, quantity: n }); } return result;
      }
      if (!entry || entry.quantity < n) return bad('You do not have that quantity.');
      if (type === 'inventory.equip') {
        if (!item.equip) return bad('This item cannot be equipped.');
        if (item.category === 'clothing') { const r = request('animation', { kind: 'appearance', item: item.id }); if (!r.ok) return r; }
        state.equipped = p.id; return good(item.name);
      }
      if (type === 'inventory.use') { if (!item.use || state.dead) return bad('This item cannot be used now.'); for (const [key, amount] of Object.entries(item.use)) state[key] = clamp(state[key] + amount * n); }
      else if (type !== 'inventory.drop') return bad('Unknown inventory action.');
      entry.quantity -= n; if (!entry.quantity) { state.inventory = state.inventory.filter(i => i !== entry); if (state.equipped === p.id) state.equipped = null; } return good(item.name);
    }
    if (type === 'player.damage') {
      if (!Number.isFinite(p.amount) || p.amount < 0 || p.amount > 1e6) return bad('Invalid damage.');
      const absorbed = Math.min(state.armor, p.amount); state.armor -= absorbed; state.health = clamp(state.health - p.amount + absorbed);
      if (!state.health && !state.dead) { state.dead = true; state.statistics.deaths++; } return good(state.health);
    }
    if (type === 'player.heal') { if (state.dead || !Number.isFinite(p.amount) || p.amount < 0) return bad('Invalid healing.'); state.health = clamp(state.health + p.amount); return good(state.health); }
    if (type === 'player.respawn') {
      const hospital = locationById('hospital'), result = request('restorePlayer', { position: { x: hospital.x, y: 0, z: hospital.z }, heading: 0 });
      if (!result.ok) return result;
      const charge = Math.min(state.cash, 5000); if (charge) transact(charge, 'expense', 'Northlight hospital recovery', nextId('hospital'));
      state.health = 100; state.armor = 0; state.dead = false; resetWanted(); return good();
    }
    if (type === 'crime.report') {
      if (!Number.isFinite(p.severity) || p.severity <= 0 || p.severity > 6 || typeof p.witnessed !== 'boolean') return bad('Invalid crime report.');
      if (!p.witnessed) return good('No witnessed incident.');
      state.wanted.heat = clamp(state.wanted.heat + p.severity * 100, 600); state.wanted.level = Math.ceil(state.wanted.heat / 100); state.wanted.phase = 'investigate'; state.wanted.lastKnown = copy(state.player.position); state.wanted.unseenSeconds = 0; state.wanted.visible = null; return good(state.wanted.level);
    }
    if (type === 'wanted.observe') {
      if (typeof p.visible !== 'boolean') return bad('Invalid observation.');
      state.wanted.visible = p.visible;
      if (state.wanted.level && p.visible) { state.wanted.phase = 'pursue'; state.wanted.unseenSeconds = 0; state.wanted.lastKnown = copy(state.player.position); } return good();
    }
    if (type === 'wanted.clear') { resetWanted(); return good(); }
    if (type === 'property.buy' || type === 'business.buy') {
      const business = type === 'business.buy', def = definition(business ? BUSINESSES : PROPERTIES,p.id);
      if (!def || !near(def.location) || (business ? state.businesses.some(b => b.id === p.id) : state.properties.includes(p.id))) return bad('Listing unavailable, already owned, or too far away.');
      const result = transact(def.price, 'expense', def.name, p.requestId ?? `ownership:${p.id}`);
      if (result.ok) { if (business) state.businesses.push({ id: p.id, elapsed: 0, accrued: 0 }); else state.properties.push(p.id); } return result;
    }
    if (type === 'business.collect') {
      const b = state.businesses.find(b => b.id === p.id); if (!b || !near(BUSINESSES[p.id].location) || !b.accrued) return bad('No income available at this business.');
      const r = transact(b.accrued, 'income', BUSINESSES[p.id].name, nextId('business')); if (r.ok) b.accrued = 0; return r;
    }
    if (type === 'vehicle.buy') {
      const def = definition(VEHICLES,p.id), garageId = p.garageId ?? 'canal_garage', garage = definition(PROPERTIES,garageId);
      if (!def || !garage?.capacity || !state.properties.includes(garageId) || !near(garage.location) || state.vehicles.filter(v => v.garageId === garageId).length >= garage.capacity) return bad('Visit an owned garage with available space.');
      const result = transact(def.price, 'expense', def.name, p.requestId ?? nextId('vehicle-purchase'));
      if (result.ok) state.vehicles.push({ id: nextId('owned'), model: p.id, garageId, status: 'stored', condition: 100, color: '#365d73', entityId: null }); return result;
    }
    if (type.startsWith('vehicle.')) {
      const v = state.vehicles.find(v => v.id === p.id); if (!v || !near(PROPERTIES[v.garageId].location)) return bad('Visit this vehicle’s garage.');
      if (type === 'vehicle.retrieve') {
        if (v.status !== 'stored') return bad('Vehicle is already active.');
        const r = request('spawnEntity', { kind: 'ownedVehicle', model: VEHICLES[v.model].model, position: { ...state.player.position, x: state.player.position.x + 3 }, ownerId: v.id });
        if (!r.ok || typeof r.value?.id !== 'string') return r.ok ? bad('Renderer did not return a vehicle identifier.') : r;
        v.status = 'active'; v.entityId = r.value.id; return r;
      }
      if (type === 'vehicle.store') {
        if (v.status !== 'active') return bad('Vehicle is already stored.');
        const snapshot = adapter?.snapshot(); const current = snapshot?.value?.vehicle;
        if (!snapshot?.ok || current?.id !== v.entityId || Math.abs(current.speed) > .5) return bad('Stop this owned vehicle at its garage first.');
        const r = request('removeEntity', { id: v.entityId }); if (r.ok) { v.status = 'stored'; v.entityId = null; } return r;
      }
      if (type === 'vehicle.repair') { if (v.status !== 'stored' || v.condition >= 100) return bad('Store a damaged vehicle for repair.'); const r = transact(Math.ceil((100-v.condition)*100),'expense','Garage repair',p.requestId ?? nextId('repair')); if(r.ok) v.condition=100; return r; }
      if (type === 'vehicle.sell') { if (v.status !== 'stored') return bad('Store the vehicle before selling.'); const r=transact(Math.floor(VEHICLES[v.model].price*.6),'income','Vehicle sale',`sale:${v.id}`); if(r.ok) state.vehicles=state.vehicles.filter(item=>item!==v); return r; }
    }
    if (type === 'combat.fire') {
      const item = ITEMS[state.equipped]; if (!item?.magazine || state.combat.phase !== 'ready' || !state.ammo) return bad('Equip a loaded item before firing.');
      const r = request('damage', { amount: 15, source: state.equipped, origin: state.player.position, heading: state.player.heading });
      if (!r.ok) return r; state.ammo--; state.combat = { phase: 'cooldown', remaining: item.interval }; request('animation',{kind:'fire',item:state.equipped}); request('sound',{kind:'fire'}); return good();
    }
    if (type === 'combat.reload') { const item=ITEMS[state.equipped], cells=state.inventory.find(i=>i.id==='energy_cell'); if(!item?.magazine || !cells || state.combat.phase !== 'ready' || state.ammo>=item.magazine) return bad('Reload unavailable.'); state.combat={phase:'reloading',remaining:item.reload}; return good(); }
    return bad('Unknown gameplay action.');
  }
  function resetWanted() { for(const unit of state.police) request('removeEntity',{id:unit.id}); state.police=[]; state.wanted={level:0,phase:'clear',heat:0,lastKnown:null,unseenSeconds:0,visible:null}; }
  function tick(dt) {
    if (disposed || state.paused || !Number.isFinite(dt) || dt <= 0 || dt > 1) return;
    const snap=adapter?.snapshot();
    if(snap?.ok) {
      const p=snap.value.position, previous=state.player.position;
      if(point(p)) { const distance=Math.hypot(p.x-previous.x,p.z-previous.z); if(distance<50){state.statistics.distance+=distance; state.player.skills[snap.value.vehicle?'driving':'endurance']+=distance/100;} state.player.position=copy(p); }
      state.player.heading=snap.value.heading;
      state.player.movement=snap.value.vehicle?'driving':Math.hypot(snap.value.velocity?.x??0,snap.value.velocity?.z??0)>.1?'moving':'idle';
      if(Number.isFinite(snap.value.stamina)) state.stamina=clamp(snap.value.stamina);
      else state.stamina=clamp(state.stamina+dt*8);
    }
    state.statistics.playSeconds+=dt;
    const def=activeDefinition(), a=state.missions.active, objective=def?.objectives[a?.stage]; if(objective?.type==='reach' && near(objective.location)) notify('mission.progress',advance());
    for(const b of state.businesses) { const def=BUSINESSES[b.id]; b.elapsed+=dt; if(b.elapsed>=def.interval){ b.elapsed-=def.interval; b.accrued=Math.min(10000000,b.accrued+def.income); } }
    const wanted=state.wanted;
    if(wanted.level && wanted.visible===false) { wanted.unseenSeconds+=dt; if(wanted.unseenSeconds>=5) wanted.phase='search'; if(wanted.unseenSeconds>=10) { wanted.heat=Math.max(0,wanted.heat-dt*(8/(1+wanted.level*.3))); wanted.level=Math.ceil(wanted.heat/100); if(!wanted.level) resetWanted(); } }
    policeTimer+=dt;
    if(policeTimer>=1) {
      policeTimer=0;
      if(wanted.level && has('spawnEntity') && state.police.length<Math.min(6,wanted.level)) { const p=wanted.lastKnown, r=request('spawnEntity',{kind:'police',position:{x:p.x+30,y:p.y,z:p.z},role:wanted.level>=4?'specialist':'patrol'}); if(r.ok && typeof r.value?.id==='string') state.police.push({id:r.value.id,position:{x:p.x+30,y:p.y,z:p.z},phase:'investigate'}); }
      let known=false,visible=false;
      for(const unit of state.police) { const r=request('lineOfSight',{id:unit.id,from:unit.position,to:state.player.position}); if(r.ok && typeof r.value?.visible==='boolean') {known=true;visible ||= r.value.visible;} unit.phase=wanted.phase; if(wanted.lastKnown) request('moveEntity',{id:unit.id,position:wanted.lastKnown,behavior:unit.phase}); }
      if(known) action('wanted.observe',{visible});
    }
    if(state.combat.remaining>0) {state.combat.remaining=Math.max(0,state.combat.remaining-dt);if(!state.combat.remaining){if(state.combat.phase==='reloading'){const cells=state.inventory.find(i=>i.id==='energy_cell'),item=ITEMS[state.equipped];if(cells&&item?.magazine){const n=Math.min(cells.quantity,item.magazine-state.ammo);state.ammo+=n;cells.quantity-=n;if(!cells.quantity)state.inventory=state.inventory.filter(i=>i!==cells);}}state.combat.phase='ready';}}
  }
  return { state, act(type,payload={}) { let result; try{result=action(type,payload);}catch(error){result=bad(error.message);} return notify(type,result); }, tick, subscribe:events.subscribe, destroy(){disposed=true;for(const unit of state.police)request('removeEntity',{id:unit.id});for(const vehicle of state.vehicles)if(vehicle.status==='active'&&typeof vehicle.entityId==='string')request('removeEntity',{id:vehicle.entityId});events.clear();} };
}

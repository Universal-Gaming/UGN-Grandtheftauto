import { WORLD_BINDINGS, bindingLocation } from './world-bindings.mjs';

const clone = value => structuredClone(value);
const integer = value => Number.isSafeInteger(value) && value >= 0;
const point = value => value && ['x', 'y', 'z'].every(k => Number.isFinite(value[k]) && Math.abs(value[k]) < 1e6);
const good = value => ({ ok: true, value });
const bad = (message, code = 'invalid') => ({ ok: false, code, message });
const rows = (content, database, collection) => content.data[database]?.[collection] ?? [];
const lookup = (content, database, collection, id) => rows(content, database, collection).find(r => r.id === id);
const cents = amount => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount / 100);
export const IRONHAVEN_SAVE_VERSION = 1;

export function initialIronhavenState(content) {
  const policy = content.data.economy.policy;
  return { schemaVersion: IRONHAVEN_SAVE_VERSION, contentVersion: '1', cashCents: policy.starting_cash_cents,
    bankCents: policy.starting_bank_cents, position: { x: 0, y: 0, z: 0 }, heading: 0, paused: false,
    completedMissions: [], rewards: [], receipts: [], inventory: [], rental: null, active: null,
    jobRuns: 0, completedShifts: {}, sequence: 0, playedSeconds: 0, ledger: [], contacts: [],
    checkpoint: null, stationId: null, messages: [{ id: 'welcome', sender: 'Mara Voss',
      text: 'Meet me outside the Brickhaven Starter Flat. Your first mission is Last Stop.' }] };
}

export function validateIronhavenState(source, content) {
  if (!source || source.schemaVersion !== IRONHAVEN_SAVE_VERSION || source.contentVersion !== '1') throw new TypeError('Unsupported Ironhaven save version; original save retained.');
  const s = clone(source);
  if (![s.cashCents, s.bankCents, s.sequence, s.jobRuns].every(integer) || !point(s.position) || !Number.isFinite(s.heading) || typeof s.paused !== 'boolean' || !Number.isFinite(s.playedSeconds) || s.playedSeconds < 0) throw new TypeError('Invalid Ironhaven balances, position or clock.');
  for (const name of ['completedMissions', 'rewards', 'receipts', 'inventory', 'ledger', 'contacts', 'messages']) if (!Array.isArray(s[name]) || s[name].length > (name === 'receipts' ? 4096 : 512)) throw new TypeError(`Invalid Ironhaven ${name}.`);
  for (const name of ['completedMissions', 'rewards']) if (s[name].some(id => !lookup(content, 'campaign', 'missions', id)) || new Set(s[name]).size !== s[name].length) throw new TypeError('Invalid mission history.');
  if (s.rewards.some(id => !s.completedMissions.includes(id) || !s.receipts.includes(`mission:${id}`)) || s.completedMissions.some(id => !s.rewards.includes(id))) throw new TypeError('Mission reward history disagrees with receipts.');
  if (s.receipts.some(id => typeof id !== 'string' || id.length < 1 || id.length > 128) || new Set(s.receipts).size !== s.receipts.length) throw new TypeError('Invalid transaction receipts.');
  for (const item of s.inventory) {
    const brand = lookup(content, 'brands', 'brands', item.brandId);
    if (!brand?.products.some(p => p.id === item.productId) || !integer(item.quantity) || item.quantity < 1 || item.quantity > 99) throw new TypeError('Invalid purchased product.');
  }
  if (new Set(s.inventory.map(i => `${i.brandId}/${i.productId}`)).size !== s.inventory.length) throw new TypeError('Duplicate inventory stacks.');
  if (s.rental !== null && (s.rental.propertyId !== 'brickhaven-starter-flat' || s.rental.tenure !== 'starter_rental' || !s.completedMissions.includes('m001'))) throw new TypeError('Invalid starter rental.');
  if (s.contacts.some(id => !lookup(content, 'characters', 'characters', id)) || new Set(s.contacts).size !== s.contacts.length) throw new TypeError('Invalid contacts.');
  if (!s.completedShifts || typeof s.completedShifts !== 'object' || Array.isArray(s.completedShifts) || Object.entries(s.completedShifts).some(([id, count]) => !lookup(content, 'economy', 'jobs', id) || !integer(count))) throw new TypeError('Invalid shift history.');
  if (s.active) {
    const a = s.active, def = lookup(content, a.kind === 'mission' ? 'campaign' : 'economy', a.kind === 'mission' ? 'missions' : 'jobs', a.id);
    if (!def || !['mission', 'job'].includes(a.kind)) throw new TypeError('Invalid active activity.');
    if (a.kind === 'mission' && (a.id !== 'm001' || !integer(a.stage) || a.stage >= def.objectives.length || s.completedMissions.includes(a.id))) throw new TypeError('Invalid mission stage.');
    if (a.kind === 'job' && (a.id !== 'job-01' || !integer(a.run) || a.run < 1 || a.run > s.jobRuns || !Number.isFinite(a.elapsed) || a.elapsed < 0 || a.elapsed > def.shift_real_minutes * 60 || !integer(a.orders) || a.orders > 10000 || typeof a.prepared !== 'boolean' || typeof a.lastCommand !== 'string')) throw new TypeError('Invalid shift progress.');
  }
  if (s.checkpoint !== null && (!point(s.checkpoint) || s.rental === null)) throw new TypeError('Invalid checkpoint.');
  if (s.stationId !== null && !lookup(content, 'radio', 'stations', s.stationId)) throw new TypeError('Invalid radio station.');
  if (s.ledger.some(t => !integer(t.amountCents) || !integer(t.taxCents) || !['income', 'expense'].includes(t.type) || typeof t.id !== 'string' || !s.receipts.includes(t.id) || typeof t.description !== 'string')) throw new TypeError('Invalid transaction ledger.');
  if (s.messages.some(m => typeof m.id !== 'string' || typeof m.sender !== 'string' || typeof m.text !== 'string' || m.text.length > 4000)) throw new TypeError('Invalid messages.');
  s.paused = false;
  return s;
}

export function createIronhaven({ content, adapter, state: source } = {}) {
  if (!content?.data?.economy || adapter?.version !== 1) throw new TypeError('Validated content and renderer adapter v1 are required.');
  let state = source ? validateIronhavenState(source, content) : initialIronhavenState(content);
  const has = capability => adapter.has(capability) === true;
  const loc = key => bindingLocation(key);
  const near = key => { const p = loc(key); return p && Math.hypot(state.position.x - p.x, state.position.z - p.z) <= 4; };
  const definition = (database, collection, id) => lookup(content, database, collection, id);
  const message = (sender, text, id = `message:${++state.sequence}`) => { state.messages.unshift({ id, sender, text }); state.messages.length = Math.min(state.messages.length, 100); };

  function availability(database, collection, id) {
    const d = definition(database, collection, id);
    if (!d) return { available: false, reasons: ['Unknown scoped content ID.'] };
    const reasons = [];
    if (!has('snapshot')) reasons.push('Player snapshot capability unavailable.');
    if (database === 'campaign' && collection === 'missions') {
      for (const o of d.objectives) {
        if (!['reach', 'interact'].includes(o.type)) reasons.push(`Objective handler unavailable: ${o.type}.`);
        if (!WORLD_BINDINGS.missionObjectives[o.id]) reasons.push(`World target unbound: ${o.id}.`);
      }
      if (id === 'm002') reasons.push('Apartment interior and inspect-room interaction are unassigned.');
      if (d.vehicle_id && !WORLD_BINDINGS.vehicles[d.vehicle_id]) reasons.push('Required vehicle asset is unassigned.');
      if (d.prerequisites.some(p => !state.completedMissions.includes(p))) reasons.push('Complete prerequisite missions.');
      if (state.completedMissions.includes(id)) reasons.push('Mission already completed; reward retained once.');
    } else if (database === 'economy' && collection === 'jobs') {
      if (!WORLD_BINDINGS.jobs[id]) reasons.push('Job site and objective target are unbound.');
      for (const o of d.objectives) if (o.type !== 'serve_order') reasons.push(`Job handler unavailable: ${o.type}.`);
      if (d.unlock_mission_id && !state.completedMissions.includes(d.unlock_mission_id)) reasons.push(`Complete ${d.unlock_mission_id} first.`);
      if (d.required_capabilities.includes('specialized_vehicle_asset')) reasons.push('Specialized vehicle model unavailable.');
    } else if (database === 'properties' && collection === 'properties') {
      if (!WORLD_BINDINGS.properties[id]) reasons.push('Property world target is unbound.');
      if (id !== 'brickhaven-starter-flat') reasons.push('Ownership and interior operation unavailable.');
      if (d.unlock.mission_id && !state.completedMissions.includes(d.unlock.mission_id)) reasons.push(`Complete ${d.unlock.mission_id} first.`);
    } else if (database === 'characters' && collection === 'characters') {
      if (!WORLD_BINDINGS.characters[id]) reasons.push('Character conversation point is unbound.');
    } else if (database === 'brands' && collection === 'brands') {
      if (!d.locations.some(l => WORLD_BINDINGS.businesses[l.id])) reasons.push('Business storefront is unbound.');
    } else if (database === 'vehicles' && collection === 'vehicles') {
      if (!WORLD_BINDINGS.vehicles[id]) reasons.push('Catalog-specific model and live entity are unassigned.');
      else if (typeof adapter.interact !== 'function') reasons.push('Vehicle interaction adapter unavailable.');
    } else if (database === 'radio' && collection === 'stations') {
      reasons.push('No licensed music or voice recording is assigned; station information only.');
    } else if (database === 'public_services') {
      reasons.push('Service entities, facilities and dispatch handlers are unbound.');
      if (collection === 'transit_routes') reasons.push('Road or track graph is unbound; transit cannot run.');
    } else if (database === 'phone' && collection === 'apps') {
      // These app routes have real local panels/commands. Catalog browsing does
      // not imply voice calling, remote delivery, vehicle sales or GPS routing.
      const supported = new Set(['contacts', 'messages', 'maps', 'jobs', 'radio', 'news', 'shop', 'missions', 'wallet', 'settings']);
      if (!supported.has(id)) reasons.push(`Phone command unavailable: ${d.action}.`);
    }
    return { available: reasons.length === 0, reasons: [...new Set(reasons)],
      ...(database === 'vehicles' && WORLD_BINDINGS.vehicles[id] ? { note: WORLD_BINDINGS.vehicles[id].presentation } : {}) };
  }

  function transact(amount, type, description, id, taxCents = 0) {
    if (!integer(amount) || !integer(taxCents) || !['income', 'expense'].includes(type) || typeof id !== 'string' || id.length > 128 || !id || state.receipts.length >= 4096 || state.receipts.includes(id)) return bad('Invalid or duplicate transaction.');
    const next = state.cashCents + (type === 'expense' ? -amount : amount);
    if (!integer(next)) return bad('Insufficient funds or balance limit.');
    state.cashCents = next;
    state.receipts.push(id);
    state.ledger.unshift({ id, amountCents: amount, taxCents, type, description });
    state.ledger.length = Math.min(200, state.ledger.length);
    return good(amount);
  }
  function finishMission() {
    const active = state.active, def = definition('campaign', 'missions', active.id);
    if (state.completedMissions.includes(def.id)) return bad('Mission reward already received.');
    const paid = transact(def.reward_cents, 'income', def.title, `mission:${def.id}`);
    if (!paid.ok) return paid;
    state.completedMissions.push(def.id); state.rewards.push(def.id);
    if (def.id === 'm001') state.rental = { propertyId: 'brickhaven-starter-flat', tenure: 'starter_rental' };
    state.active = null;
    message(definition('characters', 'characters', def.contact_id).name,
      `${def.title} complete. ${cents(def.reward_cents)} received. Starter rental and Bun Borough shift available.`, `mission:${def.id}`);
    return good('Mission complete');
  }
  function advanceMission(interaction = false) {
    const a = state.active;
    if (a?.kind !== 'mission') return bad('No active mission.');
    const d = definition('campaign', 'missions', a.id), o = d.objectives[a.stage], target = WORLD_BINDINGS.missionObjectives[o.id];
    if (!near(target) || o.type === 'interact' && !interaction) return bad('Move to the marked objective.');
    if (a.stage + 1 < d.objectives.length) { a.stage++; return good(o.description); }
    return finishMission();
  }
  function command(type, p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return bad('Invalid command payload.');
    if (type === 'pause') {
      if (typeof p.paused !== 'boolean') return bad('Invalid pause value.');
      const result = adapter.request('pause', { paused: p.paused });
      if (result.ok) state.paused = p.paused;
      return result;
    }
    if (type === 'mission.start') {
      const def = definition('campaign', 'missions', p.id), gate = availability('campaign', 'missions', p.id);
      if (!gate.available) return bad(gate.reasons.join(' '), 'unavailable');
      if (state.active) return bad('Finish or abandon the current activity first.');
      state.active = { kind: 'mission', id: def.id, stage: 0 };
      for (const line of def.dialogue) message(line.speaker, line.text);
      return good(def.objectives[0].description);
    }
    if (type === 'mission.interact') return advanceMission(true);
    if (type === 'activity.abandon' || type === 'mission.abandon' || type === 'job.abandon') { state.active = null; return good('Activity abandoned; no reward paid.'); }
    if (type === 'contact.talk') {
      const target = WORLD_BINDINGS.characters[p.id], def = definition('characters', 'characters', p.id);
      if (!def || !target) return bad('Contact has no conversation binding.', 'unavailable');
      if (!near(target)) return bad('Meet this contact at the marked entrance.');
      if (!state.contacts.includes(p.id)) state.contacts.push(p.id);
      const mission = definition('campaign', 'missions', 'm001');
      for (const line of mission.dialogue) message(line.speaker, line.text);
      return good(mission.dialogue.map(l => `${l.speaker}: ${l.text}`).join('\n'));
    }
    if (type === 'home.enter') return bad('Apartment interior is unassigned. You can use the save checkpoint at the entrance.', 'unavailable');
    if (type === 'home.rest') {
      if (!state.rental || !near('apartment')) return bad('Unlock the starter rental and return to its entrance.');
      state.checkpoint = { x: loc('apartment').x, y: loc('apartment').y, z: loc('apartment').z };
      return good('Starter rental checkpoint set. Save to retain it on this device.');
    }
    if (type === 'job.start') {
      const gate = availability('economy', 'jobs', p.id), def = definition('economy', 'jobs', p.id), binding = WORLD_BINDINGS.jobs[p.id];
      if (!gate.available) return bad(gate.reasons.join(' '), 'unavailable');
      if (state.active) return bad('Finish or abandon the current activity first.');
      if (!near(binding.location)) return bad('Visit Bun Borough in Capital Square to accept this shift.');
      const run = state.jobRuns + 1;
      if (!integer(run)) return bad('Job run limit reached.');
      state.jobRuns = run;
      state.active = { kind: 'job', id: def.id, run, elapsed: 0, orders: 0, prepared: false, lastCommand: '' };
      return good(`Shift accepted: ${def.shift_real_minutes} active minutes. Prepare and serve at least ${binding.ordersRequired} orders.`);
    }
    if (type === 'job.prepare' || type === 'job.serve') {
      const a = state.active;
      if (a?.kind !== 'job' || !near(WORLD_BINDINGS.jobs[a.id].location)) return bad('Return to your active job counter.');
      if (state.paused) return bad('Resume gameplay to work the counter.');
      if (typeof p.requestId !== 'string' || !p.requestId || p.requestId.length > 128 || p.requestId === a.lastCommand) return bad('A unique counter command ID is required.');
      if (type === 'job.prepare') {
        if (a.prepared) return bad('Serve the prepared order first.');
        a.prepared = true; a.lastCommand = p.requestId; return good('Order prepared. Serve it at the counter.');
      }
      if (!a.prepared) return bad('Prepare an order before serving it.');
      a.orders++; a.prepared = false; a.lastCommand = p.requestId;
      return good(`Order served (${a.orders}/${WORLD_BINDINGS.jobs[a.id].ordersRequired} minimum).`);
    }
    if (type === 'job.claim') {
      const a = state.active;
      if (a?.kind !== 'job') return bad('No active shift.');
      const def = definition('economy', 'jobs', a.id), binding = WORLD_BINDINGS.jobs[a.id];
      if (!near(binding.location)) return bad('Return to your job counter to collect wages.');
      if (a.elapsed < def.shift_real_minutes * 60 || a.orders < binding.ordersRequired) return bad('Complete the full active shift and required orders before collecting wages.');
      const shifts = state.completedShifts[a.id] ?? 0;
      const tier = [...def.progression].sort((a, b) => b.completed_shifts - a.completed_shifts).find(t => shifts >= t.completed_shifts);
      const gross = Math.floor(def.base_reward_cents * tier.pay_multiplier_bps / 10000);
      const tax = Math.floor(gross * content.data.economy.policy.taxes.job_withholding_bps / 10000), net = gross - tax;
      const paid = transact(net, 'income', `${def.name} wages`, `job:${a.id}:${a.run}`, tax);
      if (!paid.ok) return paid;
      state.completedShifts[a.id] = shifts + 1;
      state.active = null;
      message(def.employer_name, `Shift complete. Gross ${cents(gross)}, withholding ${cents(tax)}, paid ${cents(net)}.`);
      return good(`Wages received: ${cents(net)}`);
    }
    if (type === 'purchase') {
      const brand = definition('brands', 'brands', p.brandId), product = brand?.products.find(v => v.id === p.productId);
      const target = brand?.locations.map(l => WORLD_BINDINGS.businesses[l.id]).find(Boolean);
      if (!product || !target) return bad('Product has no bound storefront.', 'unavailable');
      if (!near(target)) return bad('Visit the product storefront to purchase it.');
      const entry = state.inventory.find(i => i.brandId === p.brandId && i.productId === p.productId);
      if (entry?.quantity >= 99 || !entry && state.inventory.length >= 24) return bad('Inventory limit reached.');
      const id = p.requestId ?? `purchase:${++state.sequence}`;
      const paid = transact(product.price_cents, 'expense', product.name, id);
      if (!paid.ok) return paid;
      if (entry) entry.quantity++; else state.inventory.push({ brandId: brand.id, productId: product.id, quantity: 1 });
      return good(`${product.name} purchased for ${cents(product.price_cents)}.`);
    }
    if (type === 'vehicle.interact') {
      const snap = adapter.snapshot(); if (!snap.ok) return snap;
      if (!snap.value.vehicle && !(snap.value.nearbyVehicles ?? []).some(v => v.id === 'original-sedan' && Math.hypot(v.x - state.position.x, v.z - state.position.z) < 4.5)) return bad('Approach the existing sedan to enter it.');
      return adapter.interact?.() ?? bad('Vehicle interaction unavailable.', 'unavailable');
    }
    if (type === 'radio.select') {
      const station = definition('radio', 'stations', p.id);
      if (!station) return bad('Unknown radio station.');
      state.stationId = station.id;
      return good(`${station.name} selected for information. Music and voice recordings are unassigned.`);
    }
    if (type === 'phone.action') {
      const app = definition('phone', 'apps', p.id), gate = availability('phone', 'apps', p.id);
      return gate.available ? good({ appId: app.id, source: app.source, collection: app.collection }) : bad(gate.reasons.join(' '), 'unavailable');
    }
    return bad(`Unsupported Ironhaven command: ${type}`, 'unavailable');
  }

  function act(type, payload = {}) {
    const before = clone(state);
    try {
      const result = command(type, payload);
      if (!result.ok) state = before;
      return result;
    } catch (error) { state = before; return bad(error.message, 'integration-error'); }
  }
  function tick(dt) {
    if (!Number.isFinite(dt) || dt < 0 || dt > 1) return bad('Tick duration must be within one second.');
    const snapshot = adapter.snapshot();
    if (!snapshot.ok || !point(snapshot.value.position) || !Number.isFinite(snapshot.value.heading)) return bad('Valid renderer snapshot unavailable.', 'unavailable');
    state.position = clone(snapshot.value.position); state.heading = snapshot.value.heading;
    if (state.paused || snapshot.value.paused) return good();
    state.playedSeconds += dt;
    if (state.active?.kind === 'mission') {
      const def = definition('campaign', 'missions', state.active.id), objective = def.objectives[state.active.stage];
      if (objective.type === 'reach' && near(WORLD_BINDINGS.missionObjectives[objective.id])) return advanceMission();
    } else if (state.active?.kind === 'job') {
      const a = state.active, def = definition('economy', 'jobs', a.id);
      // No offline/paused accrual; leaving the workplace suspends paid time.
      if (near(WORLD_BINDINGS.jobs[a.id].location) && !snapshot.value.vehicle) a.elapsed = Math.min(def.shift_real_minutes * 60, a.elapsed + dt);
    }
    return good();
  }
  function guidance() {
    const a = state.active;
    if (a?.kind === 'mission') {
      const def = definition('campaign', 'missions', a.id), o = def.objectives[a.stage], target = loc(WORLD_BINDINGS.missionObjectives[o.id]);
      return { title: def.title, text: o.description, target, distance: Math.hypot(state.position.x - target.x, state.position.z - target.z) };
    }
    if (a?.kind === 'job') {
      const def = definition('economy', 'jobs', a.id), b = WORLD_BINDINGS.jobs[a.id], target = loc(b.location);
      return { title: def.name, text: `${Math.ceil(Math.max(0, def.shift_real_minutes * 60 - a.elapsed))}s remaining · ${a.orders}/${b.ordersRequired} orders · ${a.prepared ? 'Serve prepared order' : 'Prepare next order'}`, target, distance: Math.hypot(state.position.x - target.x, state.position.z - target.z) };
    }
    return { title: 'Brickhaven', text: state.completedMissions.includes('m001') ? 'Visit Flame Regent, use your rental checkpoint or accept a Bun Borough shift.' : 'Start Last Stop in your phone, then meet Mara outside the starter flat.', target: loc('apartment'), distance: Math.hypot(state.position.x - loc('apartment').x, state.position.z - loc('apartment').z) };
  }
  return { get state() { return state; }, content, bindings: WORLD_BINDINGS, act, tick, availability, guidance,
    serialize() {
      const snapshot = adapter.snapshot();
      if (!snapshot.ok) throw new TypeError('Cannot save without a valid renderer snapshot.');
      if (snapshot.value.vehicle) throw new TypeError('Stop and exit the vehicle before saving. Vehicle pose restoration is unavailable; the demonstrator resets at session start.');
      if (!point(snapshot.value.position) || !Number.isFinite(snapshot.value.heading)) throw new TypeError('Cannot save an invalid renderer position.');
      state.position = clone(snapshot.value.position); state.heading = snapshot.value.heading;
      return validateIronhavenState(state, content);
    } };
}

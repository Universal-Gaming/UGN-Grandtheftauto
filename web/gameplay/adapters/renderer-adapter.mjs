import { buildings as originalBuildings, blocked } from '../../original/city.mjs';

export const ADAPTER_VERSION = 1;
export const REQUESTS = Object.freeze(['pause', 'restorePlayer', 'spawnEntity', 'removeEntity', 'moveEntity', 'animation', 'sound', 'damage', 'waypoint', 'settings', 'controls', 'visibility', 'lineOfSight']);
const ok = value => ({ ok: true, value });
const unavailable = name => ({ ok: false, code: 'unavailable', message: `Renderer capability unavailable: ${name}` });
const invalid = message => ({ ok: false, code: 'invalid', message });
export const finitePoint = value => !!value && Number.isFinite(value.x) && Number.isFinite(value.z) && (value.y === undefined || Number.isFinite(value.y));
const point = value => ({ x: value.x, y: value.y ?? 0, z: value.z });
const clone = value => structuredClone(value);

// This is a read-only description of the original renderer's actual street
// layout, not a routing graph. A renderer-supplied world replaces it entirely.
export function originalWorld() {
  const extent = originalBuildings.length === 36 ? 118 : 96;
  const roads = [];
  for (let street = -80; street <= 80; street += 40) {
    roads.push({ id: `ns-${street}`, from: { x: street, z: -extent }, to: { x: street, z: extent }, width: originalBuildings.length === 36 ? 6 : 10 });
    roads.push({ id: `ew-${street}`, from: { x: -extent, z: street }, to: { x: extent, z: street }, width: originalBuildings.length === 36 ? 6 : 10 });
  }
  return { version: 1, source: 'original-city-source', bounds: { minX: -extent, minZ: -extent, maxX: extent, maxZ: extent }, roads, buildings: originalBuildings.map(building => ({ ...building })), markers: [], districts: [{ name: 'Foundry Quarter', x: 0, z: -40 }, { name: 'Harbor Residential', x: 0, z: 40 }], graph: null };
}

function validSnapshot(value) {
  return finitePoint(value?.position) && Number.isFinite(value.heading) && (!value.velocity || finitePoint(value.velocity)) && (value.vehicle == null || typeof value.vehicle.id === 'string' && Number.isFinite(value.vehicle.speed));
}

function validWorld(value) {
  return !!value && Array.isArray(value.roads) && value.roads.every(road => finitePoint(road.from) && finitePoint(road.to) && Number.isFinite(road.width) && road.width > 0) && Array.isArray(value.buildings) && value.buildings.every(building => finitePoint(building) && Number.isFinite(building.w) && building.w > 0 && Number.isFinite(building.d) && building.d > 0) && Array.isArray(value.markers) && value.markers.every(marker => finitePoint(marker));
}

function checkPayload(name, payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  if (name === 'pause' || name === 'visibility') return typeof (payload.paused ?? payload.value ?? payload.visible) === 'boolean';
  if (['restorePlayer', 'moveEntity', 'waypoint'].includes(name)) return finitePoint(payload.position ?? payload);
  if (name === 'spawnEntity') return typeof payload.kind === 'string' && finitePoint(payload.position);
  if (name === 'removeEntity') return typeof payload.id === 'string';
  if (name === 'lineOfSight') return finitePoint(payload.from) && finitePoint(payload.to);
  if (name === 'damage') return Number.isFinite(payload.amount) && payload.amount >= 0;
  if (name === 'settings') return !['__proto__', 'constructor', 'prototype'].some(key => Object.hasOwn(payload, key));
  return true;
}

export function createRendererAdapter(host, options = {}) {
  let previousPosition=null,previousTime=0,lastVelocity={x:0,y:0,z:0};
  const protocol = host?.gameplay;
  const integrated = protocol?.version === ADAPTER_VERSION;
  const advertised = integrated && protocol.capabilities && typeof protocol.capabilities === 'object' ? protocol.capabilities : {};
  const legacy = !!host?.state;
  const capabilities = Object.fromEntries(REQUESTS.map(name => [name, !!advertised[name] && (typeof protocol?.request === 'function' || typeof protocol?.[name] === 'function')]));
  Object.assign(capabilities, {
    snapshot: integrated ? advertised.snapshot === true && typeof protocol.snapshot === 'function' : legacy,
    world: integrated ? advertised.world === true && typeof protocol.world === 'function' : legacy,
    nearbyVehicles: integrated ? !!advertised.nearbyVehicles : Array.isArray(host?.traffic),
    nearbyNPCs: integrated ? !!advertised.nearbyNPCs : Array.isArray(host?.pedestrians),
    collision: integrated ? !!advertised.collision : legacy,
    jump: integrated ? !!advertised.jump : Number.isFinite(host?.state?.player?.vy),
    stamina: integrated ? !!advertised.stamina : Number.isFinite(host?.state?.stamina),
    pause: capabilities.pause || typeof host?.setPaused === 'function',
    settings: capabilities.settings || typeof host?.applySettings === 'function'
  });
  function invoke(fn, receiver, ...args) {
    try {
      const result = fn.call(receiver, ...args);
      if (result?.then) return { ok: false, code: 'async-unavailable', message: 'Adapter v1 requires synchronous acknowledged requests.' };
      if (!result || typeof result.ok !== 'boolean') return { ok: false, code: 'protocol', message: 'Renderer did not return an acknowledged adapter result.' };
      return result;
    } catch (error) { return { ok: false, code: 'integration-error', message: String(error?.message || error) }; }
  }
  return {
    version: ADAPTER_VERSION, capabilities: Object.freeze(capabilities),
    has(name) { return capabilities[name] === true; },
    snapshot() {
      if (!capabilities.snapshot) return unavailable('snapshot');
      if (integrated) {
        const result = invoke(protocol.snapshot, protocol);
        return result.ok && !validSnapshot(result.value) ? invalid('Renderer snapshot contains invalid coordinates or values.') : result.ok ? ok(clone(result.value)) : result;
      }
      const state = host.state, entity = state.driving ? state.car : state.player;
      if (!finitePoint(entity) || !Number.isFinite(entity.yaw ?? 0) || !Number.isFinite(state.speed ?? 0)) return invalid('Renderer player state is invalid.');
      const heading = entity.yaw ?? 0;
      const speed = state.driving ? state.speed : 0;
      const now=performance.now(),elapsed=(now-previousTime)/1000;
      if(!previousPosition||elapsed>=.015){lastVelocity=previousPosition&&elapsed<.5&&!state.paused?{x:(entity.x-previousPosition.x)/elapsed,y:0,z:(entity.z-previousPosition.z)/elapsed}:{x:0,y:0,z:0};previousPosition=point(entity);previousTime=now;}
      const nearbyVehicles = (host.traffic ?? []).filter(finitePoint).slice(0, 128).map((vehicle, index) => ({ id: String(vehicle.id ?? `traffic-${index}`), ...point(vehicle), speed: Number.isFinite(vehicle.speed) ? vehicle.speed : 0 }));
      if (finitePoint(state.car)) nearbyVehicles.unshift({ id: 'original-sedan', ...point(state.car), name: 'Meridian Sedan' });
      const nearbyNPCs = (host.pedestrians ?? []).filter(finitePoint).slice(0, 128).map((npc, index) => ({ id: String(npc.id ?? `pedestrian-${index}`), ...point(npc) }));
      const value = { position: point(entity), heading, velocity: state.driving?{x:Math.sin(heading)*speed,y:0,z:Math.cos(heading)*speed}:{...lastVelocity}, vehicle: state.driving ? { id: 'original-sedan', name: 'Meridian Sedan', speed: Math.abs(speed), gear: state.gear ?? (speed < 0 ? 'R' : speed === 0 ? 'N' : 'D'), condition: null, fuel: null, headlights: null, radio: null } : null, paused: state.paused === true, nearbyVehicles, nearbyNPCs, police: [] };
      if (Number.isFinite(state.stamina)) value.stamina = Math.max(0, Math.min(100, state.stamina));
      return ok(value);
    },
    world() {
      if (!capabilities.world) return unavailable('world');
      const result = integrated ? invoke(protocol.world, protocol) : ok(options.world ?? originalWorld());
      return result.ok && !validWorld(result.value) ? invalid('Renderer world geometry is invalid.') : result.ok ? ok(clone(result.value)) : result;
    },
    collision(position, radius = .6) {
      if (!finitePoint(position) || !Number.isFinite(radius) || radius < 0) return invalid('Invalid collision query.');
      if (integrated) return advertised.collision && typeof protocol.collision === 'function' ? invoke(protocol.collision, protocol, point(position), radius) : unavailable('collision');
      return legacy ? ok({ blocked: blocked(position.x, position.z, radius) }) : unavailable('collision');
    },
    request(name, payload = {}) {
      if (!REQUESTS.includes(name)) return unavailable(name);
      if (!capabilities[name]) return unavailable(name);
      if (!checkPayload(name, payload)) return invalid(`Invalid ${name} payload.`);
      if (integrated && advertised[name]) return typeof protocol[name] === 'function' ? invoke(protocol[name], protocol, clone(payload)) : invoke(protocol.request, protocol, name, clone(payload));
      try {
        if (name === 'pause') {
          const paused = payload.paused ?? payload.value;
          host.setPaused(paused);
          return host.state.paused === paused ? ok({ paused }) : { ok: false, code: 'unacknowledged', message: 'Renderer did not acknowledge the requested pause state.' };
        }
        if (name === 'settings') {
          const allowed = ['preset', 'weather', 'hour', 'distance', 'sensitivity', 'firstPerson', 'fpsLimit'];
          if (!Object.keys(payload).every(key => allowed.includes(key))) return unavailable('requested setting');
          const validSetting = (key,value) => key==='preset' ? ['low','medium','high','ultra'].includes(value) : key==='weather' ? ['clear','rain'].includes(value) : key==='firstPerson' ? typeof value==='boolean' : Number.isFinite(value) && value>=({hour:0,distance:2,sensitivity:.2,fpsLimit:15}[key]) && value<=({hour:24,distance:12,sensitivity:3,fpsLimit:144}[key]);
          if (!Object.entries(payload).every(([key,value]) => validSetting(key,value))) return invalid('Renderer setting is outside its supported range.');
          host.applySettings(clone(payload));
          return ok({ applied: Object.keys(payload) });
        }
      } catch (error) { return { ok: false, code: 'integration-error', message: String(error?.message || error) }; }
      return unavailable(name);
    }
  };
}

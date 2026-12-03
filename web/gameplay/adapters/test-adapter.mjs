import { ADAPTER_VERSION, finitePoint, REQUESTS } from './renderer-adapter.mjs';

export function testWorld() {
  return {
    version: 1, source: 'deterministic-test-fixture', bounds: { minX: -80, minZ: -80, maxX: 80, maxZ: 80 },
    roads: [{ id: 'a-b', from: { x: 0, z: 0 }, to: { x: 40, z: 0 }, width: 8 }, { id: 'b-c', from: { x: 40, z: 0 }, to: { x: 40, z: 40 }, width: 8 }, { id: 'a-d', from: { x: 0, z: 0 }, to: { x: 0, z: 40 }, width: 8 }, { id: 'd-c', from: { x: 0, z: 40 }, to: { x: 40, z: 40 }, width: 8 }],
    buildings: [{ x: 20, z: 20, w: 20, d: 20, h: 15 }], markers: [], districts: [{ name: 'Test District', x: 20, z: -20 }],
    graph: { nodes: [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 40, z: 0 }, { id: 'c', x: 40, z: 40 }, { id: 'd', x: 0, z: 40 }], edges: [{ id: 'ab', from: 'a', to: 'b', modes: ['vehicle', 'pedestrian'] }, { id: 'bc', from: 'b', to: 'c', modes: ['vehicle', 'pedestrian'] }, { id: 'ad', from: 'a', to: 'd', modes: ['pedestrian'] }, { id: 'dc', from: 'd', to: 'c', modes: ['pedestrian'] }] }
  };
}

// Test-only simulation data. This adapter is never a fallback for live gameplay.
export function createTestAdapter(options = {}) {
  const data = {
    position: { x: 0, y: 0, z: 0 }, heading: 0, velocity: { x: 0, y: 0, z: 0 }, vehicle: null, paused: false, nearbyVehicles: [], nearbyNPCs: [], police: [],
    ...structuredClone(options.snapshot ?? {})
  };
  const world = structuredClone(options.world ?? testWorld());
  const requests = [], entities = new Map();
  const capabilities = { snapshot: true, world: true, nearbyVehicles: true, nearbyNPCs: true, collision: true, ...Object.fromEntries(REQUESTS.map(name => [name, true])), ...options.capabilities };
  let nextEntity = 1;
  return {
    version: ADAPTER_VERSION, capabilities: Object.freeze(capabilities), requests, entities,
    has(name) { return capabilities[name] === true; },
    snapshot() { return { ok: true, value: structuredClone(data) }; },
    world() { return { ok: true, value: structuredClone(world) }; },
    collision(position) { return finitePoint(position) ? { ok: true, value: { blocked: false } } : { ok: false, code: 'invalid', message: 'Invalid collision point.' }; },
    setSnapshot(next) { Object.assign(data, structuredClone(next)); },
    request(name, payload = {}) {
      if (!capabilities[name]) return { ok: false, code: 'unavailable', message: `Test capability unavailable: ${name}` };
      requests.push({ name, payload: structuredClone(payload) });
      if (name === 'pause') data.paused = payload.paused ?? payload.value;
      if (name === 'restorePlayer') {
        const position = payload.position ?? payload;
        if (!finitePoint(position)) return { ok: false, code: 'invalid', message: 'Invalid restore point.' };
        data.position = { ...position, y: position.y ?? 0 };
        data.heading = payload.heading ?? data.heading;
      }
      if (name === 'spawnEntity') {
        const id = payload.id ?? `test-entity-${nextEntity++}`;
        entities.set(id, { ...structuredClone(payload), id });
        return { ok: true, value: { id } };
      }
      if (name === 'removeEntity') entities.delete(payload.id);
      if (name === 'moveEntity' && entities.has(payload.id)) entities.get(payload.id).position = structuredClone(payload.position);
      if (name === 'lineOfSight') return { ok: true, value: { visible: options.visible ?? false } };
      return { ok: true, value: name === 'pause' ? { paused: data.paused } : { acknowledged: true } };
    }
  };
}

// Metres, seconds and radians. Original Port Meridian street layout.
export const buildings = Array.from({ length: 16 }, (_, i) => ({
  x: (i % 4 - 2) * 40 + 20, z: (Math.floor(i / 4) - 2) * 40 + 20,
  w: 24, d: 24, h: 16 + (i * 7 % 12), district: i < 8 ? 'Foundry Quarter' : 'Harbor Residential'
}));
let geographicCollision = null;
export function configureWorldCollision(world = null) { geographicCollision = world; }
export const groundHeight = (x, z) => geographicCollision ? geographicCollision.groundHeight(x, z) : buildings.some(b => Math.abs(x - b.x) <= 15 && Math.abs(z - b.z) <= 15) ? .16 : 0;
export function blocked(x, z, r = .6) {
  if (geographicCollision) return geographicCollision.blocked(x, z, r);
  return !Number.isFinite(x + z) || Math.abs(x) > 96 - r || Math.abs(z) > 96 - r || buildings.some(b => Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r);
}
export function move(p, dx, dz, r) {
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .35));
  for (let i = 0; i < count; i++) {
    if (!blocked(p.x + dx / count, p.z, r)) p.x += dx / count;
    if (!blocked(p.x, p.z + dz / count, r)) p.z += dz / count;
  }
  return p;
}
export function toggle(s) {
  if (s.driving) {
    if (Math.abs(s.speed) > 2) return s;
    for (const d of [-2, 2, -3.5, 3.5]) {
      const x = s.car.x + d * Math.cos(s.car.yaw), z = s.car.z - d * Math.sin(s.car.yaw);
      if (!blocked(x, z)) { s.player = { x, z, yaw: s.car.yaw, y: 0, vy: 0 }; s.driving = false; s.speed = 0; break; }
    }
  } else if (Math.hypot(s.player.x - s.car.x, s.player.z - s.car.z) < 4.5) s.driving = true;
  return s;
}
export function step(s, keys, dt, wet = false) {
  dt = Math.min(.05, Math.max(0, dt));
  const forward = Number(keys.has('w')) - Number(keys.has('s'));
  const turn = Number(keys.has('a')) - Number(keys.has('d'));
  if (s.driving) {
    const braking = forward && Math.sign(forward) !== Math.sign(s.speed) && Math.abs(s.speed) > .4;
    s.speed += forward * (braking ? 18 : forward > 0 ? 8.5 : 5) * dt;
    s.speed = Math.max(-7, Math.min(32, s.speed));
    s.speed *= Math.exp(-dt * (keys.has(' ') ? (wet ? 4.5 : 7) : !forward ? .65 : .045));
    const steering = turn * .5 / (1 + Math.abs(s.speed) / 16);
    s.steer = (s.steer || 0) + (steering - (s.steer || 0)) * (1 - Math.exp(-dt * 7));
    s.car.yaw += Math.tan(s.steer) * s.speed * dt * (wet ? .7 : 1) / 2.8;
    const x = s.car.x, z = s.car.z;
    move(s.car, Math.sin(s.car.yaw) * s.speed * dt, Math.cos(s.car.yaw) * s.speed * dt, 2.35);
    if (Math.hypot(s.car.x - x, s.car.z - z) < Math.abs(s.speed * dt) * .45) s.speed *= -.12;
    s.gear = Math.abs(s.speed) < .3 ? 'N' : s.speed < 0 ? 'R' : Math.min(5, 1 + Math.floor(s.speed / 7));
  } else {
    const norm = Math.hypot(forward, turn) || 1;
    const sprint = keys.has('shift') && s.stamina > 1 && (forward || turn);
    const speed = keys.has('control') ? 1 : sprint ? 6 : keys.has('alt') ? 1.4 : 3.2;
    const dx = (Math.sin(s.orbit) * forward + Math.cos(s.orbit) * turn) / norm;
    const dz = (Math.cos(s.orbit) * forward - Math.sin(s.orbit) * turn) / norm;
    move(s.player, dx * speed * dt, dz * speed * dt, .4);
    if (forward || turn) s.player.yaw = Math.atan2(dx, dz);
    s.stamina = Math.max(0, Math.min(100, s.stamina + (sprint ? -16 : 10) * dt));
    s.player.y ??= 0; s.player.vy ??= 0;
    if (keys.has(' ') && s.player.y === 0) { s.player.vy = 5; keys.delete(' '); }
    s.player.vy -= 14 * dt;
    s.player.y = Math.max(0, s.player.y + s.player.vy * dt);
    if (!s.player.y) s.player.vy = 0;
  }
}

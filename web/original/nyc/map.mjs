import { projectedToWorld } from './coordinates.mjs';
import { pointInPolygon } from './navigation.mjs';

export function createBoroughMap(data, origin) {
  const boroughs = data.features.map(feature => {
    const geometry = feature.projectedGeometry;
    const polygons = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map(polygon => polygon.map(ring => ring.map(([easting, northing]) => projectedToWorld({ easting, northing }, origin))));
    const points = polygons.flat(2), xs = points.map(p => p.x), zs = points.map(p => p.z);
    return { name: feature.properties.boroname, code: Number(feature.properties.borocode), polygons, bounds: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
  });
  const boundaryCells = new Set(), landCells = new Map(), cellSize = 32;
  for (const borough of boroughs) for (const polygon of borough.polygons) for (const ring of polygon) for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    for (let x = Math.floor(Math.min(a.x, b.x) / cellSize); x <= Math.floor(Math.max(a.x, b.x) / cellSize); x++) for (let z = Math.floor(Math.min(a.z, b.z) / cellSize); z <= Math.floor(Math.max(a.z, b.z) / cellSize); z++) boundaryCells.add(`${x}_${z}`);
  }
  const contains = p => {
    const key = `${Math.floor(p.x / cellSize)}_${Math.floor(p.z / cellSize)}`;
    if (!boundaryCells.has(key) && landCells.has(key)) return landCells.get(key);
    const result = boroughs.some(b => p.x >= b.bounds[0] && p.x <= b.bounds[2] && p.z >= b.bounds[1] && p.z <= b.bounds[3] && b.polygons.some(polygon => pointInPolygon(p, polygon)));
    if (!boundaryCells.has(key)) landCells.set(key, result);
    return result;
  };
  return { boroughs, contains };
}

export function drawNYCMap(ctx, settings, world) {
  const { player, car, expanded = false, waypoint, route } = settings;
  const width = ctx.canvas.width, height = ctx.canvas.height;
  const p = settings.driving ? car : player;
  const bounds = expanded ? world.manifest.worldBounds : [p.x - width / 1.2, p.z - height / 1.2, p.x + width / 1.2, p.z + height / 1.2];
  const scale = Math.min((width - 24) / (bounds[2] - bounds[0]), (height - 24) / (bounds[3] - bounds[1]));
  const centerX = (bounds[0] + bounds[2]) / 2, centerZ = (bounds[1] + bounds[3]) / 2;
  const point = q => [width / 2 + (q.x - centerX) * scale, height / 2 + (q.z - centerZ) * scale];
  ctx.save(); ctx.clearRect(0, 0, width, height); ctx.fillStyle = '#10232e'; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#30433f'; ctx.strokeStyle = '#61796e'; ctx.lineWidth = 1;
  for (const borough of world.boroughMap.boroughs) {
    const b = borough.bounds;
    if (b[0] > bounds[2] || b[2] < bounds[0] || b[1] > bounds[3] || b[3] < bounds[1]) continue;
    ctx.beginPath();
    for (const polygon of borough.polygons) for (const ring of polygon) {
      ring.forEach((q, i) => { const [x, z] = point(q); i ? ctx.lineTo(x, z) : ctx.moveTo(x, z); }); ctx.closePath();
    }
    ctx.fill('evenodd'); ctx.stroke();
  }
  ctx.strokeStyle = '#c4b994'; ctx.lineWidth = expanded ? .8 : 2;
  for (const road of world.loadedRoads) {
    if (!road.drivable) continue;
    ctx.beginPath(); road.points.forEach((q, i) => { const [x, z] = point(q); i ? ctx.lineTo(x, z) : ctx.moveTo(x, z); }); ctx.stroke();
  }
  const selection = world.manifest.selection.bounds, a = point({ x: selection[0], z: selection[1] }), b = point({ x: selection[2], z: selection[3] });
  if (expanded) { ctx.strokeStyle = '#71e7c0'; ctx.lineWidth = 1.5; ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
  if (route?.length) { ctx.strokeStyle = '#70f0bd'; ctx.lineWidth = 3; ctx.beginPath(); route.forEach((q, i) => { const [x, z] = point(q); i ? ctx.lineTo(x, z) : ctx.moveTo(x, z); }); ctx.stroke(); }
  if (waypoint && Number.isFinite(waypoint.x)) { const [x, z] = point(waypoint); ctx.strokeStyle = '#ffcf73'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, z, 6, 0, Math.PI * 2); ctx.stroke(); }
  const [x, z] = point(p); ctx.save(); ctx.translate(x, z); ctx.rotate(-(p.yaw ?? 0)); ctx.fillStyle = '#8affd0'; ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(-5, -5); ctx.lineTo(5, -5); ctx.closePath(); ctx.fill(); ctx.restore();
  if (expanded) {
    ctx.fillStyle = '#d9ece3'; ctx.font = '11px system-ui'; ctx.textAlign = 'center';
    for (const borough of world.boroughMap.boroughs) { const [x, z] = point({ x: (borough.bounds[0] + borough.bounds[2]) / 2, z: (borough.bounds[1] + borough.bounds[3]) / 2 }); ctx.fillText(borough.name, x, z); }
    ctx.textAlign = 'left'; ctx.fillStyle = '#a9cabc'; ctx.fillText('Five borough boundaries', 12, height - 26); ctx.fillText('Highlight: generated tiles only', 12, height - 12);
  }
  ctx.restore();
}

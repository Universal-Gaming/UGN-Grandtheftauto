import assert from 'node:assert/strict';
import { wgs84ToUtm18 } from '../../web/original/nyc/coordinates.mjs';

export const round = (value, precision = 3) => Math.round(value * 10 ** precision) / 10 ** precision;
export const projectPoint = point => { const p = wgs84ToUtm18(point[0], point[1]); return [round(p.easting), round(p.northing)]; };
export function ringArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return area / 2;
}
export function polygonArea(rings) { return Math.abs(ringArea(rings[0])) - rings.slice(1).reduce((area, ring) => area + Math.abs(ringArea(ring)), 0); }
export function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export function pointInPolygon(point, rings) { return pointInRing(point, rings[0]) && !rings.slice(1).some(ring => pointInRing(point, ring)); }
export function bounds(points) {
  return points.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
}
export function validateRing(ring, name) {
  assert(Array.isArray(ring) && ring.length >= 4, `Invalid polygon ring: ${name}`);
  for (const point of ring) assert(point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]) && point[0] >= -180 && point[0] <= 180 && point[1] >= -90 && point[1] <= 90, `Invalid WGS84 point: ${name}`);
  assert(ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1], `Unclosed source ring: ${name}`);
  assert(Math.abs(ringArea(ring)) > 0, `Degenerate source polygon: ${name}`);
}
export function clipRingToRectangle(ring, rectangle) {
  let output = ring.slice(0, -1);
  const boundaries = [
    { inside: p => p[0] >= rectangle[0], intersect: (a, b) => [rectangle[0], a[1] + (b[1] - a[1]) * (rectangle[0] - a[0]) / (b[0] - a[0])] },
    { inside: p => p[0] <= rectangle[2], intersect: (a, b) => [rectangle[2], a[1] + (b[1] - a[1]) * (rectangle[2] - a[0]) / (b[0] - a[0])] },
    { inside: p => p[1] >= rectangle[1], intersect: (a, b) => [a[0] + (b[0] - a[0]) * (rectangle[1] - a[1]) / (b[1] - a[1]), rectangle[1]] },
    { inside: p => p[1] <= rectangle[3], intersect: (a, b) => [a[0] + (b[0] - a[0]) * (rectangle[3] - a[1]) / (b[1] - a[1]), rectangle[3]] }
  ];
  for (const edge of boundaries) {
    const input = output; output = [];
    if (!input.length) break;
    let previous = input.at(-1);
    for (const current of input) {
      const a = edge.inside(previous), b = edge.inside(current);
      if (b) { if (!a) output.push(edge.intersect(previous, current)); output.push(current); }
      else if (a) output.push(edge.intersect(previous, current));
      previous = current;
    }
  }
  if (output.length < 3) return [];
  return [...output, output[0]];
}
export function clippedPolygonArea(rings, rectangle) {
  return Math.max(0, Math.abs(ringArea(clipRingToRectangle(rings[0], rectangle))) - rings.slice(1).reduce((a, ring) => a + Math.abs(ringArea(clipRingToRectangle(ring, rectangle))), 0));
}

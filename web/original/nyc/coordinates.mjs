// WGS 84 / UTM zone 18N (EPSG:32618). Distances are projected grid metres;
// source coordinates remain doubles and are never passed raw to Float32 meshes.
// Projection constants follow the EPSG definition. The sixth-order transverse
// Mercator series is independently checked against ArcGIS GeometryServer for NYC.
const a = 6378137;
const f = 1 / 298.257223563;
const e2 = f * (2 - f);
const ep2 = e2 / (1 - e2);
const k0 = .9996;
const radians = Math.PI / 180;
const centralMeridian = -75 * radians;
export const metersPerUsSurveyFoot = 1200 / 3937;
export const metersPerInternationalFoot = .3048;
export const projectionDefinition = Object.freeze({ authority: 'EPSG:32618', datum: 'WGS84', units: 'metres', zone: 18, centralMeridian: -75, scaleFactor: k0 });

function finite(...values) { if (!values.every(Number.isFinite)) throw new TypeError('Coordinates must be finite numbers.'); }

export function wgs84ToUtm18(longitude, latitude) {
  finite(longitude, latitude);
  if (longitude < -78 || longitude > -72 || latitude < 0 || latitude > 84) throw new RangeError('Coordinate is outside UTM zone 18N.');
  const phi = latitude * radians, lambda = longitude * radians;
  const sin = Math.sin(phi), cos = Math.cos(phi), tan = Math.tan(phi);
  const n = a / Math.sqrt(1 - e2 * sin * sin), t = tan * tan, c = ep2 * cos * cos, A = cos * (lambda - centralMeridian);
  const m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi)
    - 35 * e2 ** 3 / 3072 * Math.sin(6 * phi));
  return {
    easting: 500000 + k0 * n * (A + (1 - t + c) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * ep2) * A ** 5 / 120),
    northing: k0 * (m + n * tan * (A * A / 2 + (5 - t + 9 * c + 4 * c * c) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * c - 330 * ep2) * A ** 6 / 720))
  };
}

export function utm18ToWgs84(easting, northing) {
  finite(easting, northing);
  if (easting < 100000 || easting > 900000 || northing < 0 || northing > 10000000) throw new RangeError('Projected coordinate is outside UTM zone 18N.');
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const m = northing / k0;
  const mu = m / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
    + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + 151 * e1 ** 3 / 96 * Math.sin(6 * mu) + 1097 * e1 ** 4 / 512 * Math.sin(8 * mu);
  const sin = Math.sin(phi1), cos = Math.cos(phi1), tan = Math.tan(phi1);
  const n1 = a / Math.sqrt(1 - e2 * sin * sin), r1 = a * (1 - e2) / (1 - e2 * sin * sin) ** 1.5;
  const t1 = tan * tan, c1 = ep2 * cos * cos, d = (easting - 500000) / (n1 * k0);
  const latitude = phi1 - n1 * tan / r1 * (d * d / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4 / 24
    + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d ** 6 / 720);
  const longitude = centralMeridian + (d - (1 + 2 * t1 + c1) * d ** 3 / 6
    + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d ** 5 / 120) / cos;
  return { longitude: longitude / radians, latitude: latitude / radians };
}

export function projectedToWorld(point, origin) {
  finite(point.easting, point.northing, origin.easting, origin.northing);
  return { x: point.easting - origin.easting, y: (point.elevation ?? 0) - (origin.elevation ?? 0), z: origin.northing - point.northing };
}

export function worldToProjected(point, origin) {
  finite(point.x, point.z, origin.easting, origin.northing);
  return { easting: point.x + origin.easting, northing: origin.northing - point.z, elevation: (point.y ?? 0) + (origin.elevation ?? 0) };
}

export function geographicToWorld(longitude, latitude, origin, elevation = origin.elevation ?? 0) {
  return projectedToWorld({ ...wgs84ToUtm18(longitude, latitude), elevation }, origin);
}

export function worldToGeographic(point, origin) {
  const projected = worldToProjected(point, origin);
  return { ...utm18ToWgs84(projected.easting, projected.northing), elevation: projected.elevation };
}

export class FloatingOrigin {
  constructor({ tileSize = 256, threshold = 512 } = {}) {
    if (!(tileSize > 0 && threshold >= tileSize)) throw new RangeError('Invalid floating-origin settings.');
    this.tileSize = tileSize; this.threshold = threshold; this.offset = { x: 0, y: 0, z: 0 }; this.rebases = 0;
  }
  update(position) {
    finite(position.x, position.z);
    if (Math.hypot(position.x - this.offset.x, position.z - this.offset.z) <= this.threshold) return null;
    const previous = this.offset;
    this.offset = { x: Math.round(position.x / this.tileSize) * this.tileSize, y: 0, z: Math.round(position.z / this.tileSize) * this.tileSize };
    this.rebases++;
    return { previous: { ...previous }, current: { ...this.offset }, delta: { x: previous.x - this.offset.x, y: 0, z: previous.z - this.offset.z } };
  }
  toRender(position) { return { x: position.x - this.offset.x, y: (position.y ?? 0) - this.offset.y, z: position.z - this.offset.z }; }
  fromRender(position) { return { x: position.x + this.offset.x, y: (position.y ?? 0) + this.offset.y, z: position.z + this.offset.z }; }
}

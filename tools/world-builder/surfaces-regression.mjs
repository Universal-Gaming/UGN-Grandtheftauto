import assert from 'node:assert/strict';
import { round } from './geometry.mjs';
import { digest, serial, triangleArea, sanitizeDerivedMesh, triangulateSurfaceCells } from './surfaces-lib.mjs';

// Captured from the full 2022 NYC Sidewalk import, not a fabricated street.
// Canonical original feature SHA256 remains unchanged by triangulation/repair.
const sourceId = '52n9-sdep:row-kunb~pdj4-sjna:0';
const sourceFeatureSha256 = '3cb2d3cdc2c00a1ed6112cb4f4faa9be1b00eedeffa2f1e61751db0c46641f65';
const originalTriangle = Object.freeze([
  Object.freeze([594403.2132499999, 4525824]),
  Object.freeze([594401.45, 4525816.947]),
  Object.freeze([594402.095, 4525819.527])
]);
const before = digest(serial(originalTriangle));
const serializedTriangle = originalTriangle.map(point => point.map(value => round(value, 6)));
assert(triangleArea(...originalTriangle) > 0);
assert.equal(triangleArea(...serializedTriangle), 0, 'The real micrometre-rounding collinearity case must reproduce.');

// Retain a positive face smaller than one square millimetre, proving that the
// correction is exactly zero-area removal rather than a size threshold.
const positive = [[594400, 4525800], [594400.001, 4525800], [594400, 4525800.001]];
assert(triangleArea(...positive) > 0 && triangleArea(...positive) < .000001);
const positions = [...serializedTriangle.flat(), ...positive.flat()], indices = [0, 1, 2, 3, 4, 5];
const cleaned = sanitizeDerivedMesh({ positions, indices });
assert.equal(cleaned.discardedTriangles, 1); assert.deepEqual(cleaned.mesh.indices, [3, 4, 5]);
assert.deepEqual(cleaned.mesh.positions, positions); assert.deepEqual(indices, [0, 1, 2, 3, 4, 5]);
const unchanged = { positions, indices: [3, 4, 5] };
assert.equal(sanitizeDerivedMesh(unchanged).mesh, unchanged);
const microscopicPositive = [[594400, 4525800], [594400.000001, 4525800], [594400, 4525800.000001]];
assert(triangleArea(...microscopicPositive) > 0 && triangleArea(...microscopicPositive) < 1e-12);
const tinySource = { id: 'positive-control', polygon: [[...microscopicPositive, microscopicPositive[0]]] };
assert.equal(triangulateSurfaceCells(tinySource, new Map([['2321_17678', {}]]), [2321, 17678, 2322, 17679]).cells.size, 1, 'No positive-area size threshold may replace the exact-zero-area check.');

const source = { id: sourceId, polygon: [[...originalTriangle, originalTriangle[0]]] };
const sourceBefore = digest(serial(source)), events = [];
const compiled = triangulateSurfaceCells(source, new Map([['2321_17678', { x: 2321, n: 17678 }]]), [2321, 17678, 2322, 17679], { onSerializedDegenerate: event => events.push(event) });
assert.equal(compiled.cells.size, 0, 'Producer must reject the serialized zero-area face before emission.');
assert(events.length > 0); assert.equal(digest(serial(source)), sourceBefore); assert.equal(digest(serial(originalTriangle)), before);
console.log(JSON.stringify({ status: 'passed', sourceId, sourceFeatureSha256, originalTriangleAreaM2: triangleArea(...originalTriangle), serializedTriangleAreaM2: 0, discardedFaces: 1, retainedPositiveFaces: cleaned.mesh.indices.length / 3, sourceGeometryUnchanged: true }));

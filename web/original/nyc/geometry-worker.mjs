import * as T from '../../vendor/three/build/three.module.js';
import { compileTile, transferables } from './geometry-data.mjs';

self.addEventListener('message', ({ data: request }) => {
  try {
    const triangulate = (outer, holes) => T.ShapeUtils.triangulateShape(outer.map(p => new T.Vector2(...p)), holes.map(ring => ring.map(p => new T.Vector2(...p))));
    const result = compileTile(request.tile, request.origin, triangulate);
    self.postMessage({ id: request.id, result }, transferables(result));
  } catch (error) { self.postMessage({ id: request.id, error: error.message }); }
});

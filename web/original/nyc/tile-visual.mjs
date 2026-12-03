import * as T from 'three';
import { compileTile } from './geometry-data.mjs';
import { createConcreteTextures } from './concrete.mjs';

const triangulate = (outer, holes) => T.ShapeUtils.triangulateShape(outer.map(p => new T.Vector2(...p)), holes.map(ring => ring.map(p => new T.Vector2(...p))));

function facadeAtlas(kind, brickImage, emissive = false) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d'), cell = 128;
  ctx.fillStyle = emissive ? '#000000' : kind === 'brick' ? '#867364' : kind === 'glass' ? '#486273' : '#aaa39a'; ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const ox = x * cell, oy = y * cell;
    if (!emissive) {
      if (kind === 'brick' && brickImage) ctx.drawImage(brickImage, ox, oy, cell, cell);
      else if (kind === 'stone') { ctx.fillStyle = '#99958d'; ctx.fillRect(ox, oy, cell, 2); ctx.fillRect(ox, oy + 64, cell, 1); }
      ctx.fillStyle = '#454d50'; ctx.fillRect(ox + 31, oy + 18, 66, 68);
      const reflection = ctx.createLinearGradient(ox, oy + 20, ox + 100, oy + 84); reflection.addColorStop(0, '#2b4657'); reflection.addColorStop(.45, '#58717c'); reflection.addColorStop(1, '#233b4d');
      ctx.fillStyle = reflection; ctx.fillRect(ox + 34, oy + 21, 60, 62);
      ctx.fillStyle = 'rgba(169,189,195,.25)'; ctx.fillRect(ox + 36, oy + 23, 2, 58);
      ctx.fillStyle = '#30383b'; ctx.fillRect(ox + 63, oy + 21, 2, 62); ctx.fillRect(ox + 34, oy + 52, 60, 2);
      ctx.fillStyle = '#bbb6a9'; ctx.fillRect(ox + 29, oy + 86, 70, 3);
    } else if ((x + y * 3) % 4 === 0) { ctx.fillStyle = '#ffd39b'; ctx.fillRect(ox + 34, oy + 21, 60, 62); }
  }
  const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace; texture.wrapS = texture.wrapT = T.RepeatWrapping; texture.repeat.set(.25, .25); texture.anisotropy = 4; return texture;
}

export class GeometryCompiler {
  constructor({ workers = typeof Worker === 'function' ? 2 : 0 } = {}) {
    this.workers = []; this.pending = new Map(); this.nextId = 0; this.cursor = 0; this.disposed = false;
    for (let i = 0; i < workers; i++) {
      const worker = new Worker(new URL('./geometry-worker.mjs', import.meta.url), { type: 'module', name: `ugn-world-${i}` });
      worker.onmessage = ({ data }) => {
        const pending = this.pending.get(data.id); if (!pending) return;
        this.pending.delete(data.id); data.error ? pending.reject(new Error(data.error)) : pending.resolve(data.result);
      };
      worker.onerror = event => {
        for (const [id, pending] of this.pending) if (pending.worker === worker) { pending.reject(new Error(event.message || 'Geographic geometry worker failed.')); this.pending.delete(id); }
      };
      this.workers.push(worker);
    }
  }
  compile(tile, origin) {
    if (this.disposed) return Promise.reject(new Error('Geometry compiler disposed.'));
    if (!this.workers.length) return Promise.resolve(compileTile(tile, origin, triangulate));
    const id = ++this.nextId, worker = this.workers[this.cursor++ % this.workers.length];
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject, worker }); worker.postMessage({ id, tile, origin }); });
  }
  dispose() { this.disposed = true; for (const worker of this.workers) worker.terminate(); for (const pending of this.pending.values()) pending.reject(new Error('Geometry compiler disposed.')); this.pending.clear(); }
}

export async function createMaterials(assets) {
  const [asphaltColor, asphaltNormal, asphaltArm, brickColor, brickNormal, brickRough] = await Promise.all([
    assets.texture('asphalt-color.jpg', true), assets.texture('asphalt-normal.jpg'), assets.texture('asphalt-arm.jpg'),
    assets.texture('brick-color.jpg', true), assets.texture('brick-normal.jpg'), assets.texture('brick-roughness.jpg')
  ]);
  const copies = [asphaltColor, asphaltNormal, asphaltArm, brickColor, brickNormal, brickRough].map(texture => { const copy = texture.clone(); copy.repeat.set(1, 1); return copy; });
  const [ac, an, aa, bc, bn, br] = copies;
  const atlases = ['brick', 'stone', 'glass'].map(kind => facadeAtlas(kind, bc.image)), nightAtlas = facadeAtlas('stone', null, true);
  const [brickFacade, stoneFacade, glassFacade] = atlases;
  const concrete = createConcreteTextures();
  const materials = {
    brick: new T.MeshStandardMaterial({ map: brickFacade ?? bc, normalMap: bn, roughnessMap: br, color: 0xc5b8ad, normalScale: new T.Vector2(.4, .4), roughness: .85 }),
    stone: new T.MeshStandardMaterial({ map: stoneFacade, color: 0xc5c1ba, roughness: .78, normalMap: bn, normalScale: new T.Vector2(.08, .08) }),
    glass: new T.MeshStandardMaterial({ map: glassFacade, color: 0x97acba, metalness: .55, roughness: .3 }),
    roof: new T.MeshStandardMaterial({ map: ac, normalMap: an, color: 0x66666a, roughness: .95 }),
    road: new T.MeshStandardMaterial({ map: ac, normalMap: an, roughnessMap: aa, aoMap: aa, roughness: .92, normalScale: new T.Vector2(.4, .4) }),
    sidewalk: new T.MeshStandardMaterial({ map: concrete?.color ?? null, color: 0xb1b0a9, roughness: .95, roughnessMap: concrete?.roughness ?? null, normalMap: concrete?.normal ?? bn, normalScale: new T.Vector2(.55, .55) }),
    terrain: new T.MeshStandardMaterial({ color: 0x777b70, roughness: .96, map: ac, normalScale: new T.Vector2(.15, .15) }),
    trim: new T.MeshStandardMaterial({ color: 0x8c8b83, roughness: .82 }),
    pane: new T.MeshStandardMaterial({ color: 0x1a2b3c, metalness: .4, roughness: .24 }),
    litPane: new T.MeshStandardMaterial({ color: 0x1a2b3c, emissive: 0xffd39b, emissiveIntensity: 0, metalness: .35, roughness: .28 }),
    iron: new T.MeshStandardMaterial({ color: 0x343c42, metalness: .65, roughness: .52 }),
    door: new T.MeshStandardMaterial({ color: 0x273b44, metalness: .4, roughness: .32 })
  };
  for (const key of ['brick', 'stone', 'glass']) { materials[key].emissiveMap = nightAtlas; materials[key].emissive.set(0xffd8b1); materials[key].emissiveIntensity = 0; }
  return { materials, plane: new T.PlaneGeometry(1, 1), box: new T.BoxGeometry(1, 1, 1), dispose() { Object.values(materials).forEach(m => m.dispose()); [...copies, ...atlases, nightAtlas].forEach(texture => texture?.dispose()); concrete?.dispose(); this.plane.dispose(); this.box.dispose(); } };
}

function setInstance(mesh, index, x, y, z, yaw, width, height, depth = 1) {
  const matrix = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromAxisAngle(T.Object3D.DEFAULT_UP, yaw), new T.Vector3(width, height, depth));
  mesh.setMatrixAt(index, matrix);
}
function addInstances(parent, geometry, material, count) {
  if (!count) return null;
  const mesh = new T.InstancedMesh(geometry, material, count); mesh.castShadow = false; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}

export function createTileVisual(compiled, shared) {
  const group = new T.Group(); group.name = `NYC ${compiled.id}`;
  const detail = new T.Group(); detail.name = 'Estimated facade frames and fire escapes'; group.add(detail);
  const owned = [], instanced = [], collisionMeshes = []; let estimatedBytes = 0;
  for (const [name, buffers] of Object.entries(compiled.meshes)) {
    if (!buffers.positions.length) continue;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(buffers.positions, 3)); geometry.setAttribute('normal', new T.BufferAttribute(buffers.normals, 3)); geometry.setAttribute('uv', new T.BufferAttribute(buffers.uvs, 2)); geometry.setIndex(new T.BufferAttribute(buffers.indices, 1));
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    for (const buffer of Object.values(buffers)) estimatedBytes += buffer.byteLength;
    const mesh = new T.Mesh(geometry, shared.materials[name]); mesh.receiveShadow = true; mesh.castShadow = !['road', 'terrain', 'sidewalk'].includes(name);
    mesh.userData.geographicTile = compiled.id; mesh.userData.featureRanges = compiled.featureRanges.filter(feature => feature.material === name);
    mesh.userData.surfaceRanges = (compiled.surfaceRanges ?? []).filter(surface => surface.material === name);
    if (['brick', 'stone', 'glass'].includes(name)) collisionMeshes.push(mesh);
    group.add(mesh); owned.push(geometry);
  }
  for (const lit of [0, 1]) {
    const count = compiled.panes.reduce((n, value, i) => n + Number(i % 7 === 6 && value === lit), 0);
    const panes = addInstances(detail, shared.plane, shared.materials[lit ? 'litPane' : 'pane'], count); if (!panes) continue;
    let index = 0;
    for (let i = 0; i < compiled.panes.length; i += 7) if (compiled.panes[i + 6] === lit) setInstance(panes, index++, ...compiled.panes.slice(i, i + 6));
    panes.instanceMatrix.needsUpdate = true; panes.computeBoundingSphere(); instanced.push(panes); estimatedBytes += count * 64;
  }
  const frames = addInstances(detail, shared.box, shared.materials.iron, compiled.frames.length / 6 * 4);
  if (frames) {
    let index = 0;
    for (let i = 0; i < compiled.frames.length; i += 6) {
      const [x, y, z, yaw, width, height] = compiled.frames.slice(i, i + 6), cos = Math.cos(yaw), sin = Math.sin(yaw);
      for (const sign of [-1, 1]) {
        setInstance(frames, index++, x + cos * sign * (width + .07) / 2, y, z - sin * sign * (width + .07) / 2, yaw, .07, height + .14, .12);
        setInstance(frames, index++, x, y + sign * (height + .07) / 2, z, yaw, width + .14, .07, .12);
      }
    }
    frames.instanceMatrix.needsUpdate = true; frames.computeBoundingSphere(); instanced.push(frames); estimatedBytes += frames.count * 64;
  }
  const doors = addInstances(group, shared.plane, shared.materials.door, compiled.doors.length / 6);
  if (doors) { for (let i = 0; i < compiled.doors.length; i += 6) setInstance(doors, i / 6, ...compiled.doors.slice(i, i + 6)); doors.instanceMatrix.needsUpdate = true; doors.computeBoundingSphere(); instanced.push(doors); estimatedBytes += doors.count * 64; }
  const escapes = addInstances(detail, shared.box, shared.materials.iron, compiled.railings.length / 6 * 6);
  if (escapes) {
    let index = 0;
    for (let i = 0; i < compiled.railings.length; i += 6) {
      const [x, y, z, yaw, width, depth] = compiled.railings.slice(i, i + 6), nx = Math.sin(yaw), nz = Math.cos(yaw), tx = Math.cos(yaw), tz = -Math.sin(yaw);
      setInstance(escapes, index++, x, y, z, yaw, width, .08, depth);
      setInstance(escapes, index++, x + nx * depth / 2, y + .9, z + nz * depth / 2, yaw, width, .06, .06);
      for (const sign of [-1, 1]) {
        setInstance(escapes, index++, x + tx * sign * width / 2, y + .45, z + tz * sign * width / 2, yaw, .06, .9, depth);
        setInstance(escapes, index++, x + tx * sign * width / 2, y + .9, z + tz * sign * width / 2, yaw, .06, .06, depth);
      }
    }
    escapes.instanceMatrix.needsUpdate = true; escapes.computeBoundingSphere(); instanced.push(escapes); estimatedBytes += escapes.count * 64;
  }
  return {
    group, detail, collisionMeshes, estimatedBytes, featureRanges: compiled.featureRanges, surfaceRanges: compiled.surfaceRanges ?? [], surfaceCoverage: compiled.surfaceCoverage, facadeWindows: compiled.facadeWindows,
    dispose() { group.removeFromParent(); owned.forEach(geometry => geometry.dispose()); instanced.forEach(mesh => mesh.dispose()); group.clear(); }
  };
}

import * as T from 'three';
import { buildings } from './city.mjs';

export async function createWorld(scene, assets) {
  const [asphaltMap, asphaltNormal, asphaltArm, brickMap, brickNormal, brickRoughness,
    apartment, shop, streetlamp, bench, hydrant] = await Promise.all([
    assets.texture('asphalt-color.jpg', true), assets.texture('asphalt-normal.jpg'), assets.texture('asphalt-arm.jpg'),
    assets.texture('brick-color.jpg', true), assets.texture('brick-normal.jpg'), assets.texture('brick-roughness.jpg'),
    assets.gltf('apartment.glb'), assets.gltf('corner-shop.glb'), assets.gltf('streetlamp.glb'), assets.gltf('bench.glb'), assets.gltf('hydrant.glb')
  ]);
  for (const texture of [asphaltMap, asphaltNormal, asphaltArm]) texture.repeat.set(48, 48);
  for (const texture of [brickMap, brickNormal, brickRoughness]) texture.repeat.set(10, 2);
  const roadMaterial = new T.MeshStandardMaterial({ map: asphaltMap, normalMap: asphaltNormal, aoMap: asphaltArm, roughnessMap: asphaltArm, roughness: .95, normalScale: new T.Vector2(.5, .5) });
  const stone = new T.MeshStandardMaterial({ color: 0x98958b, roughness: .91 });
  const curb = new T.MeshStandardMaterial({ color: 0xb0aba0, roughness: .8 });
  const line = new T.MeshStandardMaterial({ color: 0xd8d4bf, roughness: .82 });
  const iron = new T.MeshStandardMaterial({ color: 0x30373c, metalness: .6, roughness: .65 });
  const brick = new T.MeshStandardMaterial({ map: brickMap, normalMap: brickNormal, roughnessMap: brickRoughness });
  const groups = new Map();
  // Repeated road furniture is one instanced draw per geometry/material pair.
  function box(w, h, d, x, y, z, material) {
    const key = [w, h, d, material.uuid].join(':');
    if (!groups.has(key)) groups.set(key, { geometry: new T.BoxGeometry(w, h, d), material, matrices: [] });
    groups.get(key).matrices.push(new T.Matrix4().makeTranslation(x, y, z));
  }
  box(208, .15, 208, 0, -.09, 0, roadMaterial);
  const chunks = [], collisionMeshes = [], streetLights = [];
  const emissiveMaterials = new Map();
  for (const [index, b] of buildings.entries()) {
    const chunk = new T.Group(); chunk.position.set(b.x, 0, b.z); scene.add(chunk);
    const source = index % 3 === 0 ? shop : apartment;
    const building = assets.instance(source, b.h);
    let bounds = new T.Box3().setFromObject(building), size = bounds.getSize(new T.Vector3());
    // Fit actual imported architectural modules to the collision footprint.
    building.scale.x = b.w / size.x; building.scale.z = b.d / size.z;
    building.rotation.y = index % 2 ? Math.PI : 0;
    chunk.add(building);
    const collider = new T.Mesh(new T.BoxGeometry(b.w, b.h, b.d), new T.MeshBasicMaterial({ visible: false }));
    collider.position.y = b.h / 2; chunk.add(collider); collisionMeshes.push(collider);
    chunks.push({ group: chunk, x: b.x, z: b.z, resident: true });
    box(30, .16, 30, b.x, .08, b.z, stone);
    for (const side of [-1, 1]) {
      box(30, .22, .18, b.x, .11, b.z + side * 15, curb);
      box(.18, .22, 30, b.x + side * 15, .11, b.z, curb);
      for (let offset = -12; offset <= 12; offset += 3) {
        box(.025, .006, 2.8, b.x + offset, .164, b.z + side * 13.5, iron);
        box(2.8, .006, .025, b.x + side * 13.5, .164, b.z + offset, iron);
      }
    }
    if (index % 2 === 0) {
      const lamp = assets.instance(streetlamp, 6.2); lamp.position.set(b.x - 14, .16, b.z - 14); chunk.add(lamp);
      const light = new T.PointLight(0xffd4a0, 0, 19, 2); light.position.set(b.x - 14, 5.8, b.z - 14); scene.add(light); streetLights.push(light);
      const seat = assets.instance(bench, .9); seat.position.set(b.x - 6, .16, b.z - 13.5); chunk.add(seat);
      const fire = assets.instance(hydrant, .85); fire.position.set(b.x + 13.8, .16, b.z - 12); chunk.add(fire);
    }
    // Imported window and LED materials carry authored night emission. Clones
    // share these materials, so retain and update each original intensity once.
    chunk.traverse(object => {
      for (const material of object.material ? [object.material].flat() : []) {
        if (material.emissive?.getHex() && !emissiveMaterials.has(material)) emissiveMaterials.set(material, material.emissiveIntensity);
      }
    });
  }
  for (let street = -80; street <= 80; street += 40) {
    for (let offset = -92; offset <= 92; offset += 7) {
      if (Math.abs(offset % 40) < 8) continue;
      box(.11, .015, 3.3, street, .012, offset, line);
      box(3.3, .015, .11, offset, .012, street, line);
    }
    for (let cross = -80; cross <= 80; cross += 40) {
      for (const side of [-1, 1]) for (let stripe = -3.6; stripe <= 3.6; stripe += 1.2) {
        box(.65, .018, 2.5, street + stripe, .013, cross + side * 6.6, line);
        box(2.5, .018, .65, street + side * 6.6, .013, cross + stripe, line);
      }
      box(.7, .025, .7, street + 4.2, .018, cross + 3.8, iron);
    }
  }
  // Original textured perimeter retaining walls frame the district without
  // pretending that an unbuilt distant city is already playable.
  box(200, 1.8, .4, 0, .9, -99, brick); box(200, 1.8, .4, 0, .9, 99, brick);
  for (const { geometry, material, matrices } of groups.values()) {
    const mesh = new T.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.receiveShadow = true; mesh.castShadow = material !== roadMaterial; scene.add(mesh);
  }
  let lastNight;
  return {
    chunks, collisionMeshes, roadMaterial, streetLights,
    update(position, distance, night, wet) {
      for (const chunk of chunks) {
        // CPU/render residency is distance limited. Geometry/texture caches are
        // retained for this district; network eviction is a future milestone.
        chunk.resident = Math.hypot(chunk.x - position.x, chunk.z - position.z) < distance;
        chunk.group.visible = chunk.resident;
      }
      for (const light of streetLights) light.intensity = night ? 24 : 0;
      if (night !== lastNight) {
        for (const [material, intensity] of emissiveMaterials) material.emissiveIntensity = night ? intensity : 0;
        lastNight = night;
      }
      roadMaterial.roughness = wet ? .24 : .95;
      roadMaterial.color.setHex(wet ? 0x85939d : 0xffffff);
    }
  };
}

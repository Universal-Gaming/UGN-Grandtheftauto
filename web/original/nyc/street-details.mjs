import * as T from 'three';

/** Estimated scenery on checked sidewalks; source footprints and streets stay fixed. */
export async function createStreetDetails(scene, assets, world) {
  if (!assets.gltf || !assets.instance) return { update() {}, dispose() {}, count: 0 };
  const [lampAsset, benchAsset, hydrantAsset, banner] = await Promise.all([
    assets.gltf('streetlamp.glb'), assets.gltf('bench.glb'), assets.gltf('hydrant.glb'),
    new T.TextureLoader().loadAsync(new URL('../branding/ugn-street-banner.svg', import.meta.url).href)
  ]);
  banner.colorSpace = T.SRGBColorSpace;
  const bannerGeometry = new T.PlaneGeometry(.72, 1.45), bannerMaterial = new T.MeshStandardMaterial({ map: banner, transparent: true, alphaTest: .1, side: T.DoubleSide, roughness: .7 });
  const items = [], positions = [], cameraMeshes = [], spawn = world.initialSpawn;
  const actualSidewalk = world.surfaceCoverageAt(spawn.x, spawn.z).sidewalk, candidates = actualSidewalk ? world.surfaceCandidates('sidewalk', spawn, 230, 180) : [];
  for (let i = 0; i < (actualSidewalk ? candidates.length : 120) && items.length < 8; i++) {
    const candidate = candidates[i], route = actualSidewalk ? candidate && { ...candidate, heading: world.nearestRoad(candidate)?.heading ?? 0 } : world.navigation.seed(i * 7 + 2, 'pedestrian', spawn); if (!route) continue;
    if (world.surfaceCoverageAt(route.x, route.z).sidewalk && world.surfaceAt(route.x, route.z)?.kind !== 'sidewalk') continue;
    const distance = Math.hypot(route.x - spawn.x, route.z - spawn.z);
    if (distance < 12 || distance > 230 || positions.some(p => Math.hypot(p.x - route.x, p.z - route.z) < 28)) continue;
    const kind = items.length % 3, radius = kind === 1 ? .9 : .4;
    if (world.blocked(route.x, route.z, radius)) continue;
    const ground = world.groundHeight(route.x, route.z); if (ground === null) continue;
    const model = assets.instance([lampAsset, benchAsset, hydrantAsset][kind], [6.2, .9, .85][kind]);
    const root = new T.Group(); root.name = `Estimated streetscape ${['lamp', 'bench', 'hydrant'][kind]}`; root.userData.estimated = true; root.userData.placementSource = actualSidewalk ? 'Collision-checked point inside authoritative sidewalk polygon with estimated DEM elevation' : 'Collision-checked offset from verified CSCL street'; root.add(model); root.rotation.y = route.heading;
    if (kind === 0) { const sign = new T.Mesh(bannerGeometry, bannerMaterial); sign.position.set(.42, 4.2, 0); root.add(sign); }
    const position = { x: route.x, y: ground, z: route.z }, item = { root, position, radius };
    root.traverse(object => { if (object.isMesh && object.geometry !== bannerGeometry) cameraMeshes.push(object); });
    items.push(item); positions.push(position); scene.add(root);
  }
  world.collisionMeshes.push(...cameraMeshes);
  return {
    count: items.length, obstacles: items.map(item => ({ ...item.position, radius: item.radius })),
    update() { for (const item of items) { const p = world.toRender(item.position); item.root.position.set(p.x, p.y, p.z); const loaded = world.elevation(item.position) !== null; item.root.visible = loaded; } },
    dispose() { for (const item of items) item.root.removeFromParent(); for (const mesh of cameraMeshes) { const i = world.collisionMeshes.indexOf(mesh); if (i >= 0) world.collisionMeshes.splice(i, 1); } bannerGeometry.dispose(); bannerMaterial.dispose(); banner.dispose(); }
  };
}

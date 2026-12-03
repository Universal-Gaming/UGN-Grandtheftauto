import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

export function createAssets(renderer, onProgress = () => {}) {
  T.Cache.enabled = true;
  const manager = new T.LoadingManager();
  manager.onProgress = (url, loaded, total) => onProgress({ url, loaded, total });
  const draco = new DRACOLoader(manager).setDecoderPath('../vendor/three/examples/jsm/libs/draco/gltf/');
  const ktx = new KTX2Loader(manager).setTranscoderPath('../vendor/three/examples/jsm/libs/basis/').detectSupport(renderer);
  const loader = new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
  const textures = new T.TextureLoader(manager), cache = new Map();
  function cached(path, load) {
    const url = new URL('./assets/' + path, import.meta.url).href;
    if (!cache.has(url)) cache.set(url, load(url).catch(error => { cache.delete(url); throw new Error(`Could not load ${path}: ${error.message}`); }));
    return cache.get(url);
  }
  return {
    gltf: path => cached(path, url => loader.loadAsync(url)),
    hdr: path => cached(path, url => new RGBELoader(manager).loadAsync(url)),
    texture: (path, color = false) => cached(path, url => textures.loadAsync(url)).then(texture => {
      texture.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return texture;
    }),
    // Instances share immutable geometry/textures but always own their skeleton.
    instance(gltf, height, length) {
      const model = clone(gltf.scene);
      const bounds = new T.Box3().setFromObject(model), size = bounds.getSize(new T.Vector3());
      model.scale.multiplyScalar(height ? height / size.y : length / Math.max(size.x, size.z));
      bounds.setFromObject(model);
      const center = bounds.getCenter(new T.Vector3());
      model.position.add(new T.Vector3(-center.x, -bounds.min.y, -center.z));
      const root = new T.Group(); root.add(model);
      root.traverse(object => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
      return root;
    },
    dispose() { draco.dispose(); ktx.dispose(); cache.clear(); }
  };
}

export function animateActor(model, clips) {
  const mixer = new T.AnimationMixer(model), actions = new Map();
  for (const clip of clips) actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
  const find = name => [...actions].find(([key]) => key.includes(name))?.[1];
  let current, state = '';
  return {
    mixer, actions,
    get state() { return state; },
    update(dt, speed, airborne = false) {
      const nextState = airborne ? 'jump' : speed > .1 ? 'walk' : 'idle';
      const next = find(nextState) || find(speed > .1 ? 'walk' : 'idle') || actions.values().next().value;
      if (next && current !== next) {
        next.reset().setEffectiveWeight(1).play();
        if (current) current.crossFadeTo(next, .22, true);
        current = next;
      }
      state = nextState;
      if (current) current.timeScale = speed > .1 ? Math.min(2.4, Math.max(.7, speed / 1.4)) : 1;
      mixer.update(dt);
    }
  };
}

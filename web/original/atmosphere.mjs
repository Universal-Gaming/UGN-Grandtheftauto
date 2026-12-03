import * as T from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { WeatherClock } from './weather-state.mjs';

// Scattering, clouds and reflections use the pinned Three.js implementation.
// Puddle outlines and rain particles are original estimated surface effects;
// they never alter geographic roads, building footprints or terrain geometry.
export function createAtmosphere(scene, renderer, camera, sun, ambient, settings) {
  const clock = new WeatherClock(settings);
  const sky = new Sky(); sky.name = 'NYC atmospheric sky'; sky.scale.setScalar(10000); sky.frustumCulled = false;
  sky.renderOrder = -100; scene.add(sky);
  const skyUniforms = sky.material.uniforms;
  skyUniforms.turbidity.value = 7; skyUniforms.rayleigh.value = 1.6;
  skyUniforms.mieCoefficient.value = .004; skyUniforms.mieDirectionalG.value = .8;
  const count = 1600, positions = new Float32Array(count * 6), seeds = new Float32Array(count * 3);
  let seed = 41853;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) { seeds[i * 3] = (random() - .5) * 48; seeds[i * 3 + 1] = random() * 28; seeds[i * 3 + 2] = (random() - .5) * 48; }
  const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  const rain = new T.LineSegments(geometry, new T.LineBasicMaterial({ color: 0xb0c3d1, transparent: true, opacity: .32, depthWrite: false }));
  rain.name = 'Local wind-driven rain'; rain.frustumCulled = false; scene.add(rain);

  const shader = { ...Reflector.ReflectorShader, uniforms: { ...Reflector.ReflectorShader.uniforms, wetness: { value: 0 }, rippleTime: { value: 0 } } };
  shader.vertexShader = shader.vertexShader.replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec2 surfaceUv;').replace('vUv = textureMatrix', 'surfaceUv = uv; vUv = textureMatrix');
  shader.fragmentShader = shader.fragmentShader
    .replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec2 surfaceUv; uniform float wetness; uniform float rippleTime;')
    .replace('vec4 base = texture2DProj( tDiffuse, vUv );', `
      vec2 p = surfaceUv * 2.0 - 1.0;
      float irregular = .1 * sin(p.x * 11.0) * sin(p.y * 7.0) + .06 * sin(p.y * 24.0);
      float mask = 1.0 - smoothstep(.48, .96, length(p * vec2(1.0, 1.0)) + irregular);
      if (mask * wetness < .04) discard;
      vec4 reflectedUv = vUv;
      reflectedUv.xy += sin(surfaceUv.yx * 130.0 + rippleTime * 5.0) * .00022 * reflectedUv.w;
      vec4 base = texture2DProj(tDiffuse, reflectedUv);`)
    .replace('gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );', 'gl_FragColor = vec4(mix(vec3(.035,.044,.052), base.rgb, .78), mask * wetness * .68);');
  const puddle = new Reflector(new T.PlaneGeometry(2.8, 6), { textureWidth: 512, textureHeight: 512, color: 0x8a98a7, clipBias: .003, multisample: 0, shader });
  puddle.name = 'Estimated road puddle · planar scene reflection'; puddle.rotation.x = -Math.PI / 2;
  puddle.material.transparent = true; puddle.material.depthWrite = false; puddle.visible = false; scene.add(puddle);
  const clearFog = new T.Color(0xb0bdc8), wetFog = new T.Color(0x788691), darkFog = new T.Color(0x101c2a);
  const warmSun=new T.Color(0xffe3c5),cloudSun=new T.Color(0xd5e0eb);
  let state = clock.snapshot();
  return {
    clock, sky, rain, puddle,
    get state() { return state; },
    configure(next) { clock.configure(next); },
    update(dt, { position, renderPosition, world, quality, paused = false, advance = true }) {
      state = paused || !advance ? clock.snapshot() : clock.update(Math.min(1, Math.max(0, dt)));
      const s = state, daylight = s.daylight;
      sky.position.copy(camera.position);
      skyUniforms.sunPosition.value.set(s.sun.x, s.sun.y, s.sun.z).multiplyScalar(1000);
      skyUniforms.turbidity.value = 3 + s.clouds * 14;
      skyUniforms.rayleigh.value = 1.5 - s.clouds * .45;
      if (skyUniforms.cloudCoverage) skyUniforms.cloudCoverage.value = s.clouds;
      if (skyUniforms.cloudDensity) skyUniforms.cloudDensity.value = .2 + s.clouds * .5;
      if (skyUniforms.cloudSpeed) skyUniforms.cloudSpeed.value = .00003 * s.wind;
      if (skyUniforms.time) skyUniforms.time.value = s.elapsed;
      sky.material.uniforms.showSunDisc.value = s.clouds < .8 ? 1 : 0;
      scene.fog.color.copy(clearFog).lerp(wetFog, s.clouds).lerp(darkFog, 1 - daylight);
      scene.background.copy(scene.fog.color);
      scene.fog.density = s.fog * (1 + .25 * (1 - daylight));
      sun.intensity = s.sunlight * daylight * (1-s.clouds*.9);
      sun.color.copy(warmSun).lerp(cloudSun,s.clouds);
      sun.position.set(renderPosition.x + s.sun.x * 110, renderPosition.y + Math.max(8, s.sun.y * 110), renderPosition.z + s.sun.z * 110);
      sun.target.position.set(renderPosition.x, renderPosition.y, renderPosition.z);
      ambient.intensity = .28 + s.ambient * daylight;
      scene.environmentIntensity = .16 + .5 * daylight * (1 - s.clouds * .35);
      renderer.toneMappingExposure = .95 + .17 * (1 - daylight);
      rain.visible = s.rain > .01;
      const activeCount = Math.round(count * s.rain * (quality.ao ? 1 : .55));
      geometry.setDrawRange(0, activeCount * 2);
      rain.position.set(renderPosition.x, renderPosition.y - 2, renderPosition.z);
      for (let i = 0; i < activeCount; i++) {
        const a = i * 3, b = i * 6;
        const y = ((seeds[a + 1] - s.elapsed * (20 + i % 5)) % 28 + 28) % 28;
        const x = ((seeds[a] + s.elapsed * s.wind * .22 + 24) % 48 + 48) % 48 - 24;
        positions[b] = x; positions[b + 1] = y; positions[b + 2] = seeds[a + 2];
        positions[b + 3] = x - s.wind * .017; positions[b + 4] = y + .65; positions[b + 5] = seeds[a + 2];
      }
      geometry.attributes.position.needsUpdate = activeCount > 0;
      const road = world.nearestRoad?.(position);
      const roadbedKnown=road && world.surfaceCoverageAt?.(road)?.roadbed;
      const roadbedSupported=!roadbedKnown || world.surfaceAt?.(road)?.kind==='roadbed';
      puddle.visible = !!(quality.reflections && s.wetness > .12 && road && road.drivable !== false && roadbedSupported && !paused);
      if (puddle.visible) {
        const local = world.toRender({ x: road.x, y: road.y ?? world.groundHeight(road.x, road.z), z: road.z });
        puddle.position.set(local.x, local.y + .026, local.z);
        puddle.rotation.set(-Math.PI / 2, 0, -(road.heading || 0));
        puddle.material.uniforms.wetness.value = s.wetness;
        puddle.material.uniforms.rippleTime.value = s.elapsed;
      }
      return s;
    },
    dispose() { sky.geometry.dispose(); sky.material.dispose(); rain.geometry.dispose(); rain.material.dispose(); puddle.getRenderTarget().dispose(); puddle.geometry.dispose(); puddle.material.dispose(); sky.removeFromParent(); rain.removeFromParent(); puddle.removeFromParent(); }
  };
}

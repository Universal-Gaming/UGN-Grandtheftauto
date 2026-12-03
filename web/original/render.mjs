import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createAssets, animateActor } from './assets.mjs';
import { createWorld } from './world.mjs';
import { buildings, blocked, groundHeight, step, toggle, configureWorldCollision } from './city.mjs';
import { createAtmosphere } from './atmosphere.mjs';

const $ = selector => document.querySelector(selector);
// The gameplay entry owns input and structured saves; standalone mode retains
// its existing behavior. All movement still uses this renderer's physics.
const embeddedGameplay = new URLSearchParams(location.search).get('gameplay') === '1';
const nycMode = !embeddedGameplay && new URLSearchParams(location.search).get('world') === 'nyc';
document.body.classList.toggle('nyc-mode', nycMode);
if(nycMode) { document.title='UGN · New York City'; $('#loading h1').textContent='New York City'; $('#loading .muted').textContent='Real NYC geography · Generated coverage in progress'; $('.wordmark span').textContent='NEW YORK CITY'; }
const settingsKey = nycMode ? 'ugn-nyc-settings' : 'ugn-settings';
const saveKey = nycMode ? 'ugn-nyc-save' : 'ugn-save';
const storage = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
};
const coarse = matchMedia('(pointer:coarse)').matches;
const presets = {
  low: { resolution: .75, shadows: false, shadowSize: 512, drawDistance: 75, ao: false, bloom: false, traffic: 4, pedestrians: 6 },
  medium: { resolution: 1, shadows: true, shadowSize: 1024, drawDistance: 115, ao: false, bloom: false, traffic: 8, pedestrians: 12 },
  high: { resolution: 1.25, shadows: true, shadowSize: 2048, drawDistance: 170, ao: true, bloom: false, traffic: 8, pedestrians: 12 },
  ultra: { resolution: 1.5, shadows: true, shadowSize: 2048, drawDistance: 240, ao: true, bloom: true, traffic: 12, pedestrians: 18 }
};
presets.cinematic = { ...presets.ultra, resolution: 1.75, shadowSize: 4096, drawDistance: 768, reflections: true };
if (nycMode) {
  for (const [name, distance] of Object.entries({low:256,medium:384,high:512,ultra:640})) presets[name] = { ...presets[name], drawDistance: distance, reflections: ['high','ultra'].includes(name) };
}
const settings = { preset: coarse || navigator.deviceMemory && navigator.deviceMemory <= 4 ? 'low' : 'medium', sensitivity: 1, distance: 5.8, weather: 'clear', hour: 16, firstPerson: false, fpsLimit: 60, dayCycle: true, weatherCycle: true, dayLengthMinutes: 48, customDistance: 512, customResolution: 1, customShadows: true, customAO: false, customReflections: false, ...storage.get(settingsKey) };
let renderer;
try {
  renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch {
  window.ugnRendererError = 'WebGL 2 unavailable';
  $('#loading').innerHTML = '<h1>WebGL 2 is unavailable</h1><p>Enable hardware acceleration or try another browser.</p><a href="../menu.html">Return to menu</a>';
  throw new Error('WebGL 2 unavailable');
}
renderer.setSize(innerWidth, innerHeight); renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = T.SRGBColorSpace; document.body.prepend(renderer.domElement);
const gl = renderer.getContext(), debugRenderer = gl.getExtension('WEBGL_debug_renderer_info');
const gpuName = debugRenderer ? gl.getParameter(debugRenderer.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
const softwareRenderer = /swiftshader|llvmpipe|software|microsoft basic render|mesa offscreen/i.test(gpuName);
if (softwareRenderer && !storage.get(settingsKey)) { settings.preset = 'low'; settings.fpsLimit = 30; }
renderer.domElement.setAttribute('aria-label', nycMode ? 'Real New York City development world' : 'Port Meridian game world');
renderer.domElement.tabIndex = 0;
renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); $('#loading').hidden = false; $('#loading-message').textContent = 'Graphics context lost. Reload to restore your last saved game.'; if(window.ugnCity)window.ugnCity.error='Graphics context lost. Reload to restore your last saved game.'; });
const scene = new T.Scene(); scene.background = new T.Color(0x9eaeb9); scene.fog = new T.FogExp2(0x9eaeb9, .004);
const camera = new T.PerspectiveCamera(62, innerWidth / innerHeight, .08, 350);
const ambient = new T.HemisphereLight(0xbfcddd, 0x51483e, 1.4); scene.add(ambient);
const sun = new T.DirectionalLight(0xffe3c5, 3); sun.castShadow = true; sun.position.set(-35, 65, -30);
Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: .5, far: 150 });
sun.shadow.normalBias = .035; sun.shadow.bias = -.0001; scene.add(sun, sun.target);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const ao = new SSAOPass(scene, camera, innerWidth, innerHeight); ao.kernelRadius = 5; ao.minDistance = .002; ao.maxDistance = .13; composer.addPass(ao);
const bloom = new UnrealBloomPass(new T.Vector2(innerWidth, innerHeight), .16, .35, 1.3); composer.addPass(bloom);
composer.addPass(new OutputPass());
const state = { player: { x: 0, z: 0, yaw: 0, y: 0, vy: 0 }, car: { x: 3, z: 0, yaw: 0 }, speed: 0, orbit: 0, pitch: .2, driving: false, stamina: 100, health: 100, money: 250, paused: false, gear: 'N' };
const keys = new Set(), traffic = [], pedestrians = [], metrics = { fps: 0, frameMs: 0, frames: [], renderedFrames: 0, drawCalls: 0, triangles: 0 };
const assetState = { character: false, vehicle: false, skinnedMeshes: 0, animations: [] };
let player, car, actor, world, quality, loaded = false, cameraInitialized = false, doorTime = 0, sceneDirty = true;
let atmosphere;
let waypoint=null, geographicRoute=null;
let transitionQueue=Promise.resolve();
function resetNYCPopulation() { for(const entity of [...traffic,...pedestrians]) {entity.route=null;entity.model.visible=false;} }
function worldTransition(work) {
  const result=transitionQueue.then(async()=>{
    api.transitioning=true; keys.clear();
    try { return await work(); }
    finally { api.transitioning=false; keys.clear(); sceneDirty=true; cameraInitialized=false; }
  });
  transitionQueue=result.catch(()=>{}); return result;
}
const assets = createAssets(renderer, ({ loaded, total }) => {
  if ($('#loading').classList.contains('error')) return;
  $('#loading-progress').value = loaded / total;
  $('#loading-message').textContent = `Loading licensed models and materials · ${loaded} / ${total}`;
});
function applySettings(next = {}) {
  sceneDirty = true;
  Object.assign(settings, next);
  if (!presets[settings.preset] && settings.preset !== 'custom') settings.preset = 'medium';
  settings.hour = Math.max(0, Math.min(24, Number(settings.hour) || 0));
  settings.distance = Math.max(2, Math.min(12, Number(settings.distance) || 5.8));
  settings.sensitivity = Math.max(.2, Math.min(3, Number(settings.sensitivity) || 1));
  quality = settings.preset === 'custom' ? { ...presets.medium, drawDistance: Math.max(256,Math.min(1024,Number(settings.customDistance)||512)), resolution: Math.max(.5,Math.min(2,Number(settings.customResolution)||1)), shadows: !!settings.customShadows, ao: !!settings.customAO, reflections: !!settings.customReflections } : presets[settings.preset];
  settings.fpsLimit = [30,60,120].includes(Number(settings.fpsLimit)) ? Number(settings.fpsLimit) : 60;
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.resolution));
  renderer.shadowMap.enabled = quality.shadows;
  if (sun.shadow.mapSize.x !== quality.shadowSize) {
    sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    sun.shadow.map?.dispose(); sun.shadow.map = null;
  }
  camera.far = quality.drawDistance + 80; camera.updateProjectionMatrix();
  ao.enabled = quality.ao; bloom.enabled = quality.bloom;
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight);
  storage.set(settingsKey, settings);
  atmosphere?.configure(next);
  for (const input of document.querySelectorAll('[data-setting]')) {
    const value = settings[input.dataset.setting];
    if (input.type === 'checkbox') input.checked = !!value; else input.value = value;
  }
}
applySettings();
function save() {
  if (embeddedGameplay) return false;
  return storage.set(saveKey, { version: 1, world: nycMode ? 'nyc' : 'original', origin: world?.manifest?.origin, player: state.player, car: state.car, driving:state.driving, money: state.money, health: state.health, stamina: state.stamina, settings });
}
function load() {
  if (nycMode) return loadNYC();
  const data = storage.get(saveKey);
  if (data?.version !== 1 || !data.player || !data.car) return false;
  for (const p of [data.player, data.car]) if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !Number.isFinite(p.yaw) || blocked(p.x, p.z, .4)) return false;
  state.player = { ...data.player, y: 0, vy: 0 }; state.car = { ...data.car }; state.driving = false; state.speed = 0;
  state.money = Number.isFinite(data.money) ? Math.max(0, data.money) : 250;
  state.health = Math.min(100, Math.max(0, data.health || 100)); state.stamina = 100;
  applySettings(data.settings); cameraInitialized = false; return true;
}
async function loadNYC() {
  return worldTransition(async()=>{
  const data = storage.get(saveKey);
  if (data?.version !== 1 || data.world !== 'nyc' || !world || JSON.stringify(data.origin) !== JSON.stringify(world.manifest.origin)) return false;
  if (![data.player,data.car].every(p => p && [p.x,p.z,p.yaw].every(Number.isFinite))) return false;
  const previous=world.worldToGeographic(state.driving?state.car:state.player);
  for (const p of data.driving ? [data.player,data.car] : [data.car,data.player]) {
    const result = await world.teleport(world.worldToGeographic(p));
    if (!result.ok || world.blocked(p.x,p.z,.4)) {await world.teleport(previous); return false;}
  }
  state.player = {...data.player,y:0,vy:0}; state.car = {...data.car}; state.speed=0; state.driving=data.driving===true;
  resetNYCPopulation();
  state.money = Number.isFinite(data.money)?Math.max(0,data.money):250;
  state.health=Number.isFinite(data.health)?Math.max(0,Math.min(100,data.health)):100;
  state.stamina=Number.isFinite(data.stamina)?Math.max(0,Math.min(100,data.stamina)):100;
  applySettings(data.settings); cameraInitialized=false; sceneDirty=true; return true;
  });
}
function interact() { if (loaded && !state.paused) { const before = state.driving; toggle(state); if (before !== state.driving) doorTime = .65; } }
function pause(value) {
  state.paused = value; sceneDirty = true; keys.clear(); $('#settings').hidden = !value;
  $('#hud').inert=value; $('#touch-controls').inert=value;
  if (!embeddedGameplay) (value ? $('#settings-close') : renderer.domElement).focus({ preventScroll: true });
}
document.addEventListener('keydown',event=>{
  if(!state.paused || embeddedGameplay || event.key!=='Tab')return;
  const controls=[...$('#settings').querySelectorAll('button,a,input,select,summary')].filter(control=>!control.disabled && control.getClientRects().length);
  if(!controls.length)return;
  const index=controls.indexOf(document.activeElement), next=controls[(index+(event.shiftKey?-1:1)+controls.length)%controls.length];
  event.preventDefault(); event.stopPropagation(); next.focus();
},true);
function notify(text) { $('#notice').textContent = text; clearTimeout(notify.timer); notify.timer = setTimeout(() => $('#notice').textContent = '', 3000); }
function handleKey(event) {
  const key = event.key.toLowerCase();
  if (key === 'escape') { event.preventDefault(); if (event.type === 'keydown' && !event.repeat) pause(!state.paused); return; }
  if (event.target.matches('input,select,button')) return;
  if (['w','a','s','d','shift','alt','control',' ','e','escape','m','v'].includes(key)) event.preventDefault();
  if (event.type === 'keyup') { keys.delete(key); return; }
  if (event.repeat && ['e','escape','m','v'].includes(key)) return;
  if (key === 'e') interact();
  if (key === 'v') { settings.firstPerson = !settings.firstPerson; cameraInitialized = false; }
  if (key === 'm') $('#map').classList.toggle('expanded');
  if (!state.paused) keys.add(key);
}
if (!embeddedGameplay) { addEventListener('keydown', handleKey); addEventListener('keyup', handleKey); }
addEventListener('blur', () => keys.clear()); document.addEventListener('visibilitychange', () => { keys.clear(); });
let pointer;
renderer.domElement.addEventListener('pointerdown', e => { pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointermove', e => {
  if (pointer?.id !== e.pointerId || state.paused) return;
  state.orbit -= (e.clientX - pointer.x) * .004 * settings.sensitivity;
  state.pitch = Math.max(-.2, Math.min(.9, state.pitch + (e.clientY - pointer.y) * .003));
  pointer.x = e.clientX; pointer.y = e.clientY;
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) renderer.domElement.addEventListener(type, () => { pointer = null; });
renderer.domElement.addEventListener('wheel', e => { settings.distance = Math.max(2, Math.min(12, settings.distance + e.deltaY * .005)); }, { passive: true });
const touchOwners = new Map();
for (const button of document.querySelectorAll('[data-key]')) {
  button.addEventListener('pointerdown', event => {
    event.preventDefault(); button.setPointerCapture(event.pointerId);
    if (button.dataset.key === 'e') interact();
    else { touchOwners.set(event.pointerId, button.dataset.key); keys.add(button.dataset.key); }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, event => {
    const key = touchOwners.get(event.pointerId); touchOwners.delete(event.pointerId);
    if (key && ![...touchOwners.values()].includes(key)) keys.delete(key);
  });
}
$('#settings-open').onclick = () => pause(!state.paused);
$('#settings-close').onclick = () => pause(false);
$('#save').onclick = () => notify(save() ? 'Game saved on this device' : 'Storage unavailable');
$('#load').onclick = async () => notify(await load() ? 'Saved game restored' : 'No compatible save in available coverage');
$('#map').onclick = () => { $('#map').classList.toggle('expanded'); renderer.domElement.focus({ preventScroll: true }); };
for (const input of document.querySelectorAll('[data-setting]')) input.addEventListener('change', () => applySettings({ [input.dataset.setting]: input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value }));
addEventListener('resize', () => { sceneDirty = true; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });
let gamepadInteract = false;
const gamepadKeys = new Set();
function pollGamepad(dt) {
  for (const key of gamepadKeys) keys.delete(key); gamepadKeys.clear();
  const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (!pad || state.paused) return;
  function key(value, name) { if (value) { keys.add(name); gamepadKeys.add(name); } }
  key(pad.axes[1] < -.2 || pad.buttons[7]?.value > .2, 'w'); key(pad.axes[1] > .2 || pad.buttons[6]?.value > .2, 's');
  key(pad.axes[0] < -.2, 'a'); key(pad.axes[0] > .2, 'd'); key(pad.buttons[0]?.pressed, ' '); key(pad.buttons[10]?.pressed, 'shift');
  if (pad.buttons[3]?.pressed && !gamepadInteract) interact(); gamepadInteract = pad.buttons[3]?.pressed;
  if (Math.abs(pad.axes[2] || 0) > .12) state.orbit -= pad.axes[2] * dt * 2 * settings.sensitivity;
  if (Math.abs(pad.axes[3] || 0) > .12) state.pitch = Math.max(-.2, Math.min(.9, state.pitch + pad.axes[3] * dt));
}
const api = window.ugnCity = { state, renderer, scene, camera, traffic, pedestrians, settings, assets: assetState, metrics, gpuName, softwareRenderer, save, load, applySettings, setPaused: pause, captureFrame: false, mode: nycMode ? 'nyc' : 'original' };
let gameplayAxes = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, accelerate: 0, brake: 0 };
if (embeddedGameplay) {
  const keyNames = { forward:'w', backward:'s', left:'a', right:'d', sprint:'shift', jump:' ', walk:'alt', crouch:'control' };
  api.embeddedGameplay = true;
  api.gameplayControls = ({ held = [], axes = {} } = {}) => {
    if (!Array.isArray(held) || held.some(key => !Object.hasOwn(keyNames,key)) || !axes || typeof axes !== 'object' || Object.entries(axes).some(([key,value]) => !Object.hasOwn(gameplayAxes,key) || !Number.isFinite(value) || Math.abs(value)>1 || ['accelerate','brake'].includes(key) && value<0)) return { ok:false,code:'invalid',message:'Invalid gameplay controls.' };
    keys.clear(); gameplayAxes = { moveX:0,moveY:0,lookX:0,lookY:0,accelerate:0,brake:0,...axes };
    if (state.paused) { gameplayAxes = { moveX:0,moveY:0,lookX:0,lookY:0,accelerate:0,brake:0 }; return {ok:true}; }
    for (const key of held) keys.add(keyNames[key]);
    return {ok:true};
  };
  api.gameplayInteract = () => {
    if (!loaded || state.paused) return {ok:false,code:'unavailable',message:'Resume the game to interact.'};
    const before=state.driving; interact();
    return state.driving!==before ? {ok:true,value:{driving:state.driving}} : {ok:false,code:'not-near',message:'Move beside the sedan, or stop before exiting.'};
  };
  api.gameplayRestore = ({ position,heading=0 } = {}) => {
    if (!position || ![position.x,position.y,position.z,heading].every(Number.isFinite) || blocked(position.x,position.z,.4)) return {ok:false,code:'invalid',message:'Saved position is blocked or invalid.'};
    if (state.driving) return {ok:false,code:'unavailable',message:'Exit the vehicle before starting or loading a game.'};
    state.player={x:position.x,y:Math.max(0,position.y),z:position.z,yaw:heading,vy:0}; state.speed=0;
    keys.clear(); gameplayAxes={moveX:0,moveY:0,lookX:0,lookY:0,accelerate:0,brake:0}; cameraInitialized=false; sceneDirty=true;
    return {ok:true};
  };
}
const gameplayKeys = {
  has(key) {
    const a=gameplayAxes;
    if (key==='w') return Math.max(Number(keys.has(key)), -a.moveY, a.accelerate, 0);
    if (key==='s') return Math.max(Number(keys.has(key)), a.moveY, a.brake, 0);
    if (key==='a') return Math.max(Number(keys.has(key)), -a.moveX, 0);
    if (key==='d') return Math.max(Number(keys.has(key)), a.moveX, 0);
    return keys.has(key);
  },
  delete(key) { return keys.delete(key); }
};
async function initialize() {
  const [human, vehicle, humanLod, carLod, taxi, environment, district] = await Promise.all([
    assets.gltf('player.glb'), assets.gltf('car.glb'), assets.gltf('player-lod1.glb'), assets.gltf('car-lod1.glb'), assets.gltf('taxi.glb'), assets.hdr('environment.hdr'), nycMode ? import('./nyc/index.mjs').then(({createNYCWorld})=>createNYCWorld(scene,assets)) : createWorld(scene, assets)
  ]);
  world = district; api.world = world;
  if (nycMode) {
    configureWorldCollision({groundHeight:world.groundHeight,blocked:(x,z,r)=>world.blocked(x,z,r)||traffic.some(entity=>entity.route && entity.model.visible && Math.hypot(entity.x-x,entity.z-z)<r+2.25)});
    const spawn=world.getSpawn(); Object.assign(state.player,spawn.player); Object.assign(state.car,spawn.car); state.orbit=state.player.yaw;
    atmosphere=createAtmosphere(scene,renderer,camera,sun,ambient,settings); api.atmosphere=atmosphere;
    api.teleport=geographic => worldTransition(async()=>{
      const result=await world.teleport(geographic);
      if(result.ok) { resetNYCPopulation(); state.player={...result.position}; state.driving=false; state.speed=0; cameraInitialized=false; sceneDirty=true; }
      return result;
    });
    api.routeTo=geographic=>{
      try {
        waypoint=world.geographicToWorld(Number(geographic.longitude),Number(geographic.latitude));
        geographicRoute=world.navigation.route(state.driving?state.car:state.player,waypoint);
        $('#geo-result').textContent=geographicRoute.ok?`Route length ${Math.round(geographicRoute.meters)} m · resident directed roads only`:geographicRoute.reason;
        sceneDirty=true; drawMap(state.driving?state.car:state.player); return geographicRoute;
      } catch(error) { return {ok:false,reason:error.message}; }
    };
    document.title='UGN · New York City'; $('#loading h1').textContent='New York City'; $('#map span').textContent='NYC · M';
  }
  const pmrem = new T.PMREMGenerator(renderer), environmentTarget = pmrem.fromEquirectangular(environment);
  scene.environment = environmentTarget.texture; scene.environmentIntensity = .7; environment.dispose(); pmrem.dispose();
  player = assets.instance(human, 1.79); player.name = 'Player'; scene.add(player); api.playerModel = player;
  actor = animateActor(player, human.animations); api.animation = actor;
  car = assets.instance(vehicle, null, 4.9); car.name = 'Player vehicle'; scene.add(car); api.carModel = car;
  player.traverse(o => { if (o.isSkinnedMesh) assetState.skinnedMeshes++; });
  Object.assign(assetState, { character: true, vehicle: true, animations: human.animations.map(a => a.name) });
  for (let i = 0; i < 12; i++) {
    const model = assets.instance(i % 3 === 0 ? taxi : carLod, null, 4.9); scene.add(model);
    const x = (i % 4 - 2) * 40 + 2.6;
    let z = -85 + i * 14;
    if (Math.hypot(x - state.car.x, z - state.car.z) < 10) z -= 14;
    traffic.push({ model, x, z, speed: 4 + i % 3, wheels: [] });
  }
  for (let i = 0; i < 18; i++) {
    const model = assets.instance(humanLod, 1.65 + i % 4 * .05); scene.add(model);
    pedestrians.push({ model, x: (i % 4 - 2) * 40 + 6.5, z: -85 + i * 9, dir: i % 2 ? 1 : -1, actor: animateActor(model, humanLod.animations) });
  }
  if (new URLSearchParams(location.search).has('continue')) await load();
  loaded = true; $('#loading').hidden = true; $('#hud').hidden = false;
  api.ready = true; return true;
}
api.loading = initialize().catch(error => {
  $('#loading-message').textContent = `${error.message}. Check your connection and reload. No placeholder models will be substituted.`;
  $('#loading').classList.add('error'); console.error(error); api.error = error.message; return false;
});
// Rain is recycled in a local volume, with no per-frame geometry allocation.
const rainPositions = new Float32Array(700 * 6);
for (let i = 0; i < rainPositions.length; i += 6) {
  rainPositions[i] = rainPositions[i + 3] = (Math.random() - .5) * 50;
  rainPositions[i + 1] = Math.random() * 25; rainPositions[i + 4] = rainPositions[i + 1] + .65;
  rainPositions[i + 2] = rainPositions[i + 5] = (Math.random() - .5) * 50;
}
const rainGeometry = new T.BufferGeometry(); rainGeometry.setAttribute('position', new T.BufferAttribute(rainPositions, 3));
const rain = new T.LineSegments(rainGeometry, new T.LineBasicMaterial({ color: 0xb2ccd8, transparent: true, opacity: .38 })); rain.frustumCulled = false; scene.add(rain);
const target = new T.Vector3(), desired = new T.Vector3(), direction = new T.Vector3(), ray = new T.Raycaster();
const mapContext = $('#minimap').getContext('2d');
function drawMap(position) {
  if(nycMode) { const expanded=$('#map').classList.contains('expanded'); const size=expanded?Math.round($('#map').getBoundingClientRect().width):180; if(mapContext.canvas.width!==size)mapContext.canvas.width=mapContext.canvas.height=size; world.drawMap(mapContext,{player:state.player,car:state.car,expanded,driving:state.driving,waypoint,route:geographicRoute?.ok?geographicRoute.points:null}); return; }
  const ctx = mapContext, width = 180; ctx.fillStyle = '#0b1420'; ctx.fillRect(0, 0, width, width);
  const expanded = $('#map').classList.contains('expanded');
  ctx.save(); ctx.translate(90, 90); ctx.scale(.8, .8); ctx.translate(expanded ? 0 : -position.x, expanded ? 0 : -position.z);
  ctx.strokeStyle = '#344959'; ctx.lineWidth = 9;
  for (let x = -80; x <= 80; x += 40) { ctx.beginPath(); ctx.moveTo(x, -96); ctx.lineTo(x, 96); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-96, x); ctx.lineTo(96, x); ctx.stroke(); }
  ctx.fillStyle = '#64717a'; for (const b of buildings) ctx.fillRect(b.x - 12, b.z - 12, 24, 24);
  ctx.fillStyle = '#b6a4f5'; ctx.fillRect(state.car.x - 2, state.car.z - 2, 4, 4);
  ctx.translate(position.x, position.z); ctx.rotate(-(state.driving ? state.car.yaw : state.player.yaw)); ctx.fillStyle = '#68e4ec'; ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(-3.5, -3); ctx.lineTo(3.5, -3); ctx.fill(); ctx.restore();
}
function updateInspector(position) {
  const output=$('#geo-readout'); if(!output || !nycMode || !output.closest('details').open)return;
  const geo=world.worldToGeographic(position), info=world.snapshot(), inspected=world.inspectAt(position), feature=inspected.building;
  output.textContent=`${geo.latitude.toFixed(6)}, ${geo.longitude.toFixed(6)}\nElevation ${(groundHeight(position.x,position.z)??0).toFixed(2)} m NAVD88 · EPSG:32618\n${JSON.stringify(info,null,2)}\n${feature ? `Nearest building ${feature.sourceId || feature.id} · Tier ${feature.tier}\nHeight ${feature.height} m · façade estimated` : 'No imported building near this position'}`;
  if(inspected.surface) output.textContent+=`\nSurface ${inspected.surface.kind} · ${inspected.surface.sourceRecordId}\nCapture ${inspected.surface.captureYear} · source version ${inspected.surface.sourceVersion}\nVertical placement: estimated DEM drape; no verified bridge deck\nOriginal geometry: ${JSON.stringify(inspected.surface.sourceGeometry)}`;
  else if(inspected.sourceSurface) output.textContent+='\nOfficial 2D surface exists here; verified ground support is unavailable.';
}
$('#geo-teleport')?.addEventListener('submit',async event=>{
  event.preventDefault(); if(!nycMode || !api.ready)return;
  const result=await api.teleport({longitude:Number($('#geo-longitude').value),latitude:Number($('#geo-latitude').value)});
  $('#geo-result').textContent=result.ok?'Position loaded from geographic data.':result.message;
});
$('#geo-readout')?.closest('details').addEventListener('toggle',()=>{if(api.ready && nycMode)updateInspector(state.driving?state.car:state.player);});
$('#geo-route')?.addEventListener('click',()=>{if(api.ready && nycMode)api.routeTo({longitude:Number($('#geo-longitude').value),latitude:Number($('#geo-latitude').value)});});
const wheelSets = new WeakMap();
function wheels(model, distance, steering, speed) {
  if (!wheelSets.has(model)) {
    const list = []; model.traverse(node => { if (/^wheel_[FR][LR]$/i.test(node.name) || /^steer_[FR][LR]$/i.test(node.name)) list.push({ node, base: node.quaternion.clone(), steer: node.name.startsWith('steer') }); }); wheelSets.set(model, list);
  }
  for (const item of wheelSets.get(model)) {
    if (item.steer) item.node.quaternion.copy(item.base).multiply(new T.Quaternion().setFromAxisAngle(T.Object3D.DEFAULT_UP, steering));
    else item.node.rotateX(distance / .335 * (/_FR$|_RR$/i.test(item.node.name) ? -1 : 1));
  }
  const steeringWheel = model.getObjectByName('steering_wheel'); if (steeringWheel) steeringWheel.rotation.z = -steering * 2.5;
  model.userData.speed = speed;
}
let last = performance.now(), lastRender = 0, lastHud = 0, elapsed = 0, lastSave = 0;
function frame(now) {
  requestAnimationFrame(frame);
  // QA can hold the last fully rendered frame while the browser captures it.
  // Pausing only simulation still floods software GPUs with render commands.
  if (api.captureFrame || api.transitioning) { last = now; return; }
  if (state.paused && !sceneDirty) { last = now; return; }
  const frameInterval = 1000 / settings.fpsLimit, sinceRender = now - lastRender;
  if (sinceRender < frameInterval - .5) return;
  const rawDt = (now - last) / 1000, dt = Math.min(.05, rawDt); last = now;
  // Carry fractional timing forward: resetting to now under-delivers 60 FPS
  // on displays whose refresh interval does not divide evenly into 60.
  // A frame accepted inside the timing tolerance must still consume one whole
  // interval; leaving that interval unconsumed renders again on the next RAF.
  lastRender += frameInterval * Math.max(1,Math.floor(sinceRender/frameInterval));
  if (!loaded) return;
  const beforeX = state.player.x, beforeZ = state.player.z;
  if (!state.paused && !document.hidden) {
    if (embeddedGameplay) {
      state.orbit -= gameplayAxes.lookX * dt * 2 * settings.sensitivity;
      state.pitch = Math.max(-.2,Math.min(.9,state.pitch+gameplayAxes.lookY*dt));
    } else pollGamepad(dt);
    step(state, embeddedGameplay ? gameplayKeys : keys, dt, nycMode ? atmosphere.state.wetness > .2 : settings.weather === 'rain'); elapsed += dt;
    doorTime = Math.max(0, doorTime - dt);
    for (let i = 0; i < traffic.length; i++) {
      const a = traffic[i]; a.model.visible = i < quality.traffic;
      if (!a.model.visible) continue;
      if (nycMode) {
        const seeded=!!a.route;
        let position=world.stepPopulation(a,0,i,'vehicle');
        a.model.visible=!!position && Number.isFinite(position.y);
        if(!a.model.visible) {a.route=null;continue;}
        if(position) {
          Object.assign(a,position);
          if(!seeded && (Math.hypot(a.x-state.car.x,a.z-state.car.z)<6 || Math.hypot(a.x-state.player.x,a.z-state.player.z)<3 || traffic.some(b=>b!==a&&b.route&&b.model.visible&&Math.hypot(a.x-b.x,a.z-b.z)<6))) {a.route=null;a.model.visible=false;continue;}
          const ahead=b=>{const dx=b.x-a.x,dz=b.z-a.z; const along=dx*Math.sin(a.heading)+dz*Math.cos(a.heading),side=dx*Math.cos(a.heading)-dz*Math.sin(a.heading);return along> -1&&along<8&&Math.abs(side)<2.8;};
          const occupied=ahead(state.car)||!state.driving&&ahead(state.player)||traffic.some(b=>b!==a&&b.route&&b.model.visible&&ahead(b));
          const before={x:a.x,z:a.z};
          if(!occupied)position=world.stepPopulation(a,dt,i,'vehicle');
          Object.assign(a,position,{stopped:occupied||position.stopped});a.model.rotation.y=a.heading;
          const travel=Math.hypot(a.x-before.x,a.z-before.z);wheels(a.model,travel,0,travel/Math.max(dt,.001));
        }
        continue;
      }
      const leader = traffic.some((b, j) => j < quality.traffic && b !== a && Math.abs(b.x - a.x) < 2 && b.z > a.z && b.z - a.z < 8);
      const occupied = Math.abs(state.car.x - a.x) < 2.8 && state.car.z > a.z && state.car.z - a.z < 8;
      const signal = Math.abs(a.z % 40) < 8 && Math.floor(elapsed / 10) % 2 === 1;
      if (!leader && !occupied && !signal) { a.z += a.speed * dt; wheels(a.model, a.speed * dt, 0, a.speed); }
      if (a.z > 92) a.z = -92;
      a.model.position.set(a.x, 0, a.z);
      if (state.driving && Math.hypot(a.x - state.car.x, a.z - state.car.z) < 3.2) state.speed *= .7;
    }
    for (let i = 0; i < pedestrians.length; i++) {
      const p = pedestrians[i]; p.model.visible = i < quality.pedestrians;
      if (!p.model.visible) continue;
      if (nycMode) {
        const position=world.stepPopulation(p,dt,i,'pedestrian'); p.model.visible=!!position && Number.isFinite(position.y);
        if(position) { Object.assign(p,position); p.model.rotation.y=position.heading; p.actor.update(dt,position.stopped?0:1.25); }
        continue;
      }
      p.z += p.dir * dt * 1.25;
      if (Math.abs(p.z) > 91) { p.z = Math.sign(p.z) * 91; p.dir *= -1; }
      p.model.position.set(p.x, .16, p.z); p.model.rotation.y = p.dir > 0 ? 0 : Math.PI; p.actor.update(dt, 1.25);
    }
    actor.update(dt, Math.hypot(state.player.x - beforeX, state.player.z - beforeZ) / Math.max(dt, .001), state.player.y > .05);
    wheels(car, state.speed * dt, state.steer || 0, state.speed);
  }
  const p = state.driving ? state.car : state.player;
  const playerGround = groundHeight(state.player.x, state.player.z) ?? 0;
  const carGround = nycMode ? groundHeight(state.car.x,state.car.z) ?? 0 : 0;
  let night = settings.hour < 6 || settings.hour > 19, wet = settings.weather === 'rain';
  if(nycMode) {
    const weather=state.paused?atmosphere.clock.snapshot():atmosphere.clock.update(Math.min(1,Math.max(0,rawDt)));
    settings.hour=weather.hour; settings.weather=weather.type;
    night=weather.night; wet=weather.wetness;
  }
  const rebase=world.update(p,quality.drawDistance,night,wet);
  if(nycMode && rebase) camera.position.add(new T.Vector3(rebase.delta.x,rebase.delta.y,rebase.delta.z));
  if(nycMode)atmosphere.update(0,{position:p,renderPosition:world.toRender({...p,y:state.driving?carGround:playerGround}),world,quality,paused:state.paused,advance:false});
  const local = position => nycMode ? world.toRender(position) : position;
  const playerPosition=local({...state.player,y:state.player.y+playerGround}), carPosition=local({...state.car,y:carGround});
  player.position.set(playerPosition.x,playerPosition.y,playerPosition.z); player.rotation.y = state.player.yaw;
  player.visible = !state.driving && !settings.firstPerson;
  car.position.set(carPosition.x,carPosition.y,carPosition.z); car.rotation.y = state.car.yaw;
  car.visible=!nycMode || world.groundHeight(state.car.x,state.car.z)!==null;
  if(nycMode) for(const entity of [...traffic,...pedestrians]) { if(!entity.model.visible)continue; const q=local(entity); entity.model.position.set(q.x,q.y ?? 0,q.z); }
  const door = car.getObjectByName('door_FL'); if (door) door.rotation.y = Math.sin(doorTime / .65 * Math.PI) * .85;
  if(!nycMode) {
  scene.background.setHex(night ? 0x101c2c : wet ? 0x78848b : 0xa6b8c5); scene.fog.color.copy(scene.background);
  scene.fog.density = wet ? .009 : night ? .007 : .0038;
  sun.intensity = night ? .13 : wet ? 1 : 3;
  ambient.intensity = night ? .4 : wet ? 1.3 : 1.4; scene.environmentIntensity = night ? .25 : .65;
  sun.position.set(p.x - 35, 65, p.z - 30); sun.target.position.set(p.x, 0, p.z);
  }
  rain.visible = !nycMode && wet;
  if (!nycMode && wet) {
    rain.position.set(p.x, 0, p.z);
    if (!state.paused) for (let i = 1; i < rainPositions.length; i += 6) { rainPositions[i] -= dt * 18; if (rainPositions[i] < 0) rainPositions[i] += 25; rainPositions[i + 3] = rainPositions[i] + .65; }
    rainGeometry.attributes.position.needsUpdate = true;
  }
  const renderP=local(p);
  const yaw = state.driving ? state.car.yaw + state.orbit * .25 : state.orbit;
  target.set(renderP.x, (state.driving ? 1.1+carGround : 1.35 + playerGround) + (state.player.y || 0) * Number(!state.driving), renderP.z);
  const distance = state.driving ? settings.distance + 2 + Math.abs(state.speed) * .055 : settings.distance;
  desired.copy(target).add(direction.set(-Math.sin(yaw) * distance, 1.25 + state.pitch * distance, -Math.cos(yaw) * distance));
  if (settings.firstPerson) { desired.set(renderP.x, state.driving ? 1.35+carGround : 1.67 + state.player.y + playerGround, renderP.z); target.copy(desired).add(direction.set(Math.sin(yaw), -.07, Math.cos(yaw))); }
  else {
    direction.copy(desired).sub(target).normalize(); ray.set(target, direction); ray.far = target.distanceTo(desired);
    scene.updateMatrixWorld(); const hit = ray.intersectObjects(world.collisionMeshes, false)[0];
    if (hit) desired.copy(target).addScaledVector(direction, Math.max(.6, hit.distance - .25));
  }
  if (!cameraInitialized) { camera.position.copy(desired); cameraInitialized = true; }
  else camera.position.lerp(desired, 1 - Math.exp(-dt * (state.driving ? 5 : 12)));
  camera.lookAt(target); const fov = state.driving ? 62 + Math.min(10, Math.abs(state.speed) * .3) : 62;
  if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * .08; camera.updateProjectionMatrix(); }
  if (ao.enabled || bloom.enabled) composer.render(); else renderer.render(scene, camera);
  sceneDirty = false;
  metrics.renderedFrames++;
  metrics.frames.push(rawDt * 1000); if (metrics.frames.length > 120) metrics.frames.shift();
  metrics.frameMs = metrics.frames.reduce((a, b) => a + b, 0) / metrics.frames.length; metrics.fps = 1000 / metrics.frameMs;
  metrics.drawCalls = renderer.info.render.calls; metrics.triangles = renderer.info.render.triangles;
  if (now - lastHud > 200) {
    lastHud = now; drawMap(p);
    $('#status').textContent = state.driving ? `${Math.round(Math.abs(state.speed) * 3.6)} km/h · ${state.gear} · E to exit when stopped` : Math.hypot(state.player.x - state.car.x, state.player.z - state.car.z) < 4.5 ? 'E · Enter sedan' : 'Port Meridian · On foot';
    $('#district').textContent = nycMode ? world.nearestRoad(p)?.name || 'NEW YORK CITY' : p.z < 0 ? 'FOUNDRY QUARTER' : 'HARBOR RESIDENTIAL';
    if(nycMode) { if(!state.driving) $('#status').textContent=Math.hypot(state.player.x-state.car.x,state.player.z-state.car.z)<4.5?'E · Enter sedan':'New York City · On foot'; updateInspector(p); }
    $('#performance').textContent = `${Math.round(metrics.fps)} FPS · ${metrics.frameMs.toFixed(1)} ms`;
    $('#stamina').value = state.stamina;
  }
  if (!embeddedGameplay && now - lastSave > 30000 && !state.paused) { lastSave = now; save(); }
}
requestAnimationFrame(frame);

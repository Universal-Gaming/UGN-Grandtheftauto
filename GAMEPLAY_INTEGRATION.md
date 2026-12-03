# Gameplay integration contract v1

## Published-entry integration

Publication was authorized on 2026-12-03. The integrated public builder now emits
`public/gameplay/` beside the preserved licensed original mode. The source and
licenses are shared, and a generated `world.html?gameplay=1` opts into native
hooks. Earlier notes below about isolated-only packaging describe the original
gameplay development checkpoint.

The embedded renderer exposes acknowledged `gameplayControls({held,axes})`,
`gameplayInteract()` and `gameplayRestore({position,heading})`, plus the existing
`setPaused` and `applySettings`. Controls arrive once per parent frame; native
physics consumes held keyboard/touch actions and normalized analog inputs.
Native polling/keyboard handlers and its legacy save writer are disabled only
for the embedded entry. Standalone Original City keeps its existing behavior.
Restoration validates collision, clears vertical velocity and resets the camera.
Native pause handles dirty rendering while menus own focus. Startup/context-loss
errors produce visible recovery actions. Graphics/camera settings validate their
supported ranges before reaching the renderer. Missing world capabilities stay
disabled. No second renderer, asset pipeline or physics implementation is added.

Both prior status documents were retained when resolving their add/add conflict.
The existing Pages workflow remains unchanged; its original browser gate now
also invokes gameplay unit and production-package browser checks. Public builds
exclude test adapters, extracted data and generated evidence. The old independent
preview builder now delegates to the licensed public builder so QA exercises the
same package that Pages deploys.

The optional local entry is `web/gameplay/index.html`, packaged by
`node tools/build-gameplay.mjs`. It does not change `web/original/`, the classic
viewer, existing menus, physics, asset extraction, or Pages publishing. The
builder puts an isolated copy in ignored `artifacts/gameplay-web/`. No gameplay
code is added to the public build. Do not merge or deploy this branch yet.

## Authoritative state and lifecycle

`createGame({adapter,state})` in `web/gameplay/core/game-state.mjs` owns gameplay
state. UI reads `game.state`, calls `game.act(type,payload)`, and subscribes through
`game.subscribe(listener)`; the returned function unsubscribes. Only the engine
mutates economy, inventory, progression, missions, and ownership. `tick(seconds)`
rejects nonfinite, negative, or greater-than-one-second steps. The UI uses a
bounded real-time delta and limits HUD/map draws to 10 Hz. `game.destroy()` clears
listeners and requests removal of owned active entities and police.

Renderer position, movement, vehicle physics, animation, traffic, and native
stamina remain renderer-owned. The legacy adapter samples position read-only
and estimates walking velocity; it never implements movement physics. Gameplay
health/armor are separate from renderer damage until the renderer sends events.
The renderer's old cosmetic money/health fields are not used by the gameplay HUD.

The former `state.mjs` exports now delegate to the v2 engine. Legacy `money` is
a read-only dollar view of authoritative `cash` cents. Legacy credit/spend
arguments remain whole dollars. Legacy save/load conveniences are now async
and use IndexedDB. Prefer the new engine and save manager for integrations.

## Renderer protocol

Attach this protocol to `window.ugnCity.gameplay`. Version 1 is synchronous:

```js
ugnCity.gameplay = {
  version: 1,
  capabilities: { snapshot: true, world: true, pause: true },
  snapshot() {
    return { ok: true, value: {
      position: { x: 0, y: 0, z: 0 }, heading: 0,
      velocity: { x: 0, y: 0, z: 0 }, vehicle: null,
      paused: false, nearbyVehicles: [], nearbyNPCs: [], police: []
    } };
  },
  world() { return { ok: true, value: worldDescription }; },
  request(name, payload) {
    if (name === 'pause') {
      // Freeze physics, player input, traffic, NPCs and simulation clocks.
      // Clear every held input; render the paused scene if supported.
      setPaused(payload.paused);
      return { ok: true, value: { paused: payload.paused } };
    }
    return { ok: false, code: 'unavailable', message: name + ' unavailable' };
  }
};
```

Advertise only implemented methods. Every call returns `{ok:true,value}` or
`{ok:false,code,message}`. A Promise, exception, malformed snapshot, invalid
coordinates, or missing acknowledgment is a failure. The sample coordinates
above illustrate the shape; production snapshots must read actual world state.
`createRendererAdapter(host)` validates and clones protocol data. A host without
the protocol gets a read-only legacy adapter over its published `state`,
`traffic`, and `pedestrians` fields, plus `setPaused` when it actually exists.

Coordinates use renderer metres: X/Z ground plane, Y height. Heading is radians,
zero faces +Z, positive turns toward +X. Velocity and vehicle speed are metres
per second; the HUD converts speed to km/h. Timers are seconds. Money uses integer
minor units (100 = one fictional dollar). Entity IDs must be stable strings for
their live session. Persistent owned vehicle IDs differ from renderer entity IDs.

Optional acknowledged requests:

| Capability | Payload / result |
| --- | --- |
| `pause` | `{paused:boolean}`; acknowledge applied pause state |
| `restorePlayer` | `{position:{x,y,z},heading}`; collision-safe placement |
| `controls` | `{held:[semanticAction],axes:{moveX,moveY,lookX,lookY,accelerate,brake}}` |
| `spawnEntity` | `{kind,position,model?,ownerId?,role?}`; return `{id}` after successful spawn |
| `removeEntity` | `{id}`; acknowledge actual removal |
| `moveEntity` | `{id,position,behavior}`; request movement through existing physics |
| `lineOfSight` | `{id?,from,to}`; return `{visible:boolean}` using world collision |
| `damage` | `{amount,source,origin,heading}`; resolve fictional hit detection |
| `animation` | `{kind,item?}`; kinds include fire and appearance |
| `sound` | `{kind}`; kinds include fire |
| `waypoint` | `{position}`; optional world marker visualization |
| `settings` | acknowledged supported renderer setting keys only |
| `visibility` | `{visible:boolean}`; renderer visibility integration |

World description: `{version,source,bounds,roads,buildings,markers,districts,graph}`.
Roads are `{id,from:{x,z},to:{x,z},width}`. Building footprints are `{x,z,w,d,h?}`.
Markers are `{id,name,category,x,y?,z}`. Districts are `{name,x,z}`. The legacy map
uses the original renderer's existing building source and street spacing, not a
decorative map. Geometry is not a routing graph: legacy `graph` is explicitly null.

Routing graph nodes are `{id,x,y?,z}` and directed edges are
`{id,from,to,modes:['pedestrian','vehicle'],closed?,oneWay?}`. Edges are directed
unless `oneWay:false`. A* respects closures/modes, recalculates after 5 m movement
or a mode change, and detects arrival within 4 m. The route distance is graph
edge length. Endpoint offsets are separate; direct distance is labelled direct.
No graph means no route or estimated road distance. Runtime closure revision
notifications and nearest-segment projection remain future work.

## Optional development bridge and input ownership

`tools/build-gameplay.mjs` copies the original HTML and injects `bridge.js` only
into its development `world.html`. The shared renderer module is unchanged.
The iframe's key events flow to one input manager in the parent. The bridge
synthesizes only acknowledged semantic keys for the renderer. Menus clear keys,
release pointer lock, take keyboard focus, and freeze applicable clocks. The
checkpoint renderer has no pause API: its frame callbacks are gated and the last
rendered scene is held. This local compatibility path freezes rendering as well
as simulation; a native protocol should keep rendering while paused.

Default controls: WASD movement, Shift sprint, Space renderer brake/jump when
supported, E mission interaction or vehicle entry/exit, F nearby service,
Escape pause, M map, Up phone, Tab inventory. Keyboard rebinding reaches the
renderer through the bridge. Touch buttons have independent pointer ownership
and cancellation. The checkpoint does not support on-foot jumping. Mouse/touch
camera gestures remain renderer-owned. Native touch controls are hidden only
in the optional entry to prevent duplicate control layers.

Gamepad polling has a dead zone, edge-triggered actions, digital movement,
menu focus/activation, and disconnect clearing. Synthetic gamepad tests pass;
physical hardware, analog camera/throttle/brake, multiple-controller handoff,
custom dead-zone settings and touch layout customization are not verified or
complete. The legacy bridge only applies held digital controls; do not advertise
full analog control on that bridge.

## Saves, rewards and restoration

IndexedDB database `ugn-gameplay`, store `slots`, schema version 2. Writes and
previous-save backups share one transaction. Reads validate nested state and
recover the previous valid backup. Incompatible schemas are rejected without
overwriting. Imports are capped at 4 MB and validated. Legacy
`ugn.gameplay.v1` data migrates into slot `legacy`; the original remains intact.
Legacy dollars become integer cents; completed arrival rewards cannot pay again.
Old unwitnessed heat timers are cleared rather than invented as current evidence.

Restoration must acknowledge player placement before replacing active state.
The development bridge rejects blocked coordinates and loading while driving.
Live entity handles do not survive reload: active owned records return to stored
garage records. Recreate physical vehicles through retrieval only after capability
support exists. Paused state and live police are not restored as world entities.
Mission stage, completion history and reward receipts are saved together. Generic
receipts are capped at 4096; at capacity new transactions fail explicitly rather
than discarding idempotency records. Longer-running campaigns need receipt
compaction with durable operation-specific histories.

## Capability gaps and integration checklist

Current checkpoint supports position/heading, existing driving, ambient population,
collision queries, source-derived map geometry, digital input and local bridge
pause/restore. It supplies no road graph, owned vehicle spawning/removal, physical
police/visibility, combat hit detection, character appearance, world audio or
graphics-setting acknowledgments. Corresponding world features are disabled or
state-machine/test-adapter foundations, never marked complete.

The six-star state machine accepts witnessed crime events and explicit visibility
observations. Unknown visibility never cools heat. LOS acknowledgments drive search,
pursuit and escape. Dispatch is capped at six units through spawn acknowledgments.
Arrests, witness perception, unit-position feedback, emergency services and a full
police movement simulation remain incomplete; no live police are available here.
Renderer authors should publish real unit snapshots before enabling dispatch.

The 15 original introductory missions use reach and explicit spatial interaction
objectives; three repeatable walking jobs work. They do not claim animated mission
NPCs or physical parcel models. Taxi, race and recovery jobs show capability gaps.
Inventory discard removes an item; physical dropping/collection is not implemented.

Next integration steps:

1. Supply a genuine directed road graph and dynamic-closure revision signal.
2. Implement native pause and input ownership with acknowledgment.
3. Supply stable entity IDs, current police poses, collision LOS and spawn/removal.
4. Connect gameplay damage, NPC witnesses, vehicle condition and crime events.
5. Connect animations/audio/settings individually, then validate against real assets.
6. Run the local tests and compare graphics changes before any approved merge.

No merge was performed. Graphics main advanced independently to `e8e924f` during
this work. Both branches added `DEVELOPMENT_STATUS.md`, an expected add/add conflict:
combine both reports rather than replacing either session's evidence. The newer
`web/original/`, build tooling, package files and existing CI belong to graphics;
this branch adds independent files and changes only its existing gameplay state
entry. The same complete gameplay Chromium suite passed against a read-only copy
of that newer renderer, including its licensed models/textures. This exposed and
fixed synthetic keyboard targets: native events must originate on the renderer
canvas, whose event target implements Element.matches. Native input/gamepad
ownership and the unavailable capabilities above still require coordinated work.

To reproduce the read-only check without merging:

```powershell
node tools/build-gameplay.mjs --original-source ../../web/original
node test/gameplay-browser.mjs
```

The source argument here is relative to the nested isolated worktree. For a
different checkout, pass the absolute `web/original` directory of the graphics
checkout. This copies into ignored local output and never edits the source. Run
the normal builder without that flag to return to this branch's own renderer.

New CI has read-only repository permissions and no deployment job. Existing
automation files, MIT attribution and proprietary asset exclusions are untouched.

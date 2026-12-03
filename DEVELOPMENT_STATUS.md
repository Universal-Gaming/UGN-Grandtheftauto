# NYC implementation checkpoint — 2026-12-03

## Completed local citywide foundation

The complete local compilation and five-borough browser verification pass:
33,672 tiles, 1,082,879 retained real footprints, 136,909 road parts and 171,195
directed navigation edges. Exactly 35 official placeholder footprints were
excluded. Accuracy tiers: C=1,082,188; D=691; A/B=0. Verified connected bridges,
tunnels and completed landmark models remain zero.

The complete local world now includes authoritative planimetric surfaces as well.
Its advertised files total 4,444,967,455 bytes including the manifest; base
footprint/road tile bytes remain unchanged.
Master SHA256: `b5711c6416dc0a0ae0d3222a81ae82e44dcc28dfddf7eaaccf6f7178f33238bb`.
Full validation covers canonical/gzip hashes, every retained footprint/road,
heights/units and 602,793 shared DEM samples. Large-world coastline checks sample
1/257 vertices deterministically; mask generation also passed 4,096 independent
polygon controls. All 2,157,945 source elevation samples exist.

The actual browser loaded source streets/buildings in all five boroughs with
at most 25 resident tiles, no budget excess and zero browser/network errors.
It preserved zero cash, health and stamina, restored on-foot saves with a distant
parked car, and restored driving saves whose entry point was in another borough.
Transitions freeze rendering while residency changes. Failed destinations restore
the original tiles; weather placement follows origin shifts in the same frame.
Traffic yields to vehicles/player and collides with the player mover. Populations
reseed after coordinate relocation/load to avoid overlap with restored positions.

Verified source-road positions (pause → Geographic inspector → load position):

| Borough | Latitude | Longitude |
| --- | ---: | ---: |
| Manhattan |40.780658815|-73.976417986|
| Bronx |40.849344838|-73.849434665|
| Brooklyn |40.653394464|-73.937357706|
| Queens |40.669912201|-73.835514394|
| Staten Island |40.569986265|-74.151768979|

NYC browser checks also cover actual vehicle entry, source-road driving, braking
and exit, local directed routes, saves, geographic rejection, floating origin,
rain/reflections, night and map. Wall-clock checks guard the configured frame cap.
Full-city Medium/1280×720 diagnostic samples under concurrent software-GPU test
load ranged about 7–57 FPS on the RTX 4060 Laptop; performance acceptance remains
open. These short stationary samples do not establish full-city smoothness.

The Windows launcher selects this complete local city when present and reuses an
unchanged verified build. `npm run build` always performs full validation.
GitHub has source, tools, branding and the verified 25-tile region; large exports
stay local. No new public release or large-data hosting has been performed.

Next visual work: architectural assets/landmarks, water/land-use surfaces, detailed streetscape and
verified crossings. Reference-quality graphics and inter-borough driving remain
incomplete. The earlier code checkpoint below is retained as an implementation
record.

## Authoritative surface layer

All 104,961 Roadbed and 50,865 Sidewalk originals are now preserved, including
34,739 holes and original WGS84/projected rings. These derive from 2022 imagery
published as geometry updates in 2024; their age remains explicit alongside the
2026 CSCL snapshot. Complete originals occur once in 156 lossless gzip packs.
Indexed display meshes contain 31,204,292 positive-area triangles, clipped to
the 33,672 cells without simplifying the source rings. Full validation passed
42,685,159 hole-exclusion checks. One rounding-generated zero-area face was
removed from one derived sidecar; no positive area or original was removed.
The real numerical case is a permanent regression fixture.

Runtime surfaces drape only on real land DEM triangles near verified-at-grade
CSCL support. Unsupported regions are omitted and counted. This adds no bridge
deck, tunnel profile or navigation connectivity. Physical official sidewalks
support ambient actors, while unknown pedestrian-access metadata stays unknown;
actors stop at missing sidewalks and unverified crossings.

The committed 25-tile pilot contains 417 roadbed/187 sidewalk originals with
168 holes and 95,308 display triangles. Combined base/surface variants are
16,774,053 bytes, under 20 MiB. Pilot master SHA256:
`642c1bf103b884c5fde2a5d14cc24c3d9d1b4c042837911d2d3a1f72e234901e`.
Actual browser checks verify an official Wall Street intersection, curved
sidewalk corners without the former crossing ribbon, DEM offsets, source hashes,
capture vintage, original holes, omitted unsupported surfaces and day/rain.
Normal errors/failed requests: zero. Source/format/license and resume details
are in [surfaces](docs/world/surfaces.md) and
[planimetric acquisition](docs/world/planimetric-surfaces.md).

Windows local builds serve the verified large dataset directly rather than
copying it again. The manifest is pinned by hash, live source changes return an
actionable restart response, and unchanged clean builds are reused. Static
exports still copy their assets normally. Local HTTP/Chromium checks cover both
root and GitHub Pages prefixes, mapped folders with spaces and gzip integrity.

## First code checkpoint

Work is on `codex/nyc-world-foundation-20261203`, based on `e4cd763`.
This section describes the new NYC work; the existing main/public release below
remains available. No workflow definitions, public deployments, scheduled
automations or paid infrastructure were changed for this checkpoint.

The full [NYC brief](NYC_IMPLEMENTATION_BRIEF.md) remains the final scope.
Five real borough boundaries measure 782.557571 km² land and 1212.840672 km²
including water, using WGS84 ellipsoidal area. Runtime coordinates use projected
metres (EPSG:32618), 256 m cells, double precision state and a floating origin.
The projection implementation matches independent ArcGIS controls within
0.000155 m; this arithmetic check does not imply survey accuracy.

The tracked region is 25 Lower Manhattan tiles, 529 measured-source footprint
parts (524 Tier C, 5 missing-height Tier D), 754 street parts, 559 directed edges,
and USGS terrain. All façades remain estimated. Its canonical assets are
7,159,293 bytes plus 333,018 bytes of gzip tile alternatives. Manifest SHA256:
`84ed76cd10d0db2f582f9749de84d2ceeb55df054be1eaa8964223201e9c3965`.
The importer preserves original coordinates, polygon holes, multipart IDs,
source heights/units and cross-tile owners. SHA/size, source shape, elevation,
coastline membership and shared DEM seam checks pass. A repeated cached import
produces the same manifest hash and preserves unchanged files.

Full-city source acquisition is complete and verified locally: 1,082,914 unique
building records and 122,353 street OBJECTIDs, totalling 201,233,080 gzip bytes.
A separate citywide 32 m output DEM contains 2,157,945 actual elevation samples;
it uses coarser underlying 1-arcsecond products, not citywide 1 m LiDAR.
At the first code checkpoint, 92/144 bounded chunks had compiled into 22,656
tiles. Compilation continues toward 33,672 grid cells. Raw sources and large
compiled artifacts stay ignored under `artifacts/nyc-citywide/`. See the exact
resume commands and source receipts in [citywide acquisition](docs/world/citywide-acquisition.md).
Downloaded records and generated coarse geometry are separate from finished
playable/visual coverage.

NYC runs at `/original/?world=nyc` with its own settings and saves. It streams
hash-verified compressed tiles, builds geometry in two workers, unloads unused
resources, budgets residency, collides against actual footprint rings, and uses
real directed streets for local traffic, pedestrians and coordinate routes.
Missing tiles/water/unsupported grades block traversal rather than inventing a
city. The inspector shows source tiers/IDs, geographic coordinates, elevation,
tile state, memory estimates and coverage. The map displays all five source
boroughs; coordinate routes use the resident graph only.

Original UGN SVG branding, estimated facade atlases, concrete maps, frames and
checked street props are included. Continuous weather transitions, wind-driven
rain, wetness accumulation/drying, a seasonal solar approximation, day/night
lighting, moving sky clouds and a bounded actual-scene puddle reflection are
implemented. Six preset/custom graphics choices are available. This is
simulated weather, not a live weather feed.

Verification: source syntax, geographic/hash/license checks, weather tests,
projection/holes/road-grade tests, streaming corruption/retry/disposal tests,
and actual NYC browser tests pass. Browser checks cover walking, separate
saves, coordinate rejection/loading, real-road routes, floating-origin travel
with zero player/car displacement error, rain/reflections, night and map.
Normal runtime errors/failed requests: zero. The pre-existing Original City,
25 gameplay tests, gameplay browser and production input/save regressions pass.
Independent 844×390 touch, pause focus/inert/Escape, form and brand checks pass.

A warmed 32-frame NYC Medium sample at 1280×720 on this RTX 4060 Laptop measured
60.37 FPS / 16.57 ms, 724 draw calls and 1,146,488 triangles. This short stationary
sample is not a full-city or worst-case performance guarantee. Forced SwiftShader
Low compatibility worked, but the mixed UI run was about 0.95 FPS; CPU rendering
is not a playable performance result. Local evidence is ignored in `artifacts/`.

Open acceptance work: reference-level architecture/material variety, original
landmarks, verified bridge/tunnel decks and connectivity, detailed sidewalks,
land-use surfaces/parks, citywide fine terrain/shoreline clipping, population
behavior, expanded animation/audio and full-route/performance traversal.
The references are quality targets, not redistributed licensed production art.
Neither image-quality parity nor a finished full-scale NYC game is claimed.

Run `npm.cmd run build`, `npm.cmd run test:original` and
`npm.cmd run test:nyc-ui`. For a completed local citywide compilation set
`UGN_WORLD_SOURCE_DIR=artifacts/nyc-citywide/compiled`, build, then run
`npm.cmd run test:citywide`. The Windows sync helper supports the explicit
feature branch; no new mode is published by that branch.

---

# Integrated gameplay release

The user authorized publication to the existing GitHub Pages site on 2026-12-03.
This release combines graphics main `19f7c3f` with gameplay `e499bc6`, preserving
both development reports below. Their statements about separate branches and
non-deployment describe earlier checkpoints and are superseded by this release.

The public menu now opens `./gameplay/`; the existing `./original/` mode and its
saved progress remain available. The public builder uses the same 17 reviewed
assets, bundled runtime, decoder notices and MIT attribution for both entries.
No extracted Rockstar files, local evidence or test adapter enters the package.
The embedded renderer entry carries the release revision in its URL, so a cached
standalone renderer cannot bypass the new input/save hooks. `version.json`
records the deployed commit for post-publication verification.

The optional `?gameplay=1` renderer contract gives the gameplay shell ownership
of input and IndexedDB saves. Native physics, animation, camera and assets remain
renderer-owned. Embedded native autosave is disabled so `ugn-save` is preserved.
Native acknowledged pause, restore, held controls and analog axes replace the
development-only frame freeze. Supported graphics/camera settings are exposed;
unsupported road routing, entity spawning and combat remain explicitly unavailable.

Local release checks: source syntax passed, 25 unit/integration tests passed,
all 17 asset hashes/licenses validated, `npm audit` found zero vulnerabilities,
the licensed public build passed, and both Original City and desktop/mobile
gameplay browser regressions passed against that exact public package under
`/UGN-Grandtheftauto/`. Additional production checks passed for shared gamepad
ownership, sustained analog camera/throttle, V/Alt/Control, paused settings/timers,
collision-safe restore with cleared vertical velocity/camera reset, and preservation
of the standalone save. Normal browser errors/failed requests: zero. A deliberately
blocked player model produced visible Reload/Return recovery in 377 ms. Evidence
is in `artifacts/gameplay-production/`; generated evidence remains ignored.
It retains the graphics session's Linux software-GPU QA fixes and uses the same
bounded 800×450 desktop viewport for software-only gameplay checks. Hardware and
mobile coverage, models, interactions and assertions remain present. The earlier
preflight at `57c79b5` used the older `a649a66` Linux fixtures and is superseded.

Reproduce with `npm ci` when dependencies are missing, `npm run check`,
`npm run build`, and `npm run test:original`. The original regression command
also gates gameplay unit/browser checks before the existing Pages workflow may
publish. Existing workflow permissions, security gates and deployment protections
are unchanged. `node tools/serve-gameplay.mjs` previews the production package at
`http://127.0.0.1:4176/UGN-Grandtheftauto/gameplay/`.

Full-game acceptance remains open for the documented road graph, physical police,
combat, owned-vehicle spawning, expanded activities and real device/browser work.
This publication is the tested playable development build requested by the user.

---

# UGN Original City development status

Updated 2026-12-03. This is a verified first playable vertical slice, **not completion of the master development brief or a claim of GTA IV graphical quality**.

## Repository and Windows synchronization

Source: https://github.com/Universal-Gaming/UGN-Grandtheftauto

Cloned the complete main-branch repository, including its Git history, into the requested Windows folder. Starting revision: `664d7d26939c3c2114658a7dc8350e7c347ba64a` (Apply tested dependency security repair). The implementation milestone commit is recorded below. Local generated dependencies, public build and test screenshots remain ignored; source and licensed assets are versioned together.

Double-click `start-windows.cmd` to build and serve the original game at http://127.0.0.1:4174/. `sync-windows.ps1` checks the target repository and performs a clean, fast-forward-only fetch/merge. `-Push` additionally installs, checks, audits, builds and browser-tests before pushing committed changes. It never commits changes automatically, resolves conflicts, or force-pushes. See [WINDOWS.md](WINDOWS.md).

## Audit and baseline

Reviewed the repository inventory (97 tracked files at baseline), original renderer/city/menu/tests, source checks, package and lockfile, all Actions workflows, extractor project/setup boundaries, and classic viewer layout. The original renderer constructed the player and vehicles from boxes/spheres and repeated primitive facades. Baseline Chromium screenshots were captured and visually inspected in `artifacts/baseline/`; baseline reported 962 draw calls and 164,860 triangles in its initial view. No baseline runtime errors occurred. Those counts are contextual, not a performance comparison: the replacement renders substantially more detailed assets and shadows.

The classic extraction setup requires GTAIV.exe in the parent folder and cannot run from this website folder. It remains available without modification to the extractor or proprietary assets. Classic runtime tests and local .NET compilation were not executed; this machine has no extracted game data or converter checkout. The existing Windows CI retains its pinned RageLib checkout and .NET compilation gate.

## Milestone coverage

| Master milestone | Verified work | Status |
| --- | --- | --- |
| 1. Audit/baseline | Source inventory, original paths, screenshots and security audit | Completed for original mode; classic runtime unavailable |
| 2. Asset/PBR renderer | Local GLB loaders, asynchronous cached promises, Meshopt, KTX2/Basis, Draco support configured, PBR maps, HDR environment, ACES, shadows, fog, SSAO/bloom presets | First slice complete; Draco itself has no fixture |
| 3. Rigged character | Textured human, 55 skin joints, authored idle/walk/look/wave clips, independently cloned rigs, mixer crossfades | Partial; bespoke run/jump/crouch/driving/damage/swim clips pending |
| 4. Vehicles | Detailed fictional sedan and taxi, rolling/steering wheels, steering wheel, door interaction, acceleration/reverse/braking, wet handling, bounded collision checks | Partial; arcade model, no Rapier/suspension/damage solver |
| 5–6. District/roads | Two architectural modules across 16 blocks, storefronts/balconies/HVAC, PBR asphalt, curbs/crosswalks, lamps/benches/hydrants | First slice; repeated layout and plain sidewalks need further art work |
| 7. Population | Pooled actor/traffic objects, lane following, following distances, timed stop phases, walking rigs, density presets | Partial; no intersection turns, crosswalk routing or police simulation |
| 8. Atmosphere/audio | Selectable clear/rain and day/night, wet materials, fog, night window/lamp emission | Partial; no continuous day cycle, thunder or audio |
| 9. Streaming | Distance-limited district render residency, cached media, shared geometry/textures, instanced road details | Partial; entire 13.02 MiB asset bundle still preloads; no network/memory eviction |
| 10. Gameplay/persistence | Walk/sprint/jump movement, stamina, drive/enter/exit, safe exits, device save/load/continue, minimap/full-map view | Partial; no missions, shops, inventory, economy, wanted levels, GPS or swimming |
| 11. Interface | UGN menu, continue/new/free roam, controls/credits, pause/settings, save/load, minimal HUD | First slice; no audio/custom preset/advanced accessibility menu |
| 12. Input/mobile | Mouse orbit/zoom, camera collision and smooth follow, first-person setting, touch movement/actions, gamepad polling | Chromium emulation verified; physical controllers and Safari/iOS/Firefox pending |
| 13. Performance | Four functional presets, resolution/shadows/draw distance/densities, lower-detail NPC assets, measured frame intervals | Partial; no claim of universal 60 FPS or automatic runtime adaptation |
| 14. Tests/security | Source/asset/build checks, physics tests, actual Playwright Chromium regressions, missing-model fault test, npm audit zero findings | Original-mode checks pass; see limits below |
| 15. GitHub Pages | Public-only build with local runtime/decoder/assets; gated Pages workflow | Deployment state tracked by the linked Actions workflow below |

## Test evidence

- `npm run check`: passed, 51 JavaScript sources checked.
- `node tools/check-assets.mjs`: passed, all 17 media files match SHA256 and licensing records.
- `node tools/build-public.mjs`: passed. Includes locally bundled Three.js 0.185.1, loaders/decoders and all manifest assets; excludes classic `web/assets/`, `web/data/`, credentials and test evidence.
- `node test/original-physics.mjs`: passed swept movement/wall bounds, distant interaction rejection, moving-car exit rejection, acceleration/braking, safe exits, wet grip, jump landing and stamina behavior.
- `node test/original.mjs`: passed actual Chromium-based Edge 158 at the `/UGN-Grandtheftauto/` deployment prefix. Checked menu/loading, rig movement, walking, orbit camera, vehicle entry/displacement/steering/braking/exit, ambient movement, all four presets, rain/night, persisted save/continue/load, emulated gamepad, held touch movement, mobile interaction, and injected missing-model failure. Normal pages produced zero console/page/network errors and no external runtime requests.
- Screenshots in ignored `artifacts/original/`: menu, street, driving, rain, night, mobile and missing-asset error. They were visually inspected. Models clearly improve on the primitive baseline, but the face, sidewalks, environmental variety and skyline remain below the master visual target.
- Desktop final sample after frame-limiter correction: 40 **actual rendered-frame** intervals, Medium, 1280×720 headless Edge 158 on RTX 4060 Laptop / D3D11: mean 16.35 ms, p50 20.0 ms, p95 20.2 ms, about 61.2 FPS over this short sample (target 60). Initial compilation/loading frames and mobile were slower; the rolling in-game average still included startup stalls (88.24 ms). This short warmed sample is not a hardware benchmark or guarantee. Raw requestAnimationFrame callbacks are excluded when no game frame rendered.
- `npm audit`: zero vulnerabilities after the narrowly scoped glob 15.0.0 / minimatch 11.0.10 override. Real glTF CLI inspect and bench optimization passed without downgrading CLI 4.5.0. Evidence is in ignored `artifacts/security-*`; rationale in [SECURITY.md](SECURITY.md).
- Windows launcher smoke: menu, original game page, sedan GLB, bundled Three.js and Basis WASM returned HTTP 200. Safe sync refused a dirty checkout as intended. The temporary test server was stopped.
- Real `sync-windows.ps1` run passed repository/remote/upstream validation and safe fast-forward handling against GitHub; it correctly retained and reported the verified local commit while it was ahead of remote main.

### CI portability correction

The first pushed Windows CI passed, including .NET compilation, but the Linux
software GPU stalled browser screenshots while continuous WebGL rendering kept
submitting work. Pages correctly refused deployment. The renderer now detects
SwiftShader/llvmpipe and selects Low/30 FPS by default on a new device, while
respecting saved choices. Screenshot QA explicitly holds the last rendered frame
until capture completes. High/Ultra shader checks use a bounded viewport, and
normal captures retain full resolution. Tests now close the desktop context
before mobile QA and wait for preset residency changes to reach the next frame.

The complete browser suite passed locally with **forced SwiftShader**, including
all screenshots and missing-model handling, with zero normal-page errors.
Forced software rendering is functional but slow: the measured sample was
8 rendered intervals over about 15 seconds, mean 1,932.9 ms (about 0.5 FPS) on
this Windows SwiftShader/Vulkan driver. This is explicitly not a playable
performance claim. The hardware/browser path measured above is separate.
The HUD now records uncapped wall-clock frame times; simulation delta remains
bounded for collision stability. Renderer identity accompanies performance
evidence in `artifacts/software-renderer-results.json`.

The fractional frame-limit timing now carries forward instead of resetting to
the current display tick, preventing a 60 FPS limit from becoming 50 FPS on a
100 Hz display. The full hardware browser suite passed again after this fix;
its evidence is preserved in `artifacts/hardware-renderer-results.json`.

The next Linux run reached and passed screenshots, movement, driving and
population checks, then exposed headless-shell scrolling timeouts when opening
the pause menu. Pause now holds the rendered scene and redraws only when a
setting or viewport changes. QA uses the documented full Chromium headless
channel (matching normal Chrome/Edge behavior) and real pointer coordinates for
the fixed pause button. Jobs are bounded to 15 minutes. Escape handles focused
menu controls and resume returns focus to the game canvas. Full-map centering
and the driving heading indicator were corrected as part of this input review.
The browser mode is described in the [official Playwright browser documentation](https://playwright.dev/docs/browsers#chromium-new-headless-mode).

Full Chromium 151 also exposed its documented no-store/stream reporting bug:
model bodies parsed successfully but DevTools reported some as ERR_ABORTED.
The static test server now sends explicit Content-Length and no-cache
revalidation, rather than the test-only no-store policy. Network failures remain
strict, including aborted requests; none are silently filtered. See the
[upstream reproduction](https://github.com/microsoft/playwright/issues/42742).

The final full Chromium 151 hardware suite passed all checks, including focused
pause controls / Escape resume, without any browser or request errors after
the cache-policy correction. Its 40-frame warm sample on RTX 4060 Laptop was
16.60 ms mean / 20.10 ms p95 (about 60.3 FPS); startup was slower. Evidence is
preserved separately in `artifacts/chromium151-hardware-results.json`.

The first Pages deployment succeeded at `a649a66ee7ff59be04c72f1b57f780bdaea8b037`.
A separate Linux run still timed out measuring controls while its software GPU
was saturated. Software-only gameplay QA now uses an explicit 800×450 viewport;
hardware QA keeps 1280×720. The test holds the last rendered frame only while
measuring UI, then sends real mouse/touch input and resumes simulation. Camera
input coordinates scale with viewport size, and vehicle interaction has its own
nearby starting position after the walking assertion. No gameplay assertion or
licensed asset was removed. Tall pause menus align to the top of their scroll
container. The complete hardware suite passed again; evidence is in
`artifacts/final-hardware-results.json` (short warm sample about 59.3 FPS).

## Known limits and next executable task

The full master brief remains open. The driver is hidden while seated; there is no seated rig pose. Sprinting accelerates the walk clip, and jumping moves the model without an authored jump clip. Two imported buildings repeat across a simple grid. Bounds use a collision envelope, not mesh-accurate vehicle physics. All model media are CC0 with individually recorded source evidence; model copyrights, decoder licenses and upstream MIT attribution are preserved.

Next: author and verify realistic run/jump/enter/drive animation clips for this exact rig, then replace the flat sidewalk material with a licensed concrete PBR set and profile/merge architectural draw calls. Add camera/streaming-specific regression assertions and physical browser/device coverage before expanding districts. Do not claim the visual target complete from automated checks alone.

## Verified commits and deployment

- Baseline: [`664d7d26939c3c2114658a7dc8350e7c347ba64a`](https://github.com/Universal-Gaming/UGN-Grandtheftauto/commit/664d7d26939c3c2114658a7dc8350e7c347ba64a).
- Verified implementation: [`ddafcd0d79e6f3abaf55e6bc90044315fe360313`](https://github.com/Universal-Gaming/UGN-Grandtheftauto/commit/ddafcd0d79e6f3abaf55e6bc90044315fe360313), including the tests and evidence described above.
- Initial software GPU capture/frame timing correction: [`e8e924fe6f884f9dcae3872af8b7fd125d197241`](https://github.com/Universal-Gaming/UGN-Grandtheftauto/commit/e8e924fe6f884f9dcae3872af8b7fd125d197241). The remaining Linux menu issue from that revision is addressed by the pause/full-Chromium correction above; consult the latest workflow result before describing public deployment as verified.
- Verified pause/input/full-Chromium and test-server correction: [`41853cd01c20b5a9b78803fd74a4d41ac34bc1e4`](https://github.com/Universal-Gaming/UGN-Grandtheftauto/commit/41853cd01c20b5a9b78803fd74a4d41ac34bc1e4). The public build retains every licensed asset and strict error checking; no gameplay assertions were skipped to make the gate pass.
- Verified bounded software-QA fixtures and menu alignment: [`4589f5d422403c5261c48a0f33999aba39e4f7da`](https://github.com/Universal-Gaming/UGN-Grandtheftauto/commit/4589f5d422403c5261c48a0f33999aba39e4f7da).
- The live deployment is gated by the [Original City Pages workflow](https://github.com/Universal-Gaming/UGN-Grandtheftauto/actions/workflows/pages.yml). Check its latest main-branch run when matching a commit to https://universal-gaming.github.io/UGN-Grandtheftauto/; a source push alone is not deployment success.

---

# Gameplay development status

Branch: `ugn-gameplay-ui`, isolated worktree `artifacts/gameplay-worktree` in the
shared Windows checkout. Base and latest pre-existing verified checkpoint:
`1231757ae09d92d9e5b95cf6f7923886521492bf`. Main initially inspected at `664d7d2`;
the separate graphics session subsequently committed through `e8e924f`.
Latest locally verified gameplay implementation:
`60fdd660da452799ec90b224c050c488cf0dd84a` (64 source checks, 24 unit/integration
tests, complete Chromium gameplay suite, checkpoint baseline and security gate).
Initial implementation: `e54fd9375615c4c64f1b61a2d20050dc2e0c5a50`.
Later documentation-only commits do not change that verified implementation.

The primary checkout remains on main with the graphics session's renderer,
physics, asset, build and CI work preserved (now committed by that session).
No merge, public
deployment, purchase, extraction, or modification of existing automations occurred.
No game files, generated browser evidence or third-party asset binaries are staged.

## Implemented and verified locally

- One authoritative validated v2 engine with events and cleanup; legacy entry delegates.
- Independent capability-detecting renderer adapter and deterministic test adapter.
- Optional development entry using the unchanged original renderer through a bridge.
- Live HUD cash, health/armor rings, six wanted stars, equipment, objectives and vehicle speed.
- Circular source-geometry minimap with north/player direction, services, vehicles,
  objectives, zoom and rotation; interactive searchable/filterable world map and waypoints.
- A* graph routing unit coverage; live GPS explicitly disabled without a road graph.
- Fifteen original introductory missions, prerequisites, stages, rewards and reload protection.
- Three repeatable walking jobs; unavailable vehicle jobs clearly labelled.
- Integer-cent economy, bank transfers near an ATM, bounded ledger and idempotency receipts.
- Spatial shop purchases, validated inventory, consumption, equipment/discard and filtering.
- Functional phone contacts, messages, banking, navigation, ownership, jobs and settings.
- Property/business purchases, active-play income, ownership and garage records.
- Health/armor, death/recovery, progression and fictional combat state foundations.
- Six-star witnessed crime/observation state machine with visibility-dependent search,
  pursuit, escape, reset and capped dispatch tested through the deterministic adapter.
- Main/new/continue/free roam menus, actual pause, focus transfer and repeated resume.
- Supported HUD/map/text/accessibility/interface-audio preferences persist.
- IndexedDB slots, transactional backups, corrupt-primary recovery, import/export,
  incompatible-schema protection and non-destructive legacy migration.
- Central keyboard input/rebinding, touch movement/cancellation, gamepad polling and cleanup.
- Independent gameplay CI with source/unit/browser/baseline/security checks and evidence upload.

## Milestone assessment

| Milestone | Actual status |
| --- | --- |
| 01 Inspection/contract | Local inspection, checkpoint baseline and v1 contract complete; graphics integration review pending |
| 02 State/lifecycle/input | Working engine and lifecycle; wider renderer event integration pending |
| 03 HUD/player | Connected and browser verified; incoming world damage and native stamina integration pending |
| 04 Map/GPS | Functional map and tested routing; genuine live road graph missing |
| 05 Missions | Fifteen reach/interact missions unit verified; first mission browser completed; wider objective types pending |
| 06 Economy/inventory | Connected transactions, shop and banking verified; physical item collection pending |
| 07 Smartphone | Eight connected applications; unavailable services explicitly described |
| 08 Police/emergency | Deterministic state foundations tested; physical integration, arrest and emergency AI incomplete |
| 09 Vehicles | Ownership/garage transactions tested; live spawning/retrieval unavailable |
| 10 Properties/jobs | Property/business records and three walking jobs work; broad vehicle activities pending |
| 11 Progression/combat | XP/levels/skills foundations; live hit detection/animation integration missing |
| 12 Menus/settings | Browser verified supported controls; broad graphics/audio settings unavailable |
| 13 Saves | Core migration/recovery verified in Chromium; quota failures mapped but real quota exhaustion untested |
| 14 Controls/browsers | Keyboard, rebinding and touch verified; synthetic controller coverage, hardware/Firefox/WebKit pending |
| 15 Performance | HUD/map frequency limits, bounded histories/entities and cleanup; comprehensive profiling pending |
| 16 Regression/integration | Local gameplay suite passes; entire product is not ready for integration acceptance |

## Reproduce from this worktree

Use Node 22+ and install the pinned dependencies with `npm ci` if missing. On
Windows PowerShell use `npm.cmd` if execution policy blocks `npm.ps1`. This local
checkout reused its parent's existing node_modules via a gitignored junction;
no dependency files were changed. The GTA extraction setup was not run because
this original-city gameplay work requires no game installation or converter.

```powershell
npm.cmd run check
node --test test/gameplay-core.test.mjs
node tools/build-gameplay.mjs
node test/gameplay-browser.mjs
node test/gameplay-baseline.mjs
npm.cmd audit --audit-level=high --package-lock-only
node tools/serve-gameplay.mjs
```

Open `http://127.0.0.1:4176/UGN-Grandtheftauto/gameplay/` after building and serving.
The existing viewer remains at `npm run serve` / `http://127.0.0.1:4174/` with
locally extracted game data. The optional development package does not include
that proprietary viewer data. Its menu link preserves access to the original menu;
launch the classic viewer from the original checkout server.

## Actual checks on 2026-12-03

- `npm run check`: passed (source file count recorded by the command).
- `node --test test/gameplay-core.test.mjs`: 24 tests passing, including atomic
  restoration of swapped bindings and repeat-purchase receipt handling. The
  browser also verifies binding persistence and two successive shop purchases.
- `node tools/build-gameplay.mjs`: passed, isolated output under ignored artifacts.
- `node test/gameplay-browser.mjs`: passed using installed Chromium Edge
  `158.0.4370.45`, desktop 1440×900 and touch landscape 844×390. The same full
  suite also passed against a read-only copy of graphics main `e8e924f`, including
  its GLTF models, textures and asset-loading lifecycle. Neither branch was merged.
- Browser verifies real movement, changing minimap, HUD rewards, paused renderer
  and clocks, map/waypoint/GPS unavailability, mission interaction without input
  leakage, phone/ATM, shop/inventory, settings, saves/recovery/migration/import,
  repeated pause/resume, native driving/braking/exit, rebinding and mobile cancellation.
  Fixed-step browser coverage also confirms actual IndexedDB autosaves are written
  again after starting a new game, with the interval based on the new session clock.
- Required gameplay browser asset requests and console/page errors: zero failures.
  Local model-texture blob URLs are permitted only for the preview's own origin;
  other external dependencies still fail the test. Screenshot capture holds the
  renderer's last frame to avoid flooding software GPUs.
- `node test/gameplay-baseline.mjs`: unchanged checkpoint original-city browser
  test passed (movement, car, population and mobile). Windows runner only selects
  installed Chromium Edge when Playwright Chromium is absent.
- Security audit: high-severity gate passed; 4 inherited moderate advisories in
  the existing `@gltf-transform/cli`/glob/minimatch tooling chain. No dependency
  downgrade or audit bypass applied. The separate graphics session is already
  modifying its dependency repair; coordinate before changing shared dependencies.
- The parent graphics checkout's licensed public build and source check passed.
  Its early in-progress browser suite failed a missing-model error-message
  assertion (loading text still read `47 / 56`); its files were left untouched.
  Its own newer status at `e8e924f` reports that suite subsequently passing after
  graphics-session fixes. That report is separate from our tested checkpoint.
- Classic extracted-world suites (`npm test`, walk, weapons, crowd, etc.) and .NET
  builds not run: no extractor/viewer changes and no installed proprietary data here.
- Linux CI passed for checkpoint `b42a5969dd2419a46ba4016743effb4ea0ce9cdc`:
  [Gameplay development](https://github.com/Universal-Gaming/UGN-Grandtheftauto/actions/runs/47096987151)
  and [Original City](https://github.com/Universal-Gaming/UGN-Grandtheftauto/actions/runs/47096987127).
  This includes fresh npm ci, source checks, unit tests, security audit, isolated
  build, actual Playwright Chromium, original baseline and screenshot artifacts.
  The binding fix also passed both remote checks at `f12b263`:
  [Gameplay development](https://github.com/Universal-Gaming/UGN-Grandtheftauto/actions/runs/47097622029),
  [Original City](https://github.com/Universal-Gaming/UGN-Grandtheftauto/actions/runs/47097622010).
  The subsequent autosave reset fix passes the local Chromium suite and will
  receive its own remote checks when pushed. No deployment trigger added.

## Evidence and remaining work

Ignored local screenshots and JSON: `artifacts/gameplay/` inside this worktree;
`artifacts/gameplay-with-graphics/` preserves the read-only graphics integration run.
Screenshots cover main menu, HUD, map/pause, missions, phone apps/contacts/banking,
shop, inventory, properties, businesses, vehicles, statistics, controls, settings,
saves, restored HUD, vehicle HUD and mobile HUD/phone. `results.json` contains
actual browser checks and persistence checks. Evidence is deliberately uncommitted.

Both branches independently added `DEVELOPMENT_STATUS.md`: expect an add/add
conflict and retain both the graphics status and gameplay status when approved
integration occurs. No renderer, asset, package, existing workflow, or menu file
was modified on this gameplay branch, so the remaining source additions are
isolated. The read-only overlay test passed against the newer original renderer,
but native protocol capabilities and full hardware/browser coverage remain
required before integration acceptance.

See `GAMEPLAY_INTEGRATION.md` for precise capability gaps. The next executable
milestone is native renderer v1 integration: publish real road graph data, native
pause/input acknowledgment, stable entity snapshots and collision LOS. Then add
physical police/owned-vehicle integration checks without replacing the renderer.
Other unfinished work includes full combat, arrests/emergency services, detailed
traffic/pedestrian schedules, public transit, expanded mission objective types,
character visuals, broad settings/audio, genuine hardware controller checks,
quota-exhaustion tests and cross-browser/performance coverage. This is a tested
development slice, not the complete requested production game.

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

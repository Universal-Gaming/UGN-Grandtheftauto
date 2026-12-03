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
- Desktop final sample: 40 **actual rendered-frame** intervals, Medium, 1280×720 headless Edge 158: mean 19.56 ms, p50 20.0 ms, p95 20.2 ms, about 51.1 FPS. Initial compilation/loading frames and mobile were slower; this brief sample is not a hardware benchmark or guarantee. Raw requestAnimationFrame callbacks are excluded when no game frame rendered.
- `npm audit`: zero vulnerabilities after the narrowly scoped glob 15.0.0 / minimatch 11.0.10 override. Real glTF CLI inspect and bench optimization passed without downgrading CLI 4.5.0. Evidence is in ignored `artifacts/security-*`; rationale in [SECURITY.md](SECURITY.md).
- Windows launcher smoke: menu, original game page, sedan GLB, bundled Three.js and Basis WASM returned HTTP 200. Safe sync refused a dirty checkout as intended. The temporary test server was stopped.
- Real `sync-windows.ps1` run passed repository/remote/upstream validation and safe fast-forward handling against GitHub; it correctly retained and reported the verified local commit while it was ahead of remote main.

## Known limits and next executable task

The full master brief remains open. The driver is hidden while seated; there is no seated rig pose. Sprinting accelerates the walk clip, and jumping moves the model without an authored jump clip. Two imported buildings repeat across a simple grid. Bounds use a collision envelope, not mesh-accurate vehicle physics. All model media are CC0 with individually recorded source evidence; model copyrights, decoder licenses and upstream MIT attribution are preserved.

Next: author and verify realistic run/jump/enter/drive animation clips for this exact rig, then replace the flat sidewalk material with a licensed concrete PBR set and profile/merge architectural draw calls. Add camera/streaming-specific regression assertions and physical browser/device coverage before expanding districts. Do not claim the visual target complete from automated checks alone.

## Verified commits and deployment

- Baseline: [`664d7d26939c3c2114658a7dc8350e7c347ba64a`](https://github.com/Universal-Gaming/UGN-Grandtheftauto/commit/664d7d26939c3c2114658a7dc8350e7c347ba64a).
- Verified implementation: [`ddafcd0d79e6f3abaf55e6bc90044315fe360313`](https://github.com/Universal-Gaming/UGN-Grandtheftauto/commit/ddafcd0d79e6f3abaf55e6bc90044315fe360313), including the tests and evidence described above.
- The live deployment is gated by the [Original City Pages workflow](https://github.com/Universal-Gaming/UGN-Grandtheftauto/actions/workflows/pages.yml). Check its latest main-branch run when matching a commit to https://universal-gaming.github.io/UGN-Grandtheftauto/; a source push alone is not deployment success.

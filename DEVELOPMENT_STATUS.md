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

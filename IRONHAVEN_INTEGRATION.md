# Ironhaven integration checkpoint

This branch preserves the complete supplied content package and implements the
first exterior gameplay loop. It does not complete all design phases as playable
systems. Main has not been merged, and no deployment was requested or performed.

## Branch coordination

- Integration branch: `integration/ironhaven-brickhaven`.
- Isolated worktree: `artifacts/ironhaven-worktree` in the requested Windows checkout.
- Graphics base: `origin/main`, `e8e924fe6f884f9dcae3872af8b7fd125d197241`.
- Gameplay reference: `origin/ugn-gameplay-ui`,
  `b42a5969dd2419a46ba4016743effb4ea0ce9cdc`.
- Graphics fixes subsequently reused from committed `41853cd`:
  `web/original/render.mjs`, `test/browser-support.mjs` and `test/original.mjs`.

The gameplay branch diverges before the licensed graphics pipeline. Its additive
gameplay modules, adapters, tests and local builder were copied selectively;
its older renderer, dependencies, asset tree and workflows were not merged.
The graphics work independently advanced to `a649a66` while integration was in
progress. Its three relevant committed files were reused selectively, keeping
the adapter API intact. A further narrow browser-test fix holds rendering while
measuring/clicking the fixed pause control: Linux CI logs showed both locator
click and protocol boundingBox stalling behind the software GPU compositor.
The test still sends actual pointer input and asserts the settings panel.
The committed gameplay core remains usable as an optional separate entry.
The graphics checkout's six uncommitted files and gameplay checkout's three
uncommitted files were left untouched. No workflows, other repositories or
automations were edited. An integration-branch push runs existing verification;
the Pages workflow only deploys main pushes or explicit dispatches.

## Canonical package and publication

All 401 original package files are unchanged in `content/ironhaven/`, including
the ten normalized databases, ten schemas, 352 SVG/PNG graphics, source files,
archives and original instructions. `package_checksums.json` records their SHA256
baseline. `source/` and its historical exports are provenance, not runtime data.
Git attributes disable line-ending conversion for this immutable package; all
401 staged Git blobs were also checked against the original SHA256 values.
The supplied validator passed 5,332 assertions before any game-source edits;
all ten schemas subsequently passed `jsonschema.Draft202012Validator`.

The runtime loader validates before exposing frozen data and collection-scoped
IDs, such as `vehicles/vehicles/bravern-marshal`. Manufacturer IDs are distinct
from model IDs, and source/collection/reference IDs resolve artwork. Runtime
and public output remove `design_reference` and historical `source_sha256`
metadata without changing originals. Build validation checks the supplied file
checksums and cross-references. Only sanitized databases and the artwork
registry enter the public content directory; sources, tests, archives and
archival CSVs do not.

The user identified the author as **UGN Studios**. No redistribution license was
specified. `content/ironhaven-rights.json` records that fact without inventing a
license. The public build excludes all supplied artwork media. A separate,
ignored, local-only preview uses the actual supplied artwork through the same
registry. It includes all 176 designs in SVG and PNG, phone icons and the
searchable artwork directory. No generated replacement artwork was made.
Existing MIT attribution, notices in `THIRD_PARTY_LICENSES/` and independently
licensed 3D model manifests remain intact.

## Play the integration locally

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run serve
```

Open `http://127.0.0.1:4174/ironhaven/`, or select **Ironhaven — Brickhaven story**
from the original menu. The existing Original City, classic viewer source,
Windows launcher and serve commands remain available.

For the supplied artwork preview:

```powershell
npm.cmd run preview:ironhaven
node node_modules/http-server/bin/http-server artifacts/ironhaven-preview -a 127.0.0.1 -p 4177 -c-1
```

Open `http://127.0.0.1:4177/UGN-Grandtheftauto/ironhaven/`. This preview must not be
used as a public artifact. `--reuse-public` on the preview builder reuses an
already validated public runtime while refreshing integration UI sources.

Start Brickhaven, open Story, and start **Last Stop**. Follow its marker to Mara
outside the starter flat. M001 pays its canonical $175.00 and grants the starter
rental. Contacts provides the supplied text conversation; Home allows an
entrance checkpoint and save. Locate Flame Regent under Shops, walk there and
buy the supplied $9.49 product. Products and integer prices come from the
canonical brand database, with atomic inventory/balance/receipt updates.

The available **Food counter** job is canonically at Bun Borough in Capital
Square, rather than Brickhaven. Work's **Locate counter** marks a distinct
existing shop module. At the counter, accept the shift, resume and use E to
prepare/serve at least three orders. After 720 active seconds at the workplace,
use **Claim wages**. The first shift pays $160.00 gross, $12.80 withholding,
$147.20 net. Leaving the workplace, driving or pausing stops paid time; there is
no offline accrual or shortened demonstration payout. The three-order threshold
is interaction tuning in the binding, not a change to the design duration.

E enters/exits the existing sedan when nearby; stop before exiting. The sedan is
explicitly a generic licensed visual demonstrator for the catalog reference,
with existing handling. It does not claim the supplied car's unique model,
performance, badge, ownership or purchase support.

WASD moves, Shift runs, Space jumps/brakes, drag looks, E interacts, F opens
activity details, M opens Story, Up opens the phone and Escape pauses. Touch
controls support held movement and pointer cancellation. The phone exposes all
20 supplied apps, gates unsupported actions and displays supplied catalogs,
messages, missions, jobs, direct-distance markers, news and wallet transactions.

## Runtime and persistence contracts

`web/ironhaven/runtime.mjs` owns the authoritative Ironhaven gameplay state.
The UI issues validated commands and reads results. Renderer-owned position,
animation, movement, physics and traffic use the existing version 1 adapter and
optional bridge. A separate `world-bindings.mjs` derives entrance locations from
actual building footprints and verifies collision clearance. It leaves canonical
coordinates unchanged and graph nodes null. Markers show direct distances;
they do not fabricate GPS or road connectivity.

Saves use schema 1 / content version 1 in the separate `ugn-ironhaven` IndexedDB
database. Transactions write a validated save and prior valid backup atomically.
Corrupt balances can recover a valid backup; future envelope, nested-state or
content versions reject load and overwrite without silently falling back.
Mission and payroll receipts prevent repeated rewards. Purchased products retain
their scoped brand/product references.

Legacy Original City saves migrate into a separate `legacy-original` slot,
converting whole dollars to integer cents without inventing equivalent missions.
The original localStorage record is retained. An Ironhaven-only bridge suppresses
the embedded renderer's old cosmetic autosave so it cannot overwrite that record;
the standalone Original City and optional gameplay entries retain their behavior.
Saves offers an explicit migrated-slot load action. Driving saves are rejected
because the current adapter cannot restore a vehicle pose; exit before saving.

## Validation and evidence

Install the development-only Python validator in a suitable environment with
`python -m pip install -r requirements-ironhaven.txt`. It is not a browser runtime
dependency. Verification commands are:

```powershell
npm.cmd run check:ironhaven
npm.cmd run check
npm.cmd run check:assets
npm.cmd audit --audit-level=high
npm.cmd run build
npm.cmd run test:ironhaven:unit
node --test test/ironhaven-build.test.mjs
npm.cmd run test:original
node tools/build-gameplay.mjs
node test/gameplay-browser.mjs
npm.cmd run test:ironhaven:shift
npm.cmd run preview:ironhaven
node test/ironhaven-preview.mjs
```

The original and reused gameplay browser regressions passed on actual Chromium
(Edge 158 on this Windows machine). The original-mode warmed sample was 40
rendered frames, mean 16.62 ms / p95 20.1 ms (about 60.2 FPS) on RTX 4060 Laptop / D3D11 at Medium,
1280×720. This is a short original-mode measurement, not a claim of universal
performance or an Ironhaven benchmark. Security audit reported zero findings.

The unit suite passed 34 tests; the public-output boundary test also passed.
Private-preview Chromium verified all 352 graphics by HTTP and SHA256, all 20
phone apps, nested future-save protection and more than 31 active seconds without
changing the original save. Normal pages produced no console, page or network
errors. Screenshots were captured and visually inspected. They retain the
existing graphics limitations; this is not a GTA IV graphical-quality claim.

Local evidence is ignored in `artifacts/original/`, `artifacts/gameplay/`,
`artifacts/ironhaven/`, `artifacts/ironhaven-preview-evidence/` and the isolated
`artifacts/graphics-compat/` compatibility test output. Generated
screenshots, browser JSON, dependencies and `public/` are not committed.
The full-shift Chromium run passed with 720 actual active seconds, three served
orders, $147.20 net wages and $12.80 withholding paid once. The test also verified
real keyboard travel, contact/rental/purchase, transactional save/reload, backup
recovery, aborted writes, future-version protection, legacy-save retention, sedan
driving/braking/exit and mobile held movement/cancellation/phone. It produced zero
console, page, HTTP or failed-request errors. Preserved full-duration evidence is
in `artifacts/ironhaven-full-shift/`; later short smoke runs use `artifacts/ironhaven/`.

The isolated forced-SwiftShader original regression also passed all 12 browser
check groups, with zero errors, including the pause-compositor fix. Its seven-frame
sample was about 0.4 FPS: this is functional CI evidence, not playable performance.
Evidence is in `artifacts/graphics-compat-software/artifacts/original/`.

## Missing bindings and next executable task

M002 needs an apartment interior and inspect-room handler. The starter flat has
an exterior entrance checkpoint; no interior or monthly rent billing is claimed.
The other 99 campaign missions, other 24 jobs and other properties still need
their world targets, handlers, progression and operating systems. NPCs have
conversation data, but Mara has no assigned bespoke character model or voice.
Catalog-specific vehicle models, vehicle-pose persistence, passengers, garage
retrieval and specialized handling remain unassigned. Radio contains concepts
and text, with no recorded tracks or voice. Service facilities, dispatch and
transit graph bindings are absent and cannot run. No whole 8 km city or connected
transport network is claimed. Physical controllers, Firefox, Safari and real
mobile devices were not verified here.

Next: coordinate a licensed starter-apartment interior and versioned interior
adapter, implement and browser-test M002's actual inspect-room objective, then
bind the next campaign batch. Add vehicle-pose capture/restore before supporting
driving saves. Record artwork redistribution terms before enabling public media.

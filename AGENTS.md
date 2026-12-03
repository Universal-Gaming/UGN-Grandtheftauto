# Agent development guide

## Current NYC implementation directive

Read `NYC_IMPLEMENTATION_BRIEF.md` before work on the new city mode. It replaces
the fictional-city scope for NYC development: real WGS84/source coordinates,
one engine metre per real metre, all five boroughs as the final scope, and
256-metre base tiles. Preserve the existing Original City, gameplay and classic
modes. Never fill missing NYC coverage with fictional streets or buildings, or
describe borough outlines as generated playable area.

Keep existing workflow/automation definitions intact. Develop and push verified
NYC checkpoints on `codex/nyc-world-foundation-20261203`; a main-branch push
automatically publishes Pages, and this new brief requires authorization for
public releases. Do not purchase or provision infrastructure. Record actual
coverage, source licenses, exact commits, tests and the next executable task.

## UGN Original City in this Windows checkout

The public original game is in `web/original/` and does not require GTA IV.
Read `MASTER_DEVELOPMENT_PROMPT.md` and `DEVELOPMENT_STATUS.md` for the current
brief, evidence and outstanding work. The requested Windows checkout and
`Universal-Gaming/UGN-Grandtheftauto` share one Git history. At verified
milestones, commit and push the tested changes, then verify the remote commit
and Pages workflow. Never force-push or silently overwrite uncommitted work.

Run `npm ci`, `npm run check`, `npm run check:assets`, `npm run build`, and
`npm run test:original` for original-mode changes. Double-click
`start-windows.cmd` to serve the same public build locally. `npm run serve`
serves that build; `npm run serve:classic` retains the upstream viewer.
Only independently licensed media in `web/original/assets/`, with SHA256 and
source/author/license records, can enter the public build. Preserve all notices
in `THIRD_PARTY_LICENSES/`. Do not commit generated screenshots or `public/`.

The upstream classic-viewer guide follows. Its installation-directory and
extraction requirements apply only to classic mode.

This project is a local Three.js viewer and extraction pipeline for a legally
installed copy of GTA IV: The Complete Edition. Agents must not commit game
files, extracted assets, or generated test evidence. Runtime and visual
changes need browser checks; source inspection alone is not enough.

## Layout

The repository must sit inside the game installation. Extractors treat the
parent directory as the game root:

```text
Grand Theft Auto IV - The Complete Edition/
├── GTAIV.exe
├── pc/
└── _webmap/       # this repository
```

Generated Rockstar-derived data is gitignored:

- `web/assets/` — extracted geometry and textures
- `web/data/` — timecycle, road graph, navmesh
- `artifacts/` — browser-check screenshots and JSON
- `converter/` — pinned GTA4Unity/RageLib checkout (GPL-3.0)
- `extractor/bin/`, `extractor/obj/`, `node_modules/`

## Standard workflow

1. From the repository directory, run `./setup.ps1` if `node_modules/` or
   `converter/` are missing.
2. Make the smallest relevant code change.
3. Run `npm run check` and, for extractor changes,
   `dotnet build extractor/Gta4MapExtractor.csproj --configuration Release --nologo`.
4. For extraction or viewer work, rebuild only the affected assets
   (`npm run extract:world`, `extract:player`, `extract:vehicles`,
   `extract:peds`, `extract:weapons`, `extract:paths`, `extract:navmesh`,
   `extract:timecyc`, `extract:sky`, or `npm run pack`).
5. Run the matching browser check from `README.md` (`npm test`,
   `npm run test:walk`, and so on). Inspect `artifacts/` for screenshots and
   JSON. Do not commit those files.

The classic viewer is served at <http://127.0.0.1:4174> with `npm run serve:classic`.

## Runtime automation

Wait until `globalThis.gta4map` is ready. Prefer its documented helpers over
reaching into Three.js internals:

- `gta4map.setPaused(true)` freezes simulation while rendering continues
- `gta4map.lookAtPoint(x, y, z, [dx, dy, dz])` places the camera
- `gta4map.reportCrime()` and `gta4map.clearWanted()` drive the wanted path
- `gta4map.getState()` / player facing fields are what `npm run test:walk`
  asserts against

Treat browser console errors, page errors, and failed asset requests as
failures. Generated artifacts are local evidence and must not be committed.

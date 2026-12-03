# Windows and GitHub

NYC development: use branch `codex/nyc-world-foundation-20261203` and open
<http://127.0.0.1:4174/original/?world=nyc> after starting the server. This mode
keeps its own `ugn-nyc-save` and settings. It streams verified geographic tiles;
movement and coordinate teleport stop at missing coverage. Expand the map for
the five-borough overview. Pause → Geographic inspector shows coordinates,
source/accuracy details, actual residency and coverage.

Sync this development branch using the explicit branch argument. Add `-Push`
only after committing local work; the same validation gates run before push:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\sync-windows.ps1 -Branch codex/nyc-world-foundation-20261203
```

The tracked world is a small verified region. Larger source downloads and
compiled citywide files are local under ignored `artifacts/nyc-citywide/`.
`start-windows.cmd` automatically selects the completed local
`artifacts/nyc-citywide/compiled/manifest.json` when it exists and no explicit
world override is set. It validates the full dataset before replacing the build.
An existing build from the same commit is reused when the checkout is clean,
the selected world manifest matches, and the renderer source is unchanged.
`npm.cmd run build` always performs the complete validation and rebuild.
The Windows launcher serves a large validated world directly from its compiled
folder, avoiding another multi-gigabyte copy. `public/local-world.json` records
the exact source manifest hash; the local server rejects changed manifests until
rebuilt. Normal static builds remain self-contained and use no local mapping.
To build an already compiled local world, set its directory before building:

```powershell
$env:UGN_WORLD_SOURCE_DIR = 'artifacts/nyc-citywide/compiled'
$env:UGN_LOCAL_WORLD = '1'
npm.cmd run build
```

That directory must contain a complete validated `manifest.json` and its files;
the build checks hashes, coordinates, topology and source coverage first. Clear
the variable to return to the tracked region. Source pipeline and resume commands
are documented in [docs/world](docs/world/README.md). GitHub receives source,
tools and the reviewed small dataset; large artifacts require a separately
authorized hosting decision. No new public release or paid services are enabled.
Serve a mapped Windows build with `node tools/serve-windows.mjs`, or use
`start-windows.cmd`. Remove `UGN_LOCAL_WORLD` for a fully copied static export.

This folder is the working Git checkout of
[Universal-Gaming/UGN-Grandtheftauto](https://github.com/Universal-Gaming/UGN-Grandtheftauto).
The Windows and GitHub versions use the same source, assets and commits. Windows
runs the site in a browser; no separate native executable is included.

Install [Node.js 22 or newer](https://nodejs.org/) and
[Git for Windows](https://git-scm.com/download/win). Double-click
`start-windows.cmd`, then open <http://127.0.0.1:4174/>. The first run installs
the locked dependencies. Keep the command window open while playing; Ctrl+C
stops the server. Internet access is required for the first installation, but
the built game serves its models, textures and Three.js files locally.

After pulling a change to `package-lock.json`, run `npm.cmd ci` before starting.
If port 4174 is already in use, close the previous game server first.

To download committed GitHub updates, run from this folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\sync-windows.ps1
```

The script checks the repository, branch, remote and clean working tree, then
fetches and merges only when a fast-forward is possible. It does not overwrite
uncommitted work, resolve conflicts, create commits or force-push.

After reviewing, testing and committing local changes, sync them to GitHub:

```powershell
npx.cmd playwright-core install chromium
powershell -NoProfile -ExecutionPolicy Bypass -File .\sync-windows.ps1 -Push
```

`-Push` installs the exact locked dependencies and runs source, asset, security,
build and browser checks before pushing. A matching commit hash confirms source
synchronization; the GitHub Pages workflow must also succeed before the public
site is updated. GitHub authentication uses your existing Git credential
manager. No passwords or tokens belong in the repository.

The build output is `public/`. It contains the original mode and reviewed assets
listed in `web/original/assets/manifest.json`, plus the pinned Three.js runtime.
It excludes the classic viewer and extracted GTA IV assets. GitHub Pages serves
the same output under `/UGN-Grandtheftauto/`.

The classic local viewer remains at `web/index.html`, served with
`npm.cmd run serve:classic`. It requires your own legally installed GTA IV and locally
extracted assets. The original extractor setup still requires the checkout to
sit inside the game installation, as described in `README.md`; the original
public game does not require that installation.

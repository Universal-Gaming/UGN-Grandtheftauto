# Windows and GitHub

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

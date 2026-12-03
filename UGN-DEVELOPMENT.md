# UGN Grandtheftauto — development baseline

UGN's browser-first open-world project builds on [GTA IV WebMap](https://github.com/luckeyfaraday/gta4-webmap) by Luckey Faraday. Preserve LICENSE and ASSET_NOTICE.md.

## First milestone
For the independently licensed original game, use Node.js 22+ and double-click `start-windows.cmd`. See [WINDOWS.md](WINDOWS.md) and [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) for tested implementation and exact remaining milestones.

For the preserved classic viewer only, clone directly inside a legally installed GTA IV Complete Edition directory. Use Node.js 22+, .NET 8 and Chrome or Edge. Run setup.ps1, npm run check, npm run extract:world, and npm run serve:classic. Extract optional player, vehicles, peds and navigation data using the upstream README before testing classic gameplay.

## Acceptance gates
- Source checks pass.
- World loads without failed requests or console errors.
- Walking, driving, traffic and wanted-level tests pass.
- Record frame times and memory on desktop before graphics changes.
- Keep generated game assets local; never commit or publish them.
- Public original mode must use independently licensed assets and an original campaign.

## Development order
Baseline verification, UGN cosmetic UI, profiling, graphics upgrades, original world and missions, mobile controls, then multiplayer and native packaging. No public game deployment until asset rights and runtime tests are verified.

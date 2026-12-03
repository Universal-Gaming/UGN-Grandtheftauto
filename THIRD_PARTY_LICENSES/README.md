# Bundled runtime notices

The build preserves the Three.js MIT license at `vendor/three/LICENSE` and
copies only the addon import closure plus the configured Basis/Draco decoders.
These accompanying notices cover the independent decoder/parser libraries:

| Component | Author/source | License |
| --- | --- | --- |
| Meshoptimizer decoder 1.1 | [Arseny Kapoulkine](https://github.com/zeux/meshoptimizer/tree/v1.1) | meshoptimizer-MIT.txt |
| ktx-parse | [Don McCurdy](https://github.com/donmccurdy/ktx-parse) | ktx-parse-MIT.txt |
| zstddec | [Don McCurdy](https://github.com/donmccurdy/zstddec) | zstddec-MIT.txt |
| Zstandard WASM payload | [Meta Platforms / Zstandard contributors](https://github.com/facebook/zstd) | zstd-BSD.txt |
| Basis Universal | [Binomial LLC](https://github.com/BinomialLLC/basis_universal) | basis-universal-Apache-2.0.txt |
| Draco | [Google](https://github.com/google/draco) | draco-Apache-2.0.txt |

Downloaded directly from the upstream license files on 2026-12-03. The runtime
implementations themselves come from the pinned Three.js 0.185.1 package.
Original media licenses are separately recorded in ASSET_LICENSES.md.

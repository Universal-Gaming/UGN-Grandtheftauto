# Original City asset licenses

Only files in `web/original/assets/` are cleared for the public Original City build. The local Classic Map Viewer uses the separate, ignored `web/assets/` and `web/data/` folders; those extracted game files must never be published.

All production media listed below are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) and may be used, modified and redistributed. Sources and each downloaded file were checked on 2026-12-03. SHA256, exact download URLs, sizes and modification records are in [the machine-readable manifest](web/original/assets/manifest.json). Model hashes were compared with [the publisher manifest](https://tevy.dev/models.json); texture/HDR downloads were compared with the Poly Haven API MD5 values. No copyright or trademark rights from Rockstar are used.

| Repository file (under `web/original/assets/`) | Work | Author / publisher | Source and license evidence | Modifications |
| --- | --- | --- | --- | --- |
| `player.glb` | Casual Walker | tevy | [Source](https://tevy.dev/models/casual-walker); [license](https://tevy.dev/models/casual-walker) | None; original pinned GLB. |
| `player-lod1.glb` | Casual Walker | tevy | [Source](https://tevy.dev/models/casual-walker); [license](https://tevy.dev/models/casual-walker) | None; original pinned GLB. |
| `car.glb` | Family Sedan | tevy | [Source](https://tevy.dev/models/family-sedan); [license](https://tevy.dev/models/family-sedan) | None; original pinned GLB. |
| `car-lod1.glb` | Family Sedan | tevy | [Source](https://tevy.dev/models/family-sedan); [license](https://tevy.dev/models/family-sedan) | None; original pinned GLB. |
| `taxi.glb` | Yellow Taxi Cab | tevy | [Source](https://tevy.dev/models/yellow-taxi); [license](https://tevy.dev/models/yellow-taxi) | None; original pinned GLB. |
| `apartment.glb` | Apartment Block | tevy | [Source](https://tevy.dev/models/apartment-block); [license](https://tevy.dev/models/apartment-block) | None; original pinned GLB. |
| `corner-shop.glb` | Corner Shop Block | tevy | [Source](https://tevy.dev/models/corner-shop-block); [license](https://tevy.dev/models/corner-shop-block) | None; original pinned GLB. |
| `streetlamp.glb` | City Street Lamp | tevy | [Source](https://tevy.dev/models/city-street-lamp); [license](https://tevy.dev/models/city-street-lamp) | None; original pinned GLB. |
| `bench.glb` | Park Bench | tevy | [Source](https://tevy.dev/models/park-bench); [license](https://tevy.dev/models/park-bench) | None; original pinned GLB. |
| `hydrant.glb` | Fire Hydrant | tevy | [Source](https://tevy.dev/models/fire-hydrant); [license](https://tevy.dev/models/fire-hydrant) | None; original pinned GLB. |
| `asphalt-color.jpg` | Asphalt 02 diffuse | Rob Tuytel | [Source](https://polyhaven.com/a/asphalt_02); [license](https://polyhaven.com/license) | Original 1K file renamed only. |
| `asphalt-normal.jpg` | Asphalt 02 OpenGL normal | Rob Tuytel | [Source](https://polyhaven.com/a/asphalt_02); [license](https://polyhaven.com/license) | Original 1K file renamed only. |
| `asphalt-arm.jpg` | Asphalt 02 ambient occlusion / roughness / metallic | Rob Tuytel | [Source](https://polyhaven.com/a/asphalt_02); [license](https://polyhaven.com/license) | Original 1K file renamed only. |
| `brick-color.jpg` | Brick Wall 001 diffuse | Dimitrios Savva (photography), Rob Tuytel (processing) | [Source](https://polyhaven.com/a/brick_wall_001); [license](https://polyhaven.com/license) | Original 1K file renamed only. |
| `brick-normal.jpg` | Brick Wall 001 OpenGL normal | Dimitrios Savva (photography), Rob Tuytel (processing) | [Source](https://polyhaven.com/a/brick_wall_001); [license](https://polyhaven.com/license) | Original 1K file renamed only. |
| `brick-roughness.jpg` | Brick Wall 001 roughness | Dimitrios Savva (photography), Rob Tuytel (processing) | [Source](https://polyhaven.com/a/brick_wall_001); [license](https://polyhaven.com/license) | Original 1K file renamed only. |
| `environment.hdr` | Venice Sunset 1K HDRI | Greg Zaal | [Source](https://polyhaven.com/a/venice_sunset); [license](https://polyhaven.com/license) | Original 1K file renamed only. |

The GLBs embed their own textures, materials and, for the player, a skeletal rig and four clips (idle, walk, wave and look_around). The car and taxi include named wheel and steering components. Lower detail variants are separately listed above. The player has 55 skin joints in the actual GLB; the publisher describes the enclosing rig as 56 bones. Running is not an authored animation in this asset. Do not describe accelerated walking as a native run clip.

The tevy models embed a CC0 copyright declaration and use Meshopt geometry compression plus Basis/KTX2 textures. [Publisher integration documentation](https://tevy.dev/docs) specifies metres, Y up and +Z forward. Poly Haven [explicitly permits redistribution under CC0](https://polyhaven.com/license), and each asset page identifies its author and license.

## Code and decoder notices

Original UGN branding is authored SVG/CSS under MIT, copyright Universal Gaming
Network. [Brand manifest](web/original/branding/manifest.json) records every
SHA256, author and source path; the [license](web/original/branding/LICENSE)
ships with it. The shared reference photographs/renderings are visual targets
only, kept outside the production package and Git. They grant no production
asset rights.

The NYC facade atlases and concrete albedo/normal/roughness maps are original,
deterministic runtime artwork generated by the project's MIT-licensed code.
Their architectural placement is estimated and does not establish a verified
reconstruction of a particular real façade.

NYC geography is separate from the CC0 media list above. NYC Building Footprints,
Citywide Street Centerline, official Roadbed/Sidewalk polygons and Department of City Planning borough boundaries
retain their NYC Open Data terms and source notices. USGS 3DEP terrain uses the
USGS public-domain policy. Exact queries, access times, versions, original units,
transformations, source licenses and hashes are recorded in
[world provenance](assets/world/provenance.json) and the
[geographic pipeline documentation](docs/world/README.md). Estimated façades and
street widths are original generated artwork, not surveyed architectural detail.

The original project code remains under the upstream [MIT license](LICENSE), including Luckey Faraday's attribution. The public build vendors Three.js from the locked npm dependency and preserves its MIT license. The required addon dependency closure, Basis and Draco decoders are bundled with the full notices in [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES/README.md). These software licenses do not replace the media licenses above.

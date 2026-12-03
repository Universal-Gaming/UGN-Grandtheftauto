# Citywide NYC acquisition and local compilation

The figures below retain the verified building/street/terrain foundation
checkpoint. The completed authoritative roadbed/sidewalk augmentation is recorded
in [surfaces](surfaces.md): current full master `b5711c6416dc0a0ae0d3222a81ae82e44dcc28dfddf7eaaccf6f7178f33238bb`,
4,444,967,455 advertised bytes including its manifest.

The citywide pipeline acquires actual geometry for all five boroughs. It keeps
large source exports and compiled city tiles in ignored `artifacts/nyc-citywide/`;
the normal Git checkout contains the reproducible tools and the small public
verification region. This work does not publish the large world or provision
hosting. The development branch is `codex/nyc-world-foundation-20261203`, based on
`e4cd763128e86329761704845f23296bd18b842d` before this implementation checkpoint.
The pipeline code was committed and pushed in verified checkpoint
`a3d427521745a99a22884c79b499e0f17f7225bc`; the generated city remains local.

## Verified acquisition, 3 December 2026

| Source | Source version | Verified source records | Gzip NDJSON bytes |
| --- | --- | ---: | ---: |
| NYC Building Footprints, `5zhs-2jue` | `rowsUpdatedAt=1796090496` | 1,082,914 | 183,301,333 |
| NYC Citywide Street Centerline, `inkn-q76z` | `rowsUpdatedAt=1795897268` | 122,353 | 17,931,747 |
| **Total** | | **1,205,267** | **201,233,080** |

Both downloads finished. An independent local pass verified every compressed
SHA256, decoded NDJSON SHA256, page record count, source metadata SHA256 and
unique source ID. There were zero missing or repeated building `DOITT_ID`s and
zero missing or repeated street `OBJECTID`s. `PHYSICALID` is intentionally not
the street record key: 36 repeated values identify distinct split geometries.
Runtime road IDs retain `PHYSICALID:OBJECTID:part` and preserve both source IDs.

The API `count(*)` result, not cached metadata summary statistics, defines the
expected export count. Dataset `rowsUpdatedAt` was checked before and after the
download. Checkpoint files preserve the exact metadata hash, ordered query URL,
source-response hash, transformed NDJSON hash, compressed-file hash and offsets.
Pages contain full original GeoJSON Features and source properties. No map
viewer imagery, proprietary dataset, fictional street or invented footprint is
used to complete geographic coverage.

Official source pages and terms:

- [NYC Building Footprints](https://data.cityofnewyork.us/d/5zhs-2jue)
- [NYC Citywide Street Centerline](https://data.cityofnewyork.us/d/inkn-q76z)
- [DCP borough boundaries, land and municipal area](https://www.nyc.gov/content/planning/pages/resources/datasets/borough-boundaries)
- [NYC Open Data terms](https://opendata.cityofnewyork.us/overview/#termsofuse)
- [USGS 3DEP elevation service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer)
- [USGS copyright and public-domain policy](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits)

NYC source metadata has no declared license ID; these tools preserve that fact
and the NYC terms rather than assigning a different license. Original notices
remain in `THIRD_PARTY_LICENSES/`.

## Citywide elevation and shoreline

One official USGS `exportImage` request produced an uncompressed, georeferenced,
single-band Float32 TIFF. This is a finite raster export, not a map-tile scrape.
The grid covers the entire land-boundary envelope of all five boroughs:

- Projection: WGS84 / UTM zone 18N, EPSG:32618.
- Projected bounds: `[562944, 4483072, 609792, 4530176]` metres.
- Base-tile extent: west/south `[2199,17512]`, east/north exclusive `[2382,17696]`.
- Grid: 1,465 columns × 1,473 rows = **2,157,945 samples**, 32-metre spacing.
- First node: `[562944,4530176]`; columns go east, rows go south.
- Export bounds extend 16 metres beyond the node extent on each side so image
  pixel centres coincide with runtime terrain nodes.
- Float32LE grid SHA256:
  `7ccfa5ba4c90807a36f4cec6dba148b5956d5f18e726d87e9d09e074aacf9bae`.
- Missing source samples: **0**. Source NoData would remain `NaN`; no flat ground
  fallback is generated.

At the requested output resolution USGS selected its **one-arc-second** DEM
mosaic, approximately 31 metres north/south. Five independent matching-resolution
point queries, one in each borough, differed from the exported grid by at most
**0.260 metres**. This comparison checks encoding and alignment; it does not
establish survey accuracy. The source products checked were `n41w074`, published
17 September 2026, and `n41w075`, published 28 October 2026. Their contributing
survey dates span older years and end on 9 April 2025. NAVD88 is the recorded
vertical datum. These are not a 2026 citywide LiDAR survey. The small public
verification region retains its separately documented finer source sampling.

The exact DCP shoreline rings and holes generate a UInt8 land mask on the same
grid. A scanline implementation agreed with **4,096** independent direct polygon
tests, with zero differences. Mask SHA256:
`c035aaaed1b3f77e4bdcee5a839dcda1dc38a9cdcfe738b8790336a8cc4fa1ab`.
Only terrain triangles whose vertices are on source land render. The resulting
coarse coast mesh can leave gaps up to one grid cell; the original geographic
boundaries remain intact.

## Execute or resume

Run from the repository directory with the supported Node installation:

```powershell
node tools/world-builder/citywide-acquire.mjs --all --concurrency 3
node tools/world-builder/citywide-acquire.mjs --verify
node tools/world-builder/citywide-terrain.mjs
node tools/world-builder/citywide-terrain.mjs --verify-grid
node tools/world-builder/citywide-landmask.mjs
node tools/world-builder/citywide-build.mjs --workers 2
node tools/world-builder/validate-world.mjs --world artifacts/nyc-citywide/compiled --allow-large
```

The two complete source exports use 122 paginated requests plus metadata/count
checks. The acquisition keeps at most three pages per source in flight, then
commits them in source-ID order. Each completed page has an atomic checkpoint.
Restarting the identical acquisition command verifies existing pages and resumes
at `nextOffset`. The compressed raw exports total about 201 MB, below the 1 GB
acquisition budget. No requests are made per individual building or street.

The terrain export, its validation and the land-mask step mutate their receipt.
Finish those steps before compilation and leave the source catalogs and terrain
receipt fixed during a build. A changed source version or DEM receipt causes an
explicit error instead of silently mixing versions. A new source snapshot belongs
in a new acquisition output directory.

`citywide-build.mjs` first partitions verified pages by the projected owner tile
of each complete geometry part. Multipart features can enter more than one
chunk, while each part is compiled once by its actual owner. Partitioning is
resumable and can run while downloads continue:

```powershell
node tools/world-builder/citywide-build.mjs --partition-only --allow-partial
```

The full compile uses 144 chunks, each at most 16 × 16 base tiles, with two local
compiler workers. Each chunk reuses `import-nyc.mjs`, preserves complete source
rings/holes and road vertices, and reads the verified shared DEM. Global unique
building counts are merged from lightweight source-ID records, avoiding a
whole-city geometry object in memory. Canonical JSON and checked gzip streaming
alternatives are written to `artifacts/nyc-citywide/compiled/tiles/`.

Interrupted compilation resumes with:

```powershell
node tools/world-builder/citywide-build.mjs --workers 2
```

`partition-checkpoint.json` records completed source pages and shard hashes.
`build-checkpoint.json` records completed chunks, their exact manifest hashes,
source versions and the DEM receipt hash. The source-page and chunk boundaries
are the exact resume points. `--max-chunks N` limits a checkpoint run without
changing the final all-borough scope.

## Local development build

After the citywide manifest exists and its validator passes:

```powershell
$env:UGN_WORLD_SOURCE_DIR = 'artifacts/nyc-citywide/compiled'
npm.cmd run build
Remove-Item Env:UGN_WORLD_SOURCE_DIR
```

This selects the local citywide assets for a Windows development build. The
default build continues to use the small verified public foundation. The Windows
launcher selects a completed local citywide manifest when available, while an
explicit `UGN_WORLD_SOURCE_DIR` takes precedence. The ignored compiled city,
source exports, screenshots and `public/` must not enter normal Git commits.
Public release and large-asset hosting require separate authorization.

## Compilation checkpoint

All **144 chunks completed**, producing **33,672** base tiles with zero missing
tiles in the acquired rectangle. Full validation passed on 3 December 2026;
the exact JSON output is in `artifacts/nyc-citywide/validation.json`.

| Borough | Source buildings | Retained source footprints | Excluded official placeholders |
| --- | ---: | ---: | ---: |
| Manhattan | 45,171 | 45,166 | 5 |
| Bronx | 104,268 | 104,264 | 4 |
| Brooklyn | 330,098 | 330,094 | 4 |
| Queens | 460,940 | 460,925 | 15 |
| Staten Island | 142,437 | 142,430 | 7 |
| **Total** | **1,082,914** | **1,082,879** | **35** |

The 35 omitted records are source feature-code `1003` placeholder triangles;
they are not substituted with fictional buildings. All other source footprints
were retained. The output has **136,909 road geometry parts**, of which
**109,780** meet the current supported driving criteria, and **171,195** directed
navigation edges. Geometry-part counts are distinct from source record counts.
There are **1,082,188 Tier C** building parts and **691 Tier D** parts; Tier A/B
models are not yet imported. All generated facades remain marked estimates.

The authoritative source land area is **782.557571 km²**, with total municipal
area including water of **1,212.840672 km²**. The complete bounding rectangle is
**2,206.728192 km²**; that includes cells outside NYC land and is not a land-area
or completed-game measurement. DCP land masking applies to every terrain tile.

Master manifest:
`artifacts/nyc-citywide/compiled/manifest.json`

SHA256:
`e7b45f0961db5a50a522e45ccffe9e871a211f0e617ebed11d974588553e4029`

Asset receipts:

- Canonical JSON assets, excluding the master manifest: **1,331,442,550 bytes**.
- Checked gzip tile alternatives: **296,621,497 bytes**.
- Canonical plus gzip alternatives: **1,628,064,047 bytes**.
- Master manifest: **16,579,178 bytes**.
- Total compiled files including that manifest: **1,644,643,225 bytes**.

The complete validator read every canonical tile and its compressed alternative,
verified their SHA256 and byte counts, checked every retained footprint ring and
source street vertex, and found no repeated building or road-part IDs. It checked
**602,793 shared terrain samples** and **10,622** deterministic independent land
mask points. Maximum independent projection error was **0.155 mm**; maximum
source-footprint serialization error was **0.707 mm**. The mesh contains
2,727,432 tile vertices drawn from 2,157,945 unique acquired grid samples; shared
tile-edge vertices explain the different counts.

The next executable validation is the full Windows build above followed by
`npm.cmd run test:citywide`, which opens a real source-backed location in each
borough and checks streamed tile limits, geographic travel and browser errors.
That browser result is separate from the completed geographic validation; see
`DEVELOPMENT_STATUS.md` for the subsequent integration checkpoint. After browser
validation, the next geographic implementation is verified bridge and tunnel
elevation profiles and actual cross-borough road connections.

Even a complete geometry import is a geographic foundation. Tier A/B landmark
models, photoreal facades/interiors, traffic systems, precise bridge and tunnel
profiles, and complete inter-borough driving are not established by footprint,
street and terrain coverage. Unsupported grades remain non-drivable, missing
heights remain marked estimates, and completed playable area remains unknown.

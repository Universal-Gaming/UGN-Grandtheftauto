# Authoritative roadbed and sidewalk surfaces

Roadbed and sidewalk outlines come from the NYC 2022 planimetric capture. They
are separate from the CSCL navigation lines and do not change the existing
building tiles, driving graph or supported bridge count.

| Layer | Official dataset | Source update | Verified citywide records |
| --- | --- | --- | ---: |
| Roadbed | [i36f-5ih7](https://data.cityofnewyork.us/d/i36f-5ih7) | 24 April 2024, `1713990327` | 104,961 |
| Sidewalk | [52n9-sdep](https://data.cityofnewyork.us/d/52n9-sdep) | 24 April 2024, `1713990022` | 50,865 |

The complete source catalogs are in ignored
`artifacts/nyc-planimetric/citywide-stable-rows/`. The two raw gzip exports total
**368,994,246 bytes**. Each compressed and decoded page, metadata document, row
count and unique Socrata system row ID was verified. `SOURCE_ID` repeats in both
datasets; IDs use `datasetId:soda_row_id:polygonPart` instead. No source records
are merged merely because `SOURCE_ID` repeats.

Both layers are published by NYC OTI under the
[NYC Open Data terms](https://opendata.cityofnewyork.us/overview/#termsofuse).
Their metadata declares no specific license ID; the provenance retains that
fact. Acquisition in December 2026 does not change their **2022 capture vintage**.

## Geometry and runtime representation

Original WGS84 rings, projected EPSG:32618 rings, all holes, source properties,
stable identifiers, source versions and capture year remain intact in canonical
feature packs. Each complete original appears once per target world. The packs
ship as lossless gzip, with compressed and decoded SHA256 and byte counts.
Normal gameplay loads cell geometry; originals are available for inspection and
independent source checks without being fetched for every visible cell.

The compiler triangulates each complete polygon including its holes once using
the pinned Three.js Earcut implementation. It clips those triangles to 256-metre
cells without simplifying their outlines. Original projected coordinates are
serialized to one millimetre; derived clipping intersections are serialized to
one micrometre. Local translation before area calculations avoids cancellation
for genuine centimetre-scale source slivers. No source vertices are moved to
make a guessed street width or intersection.

Each `manifest.tiles[]` entry optionally contains:

```js
surfaces: {
  url, bytes, sha256,
  compressed: { url, bytes, sha256, encoding: 'gzip' },
  roadbed: /* fragment count */, sidewalk: /* fragment count */,
  coverage: { roadbed: true, sidewalk: true }
}
```

The sidecar contains `tileId`, `projection`, `coverage`, `surfaces`, `supportRoads`
and `renderedBounds`. A surface fragment has:

```js
{
  id, kind, sourceId, sourceRecordId, sourceDatasetId, sourceVersion,
  captureYear: 2022, subCode, featureCode, properties,
  mesh: { positions: [easting, northing, /* ... */], indices: [/* ... */] },
  sourceGeometry: {
    url, encoding: 'gzip', bytes, sha256,
    uncompressedBytes, uncompressedSha256,
    featureId, featureIndex, featureSha256
  },
  verticalGeometryVerified: false,
  verticalEstimated: true,
  verticalPlacement: 'estimated-dem-drape',
  supportRequired: true
}
```

The original pack is `{schemaVersion, projection, geographicCrs, source,
features}`. `featureIndex` indexes its `features` array; `featureSha256` hashes
UTF8 `JSON.stringify(feature) + '\n'`. Roadbed intersection subcode `350010`
remains available on fragments and in original source properties.

Derived fragments are clipped to their current cell, so parent building/CSCL
`featureBounds` stay unchanged. The source originals' larger bounds are recorded
separately. A complete polygon is not repeatedly requested or triangulated just
because it crosses many cells.

## Ground support and access

The planimetric layers contain no measured Z or grade classification. They do
not establish bridge decks, tunnel elevations, interior road grade, navigation
connections or public pedestrian access. Rendering uses an estimated USGS DEM
drape, restricted to source land and conservative nearby CSCL ground corridors.
Unsupported portions are omitted and reported by runtime counters. Original
polygons remain available even when portions cannot be rendered confidently.

Support records come from the complete, verified CSCL catalog, independently of
their original owner tile. They include cross-cell geometry with a 48-metre
search margin plus half the source street width. Candidate roads must be
constructed (`STATUS=2`) and have both endpoint level codes `13`. Supported
vehicle classifications match the existing importer. Additional NV pedestrian
candidates are boardwalk, path/trail, step street and alley types `5,6,7,10`;
bridges, tunnels, ramps, nonphysical segments and ferries are excluded.

The [official DCP LION metadata](https://s-media.nyc.gov/agencies/dcp/assets/files/pdf/data-tools/bytes/lion_metadata.pdf)
defines `NONPED=V` as vehicle-only and `D` as pedestrian-accessible but excluded
from school walking routes. Blank values remain unknown. The runtime separates
physical sidewalk ground support from pedestrian access: unknown access does
not erase an actual supported sidewalk polygon or certify an access route.
Fictional ambient actors may use an actual rendered, ground-supported official
sidewalk while its access metadata remains `unknown`; they stop at unmapped or
unsupported ends rather than inventing a crosswalk. `V` is excluded from
pedestrian support. These endpoint and classification checks remain conservative
candidates, not an independent survey of every interior elevation or access
restriction.

`coverage` means that a complete source selection was read for that cell and
kind. It does not mean every 2026 physical street is documented by a 2022 layer.
Completeness never follows from an arbitrary prefix of a paginated source.
When complete surface coverage is advertised, estimated width ribbons and
sidewalk/curb strips for that kind are suppressed, including in cells with no
source features. Hash errors are failures and do not silently restore guessed
surfaces.

## Reproduce and validate

```powershell
node tools/world-builder/surfaces-compile.mjs --world assets/world
node tools/world-builder/surfaces-validate.mjs --world assets/world
node tools/world-builder/surfaces-compile.mjs --world artifacts/nyc-citywide/compiled
node tools/world-builder/surfaces-validate.mjs --world artifacts/nyc-citywide/compiled --allow-large
```

`--prepare-only` performs resumable source projection, original archiving and
cell clipping. `--stage-only` also emits sidecars and a staged manifest while
leaving the active manifest untouched. Page checkpoints and mesh spools live in
`artifacts/nyc-planimetric/surfaces-work/<importId>/`. Repeating the same command
reuses verified completed pages.

The compiler validates all referenced assets before atomically activating its
manifest. The previous manifest is copied byte-for-byte into ignored
`artifacts/nyc-planimetric/integration-backups/<sha256>.manifest.json`. Concurrent
manifest changes stop activation. Canonical building tile files are never
rewritten by this pipeline.

An exact-zero-area face created by derived clipping serialization is discarded
before publication; positive-area faces and all canonical originals are kept.
The full dataset exposed one such face in sidewalk part
`52n9-sdep:row-kunb~pdj4-sjna:0`, cell `2321_17678`. Its computed pre-serialization
area was `1.5017587173815627e-10 m²`, and serialized area was exactly zero. The
first full validator rejected it and left the active manifest untouched. Repair
changed one sidecar and one derived face, with zero positive area removed and
zero original features changed. Exact counts, the source archive/hash and the
three coordinates are retained in provenance and
`artifacts/nyc-planimetric/surfaces-work/03a1b31e8cf7ef97/zero-area-repair.json`.

The real-case regression is executable without the large dataset:

```powershell
node tools/world-builder/surfaces-regression.mjs
```

It reproduces the rounding degeneracy, checks producer rejection and derivative
cleanup, retains a separate positive face smaller than one square millimetre,
and verifies that the input remains unchanged. To finish an already emitted
staged import after a derivative correction, use:

```powershell
node tools/world-builder/surfaces-finalize.mjs --world artifacts/nyc-citywide/compiled --manifest artifacts/nyc-planimetric/surfaces-work/03a1b31e8cf7ef97/staged-manifest.json
```

The finalizer validates the complete result before activation. `--repair-only`
leaves the corrected manifest staged. `--activate-validated` requires an existing
successful validation receipt whose manifest SHA256 matches that exact stage;
it does not bypass the checks.

`surfaces-validate.mjs --world DIR [--allow-large]` is separate from the base
world validator. It checks every advertised original pack, cell JSON, gzip
alternative, original-to-projected vertex, source identity, mesh bounds, area
including holes, retained hole probes and support eligibility. A world without
surface metadata reports `not-installed`; advertised but missing/bad sidecars
fail validation. The build invokes both validators.

The manifest retains the base `outputBytes` and `variantAssetBytes` definitions.
`surfaceAssetBytes` adds canonical cell JSON, compressed-only original archives,
surface summary and provenance. `surfaceCompressedBytes` adds gzip cell
alternatives. `totalVariantAssetBytes` counts base variants plus both surface
categories, excluding the master manifest. All advertised archive files count
toward the surface budget.

## Verified pilot checkpoint

The 25-tile verification region now has **417 roadbed originals**, including
**14 holes**, and **187 sidewalk originals**, including **154 holes**. These
produce 595 roadbed cell fragments, 320 sidewalk fragments and **95,308** indexed
triangles. Thirteen compressed packs preserve all **604** selected originals
once, without pulling unrelated citywide originals into the pilot.

Complete surface validation passed:

- Original-to-projected maximum error: **0.705 mm**.
- Maximum original-versus-cell-mesh area difference: **0.000018 m²**.
- Retained-hole/derived-triangle tests: **155,616**.
- Largest runtime sidecar: **351,720 bytes**.
- Original archives: **2,099,904 bytes**.
- Canonical surface assets including archives/metadata: **7,946,166 bytes**.
- Gzip cell alternatives: **1,335,576 bytes**.
- Combined base and surface variants: **16,774,053 bytes**, below 20 MiB.

Pilot manifest SHA256:
`642c1bf103b884c5fde2a5d14cc24c3d9d1b4c042837911d2d3a1f72e234901e`.

Validation output:
`artifacts/nyc-planimetric/surfaces-work/745d6f6a6185f2f4/validation.json`.
Actual Chromium surface tests also passed after the public-build refresh. The
test independently fetched and verified sidecar, archive and feature hashes,
selected an actual `350010` intersection and supported sidewalk, checked a
retained source hole and unsupported-source omission, and verified the DEM
surface lifts. Day and rain screenshots confirmed the old straight curb ribbon
through the junction was absent. The test reported no browser errors, with
15 resident tiles using 50.95 MB of the 128 MiB streamed-geometry budget at the
final sample. Evidence is in `artifacts/nyc-surfaces-browser/report.json` and its
three screenshots. This is a measured test sample, not a citywide frame-rate
claim.

## Citywide checkpoint

Citywide source preprocessing completed for every **104,961 roadbed** and
**50,865 sidewalk** original. All **27,113,914** original vertices and **34,739**
holes are archived without simplification. The derived display data contains
174,167 roadbed cell fragments and 105,396 sidewalk fragments, totalling
**31,204,292** positive-area triangles before runtime ground/land clipping,
after the one exact-zero-area display face was discarded.

All **33,672** citywide sidecars were emitted, completely validated and activated.
The second full validation passed after the exact-zero-area correction described
above. It checked every advertised original pack, canonical sidecar and gzip
alternative, all original projected vertices, all positive display triangles,
and **42,685,159** hole/triangle tests. Maximum projection serialization error
was **0.707 mm** and maximum source-versus-derived area difference was
**0.000137 m²**. The largest runtime sidecar is **576,756 bytes**.

Final citywide receipts:

| Item | Bytes |
| --- | ---: |
| Canonical sidecars, compressed-only originals, summary and provenance | 2,339,736,460 |
| Gzip sidecar alternatives | 446,037,002 |
| Surface variants total | 2,785,773,462 |
| Unchanged base world variants | 1,628,064,047 |
| Complete base plus surface variants | 4,413,837,509 |
| Master manifest | 31,129,946 |
| Total advertised files including master | **4,444,967,455** |

The 156 original packs account for **585,884,488 compressed bytes** and recover
**1,834,834,931 bytes** of canonical original data. Normal play fetches no
original packs. The full manifest is:
`artifacts/nyc-citywide/compiled/manifest.json`, SHA256
`b5711c6416dc0a0ae0d3222a81ae82e44dcc28dfddf7eaaccf6f7178f33238bb`.

Full validation output:
`artifacts/nyc-planimetric/surfaces-work/03a1b31e8cf7ef97/validation.json`.
The previous `e7b45f0961db5a50a522e45ccffe9e871a211f0e617ebed11d974588553e4029`
master remains in `artifacts/nyc-planimetric/integration-backups/` for rollback.
No canonical building tile, source original or navigation edge changed.

The next executable integration check is the root agent's mapped local build
followed by `npm.cmd run test:citywide` and the actual surface browser test.
Those browser results are recorded separately from the complete geographic
validation. Large citywide sources, archives, sidecars and test evidence remain
ignored local development data; no public release or hosting infrastructure is
created by these commands.

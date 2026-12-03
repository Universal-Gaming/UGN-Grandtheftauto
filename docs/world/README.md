# NYC geographic pipeline

This checkout contains actual official NYC geography. The committed verification region is an initial Lower Manhattan import; the final scope remains all five boroughs. Imported borough outlines do not establish playable coverage. The runtime reads generated tiles and never queries millions of source records from a player's browser.

## Reproduce the committed region

Run from the repository directory with Node 22 or newer and Python 3:

```powershell
python -m pip install --no-cache-dir --target assets/world/.cache/python -r tools/world-builder/requirements.txt
node tools/world-builder/import-nyc.mjs
node tools/world-builder/validate-world.mjs
```

Generated files are written atomically; unchanged canonical bytes and gzip alternatives retain their existing files for incremental rebuilds.

The first import requires network access to NYC Open Data and USGS. Subsequent imports verify SHA256 receipts and reuse ignored raw downloads. `--refresh` explicitly refreshes downloads; do not mix changing source versions while producing a release. GeographicLib 2.1 is pinned for ellipsoidal boundary area calculations. Python can be selected using the `PYTHON` environment variable. A source-only checkout can validate the committed data without downloading sources or installing Python.

The default region is5×5 cells around longitude−74.0114,latitude40.7075, each 256 m square. A different verification region can be generated outside the committed asset set:

```powershell
node tools/world-builder/import-nyc.mjs --center -73.9857,40.7484 --span 5 --output assets/world/.cache/midtown
node tools/world-builder/validate-world.mjs --world assets/world/.cache/midtown
```

Do not commit `.cache/`, `artifacts/`, generated `public/`, or screenshots. `assets/world/.gitignore` explicitly excludes its raw cache. Processed committed data stays below 20 MiB including gzip alternatives.

## Full-city source acquisition and expansion

The citywide source acquisition uses independent bounded gzip NDJSON pages. Each page records its source URL, source metadata version, compressed and decompressed SHA256, original server-response SHA256, record count, and first/last source IDs. Restarting the same command verifies cached pages and resumes from the checkpoint. It checks the upstream update version again at the end to reject a mixed snapshot.

```powershell
node tools/world-builder/citywide-acquire.mjs --all
node tools/world-builder/citywide-acquire.mjs --verify
node tools/world-builder/citywide-terrain.mjs
node tools/world-builder/citywide-build.mjs
node tools/world-builder/validate-world.mjs --world artifacts/nyc-citywide/compiled --allow-large
node tools/world-builder/compile-region.mjs --center -74.0114,40.7075 --span 5 --output assets/world/.cache/from-citywide
```

`compile-region.mjs` reads `artifacts/nyc-citywide/{buildings,roads}-checkpoint.json`, verifies each page, streams gunzip records, selects only a bounded region, and invokes the same primary tile compiler. Incomplete catalogs are rejected unless `--allow-partial` is explicitly supplied for a partial diagnostic import. Such a result does not establish that the region has all available buildings. The compiled source catalog's completeness, count, version and SHA256 remain in `provenance.json`.

The primary compiler supports `--grid westTile,southTile,columns,rows`, `--input-buildings collection.geojson`, `--input-roads collection.geojson`, `--terrain-grid receipt.json`, and `--origin longitude,latitude`. Bounded chunks can share one citywide scene origin while preserving the same absolute UTM tile IDs. `--allow-empty` permits source-empty geographic chunks; their spawn is explicitly unverified. Full-city artifacts belong under ignored `artifacts/nyc-citywide/`. Build them locally using `UGN_WORLD_SOURCE_DIR` as documented in the main README. Never interpret a completed raw download as a completed world.

On 2026-12-03 the full source acquisition actually completed 1,082,914 building records and 122,353 road records; unique DOITT_ID/OBJECTID verification found no missing or duplicate record IDs. The citywide compiler partitions source geometry into bounded16×16-cell chunks and checkpoints completed chunks before merging. Repeating the same build command resumes that work. `--allow-large` validation releases each tile's geometry after checking it and retains only ID sets, lightweight graph metadata and terrain borders. It checks all hashes/footprints/heights and shared seam nodes; expensive direct coastline tests use a reported deterministic 1/257 vertex sample for a full-city build.

## Source and area audit

Source metadata and every download receipt are in [provenance.json](../../assets/world/provenance.json). Source policy and required attribution are in [DATA_LICENSES.md](DATA_LICENSES.md).

| Dataset | Source | Imported version |
| --- | --- | --- |
| Building footprints | NYC OTI,`5zhs-2jue` | `rowsUpdatedAt=1796090496`,2026-12-01T02:01:36Z |
| Street centerlines | NYC OTI,`inkn-q76z` | `1795897268`,2026-11-28T20:21:08Z |
| Borough land polygons | NYC DCP,`gthc-hcne` | Release 26c,`1793647691` |
| Borough municipal polygons including water | NYC DCP,`wh2p-dxnf` | Release 26c,`1793647867` |
| Terrain | USGS 3DEP Bare Earth DEM Dynamic | Service metadata/version and original product records retained |

The brief links building dataset`3g6p-4u5s`. That legacy/map download view is not the current queryable polygon table used by this pipeline. The current official NYC Open Data building polygon endpoint is [`5zhs-2jue`](https://data.cityofnewyork.us/City-Government/Building-Footprints/5zhs-2jue). The importer preserves its`DOITT_ID`; BIN is retained as an attribute and is not a unique geometry key. Official source metadata defines roof height above ground, not an absolute roof altitude. See the [official footprint metadata](https://github.com/CityOfNewYork/nyc-geo-metadata/blob/main/Metadata/Metadata_BuildingFootprints.md).

GeographicLib calculates WGS84 ellipsoidal ring areas from the original geographic polygons and subtracts holes. No Web Mercator`shape_area` values are used. The planning targets are approximate; the actual release 26c areas are:

| Borough | Land km² | Municipal km² |
| --- | ---: | ---: |
| Manhattan |59.146536|87.732158|
| Bronx |110.296145|148.507706|
| Brooklyn |179.717642|250.620779|
| Queens |282.559213|461.068402|
| Staten Island |150.838034|264.911628|
| Total |782.557571|1212.840672|

Small differences from other published totals can follow release dates, shoreline representation and geodesic measurement choices. The total is not forced to match780/1214km².

## Coordinate, geometry and height rules

Original GeoJSON is WGS84 longitude/latitude in EPSG:4326. Processing uses WGS84/UTM zone 18N, EPSG:32618. The metadata's native EPSG:2263 CRS does not mean that its WGS84 GeoJSON coordinates are feet. No additional feet-to-metres conversion is applied to geographic coordinates.

Scene coordinates are`x=easting-origin.easting`,`z=origin.northing-northing`,`y=elevation-origin.elevation`. One projected metre is one engine metre. UTM's small projection scale distortion is retained; there is no neighborhood compression. Source and world coordinates remain JavaScript doubles; the renderer rebases nearby geometry for Float32 GPU buffers.

Absolute grid indices are`x=floor(easting/256)`,`n=floor(northing/256)`. Tile`x_n` has northwest origin`[x*256,(n+1)*256]`. Building polygons and road points store absolute projected coordinates. Original geographic rings, including holes and multipart structures, are retained. Each polygon/line part is assigned once by its projected bounding-box midpoint. Complete geometry is preserved across cell edges; it is not truncated or snapped to a cell edge. `featureBounds` records this extent. The runtime must load neighboring owner cells rather than assuming every feature fits inside its owner's cell.

Projected geometry is serialized to 1 mm. The independent ArcGIS GeometryServer controls in`projection-controls.json` measure maximum forward error 0.000154918 m. The committed footprint serialization error is at most 0.000704728 m. These are arithmetic/serialization errors, not source survey accuracy. NYC metadata estimates approximately±2ft for photogrammetric footprints; manually digitized features can be less accurate.

Building`HEIGHT_ROOF` and`GROUND_ELEVATION`, and road`STREETWIDTH`, are documented as feet. The vertical/width attributes do not explicitly distinguish the foot subtype, so this importer uses 0.3048 m/ft and records the approximately 2 ppm ambiguity. Native EPSG:2263 horizontal US survey feet, when such input is implemented, require exactly 1200/3937 m/ft instead. Source feet and converted metre values remain inspectable. A roof height is added to ground elevation; it is not used as a NAVD88 roof altitude.

Missing or invalid roof heights use an explicit 12 m estimate and Tier D. Measured roof heights with source footprints are Tier C. Facades remain estimated at both tiers. No Tier A architectural models or Tier B official meshes have been imported. Official footprint placeholder triangles (`FEATURE_CODE=1003`) are excluded. Invalid/unclosed/degenerate polygons are skipped with reasons; no silent repair modifies their source shape. `validation.repairs` remains empty when no repair was performed. Duplicate IDs and all exclusions are recorded.

Road geometry records preserve both PHYSICALID and OBJECTID. The full source contains 36 repeated PHYSICALIDs with distinct geometries, so only repeated OBJECTIDs are deduplicated and runtime road IDs use `PHYSICALID:OBJECTID:part`. Road polylines retain their source XY shape and are densified along that shape at intervals no greater than 16 m for elevation sampling. `TRAFDIR=FT/TF/TW` is preserved. Endpoint graph IDs derive from source endpoint coordinates rounded to 1 cm and matching source grade codes, because original node IDs are absent from this public table. Only common endpoints connect; planar line crossings are not automatically intersections. Constructed at-grade source roads can be drivable; unverified bridge/tunnel/grade geometry cannot enter the driving graph. Road widths and missing-width estimates are labeled separately. Exact lane geometry, sidewalks, intersections, bridge ramps and tunnel profiles still require additional work.

## Terrain and shoreline audit

The committed region uses 1,681 actual USGS`getSamples` responses on a41×41 grid with 32 m spacing. Each tile has9×9 samples; adjacent cells share identical border samples. Responses identify 1 m source products including`NY_CMPG_2013` and`NJ_NE6County_B23`. Their metadata identifies different acquisition intervals,2013–2014 and2023–2025. The service's 2026 update is not a claim of a 2026 survey. Elevation is NAVD88 metres; the full original product metadata is retained.

The separate full-city F32 export is also 32 m spaced, but its citywide request selects coarser roughly1-arcsecond underlying DEM products. It must not be described as citywide 1 m LiDAR. The receipt records pixel-centre alignment, TIFF tags, F32 encoding, SHA256, vertical datum, source products and independent control residuals. Node order is west-to-east and north-to-south. Sampling positions are exact UTM multiples of 32 m; image extents are padded 16 m so pixel centres align with those nodes. The parser verifies the entire F32 checksum and bilinearly samples this global grid, including road vertices beyond a chunk's local boundary. NoData remains missing, rather than silently becoming a flat road or terrain surface.

Each owner tile also carries `terrainContext`, a slice of the same global elevation and land-mask nodes covering its full at-grade road geometry, half the source road width and an 8 m sidewalk margin. The geometry worker can clip roads and sidewalks to those exact terrain triangles across owner-cell edges; missing context nodes remain null.

The land mask comes from full DCP land polygons, including holes and islands. Terrain renders only triangles whose three grid vertices are on land. This conservative 32 m mask leaves coarse shoreline gaps; full original shoreline rings remain available for more accurate geographic tests and future clipping. A bare-earth DEM is not bathymetry and does not supply a verified bridge deck. No full-city bridge/tunnel connectivity is claimed.

## Committed verification coverage

[coverage.json](../../assets/world/coverage.json) is the machine-readable authority. The current committed region contains 25 cells covering1.6384km² of grid, of which approximately1.469867km² intersects official land. Only Manhattan has generated building geometry in that committed region.

There are 529 distinct source buildings, 529 polygon parts, 524 Tier C and 5 Tier D parts; 754 road parts originate from 625 queried source road records. The graph currently contains 559 directed edges from 460 drivable road parts. Citywide`count(*)` returned 1,082,914 footprints; 1,082,385 are absent from this committed region. The source metadata's cached count 1,082,928 is stale and is not substituted for the actual count query. Borough coverage is based on the source BIN prefix; the actual total is queried separately.

Generated canonical assets total 7,159,293 bytes, plus 333,018 bytes of deterministic gzip tile alternatives (manifest excluded from these self-referential totals). The validator verifies both compressed and canonical hashes. It also verifies source footprint preservation, height conversion, five borough boundaries, actual coastline-mask membership, 360 shared border samples, direction/grade graph rules, and a verified source-road spawn outside source building footprints.

Playable area completion, landmarks, connected bridges and connected tunnels remain unverified/incomplete. Boundaries, source downloads and source geometry counts are reported separately from finished gameplay and visual quality. Browser behavior and renderer performance require the separate runtime tests in the main project workflow.

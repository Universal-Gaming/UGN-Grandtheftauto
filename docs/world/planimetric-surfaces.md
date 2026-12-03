# Authoritative NYC road and sidewalk surfaces

Source acquisition was prompted by centerline-generated sidewalk strips crossing real junctions. Official NYC OTI planimetric polygons provide source-backed surface boundaries for the repair. These acquisition scripts supply and validate raw source data; renderer integration and compiled surface sidecars are separate work.

## Verified public sources

| Layer | Queryable dataset | Geometry | Actual citywide count | Geometry data updated |
| --- | --- | --- | ---: | --- |
| Roadbed | [`i36f-5ih7`](https://data.cityofnewyork.us/Transportation/NYC-Planimetric-Database-Roadbed/i36f-5ih7) | MultiPolygon | 104,961 | 2024-04-24T20:25:27Z |
| Sidewalk | [`52n9-sdep`](https://data.cityofnewyork.us/City-Government/NYC-Planimetric-Database-Sidewalk/52n9-sdep) | MultiPolygon | 50,865 | 2024-04-24T20:20:22Z |
| Pavement Edge | [`vs44-rznx`](https://data.cityofnewyork.us/Environment/NYC-Planimetric-Database-Pavement-Edge/vs44-rznx) | MultiLineString | 178,947 | 2024-04-26T20:48:18Z |

The commonly linked Sidewalk ID`vfx9-tbb6` is a visualization with no geometry columns. Its official metadata names`52n9-sdep` as its parent table. Pavement Edge map view`x9uq-u3qs` similarly should not replace its queryable table. These datasets are public; this acquisition needed no login, token, private ArcGIS permission, paid service or bulk interactive map tiles.

The [official planimetrics repository](https://github.com/CityOfNewYork/nyc-planimetrics) identifies the latest published collection as 2022 imagery. The [official capture rules](https://github.com/CityOfNewYork/nyc-planimetrics/blob/main/Capture_Rules.md) date Manhattan imagery to March 18, 2022; database updates finished in October 2023. Publication dates in 2024 and metadata edits in 2025 are not new surveys. Unchanged features can retain older source geometry. The current CSCL snapshot is 2026, so conflicts need explicit reconciliation.

The portal's short Roadbed description mentions rail foundations. The detailed official capture rules and actual feature codes establish street/highway roadbed, driveway, shoulder and intersection geometry instead. The importer uses the schema and actual values:

| Layer | `feat_code` | `sub_code` | Meaning |
| --- | ---: | ---: | --- |
| Roadbed |3500|350000|Roadbed surface|
| Roadbed |3500|350010|Intersection surface|
| Roadbed |3500|350020|Shoulder|
| Roadbed |3500|350030|Driveway|
| Sidewalk |3800|380000|Sidewalk in the right of way|
| Sidewalk |3800|380010|Interior sidewalk|
| Pavement Edge, sampled |2260|226000|Road edge|

Intersection polygons exclude some T junctions. Sidewalks intentionally overlap driveways and certain parking entrances. Planimetric layers lack grade/layer fields, and crossing ramps may remain unsplit. These are geographic surfaces, not proof of at-grade connectivity, bridge decks, tunnel elevations, curb heights or lane markings.

## Coordinates and identifiers

Downloaded GeoJSON contains WGS84 longitude/latitude degrees, EPSG:4326; all 147,694 sampled vertices have XY only. Future meshing must use the existing EPSG:32618 projection. Native file geodatabases use EPSG:2263, NAD83 State Plane Long Island, US survey feet; native horizontal conversion is exactly 1200/3937 metres per foot, with NAVD88 as the documented vertical datum. Do not apply a foot conversion to WGS84 coordinate values. Native Z values were not acquired here.

`shape_area` and`shape_leng` remain source attributes and are not used as metre dimensions. The sample's median source-area/projected-UTM-area ratios are approximately 10.77058 for roadbed and sidewalk polygons, which makes treating the original area values as square metres demonstrably wrong. Projection scale also affects this ratio.

Despite its metadata description,`SOURCE_ID` is not unique in actual source data. The bounded sample has 96 repeated Roadbed source IDs, 13 repeated Sidewalk source IDs, and 26 repeated Pavement Edge source IDs. Real geometries must not be discarded on that basis. Acquisition preserves`SOURCE_ID` and adds authoritative public Socrata`:id` as`soda_row_id`. Pages order by`source_id ASC,:id ASC`; validation checks unique system row IDs. A source update starts a new snapshot rather than assuming these row IDs are permanent across replacement datasets.

## Executed Lower Manhattan sample

Actual files are ignored under`artifacts/nyc-planimetric/`:

- `roadbed.geojson`: 422 polygons, including 80 official intersection polygons.
- `sidewalk.geojson`: 190 polygons, 166 right-of-way and 24 interior.
- `pavementEdge.geojson`: 714 road-edge lines.
- `manifest.json`:source versions, selection, schema, terms, every download URL and SHA256 receipt.
- `validation.json`:schema/coordinate/ring-closure/positive-area/identifier/hash checks.
- `surfaces.svg`:direct geographic preview of the actual polygons and edges near Wall Street; no inferred sidewalk widths.

The query uses the geographic extent of the committed Lower Manhattan grid and an explicit`intersects(the_geom,'POLYGON(...)')` predicate. Complete original geometry, multipart structure and holes are retained, including portions beyond the selection boundary. No polygon clipping, repair, random placement, road-width estimate, geometry snapping or schema-based deduplication changes these files. Roadbed contains 14 holes and Sidewalk 156 holes; preserving them is necessary for subsequent triangulation. Validation is not a full topology or vertical-grade proof.

Reproduce or refresh the bounded sample:

```powershell
node tools/world-builder/planimetric-acquire.mjs
node tools/world-builder/planimetric-validate.mjs
node tools/world-builder/planimetric-preview.mjs
```

The acquisition reuses checksum-verified cached responses. `--refresh` explicitly updates them. Downloading a new region requires a different`--output` directory and optionally`--bounds minLon,minLat,maxLon,maxLat`; the script rejects unbounded requests. Raw metadata, original documentation and licensing evidence remain alongside sample receipts.

## Resumable citywide acquisition

```powershell
node tools/world-builder/planimetric-citywide.mjs --all --sources roadbed,sidewalk
node tools/world-builder/planimetric-citywide.mjs --verify --sources roadbed,sidewalk
```

Stable-row exports are stored in`artifacts/nyc-planimetric/citywide-stable-rows/`. Each gzip NDJSON page records compressed/decompressed SHA256, original server-response SHA256, request URL, row count, version, and first/last system row IDs. Repeating the command verifies cached pages and resumes. The live source version is checked before and after acquisition. A 500,000,000 byte compressed cap includes all retained layer pages. Roadbed and Sidewalk take priority; Pavement Edge has a complete bounded sample plus a separately checkpointed partial citywide acquisition. Its citywide export can be resumed with`--sources pavementEdge` only while the same total budget permits it. These acquisition scripts generate source exports rather than surface meshes.

The core exports actually completed: 104,961 Roadbed records in 188,541,413 compressed bytes and 50,865 Sidewalk records in 180,452,833 compressed bytes, a combined 368,994,246 bytes. Full-page SHA256 and system-row uniqueness verification passed for every record. Roadbed contains 13,268 repeated SOURCE_ID values and Sidewalk 2,470, confirming that source-ID-only deduplication would omit valid source records. The separate Pavement Edge snapshot remains partial at 44,000/178,947 records and 50,741,138 compressed bytes; total retained stable-row data is 419,735,384 bytes.

The initial first-page estimate underestimated complex sidewalk geometry. Later observed page sizes drove the switch to core polygon priority. Final counts and actual compressed sizes belong in`acquisition.json`/`verification.json`; do not extrapolate a completion claim from a first page or confuse the initial discarded SOURCE_ID-only pagination experiment with the stable-row snapshot.

## Attribution and next integration

Author: NYC Office of Technology and Innovation. Recorded terms:`NYC-Open-Data-Terms`, with source metadata`licenseId:null`. See [NYC Open Data terms](https://opendata.cityofnewyork.us/overview/#termsofuse), the [official technical standards](https://www.nyc.gov/content/dam/nycgov/opendata/downloads/open-data-coordinators/NYC_OpenData_TechnicalStandardsManual.pdf), and the existing [data license audit](DATA_LICENSES.md). Public-source access and these program terms are the recorded reuse basis; the data is not relabeled CC0 or Apache based on the documentation repository. No aerial imagery, agency logo or third-party commercial texture is redistributed.

Surface integration consumes these exact polygons: preserve rings/holes, project to EPSG:32618, triangulate source Sidewalk and Roadbed surfaces, and clip their elevation meshes to the same terrain triangles already used by the runtime. Replace the estimated sidewalk strips only in the verified source-backed region. Use explicit intersection geometry and Pavement Edge blockface attributes to audit junctions; classify vertical crossings against independently verified infrastructure rather than flattening every polygon onto a bare-earth DEM. Then run browser junction and road/terrain checks before expanding the generated city assets.

For pedestrian support classification, the [official DCP LION metadata](https://s-media.nyc.gov/agencies/dcp/assets/files/pdf/data-tools/bytes/lion_metadata.pdf), pages 6?7, defines `NonPed=V` as vehicle-only and `NonPed=D` as accessible to pedestrians but excluded from school walking routes. These codes match the public CSCL values; they must not be interpreted as a Y/N flag. Grade and geometry checks remain independently necessary.

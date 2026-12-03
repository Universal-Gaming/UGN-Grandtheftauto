# UGN Grand Theft Auto — Full-Scale Real-World New York City Implementation

## 1. Primary directive

Work exclusively inside the existing GitHub repository:

https://github.com/Universal-Gaming/UGN-Grandtheftauto

Transform the existing 3D City Mode into a production-quality, geographically accurate, full-scale recreation of New York City.

The intended experience is an open-world driving and third-person exploration game comparable in scale and environmental ambition to GTA IV, but featuring original UGN technology, assets and gameplay.

Do not create another small procedural demonstration city.

Do not create a fictional interpretation of New York.

Do not randomly arrange buildings, roads, bridges or neighborhoods.

Do not copy Rockstar Games assets, source code, textures or maps.

Use real-world geographic information and original or appropriately licensed architectural assets.

Continue actual implementation, testing and repository commits throughout the project. Do not stop after producing a design document or development plan.

## 2. Non-negotiable world scale

Build New York City at a 1:1 real-world scale.

One game-engine meter must represent one real-world meter.

The target is approximately:

- 780 square kilometers of land.
- 1,214 square kilometers of total municipal area, including water.
- All five boroughs.
- Complete citywide road connectivity wherever supported by real infrastructure.
- All available verified building footprints within the city boundary.
- Real-world geographic coordinates.
- Real-world terrain elevations.
- Accurate coastlines and waterways.

These area values are approximate planning targets. Verify the actual municipal boundaries and calculate the final map area from authoritative geographic datasets.

Do not compress neighborhoods, shorten roads, shrink buildings or remove entire districts to simplify development.

The finished world must exceed the geographic scale of GTA IV's Liberty City.

## 3. Geographic coverage

Include all five boroughs in the final world.

### Manhattan

- Lower Manhattan
- Financial District
- Battery Park
- Tribeca
- SoHo
- Chinatown
- Little Italy
- Greenwich Village
- East Village
- Chelsea
- Midtown
- Times Square
- Hell's Kitchen
- Hudson Yards
- Central Park
- Upper East Side
- Upper West Side
- Harlem
- Washington Heights
- Inwood

### Brooklyn

- Downtown Brooklyn
- DUMBO
- Brooklyn Heights
- Williamsburg
- Greenpoint
- Bushwick
- Bedford-Stuyvesant
- Crown Heights
- Park Slope
- Prospect Park
- Flatbush
- Bay Ridge
- Coney Island
- Brighton Beach
- Remaining Brooklyn neighborhoods

### Queens

- Long Island City
- Astoria
- Sunnyside
- Jackson Heights
- Flushing
- Forest Hills
- Jamaica
- Rockaway Peninsula
- JFK International Airport
- LaGuardia Airport
- Remaining Queens neighborhoods

### The Bronx

- South Bronx
- Yankee Stadium area
- Fordham
- Riverdale
- Bronx Zoo
- Pelham Bay Park
- Remaining Bronx neighborhoods

### Staten Island

- St. George
- Tompkinsville
- Stapleton
- Port Richmond
- New Dorp
- Tottenville
- Staten Island Greenbelt
- Remaining Staten Island neighborhoods

Include relevant islands and waterways such as Roosevelt Island, Governors Island, Liberty Island, Ellis Island, the Hudson River, East River and New York Harbor.

Add sufficient surrounding geographic context to prevent unrealistic empty horizons or abrupt visible map boundaries.

## 4. Authoritative real-world data sources

Use the following sources as the foundation of the game world.

### NYC Building Footprints

https://data.cityofnewyork.us/City-Government/Building-Footprints/3g6p-4u5s

Import available building polygons, identifiers, roof heights, construction years and ground elevations.

### NYC Geographic Metadata

https://github.com/CityOfNewYork/nyc-geo-metadata

Use official metadata to locate current geographic datasets, understand coordinate systems and verify attribute definitions.

### NYC 3D Building Models

Locate the official NYC citywide 3D Building Model dataset through NYC geographic metadata.

Import compatible and appropriately licensed building meshes.

Determine the survey date and reconcile older models against current building footprints.

Do not assume outdated building models represent present-day construction.

### NYC Street Centerline

https://data.cityofnewyork.us/d/inkn-q76z

Import street geometry, names, classifications, segment identifiers and traffic directions.

### NYC Digital City Map

https://www.nyc.gov/site/planning/data-maps/open-data/dwn-digital-city-map.page

Use relevant datasets to validate official street layouts and city infrastructure.

### OpenStreetMap

https://www.openstreetmap.org/

https://download.geofabrik.de/

Use appropriate regional extracts for supplementary road geometry, land-use information, parks, pathways, bridges, water boundaries and other available geographic features.

Do not perform large-scale bulk requests against public interactive map tile servers.

Comply with ODbL attribution and applicable database redistribution obligations.

### Terrain and elevation

Use verified USGS 3DEP elevation data, NYC elevation datasets or other appropriately licensed LiDAR and digital elevation models.

https://www.usgs.gov/3d-elevation-program

### Building architectural references

Use original architectural drawings where licensed, public-domain photography, appropriately licensed reference photography, official open datasets and original manually authored 3D models.

Verify asset licensing before using references or redistributing derived assets.

### Google Maps restrictions

Google Maps and Google Earth must not be scraped, traced, bulk downloaded or used to extract proprietary building meshes, satellite textures, Street View textures or elevation data.

Only use Google services in ways expressly permitted by their current applicable terms and licenses.

If an independently licensed Google dataset becomes available for this purpose, document and verify those permissions before integrating it.

The permanent game world must remain independent of Google Maps services and API keys.

## 5. Geographic import pipeline

Implement an automated, reproducible geographic world-building pipeline.

Suggested structure, adapted to the existing repository:

```text
tools/world-builder/
    download/
    validation/
    projection/
    terrain/
    buildings/
    roads/
    bridges/
    vegetation/
    landmarks/
    navigation/
    collision/
    tiling/
    export/

src/world/
    core/
    streaming/
    terrain/
    buildings/
    roads/
    landmarks/
    water/
    vegetation/
    traffic/
    navigation/
    physics/
    lighting/
    audio/

assets/world/
    manifests/
    materials/
    landmarks/
    attribution/

tests/world/
docs/world/
```

Implement:

- Resumable dataset downloads.
- Dataset checksum verification.
- Source version tracking.
- Geographic data validation.
- Polygon repair with documented changes.
- Duplicate feature detection.
- Coordinate reference system conversion.
- Building identifier preservation.
- Terrain preprocessing.
- Deterministic asset generation.
- Incremental tile rebuilding.
- Compressed output.
- Data provenance manifests.
- Licensing and attribution generation.

Support appropriate input formats, including GeoJSON, shapefiles, GeoPackage, OSM PBF, GeoTIFF, CityGML and OBJ where available.

Use GDAL, PROJ, Shapely, GeoPandas, Blender headless or other appropriate tools when beneficial.

Keep preprocessing separate from the game runtime.

Never download millions of individual records directly through the player's browser.

## 6. Geographic coordinate accuracy

Maintain an authoritative geographic coordinate system.

Implement:

- WGS84 geographic coordinates.
- Accurate conversion into a meter-based projected coordinate system appropriate for New York City.
- Correct conversion of source datasets expressed in feet.
- Geographic-to-game coordinate conversion.
- Game-to-geographic coordinate conversion.
- Double-precision world coordinates.
- Floating-origin rendering.
- Origin rebasing without visible movement or physics disruption.
- Consistent vertical datums where possible.

Do not use raw latitude and longitude as Cartesian coordinates.

Each real-world building, street and landmark must remain in its correct geographic location.

Store original geographic coordinates and source identifiers.

Implement a developer tool to enter latitude and longitude and teleport to that real-world location.

## 7. Building generation

Generate buildings from actual building footprints rather than randomly positioned rectangular structures.

Every imported building should retain available verified properties:

- Geographic position.
- Footprint geometry.
- Orientation.
- Ground elevation.
- Roof height.
- Construction year.
- Building identifier.
- Number of floors when documented.
- Building classification when documented.
- Source and accuracy metadata.

Support:

- Complex building outlines.
- Polygon holes.
- Interior courtyards.
- Multiple connected structures.
- Setbacks.
- Sloped roofs.
- Flat roofs.
- Pitched roofs.
- Stepped skyscrapers.
- Rooftop structures.
- Architectural overhangs.
- Building entrances.
- Facade subdivisions.
- Correctly scaled windows and doors.

Where authoritative roof heights or architectural data are missing, use clearly documented estimates rather than inventing verified measurements.

Classify building accuracy into tiers:

- Tier A: verified detailed architectural model.
- Tier B: official 3D building geometry.
- Tier C: verified footprint and measured height with generated architectural facade.
- Tier D: verified footprint with estimated missing dimensions.

Record each building's accuracy tier in its metadata.

Never claim that an estimated facade is an exact reproduction of its real-world counterpart.

## 8. Realistic building exteriors

Develop an original physically based material and facade system.

Support:

- Brick.
- Concrete.
- Limestone.
- Granite.
- Glass.
- Steel.
- Aluminum.
- Painted metal.
- Terracotta.
- Brownstone.
- Stucco.
- Asphalt roofing.
- Weathered materials.

Implement:

- Physically based roughness and metallic properties.
- Normal maps.
- Material atlases.
- Glass reflections.
- Window depth.
- Window frames.
- Ground-floor storefront geometry.
- Recessed entrances.
- Architectural trim.
- Fire escapes where supported or appropriately estimated.
- Rooftop HVAC equipment.
- Roof parapets.
- Water towers where appropriate.
- Nighttime interior window lighting.
- Building-specific material variation.

Use construction dates, documented building types and neighborhood context to select plausible facade styles where precise reference information is unavailable.

Do not use identical skyscraper textures throughout the city.

Do not use randomly generated colored cubes as final buildings.

Do not use copyrighted storefront logos or advertising textures without permission.

## 9. Landmark recreation

Create detailed, recognizable, geographically correct 3D architectural models of major landmarks.

Prioritize:

- Empire State Building.
- One World Trade Center.
- Chrysler Building.
- Flatiron Building.
- Rockefeller Center.
- Grand Central Terminal.
- New York Public Library.
- Madison Square Garden.
- Times Square buildings.
- The Plaza Hotel.
- St. Patrick's Cathedral.
- United Nations Headquarters.
- Metropolitan Museum of Art.
- Guggenheim Museum.
- New York Stock Exchange exterior.
- Statue of Liberty.
- Brooklyn Bridge.
- Manhattan Bridge.
- Williamsburg Bridge.
- Queensboro Bridge.
- Verrazzano-Narrows Bridge.
- Yankee Stadium.
- Citi Field.
- Barclays Center.
- Coney Island landmarks.

Use original geometry or properly licensed existing geometry.

Verify dimensions, orientation, placement and recognizable architectural characteristics against independent permitted references.

Do not invent landmark measurements.

Track every landmark in a dedicated manifest containing source references, licensing, accuracy, completion status and model complexity.

Implement detailed exteriors first. Do not fabricate accurate interiors where sufficient reference data is unavailable.

## 10. Road network

Create a genuinely connected road network from real geographic data.

Include:

- Actual street names.
- Actual street alignment.
- Actual intersections.
- Available lane counts.
- Actual one-way directions.
- Real road classifications.
- Highways.
- Expressways.
- Entrance and exit ramps.
- Service roads.
- Residential streets.
- Alleys.
- Roundabouts.
- Parking areas.
- Sidewalks.
- Pedestrian crossings.
- Traffic signals.
- Street signs.
- Road markings.
- Curbs.
- Medians.
- Bike lanes where documented.

Generate road surfaces that follow verified terrain elevations.

Prevent roads from clipping through buildings.

Do not connect roads that cross at different elevations.

Represent bridges, tunnels and highway interchanges as separate vertical infrastructure layers.

Where exact lane widths or markings are unknown, use documented engineering defaults and mark them as estimates.

Build both a driving navigation graph and a pedestrian navigation graph.

## 11. Bridges, tunnels and transportation

Implement real infrastructure connectivity between boroughs.

Include major crossings such as:

- Brooklyn Bridge.
- Manhattan Bridge.
- Williamsburg Bridge.
- Queensboro Bridge.
- Verrazzano-Narrows Bridge.
- RFK Bridge.
- George Washington Bridge where included in surrounding coverage.
- Hugh L. Carey Tunnel.
- Queens-Midtown Tunnel.
- Holland Tunnel.
- Lincoln Tunnel.

Create physically traversable road surfaces, slopes, railings, supports, collision and tunnel entrances.

Implement subway entrances, railway infrastructure and elevated tracks using available verified data.

Do not claim functional rail or ferry transportation until those systems have been implemented and tested.

Ensure Staten Island is accessible through its actual road connectivity, supplemented by ferries when implemented.

## 12. Terrain and natural environment

Generate terrain using real elevation data.

Include:

- Natural hills.
- Actual waterfront boundaries.
- Parks.
- Beaches.
- Rivers.
- Islands.
- Marshland.
- Forested areas.
- Urban green spaces.
- Central Park.
- Prospect Park.
- Pelham Bay Park.
- Staten Island Greenbelt.

Implement detailed water rendering with reflections, waves, shoreline transitions and configurable quality.

Do not flatten New York into a single horizontal plane.

Use verified tree locations when suitable licensed data exists.

Procedurally generate additional vegetation only within appropriate geographic areas and identify it as estimated environment detail.

## 13. World streaming architecture

The complete city must never be loaded simultaneously at maximum detail.

Implement a scalable world-streaming system capable of handling citywide geographic datasets.

Use:

- Hierarchical spatial indexing.
- Quadtree or equivalent world partitioning.
- Configurable chunk sizes.
- Hierarchical levels of detail.
- Distance-based loading.
- Direction-based prefetching.
- Asynchronous asset loading.
- Web Workers.
- GPU instancing.
- Geometry batching.
- Frustum culling.
- Occlusion culling where supported.
- Texture streaming.
- Mesh compression.
- Collision streaming.
- Memory budgeting.
- Automatic resource disposal.
- Floating-origin coordinates.

Initial tile configuration:

- Base geographic tile: 256 × 256 meters.
- Hierarchical parent tiles for distant geometry.
- Detailed surroundings loaded near the player.
- Simplified buildings and landmarks visible over longer distances.
- Adjustable streaming ranges based on hardware capability.

These are initial engineering settings, not immutable requirements. Benchmark and adjust them.

Walking and driving across tile boundaries must be seamless.

Never introduce artificial district loading screens solely because the city is large.

## 14. Rendering engine

Inspect the existing repository and preserve its established renderer where practical.

Use Three.js or a compatible existing rendering architecture.

Do not unnecessarily rewrite the entire game.

Implement:

- WebGL2 compatibility.
- Optional WebGPU rendering when supported.
- Physically based rendering.
- Directional sunlight.
- Dynamic shadows.
- Ambient lighting.
- Environment reflections.
- Atmospheric scattering or equivalent sky rendering.
- Distance fog.
- Day and night cycles.
- Sunrise and sunset.
- Weather transitions.
- Rain.
- Wet-road materials.
- Streetlights.
- Building window lighting.
- Tone mapping.
- Anti-aliasing.
- Adjustable render resolution.
- Graphics quality presets.

Avoid cartoon-like graphics, exaggerated building dimensions and low-poly placeholder visuals as the final visual target.

Target a realistic urban environment with coherent architecture, lighting and street-level detail.

## 15. Asset optimization

Use efficient runtime formats where supported:

- GLB/glTF.
- Meshopt compression.
- Draco compression where beneficial.
- KTX2/Basis Universal textures.
- Compressed binary geographic data.
- Shared materials.
- Instanced environmental objects.
- Hierarchical LOD assets.

Do not commit enormous raw datasets or generated city assets into normal Git history.

Create reproducible asset-generation scripts and versioned manifests.

Support static HTTP asset delivery and configurable external asset hosting.

Maintain GitHub Pages compatibility where practical.

If full city asset storage exceeds GitHub Pages limitations, implement configurable object-storage or CDN delivery without breaking the existing website.

Do not purchase services or deploy infrastructure without approval.

## 16. Gameplay integration

Preserve and improve existing gameplay systems.

Integrate the real city with:

- Third-person player controls.
- First-person camera if supported.
- Walking.
- Running.
- Sprinting.
- Jumping.
- Vehicle entry and exit.
- Vehicle acceleration.
- Steering.
- Braking.
- Reverse driving.
- Camera collision.
- Building collision.
- Road collision.
- Terrain collision.
- Vehicle physics.
- Traffic navigation.
- Pedestrian navigation.
- Spawn management.
- Map navigation.
- Save and load.
- Controller support.
- Keyboard and mouse support.

Buildings must not be walk-through visual meshes.

Players must not fall through unloaded roads.

Vehicle movement must remain stable when crossing world tiles.

Implement traffic on valid road lanes rather than allowing cars to drive randomly through buildings.

Use original gameplay assets and preserve classic game compatibility.

## 17. Interactive city map

Create an in-game map from the same geographic datasets used to build the world.

The map must display:

- All five boroughs.
- Actual coastlines.
- Roads.
- Street names.
- Neighborhood names.
- Major landmarks.
- Bridges.
- Parks.
- Player location.
- Vehicle location.
- Custom waypoints.
- Route guidance.

Support zooming from street level to the complete city.

Implement a minimap and GPS navigation.

Route calculation must use the actual imported road graph.

The minimap must accurately reflect the player's game-world coordinates.

Do not display a generic map image that does not match the 3D environment.

## 18. Performance requirements

Build the game for practical browser-based use.

Target:

- 60 FPS on a capable desktop system using appropriate settings.
- A playable 30 FPS target on supported lower-end hardware.
- Configurable memory usage.
- Stable long-distance driving.
- Responsive loading.
- No progressive memory leaks.
- No loading of unnecessary distant geometry.
- Graceful handling of unavailable assets.

Create graphics presets:

- Low.
- Medium.
- High.
- Ultra.
- Cinematic.
- Custom.

Include automatic hardware detection and recommended settings.

Measure actual frame times, draw calls, GPU memory estimates, loaded meshes, loaded tiles and asset transfer sizes.

Do not report performance targets as achieved unless measured.

## 19. Development tools

Add an internal UGN World Inspector.

Features:

- Geographic coordinate display.
- Tile boundaries.
- Tile loading status.
- World origin information.
- Building identifier inspection.
- Building accuracy classification.
- Source dataset inspection.
- Building height inspection.
- Road identifier inspection.
- Collision visualization.
- Navigation graph visualization.
- LOD visualization.
- Terrain elevation display.
- Asset provenance display.
- Memory monitoring.
- FPS and frame-time monitoring.
- Camera teleportation.
- Dataset completeness dashboard.
- Missing geometry reports.
- Invalid asset reports.
- Landmark inspection.

Ensure developer controls can be disabled in normal gameplay.

## 20. Implementation sequence

Execute the project in the following order while maintaining working builds.

### Phase 01 — Repository inspection

Inspect existing code, dependencies, rendering architecture, asset loading, game controls and CI.

Preserve existing functionality.

Identify actual implementation paths rather than assuming repository structure.

### Phase 02 — Geographic datasets

Download verified sample datasets.

Implement the data import pipeline.

Validate coordinate systems, licensing and schemas.

Create reproducible dataset manifests.

### Phase 03 — World foundation

Implement real-world coordinates, terrain, tiling, streaming and floating-origin support.

### Phase 04 — Manhattan vertical slice

Generate a real Lower Manhattan district from verified geographic data.

Implement terrain, roads, building footprints, realistic materials, collision and gameplay.

This is an initial validation area, not the final world boundary.

### Phase 05 — Complete Manhattan

Expand coverage across the entire borough.

Add recognizable landmarks, Central Park, highways and waterfront infrastructure.

### Phase 06 — Remaining boroughs

Import and generate Brooklyn, Queens, the Bronx and Staten Island.

Do not reduce the map scope to Manhattan.

### Phase 07 — Infrastructure connectivity

Implement bridges, tunnels, connected road graphs, pedestrian routes and cross-borough travel.

### Phase 08 — Architectural detail

Improve building geometry, facades, materials, landmarks, street furniture and environmental fidelity.

### Phase 09 — Gameplay integration

Integrate vehicles, pedestrians, traffic, navigation, physics and existing gameplay systems.

### Phase 10 — Environmental rendering

Implement realistic lighting, water, weather, shadows and day/night cycles.

### Phase 11 — Optimization

Optimize city streaming, asset sizes, runtime memory, rendering and physics.

### Phase 12 — Production validation

Execute citywide geographic validation, browser testing, gameplay testing, regression testing and performance benchmarking.

Resolve confirmed defects before reporting completion.

## 21. Geographic accuracy acceptance tests

Implement automated tests that verify:

- Correct geographic coordinate conversion.
- Correct meter-to-engine scale.
- Source footprint preservation.
- Building height conversion.
- Correct landmark placement.
- Correct borough boundaries.
- Correct coastline alignment.
- Road connectivity.
- Correct bridge connectivity.
- Correct tunnel connectivity.
- No false intersections between vertically separated roads.
- No duplicate building identifiers.
- No missing tiles silently replaced by fictional geography.
- No unexpected changes to imported geometry.
- No disconnected road surfaces caused by tile boundaries.

Use independent authoritative geographic control points where available.

Report geographic error measurements and explain source limitations.

Generate a source-versus-game geographic validation report.

## 22. Functional testing

Execute actual browser tests using Chromium and Playwright or an equivalent framework.

Test:

- Main menu.
- City Mode launch.
- Existing classic modes.
- Player spawning.
- Walking and running.
- Entering vehicles.
- Driving vehicles.
- Vehicle exit.
- Building collision.
- Road collision.
- Terrain collision.
- World streaming.
- Crossing tile boundaries.
- Floating-origin transitions.
- Long-distance travel.
- Cross-borough travel.
- GPS navigation.
- Graphics settings.
- Map accuracy.
- Save and load.
- Missing asset recovery.
- Browser reload behavior.
- Memory cleanup.

Capture actual screenshots and gameplay test evidence.

Create permanent automated regression tests.

Do not substitute syntax checks for functional testing.

## 23. Coverage reporting

Maintain machine-readable and human-readable world completion reports.

Report:

- Total imported geographic area.
- Total generated geographic area.
- Coverage per borough.
- Source building count.
- Successfully generated building count.
- Missing building count.
- Buildings by accuracy classification.
- Verified road segment count.
- Generated road segment count.
- Connected bridge count.
- Connected tunnel count.
- Landmark completion count.
- Available tile count.
- Missing tile count.
- Total asset size.
- Runtime performance results.
- Known geographic inaccuracies.

Never report 100% completion if any required borough, geographic dataset or major gameplay system remains incomplete.

Never hide missing geographic areas behind artificial fog or empty terrain.

## 24. GitHub workflow

Work exclusively inside:

Universal-Gaming/UGN-Grandtheftauto

Retrieve the latest repository state before making modifications.

Preserve:

- Existing game modes.
- Existing functional gameplay.
- Existing licenses.
- Existing attribution.
- Existing repository branches.
- Existing CI workflows where compatible.
- Existing UGN branding.

Commit verified implementation work in meaningful increments.

Inspect CI after each milestone.

Resolve failures before progressing where possible.

Do not modify other UGN repositories.

Do not modify existing automations.

Do not perform public releases or paid deployments without authorization.

## 25. Autonomous execution requirements

Do not stop after providing recommendations.

Do not stop after creating directories.

Do not stop after downloading datasets.

Do not stop after generating a small sample city.

Do not replace implementation with documentation.

Do not introduce fictional roads or building positions.

Do not silently use mock geographic data in production.

Do not pretend unexecuted tests passed.

Do not claim commits that were not created.

Do not repeatedly request approval for routine implementation decisions already authorized by this prompt.

If a source is unavailable, find another appropriately licensed authoritative source and document the substitution.

If an execution limit is reached, leave a working checkpoint with exact resume instructions, verified commit information and the next executable task.

Resume from the latest verified checkpoint instead of restarting the project.

## 26. Final completion criteria

The project is complete only when:

- All five New York City boroughs are represented.
- The city uses real-world geographic scale.
- Building locations originate from verified geographic data.
- Streets follow actual geographic layouts.
- Major landmarks are recognizable.
- Terrain and coastlines match authoritative data.
- Bridges and tunnels support appropriate connectivity.
- Walking and driving function throughout the supported network.
- Citywide streaming functions without loading the entire world simultaneously.
- Graphics provide realistic architecture and materials.
- Actual gameplay tests pass.
- Asset provenance and licensing are documented.
- Missing or estimated architectural details are transparently reported.
- Existing game functionality remains intact.
- The repository contains a reproducible world-building pipeline.
- The final implementation is committed and verified.

The ultimate objective is a full-scale, playable, geographically accurate New York City open world with the environmental ambition of a modern Grand Theft Auto game, built using original UGN technology and legally usable real-world geographic information.

Begin actual repository inspection and implementation immediately. Continue through the milestones rather than returning another planning-only response.
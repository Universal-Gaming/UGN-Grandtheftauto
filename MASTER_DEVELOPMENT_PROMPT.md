# UGN Grand Theft Auto — Master Development Prompt

## 1. Project objective

Take over development of the existing repository:

https://github.com/Universal-Gaming/UGN-Grandtheftauto

Transform the current browser-based game into a realistic, playable, third-person, open-world urban sandbox inspired by GTA IV.

The current game looks like Roblox. This is unacceptable for the intended product. Stop adding details to primitive cube-based characters, vehicles and buildings.

Target GTA IV-era graphical quality, realistic proportions, believable environments, smooth animations, detailed vehicles and immersive gameplay.

The final product must run directly in a web browser through GitHub Pages without requiring a launcher or installation.

## 2. Mandatory development rules

- Work exclusively inside UGN-Grandtheftauto.
- Retrieve the latest main branch before beginning.
- Inspect the entire existing repository.
- Preserve working functionality wherever possible.
- Preserve upstream MIT licensing and attribution.
- Do not modify unrelated repositories or automations.
- Do not redistribute proprietary Rockstar assets.
- Use original, CC0 or appropriately licensed third-party assets.
- Maintain an asset attribution and licensing manifest.
- Do not use placeholder geometry as finished artwork.
- Do not stop after creating a development plan.
- Execute actual implementation, compilation, testing and debugging.
- Continue autonomously through the milestones.
- Never claim that untested functionality works.
- Fix discovered problems before moving forward.
- Commit working changes at verified milestones.

## 3. Replace the existing graphics system

Audit the existing Three.js renderer, especially:

- web/original/render.mjs
- web/original/city.mjs
- web/original/index.html
- web/menu.html
- test/original.mjs
- GitHub Actions workflows

Replace the primitive rendering approach with a production-quality asset pipeline.

Implement:

- GLTF and GLB model loading.
- Skeletal animation.
- Animation blending.
- PBR materials.
- Normal maps.
- Roughness maps.
- Metallic maps.
- Ambient occlusion maps.
- HDR environment lighting.
- Physically based reflections.
- Realistic directional sunlight.
- Soft shadows.
- Screen-space ambient occlusion where supported.
- Atmospheric fog.
- Filmic tone mapping.
- Optional bloom.
- Texture compression.
- Mesh compression.
- Asset caching.
- Asynchronous loading.
- Frustum culling.
- Distance-based level of detail.
- Spatial world streaming.
- Automatic graphics quality selection.

Use Three.js with appropriate supporting libraries unless a replacement is demonstrably necessary.

Do not sacrifice graphical quality merely to simplify implementation.

## 4. Realistic asset acquisition

Find, download, inspect and integrate properly licensed realistic 3D assets.

Potential sources include:

- Poly Haven.
- ambientCG.
- OpenGameArt.
- Khronos glTF sample assets.
- Sketchfab downloadable models with compatible licenses.
- Other reputable open-asset repositories.

Verify the license of every individual asset before inclusion.

Prioritize realistic assets rather than cartoon, voxel, stylized or low-poly asset packs.

Optimize imported assets for browser performance without destroying their visual quality.

Store production assets locally within the repository or an appropriate supported asset distribution system. Avoid unreliable third-party hotlinks.

Create an ASSET_LICENSES.md file containing the source, author, license and modifications for each imported asset.

## 5. Realistic player character

Completely replace the existing primitive player model.

Implement a realistically proportioned human character with:

- Detailed face.
- Hair.
- Hands and fingers.
- Realistic clothing.
- Textured footwear.
- Skeletal rig.
- Natural body proportions.
- Smooth movement.
- Idle animations.
- Walking animations.
- Running animations.
- Sprinting animations.
- Jumping animations.
- Falling animations.
- Crouching animations.
- Vehicle entry and exit animations.
- Driving animations.
- Swimming animations.
- Damage reactions.
- Ragdoll physics where practical.

Implement animation state machines, blending and directional movement.

The player must not look like a Roblox or Minecraft character.

## 6. Third-person camera

Implement a GTA-style third-person camera system.

Features:

- Smooth camera following.
- Mouse-controlled orbit.
- Controller camera support.
- Mobile touch camera controls.
- Camera collision avoidance.
- Adjustable sensitivity.
- Shoulder camera.
- Cinematic driving camera.
- First-person camera option.
- Smooth camera transitions.
- Vehicle speed-dependent field of view.
- Configurable camera distance.

Camera movement must feel natural and responsive.

## 7. Realistic vehicle system

Replace all primitive vehicles with detailed, realistically proportioned vehicle models.

Initially include:

- Sedans.
- Sports cars.
- SUVs.
- Pickup trucks.
- Vans.
- Police vehicles.
- Taxis.
- Commercial trucks.
- Motorcycles.

Use fictional vehicle brands and original or appropriately licensed designs.

Implement:

- Functional steering wheels.
- Rotating wheels.
- Steering front wheels.
- Independent suspension.
- Acceleration and braking.
- Reverse gears.
- Transmission simulation.
- Handbrakes.
- Tire friction.
- Weight transfer.
- Vehicle mass.
- Collision response.
- Engine sounds.
- Tire sounds.
- Headlights.
- Brake lights.
- Reverse lights.
- Turn signals.
- Vehicle doors.
- Vehicle interiors.
- Vehicle damage.
- Vehicle entry and exit.
- Vehicle spawning.
- Vehicle customization foundations.

Use a suitable browser-compatible physics engine such as Rapier or another actively maintained alternative.

Vehicles must feel like actual cars rather than moving boxes.

## 8. Realistic open-world city

Replace the repetitive cube-based city with a believable urban environment.

Create an original city inspired by the atmosphere and urban density of GTA IV without copying proprietary map data.

Include:

- Downtown district.
- Residential neighborhoods.
- Industrial district.
- Commercial areas.
- Waterfront.
- Parks.
- Parking lots.
- Highways.
- Bridges.
- Alleys.
- Gas stations.
- Garages.
- Police stations.
- Hospitals.
- Restaurants.
- Shops.
- Warehouses.
- Construction areas.

Buildings must feature realistic architectural details:

- Brickwork.
- Concrete.
- Glass.
- Window frames.
- Doors.
- Storefronts.
- Balconies.
- Fire escapes.
- Rooftop equipment.
- Air conditioning units.
- Signs.
- Drainpipes.
- Stairs.
- Interior lighting.

Do not use identical buildings repeated across the entire map.

Create modular architectural assets that support realistic variation.

Start with one exceptionally detailed playable district before expanding the world.

## 9. Roads and environmental details

Implement realistic:

- Asphalt surfaces.
- Sidewalks.
- Curbs.
- Intersections.
- Lane markings.
- Crosswalks.
- Traffic lights.
- Streetlights.
- Road signs.
- Guardrails.
- Manholes.
- Drainage grates.
- Road cracks.
- Potholes.
- Parking spaces.
- Fences.
- Bus stops.
- Benches.
- Trash cans.
- Utility poles.
- Trees.
- Grass.
- Shrubs.
- Street litter.
- Fire hydrants.

Use physically based textures and appropriate surface detail.

The environment must feel inhabited rather than empty.

## 10. NPC and traffic simulation

Implement realistic pedestrian and vehicle behavior.

Pedestrians:

- Skeletal walking animations.
- Multiple character appearances.
- Sidewalk navigation.
- Crosswalk usage.
- Obstacle avoidance.
- Idle behavior.
- Conversation behavior.
- Reactions to nearby vehicles.
- Reactions to collisions and dangerous events.

Traffic:

- Lane-based navigation.
- Intersections.
- Traffic signals.
- Turning.
- Braking.
- Following distances.
- Vehicle avoidance.
- Parking.
- Emergency vehicle behavior.
- Traffic density settings.
- Distance-based spawning and despawning.

Use object pooling and efficient AI update scheduling.

## 11. Lighting, weather and atmosphere

Implement:

- Dynamic day and night cycle.
- Sunrise and sunset.
- Cloudy weather.
- Rain.
- Thunderstorms.
- Fog.
- Wet road surfaces.
- Puddles.
- Reflections.
- Building window illumination.
- Streetlight activation at night.
- Vehicle headlight illumination.
- Weather-dependent vehicle handling.
- Ambient city audio.
- Wind and environmental effects.

Target the grounded, cinematic atmosphere associated with GTA IV.

Avoid oversaturated cartoon lighting.

## 12. Gameplay foundations

Implement a complete free-roam sandbox foundation:

- Walking.
- Running.
- Sprinting.
- Jumping.
- Crouching.
- Swimming.
- Driving.
- Vehicle interaction.
- NPC interaction.
- Health.
- Stamina.
- Inventory.
- Money.
- Shops.
- Garages.
- Vehicle ownership.
- Missions.
- Checkpoints.
- Save and load.
- Respawning.
- Police response.
- Wanted levels.
- Minimap.
- Full-screen map.
- Waypoints.
- GPS navigation.

Prioritize stable movement, driving and world interaction before expanding advanced gameplay systems.

## 13. User interface and UGN branding

Create a professional game interface with Universal Gaming Network branding.

Use:

- Dark navy backgrounds.
- Cyan accents.
- Purple accents.
- Subtle cosmic styling.
- Modern typography.
- Cinematic transitions.

The main menu should include:

- Continue Game.
- New Game.
- Free Roam.
- Settings.
- Controls.
- Graphics.
- Audio.
- Accessibility.
- Credits.
- Classic Map Viewer.

Preserve the original classic viewer functionality where legally and technically possible.

The gameplay HUD should be immersive and minimal.

Do not make the game look like a generic web dashboard.

## 14. Graphics settings

Implement functional graphics presets:

- Low.
- Medium.
- High.
- Ultra.
- Custom.

Individual settings:

- Resolution scale.
- Texture quality.
- Shadow quality.
- Draw distance.
- Model detail.
- Traffic density.
- Pedestrian density.
- Reflections.
- Ambient occlusion.
- Anti-aliasing.
- Bloom.
- Motion blur.
- Weather effects.
- FPS limit.

Target 60 FPS by default on capable desktop hardware.

Support mobile browsers through adaptive quality settings.

Do not make unsupported performance claims. Measure actual frame rates and frame times.

## 15. Browser compatibility

Support:

- Chrome.
- Edge.
- Firefox.
- Safari where technically supported.
- Android browsers.
- iOS browsers.

Support keyboard and mouse, gamepads and touchscreen controls.

Implement WebGL capability detection, graceful errors and resource loading progress.

Consider optional WebGPU enhancements while maintaining a working WebGL fallback.

The game must remain playable directly from GitHub Pages.

## 16. Performance architecture

Implement production-quality performance systems:

- Chunk-based world streaming.
- Asset preloading.
- Texture atlases.
- Instanced meshes where appropriate.
- Geometry batching.
- Object pooling.
- Spatial indexing.
- Occlusion optimization.
- LOD models.
- Physics sleeping.
- AI simulation distance limits.
- Worker threads where appropriate.
- Memory monitoring.
- GPU capability detection.
- Adaptive resolution.

Avoid loading the entire city at maximum detail simultaneously.

## 17. Security and dependency maintenance

Inspect the existing dependency repair workflow and latest package-lock.json.

Previously, the dependency repair eliminated all critical and high-severity vulnerabilities, leaving four moderate vulnerabilities.

Verify the current situation rather than assuming the previous results remain accurate.

- Resolve remaining vulnerabilities where compatible fixes exist.
- Do not disable security auditing.
- Do not introduce unnecessary dependencies.
- Preserve existing working build tools.
- Document any unresolved advisories and their actual exposure.
- Avoid destructive forced dependency downgrades.

## 18. Testing and visual verification

Use actual automated browser testing with Playwright and Chromium.

Test:

- Initial loading.
- Main menu.
- Asset loading.
- Missing asset handling.
- Character movement.
- Skeletal animation.
- Camera movement.
- Vehicle entry.
- Vehicle exit.
- Acceleration.
- Braking.
- Steering.
- Collision detection.
- NPC movement.
- Traffic behavior.
- World streaming.
- Save and load.
- Graphics settings.
- Mobile controls.
- Controller input where testable.
- GitHub Pages subpath compatibility.

Capture screenshots of:

- Main menu.
- Player character at street level.
- Detailed vehicle.
- Downtown street.
- Residential neighborhood.
- Driving gameplay.
- Nighttime gameplay.
- Rainy gameplay.
- Mobile gameplay.

Inspect the screenshots visually.

If the screenshots still resemble Roblox, Minecraft, a low-poly demo or a collection of primitive shapes, the visual milestone has failed.

Do not claim realistic graphics based solely on passing automated tests.

Record measured performance and browser console errors.

## 19. GitHub Actions and deployment

Maintain working CI workflows.

Every production deployment must validate:

- Dependency installation.
- JavaScript syntax.
- Source integrity.
- Asset integrity.
- Asset licensing manifest.
- Security audit.
- Automated browser tests.
- Production build.
- GitHub Pages deployment.

Ensure all required models, textures, animations and audio files are included in the deployment.

Verify the deployed game at:

https://universal-gaming.github.io/UGN-Grandtheftauto/

Do not publish proprietary game assets or private credentials.

## 20. Development milestones

Milestone 1 — Repository audit and baseline screenshots.

Milestone 2 — Realistic GLTF asset pipeline and PBR renderer.

Milestone 3 — Realistic rigged character and animation system.

Milestone 4 — Detailed vehicles and realistic driving physics.

Milestone 5 — One fully detailed urban district.

Milestone 6 — Roads, sidewalks and environmental props.

Milestone 7 — Pedestrian and traffic simulation.

Milestone 8 — Dynamic lighting, weather and audio.

Milestone 9 — Open-world streaming and district expansion.

Milestone 10 — Gameplay systems and persistence.

Milestone 11 — Complete UGN interface and settings.

Milestone 12 — Mobile and controller compatibility.

Milestone 13 — Performance optimization.

Milestone 14 — Comprehensive testing and security validation.

Milestone 15 — Production GitHub Pages deployment.

## 21. Acceptance criteria

The project is not complete until:

- The player uses a realistic textured and animated human model.
- Vehicles use detailed realistic models.
- Buildings have believable architecture and textured surfaces.
- The city resembles a realistic urban environment.
- Walking and driving are fully functional.
- Animations are smooth.
- Lighting and shadows look natural.
- The game has a functional main menu and settings.
- Browser controls work.
- Mobile controls work.
- Production assets have verified licenses.
- Regression tests pass.
- No critical runtime errors occur.
- The public GitHub Pages build loads correctly.
- Screenshots demonstrate substantial visual improvement over the existing Roblox-like appearance.

## 22. Execution instructions

Begin immediately.

Inspect the repository, run the existing game, capture baseline screenshots and identify the primitive rendering code that must be replaced.

Implement the actual GLTF asset pipeline and integrate a realistic rigged human character, a detailed vehicle and a textured urban street as the first playable vertical slice.

Test and visually inspect this vertical slice before expanding the city.

Do not spend multiple milestones adding minor details to the existing primitive models.

Do not return only a proposal, roadmap, pseudocode or explanation.

Use terminal commands, edit files, acquire licensed assets, execute tests, inspect screenshots, fix errors and commit working code.

Continue through the remaining milestones as execution capacity allows. Maintain DEVELOPMENT_STATUS.md with completed milestones, exact commit references, test results, known issues and the next executable task.

When encountering a blocker, investigate alternative solutions before stopping.

The goal is a genuinely playable, realistic browser-based open-world game under Universal Gaming Network branding — not another low-poly technical demonstration.

Start actual development now.
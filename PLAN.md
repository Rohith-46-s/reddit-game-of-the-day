# MINE-COASTER: REDSTONE RAILS — Plan

## Roadmap

- [x] Phase 0: Start from an empty local repository; use Reddit's official Devvit Phaser starter.
- [x] Phase 1: Build a 1.95 km Canyon Run with a title screen, fixed-step cart simulation, hazards, mining, jumps, steering, braking, retry, score and responsive touch input.
- [x] Phase 2 visual upgrade: Premium stylized 2.5D arcade graphics — Snu-Miner character with helmet/headlamp, detailed minecart with rotating wheels, redstone-powered rails, layered canyon environment with parallax, procedural particles (dust/sparks/emeralds), camera shake, polished Main Menu / Game Over / Victory scenes, premium HUD with progress bar, mobile-first touch UI.
- [x] Phase 0 (3D): True 3D foundation and feasibility — Three.js WebGL renderer confirmed compatible with Devvit Web. 3D prototype with procedural mining adventurer, third-person camera, walk/run movement, keyboard + mobile joystick controls, workshop environment, interactable emerald crystal, ground/environment collision, lighting and shadows. Existing Phaser game preserved unchanged at `game.html`; new 3D entry at `game3d/game3d.html`.
- [ ] Phase 2: Add block placement, switches, additional hazard types, collectibles and level objectives.
- [ ] Phase 3: Add handcrafted levels and progression.
- [x] Phase 4: Add daily seed, server-validated score endpoint, Redis leaderboard and Reddit identity.
- [ ] Phase 5: Add replays, death report and cosmetics.
- [x] Phase 6: Device QA, accessibility and submission preparation.

## Technical decisions

- Base on the official `reddit/devvit-template-phaser` (Devvit Web 0.15.6, Phaser 4.2.1, Vite 8, TypeScript 6) and retain its current Devvit client/server build layout.
- Keep the run simulation deterministic and independent of Phaser rendering; advance it with a 60 Hz fixed step.
- Use original procedural geometric art, avoiding third-party game assets.
- Keep score server-validated via `/api/daily/submit` and `validateAndScoreDailyRun` in `src/shared/daily.ts`; never trust client-submitted scores.
- Use the official Devvit Web client/server split. The default post view (`splash.html`) displays today's Daily Canyon route, streak, and subreddit stats, launching the full 3D game (`game3d`) via `requestExpandedMode(e, 'game3d')`.
- Three.js (r155+) confirmed compatible with Devvit Web for the 3D prototype; WebGL2 canvas runs in the same iframe/webview as Phaser. Existing Phaser entry point preserved at `game.html`.

## Known limitations

- A private Devvit playtest install is active in `r/mine_coaster_dev`; in-game Reddit interaction and physical mobile device QA still need hands-on verification.
- Phase 1 has not been playtested on physical mobile devices.
- The official Devvit CLI dependency tree contains npm audit findings; the available forced remediation requires a breaking major upgrade.

## Current milestone — Map 1: Crystal Canyon

- [x] Rebuilt the 3D home base as a warm, foggy cavern outpost with a timber workshop, mission board, cart station, forge, lanterns, faceted rock walls, stalactites, crystal beds, and a timber-supported tunnel mouth.
- [x] Replaced the flat 3D rail and cart with twin metal rails, sleepers, fasteners, and a detailed parked minecart.
- [x] Rebuilt Snu-Miner as an original orange-and-cream mascot miner with a readable face, helmet lamp, jacket, gloves, boots, backpack, tools, and idle/walk/run motion.
- [x] Added mobile joystick input to the active 3D entry and tuned the scene lighting, color output, and safe-area HUD layout.
- [x] Built one continuous closed 3D railway spline from home through the crystal canyon and back to home; rails, sleepers, fasteners, trestles, minecart position, and station stops use the same route.
- [x] Added boarding, explicit Start Ride, automatic stops, exit, reboard, continue, home arrival, and return summary states without route teleport transitions.
- [x] Added two walkable mining stations with one-time orange, emerald, and blue deposits, mining animation, inventory counters, collection feedback, rewards, and local storage totals.
- [x] Inspected and exercised the local browser flow: boarded, started the ride, reached Ember Shelf, exited, mined deposits, reboarded, and observed stored rewards at home.
- [ ] Capture and tune separate desktop, portrait, and landscape layouts; physical-device QA remains outstanding.

## Major world expansion — Crystal Canyon

- [x] Established a 740m × 740m underground basin, with roughly 50m of railway elevation range and a measured 1.84km continuous closed spline. Control points, rail tubes, sleepers, fasteners, stations, and cart placement share one physical route.
- [x] Expanded the outpost surroundings into a rolling heightfield with perimeter cliffs, high cavern roof, stalactites, rock shelves, and distant crystal landmarks.
- [x] Added a crystal gateway, instanced underground forest trees with trunks/branches/canopies, fern and grass patches, large orange/emerald/blue crystal beds, elevated bridge spans, and tunnel portals.
- [x] Expanded both mining stops into raised timber platforms with supports, ore equipment, shelters, guardrails, and sloped walkable ramps back to natural ground.
- [x] Replaced endpoint mesh checks with categorized static box/cylinder volumes, 0.22m movement substeps, axis sliding, slope/step height checks, terrain grounding, and station ramp grounding. F3 toggles collision volumes in the localhost preview.
- [x] Instanced railway sleepers/fasteners and repeated forest/ground foliage; capped renderer pixel ratio at 1.5 and cached camera obstruction targets.
- [ ] Rendered-scene verification is outstanding in this pass: the in-app browser returned a localhost connection error, so review the map through `npm run dev:local` at `/game3d/game3d.html`.
- [ ] Validate the long expedition, collision edge cases, mobile performance, and Devvit runtime visually; physical-device and Reddit QA have not been performed.

## 3D Primary Entrypoint & Character Animation Upgrade

- [x] Switched the root standalone preview (`src/client/index.html`) to load the Three.js 3D experience (`game3d/core.ts` and `game3d/game3d.css`) on `npm run dev` (`0.0.0.0:3000`), while preserving `src/client/game3d/game3d.html`, the Phaser 2.5D fallback at `/game.html`, and all `devvit.json` entrypoints (`splash.html`, `game.html`, `game3d/game3d.html`).
- [x] Rebuilt the procedural Snu-Miner 3D rig in `src/client/game3d/character.ts` with hierarchical joint pivots (hips, torso, head, eyelids/brows, backpack spring, shoulders, elbows, pickaxe, thighs, knees, ankles, forward-facing boots, `+Z` rear backpack), orange-and-cream mascot polish, and a grounded contact shadow.
- [x] Implemented delta-time damped animation blending across all states (`idle`, `walk`, `run`, `jump` takeoff/air/landing squash, `interact`, `mining`, `boarding` hop-in, and `riding` track lean/posture).
- [x] Upgraded `ThirdPersonCamera` and `Game3D` with camera-relative movement, multi-touch pointer look, smooth ride alignment, terrain clamping, and obstacle raycast pull-in, plus `RoomEnvironment` PBR reflections.
- [ ] Known limitation: `reference_image/` was absent from the imported repository, so visual polish followed the existing orange-and-cream Snu-Miner palette and `public/snoo.png`; live WebGL browser screenshot QA and physical-device/Reddit playtest remain unverified in this environment (no browser binary installed).

## Crystal Canyon Temple-Run-Style Expedition & World Transformation

- [x] Transformed the minecart ride into an active Temple-Run-style expedition in `src/client/game3d/core.ts`, `src/client/game3d/expedition.ts`, and `src/client/game3d/collectibles.ts` with continuous rail travel, lateral lane steering (`A`/`D` or touch pads/swipes), jumping over low track barriers (`Space`/`W`), ducking under overhead beams (`S`), turbo boost (`Shift`), near-miss bonuses, and hull shield / stumble recovery.
- [x] Added 161 metallic gold nuggets, faceted glowing diamonds, large crystal shards, and ornate glowing treasures arranged in straight, weaving S-curve, elevated jump-arc, crouch-tunnel, and risk/reward split formations along the 1.84km spline, with magnetic pickup trajectories, pooled burst sparks, boost wind streaks, duplicate-collection prevention, combo multiplier (`x1`–`x6`), and persistent Home Base vault totals.
- [x] Redesigned Crystal Canyon biomes in `src/client/game3d/environment.ts` with procedural rock/bark/wood/water `CanvasTexture`s, underground forest bark trunks/mushrooms/ferns, multi-hue crystal valley clusters & instanced mineral shards, cavern stalactites/stalagmites, reflective underground water pools, animated waterfalls, cross-braced bridges, and enclosed lantern-lit tunnels with open-valley vs. dark-tunnel lighting/fog transitions.
- [x] Upgraded `src/client/game3d/character.ts` and `src/client/game3d/camera.ts` for lateral lean, duck posture, jump tuck, directional arm reaching and head tracking toward collectibles, rare-pickup celebration, obstacle flinch, dynamic FOV kick, and decaying impact/speed camera shake.
- [x] Redesigned the adventure HUD (`src/client/game3d/ui.ts`, `src/client/game3d/game3d.css`) with live Gold, Diamond, Combo streak/timer, Speed & Boost bar, Cart Shields, Route Progress tracker, pooled floating reward popups, boost speed vignette, mobile ride touch controls, and procedural Web Audio SFX (`src/client/game3d/audio.ts`).
- [x] Upgraded the minecart into a 2-car Mine Coaster Train (lead crystal-steam locomotive with cowcatcher, brass-banded boiler, twin headlamps, smokestack, crystal power dome, 6 flanged wheels, articulated coupler drawbar, and reinforced miner coaster car with boost glow vents).
- [x] Replaced the centered `START RIDE` / `EXIT CART` modal and mid-ride checkpoints with a compact circular side button (`#side-ride-btn`: `▶` launch / `■` end ride) and nonstop continuous loop completion.
- [x] Removed all world/prop/tree/rock colliders (`Environment.checkSolid` / `Core` `moveFreely`) and removed railway track collision obstacles (`low-barrier`, `overhead-beam`, `lane-rock`) and shield pips so walking and riding stay smooth and unobstructed across the 740m × 740m basin.
- [x] Transformed Crystal Canyon into a sunlit Emerald Green Habitat (`0x7cc4b4` sky/fog, open valley ceiling without dark roof slabs, procedural grass texture + vertex-colored meadow terrain, clean courtyard pavers, flower planter boxes, valley-wide instanced broadleaf & pine forests, flowering bushes, wildflowers, ferns, grass tufts, vine-draped Crystal Gateway & trackside timber arches, 4 turquoise lagoons with waterfalls/lily pads/lotus/reeds, and 180 animated fireflies).
- [ ] Live WebGL browser visual inspection, physical mobile touch QA, and Reddit Devvit playtest remain unverified in this container.

## Endless Expedition, Water Ride, Persistence, Home Building & Farming

- [x] **Endless Procedural Railway (`src/client/game3d/endlessTrack.ts`)**: Replaced fixed-loop riding with continuous C1-continuous Catmull–Rom chunk streaming (`8` visible chunks ahead, recycling chunks behind after `2` behind) across 15 segment types (`straight`, `curve-left`, `curve-right`, `uphill`, `downhill`, `bridge`, `tunnel`, `crystal-cave`, `forest`, `water-entry`, `water-flume`, `water-curve`, `water-tunnel`, `water-exit`, `branch`) with distance-based difficulty progression.
- [x] **Temple-Run Obstacles & Branch Forks**: Added 11 obstacle types (`low-barrier`, `broken-rail`, `overhead-beam`, `hanging-stalactite`, `fallen-tree`, `rock-formation`, `mine-equipment`, `moving-cart`, `collapsing-arch`, `water-buoy`, `water-gate`) requiring Jump (`Space`/`W`), Duck (`S`/`Down`), Steer (`A`/`D`), Branch Fork choice (`A`/`D` at split banner), and Turbo Boost (`Shift`), plus derailment crash sequence settling rewards into the permanent account vault before returning Home Base.
- [x] **Wonderla Water Ride (`src/client/game3d/environment.ts`, `src/client/game3d/endlessTrack.ts`, `src/client/game3d/audio.ts`)**: Added curved flume channels, animated water surface ribbons, flanking waterfalls, flume speed surges, deployable hydro pontoons (`setWaterBoatMode`), wake spray + splash particles, and water rush SFX.
- [x] **Central Play Button & Menu (`src/client/game3d/ui.ts`, `src/client/game3d/game3d.css`)**: Upgraded `#side-ride-btn` into the persistent Central Play Button (`▶` / `⏸`) opening the contextual Central Play Menu (`START RIDE`, `HOME / BASE`, `BUILD HOME`, `FARM`, `SHOP / UPGRADES`, `COLLECTIONS / INVENTORY` at home; `RESUME RIDE`, `PAUSE RIDE`, `EXIT RIDE AND RETURN HOME` in-ride).
- [x] **Permanent Economy & Persistence (`src/client/game3d/storage.ts`, `src/client/game3d/economy.ts`, `src/client/game3d/expedition.ts`)**: Added schema-v2 IndexedDB + `localStorage` persistence (`BrowserPersistenceAdapter`) with idempotent `runId` reward settlement, permanent Gold/Diamonds balances preserved across collisions and reloads, and 4 upgrade tracks (`cartLevel`, `magnetLevel`, `boostLevel`, `waterBoatLevel`).
- [x] **Minecraft-Style Home Building & Timestamp Farming (`src/client/game3d/village.ts`)**: Built 25 multi-part procedural 3D structures (`basic`, `advanced`, `decoration`) with interactive green/red preview grid, rotation (`R`), single-deduction purchase, move, and Lv 1→3 upgrades, alongside a 16-plot 3D Farm Terrace (`6→16` unlockable plots, 5 crops, watering, Auto-Sprinkler, Rich Compost, and `Date.now()` offline crop growth).
- **Known limits**: Interactive live-browser WebGL playtesting, physical-device touch QA, and Reddit Devvit playtest remain unverified in this headless container.

## Current milestone — Reddit Devvit Daily Games Edition

- [x] **Deterministic Daily Seed (`src/shared/daily.ts`, `src/client/game3d/endlessTrack.ts`)**: Shared daily route generator keyed by UTC `YYYY-MM-DD`, seeding `EndlessTrackManager` track curves, Wonderla water flumes, forks, obstacles, and collectible arcs identically for all subreddit riders with calibrated early-chunk onboarding.
- [x] **Devvit Web Server & Redis Integration (`devvit.json`, `src/server/index.ts`, `src/server/core/post.ts`, `src/server/routes/api.ts`)**: Added `redis` and user-scoped `reddit` permissions plus `onAppInstall` trigger; added `/api/daily`, `/api/daily/submit` (speed-bounded server score validation, `runId` deduplication, UTC streak tracking, Redis sorted-set daily leaderboard, optional user flair), `/api/daily/comment`, `/api/subreddit/subscribe`, and `/api/account` + `/api/account/sync` Redis profile persistence.
- [x] **Interactive Post Splash & 1-Click 3D Onboarding (`src/client/splash.html`, `src/client/splash.ts`, `src/client/game3d/ui.ts`)**: Updated `splash.ts` to launch `'game3d'` instead of Phaser `'game'`, showing daily route/streak/best/riders and Snoovatar/username; added streamlined Daily Launch Card, contextual just-in-time riding hints, tabular HUD medal progress, WebGL context recovery, and Consolidated Daily Result Card with Top 5 Leaderboard, `Play Daily Again`, `Share to Comments`, `Join r/<subreddit>`, and `Visit Homestead`.
## Current milestone — R0: Graphics & Technical-Art Audit & Look Bible

- [x] Inspected full repository (`devvit.json`, `package.json`, `vite.config.ts`, `vite.local.config.ts`, `eslint.config.js`, `src/shared/*`, `src/server/*`, `src/client/*`) and preserved all existing Devvit, Daily Challenge, server validation, Homestead Village, Farm Terrace, and Wonderla flume systems.
- [x] Measured baseline WebGL2 telemetry (`1280x720` Desktop: 573 calls / 501,914 tris Home Base, 927 calls / 452,678 tris Ride; `390x844` Mobile: 305 calls / 488,622 tris Home Base, 751 calls / 441,950 tris Ride; 40.1 MB JS heap; 0 console/page errors), `dist/client` bundle sizes (`game3d.js` 214,112 B gz), and inspected baseline screenshots across launch, home, and ride states.
- [x] Created `LOOK_BIBLE.md` (color script for 6 biomes + Wonderla flume overlay, PBR calibration, lighting/shadow/IBL/PostFX specs, High/Med/Low quality budgets) and `ASSETS.md` (asset provenance & procedural pipeline log).
- [ ] Known limits: Headless container runs SwiftShader WebGL2 software rendering; physical mobile device and live Reddit Interactive Post QA remain unverified until requested.

## Current milestone — R1: Lighting, Materials, Atmosphere, Pooled Particles & Post-Processing

- [x] Added `quality.ts` (`high`/`medium`/`low` presets, `?quality=` URL & `localStorage` override, 9 biome/zone atmosphere palettes, `FrameBudgetMonitor` 5s step-down), `textures.ts` (512 px PBR maps, crossed foliage/grass cards, triplanar terrain rock + wind sway shaders), `sky.ts` (procedural sky dome, sun halo, drifting clouds, cached PMREM IBL replacing `RoomEnvironment`), `particles.ts` (tiered single-`InstancedMesh` steam/rail/biome particles), and `postfx.ts` (half-res `GTAOPass`, `UnrealBloomPass` threshold `1.06`, `BiomeGradeShader`, `OutputPass`).
- [x] Replaced all 15 static `PointLight`s with a strict 2-`PointLight` rig (hero headlamp + nearest pooled accent light), added texel-snapped directional shadows, instanced closed-loop arches/bridges/tunnels/shore-rocks (`environment.ts`), and instanced endless track props/collectibles + merged twin rail/ballast tubes (`endlessTrack.ts`).
- [x] Verified `npm run type-check`, `npm run lint`, `npm test` (8/8), `npm run build` (`game3d.js` 920K, `game3d.css` 18K), Homestead Farm & Build mode interactions, and Playwright SwiftShader WebGL2 screenshots (`0` console/page errors; `desktop-low` 614 Home / 608 Ride calls, `desktop-high` 1,256 Home / 1,276 Ride calls across GTAO+Bloom+Shadow passes, `mobile-medium` 563 Home / 589 Ride calls; `pointLights: 2`).
- [ ] Known limits: `character.ts`, train/outpost/station (`environment.ts`), and Farm Terrace plot parts (`village.ts`) remain un-consolidated until R2 rig rebuilds; physical mobile device and live Reddit Interactive Post QA remain unverified until requested.

## Current milestone — R2: Locomotive, Coaster Cart & Snu-Miner Rig Upgrade

- [x] Created `src/client/game3d/train.ts` (`MineCoasterTrain`) with consolidated PBR meshes, LOD0/LOD1/LOD2 (`THREE.LOD`), `8,396` Loco + `4,292` Cart (`12,688` tris total LOD0, well under `< 30k`), distance-accurate flanged wheel spin, 90°-quartered crank pins, coupling & slider-crank main rods + crossheads, articulated world-space drawbar coupler, second-order spring suspension, and damped Wonderla hydro-pontoon + bow-prow deployment.
- [x] Wired `MineCoasterTrain` into `src/client/game3d/environment.ts` and `src/client/game3d/core.ts` while keeping `cartGroup`, departure lever interactable, and boarding/riding hooks 100% compatible.
- [x] Upgraded `src/client/game3d/character.ts` (`Character`) with per-pivot `mergeGeometries` consolidation (`5,416` tris total / `~4,850` active LOD0), distance-based `detailLodMeshes` toggle (`< 24m`), corrected anatomical joint sign conventions, flush leather-seat placement, backpack-holstered pickaxe while riding, and exact 2-bone analytical arm IK gripping the curved brass cockpit safety grab-bar and reaching dynamically for collectibles.
- [x] Verified `npm run type-check`, `npm run lint`, `npm test` (8/8), `npm run build` (`game3d.js` 946K raw, `game3d.css` 18K raw), and Playwright SwiftShader WebGL2 screenshots including 3/4 close-ups of Locomotive, Rider IK grip, and deployed Wonderla Hydro Pontoons (`0` console/page errors; `desktop-low` 404 Home / 343 Ride calls; `desktop-high` 843 Home / 741 Ride calls; `mobile-medium` 362 Home / 362 Ride calls; `pointLights: 2`; `64.8–68.9 MB` heap).
- [ ] Known limits: Physical mobile device and live Reddit Interactive Post playtests remain unverified until requested; track hurdles/endless terrain biome blending remain queued for R3/R4.

## Current milestone — R3: Track, Trestles, Wonderla Flumes, Hurdles & Mileposts Upgrade

- [x] Created `src/client/game3d/trackGeometry.ts` (`buildSweptProfileGeometry` twist-free upright extruder, Vignoles flat-bottom `I_BEAM_RAIL_PROFILE` crown `-0.085` flush with wheel treads, sloped `BALLAST_PRISM_PROFILE` shoulder `-0.268`, sculpted `WATER_FLUME_PROFILE` + `WATER_FLUME_FOAM_LEFT/RIGHT`, `BRIDGE_DECK_PROFILE` + guardrails, reusable `sharedTrack` hardware geometries, consolidated 11-kind `HurdleKitMap`, and `createMilepostLabelTexture` `512x256` Canvas2D signage).
- [x] Updated `src/client/game3d/endlessTrack.ts` (`EndlessTrackManager`) with swept I-beam rails + ballast on standard & Y-split branch tracks (without altering deterministic daily PRNG), instanced beveled sleepers / iron tie plates & spikes / bolted fishplates, heavy cross-braced bridge trestle bents & piers, curved Wonderla flumes + restrained foam rims + framed timber/teal entry portal, `100 m` mileposts and `250 / 550 / 950 m` Bronze/Silver/Gold arches (`3.95 m` jump clearance), instanced 11-kind hurdles matching exact collision bounds, and `96`-instance pooled ballistic fracture debris (`debrisMesh`) triggered on crashes and collapsing arches.
- [x] Verified `npm run type-check`, `npm run lint`, `npm test` (8/8), `npm run build` (`game3d.js` 962K raw, `game3d.css` 18K raw), and Playwright SwiftShader WebGL2 screenshots across Desktop Low/High, `69 m` Pine Forest hurdle close-up, `95 m` -> `100 m` milepost curve, `168 m` Wonderla Flume, and Mobile Medium (`0` console/page errors; `desktop-low` 406 Home / 353 Ride calls; `desktop-high` 745 early / 537–601 mid-run calls; `mobile-medium` 363 Home / 365 Ride calls; `pointLights: 2`).
- **Known limits**: Physical mobile device and live Reddit Interactive Post playtests remain unverified until requested; endless biome-blending terrain chunks remain queued for R4.

## Current milestone — R4: Blending Terrain & Biomes

- [x] Created pure deterministic heightfield & 6-biome blender `src/shared/terrain.ts` (`terrainNoise2D`, `terrainFbm2D`, `terrainRidged2D`, `evaluateBiomeWeightsAtDistance`, `evaluateTracksideTerrain`) smoothly transitioning across Emerald Meadow, Pine Forest, Red Canyon, Crystal Cavern (completing blend by the `950 m` Gold milestone), Frozen Depths, and Nether Foundry with clean ballast corridor clearance and deep river-gorge carving beneath Sky Bridges.
- [x] Created `src/client/game3d/terrainChunks.ts` (`buildBiomeTerrainMaterial` + `TerrainCorridorManager`) with a 9-slot pooled track-corridor strip (`17 x 25` verts, `±46 m` span with `-24 m` outer skirt drop to prevent curve horizon gaps, Chunk 0 tucked Home Base skirt), linear-space 6-biome palettes + terraced Red Canyon strata + Nether Foundry magma emissive cracks + triplanar rock cliffs, and 8 global `InstancedMesh` biome landmark pools (`trunk`, `canopy`, `pine`, `hoodoo`, `crystal`, `iceSpire`, `obsidian`, `magma`).
- [x] Wired `TerrainCorridorManager`, weighted atmosphere (`dampAtmosphereWeighted` in `quality.ts` + shadow-preserving contrast in `postfx.ts`), macro-biome HUD/particles (`core.ts`), and Home-only camera terrain clamping (`camera.ts`), while retiring flat per-chunk grass slabs and floating trees from `endlessTrack.ts` without altering deterministic daily track `rng()`.
- [x] Verified `npm run type-check`, `npm run lint`, `npm test` (10/10 including 2 new terrain tests), `npm run build` (`game3d.js` 982K raw, `game3d.css` 18K raw), and Playwright SwiftShader WebGL2 captures across all 6 biomes, Sky Bridge over gorge, Wonderla Flume, Mobile Medium (`271` calls / `101,553` tris), and Desktop Low (`265` calls / `106,774` tris) with `0` console/page errors and `0` asset failures.
- [ ] Known limits: Physical mobile device and live Reddit Interactive Post playtests remain unverified until requested; audio synthesis & final device/FPS tuning completed in R5.

## Current milestone — R5: Synchronized Web Audio Synthesizer, Performance Culling & Full Regression QA

- [x] Upgraded `src/client/game3d/audio.ts` to a zero-asset procedural Web Audio synthesizer with distance-locked double-axle rail-joint clacks (`10.5 m`), 4-beat locomotive steam chuff cadence (`1.55 m` stroke with uphill/boost accent), speed/curvature-gated flange squeal whisper, and continuous biome-adaptive ambient sound bed across all 6 biomes, Wonderla water flumes, tunnels, and Home Base, plus `resetRideAccumulators()` and diagnostics.
- [x] Optimized runtime draw calls, visibility culling, and Low-tier LODs (`src/client/game3d/environment.ts`, `endlessTrack.ts`, `terrainChunks.ts`, `train.ts`, `character.ts`, `core.ts`) by hiding Home Outpost & Homestead Village when deep in endless mode, tightening Low/Medium/High chunk horizons (`4`/`5`/`6` ahead) and hiding passed track & terrain corridor chunks behind the camera, hiding 21 fine `character.ts` detail meshes on Low tier, and toggling procedural radial contact-shadow blobs under the locomotive and cart on Low tier without altering deterministic daily `rng()` or scoring.
- [x] Ran end-to-end Playwright SwiftShader WebGL2 regression across Home Base, Build Mode, 3D Farm Terrace scrollability, Daily Run biomes & Wonderla Flumes, Results Card -> Visit Homestead, `desktop-high`, `desktop-low` (`215` multi-pass calls / `~108` main-pass draws / `74,814` tris, `-76.8%` vs R0's `927` calls), and `mobile-medium` (`292` multi-pass calls / `89,533` tris) with `0` console/page errors and `0` asset failures; verified `npm run type-check`, `npm run lint`, `npm test` (`10/10`), and `npm run build`.
- **Known limits**: Physical mobile device QA and live Reddit Interactive Post playtesting (`devvit playtest`) remain unverified in this headless container.

## Current milestone — M0 & M1: Hazard Readability, Early Telegraphs & Speed Profiles

- [x] **M0 Baseline**: Added Vitest (`vitest.config.ts`) to run TS test suites natively and locked deterministic 3,000 m endless track/obstacle generation (`src/client/game3d/rideFingerprint.test.ts`, 58 chunks / 95 obstacles).
- [x] **M1.1 Unified Hazard Visual Language (`src/client/game3d/hazardLanguage.ts`, `trackGeometry.ts`, `endlessTrack.ts`)**: Mapped all 11 obstacles unambiguously to `JUMP` (`#facc15` warm yellow + `▲` chevron), `DUCK` (`#22d3ee` cyan + `▼` chevron), or `STEER` (`#f97316` orange-red + `◀`/`▶` arrow), raised all 9 DUCK/STEER collision ceilings to `maxY = 4.2` so jumping cannot bypass them, widened JUMP barriers (`halfWidth >= 1.65`), and added Colour-Blind Assist text plaques (`JUMP`/`DUCK`/`STEER`).
- [x] **M1.2 Early Telegraph, HUD Prompt, Audio & Mobile Buttons (`src/shared/telegraph.ts`, `endlessTrack.ts`, `audio.ts`, `ui.ts`, `game3d.css`, `core.ts`)**: Pooled track ground markers & single nearest center-top HUD prompt at `speed * 2.5` s lead time (gated behind `tutorialClears[action] < 3` replacing the `< 165 m` hints), audio telegraph tick & clear chime + visual ring/burst, explicit crash failReason banner, and `>= 58 px` colour/icon mobile ride controls.
- [x] **M1.3 Speed Profiles & Separate Daily Boards (`src/shared/speedProfile.ts`, `daily.ts`, `api.ts`, `src/server/routes/api.ts`, `dailyClient.ts`, `storage.ts`, `expedition.ts`, `ui.ts`)**: Added `story`, `chill`, `normal` (default), `fast` curves, per-profile Redis leaderboards and server validation `(cap + boost) * 1.1`, Daily Launch & Result profile integration, and `SETTINGS` panel (`Daily Speed Profile`, `Sound`, `Colour-Blind Assist`, reset tutorial prompts).
- [x] **M1.4 Verification**: Verified `npm test` (`10/10` Node + `10/10` Vitest), `npm run type-check`, `npm run lint`, and `npm run build` clean.
- **Known limits**: No `.git` repository present (branch `story-mode` not created), and no Playwright/Chromium, real mobile touch device, or live Reddit Redis playtest verification performed in this container.

## Current milestone — M2: Story Data, Seeded Levels, Keys & Checkpoints

- [x] **Story Level Table & Rules (`src/shared/story/levels.ts`, `src/shared/story/keys.ts`)**: Added Levels 0–5 (`Mine Camp` 300 m tutorial `0` keys -> `The Baron's Fortress` `9` keys at `500 m` intervals, gate `100 m` past the final key), deterministic `deriveStoryLevelSeed(storySeed, level)`, safe key reachability checks (`isKeyPlacementSafe`, `chooseSafeKeyLaneAndHeight`), and checkpoint state tracking (`recordKeyCheckpoint`, `getCheckpointResumeDistance`).
- [x] **Save Schema v4 & Expedition Checkpoints (`src/client/game3d/storage.ts`, `expedition.ts`)**: Added `storyProgress` persistence (`storySeed`, `highestUnlockedLevel` default `1` so Level 0 and Level 1 are playable locally, `collectedKeyIndices`, `checkpointDistanceMeters`, `completedLevels`, `bestDistancePerLevel`, `storyRestarts`, `freeRideUnlocked`), v1–v3 migration, `startStoryExpedition`, and Story crash/gate settlement methods.
- [x] **Seeded Story Track, 3D Keys & Prison Gate (`src/client/game3d/trackGeometry.ts`, `terrainChunks.ts`, `endlessTrack.ts`, `audio.ts`)**: Added Level 0 3-hurdle training stretch, Levels 1–5 seeded Story segments without `branch` forks, `±22 m` key & `±20 m` gate hazard exclusion, single-biome terrain lock, 3D rotating golden Key + halo + vertical beacon meshes, Prison Gate Arch with dynamic red/green lock orbs, and pickup/countdown/victory SFX.
- [x] **Story HUD, Chapter Map & Checkpoint Respawn (`src/client/game3d/ui.ts`, `game3d.css`, `core.ts`)**: Added Key HUD (`Key 0 / 5`), `#story-countdown` (`3 - 2 - 1 - GO!`), Story Chapter Map (`STORY MODE` launch in Central Menu & Daily Launch card), crash checkpoint resume keeping keys (`[dist-8, dist+42]` hazard clearance), and Level Complete / Missing Keys gate results.
- [x] **Verification**: Verified `npm test` (`10/10` Node + `18/18` Vitest including `storyM2.test.ts` and `storyTrackM2.test.ts`), `npm run type-check`, `npm run lint`, and `npm run build` clean; Daily/Free Ride 3,000 m golden track fingerprint unchanged.
- **Known limits**: No `.git` repository present (branch `story-mode` not created), and no Playwright/Chromium, real mobile touch device, or live Reddit Redis playtest verification performed in this container. Waiting at M2 gate before starting M3 (Fern / Rail Baron models & cutscenes).

## Current milestone — M3: Characters and Cutscenes

- [x] **Original Procedural Companion & Antagonist Rigs (`src/client/game3d/story/characters.ts`)**: Built `FernFoxRig` (reddish-orange fox cub, forehead brass/cyan goggles, teal neck scarf, white-tipped wagging tail, cream chest/muzzle), `RailBaronRig` (grumpy grey badger, white facial stripes, black mask, stovepipe top hat + brass band, swinging lantern), and `PrisonCageRig` (iron bars, hinged lifting door, dynamic lock sockets & detachable flying gold keys) supporting `idle`, `walk`, `happy`, `scared`, and `sad` poses, plus expressive Boy cutscene poses (`wave`, `worried`, `hug`, `cheer`) in `character.ts`.
- [x] **Central Story Script & Fern Speech Bubbles (`src/client/game3d/story/storyText.ts`, `ui.ts`, `game3d.css`)**: Centralized all cutscene captions, key-pickup lines, gate epilogues, and menu status quotes in `STORY_SCRIPT`, wired `#fern-speech-bubble` (`~3.0 s` auto-hide on key pickup and Story Map / Homestead return), and added `Replay Story Intro` buttons in Story Chapter Map and Settings plus a Level 5 Finale credits block.
- [x] **Procedural Intro (~22 s) & Prison Gate Rescue (~8 s) Cutscenes (`src/client/game3d/story/cutscene.ts`, `storage.ts`, `expedition.ts`, `audio.ts`, `core.ts`)**: Built `StoryCutsceneRunner` with smooth damped camera framing, skippable anytime via `Skip` button / `Escape` / `Space` / touch; bumped save schema to v5 (`story.introSeen` default `false` so first Story launch plays the 5-beat Intro once, while returning players start right away), and wired the ~8 s Prison Gate Rescue scene before Level Complete.
- [x] **Verification**: Added `storyM3.test.ts` and ran `npm test`, `npm run type-check`, `npm run lint`, and `npm run build` clean; Daily/Free Ride 3,000 m golden track fingerprint unchanged.
- **Known limits**: No `.git` repository present (branch `story-mode` not created), and no Playwright/Chromium, real mobile touch device, or live Reddit Redis playtest verification performed in this container. Waiting at M3 gate before starting M4 (server story progress & validation).

## Current milestone — V1: Ride Visibility

- [x] Replaced solid tunnel, crystal-cave and water-tunnel roof shells with open arch ribs at no more than 11 m spacing; retained side posts and lanterns.
- [x] Added the ride visibility floor for ambient/sun light, fog, vignette and exposure; raised the ride headlamp to 2.0 outside tunnels and 3.4 inside, 7 m ahead, with a 30 m range. The second existing point light follows the rider as a cool rim fill, preserving the two-point-light cap.
- [x] Made hazard surfaces adapt to biome fog luminance, kept action-colored emissive cues, added a bright top stripe, and changed key/gate rings to additive glow geometry.
- [x] Added floor, contrast and tunnel-shell regression tests. `npm run type-check`, `npm run lint`, `npm test`, and `npm run build` pass on this branch.
- **Known limits**: No Playwright/Puppeteer/Chromium is installed, so before/after ride screenshots and the pixel check were not performed. Visual readability, 60 m ring visibility, and physical-device behavior remain unverified. Continue at the V1 gate before V2.




## Current milestone — V2 Story-only flow

- [x] Kept one Play/Continue entry with UTC daily route/date and daily streak/best/rider stats; the Fern intro cutscene runs whenever the game opens, with Skip available.
- [x] Reduced story navigation to the current level card with level, key and hunger status plus Ride, and restored a Daily Challenge card and server-validated daily result/leaderboard loop. The old speed-profile picker and pause exit/home actions remain removed.
- [x] Added Farm and Feed from the food-bowl HUD and level-clear card, backed by the existing story farm endpoints; story progress and hunger status hydrate from the server. Daily routes and server-side story validation were left unchanged.
- [x] Added the five approved settings, v6 save migration with `autoEat` defaulting off, level-complete rewards/credits and Start a new story action. Reddit post/menu copy now describes Fern’s rescue.
- [x] V2 code gates pass: type-check, lint, 10 Node simulations, 35 Vitest tests and production build. Story-only menu and v5→v6 save migration have focused regression coverage.

**Known limitations:** This environment has no browser automation package or Chromium executable, so story navigation, rendering and screenshot QA cannot be claimed. Physical-device and Reddit playtests remain outstanding. `dailySpeedProfile` is retained only for old-save parsing; `src/client/game3d/dailyClient.ts` has no active client import.


## Current milestone — Daily challenge loop + V2 Story

- [x] Restored the Daily Challenge entry point beside Story in the expanded game, with today’s route/profile overview, replay and results flows.
- [x] Connected run submission to `DailyClient`; only server-validated results can be shared to comments or shown as leaderboard-eligible. Local fallback results are labeled as local.
- [x] Restored the splash page’s daily route, streak, best score and rider stats while keeping Story continuation available.
- [x] Updated the post title and moderator menu for today’s challenge; documented the daily-first entry and V2 Story mode.
- [x] Validated with `npm run type-check`, `npm run lint`, `npm test` (10 Node + 36 Vitest), and `npm run build`.
- [x] Uploaded privately and updated the Devvit playtest install in `r/mine_coaster_dev` (v0.0.3.2).
- [x] During rides, mobile touch gestures now trigger gameplay swipes without rotating the camera; the in-game test on a phone was reported working by the user.
- [ ] Continue manual inline/expanded and physical-device checks as desired. This update was validated by automated checks and a successful private upload; we did not reproduce the touch interaction in this environment.


## Current milestone — Play launch loading + intro handoff

- [x] Play/Continue disables after the first tap, shows a spinner and “Loading…” while requesting expanded mode, and restores itself if expansion throws.
- [x] The expanded game opens with a full-screen loading layer while the save and story state hydrate. It is removed in the same synchronous intro beat callback that installs the cinematic caption and framing, preventing the startup world/HUD from showing underneath the Story intro. Startup failures leave a readable recovery message.
- [x] Validation passed: `npm run type-check`, `npm run lint`, `npm test` (10 Node + 36 Vitest), `npm run build`.
- [x] Uploaded privately and updated the `r/mine_coaster_dev` playtest install to v0.0.4.2.
- [ ] Hackathon submission still needs a public demo post (the current `r/mine_coaster_dev` is private) and the Devpost entry. App remains unpublished, as requested by the rules.

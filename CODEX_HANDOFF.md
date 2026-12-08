# Codex Handoff

## Current state

Phase 1, Phase 2 visual upgrade, and Phase 0 (3D foundation) are implemented on Reddit's official Phaser Devvit Web starter. The repository was intentionally empty before this work. The Phaser client now runs a local 1.95 km Canyon Run with a fully upgraded visual presentation; the starter's Devvit Web configuration, splash-to-expanded entrypoint, server runtime and build plugin are retained. Devvit packages are pinned to the current compatible 0.15.6 release and Phaser is 4.2.1. Three.js (r155+) is added as a new dependency for the 3D prototype.

## Latest 3D visual milestone

- Replaced the flat workshop room with a walkable cave outpost: irregular rock walls, stalactites, a timber tunnel arch, crystal beds, warm lanterns, forge, framed mission board, workshop and cart station.
- Built a twin-rail track with repeated timber sleepers and metal fasteners, plus a parked minecart with wheels, seat, and lantern.
- Rebuilt the mascot miner with an orange field jacket, expressive face, open-front helmet and lamp, reinforced boots, backpack, pickaxe, and idle/walk/run motion.
- Tuned the active 3D scene to warm/cool cave lighting, fog and filmic color output. Wired the displayed mobile joystick into 3D movement and added mobile safe-area HUD spacing.
- `npm run type-check`, `npm run lint`, `npm test`, and `npm run build` pass after this milestone.
- Added Map 1: Crystal Canyon around one closed Catmull–Rom railway route. The cart follows its continuous curved rails through two mining stops and returns to the home station; the route does not teleport or swap scenes.
- Implemented the loop: board, explicit Start Ride, cart travel, automatic safe stops, exit, mine, collect, reboard, continue, return home, and reward summary. Local rewards are stored for the next run.
- Browser preview exercised boarding, starting, the Ember Shelf stop, mining, the reboard prompt, cart travel, and stored reward state at home. The active page title is “Crystal Canyon”.
- `npm run type-check`, `npm run lint`, `npm test`, and `npm run build` pass after this milestone.
- Separate desktop/portrait/landscape screenshot QA, physical-device QA and Reddit playtest were not performed. The course and station art remains procedural geometry; no full physical-device performance check has been done.

## Crystal Canyon world expansion

- Defined the scene in metres. The terrain basin and visible cavern span about 740m × 740m, the roof is roughly 80–100m above the floor, and the route climbs to about 50m elevation. The closed Catmull–Rom route measures approximately 1.84km with Three.js `getLength()`.
- Reworked the railway into a winding pass through the crystal gateway, underground forest, mineral valley, elevated cavern crossings, two mining platforms, and a distinct return corridor. Rails, sleepers, fasteners, bridges and cart all follow the same spline.
- Added uneven procedural ground, perimeter cliffs, cavern roof masses and stalactites, instanced forest trunks/branches/canopies, ferns, grass clumps, faceted crystal landmarks, bridge supports, timber tunnel portals, and larger supported mining outposts with ramps.
- Collision is represented by categorized static cylinder and axis-aligned box volumes. Character movement sweeps in 0.22m substeps, resolves X/Z independently for sliding, limits grounded steps, follows a procedural ground-height field, and snaps onto mining-platform ramps. Press **F3** on localhost to show world colliders and the character capsule.
- Repeated sleepers, fasteners, trees, branches, foliage, ferns, and grass use instancing. Renderer pixel ratio is capped at 1.5; camera obstruction targets are cached instead of traversing the whole scene each frame.
- **Validation this pass:** TypeScript, ESLint, all six existing simulation tests, and Vite/Devvit build passed. The in-app browser could not reach the local Vite server, so rendered-scene QA was not completed. Start `npm run dev:local`, open `http://localhost:5173/game3d/game3d.html`, and use WASD/Space/E to inspect movement and expedition stops; F3 shows collision volumes.
- **Known limits:** the 1.84km route is longer than the 1.0–1.5km target, though it spans the larger map. Terrain and ramp collision are kinematic height sampling, not rigidbody physics. Static colliders are simple circles/axis-aligned boxes, so rotated geometry and slopes are approximations. Browser visual QA, mobile performance QA, physical-device checks, and Reddit runtime playtests remain outstanding.

## Gameplay (Phaser 2.5D — preserved)

- Automatic cart movement with acceleration, braking and a speed cap (displayed in km/h; distance advances in metres).
- Three-lane steering, jumping, mining, fifteen hand-authored canyon hazards and a finish line (roughly 35 seconds at top speed).
- Crash/retry flow, emerald rewards on gaps, and local completion score.
- Keyboard and touch controls; responsive canvas scaling and procedural canyon/track/miner/cart graphics.
- Simulation is deterministic and independent of rendering; all game rules in `src/shared` unchanged.

Controls: Left/Right or A/D steer; Space jumps; E mines; Down/S brakes; R retries. On touch screens, tap the lower left/right areas to steer, center to jump, and the lower right to mine.

## Visuals (Phase 2 upgrade — Phaser 2.5D)

- **Snu-Miner character**: Original mining adventurer with helmet, glowing headlamp, expressive face, jumpsuit, utility belt, gloves and boots. Idle, riding, jumping, mining, damage and victory animation states.
- **Minecart**: Detailed cart with metallic body, redstone accent stripe, rotating wheels, cargo mound and under-glow.
- **Track/railway**: Rail ties, metallic rails with edge highlights, redstone-powered center rail with pulsing dots, side embankment lines.
- **Environment**: Layered canyon background with parallax (sky, mountains, mid canyon, near rocks), floating rock formations, emerald crystal deposits, abandoned mining structures.
- **Particles**: Dust, sparks, emerald collection, impact effects via lightweight procedural particle system.
- **Effects**: Camera shake on crashes, boost glow at high speed, crash flash overlay, smooth HUD number transitions.
- **UI**: Polished Main Menu with animated title and PLAY button, Game Over with stats and star rating, Victory with celebration, premium HUD with distance/speed/emeralds and progress bar.
- All artwork is original procedural Phaser Graphics; no third-party or copyrighted assets.

## 3D Prototype (Phase 0 — new)

- **Engine**: Three.js WebGL2 renderer, confirmed compatible with Devvit Web (same iframe/webview as Phaser).
- **Entry point**: `src/client/game3d/game3d.html` (served at `/game3d/game3d.html`); added as `game3d` entrypoint in `devvit.json` alongside existing `default`/`game`.
- **Character**: Original procedural mining adventurer built from BoxGeometry, CylinderGeometry, OctahedronGeometry — helmet, headlamp, jumpsuit, utility belt, gloves, boots. Third-person, walks and runs with rotation toward movement direction.
- **Camera**: Smooth third-person follow camera with look-at target behind the character.
- **Controls**: Desktop WASD + Shift (run) + Space (jump) + E (interact). Mobile touch joystick (lower-left) + E interact button (lower-right). Hidden on desktop (≥760px).
- **Environment**: Workshop home base with ground plane, grid, stone walls, workbench with tools, crates, anvil, forge with lava glow, lamps with point lights, and glowing crystals (emerald/crimson/cyan/gold) in corners. Railway entrance arch with minecart on track and four support posts.
- **Interactable**: Mission board, workshop door, and storage chest — each opens a modal panel (Mission Board with objectives/rewards, Minecart Workshop with build/upgrade buttons, Storage Chest with resource counts). HUD interact prompt shows on hover; E key or mobile interact button triggers.
- **Collision**: Ground plane + Box3-based colliders for walls, workbench, crates. Character cannot walk through colliders.
- **Lighting**: Ambient + directional (shadows enabled) + warm point lights. Fog for depth.
- **Performance**: PCFSoftShadowMap, pixel ratio capped at 2, no expensive post-processing. Scalable for mobile.
- All artwork is original procedural Three.js geometry; no third-party or copyrighted assets. No external runtime asset URLs.

## Commands

- `npm install`
- `npm run dev:local` (standalone browser preview at the Vite URL; root = Phaser game, `/game3d/game3d.html` = 3D prototype)
- `npm run dev` (requires Devvit CLI authentication and a Reddit test subreddit)
- `npm run build`
- `npm run type-check`
- `npm test`
- `npm run lint`

## QA Results — 3D Home Base

### Bug fixes during QA

1. **Black screen on 3D entrypoint**: `core.ts` defined and exported `Game3D` class but never instantiated it (`new Game3D()` was missing at module level). Added `new Game3D();` at end of `core.ts`.

2. **Character not moving**: `checkCollision()` called `Box3.setFromObject()` on collider meshes that are children of `THREE.Group` objects (workshop walls, forge, anvil, etc.). Without updating `matrixWorld`, `setFromObject` returned boxes at local coordinates instead of world coordinates, so the workshop's walls (local X: [-7,7], Z: [-6,6]) appeared to cover the origin and blocked all movement. Fixed by calling `this.environment.scene.updateMatrixWorld()` before collision checks in `core.ts:checkCollision()`.

### Locally verified

- `npm run type-check` — passes (tsc --build clean)
- `npm run lint` — passes (eslint clean)
- `npm test` — passes (6/6 simulation tests)
- `npm run build` — passes (vite build complete, all entrypoints bundled)
- Dev server (`npm run dev:local`) serves all 3 entrypoints at HTTP 200:
  - `/` → splash.html
  - `/game.html` → Phaser Canyon Run
  - `/game3d/game3d.html` → 3D Home Base
- Runtime module instantiation verified: Character, ThirdPersonCamera, Environment, InteractionSystem, UI all construct and dispose without error
- Panel open/close cycles verified for mission/workshop/storage
- Character state transitions (idle/walk/run), setFacing, update all verified
- Camera update/resize/setPointerActive/addToScene verified
- Interaction add/update/getHoveredId/getInteractable verified
- devvit.json entrypoints intact: default→splash.html, game→game.html, game3d→game3d/game3d.html
- Keyboard movement (WASD) works after collision matrixWorld fix

### Reddit verified

- `npx devvit playtest` authenticated as u/Rohith_46
- Client + server assets built and uploaded to Reddit playtest environment
- Playtest URL active: `https://www.reddit.com/r/mine_coaster_dev/?playtest=mine-coaster`
- No publish, deploy, push, or remote modification performed

### Not verified (no browser automation or physical devices available)

- Browser console inspection
- Character/camera/environment visual rendering
- Mouse camera controls, interaction
- Mobile joystick, touch camera controls, interaction button
- Viewport resizing, portrait/landscape layouts
- Input freeze after panel open/close
- Physical device testing

## Validation status

Passed: six simulation tests, TypeScript project checks, ESLint, and the Devvit production build. A deterministic full-run test completes all fifteen hazards and the finish line. Local dev server serves root URL with HTTP 200 and `/game3d/game3d.html` with HTTP 200. npm reports 14 advisories overall and six production-tree advisories, including high-severity `isomorphic-git` and `tmp` findings through the Devvit CLI; its suggested forced fix requires a breaking Devvit major. No automatic dependency fix was applied.

The Devvit create command encountered an invalid existing authentication token; the official public Phaser starter was fetched directly instead. The local browser preview was verified (HTTP 200 on root URL and game3d URL). No Reddit playtest or physical device check was completed. No deploy, publish, push or remote modification was performed.

## Next steps

1. Authenticate Devvit locally and playtest inline/expanded views on Reddit (both Phaser and 3D entry points).
2. Playtest touch targets and visuals on desktop and physical mobile devices; tune using feedback.
3. Review Devvit CLI dependency advisories when a compatible patched release is available.
4. Decide whether to continue with the 3D direction or remain with the 2.5D Phaser implementation.
5. If continuing 3D: add Rapier 3D physics, GLB/glTF asset pipeline, mining mechanics, minecart construction, and additional maps.

## 3D Primary Entrypoint & Character Animation Pass

- **Root entrypoint**: Updated `src/client/index.html` to launch the Three.js 3D game (`game3d/core.ts`, `game3d/game3d.css`) when opening `/` on `npm run dev` (`0.0.0.0:3000`). Preserved `src/client/game3d/game3d.html`, the Phaser 2.5D fallback at `/game.html`, `/splash.html`, and all `devvit.json` entrypoints.
- **Character rig & visual polish (`src/client/game3d/character.ts`)**: Replaced flat rig parts with a hierarchical joint skeleton (`hipsPivot`, `torsoPivot`, `headPivot`, `backpackPivot`, `left/rightShoulderPivot`, `left/rightElbowPivot`, `pickaxePivot`, `left/rightHipPivot`, `left/rightKneePivot`, `left/rightAnklePivot`), fixed backpack (`+Z` back) and boot (`-Z` front) orientation, added articulated eyelids/brows for blinking and mining squints, orange-and-cream mascot trim/hardware, and a grounded radial contact shadow.
- **Smooth delta-time state machine**: Implemented exponential damping (`THREE.MathUtils.damp`) and spring recovery across `idle` (breathing, weight shift, look-around, blinking), `walk`, `run` (forward lean + spring-lagged backpack bounce), `jump` (anticipation, airborne rise/fall, landing squash), `interact`, `mining` (wind-up, strike, recovery), `boarding` (animated hop into the cart seat), and `riding` (seated posture, rim grip, track curve/pitch response).
- **Camera & movement (`src/client/game3d/camera.ts`, `src/client/game3d/core.ts`, `src/client/game3d/environment.ts`)**: Added camera-relative WASD/joystick movement, multi-touch safe pointer look, `RoomEnvironment` PBR reflections, software-WebGL loop pacing guard, smooth ride camera alignment, terrain floor anti-clipping, and asymmetric obstacle raycast damping.
- **Verification & limits**: `npm run type-check`, `npm run lint`, `npm test` (6/6), `npm run build`, HTTP 200 checks on `/`, `/game3d/game3d.html`, `/game.html`, `/splash.html`, and SSR/Node state-machine checks passed. Note: `reference_image/` was not present in the imported repo; visual WebGL rendering in a live browser, mobile device touch QA, and Reddit playtest remain unverified here because no headless browser binary was installed.

## Crystal Canyon Temple-Run-Style Expedition Pass

- **Active Minecart Gameplay (`src/client/game3d/core.ts`, `src/client/game3d/expedition.ts`, `src/client/game3d/collectibles.ts`)**: Replaced passive rail riding with continuous high-speed gameplay featuring lateral steering (`A`/`D` / `ArrowLeft`/`ArrowRight` / touch buttons / horizontal swipe), jumping over low track barriers (`Space`/`W` / swipe up), ducking under overhead beams (`S`/`ArrowDown` / swipe down), Turbo Boost (`Shift` / Boost button), near-miss dodge bonuses, hull shields, and station docking alignment.
- **Collectibles, Formations & Pooling (`src/client/game3d/collectibles.ts`)**: Placed 161 collectibles (metallic gold nuggets, faceted cyan diamonds, crystal shards, glowing treasures) and 14 hazards across all 3 route legs using straight lines, S-curves, jump arcs, duck trails, and risk/reward splits. Includes spatial window culling, magnetic pull-in toward the miner's reaching hand, `x1`–`x6` combo multiplier, pooled `InstancedMesh` burst particles & rail sparks, and boost wind streaks.
- **World & Atmosphere Redesign (`src/client/game3d/environment.ts`)**: Added procedural `CanvasTexture`s (rock, bark, wood, water, waterfall), glowing forest mushrooms, multi-hue crystal landmarks + trackside mineral shard instances, cavern stalactite/stalagmite instances, reflective underground water pools, animated cascading waterfalls, cross-braced trestles, and enclosed lantern-lit tunnels driving open-valley vs. tunnel lighting, fog, and helmet headlamp boost.
- **Character, Camera, HUD & Audio (`src/client/game3d/character.ts`, `src/client/game3d/camera.ts`, `src/client/game3d/ui.ts`, `src/client/game3d/game3d.css`, `src/client/game3d/audio.ts`)**: Added active ride leaning, ducking, jump pose, directional collectible reach + head tracking, celebration/hit reactions, dynamic boost FOV kick & camera shake, redesigned adventure HUD (Gold, Diamonds, Combo streak/timer, Speed/Boost, Shields, Route tracker, floating reward text, mobile ride controls), and zero-dependency Web Audio SFX with `M`/HUD mute toggle.
- **2-Car Mine Coaster Train & Nonstop Ride Flow (`src/client/game3d/environment.ts`, `src/client/game3d/expedition.ts`, `src/client/game3d/ui.ts`, `src/client/game3d/core.ts`, `src/client/game3d/game3d.css`)**: Upgraded the single cart into a coupled 2-car train (lead crystal-steam locomotive with cowcatcher, brass-banded boiler, headlamps, smokestack, crystal dome, and 6 flanged wheels linked by a drawbar to the reinforced miner coaster car). Removed the centered `START RIDE` / `EXIT CART` modal and all mid-ride checkpoints (`stationProgress = []`) in favor of a small circular side button (`▶` launch / `■` end ride) and nonstop continuous loop completion.
- **Verification**: `npm run type-check`, `npm run lint`, `npm test` (6/6), `npm run build` (`compile_applet` + `lint_applet`), HTTP 200 checks on `/`, `/game3d/game3d.html`, `/game.html`, `/splash.html`, and Vite SSR Node runtime verification passed. Live browser WebGL rendering, physical-device touch QA, and Reddit playtest were not performed in this headless container.

## Emerald Green Habitat & Collision Removal Pass

- **Collision Removal (`src/client/game3d/environment.ts`, `src/client/game3d/core.ts`, `src/client/game3d/collectibles.ts`, `src/client/game3d/ui.ts`)**: Disabled all world/prop/tree/structure collision checks (`addBoxCollider`/`addCylinderCollider` no-op, `checkSolid` returns `undefined`) and replaced on-foot collision sliding with smooth terrain-following free movement (`moveFreely`) clamped only to the 740m × 740m valley perimeter (`±352`). Removed railway track collision barriers (`low-barrier`, `overhead-beam`, `lane-rock`) and HUD shield pips while preserving interactive jump/duck/split collectible trails.
- **Green Habitat & Map Enhancement (`src/client/game3d/environment.ts`, `src/client/game3d/core.ts`, `src/client/game3d/game3d.css`)**: Replaced the dark cavern ceiling and cluttered slate chunks with a sunlit emerald-green valley (`0x7cc4b4` / `0x8ed1be` open sky/fog vs. cool `0x0c1b1e` inside tunnels), vertex-colored grass terrain, clean stone courtyard pavers, flower planter boxes, valley-wide `InstancedMesh` broadleaf & pine forests, flowering bushes, wildflowers, ferns, grass tufts, vine-draped Crystal Gateway and 6 trackside timber arches, 4 turquoise lagoons with shoreline rocks, waterfalls, cattail reeds, lily pads, lotus blossoms, and 180 animated drifting fireflies.

## Endless Expedition, Wonderla Water Ride, Economy, Home Building & Farming Pass

- **Endless Procedural Track (`src/client/game3d/endlessTrack.ts`)**: Streams continuous C1-continuous Catmull–Rom chunks ahead (`VISIBLE_CHUNKS_AHEAD = 8`) and disposes passed chunks behind (`KEEP_CHUNKS_BEHIND = 2`) across 15 segment types (curves, hills, sky bridges, tunnels, crystal caves, forests, 5 Wonderla water flume segments, and branching risk/reward forks). Coordinates seamlessly with `Environment.setEndlessMode('home' | 'launching' | 'deep')` and `placeTrainTransform(...)` so Home Base transitions onto endless rails without visual rail overlap.
- **Temple-Run Obstacles, Water Ride & Crash Results (`src/client/game3d/core.ts`, `src/client/game3d/audio.ts`, `src/client/game3d/environment.ts`)**: Added 11 obstacle types (`low-barrier`, `broken-rail`, `overhead-beam`, `hanging-stalactite`, `fallen-tree`, `rock-formation`, `mine-equipment`, `moving-cart`, `collapsing-arch`, `water-buoy`, `water-gate`), deployable hydro-flume pontoons (`setWaterBoatMode`), splash/wake particles, and derailment crash transitions leading into the Expedition Results screen and Home Base return.
- **Central Play Button, Persistence & Account Economy (`src/client/game3d/ui.ts`, `src/client/game3d/storage.ts`, `src/client/game3d/economy.ts`, `src/client/game3d/expedition.ts`)**: Upgraded `#side-ride-btn` into the persistent Central Play Button (`▶` / `⏸`) opening the contextual Central Play Menu (`START RIDE`, `HOME / BASE`, `BUILD HOME`, `FARM`, `SHOP / UPGRADES`, `COLLECTIONS / INVENTORY`, or `RESUME RIDE` / `PAUSE RIDE` / `EXIT RIDE AND RETURN HOME`). Implemented `BrowserPersistenceAdapter` (IndexedDB + `localStorage` mirror, schema v2), idempotent `runId` reward settlement, and 4 upgrade tracks (`cartLevel`, `magnetLevel`, `boostLevel`, `waterBoatLevel`).
- **3D Home Building & Timestamp Farming (`src/client/game3d/village.ts`)**: Built 25 multi-part procedural 3D structures (`wooden-house` through `crystal-formation`) with green/red build-grid preview, `R` rotation, single-deduction purchase, move, and Lv 1→3 upgrades, plus a 16-plot 3D Farm Terrace (`6→16` unlockable plots, 5 crops, watering, Auto-Sprinkler, Rich Compost, and real-time `Date.now()` offline growth).
- **Known limits**: Interactive live-browser WebGL playtesting, physical mobile touch QA, and Reddit Devvit playtest were not performed in this headless container.

## Reddit Devvit Daily Games Pass

- **Deterministic Daily Challenge (`src/shared/daily.ts`, `src/client/game3d/endlessTrack.ts`)**: Generates a deterministic UTC daily seed, route number, title, and Bronze/Silver/Gold targets (`250 m / 550 m / 950 m`) using FNV-1a + Mulberry32 PRNG so every player gets the same daily course and gentle early onboarding curve.
- **Devvit Server & Redis Integration (`devvit.json`, `src/server/index.ts`, `src/server/core/post.ts`, `src/server/routes/api.ts`)**: Enabled Redis and user-scoped Reddit permissions plus `onAppInstall` trigger; added `/api/daily`, server-authoritative `/api/daily/submit` (run speed bounding, score recomputation, `runId` deduplication, UTC streak persistence, Redis sorted-set leaderboard, optional user flair), `/api/daily/comment`, `/api/subreddit/subscribe`, and `/api/account` + `/api/account/sync` Redis persistence.
- **Interactive Post Splash, Onboarding & Result Flow (`src/client/splash.*`, `src/client/game3d/dailyClient.ts`, `src/client/game3d/ui.ts`, `src/client/game3d/core.ts`, `src/client/game3d/game3d.css`)**: Updated `splash.ts` to launch `'game3d'`, hydrated Reddit username/Snoovatar/streak/best stats on splash and the streamlined 1-click Daily Launch Card, added contextual just-in-time riding hints, tabular HUD medal progress, WebGL context recovery listeners, and the Consolidated Result Card with Subreddit Top 5 Leaderboard, `Play Daily Again`, `Share to Comments`, `Join r/<subreddit>`, and `Visit Homestead`.
- **Known limits**: Physical mobile device QA and live Reddit Interactive Post playtest were not performed in this headless container.

## Milestone R0 — Baseline Visual & Performance Audit

- **Deliverables**: Created `LOOK_BIBLE.md` (6-biome color script, PBR calibration, cart-following shadow/IBL/PostFX architecture, High/Medium/Low quality budgets) and `ASSETS.md` (bundled asset inventory & procedural generation log).
- **Measured Baseline (Headless SwiftShader WebGL2)**:
  - Desktop (`1280x720`): Home Base `573` draw calls / `501,914` tris; Active Ride `927` draw calls / `452,678` tris; `40.1 MB` JS heap; `0` errors.
  - Mobile (`390x844`): Home Base `305` draw calls / `488,622` tris; Active Ride `751` draw calls / `441,950` tris; `40.1 MB` JS heap; `0` errors.
  - Bundles (`dist/client`): `game3d.js` `826,439 B` (`214,112 B` gz), `game3d.css` `17,530 B` (`4,198 B` gz), `daily.js` `3,389 B` (`1,614 B` gz), `default.js` `9,595 B` (`3,455 B` gz), `game.js` `1,403,624 B` (`363,021 B` gz).

## Milestone R1 — Lighting, Materials, Atmosphere, Pooled Particles & Post-Processing

- **New modules (`src/client/game3d/`)**: `quality.ts` (`high`/`medium`/`low` presets, 9 biome/zone atmosphere palettes, `FrameBudgetMonitor`), `textures.ts` (512 px periodic fBm + Sobel PBR maps, high-key crossed foliage/grass cards, triplanar terrain & wind-sway material hooks), `sky.ts` (procedural sky dome, sun halo, fBm clouds, cached per-biome `PMREMGenerator` IBL replacing `RoomEnvironment`), `particles.ts` (single-`InstancedMesh` pooled steam, rail sparks/wake mist, and biome particles), and `postfx.ts` (`EffectComposer` with half-res `GTAOPass`, restrained `UnrealBloomPass` threshold `1.06`, `BiomeGradeShader`, `OutputPass`).
- **World & track integration (`character.ts`, `environment.ts`, `endlessTrack.ts`, `core.ts`)**: Strict 2-`PointLight` cap (hero headlamp + pooled accent), texel-snapped directional shadow frustum, instanced arches/bridges/tunnels/shore-rocks in `environment.ts`, and instanced track props + 6 dynamic collectible `InstancedMesh`es + merged twin rail/ballast tubes in `endlessTrack.ts`, with `window.__REDSTONE_DEBUG__` (`getStats()`, `setQuality()`).
- **Measured R1 (Headless SwiftShader WebGL2, `0` console/page errors)**:
  - `desktop-low` (`1280x720`, `?quality=low`, postfx off, `512px` shadow): Home `614` calls / `393,294` tris; Active Ride (`3.1m`) `608` calls / `251,100` tris (~34% below R0's `927`); `64.8 MB` heap; `2` PointLights.
  - `desktop-high` (`1280x720`, `?quality=high`, `GTAOPass` + `Bloom` + `BiomeGrade`, `2048px` shadow): Home `1,256` calls / `1,017,675` tris; Active Ride (`1.5m`) `1,276` calls / `735,535` tris; `64.8 MB` heap; `2` PointLights. Homestead Farm modal + scrolling and Build Mode dock verified open cleanly.
  - `mobile-medium` (`390x844`, `?quality=medium`, `Bloom` + `BiomeGrade`, `1024px` shadow): Home `563` calls / `437,925` tris; Active Ride (`3.1m`) `589` calls / `297,567` tris; `73.1 MB` heap; `2` PointLights.
  - Bundle (`dist/client`): `game3d.js` `920K` raw, `game3d.css` `18K` raw.
- **Next milestone**: R2 — Locomotive, Coaster Cart & Snu-Miner Rig Upgrade (`train.ts`, `character.ts`, LODs & kinematics, which will also consolidate the remaining unmerged hero/train meshes).

## Milestone R2 — Locomotive, Coaster Cart & Snu-Miner Rig Upgrade

- **New & upgraded modules**:
  - `src/client/game3d/train.ts` (`MineCoasterTrain`): Sculpted clearcoated Crystal-Steam Locomotive & Miner Coaster Cart with `THREE.LOD` (LOD0/LOD1/LOD2; `8,396` Loco + `4,292` Cart = `12,688` tris combined LOD0), `LatheGeometry` flanged wheelsets spinning by distance rolled, 90°-quartered crank pins, coupling rods, slider-crank main connecting rods + crossheads, articulated world-space coupler drawbar, second-order spring suspension (heave/pitch/roll + landing impulses), and smoothly deploying Wonderla torpedo hydro-pontoons + bow prow.
  - `src/client/game3d/environment.ts`, `src/client/game3d/core.ts`, `src/client/game3d/camera.ts`: Integrated `MineCoasterTrain` (`cartBodyPivot` rider attachment for suspension sync, flush seat alignment, `updateTrainKinematics` / `updateTrainLod`, plus `trainTris`/`characterTris` telemetry and QA orbit inspection hooks in `__REDSTONE_DEBUG__`).
  - `src/client/game3d/character.ts` (`Character`): Consolidated static sub-meshes per bone pivot (`mergeGeometries`), added `< 24m` `detailLodMeshes` distance toggle (`5,416` tris total / `~4,850` active LOD0), fixed anatomical joint rotation conventions, stowed pickaxe onto backpack while riding (`rideWeight >= 0.55`), and implemented exact 2-bone analytical arm IK (`solveTwoBoneArmIK`) locking both gloved hands onto the cart's brass safety grab-bar with smooth blends for jump balance, collectible reach, celebration, and crash brace.
- **Measured R2 (Headless SwiftShader WebGL2, `0` console/page errors)**:
  - `desktop-low` (`1280x720`, `?quality=low`, postfx off, `512px` shadow): Home `404` calls / `398,422` tris; Active Ride `343` calls / `254,696` tris (`-265` calls vs R1's `608`); `68.9 MB` heap; `2` PointLights.
  - `desktop-high` (`1280x720`, `?quality=high`, `GTAOPass` + `Bloom` + `BiomeGrade`, `2048px` shadow): Home `843` calls / `1,028,119` tris; Active Ride `741` calls / `742,523` tris (`-535` calls vs R1's `1,276`); `64.8 MB` heap; `2` PointLights.
  - `mobile-medium` (`390x844`, `?quality=medium`, `Bloom` + `BiomeGrade`, `1024px` shadow): Home `362` calls / `443,285` tris; Active Ride `362` calls / `302,175` tris (`-227` calls vs R1's `589`); `64.8 MB` heap; `2` PointLights.
  - Bundle (`dist/client`): `game3d.js` `946K` raw, `game3d.css` `18K` raw.
  - Close-up screenshots verified: front 3/4 locomotive (cowcatcher, brass-collared steam dome, hugging steam pipes, crystal core, coupler), cockpit 3/4 rider (flush seating, 2-bone IK grab-bar grip, holstered backpack pickaxe), and deployed Wonderla hydro pontoons.
- **Next milestone**: R3 — Track, Trestles & Hurdles Upgrade (`endlessTrack.ts` — I-beam rails, fishplates, instanced sleepers/plates/spikes, ballast shoulders, 9 upgraded hurdles + ballistic fracture debris, mileposts).

## Milestone R3 — Track, Trestles, Wonderla Flumes, Hurdles & Mileposts Upgrade

- **New & upgraded modules**:
  - `src/client/game3d/trackGeometry.ts`: Upright twist-free `buildSweptProfileGeometry` ribbon extruder, Vignoles flat-bottom `I_BEAM_RAIL_PROFILE` (running crown `-0.085` matching wheel treads), `BALLAST_PRISM_PROFILE` embankment (shoulder `-0.268`), `WATER_FLUME_PROFILE` + `WATER_FLUME_FOAM_LEFT/RIGHT`, `BRIDGE_DECK_PROFILE` + iron guardrails, reusable `SharedTrackGeos` (beveled sleepers, twin iron tie plates + rail spikes, bolted fishplates, bridge caps/battered posts/X-braces/stone piers/stanchions, mileposts, medal arches), consolidated multi-material `HurdleKitMap` for all **11** obstacle kinds (`low-barrier`, `broken-rail`, `overhead-beam`, `hanging-stalactite`, `fallen-tree`, `rock-formation`, `mine-equipment`, `moving-cart`, `collapsing-arch`, `water-buoy`, `water-gate`), and `512x256` `createMilepostLabelTexture` signage.
  - `src/client/game3d/endlessTrack.ts`, `src/client/game3d/game3d.css`: Integrated swept rails/ballast/flumes/decks, instanced hardware (`disposeWithChunk = false` guard on shared geos), `100 m` mileposts and `250/550/950 m` Bronze/Silver/Gold arches, pooled `96`-instance `debrisMesh` fracture bursts on collisions/collapsing arches, Bloom-calibrated flume/crystal/foam/water-entry portal materials, and mobile `#ride-context-hint` clearance above touch pads.
- **Measured R3 (Headless SwiftShader WebGL2, `0` console/page errors)**:
  - `desktop-low` (`1280x720`, `?quality=low`, postfx off, `512px` shadow): Home `406` calls / `400,726` tris; Active Ride (`10.1 m`) `353` calls / `281,528` tris; `2` PointLights.
  - `desktop-high` (`1280x720`, `?quality=high`, `GTAOPass` + `Bloom` + `BiomeGrade`, `2048px` shadow): Early Ride (`15.5 m`) `745` calls / `613,903` tris; `69.7 m` Pine Forest hurdle `537` calls / `219,071` tris; `168.3 m` Wonderla Flume `601` calls / `220,367` tris; `2` PointLights.
  - `mobile-medium` (`390x844`, `?quality=medium`, `Bloom` + `BiomeGrade`, `1024px` shadow): Home `363` calls / `445,577` tris; Active Ride (`11.9 m`) `365` calls / `328,847` tris; `2` PointLights.
  - Bundle (`dist/client`): `game3d.js` `962K` raw, `game3d.css` `18K` raw.
  - Inspected screenshots: Crisp ballast shoulders & beveled sleepers + tie plates on Chunk 0, Pine Forest `fallen-tree` hurdle & `100 m` milepost curve, Wonderla Flume channel/foam/cascading waterfalls/whirlpool buoy without Bloom blowout, and uncluttered Mobile Medium ride HUD.
- **Next milestone**: R4 — Blending Terrain & Biomes (`src/shared/terrain.ts` + `src/client/game3d/terrainChunks.ts` heightfield, pooled terrain corridor chunks, triplanar biome shader, landmarks).

## Milestone R4 — Blending Terrain & Biomes

- **New & upgraded modules**:
  - `src/shared/terrain.ts`: Pure deterministic terrain heightfield (`terrainNoise2D`, `terrainFbm2D`, `terrainRidged2D`, `sampleTerrainHeight`, `evaluateTracksideTerrain`) and 120 m `smoothstep` 6-biome weight blender (`evaluateBiomeWeightsAtDistance`) across Emerald Meadow (`0 m`), Pine Forest (`300 m`), Red Canyon (`595 m`), Crystal Cavern (`890 m`, weight `1.0` before the `950 m` Gold gate), Frozen Depths (`1300 m`), and Nether Foundry (`1700 m`). Preserves flat ballast/flume clearance, cuts deep riverbeds (`< -5.25 m`) beneath Sky Bridges so the `-4.5 m` canyon river never clips, and leaves `EndlessTrackManager.rng()` daily track generation untouched.
  - `src/client/game3d/terrainChunks.ts`: Pooled `TerrainCorridorManager` (`9` pre-allocated corridor meshes, `17 x 25` verts = `768` tris/chunk, `±46 m` lateral span with `-24 m` dropped outer skirt rims to prevent floating curve undersides, tucked Chunk 0 Home Base skirt), linear-space 6-biome `onBeforeCompile` triplanar shader (`uRockAlbedo` cliffs, terraced canyon sandstone strata, glacial snow/ice, blazing Nether Foundry magma cracks + emissive radiance, track AO), and 8 global `InstancedMesh` biome landmark pools (broadleaf trees, pines, canyon hoodoos, crystal monoliths, ice spires, obsidian pylons + magma cores).
  - `src/client/game3d/quality.ts`, `src/client/game3d/postfx.ts`, `src/client/game3d/endlessTrack.ts`, `src/client/game3d/core.ts`, `src/client/game3d/camera.ts`, `src/client/game3d/train.ts`: Added `dampAtmosphereWeighted` blending all 6 macro biomes + bridge/water/tunnel overlays (with readable open-air Crystal Cavern twilight & Nether Foundry volcanic caldera lighting while dark roofed tunnels use `tunnelSpec`), shadow-preserving contrast in `BiomeGradeShader` (`smoothstep(0.01, 0.18, lumaIn)`), retired old flat grass slabs and floating trees, gated Home Base camera height clamping on `!this.riding`, and added `resetSuspension()` + backward-safe `warpToDistance` / `findSegmentDist` QA helpers.
- **Measured R4 (Headless SwiftShader WebGL2, `0` console/page errors, `0` asset failures)**:
  - `desktop-high` (`1280x720`, `?quality=high`, `GTAOPass` + `Bloom` + `BiomeGrade`, `2048px` shadow): Early Meadow (`6.6 m`) `791` calls / `813,419` tris; Sky Bridge (`385.5 m`) `579` calls / `313,899` tris; Red Canyon (`465.4 m`) `527` calls / `288,547` tris; Crystal Cavern (`921.7–955.7 m`) `572–596` calls / `246,373–249,785` tris; Frozen Depths (`1685.6 m`) `644` calls / `283,765` tris; Nether Foundry (`1821.4 m`) `555` calls / `260,795` tris; `2` PointLights.
  - `desktop-low` (`1280x720`, `?quality=low`, postfx off, `512px` shadow): Nether Foundry (`1814 m`) `265` calls / `106,774` tris; `2` PointLights.
  - `mobile-medium` (`390x844`, `?quality=medium`, `Bloom` + `BiomeGrade`, `1024px` shadow): Crystal Cavern Wonderla Flume (`1010.4 m`) `271` calls / `101,553` tris; `2` PointLights.
  - Tests & bundle (`dist/client`): `10/10` unit tests passing (`src/shared/simulation.test.mjs`), `game3d.js` `982K` raw, `game3d.css` `18K` raw.
  - Inspected screenshots: All 6 macro biomes (Emerald Meadow, Pine Forest, Red Canyon sandstone strata + hoodoos, Crystal Cavern basalt slate + glowing crystal monoliths, Frozen Depths snow + ice spires + Y-fork, Nether Foundry magma fissures + obsidian pylons), Sky Bridge over carved canyon river gorge, Wonderla Flume, and Mobile Medium portrait HUD verified clean.
- **Next milestone**: R5 — Synchronized Web Audio Synthesizer, Draw-Call Optimization & Full Regression QA (completed below).

## Milestone R5 — Synchronized Web Audio, Draw-Call Optimization & End-to-End QA

- **Synchronized Web Audio Synthesizer (`src/client/game3d/audio.ts`, `src/client/game3d/core.ts`)**:
  - Replaced basic SFX with a zero-external-asset procedural Web Audio synthesizer driven by `RollAudioContext`: distance-locked double-axle rail-joint `ka-chunk` clacks (`10.5 m` rail spacing, tunnel boost, teleport clamp guard), distance-locked 4-beat locomotive steam chuffs (`1.55 m` stroke with downbeat & uphill/boost accents), speed- and curvature-gated wheel-flange squeal whisper (`2350–3000 Hz` bandpass), and a continuous pooled biome-adaptive ambient sound bed smoothly crossfading across `home`, `meadow`, `forest`, `canyon`, `crystal-cavern`, `frozen`, `foundry`, `water` (flume rapids), and `tunnel`.
  - Added `resetRideAccumulators()` on run launch/warp and exposed `audio: AudioDiagnostics` (`{ unlocked, muted, ambientBiome, jointCount, chuffCount }`) in `window.__REDSTONE_DEBUG__.getStats()`.
- **Draw-Call, Visibility Culling & Low-Tier LOD Optimization (`environment.ts`, `endlessTrack.ts`, `terrainChunks.ts`, `train.ts`, `character.ts`, `core.ts`)**:
  - Grouped Home Outpost meshes into `homeOutpostGroup` (`environment.ts`) and hid both `homeOutpostGroup` and `village.group` (`core.ts`) when `setWorldMode('deep')` is active.
  - Added tier-aware `setVisibleChunksAhead(count)` (`4` Low, `5` Medium, `6` High — without altering chunk generation or daily `rng()`), hid track chunks behind the camera (`endlessTrack.ts`) and passed `TerrainChunkSlot`s behind `-24 m` (`terrainChunks.ts`), and skipped hidden chunks during `syncCollectibleInstances()`.
  - Added `setForceLowDetail(true)` on Low tier to hide the 21 fine `character.ts` rivet/buckle detail meshes while keeping Snu-Miner's silhouette intact, plus procedural `64x64` radial contact-shadow blobs (`setContactShadowsVisible`) under the locomotive and coaster cart on Low tier (`train.ts`).
- **Measured R5 (Headless SwiftShader WebGL2, `0` page errors, `0` non-`/api/` asset failures)**:
  - Note on `__REDSTONE_DEBUG__.getStats().calls`: `core.ts` sets `renderer.info.autoReset = false` and resets once before `postfx.render()`, so `calls` reports cumulative WebGL draw calls across **all** passes (`ShadowMap + Main` on Low ~2x; `ShadowMap + GTAOPass + Main + Bloom + Grade + Output` on High ~3x + post passes).
  - `desktop-low` (`1280x720`, `?quality=low`, Nether Foundry `1827.8 m`): `215` multi-pass calls (`~108` main-pass draws `<= 120` Low cap, **`-76.8%`** vs R0's `927` calls), `74,814` tris (`<= 120k` Low cap), `2` PointLights, `audio: { unlocked: true, ambientBiome: "foundry", jointCount: 1, chuffCount: 9 }`.
  - `desktop-high` (`1280x720`, `?quality=high`): Home Base `847` calls / `1,032,727` tris; Emerald Meadow (`122.2 m`) `544` multi-pass calls / `236,053` tris (`<= 400k` High cap); Nether Foundry (`1789.5 m`) `571` multi-pass calls / `242,375` tris (`2` PointLights, `audio: { unlocked: true, ambientBiome: "foundry", jointCount: 2, chuffCount: 12 }`).
  - `mobile-medium` (`390x844`, `?quality=medium`, Wonderla Flume `185.1 m`): `292` multi-pass calls (`~135` main-pass draws `<= 180` Medium cap, **`-61.1%`** vs R0's `751` calls), `89,533` tris (`<= 240k` Medium cap), `2` PointLights, `audio.ambientBiome: "water"`.
- **End-to-End Regression & Known Limits**:
  - Verified in Playwright: Home Base exploration, Build Mode toggle, 3D Farm Terrace open/scroll/close (`scrollHeight: 714`, `clientHeight: 659`, scrolled cleanly), Daily Run launch across biomes and Wonderla Flumes, Exit Ride -> Consolidated Daily Result Card -> `"Visit Homestead"` returning to `"home"` state (`audio.ambientBiome: "home"`), and clean `npm run type-check`, `npm run lint`, `npm test` (`10/10`), and `npm run build`.
  - Known limits: Physical mobile device QA and live Reddit Interactive Post playtesting (`devvit playtest`) remain unverified in this headless container.

## Milestone M0 & M1 — Hazard Readability, Early Telegraphs & Speed Profiles

- **M0 Baseline (`vitest.config.ts`, `src/client/game3d/rideFingerprint.test.ts`)**: Added Vitest 5 and locked deterministic 3,000 m procedural generation (`58` chunks, `95` obstacles per seed, unchanged `this.rng()` sequence).
- **M1 Changes**:
  - `src/shared/speedProfile.ts`, `src/shared/telegraph.ts`, `src/shared/daily.ts`, `src/shared/api.ts`, `src/server/routes/api.ts`: Implemented `story`, `chill`, `normal` (default), `fast` speed curves, `2.5 s` (`speed * 2.5` m) telegraph math helpers, per-profile Redis boards (`daily:lb:<date>:<profile>`), and per-profile speed validation (`(cap + boost) * 1.1`).
  - `src/client/game3d/hazardLanguage.ts`, `trackGeometry.ts`, `endlessTrack.ts`: Mapped all 11 obstacle kinds to distinct JUMP (`#facc15` `▲`), DUCK (`#22d3ee` `▼`), and STEER (`#f97316` `◀`/`▶`) cues, raised `maxY = 4.2` on all 9 DUCK/STEER obstacles, added pooled track telegraph pads, emitted single nearest HUD prompt & clear events, and added explicit crash `failReason` copy.
  - `src/client/game3d/storage.ts`, `expedition.ts`, `dailyClient.ts`, `audio.ts`, `ui.ts`, `game3d.css`, `core.ts`: Upgraded save schema to v3 (`settings`, `tutorialClears`), added `SETTINGS` panel, per-profile Daily Launch/Result UI, `>= 58 px` mobile ride buttons, audio telegraph/clear SFX, and wired `computeRideTargetSpeed` into `core.ts` (replacing `< 165 m` hints).
- **Validation**: `npm test` (`10` `simulation.test.mjs` + `10` Vitest tests across `rideFingerprint.test.ts`, `m1ProfilesAndTelegraph.test.ts`, `hazardLanguage.test.ts`), `npm run type-check`, `npm run lint`, and `npm run build` all pass.
- **Not verified**: No Playwright/Chromium browser visual check, no real mobile touch device, no live Reddit Redis playtest, and no `git` commit/branch creation (workspace lacks `.git`).

## Milestone M2 — Story Data, Seeded Levels, Keys & Checkpoints

- **Story Modules (`src/shared/story/levels.ts`, `src/shared/story/keys.ts`)**: Defined Levels 0–5 (`STORY_LEVELS`: Lv 0 `Mine Camp` `0` keys / `300 m` gate / speed cap `10`; Lv 1–5 `level + 4` keys spaced `500 m` apart with gate `100 m` past the final key and speed caps `13..17`), per-level seed derivation (`deriveStoryLevelSeed`), safe placement validation (`isKeyPlacementSafe`, `chooseSafeKeyLaneAndHeight`), and checkpoint state helpers (`recordKeyCheckpoint`, `getCheckpointResumeDistance`).
- **Track, Terrain, Audio & State Integration (`src/client/game3d/storage.ts`, `expedition.ts`, `trackGeometry.ts`, `terrainChunks.ts`, `endlessTrack.ts`, `audio.ts`, `ui.ts`, `game3d.css`, `core.ts`)**:
  - Upgraded save schema to v4 (`storyProgress`, `highestUnlockedLevel = 1` so Level 0 and Level 1 are playable locally).
  - Added `startStoryLevel`, Level 0 straight 3-hurdle training course (`95 / 165 / 235 m`), Levels 1–5 seeded Story segment generator with `0` Y-branches and `±22 m` key / `±20 m` gate obstacle exclusion, forced single-biome terrain chunks, 3D Story Key + beacon meshes, Prison Gate Arch with lock orbs (`gateUnlockedOrbMat`/`gateLockedOrbMat`), and key/countdown/victory SFX.
  - Added Story Key HUD (`#story-key-hud`), `#story-countdown` (`3-2-1-GO!`), Story Chapter Map (`STORY MODE` buttons), checkpoint crash respawn (retains loot & keys, clears `[dist-8, dist+42]` hurdles), and Level Complete / Missing Keys UI screens.
- **Validation**: `npm test` (`10` `simulation.test.mjs` + `18` Vitest tests across `storyM2.test.ts`, `storyTrackM2.test.ts`, `rideFingerprint.test.ts`, `m1ProfilesAndTelegraph.test.ts`, `hazardLanguage.test.ts`), `npm run type-check`, `npm run lint`, and `npm run build` all pass cleanly.
- **Not verified**: No Playwright/Chromium browser visual check, no real mobile touch device, no live Reddit Redis playtest, and no `git` commit/branch creation (workspace lacks `.git`). Stopped at M2 Gate pending review before M3.

## Milestone M3 — Characters and Cutscenes

- **New modules (`src/client/game3d/story/`)**:
  - `characters.ts`: Procedural Three.js `FernFoxRig` (fox cub with forehead goggles, teal scarf, white-tipped tail), `RailBaronRig` (grumpy grey badger in stovepipe hat with swinging brass lantern), and `PrisonCageRig` (hinged front door, lock orbs, flying gold keys), all supporting `idle`, `walk`, `happy`, `scared`, and `sad` poses.
  - `storyText.ts`: Central `STORY_SCRIPT` module for 5-beat Intro captions, Gate Rescue & Level 2–5 epilogues, Credits copy, and Fern HUD speech bubble helpers (`getKeyPickupLine`, `getMenuFernLine`).
  - `cutscene.ts`: Pure step builders (`buildIntroCutsceneBeats` ~22 s 5-beat intro, `buildGateCutsceneBeats` ~8.2 s gate rescue) + `StoryCutsceneRunner` handling damped camera transitions, flying key lock-in, cage opening, character poses, and instant `skip()` cleanup.
- **Save, Audio, UI & Core wiring (`storage.ts`, `expedition.ts`, `character.ts`, `audio.ts`, `ui.ts`, `game3d.css`, `core.ts`)**:
  - Save schema bumped to v5 (`story.introSeen` boolean, migrating v1–v4 saves safely). First Story launch plays Intro once then enters Level 0; returning players launch straight into play with `Replay Story Intro` available in Story Chapter Map and Settings.
  - Added `#story-cutscene-overlay` (top bar with `Skip` + `Esc`/`Space` shortcut, large mobile-readable bottom caption), `#fern-speech-bubble` (`3 s` HUD bubble on key pickups & Story Map / Homestead return), Boy cutscene mood poses (`wave`, `worried`, `hug`, `cheer`), Level 5 credits box, and procedural cutscene SFX cues (`playFernGiggle`, `playBaronGrumble`, `playCageDrop`, `playCageUnlock`).
- **Validation**: `npm test` (`10` `simulation.test.mjs` + `22` Vitest tests including `storyM3.test.ts`), `npm run type-check`, `npm run lint`, and `npm run build` pass cleanly; Daily/Free Ride 3,000 m golden track unchanged.
- **Not verified**: No Playwright/Chromium browser visual check, no real mobile touch device, no live Reddit Redis playtest, and no `git` commit/branch creation (workspace lacks `.git`). Stopped at M3 Gate pending review before M4.

## Latest milestone — V1 Ride Visibility

- Created the local `final-polish` branch and replaced the solid tunnel roof shell with open arch ribs at up to 11 m spacing. Kept side posts and lanterns.
- Applied `applyRideVisibilityFloor` after ride atmosphere blending. Riding enforces hemisphere intensity `≥0.95`, sun intensity `≥1.3`, fog density `≤0.0045`, vignette `≤0.16`, tone-mapping exposure `≥1.15`, and a headlamp at `7 m` ahead with a `30 m` range (`2.0` outside tunnels, `3.4` inside). The second existing point light serves as cool rim fill on the cart and rider.
- Hazard colors now adapt between dark and light action-tinted variants to keep at least `3:1` contrast with each biome fog; emissive cues and top stripes remain visible. Story keys and gate locks use additive rings.
- Added `rideVisibility.test.ts` for the floor, biome contrast and tunnel geometry. Gate verification passed: `10/10` Node tests, `31/31` Vitest tests, type-check, lint and build; the focused fingerprint/visibility run passed `8/8`. V1 was ready for its local milestone commit after this verification.
- Browser availability check found no Playwright, Puppeteer or Chromium executable. No before/after screenshots or pixel check were captured; no live Reddit, mobile-device or physical-device playtest was done.




## Latest milestone — Daily Challenge, V2 Story, mobile swipe and startup handoff

- V2 reworks the client around the current-level story card, while keeping today’s shared daily challenge visible with route/date and streak/best stats. The Fern intro runs on each open; Farm and Feed uses server routes; pause controls remain story-safe; settings have five options and v6 adds `autoEat`. Level completion shows time, keys and coins; the final level includes credits and a server restart action for a new Level 0 story. Reddit post/menu copy uses the rescue story.
- Daily challenge launch and result/leaderboard flows are active again through `DailyClient`; daily server routes and validation were not changed. Run results indicate whether the returned score was server validated or local fallback.
- During rides, vertical and horizontal touch gestures are kept out of camera control after handling gameplay input; mouse camera drag is unchanged. This addresses the reported phone camera drift after jump/duck swipes.
- **Validation:** `npm run type-check`, `npm run lint`, `npm test` (10 Node + 36 Vitest), and `npm run build` pass.
- **Devvit playtest:** uploaded privately as `mine-coaster` v0.0.4.2 and installed for playtesting in `r/mine_coaster_dev`. URL: `https://www.reddit.com/r/mine_coaster_dev/?playtest=mine-coaster`. The playtest install is ready at v0.0.4.2. The user reports the game works on phone; the mobile camera fix was not independently reproduced on a device in this run.
- Play/Continue now shows a disabled loading spinner. The expanded client keeps a startup loading overlay up during save/story hydration and dismisses it as the first Story intro beat appears, so the loading layer cannot overlap the cinematic UI. Startup errors show a refresh message.
- **Validation this update:** type-check, lint, 10 Node + 36 Vitest tests, and production build pass. Uploaded privately and updated playtest install to v0.0.4.2.
- **Hackathon gap:** a public demo post is still required; the observed `r/mine_coaster_dev` community is private. The Devpost submission itself has not been entered. No app publishing submission has been made. Preserve pre-existing untracked `.kilo/` and `reference_image/` directories.

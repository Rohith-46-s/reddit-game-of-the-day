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

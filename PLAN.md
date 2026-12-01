# MINE-COASTER: REDSTONE RAILS — Plan

## Roadmap

- [x] Phase 0: Start from an empty local repository; use Reddit's official Devvit Phaser starter.
- [x] Phase 1: Build a 1.95 km Canyon Run with a title screen, fixed-step cart simulation, hazards, mining, jumps, steering, braking, retry, score and responsive touch input.
- [x] Phase 2 visual upgrade: Premium stylized 2.5D arcade graphics — Snu-Miner character with helmet/headlamp, detailed minecart with rotating wheels, redstone-powered rails, layered canyon environment with parallax, procedural particles (dust/sparks/emeralds), camera shake, polished Main Menu / Game Over / Victory scenes, premium HUD with progress bar, mobile-first touch UI.
- [x] Phase 0 (3D): True 3D foundation and feasibility — Three.js WebGL renderer confirmed compatible with Devvit Web. 3D prototype with procedural mining adventurer, third-person camera, walk/run movement, keyboard + mobile joystick controls, workshop environment, interactable emerald crystal, ground/environment collision, lighting and shadows. Existing Phaser game preserved unchanged at `game.html`; new 3D entry at `game3d/game3d.html`.
- [ ] Phase 2: Add block placement, switches, additional hazard types, collectibles and level objectives.
- [ ] Phase 3: Add handcrafted levels and progression.
- [ ] Phase 4: Add daily seed, server-validated score endpoint, Redis leaderboard and Reddit identity.
- [ ] Phase 5: Add replays, death report and cosmetics.
- [ ] Phase 6: Device QA, accessibility and submission preparation.

## Technical decisions

- Base on the official `reddit/devvit-template-phaser` (Devvit Web 0.15.6, Phaser 4.2.1, Vite 8, TypeScript 6) and retain its current Devvit client/server build layout.
- Keep the run simulation deterministic and independent of Phaser rendering; advance it with a 60 Hz fixed step.
- Use original procedural geometric art, avoiding third-party game assets.
- Keep score local until server-side run validation is implemented; never accept a client score as authoritative.
- Use the official Devvit Web client/server split. The default post view remains a light splash screen; the user opens the full Phaser game through Devvit expanded mode.
- Three.js (r155+) confirmed compatible with Devvit Web for the 3D prototype; WebGL2 canvas runs in the same iframe/webview as Phaser. Existing Phaser entry point preserved.

## Known limitations

- No daily challenge, persistence, leaderboard, identity display or server score validation yet.
- Canyon visuals now use layered procedural art with parallax, rock formations, emerald crystals and environmental particles (Phase 2 visual upgrade).
- The official Devvit CLI scaffold command requires a valid one-time code from the developer portal. The official public template was used directly, so Reddit playtest still requires a valid `devvit login` session and a test subreddit.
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

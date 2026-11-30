# MINE-COASTER: REDSTONE RAILS — Plan

## Roadmap

- [x] Phase 0: Start from an empty local repository; use Reddit's official Devvit Phaser starter.
- [x] Phase 1: Build a 1.95 km Canyon Run with a title screen, fixed-step cart simulation, hazards, mining, jumps, steering, braking, retry, score and responsive touch input.
- [ ] Phase 1 polish: Capture browser gameplay, tune difficulty with playtesting, add original sound and animation polish.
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

## Known limitations

- No daily challenge, persistence, leaderboard, identity display or server score validation yet.
- Canyon visuals use procedural shapes and are a first playable art pass, not final voxel art.
- The official Devvit CLI scaffold command requires a valid one-time code from the developer portal. The official public template was used directly, so Reddit playtest still requires a valid `devvit login` session and a test subreddit.
- Phase 1 has not been playtested on physical mobile devices.
- The official Devvit CLI dependency tree contains npm audit findings; the available forced remediation requires a breaking major upgrade.

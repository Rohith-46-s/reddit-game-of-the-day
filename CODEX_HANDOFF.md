# Codex Handoff

## Current state

Phase 1 is implemented on Reddit's official Phaser Devvit Web starter. The repository was intentionally empty before this work. The Phaser client now runs a local 1.95 km Canyon Run; the starter's Devvit Web configuration, splash-to-expanded entrypoint, server runtime and build plugin are retained. Devvit packages are pinned to the current compatible 0.15.6 release and Phaser is 4.2.1.

## Gameplay

- Automatic cart movement with acceleration, braking and a speed cap (displayed in km/h; distance advances in metres).
- Three-lane steering, jumping, mining, fifteen hand-authored canyon hazards and a finish line (roughly 35 seconds at top speed).
- Crash/retry flow, emerald rewards on gaps, and local completion score.
- Keyboard and touch controls; responsive canvas scaling and procedural canyon/track/miner/cart graphics.

Controls: Left/Right or A/D steer; Space jumps; E mines; Down/S brakes; R retries. On touch screens, tap the lower left/right areas to steer, center to jump, and the lower right to mine.

## Commands

- `npm install`
- `npm run dev:local` (standalone browser preview at the Vite URL)
- `npm run dev` (requires Devvit CLI authentication and a Reddit test subreddit)
- `npm run build`
- `npm run type-check`
- `npm test`
- `npm run lint`

## Validation status

Passed: six simulation tests, TypeScript project checks, ESLint, and the Devvit production build. A deterministic full-run test completes all fifteen hazards and the finish line. npm reports 14 advisories overall and six production-tree advisories, including high-severity `isomorphic-git` and `tmp` findings through the Devvit CLI; its suggested forced fix requires a breaking Devvit major. No automatic dependency fix was applied.

The Devvit create command encountered an invalid existing authentication token; the official public Phaser starter was fetched directly instead. The isolated local browser preview was attempted, but the desktop browser could not reach the local preview port. No Reddit playtest or physical device check was completed. No deploy, publish, push or remote modification was performed.

## Next steps

1. Authenticate Devvit locally and playtest inline/expanded views on Reddit.
2. Playtest touch targets and visuals on desktop and physical mobile devices; tune using feedback.
3. Review Devvit CLI dependency advisories when a compatible patched release is available.
4. Proceed to Phase 2 only after Phase 1 gameplay feedback.

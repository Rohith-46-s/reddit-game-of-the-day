# Agent Instructions

## Project

MINE-COASTER: REDSTONE RAILS is a Phaser 4 game packaged as a Reddit Devvit Web app.

## Architecture

- Keep game rules deterministic and independent of rendering in `src/shared`.
- Advance simulation at a fixed timestep; keep visual effects in `src/client`.
- Keep Reddit APIs, Redis and server validation in `src/server`; never trust a client-submitted score.
- Keep the official Devvit Web Vite plugin and `devvit.json` entrypoint wiring compatible.
- Prefer data-driven hazards and levels, strict TypeScript and small focused dependencies.

## Workflow

- Preserve user changes and avoid destructive Git operations.
- Do not push, deploy, publish, or modify remote repositories.
- Run `npm run type-check`, `npm run lint`, `npm test`, and `npm run build` after gameplay changes when dependencies are available. Use `npm run dev:local` for the standalone Phaser browser preview.
- Document the current milestone and known limitations in `PLAN.md` and `CODEX_HANDOFF.md`.
- Do not claim physical-device or Reddit playtest coverage without performing it.

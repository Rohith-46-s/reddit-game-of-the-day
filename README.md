# MINE-COASTER: REDSTONE RAILS

**Mine. Build. Ride. Survive.**

A Phaser 4 Canyon Run prototype built on Reddit's official Devvit Web Phaser starter.

## Local setup

```sh
npm install
npm run dev:local
```

Open the local URL Vite prints. This browser mode runs the same Phaser game without Reddit services.

For Reddit playtesting, authenticate the Devvit CLI and use a test subreddit:

```sh
npm run login
npm run dev
```

The interactive post opens with a lightweight inline splash. Tap **Start Canyon Run** to expand into the full Phaser game.

Production build:

```sh
npm run build
```

## Controls

- Left/Right or A/D: steer across three lanes.
- Space: jump gaps.
- E: mine gravel and break barriers.
- Down or S: brake.
- R: restart.
- Touch: hold ◀ or ▶ in the lower strip to steer; tap JUMP or MINE in the other two buttons.

## Checks

```sh
npm test
npm run type-check
npm run lint
npm run build
```

The current score is local to the game. Server-validated scores, daily challenges and leaderboards are future work; the client cannot submit an authoritative score.

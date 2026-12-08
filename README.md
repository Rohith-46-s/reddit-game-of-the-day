# MINE-COASTER: REDSTONE RAILS

**Ride the rails. Find the keys. Rescue Fern.**

A Devvit Web 3D minecart game with a shared seeded canyon challenge that changes each UTC day, plus a story campaign to rescue Fern. Daily runs submit telemetry to the existing server validator for scoring and the subreddit leaderboard; story levels save keys and checkpoints.

## Play

1. Open a post and choose **Play**. The splash shows today’s route, streak, best score and rider count.
2. Watch the opening scene or skip it.
3. On the current-level card, choose **Daily Challenge** for today’s shared seed or **Ride** to continue Fern’s story.
4. In a daily run, steer, jump, duck and boost to collect loot and chase the daily distance/score targets. The server validates each submission and updates the daily leaderboard, streak and best.
5. In story mode, collect the required keys before reaching each prison gate. Each collected key saves a checkpoint.
6. Use the food bowl to open **Farm and Feed**. Plant, water, harvest and feed crops using the story farm service to keep Fern fed. After the final credits, choose **Start a new story** to restart at Level 0.

Fern’s hunger is evaluated by the server. The feed timer is capped at 48 hours; the hungry threshold and grace period follow the server’s story farm rules. The server also validates story ride reports and progression. The client does not determine authoritative story rewards or hunger resets.

## Controls

- Desktop: **A/D** or **←/→** steer; **Space/W** jump; **S/↓** duck; **Shift** boost; **Esc** pause.
- Touch: use the on-screen steer, jump, duck and boost buttons.
- Pause: **Resume**, **Restart from last key**, or **Settings**.

## Settings

Sound, colour-blind assist, graphics quality (Low/Medium/High), Auto-eat and the Fern house rule.

## Reddit / Devvit setup

Requires Node.js 22 or newer and the Devvit CLI. Sign in with `npx devvit login`, then upload a private build with `npx devvit upload`. Playtest on a public test subreddit you moderate with fewer than 200 subscribers using `npx devvit playtest <subreddit>`. Use the subreddit moderator menu **Post Today’s Canyon Challenge** to create an interactive post.

Do not run `devvit publish` for the hackathon demo; the supplied official rules request an uploaded, privately installable app and a demo post, not a publishing submission.

## Checks

```sh
npm run type-check
npm run lint
npm test
npm run build
```

## Hackathon fit note

The current client exposes the shared UTC-daily route, streak/best stats, server-validated score submission and leaderboard, alongside the Fern rescue story. The supplied hackathon rules say to upload and demo privately without publishing the app.

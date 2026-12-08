# MINE-COASTER: REDSTONE RAILS

**Ride the rails. Find the keys. Rescue Fern.**

A Devvit Web story-driven 3D minecart game. The player follows seeded levels through the Redstone Rails, collects prison keys, avoids track hazards and unlocks gates to rescue Fern. Progress is saved locally and reconciled with the story progress service.

## Play

1. Open a post and choose **Play** or **Continue**.
2. Watch the opening scene or skip it.
3. Select **Ride** on the current level card.
4. Collect the required keys before reaching the prison gate. Each collected key saves a checkpoint.
5. Use the food bowl to open **Farm and Feed**. Plant, water, harvest and feed crops using the story farm service to keep Fern fed.
6. Clear levels to advance. After the final credits, choose **Start a new story** to restart at Level 0.

Fern’s hunger is evaluated by the server. The feed timer is capped at 48 hours; the hungry threshold and grace period follow the server’s story farm rules. The server also validates story ride reports and progression. The client does not determine authoritative story rewards or hunger resets.

## Controls

- Desktop: **A/D** or **←/→** steer; **Space/W** jump; **S/↓** duck; **Shift** boost; **Esc** pause.
- Touch: use the on-screen steer, jump, duck and boost buttons.
- Pause: **Resume**, **Restart from last key**, or **Settings**.

## Settings

Sound, colour-blind assist, graphics quality (Low/Medium/High), Auto-eat and the Fern house rule.

## Reddit / Devvit setup

Requires Node.js 22 or newer and the Devvit CLI. Sign in with `npx devvit login`, then upload a private build with `npx devvit upload`. Playtest on a public test subreddit you moderate with fewer than 200 subscribers using `npx devvit playtest <subreddit>`. Use the subreddit moderator menu **Post Fern’s Rescue Story** to create an interactive post.

Do not run `devvit publish` for the hackathon demo; the supplied official rules request an uploaded, privately installable app and a demo post, not a publishing submission.

## Checks

```sh
npm run type-check
npm run lint
npm test
npm run build
```

## Hackathon fit note

The current V2 client presents a story-only campaign. It does not expose a daily challenge loop, which is a central part of the Game of the Day Hackathon brief. The server’s Daily routes remain in the project but are not part of the current player flow. Describe the submission accurately and consider this mismatch when completing the Devpost entry.

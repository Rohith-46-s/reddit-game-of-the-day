import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  AccountSyncResponse,
  DailyCommentRequest,
  DailyCommentResponse,
  DailyOverviewResponse,
  DailySubmitRequest,
  DailySubmitResponse,
  HealthResponse,
  SubscribeSubredditResponse,
} from '../../shared/api';
import {
  buildDailyCommentText,
  computeDailyMedal,
  formatMedalLabel,
  getDailyChallengeSpec,
  getPreviousDateKey,
  getUtcDateKey,
  validateAndScoreDailyRun,
  type DailyLeaderboardEntry,
  type DailyMedal,
} from '../../shared/daily';

import {
  DEFAULT_DAILY_SPEED_PROFILE,
  isValidDailySpeedProfileId,
  type DailySpeedProfileId,
} from '../../shared/speedProfile';

import { story } from './story';

export const api = new Hono();
api.route('/story', story);

const lbKey = (dateKey: string, profile: DailySpeedProfileId) => `daily:lb:${dateKey}:${profile}`;
const metaKey = (dateKey: string, profile: DailySpeedProfileId, member: string) =>
  `daily:meta:${dateKey}:${profile}:${member}`;
const streakKey = (userKey: string) => `daily:streak:${userKey}`;
const runLockKey = (runId: string) => `daily:run:${runId}`;
const accountKey = (userKey: string) => `account:${userKey}`;

const MEDALS: ReadonlySet<DailyMedal> = new Set(['none', 'bronze', 'silver', 'gold']);

function parseMedal(value: string | undefined): DailyMedal {
  if (value && MEDALS.has(value as DailyMedal)) return value as DailyMedal;
  return 'none';
}

function sanitizeRunId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

async function resolveCurrentUser(): Promise<{
  username: string | null;
  snoovatarUrl: string | null;
  memberKey: string;
}> {
  let username: string | null = null;
  let snoovatarUrl: string | null = null;
  try {
    const resolved = await reddit.getCurrentUsername();
    if (resolved) {
      username = resolved;
      try {
        const avatar = await reddit.getSnoovatarUrl(resolved);
        snoovatarUrl = avatar ?? null;
      } catch {
        snoovatarUrl = null;
      }
    }
  } catch {
    username = null;
  }
  const memberKey = username ?? `guest_${context.postId ?? 'local'}`;
  return { username, snoovatarUrl, memberKey };
}

async function fetchDailyLeaderboard(
  dateKey: string,
  profile: DailySpeedProfileId,
  memberKey: string,
): Promise<{
  leaderboard: DailyLeaderboardEntry[];
  totalRidersToday: number;
  userRank: number | null;
}> {
  const key = lbKey(dateKey, profile);
  const [topRows, totalRidersToday, ascRank] = await Promise.all([
    redis.zRange(key, 0, 4, { by: 'rank', reverse: true }),
    redis.zCard(key),
    redis.zRank(key, memberKey),
  ]);

  const entries: DailyLeaderboardEntry[] = await Promise.all(
    topRows.map(async (row) => {
      const meta = await redis.hGetAll(metaKey(dateKey, profile, row.member));
      const distanceMeters = Math.max(0, Number(meta['distanceMeters'] ?? '0') || 0);
      const medal = parseMedal(meta['medal']) || computeDailyMedal(distanceMeters, row.score);
      return {
        username: meta['displayName'] || row.member,
        score: Math.round(row.score),
        distanceMeters,
        medal,
      };
    }),
  );

  const userRank =
    ascRank !== undefined && totalRidersToday > 0 ? Math.max(1, totalRidersToday - ascRank) : null;

  return {
    leaderboard: entries,
    totalRidersToday,
    userRank,
  };
}

api.get('/health', (c) => {
  return c.json<HealthResponse>({ status: 'ok', postId: context.postId ?? null });
});

api.get('/daily', async (c) => {
  const rawProfile = c.req.query('profile');
  if (rawProfile !== undefined && !isValidDailySpeedProfileId(rawProfile)) {
    return c.json({ ok: false, reason: 'Unknown daily speed profile.' }, 400);
  }
  const profile: DailySpeedProfileId = rawProfile
    ? (rawProfile as DailySpeedProfileId)
    : DEFAULT_DAILY_SPEED_PROFILE;

  try {
    const dateKey = getUtcDateKey();
    const spec = getDailyChallengeSpec(dateKey);
    const { username, snoovatarUrl, memberKey } = await resolveCurrentUser();

    const [streakHash, userMeta, userBestRaw, board] = await Promise.all([
      redis.hGetAll(streakKey(memberKey)),
      redis.hGetAll(metaKey(dateKey, profile, memberKey)),
      redis.zScore(lbKey(dateKey, profile), memberKey),
      fetchDailyLeaderboard(dateKey, profile, memberKey),
    ]);

    const lastDate = streakHash['lastDate'] ?? '';
    const prevDate = getPreviousDateKey(dateKey);
    const storedStreak = Math.max(0, Number(streakHash['streak'] ?? '0') || 0);
    const activeStreak = lastDate === dateKey || lastDate === prevDate ? storedStreak : 0;
    const bestStreak = Math.max(activeStreak, Number(streakHash['bestStreak'] ?? '0') || 0);
    const totalDailyRuns = Math.max(0, Number(streakHash['totalRuns'] ?? '0') || 0);

    const dailyBestScore = userBestRaw !== undefined ? Math.round(userBestRaw) : 0;
    const dailyBestDistance = Math.max(0, Number(userMeta['distanceMeters'] ?? '0') || 0);
    const dailyBestMedal = parseMedal(userMeta['medal']);

    return c.json<DailyOverviewResponse>({
      connectedToReddit: Boolean(context.postId || context.subredditName),
      username,
      snoovatarUrl,
      subredditName: context.subredditName ?? null,
      postId: context.postId ?? null,
      speedProfile: profile,
      spec,
      streak: activeStreak,
      bestStreak,
      playedToday: lastDate === dateKey || dailyBestScore > 0,
      dailyBestScore,
      dailyBestDistance,
      dailyBestMedal,
      totalDailyRuns,
      totalRidersToday: board.totalRidersToday,
      userRank: board.userRank,
      leaderboard: board.leaderboard,
    });
  } catch (error) {
    console.error('Error loading daily overview:', error);
    const spec = getDailyChallengeSpec();
    return c.json<DailyOverviewResponse>({
      connectedToReddit: false,
      username: null,
      snoovatarUrl: null,
      subredditName: context.subredditName ?? null,
      postId: context.postId ?? null,
      speedProfile: profile,
      spec,
      streak: 0,
      bestStreak: 0,
      playedToday: false,
      dailyBestScore: 0,
      dailyBestDistance: 0,
      dailyBestMedal: 'none',
      totalDailyRuns: 0,
      totalRidersToday: 0,
      userRank: null,
      leaderboard: [],
    });
  }
});

api.post('/daily/submit', async (c) => {
  const failProfile = DEFAULT_DAILY_SPEED_PROFILE;
  try {
    const body = await c.req.json<DailySubmitRequest>();
    const serverDateKey = getUtcDateKey();
    const spec = getDailyChallengeSpec(serverDateKey);
    const { username, memberKey } = await resolveCurrentUser();

    if (body.dateKey !== serverDateKey) {
      return c.json<DailySubmitResponse>(
        {
          ok: false,
          reason: 'Daily challenge rolled over to a new UTC day.',
          speedProfile: isValidDailySpeedProfileId(body.speedProfile) ? body.speedProfile : failProfile,
          validatedScore: 0,
          validatedDistance: 0,
          medal: 'none',
          newBest: false,
          streak: 0,
          bestStreak: 0,
          totalRidersToday: 0,
          userRank: null,
          leaderboard: [],
          suggestedComment: '',
        },
        400,
      );
    }

    const validation = validateAndScoreDailyRun(body);
    if (!validation.valid) {
      return c.json<DailySubmitResponse>(
        {
          ok: false,
          reason: validation.reason ?? 'Run validation failed.',
          speedProfile: validation.speedProfile,
          validatedScore: 0,
          validatedDistance: 0,
          medal: 'none',
          newBest: false,
          streak: 0,
          bestStreak: 0,
          totalRidersToday: 0,
          userRank: null,
          leaderboard: [],
          suggestedComment: '',
        },
        400,
      );
    }
    const profile = validation.speedProfile;

    const cleanRunId = sanitizeRunId(typeof body.runId === 'string' ? body.runId : '');
    if (cleanRunId) {
      const existingLock = await redis.get(runLockKey(cleanRunId));
      if (existingLock) {
        const board = await fetchDailyLeaderboard(serverDateKey, profile, memberKey);
        const streakData = await redis.hGetAll(streakKey(memberKey));
        const streak = Math.max(1, Number(streakData['streak'] ?? '1') || 1);
        const bestStreak = Math.max(streak, Number(streakData['bestStreak'] ?? '1') || 1);
        return c.json<DailySubmitResponse>({
          ok: true,
          speedProfile: profile,
          validatedScore: validation.score,
          validatedDistance: validation.distanceMeters,
          medal: validation.medal,
          newBest: false,
          streak,
          bestStreak,
          totalRidersToday: board.totalRidersToday,
          userRank: board.userRank,
          leaderboard: board.leaderboard,
          suggestedComment: buildDailyCommentText({
            spec,
            distanceMeters: validation.distanceMeters,
            score: validation.score,
            medal: validation.medal,
            streak,
            speedProfile: profile,
          }),
        });
      }
      await redis.set(runLockKey(cleanRunId), '1');
      await redis.expire(runLockKey(cleanRunId), 60 * 60 * 48);
    }

    // Update streak
    const sKey = streakKey(memberKey);
    const streakHash = await redis.hGetAll(sKey);
    const prevLastDate = streakHash['lastDate'] ?? '';
    const prevStreak = Math.max(0, Number(streakHash['streak'] ?? '0') || 0);
    const prevBestStreak = Math.max(0, Number(streakHash['bestStreak'] ?? '0') || 0);
    const prevTotalRuns = Math.max(0, Number(streakHash['totalRuns'] ?? '0') || 0);

    let nextStreak = prevStreak;
    if (prevLastDate === serverDateKey) {
      nextStreak = Math.max(1, prevStreak);
    } else if (prevLastDate === getPreviousDateKey(serverDateKey)) {
      nextStreak = prevStreak + 1;
    } else {
      nextStreak = 1;
    }
    const nextBestStreak = Math.max(prevBestStreak, nextStreak);
    await redis.hSet(sKey, {
      lastDate: serverDateKey,
      streak: String(nextStreak),
      bestStreak: String(nextBestStreak),
      totalRuns: String(prevTotalRuns + 1),
    });

    // Update daily leaderboard for this speedProfile if score improved
    const boardKey = lbKey(serverDateKey, profile);
    const existingScore = await redis.zScore(boardKey, memberKey);
    const existingMeta = await redis.hGetAll(metaKey(serverDateKey, profile, memberKey));
    const prevDistance = Math.max(0, Number(existingMeta['distanceMeters'] ?? '0') || 0);
    const newBest = existingScore === undefined || validation.score > existingScore;

    if (newBest) {
      await redis.zAdd(boardKey, { member: memberKey, score: validation.score });
      await redis.expire(boardKey, 60 * 60 * 24 * 14);
    }

    const bestDistance = Math.max(prevDistance, validation.distanceMeters);
    const bestScore = Math.max(existingScore ?? 0, validation.score);
    const bestMedal = computeDailyMedal(bestDistance, bestScore);
    const mKey = metaKey(serverDateKey, profile, memberKey);
    await redis.hSet(mKey, {
      displayName: username ?? 'Canyon Rider',
      distanceMeters: String(bestDistance),
      medal: bestMedal,
    });
    await redis.expire(mKey, 60 * 60 * 24 * 14);

    // Optional Reddit flair refresh for authenticated riders who earned a medal
    if (username && context.subredditName && bestMedal !== 'none') {
      try {
        await reddit.setUserFlair({
          subredditName: context.subredditName,
          username,
          text: `${formatMedalLabel(bestMedal)} · ${nextStreak}d`,
        });
      } catch {
        // Subreddit may disallow user flair edits; non-fatal.
      }
    }

    const board = await fetchDailyLeaderboard(serverDateKey, profile, memberKey);

    return c.json<DailySubmitResponse>({
      ok: true,
      speedProfile: profile,
      validatedScore: validation.score,
      validatedDistance: validation.distanceMeters,
      medal: validation.medal,
      newBest,
      streak: nextStreak,
      bestStreak: nextBestStreak,
      totalRidersToday: board.totalRidersToday,
      userRank: board.userRank,
      leaderboard: board.leaderboard,
      suggestedComment: buildDailyCommentText({
        spec,
        distanceMeters: validation.distanceMeters,
        score: validation.score,
        medal: validation.medal,
        streak: nextStreak,
        speedProfile: profile,
      }),
    });
  } catch (error) {
    console.error('Error submitting daily run:', error);
    return c.json<DailySubmitResponse>(
      {
        ok: false,
        reason: 'Could not record daily run.',
        speedProfile: failProfile,
        validatedScore: 0,
        validatedDistance: 0,
        medal: 'none',
        newBest: false,
        streak: 0,
        bestStreak: 0,
        totalRidersToday: 0,
        userRank: null,
        leaderboard: [],
        suggestedComment: '',
      },
      500,
    );
  }
});

api.post('/daily/comment', async (c) => {
  try {
    if (!context.postId) {
      return c.json<DailyCommentResponse>(
        { ok: false, message: 'Comment sharing is available inside a Reddit post.' },
        400,
      );
    }
    const { username } = await resolveCurrentUser();
    if (!username) {
      return c.json<DailyCommentResponse>(
        { ok: false, message: 'Sign in to Reddit to share your daily run.' },
        401,
      );
    }

    const body = await c.req.json<DailyCommentRequest>();
    const dateKey = typeof body.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateKey)
      ? body.dateKey
      : getUtcDateKey();
    const spec = getDailyChallengeSpec(dateKey);
    const distanceMeters = Math.max(0, Math.min(50000, Math.round(Number(body.distanceMeters) || 0)));
    const score = Math.max(0, Math.min(500000, Math.round(Number(body.score) || 0)));
    const streak = Math.max(1, Math.min(3650, Math.round(Number(body.streak) || 1)));
    const medal = parseMedal(body.medal);
    const speedProfile = isValidDailySpeedProfileId(body.speedProfile)
      ? body.speedProfile
      : undefined;

    const text = buildDailyCommentText({
      spec,
      distanceMeters,
      score,
      medal,
      streak,
      ...(speedProfile ? { speedProfile } : {}),
    });

    await reddit.submitComment({
      id: context.postId,
      text,
      runAs: 'USER',
    });

    return c.json<DailyCommentResponse>({
      ok: true,
      message: 'Shared your run to the post comments.',
    });
  } catch (error) {
    console.error('Error posting daily comment:', error);
    return c.json<DailyCommentResponse>(
      { ok: false, message: 'Could not post comment right now.' },
      500,
    );
  }
});

api.post('/subreddit/subscribe', async (c) => {
  try {
    const { username } = await resolveCurrentUser();
    if (!username) {
      return c.json<SubscribeSubredditResponse>(
        { ok: false, message: 'Sign in to Reddit to join this community.' },
        401,
      );
    }
    await reddit.subscribeToCurrentSubreddit();
    const name = context.subredditName ? `r/${context.subredditName}` : 'this community';
    return c.json<SubscribeSubredditResponse>({
      ok: true,
      message: `Joined ${name} for daily runs.`,
    });
  } catch (error) {
    console.error('Error subscribing to subreddit:', error);
    return c.json<SubscribeSubredditResponse>(
      { ok: false, message: 'Could not update membership right now.' },
      500,
    );
  }
});

api.get('/account', async (c) => {
  try {
    const { username } = await resolveCurrentUser();
    if (!username) {
      return c.json<AccountSyncResponse>({ ok: false, account: null });
    }
    const raw = await redis.get(accountKey(username));
    if (!raw) {
      return c.json<AccountSyncResponse>({ ok: true, account: null });
    }
    const parsed: unknown = JSON.parse(raw);
    return c.json<AccountSyncResponse>({ ok: true, account: parsed });
  } catch {
    return c.json<AccountSyncResponse>({ ok: false, account: null });
  }
});

api.post('/account/sync', async (c) => {
  try {
    const { username } = await resolveCurrentUser();
    if (!username) {
      return c.json<AccountSyncResponse>({ ok: false, account: null }, 401);
    }
    const rawBody = await c.req.text();
    if (!rawBody || rawBody.length > 32768) {
      return c.json<AccountSyncResponse>({ ok: false, account: null }, 400);
    }
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return c.json<AccountSyncResponse>({ ok: false, account: null }, 400);
    }
    await redis.set(accountKey(username), rawBody);
    return c.json<AccountSyncResponse>({ ok: true, account: parsed });
  } catch {
    return c.json<AccountSyncResponse>({ ok: false, account: null }, 400);
  }
});

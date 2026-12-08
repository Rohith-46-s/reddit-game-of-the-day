import type {
  AccountSyncResponse,
  DailyCommentRequest,
  DailyCommentResponse,
  DailyOverviewResponse,
  DailySubmitRequest,
  DailySubmitResponse,
  SubscribeSubredditResponse,
} from '../../shared/api';
import {
  buildDailyCommentText,
  computeDailyMedal,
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

const localDailyKey = (profile: DailySpeedProfileId) => `mine_coaster_daily_local_v2_${profile}`;

interface LocalDailyCache {
  streak: number;
  bestStreak: number;
  lastDate: string;
  totalDailyRuns: number;
  dailyDateKey: string;
  dailyBestScore: number;
  dailyBestDistance: number;
  dailyBestMedal: DailyMedal;
}

function readLocalDailyCache(dateKey: string, profile: DailySpeedProfileId): LocalDailyCache {
  const fallback: LocalDailyCache = {
    streak: 0,
    bestStreak: 0,
    lastDate: '',
    totalDailyRuns: 0,
    dailyDateKey: dateKey,
    dailyBestScore: 0,
    dailyBestDistance: 0,
    dailyBestMedal: 'none',
  };
  try {
    const raw = window.localStorage.getItem(localDailyKey(profile));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalDailyCache>;
    const prevDate = getPreviousDateKey(dateKey);
    const activeStreak =
      parsed.lastDate === dateKey || parsed.lastDate === prevDate ? Math.max(0, Number(parsed.streak ?? 0)) : 0;
    const isSameDay = parsed.dailyDateKey === dateKey;
    return {
      streak: activeStreak,
      bestStreak: Math.max(activeStreak, Number(parsed.bestStreak ?? 0)),
      lastDate: typeof parsed.lastDate === 'string' ? parsed.lastDate : '',
      totalDailyRuns: Math.max(0, Number(parsed.totalDailyRuns ?? 0)),
      dailyDateKey: dateKey,
      dailyBestScore: isSameDay ? Math.max(0, Number(parsed.dailyBestScore ?? 0)) : 0,
      dailyBestDistance: isSameDay ? Math.max(0, Number(parsed.dailyBestDistance ?? 0)) : 0,
      dailyBestMedal: isSameDay && parsed.dailyBestMedal ? parsed.dailyBestMedal : 'none',
    };
  } catch {
    return fallback;
  }
}

function writeLocalDailyCache(profile: DailySpeedProfileId, cache: LocalDailyCache): void {
  try {
    window.localStorage.setItem(localDailyKey(profile), JSON.stringify(cache));
  } catch {
    // Ignore private-mode storage failures
  }
}

async function fetchJsonSafe<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, init);
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return null;
    const data = (await res.json()) as T;
    if (!res.ok) return data;
    return data;
  } catch {
    return null;
  }
}

export class DailyClient {
  private overview: DailyOverviewResponse;
  private activeProfile: DailySpeedProfileId;
  private lastSubmitAuthoritative = false;

  constructor(initialProfile: DailySpeedProfileId = DEFAULT_DAILY_SPEED_PROFILE) {
    this.activeProfile = initialProfile;
    const spec = getDailyChallengeSpec();
    const local = readLocalDailyCache(spec.dateKey, this.activeProfile);
    this.overview = {
      connectedToReddit: false,
      username: null,
      snoovatarUrl: null,
      subredditName: null,
      postId: null,
      speedProfile: this.activeProfile,
      spec,
      streak: local.streak,
      bestStreak: local.bestStreak,
      playedToday: local.lastDate === spec.dateKey,
      dailyBestScore: local.dailyBestScore,
      dailyBestDistance: local.dailyBestDistance,
      dailyBestMedal: local.dailyBestMedal,
      totalDailyRuns: local.totalDailyRuns,
      totalRidersToday: local.dailyBestScore > 0 ? 1 : 0,
      userRank: local.dailyBestScore > 0 ? 1 : null,
      leaderboard:
        local.dailyBestScore > 0
          ? [
              {
                username: 'You (Local)',
                score: local.dailyBestScore,
                distanceMeters: local.dailyBestDistance,
                medal: local.dailyBestMedal,
              },
            ]
          : [],
    };
  }

  public getSpeedProfile(): DailySpeedProfileId {
    return this.activeProfile;
  }

  public setSpeedProfile(profile: DailySpeedProfileId): DailyOverviewResponse {
    this.activeProfile = profile;
    const spec = getDailyChallengeSpec();
    const local = readLocalDailyCache(spec.dateKey, profile);
    this.overview = {
      ...this.overview,
      speedProfile: profile,
      spec,
      streak: local.streak,
      bestStreak: local.bestStreak,
      playedToday: local.lastDate === spec.dateKey,
      dailyBestScore: local.dailyBestScore,
      dailyBestDistance: local.dailyBestDistance,
      dailyBestMedal: local.dailyBestMedal,
      totalDailyRuns: local.totalDailyRuns,
      totalRidersToday: local.dailyBestScore > 0 ? 1 : 0,
      userRank: local.dailyBestScore > 0 ? 1 : null,
      leaderboard:
        local.dailyBestScore > 0
          ? [
              {
                username: this.overview.username ?? 'You (Local)',
                score: local.dailyBestScore,
                distanceMeters: local.dailyBestDistance,
                medal: local.dailyBestMedal,
              },
            ]
          : [],
    };
    return this.overview;
  }

  public getOverview(): DailyOverviewResponse {
    return this.overview;
  }

  public async refreshOverview(profile: DailySpeedProfileId = this.activeProfile): Promise<DailyOverviewResponse> {
    this.activeProfile = profile;
    const remote = await fetchJsonSafe<DailyOverviewResponse>(
      `/api/daily?profile=${encodeURIComponent(profile)}`,
    );
    if (remote && remote.spec && typeof remote.spec.dateKey === 'string') {
      this.overview = remote;
      return this.overview;
    }
    const spec = getDailyChallengeSpec();
    const local = readLocalDailyCache(spec.dateKey, profile);
    this.overview = {
      ...this.overview,
      speedProfile: profile,
      spec,
      streak: local.streak,
      bestStreak: local.bestStreak,
      playedToday: local.lastDate === spec.dateKey,
      dailyBestScore: local.dailyBestScore,
      dailyBestDistance: local.dailyBestDistance,
      dailyBestMedal: local.dailyBestMedal,
      totalDailyRuns: local.totalDailyRuns,
    };
    return this.overview;
  }

  public wasLastSubmitServerValidated(): boolean { return this.lastSubmitAuthoritative; }

  public async submitDailyRun(telemetry: DailySubmitRequest): Promise<DailySubmitResponse> {
    this.lastSubmitAuthoritative = false;
    const profile = isValidDailySpeedProfileId(telemetry.speedProfile)
      ? telemetry.speedProfile
      : this.activeProfile;
    const payload: DailySubmitRequest = { ...telemetry, speedProfile: profile };
    const dateKey = getUtcDateKey();
    const spec = this.overview.spec.dateKey === dateKey ? this.overview.spec : getDailyChallengeSpec(dateKey);

    // Always update local daily cache so offline / standalone local preview works identically
    const local = readLocalDailyCache(dateKey, profile);
    const localCheck = validateAndScoreDailyRun(payload);
    const prevLast = local.lastDate;
    const nextLocalStreak =
      prevLast === dateKey ? Math.max(1, local.streak) : prevLast === getPreviousDateKey(dateKey) ? local.streak + 1 : 1;
    const nextBestStreak = Math.max(local.bestStreak, nextLocalStreak);
    const localNewBest = localCheck.score > local.dailyBestScore;
    const bestScore = Math.max(local.dailyBestScore, localCheck.score);
    const bestDist = Math.max(local.dailyBestDistance, localCheck.distanceMeters);
    const bestMedal = computeDailyMedal(bestDist, bestScore);

    writeLocalDailyCache(profile, {
      streak: nextLocalStreak,
      bestStreak: nextBestStreak,
      lastDate: dateKey,
      totalDailyRuns: local.totalDailyRuns + 1,
      dailyDateKey: dateKey,
      dailyBestScore: bestScore,
      dailyBestDistance: bestDist,
      dailyBestMedal: bestMedal,
    });

    const remote = await fetchJsonSafe<DailySubmitResponse>('/api/daily/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (remote && remote.ok) {
      this.lastSubmitAuthoritative = true;
      this.overview = {
        ...this.overview,
        speedProfile: profile,
        spec,
        streak: remote.streak,
        bestStreak: remote.bestStreak,
        playedToday: true,
        dailyBestScore: Math.max(this.overview.dailyBestScore, remote.validatedScore),
        dailyBestDistance: Math.max(this.overview.dailyBestDistance, remote.validatedDistance),
        dailyBestMedal: computeDailyMedal(
          Math.max(this.overview.dailyBestDistance, remote.validatedDistance),
          Math.max(this.overview.dailyBestScore, remote.validatedScore),
        ),
        totalRidersToday: remote.totalRidersToday,
        userRank: remote.userRank,
        leaderboard: remote.leaderboard,
      };
      return remote;
    }

    const fallbackBoard: DailyLeaderboardEntry[] = [
      {
        username: this.overview.username ?? 'You (Local)',
        score: bestScore,
        distanceMeters: bestDist,
        medal: bestMedal,
      },
    ];
    this.overview = {
      ...this.overview,
      speedProfile: profile,
      spec,
      streak: nextLocalStreak,
      bestStreak: nextBestStreak,
      playedToday: true,
      dailyBestScore: bestScore,
      dailyBestDistance: bestDist,
      dailyBestMedal: bestMedal,
      totalRidersToday: 1,
      userRank: 1,
      leaderboard: fallbackBoard,
    };

    return {
      ok: true,
      speedProfile: profile,
      validatedScore: localCheck.score,
      validatedDistance: localCheck.distanceMeters,
      medal: localCheck.medal,
      newBest: localNewBest,
      streak: nextLocalStreak,
      bestStreak: nextBestStreak,
      totalRidersToday: 1,
      userRank: 1,
      leaderboard: fallbackBoard,
      suggestedComment: buildDailyCommentText({
        spec,
        distanceMeters: localCheck.distanceMeters,
        score: localCheck.score,
        medal: localCheck.medal,
        streak: nextLocalStreak,
        speedProfile: profile,
      }),
    };
  }

  public async shareComment(payload: DailyCommentRequest): Promise<DailyCommentResponse> {
    const res = await fetchJsonSafe<DailyCommentResponse>('/api/daily/comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res) return res;
    return {
      ok: false,
      message: 'Share to Comments is active inside Reddit posts.',
    };
  }

  public async subscribeSubreddit(): Promise<SubscribeSubredditResponse> {
    const res = await fetchJsonSafe<SubscribeSubredditResponse>('/api/subreddit/subscribe', {
      method: 'POST',
    });
    if (res) return res;
    return {
      ok: false,
      message: 'Community subscription is active inside Reddit.',
    };
  }

  public async fetchCloudAccount(): Promise<unknown | null> {
    const res = await fetchJsonSafe<AccountSyncResponse>('/api/account');
    if (res && res.ok && res.account) return res.account;
    return null;
  }

  public async pushCloudAccount(account: unknown): Promise<boolean> {
    if (!this.overview.connectedToReddit || !this.overview.username) return false;
    const res = await fetchJsonSafe<AccountSyncResponse>('/api/account/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(account),
    });
    return Boolean(res && res.ok);
  }
}

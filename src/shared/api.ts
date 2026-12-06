import type {
  DailyChallengeSpec,
  DailyLeaderboardEntry,
  DailyMedal,
  DailyRunTelemetry,
} from './daily';

export type HealthResponse = {
  status: 'ok';
  postId: string | null;
};

export interface DailyOverviewResponse {
  connectedToReddit: boolean;
  username: string | null;
  snoovatarUrl: string | null;
  subredditName: string | null;
  postId: string | null;
  spec: DailyChallengeSpec;
  streak: number;
  bestStreak: number;
  playedToday: boolean;
  dailyBestScore: number;
  dailyBestDistance: number;
  dailyBestMedal: DailyMedal;
  totalDailyRuns: number;
  totalRidersToday: number;
  userRank: number | null;
  leaderboard: DailyLeaderboardEntry[];
}

export type DailySubmitRequest = DailyRunTelemetry;

export interface DailySubmitResponse {
  ok: boolean;
  reason?: string;
  validatedScore: number;
  validatedDistance: number;
  medal: DailyMedal;
  newBest: boolean;
  streak: number;
  bestStreak: number;
  totalRidersToday: number;
  userRank: number | null;
  leaderboard: DailyLeaderboardEntry[];
  suggestedComment: string;
}

export interface DailyCommentRequest {
  dateKey: string;
  distanceMeters: number;
  score: number;
  medal: DailyMedal;
  streak: number;
}

export interface DailyCommentResponse {
  ok: boolean;
  message: string;
}

export interface SubscribeSubredditResponse {
  ok: boolean;
  message: string;
}

export interface AccountSyncResponse {
  ok: boolean;
  account: unknown | null;
}

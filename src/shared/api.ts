import type {
  DailyChallengeSpec,
  DailyLeaderboardEntry,
  DailyMedal,
  DailyRunTelemetry,
} from './daily';
import type { DailySpeedProfileId } from './speedProfile';
import type { StoryProgressState, StoryRunReport } from './story/validate';
import type { CropId } from './story/cropCatalog';
import type {
  StoryFarmPlotState,
  StoryPantryInventory,
  HungerStateId,
} from './story/farmRules';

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
  speedProfile: DailySpeedProfileId;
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
  speedProfile: DailySpeedProfileId;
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
  speedProfile?: DailySpeedProfileId;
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

export interface StoryFarmStateResponse {
  ok: boolean;
  reason?: string;
  serverNow: number;
  fedUntil: number;
  mercyMealsUsed: number;
  restartsCount: number;
  hungerState: HungerStateId;
  remainingHours: number;
  inGraceWindow: boolean;
  canUseMercyMeal: boolean;
  pantry: StoryPantryInventory;
  plots: StoryFarmPlotState[];
}

export interface StoryPlantRequest {
  plotId: number;
  cropId: CropId;
}

export interface StoryWaterRequest {
  plotId: number;
}

export interface StoryHarvestRequest {
  plotId: number;
}

export interface StoryEatRequest {
  cropId: CropId;
}

export interface StoryRestartResponse {
  ok: boolean;
  reason?: string;
  serverNow: number;
  progress: StoryProgressState;
  farmState: StoryFarmStateResponse;
}


export interface StoryProgressResponse {
  ok: boolean;
  reason?: string;
  connectedToReddit: boolean;
  username: string | null;
  hasServerProgress: boolean;
  serverNow: number;
  progress: StoryProgressState;
}

export type StoryReportRequest = StoryRunReport;

export interface StoryReportResponse {
  ok: boolean;
  reason?: string;
  duplicate?: boolean;
  serverNow: number;
  progress: StoryProgressState;
  acceptedKeys?: number[];
  levelCompleted?: boolean;
  nextLevel?: number | null;
}

export interface AccountSyncResponse {
  ok: boolean;
  reason?: string;
  account?: unknown;
}


import {
  DEFAULT_DAILY_SPEED_PROFILE,
  getMaxAllowedDailyAvgSpeed,
  isValidDailySpeedProfileId,
  type DailySpeedProfileId,
} from './speedProfile.ts';

export type DailyMedal = 'none' | 'bronze' | 'silver' | 'gold';

export interface DailyTargets {
  bronzeMeters: number;
  silverMeters: number;
  goldMeters: number;
  bronzeScore: number;
  silverScore: number;
  goldScore: number;
}

export interface DailyChallengeSpec {
  dateKey: string; // YYYY-MM-DD (UTC)
  dateLabel: string; // e.g. "Dec 4, 2026"
  routeNumber: number; // e.g. 1204
  seed: string;
  routeTitle: string;
  featuredBiome: string;
  targets: DailyTargets;
}

export interface DailyLeaderboardEntry {
  username: string;
  score: number;
  distanceMeters: number;
  medal: DailyMedal;
}

export interface DailyRunTelemetry {
  runId: string;
  dateKey: string;
  seed: string;
  speedProfile?: DailySpeedProfileId | string;
  distanceMeters: number;
  durationSec: number;
  goldCollected: number;
  diamondsCollected: number;
  shardsCollected: number;
  treasuresCollected: number;
  maxCombo: number;
  waterSectionsCleared: number;
  endReason: 'collision' | 'manual';
}

export const DAILY_TARGETS: DailyTargets = {
  bronzeMeters: 250,
  silverMeters: 550,
  goldMeters: 950,
  bronzeScore: 1200,
  silverScore: 3200,
  goldScore: 6500,
};

const ROUTE_ADJECTIVES = [
  'Emerald',
  'Sunlit',
  'Redstone',
  'Cascading',
  'Amber',
  'Sapphire',
  'Timber',
  'Misty',
  'Gilded',
  'Mossy',
] as const;

const ROUTE_FEATURES = [
  'Gorge Run',
  'Flume Drop',
  'Crystal Switchback',
  'Bridge Crossing',
  'Pine Hollow',
  'Lagoon Dash',
  'Deep Cavern',
  'Summit Rails',
] as const;

const FEATURED_BIOMES = [
  'Wonderla Flumes & Pine Forest',
  'Crystal Caverns & Sky Bridges',
  'Emerald Meadows & Twin Forks',
  'Canyon Drops & Glowing Tunnels',
] as const;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function getUtcDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatUtcDateLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = MONTH_NAMES[monthIdx] ?? parts[1];
  return `${month} ${day}, ${year}`;
}

export function getPreviousDateKey(dateKey: string): string {
  const parsed = new Date(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  parsed.setUTCDate(parsed.getUTCDate() - 1);
  return getUtcDateKey(parsed);
}

export function hashSeedString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailyChallengeSpec(dateKey: string = getUtcDateKey()): DailyChallengeSpec {
  const seed = `redstone-rails-daily-${dateKey}`;
  const hash = hashSeedString(seed);
  const parts = dateKey.split('-');
  const month = Number(parts[1] ?? '1');
  const day = Number(parts[2] ?? '1');
  const routeNumber = month * 100 + day;
  const adj = ROUTE_ADJECTIVES[hash % ROUTE_ADJECTIVES.length] ?? 'Redstone';
  const feat = ROUTE_FEATURES[(hash >>> 5) % ROUTE_FEATURES.length] ?? 'Canyon Run';
  const featuredBiome = FEATURED_BIOMES[(hash >>> 10) % FEATURED_BIOMES.length] ?? FEATURED_BIOMES[0];

  return {
    dateKey,
    dateLabel: formatUtcDateLabel(dateKey),
    routeNumber,
    seed,
    routeTitle: `${adj} ${feat}`,
    featuredBiome,
    targets: DAILY_TARGETS,
  };
}

export function computeDailyMedal(distanceMeters: number, score: number): DailyMedal {
  if (distanceMeters >= DAILY_TARGETS.goldMeters || score >= DAILY_TARGETS.goldScore) return 'gold';
  if (distanceMeters >= DAILY_TARGETS.silverMeters || score >= DAILY_TARGETS.silverScore) return 'silver';
  if (distanceMeters >= DAILY_TARGETS.bronzeMeters || score >= DAILY_TARGETS.bronzeScore) return 'bronze';
  return 'none';
}

export function formatMedalLabel(medal: DailyMedal): string {
  switch (medal) {
    case 'gold':
      return 'Gold Railblazer';
    case 'silver':
      return 'Silver Explorer';
    case 'bronze':
      return 'Bronze Rider';
    default:
      return 'Canyon Explorer';
  }
}

/**
 * Deterministic server-authoritative validation & scoring for submitted Daily Runs.
 * Prevents tampered client scores by bounding run speed and recomputing points from validated telemetry.
 */
export function validateAndScoreDailyRun(raw: DailyRunTelemetry): {
  valid: boolean;
  reason?: string;
  speedProfile: DailySpeedProfileId;
  distanceMeters: number;
  score: number;
  medal: DailyMedal;
} {
  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      reason: 'Missing telemetry.',
      speedProfile: DEFAULT_DAILY_SPEED_PROFILE,
      distanceMeters: 0,
      score: 0,
      medal: 'none',
    };
  }
  const hasExplicitProfile = raw.speedProfile !== undefined;
  if (hasExplicitProfile && !isValidDailySpeedProfileId(raw.speedProfile)) {
    return {
      valid: false,
      reason: 'Unknown daily speed profile.',
      speedProfile: DEFAULT_DAILY_SPEED_PROFILE,
      distanceMeters: 0,
      score: 0,
      medal: 'none',
    };
  }
  const speedProfile: DailySpeedProfileId = hasExplicitProfile
    ? (raw.speedProfile as DailySpeedProfileId)
    : DEFAULT_DAILY_SPEED_PROFILE;

  const distanceMeters = Number.isFinite(raw.distanceMeters) ? Math.max(0, Math.round(raw.distanceMeters)) : -1;
  const durationSec = Number.isFinite(raw.durationSec) ? Math.max(1, raw.durationSec) : -1;
  if (distanceMeters < 0 || durationSec < 0 || distanceMeters > 50000) {
    return {
      valid: false,
      reason: 'Invalid distance or duration.',
      speedProfile,
      distanceMeters: 0,
      score: 0,
      medal: 'none',
    };
  }
  const avgSpeed = distanceMeters / Math.max(2, durationSec);
  const maxAllowedSpeed = getMaxAllowedDailyAvgSpeed(speedProfile);
  if (distanceMeters > 80 && avgSpeed > maxAllowedSpeed) {
    return {
      valid: false,
      reason: `Run speed exceeded ${speedProfile} profile bounds.`,
      speedProfile,
      distanceMeters: 0,
      score: 0,
      medal: 'none',
    };
  }

  const maxGoldBound = Math.max(40, Math.ceil(distanceMeters * 2.6));
  const gold = Math.min(maxGoldBound, Math.max(0, Math.floor(raw.goldCollected || 0)));
  const diamonds = Math.min(Math.max(5, Math.ceil(distanceMeters / 35)), Math.max(0, Math.floor(raw.diamondsCollected || 0)));
  const shards = Math.min(Math.max(4, Math.ceil(distanceMeters / 60)), Math.max(0, Math.floor(raw.shardsCollected || 0)));
  const treasures = Math.min(Math.max(3, Math.ceil(distanceMeters / 120)), Math.max(0, Math.floor(raw.treasuresCollected || 0)));
  const maxCombo = Math.min(120, Math.max(0, Math.floor(raw.maxCombo || 0)));
  const waterCleared = Math.min(Math.max(2, Math.ceil(distanceMeters / 120)), Math.max(0, Math.floor(raw.waterSectionsCleared || 0)));

  const score = Math.max(
    0,
    Math.round(
      distanceMeters * 2 +
        gold * 10 +
        diamonds * 85 +
        shards * 95 +
        treasures * 200 +
        waterCleared * 140 +
        maxCombo * 22,
    ),
  );
  const medal = computeDailyMedal(distanceMeters, score);
  return { valid: true, speedProfile, distanceMeters, score, medal };
}

export function buildDailyCommentText(params: {
  spec: DailyChallengeSpec;
  distanceMeters: number;
  score: number;
  medal: DailyMedal;
  streak: number;
  speedProfile?: DailySpeedProfileId;
}): string {
  const { spec, distanceMeters, score, medal, streak, speedProfile } = params;
  const medalTag = medal === 'none' ? 'Finished' : formatMedalLabel(medal);
  const streakPart = streak > 1 ? ` · ${streak}-day streak` : streak === 1 ? ' · Day 1' : '';
  const profileTag = speedProfile ? ` · ${speedProfile.toUpperCase()}` : '';
  return `**Redstone Rails · Daily #${spec.routeNumber}** (${spec.routeTitle}${profileTag})\n\n${medalTag} · **${distanceMeters.toLocaleString()} m** · **${score.toLocaleString()} pts**${streakPart}`;
}

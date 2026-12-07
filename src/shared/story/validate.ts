import { createSeededRng, hashSeedString } from '../daily.ts';
import { SPEED_PROFILES, getProfileCapSpeed } from '../speedProfile.ts';
import {
  STORY_KEY_SPACING_METERS,
  STORY_LEVELS,
  deriveStoryLevelSeed,
  getStoryLevelKeyDistances,
  getStoryLevelSpec,
  isValidStoryLevel,
} from './levels.ts';

export const STORY_KEY_DISTANCE_TOLERANCE_METERS = 8;
export const STORY_GATE_DISTANCE_TOLERANCE_METERS = 6;
export const STORY_MAX_REPORT_DISTANCE_METERS = 10000;
export const STORY_SPEED_TOLERANCE_FACTOR = 1.1;

export type StoryRunOutcome = 'crash' | 'gate' | 'abort';

export interface StoryKeyPickupClaim {
  keyIndex: number;
  distanceMeters: number;
  elapsedSec: number;
}

export interface StoryRunReport {
  runId: string;
  level: number;
  storySeed: string;
  levelSeed?: string | undefined;
  startDistanceMeters: number;
  priorKeyIndices?: number[] | undefined;
  pickups: StoryKeyPickupClaim[];
  finalDistanceMeters: number;
  elapsedSec: number;
  outcome: StoryRunOutcome;
  username?: string | undefined;
  clientTimestampMs?: number | undefined;
}

export interface StoryProgressState {
  storySeed: string;
  highestUnlockedLevel: number;
  currentLevel: number;
  collectedKeyIndices: number[];
  checkpointDistanceMeters: number;
  completedLevels: number[];
  bestDistancePerLevel: Record<string, number>;
  storyRestarts: number;
  freeRideUnlocked: boolean;
  updatedAt: number;
}

export interface StoryExpectedKeySpec {
  keyIndex: number;
  expectedDistanceMeters: number;
}

export interface ValidateStoryReportOptions {
  authorizedPriorKeys?: ReadonlyArray<number> | undefined;
  processedRunIds?: ReadonlySet<string> | ReadonlyArray<string> | undefined;
  expectedStorySeed?: string | undefined;
}

export interface StoryRunValidationResult {
  valid: boolean;
  reason?: string | undefined;
  duplicate?: boolean | undefined;
  level: number;
  levelSeed: string;
  acceptedNewKeyIndices: number[];
  allCollectedKeyIndices: number[];
  checkpointDistanceMeters: number;
  finalDistanceMeters: number;
  elapsedSec: number;
  levelCompleted: boolean;
  nextLevel: number | null;
  freeRideUnlocked: boolean;
}

export function sanitizeStoryRunId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

export function getMaxAllowedStoryAvgSpeed(level: number): number {
  const cap = getProfileCapSpeed('story', level);
  return (cap + SPEED_PROFILES.story.boostBonus) * STORY_SPEED_TOLERANCE_FACTOR;
}

export function recomputeExpectedStoryKeys(
  storySeed: string,
  level: number,
): {
  levelSeed: string;
  keys: StoryExpectedKeySpec[];
  gateDistanceMeters: number;
} {
  const spec = getStoryLevelSpec(level);
  const levelSeed = deriveStoryLevelSeed(storySeed, spec.level);
  // Anchor the deterministic PRNG check to the same levelSeed hash used on the client track builder.
  const rng = createSeededRng(hashSeedString(levelSeed));
  void rng();
  const distances = getStoryLevelKeyDistances(spec.level);
  const keys: StoryExpectedKeySpec[] = distances.map((expectedDistanceMeters, keyIndex) => ({
    keyIndex,
    expectedDistanceMeters,
  }));
  return {
    levelSeed,
    keys,
    gateDistanceMeters: spec.gateDistanceMeters,
  };
}

export function createDefaultStoryProgressState(
  storySeed: string,
  nowMs = Date.now(),
): StoryProgressState {
  return {
    storySeed: storySeed.trim().slice(0, 80) || `story-${nowMs}`,
    highestUnlockedLevel: 1,
    currentLevel: 0,
    collectedKeyIndices: [],
    checkpointDistanceMeters: 0,
    completedLevels: [],
    bestDistancePerLevel: {},
    storyRestarts: 0,
    freeRideUnlocked: false,
    updatedAt: nowMs,
  };
}

function failValidation(
  reason: string,
  level = 0,
  levelSeed = '',
  duplicate = false,
): StoryRunValidationResult {
  return {
    valid: false,
    reason,
    ...(duplicate ? { duplicate: true } : {}),
    level,
    levelSeed,
    acceptedNewKeyIndices: [],
    allCollectedKeyIndices: [],
    checkpointDistanceMeters: 0,
    finalDistanceMeters: 0,
    elapsedSec: 0,
    levelCompleted: false,
    nextLevel: null,
    freeRideUnlocked: false,
  };
}

function hasProcessedRunId(
  processed: ReadonlySet<string> | ReadonlyArray<string> | undefined,
  runId: string,
): boolean {
  if (!processed) return false;
  if (Array.isArray(processed)) {
    return processed.includes(runId);
  }
  return (processed as Set<string>).has(runId);
}

/**
 * Deterministically validates a client Story Run report before mutating server Redis state.
 * Recomputes expected key indices and 500 m checkpoints from level + seed, enforces strict key
 * order (no skipped or out-of-order claims), bounds elapsed time by the Story speed profile,
 * and rejects duplicate runIds.
 */
export function validateStoryRunReport(
  report: StoryRunReport,
  options?: ValidateStoryReportOptions,
): StoryRunValidationResult {
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    return failValidation('Missing story run report payload.');
  }

  const cleanRunId = sanitizeStoryRunId(report.runId);
  if (cleanRunId.length < 4 || cleanRunId !== report.runId) {
    return failValidation('Invalid or missing runId.');
  }

  if (!isValidStoryLevel(report.level)) {
    return failValidation('Invalid story level.');
  }

  const spec = getStoryLevelSpec(report.level);
  if (typeof report.storySeed !== 'string' || report.storySeed.trim().length < 3 || report.storySeed.length > 80) {
    return failValidation('Invalid or missing storySeed.', spec.level);
  }
  const cleanSeed = report.storySeed.trim();
  const expected = recomputeExpectedStoryKeys(cleanSeed, spec.level);

  if (options?.expectedStorySeed && cleanSeed !== options.expectedStorySeed) {
    return failValidation('Story seed does not match active server run.', spec.level, expected.levelSeed);
  }

  if (report.levelSeed !== undefined && report.levelSeed !== expected.levelSeed) {
    return failValidation('Level seed mismatch for storySeed and level.', spec.level, expected.levelSeed);
  }

  if (hasProcessedRunId(options?.processedRunIds, cleanRunId)) {
    return failValidation('Duplicate runId: story run report already processed.', spec.level, expected.levelSeed, true);
  }

  if (report.outcome !== 'crash' && report.outcome !== 'gate' && report.outcome !== 'abort') {
    return failValidation('Invalid story run outcome.', spec.level, expected.levelSeed);
  }

  if (
    typeof report.startDistanceMeters !== 'number' ||
    !Number.isFinite(report.startDistanceMeters) ||
    report.startDistanceMeters < 0 ||
    report.startDistanceMeters > STORY_MAX_REPORT_DISTANCE_METERS
  ) {
    return failValidation('Invalid startDistanceMeters.', spec.level, expected.levelSeed);
  }

  if (
    typeof report.finalDistanceMeters !== 'number' ||
    !Number.isFinite(report.finalDistanceMeters) ||
    report.finalDistanceMeters < 0 ||
    report.finalDistanceMeters > STORY_MAX_REPORT_DISTANCE_METERS
  ) {
    return failValidation('Invalid finalDistanceMeters.', spec.level, expected.levelSeed);
  }

  if (report.finalDistanceMeters + 2 < report.startDistanceMeters) {
    return failValidation('finalDistanceMeters cannot precede startDistanceMeters.', spec.level, expected.levelSeed);
  }

  if (typeof report.elapsedSec !== 'number' || !Number.isFinite(report.elapsedSec) || report.elapsedSec <= 0) {
    return failValidation('Invalid elapsedSec.', spec.level, expected.levelSeed);
  }

  if (!Array.isArray(report.pickups)) {
    return failValidation('Missing pickups list.', spec.level, expected.levelSeed);
  }

  const rawPrior = options?.authorizedPriorKeys ?? report.priorKeyIndices ?? [];
  if (!Array.isArray(rawPrior)) {
    return failValidation('Invalid priorKeyIndices.', spec.level, expected.levelSeed);
  }

  const priorKeys = [...rawPrior]
    .filter((k) => Number.isInteger(k) && k >= 0 && k < spec.keysRequired)
    .sort((a, b) => a - b);

  // Verify prior keys form a contiguous prefix [0 .. priorKeys.length - 1]
  for (let i = 0; i < priorKeys.length; i++) {
    if (priorKeys[i] !== i) {
      return failValidation('Prior checkpoint keys contain a gap or duplicate.', spec.level, expected.levelSeed);
    }
  }

  const expectedStartDist =
    priorKeys.length > 0 ? (priorKeys[priorKeys.length - 1]! + 1) * STORY_KEY_SPACING_METERS : 0;
  if (Math.abs(report.startDistanceMeters - expectedStartDist) > STORY_KEY_DISTANCE_TOLERANCE_METERS) {
    return failValidation(
      `Start distance (${report.startDistanceMeters} m) does not match checkpoint (${expectedStartDist} m).`,
      spec.level,
      expected.levelSeed,
    );
  }

  const maxAllowedSpeed = getMaxAllowedStoryAvgSpeed(spec.level);
  let expectedNextKey = priorKeys.length;
  let prevPickupDist = report.startDistanceMeters - 2;
  let prevPickupElapsed = 0;
  const acceptedNewKeyIndices: number[] = [];

  for (const claim of report.pickups) {
    if (!claim || typeof claim !== 'object') {
      return failValidation('Invalid key pickup entry.', spec.level, expected.levelSeed);
    }
    if (
      typeof claim.keyIndex !== 'number' ||
      !Number.isInteger(claim.keyIndex) ||
      typeof claim.distanceMeters !== 'number' ||
      !Number.isFinite(claim.distanceMeters) ||
      typeof claim.elapsedSec !== 'number' ||
      !Number.isFinite(claim.elapsedSec) ||
      claim.elapsedSec <= 0
    ) {
      return failValidation('Malformed key pickup entry.', spec.level, expected.levelSeed);
    }

    if (claim.keyIndex < expectedNextKey) {
      return failValidation(
        `Key ${claim.keyIndex} is out of order or already collected (expected ${expectedNextKey}).`,
        spec.level,
        expected.levelSeed,
      );
    }

    if (claim.keyIndex > expectedNextKey) {
      return failValidation(
        `Skipped key ${expectedNextKey} before collecting key ${claim.keyIndex}.`,
        spec.level,
        expected.levelSeed,
      );
    }

    if (claim.keyIndex >= spec.keysRequired) {
      return failValidation(
        `Key index ${claim.keyIndex} exceeds Level ${spec.level} key count (${spec.keysRequired}).`,
        spec.level,
        expected.levelSeed,
      );
    }

    const expectedKey = expected.keys[claim.keyIndex]!;
    if (Math.abs(claim.distanceMeters - expectedKey.expectedDistanceMeters) > STORY_KEY_DISTANCE_TOLERANCE_METERS) {
      return failValidation(
        `Key ${claim.keyIndex} distance (${claim.distanceMeters} m) is too far from ${expectedKey.expectedDistanceMeters} m.`,
        spec.level,
        expected.levelSeed,
      );
    }

    if (claim.distanceMeters < prevPickupDist || claim.distanceMeters > report.finalDistanceMeters + 4) {
      return failValidation(
        `Key ${claim.keyIndex} distance (${claim.distanceMeters} m) is outside run distance bounds.`,
        spec.level,
        expected.levelSeed,
      );
    }

    if (claim.elapsedSec < prevPickupElapsed || claim.elapsedSec > report.elapsedSec + 0.5) {
      return failValidation(
        `Key ${claim.keyIndex} timestamp (${claim.elapsedSec} s) is inconsistent with run elapsed time.`,
        spec.level,
        expected.levelSeed,
      );
    }

    const deltaDist = claim.distanceMeters - report.startDistanceMeters;
    if (deltaDist > 40) {
      const avgPickupSpeed = deltaDist / Math.max(0.25, claim.elapsedSec);
      if (avgPickupSpeed > maxAllowedSpeed) {
        return failValidation(
          `Key ${claim.keyIndex} reached too fast (${avgPickupSpeed.toFixed(1)} m/s > ${maxAllowedSpeed.toFixed(1)} m/s cap).`,
          spec.level,
          expected.levelSeed,
        );
      }
    }

    acceptedNewKeyIndices.push(claim.keyIndex);
    expectedNextKey += 1;
    prevPickupDist = claim.distanceMeters;
    prevPickupElapsed = claim.elapsedSec;
  }

  const legDistance = Math.max(0, report.finalDistanceMeters - report.startDistanceMeters);
  if (legDistance > 40) {
    const legAvgSpeed = legDistance / Math.max(0.25, report.elapsedSec);
    if (legAvgSpeed > maxAllowedSpeed) {
      return failValidation(
        `Run speed (${legAvgSpeed.toFixed(1)} m/s) exceeded Level ${spec.level} Story cap (${maxAllowedSpeed.toFixed(1)} m/s).`,
        spec.level,
        expected.levelSeed,
      );
    }
  }

  const allCollectedKeyIndices = [...priorKeys, ...acceptedNewKeyIndices];
  const roundedFinalDist = Math.round(report.finalDistanceMeters);

  if (report.outcome === 'gate') {
    if (roundedFinalDist < spec.gateDistanceMeters - STORY_GATE_DISTANCE_TOLERANCE_METERS) {
      return failValidation(
        `Gate distance not reached (${roundedFinalDist} m < ${spec.gateDistanceMeters} m).`,
        spec.level,
        expected.levelSeed,
      );
    }
    if (allCollectedKeyIndices.length < spec.keysRequired) {
      return failValidation(
        `Cannot open Level ${spec.level} gate with ${allCollectedKeyIndices.length}/${spec.keysRequired} keys.`,
        spec.level,
        expected.levelSeed,
      );
    }
  }

  const highestKey =
    allCollectedKeyIndices.length > 0 ? allCollectedKeyIndices[allCollectedKeyIndices.length - 1]! : -1;
  const checkpointDistanceMeters = highestKey >= 0 ? (highestKey + 1) * STORY_KEY_SPACING_METERS : 0;

  const levelCompleted = report.outcome === 'gate';
  const nextLevel = levelCompleted && spec.level + 1 < STORY_LEVELS.length ? spec.level + 1 : null;
  const freeRideUnlocked = levelCompleted && spec.level >= STORY_LEVELS.length - 1;

  return {
    valid: true,
    level: spec.level,
    levelSeed: expected.levelSeed,
    acceptedNewKeyIndices,
    allCollectedKeyIndices,
    checkpointDistanceMeters,
    finalDistanceMeters: roundedFinalDist,
    elapsedSec: Number(report.elapsedSec.toFixed(2)),
    levelCompleted,
    nextLevel,
    freeRideUnlocked,
  };
}

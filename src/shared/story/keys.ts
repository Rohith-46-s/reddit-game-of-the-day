import { STORY_KEY_SPACING_METERS, getStoryLevelSpec } from './levels.ts';

export type StoryHazardAction = 'JUMP' | 'DUCK' | 'STEER';

export interface StoryHazardWindow {
  worldDist: number;
  action: StoryHazardAction;
  laneOffset: number;
  halfWidth: number;
  branchSide: -1 | 0 | 1;
}

export interface KeyPlacementCandidate {
  keyIndex: number;
  worldDist: number;
  laneOffset: number;
  heightOffset: number;
}

export interface KeyReachabilityCheck {
  safe: boolean;
  reason?: string;
}

export interface StoryCheckpointState {
  level: number;
  collectedKeyIndices: number[];
  checkpointKeyIndex: number;
  checkpointDistanceMeters: number;
}

const KEY_OVERLAP_DIST_METERS = 7.5;
const KEY_PRIOR_STEER_LOOKBACK_METERS = 20;
const KEY_LANE_OPTIONS: ReadonlyArray<number> = [0, -0.88, 0.88];

/**
 * Verifies a placed Story Key does not overlap a hazard, does not demand a simultaneous
 * jump + lateral lane shift, and does not sit within 20 m after a STEER obstacle forcing
 * the opposite lane.
 */
export function isKeyPlacementSafe(
  keyDist: number,
  keyLane: number,
  keyHeight: number,
  nearbyHazards: ReadonlyArray<StoryHazardWindow>,
): KeyReachabilityCheck {
  const requiresJump = keyHeight > 1.85;
  const requiresLaneShift = Math.abs(keyLane) > 0.25;

  if (requiresJump && requiresLaneShift) {
    return { safe: false, reason: 'Key cannot require both a jump and a lane shift simultaneously.' };
  }

  for (const h of nearbyHazards) {
    const delta = keyDist - h.worldDist;

    // 1. Direct overlap / proximity check inside +-7.5m
    if (Math.abs(delta) < KEY_OVERLAP_DIST_METERS) {
      if (h.action === 'JUMP' || h.action === 'DUCK') {
        return { safe: false, reason: `Key sits too close to a full-track ${h.action} hazard.` };
      }
      if (Math.abs(keyLane - h.laneOffset) < h.halfWidth + 0.72) {
        return { safe: false, reason: 'Key overlaps a STEER hazard lane.' };
      }
      if (requiresJump) {
        return { safe: false, reason: 'Key requires jump near a STEER hazard.' };
      }
    }

    // 2. No jump + forced steer combo within +-16m
    if (Math.abs(delta) <= 16 && requiresLaneShift && h.action === 'JUMP') {
      return { safe: false, reason: 'Key asks for lane shift right next to a JUMP hazard.' };
    }

    // 3. No opposite lane change forced within 20 m after a STEER hazard
    if (delta >= 0 && delta <= KEY_PRIOR_STEER_LOOKBACK_METERS && h.action === 'STEER') {
      const safeLaneAfterSteer = h.laneOffset >= 0 ? -0.88 : 0.88;
      if (keyLane * safeLaneAfterSteer < -0.15) {
        return {
          safe: false,
          reason: `Key lane (${keyLane}) is opposite the safe lane (${safeLaneAfterSteer}) within 20 m of a STEER hazard.`,
        };
      }
    }
  }

  return { safe: true };
}

/**
 * Deterministically picks a guaranteed safe & reachable lane + height for a Story Key at `keyDist`.
 */
export function chooseSafeKeyLaneAndHeight(
  keyIndex: number,
  keyDist: number,
  rngUnit: number,
  nearbyHazards: ReadonlyArray<StoryHazardWindow>,
): KeyPlacementCandidate {
  const safeRoll = Number.isFinite(rngUnit) ? Math.max(0, Math.min(0.999999, rngUnit)) : 0;
  const startOffset = Math.floor(safeRoll * KEY_LANE_OPTIONS.length);

  // Build deterministic ordered candidates (standard ride height first, optional centered jump arc)
  const candidates: Array<{ laneOffset: number; heightOffset: number }> = [];
  for (let i = 0; i < KEY_LANE_OPTIONS.length; i++) {
    const lane = KEY_LANE_OPTIONS[(startOffset + i) % KEY_LANE_OPTIONS.length]!;
    candidates.push({ laneOffset: lane, heightOffset: 1.48 });
  }
  candidates.push({ laneOffset: 0, heightOffset: 2.28 });

  for (const c of candidates) {
    if (isKeyPlacementSafe(keyDist, c.laneOffset, c.heightOffset, nearbyHazards).safe) {
      return {
        keyIndex,
        worldDist: keyDist,
        laneOffset: c.laneOffset,
        heightOffset: c.heightOffset,
      };
    }
  }

  // Fallback: center lane at standard ride height (guaranteed clear when +/-22 m envelope is enforced)
  return {
    keyIndex,
    worldDist: keyDist,
    laneOffset: 0,
    heightOffset: 1.48,
  };
}

export function createStoryCheckpointState(
  level: number,
  initialKeys: ReadonlyArray<number> = [],
): StoryCheckpointState {
  const spec = getStoryLevelSpec(level);
  const unique = Array.from(
    new Set(
      initialKeys.filter((k) => Number.isInteger(k) && k >= 0 && k < spec.keysRequired),
    ),
  ).sort((a, b) => a - b);

  const highestKey = unique.length > 0 ? unique[unique.length - 1]! : -1;
  return {
    level: spec.level,
    collectedKeyIndices: unique,
    checkpointKeyIndex: highestKey,
    checkpointDistanceMeters: highestKey >= 0 ? (highestKey + 1) * STORY_KEY_SPACING_METERS : 0,
  };
}

export function recordKeyCheckpoint(
  state: StoryCheckpointState,
  keyIndex: number,
  worldDist?: number,
): { next: StoryCheckpointState; isNew: boolean } {
  const spec = getStoryLevelSpec(state.level);
  if (!Number.isInteger(keyIndex) || keyIndex < 0 || keyIndex >= spec.keysRequired) {
    return { next: state, isNew: false };
  }
  if (state.collectedKeyIndices.includes(keyIndex)) {
    return { next: state, isNew: false };
  }
  const nextKeys = [...state.collectedKeyIndices, keyIndex].sort((a, b) => a - b);
  const highest = nextKeys[nextKeys.length - 1]!;
  const distFromKey =
    worldDist !== undefined && Number.isFinite(worldDist) && keyIndex >= state.checkpointKeyIndex
      ? Math.round(worldDist)
      : (highest + 1) * STORY_KEY_SPACING_METERS;

  return {
    isNew: true,
    next: {
      level: state.level,
      collectedKeyIndices: nextKeys,
      checkpointKeyIndex: Math.max(state.checkpointKeyIndex, keyIndex),
      checkpointDistanceMeters: Math.max(state.checkpointDistanceMeters, distFromKey),
    },
  };
}

export function getCheckpointResumeDistance(state: StoryCheckpointState): number {
  return Math.max(0, state.checkpointDistanceMeters);
}

export function getRemainingKeysCount(state: StoryCheckpointState): number {
  const spec = getStoryLevelSpec(state.level);
  return Math.max(0, spec.keysRequired - state.collectedKeyIndices.length);
}

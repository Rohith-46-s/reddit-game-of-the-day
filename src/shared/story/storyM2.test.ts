import { describe, expect, it } from 'vitest';
import {
  STORY_GATE_OFFSET_AFTER_LAST_KEY_METERS,
  STORY_KEY_SPACING_METERS,
  STORY_LEVELS,
  deriveStoryLevelSeed,
  getStoryLevelKeyDistances,
  getStoryLevelSpec,
  isValidStoryLevel,
} from './levels.ts';
import {
  type StoryHazardWindow,
  chooseSafeKeyLaneAndHeight,
  createStoryCheckpointState,
  getCheckpointResumeDistance,
  getRemainingKeysCount,
  isKeyPlacementSafe,
  recordKeyCheckpoint,
} from './keys.ts';

describe('M2 Story Levels & Key Spacing', () => {
  it('defines Levels 0 to 5 with exact key counts, 500 m spacing, and gate distances', () => {
    expect(STORY_LEVELS).toHaveLength(6);
    expect(STORY_KEY_SPACING_METERS).toBe(500);
    expect(STORY_GATE_OFFSET_AFTER_LAST_KEY_METERS).toBe(100);

    const expected = [
      { level: 0, keys: 0, gate: 300, cap: 10 },
      { level: 1, keys: 5, gate: 2600, cap: 13 },
      { level: 2, keys: 6, gate: 3100, cap: 14 },
      { level: 3, keys: 7, gate: 3600, cap: 15 },
      { level: 4, keys: 8, gate: 4100, cap: 16 },
      { level: 5, keys: 9, gate: 4600, cap: 17 },
    ];

    for (const row of expected) {
      expect(isValidStoryLevel(row.level)).toBe(true);
      const spec = getStoryLevelSpec(row.level);
      expect(spec.keysRequired).toBe(row.keys);
      expect(spec.gateDistanceMeters).toBe(row.gate);
      expect(spec.speedCap).toBe(row.cap);

      const distances = getStoryLevelKeyDistances(row.level);
      expect(distances).toHaveLength(row.keys);
      for (let i = 0; i < distances.length; i++) {
        expect(distances[i]).toBe((i + 1) * 500);
      }
      if (row.keys > 0) {
        expect(spec.gateDistanceMeters - distances[distances.length - 1]!).toBe(100);
      }
    }

    expect(isValidStoryLevel(-1)).toBe(false);
    expect(isValidStoryLevel(6)).toBe(false);
    expect(isValidStoryLevel(1.5)).toBe(false);
  });

  it('derives distinct deterministic seeds per level from the same storySeed', () => {
    expect(deriveStoryLevelSeed('story-abc', 1)).toBe('story-abc:level-1');
    expect(deriveStoryLevelSeed('story-abc', 2)).toBe('story-abc:level-2');
    expect(deriveStoryLevelSeed('story-abc', 1)).not.toBe(deriveStoryLevelSeed('story-xyz', 1));
  });
});

describe('M2 Safe Key Placement Rules', () => {
  it('rejects direct hazard overlap, jump+steer combo, and opposite lane shift within 20 m of STEER hazard', () => {
    const jumpHazard: StoryHazardWindow[] = [
      { worldDist: 500, action: 'JUMP', laneOffset: 0, halfWidth: 1.65, branchSide: 0 },
    ];
    expect(isKeyPlacementSafe(502, 0, 1.48, jumpHazard).safe).toBe(false);
    expect(isKeyPlacementSafe(492, -0.88, 1.48, jumpHazard).safe).toBe(false);
    expect(isKeyPlacementSafe(500, 0.88, 2.28, []).safe).toBe(false);

    const steerLeftBlocked: StoryHazardWindow[] = [
      { worldDist: 985, action: 'STEER', laneOffset: -0.82, halfWidth: 0.42, branchSide: 0 },
    ];
    // Safe lane after -0.82 obstacle is +0.88; placing key at -0.88 15 m later forces an opposite steer
    expect(isKeyPlacementSafe(1000, -0.88, 1.48, steerLeftBlocked).safe).toBe(false);
    expect(isKeyPlacementSafe(1000, 0.88, 1.48, steerLeftBlocked).safe).toBe(true);
    expect(isKeyPlacementSafe(1000, 0, 1.48, steerLeftBlocked).safe).toBe(true);
  });

  it('deterministically chooses a safe lane avoiding nearby hazards', () => {
    const steerRightBlocked: StoryHazardWindow[] = [
      { worldDist: 1488, action: 'STEER', laneOffset: 0.82, halfWidth: 0.42, branchSide: 0 },
    ];
    const picked = chooseSafeKeyLaneAndHeight(2, 1500, 0.9, steerRightBlocked);
    expect(picked.worldDist).toBe(1500);
    expect(isKeyPlacementSafe(picked.worldDist, picked.laneOffset, picked.heightOffset, steerRightBlocked).safe).toBe(
      true,
    );
  });
});

describe('M2 Story Checkpoints & Crash Resume State', () => {
  it('keeps collected keys on crash and resumes at the last collected key distance', () => {
    let cp = createStoryCheckpointState(1, []);
    expect(cp.collectedKeyIndices).toEqual([]);
    expect(getCheckpointResumeDistance(cp)).toBe(0);
    expect(getRemainingKeysCount(cp)).toBe(5);

    const first = recordKeyCheckpoint(cp, 0, 500);
    expect(first.isNew).toBe(true);
    cp = first.next;

    const second = recordKeyCheckpoint(cp, 1, 1000);
    cp = second.next;

    const third = recordKeyCheckpoint(cp, 2, 1500);
    cp = third.next;

    expect(cp.collectedKeyIndices).toEqual([0, 1, 2]);
    expect(getCheckpointResumeDistance(cp)).toBe(1500);
    expect(getRemainingKeysCount(cp)).toBe(2);

    // Duplicate collection is ignored
    const dup = recordKeyCheckpoint(cp, 1, 1000);
    expect(dup.isNew).toBe(false);
    expect(dup.next.collectedKeyIndices).toEqual([0, 1, 2]);

    // Simulated reload from persisted collectedKeyIndices retains 1500 m checkpoint
    const reloaded = createStoryCheckpointState(1, cp.collectedKeyIndices);
    expect(reloaded.collectedKeyIndices).toEqual([0, 1, 2]);
    expect(getCheckpointResumeDistance(reloaded)).toBe(1500);
    expect(getRemainingKeysCount(reloaded)).toBe(2);
  });
});

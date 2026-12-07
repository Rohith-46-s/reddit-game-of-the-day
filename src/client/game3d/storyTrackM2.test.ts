import { describe, expect, it } from 'vitest';
import { EndlessTrackManager, type TrackChunk } from './endlessTrack';
import { getHazardSpec } from './hazardLanguage';
import { getStoryLevelKeyDistances, getStoryLevelSpec } from '../../shared/story/levels';
import { type StoryHazardWindow, isKeyPlacementSafe } from '../../shared/story/keys';

interface CapturedStoryRun {
  segmentTypes: string[];
  obstacles: Array<{ dist: number; kind: string; lane: number; action: 'JUMP' | 'DUCK' | 'STEER' }>;
  keys: Array<{ keyIndex: number; worldDist: number; laneOffset: number; heightOffset: number }>;
}

function captureStoryRun(storySeed: string, level: number): CapturedStoryRun {
  const manager = new EndlessTrackManager();
  try {
    const spec = getStoryLevelSpec(level);
    manager.startStoryLevel(storySeed, level, []);

    const seenChunks = new Map<number, TrackChunk>();
    const seenObstacles = new Map<number, { dist: number; kind: string; lane: number; action: 'JUMP' | 'DUCK' | 'STEER' }>();

    const collect = () => {
      for (const chunk of manager.chunks) {
        if (!seenChunks.has(chunk.index)) {
          seenChunks.set(chunk.index, chunk);
        }
        for (const obs of chunk.obstacles) {
          if (!seenObstacles.has(obs.id)) {
            seenObstacles.set(obs.id, {
              dist: Number(obs.worldDist.toFixed(3)),
              kind: obs.kind,
              lane: Number(obs.laneOffset.toFixed(3)),
              action: getHazardSpec(obs.kind).action,
            });
          }
        }
      }
    };

    collect();
    for (let d = 0; d <= spec.gateDistanceMeters + 60; d += 30) {
      manager.streamToDistance(d);
      collect();
    }

    const segmentTypes = [...seenChunks.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, chunk]) => chunk.type);
    const obstacles = [...seenObstacles.values()].sort((a, b) => a.dist - b.dist);
    const keys = manager.getStoryKeyPlacements().map((k) => ({
      keyIndex: k.keyIndex,
      worldDist: Number(k.worldDist.toFixed(3)),
      laneOffset: Number(k.laneOffset.toFixed(3)),
      heightOffset: Number(k.heightOffset.toFixed(3)),
    }));

    return { segmentTypes, obstacles, keys };
  } finally {
    manager.dispose();
  }
}

describe('M2 Story Track Determinism, Training Course & Key Reachability', () => {
  it('builds Level 0 Mine Camp as a straight 300 m training stretch with 3 well-spaced hurdles and 0 keys', () => {
    const run = captureStoryRun('story-seed-alpha', 0);
    expect(run.keys).toEqual([]);
    expect(run.segmentTypes.every((t) => t === 'straight')).toBe(true);

    const tutorialObstacles = run.obstacles.filter((o) => o.dist < 300);
    expect(tutorialObstacles.map((o) => o.kind)).toEqual(['low-barrier', 'overhead-beam', 'fallen-tree']);
    expect(tutorialObstacles.map((o) => o.action)).toEqual(['JUMP', 'DUCK', 'STEER']);

    expect(tutorialObstacles[1]!.dist - tutorialObstacles[0]!.dist).toBeGreaterThanOrEqual(55);
    expect(tutorialObstacles[2]!.dist - tutorialObstacles[1]!.dist).toBeGreaterThanOrEqual(55);
  });

  it('produces identical seeded layouts for identical storySeed + level and distinct layouts for different seeds', () => {
    const runA1 = captureStoryRun('story-seed-alpha', 1);
    const runA2 = captureStoryRun('story-seed-alpha', 1);
    const runB1 = captureStoryRun('story-seed-beta', 1);

    expect(runA1).toEqual(runA2);
    expect(runA1.keys).toHaveLength(5);
    expect(runB1.keys).toHaveLength(5);
    expect(JSON.stringify(runA1.obstacles)).not.toBe(JSON.stringify(runB1.obstacles));
  });

  it('places all Story Keys safely with +-22 m hazard exclusion and zero branch forks across Levels 1 to 5', () => {
    for (let level = 1; level <= 5; level++) {
      const spec = getStoryLevelSpec(level);
      const expectedDists = getStoryLevelKeyDistances(level);
      const run = captureStoryRun('story-reachability-seed', level);

      // No Y-branch forks in Story Mode
      expect(run.segmentTypes).not.toContain('branch');

      // Exact key count & 500 m spacing
      expect(run.keys).toHaveLength(spec.keysRequired);
      expect(run.keys.map((k) => k.worldDist)).toEqual(expectedDists);

      // Gate exclusion: no obstacle within +-20 m of gateDistanceMeters
      for (const obs of run.obstacles) {
        expect(obs.dist).toBeLessThan(spec.gateDistanceMeters - 19.5);
      }

      // Every key has >= 21.5 m clear envelope & passes isKeyPlacementSafe
      const windows: StoryHazardWindow[] = run.obstacles.map((o) => ({
        worldDist: o.dist,
        action: o.action,
        laneOffset: o.lane,
        halfWidth: o.action === 'STEER' ? 0.42 : 1.7,
        branchSide: 0,
      }));

      for (const key of run.keys) {
        for (const obs of run.obstacles) {
          expect(Math.abs(obs.dist - key.worldDist)).toBeGreaterThanOrEqual(21.5);
        }
        const safety = isKeyPlacementSafe(key.worldDist, key.laneOffset, key.heightOffset, windows);
        expect(safety.safe).toBe(true);
      }
    }
  });
});

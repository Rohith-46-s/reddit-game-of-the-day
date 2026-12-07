import { describe, expect, it } from 'vitest';
import { EndlessTrackManager } from './endlessTrack';

export interface ObstacleFingerprintEntry {
  dist: number;
  segmentKind: string;
  obstacleKind: string;
  lane: number;
}

export interface SeedFingerprint {
  seed: string;
  chunkCount: number;
  segments: Array<{ index: number; startDist: number; kind: string }>;
  obstacles: ObstacleFingerprintEntry[];
  digest: string;
}

function stableDigest(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function captureRideFingerprint(seed: string, maxDistMeters = 3000): SeedFingerprint {
  const manager = new EndlessTrackManager();
  try {
    manager.startNewExpedition(seed);
    const seenChunks = new Map<number, { index: number; startDist: number; kind: string }>();
    const seenObstacles = new Map<string, ObstacleFingerprintEntry>();

    const collectVisible = () => {
      for (const chunk of manager.chunks) {
        if (chunk.startDist > maxDistMeters) continue;
        if (!seenChunks.has(chunk.index)) {
          seenChunks.set(chunk.index, {
            index: chunk.index,
            startDist: Number(chunk.startDist.toFixed(3)),
            kind: chunk.type,
          });
        }
        for (const obs of chunk.obstacles) {
          if (obs.worldDist > maxDistMeters) continue;
          const key = `${chunk.index}:${obs.id}`;
          if (!seenObstacles.has(key)) {
            seenObstacles.set(key, {
              dist: Number(obs.worldDist.toFixed(3)),
              segmentKind: chunk.type,
              obstacleKind: obs.kind,
              lane: Number(obs.laneOffset.toFixed(3)),
            });
          }
        }
      }
    };

    collectVisible();
    for (let d = 0; d <= maxDistMeters + 60; d += 30) {
      manager.streamToDistance(d);
      collectVisible();
    }

    const segments = [...seenChunks.values()].sort((a, b) => a.index - b.index);
    const obstacles = [...seenObstacles.values()].sort((a, b) => a.dist - b.dist || a.lane - b.lane);
    const digest = stableDigest(JSON.stringify({ segments, obstacles }));

    return {
      seed,
      chunkCount: segments.length,
      segments,
      obstacles,
      digest,
    };
  } finally {
    manager.dispose();
  }
}

const GOLDEN_FINGERPRINTS: ReadonlyArray<{
  seed: string;
  chunkCount: number;
  obstacleCount: number;
  digest: string;
  firstObstacles: ObstacleFingerprintEntry[];
}> = [
  {
    seed: 'redstone-rails-daily-2026-12-01',
    chunkCount: 58,
    obstacleCount: 95,
    digest: '06b5508ff68fe69c',
    firstObstacles: [
      { dist: 77.522, segmentKind: 'forest', obstacleKind: 'fallen-tree', lane: 0.85 },
      { dist: 171.12, segmentKind: 'water-entry', obstacleKind: 'low-barrier', lane: 0 },
      { dist: 222.895, segmentKind: 'water-flume', obstacleKind: 'water-buoy', lane: 0.82 },
    ],
  },
  {
    seed: 'redstone-rails-daily-2026-12-06',
    chunkCount: 58,
    obstacleCount: 95,
    digest: '9fdd440ea275f865',
    firstObstacles: [
      { dist: 77.522, segmentKind: 'forest', obstacleKind: 'fallen-tree', lane: 0.85 },
      { dist: 172.339, segmentKind: 'water-entry', obstacleKind: 'water-gate', lane: 0 },
      { dist: 225.697, segmentKind: 'water-flume', obstacleKind: 'water-buoy', lane: 0.82 },
    ],
  },
  {
    seed: 'redstone-rails-fingerprint-3',
    chunkCount: 58,
    obstacleCount: 95,
    digest: 'bbfe57f14d37b250',
    firstObstacles: [
      { dist: 77.522, segmentKind: 'forest', obstacleKind: 'fallen-tree', lane: -0.85 },
      { dist: 173.901, segmentKind: 'water-entry', obstacleKind: 'water-buoy', lane: -0.82 },
      { dist: 227.052, segmentKind: 'water-flume', obstacleKind: 'water-gate', lane: 0 },
    ],
  },
];

describe('Untouched ride 3,000 m track and obstacle fingerprint', () => {
  for (const expected of GOLDEN_FINGERPRINTS) {
    it(`matches golden 3,000 m segment/obstacle fingerprint for ${expected.seed}`, () => {
      const actual = captureRideFingerprint(expected.seed, 3000);
      expect(actual.chunkCount).toBe(expected.chunkCount);
      expect(actual.obstacles.length).toBe(expected.obstacleCount);
      expect(actual.obstacles.slice(0, 3)).toEqual(expected.firstObstacles);
      expect(actual.digest).toBe(expected.digest);
    });
  }
});

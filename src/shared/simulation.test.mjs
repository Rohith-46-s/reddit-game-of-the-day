import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateScore, createRun, HAZARDS, stepRun } from './simulation.ts';
import {
  buildDailyCommentText,
  computeDailyMedal,
  createSeededRng,
  getDailyChallengeSpec,
  hashSeedString,
  validateAndScoreDailyRun,
} from './daily.ts';
import {
  evaluateBiomeWeightsAtDistance,
  evaluateTracksideTerrain,
  sampleTerrainHeight,
} from './terrain.ts';

const advance = (state, input, seconds) => {
  let current = state;
  for (let elapsed = 0; elapsed < seconds; elapsed += 1 / 60) {
    current = stepRun(current, input, 1 / 60);
  }
  return current;
};

test('braking reduces speed while the cart keeps moving', () => {
  const state = createRun();
  const next = advance(state, { steer: 0, brake: true, jump: false, mine: true }, 0.5);
  assert.ok(next.speed < state.speed);
  assert.ok(next.speed >= 65);
  assert.ok(next.distance > 0);
});

test('a well-timed jump clears a gap and awards an emerald', () => {
  const state = { ...createRun(), distance: 224.8, lane: -1 };
  const next = stepRun(state, { steer: 0, brake: false, jump: true, mine: false }, 1 / 60);
  assert.equal(next.status, 'running');
  assert.equal(next.emeralds, 1);
});

test('the first gravel hazard derails the cart without mining', () => {
  const state = { ...createRun(), distance: 109.6 };
  const next = stepRun(state, { steer: 0, brake: false, jump: false, mine: false }, 1 / 60);
  assert.equal(next.status, 'crashed');
  assert.equal(next.crashes, 1);
});

test('mining clears a barrier when the cart reaches it', () => {
  const state = { ...createRun(), distance: 344.6, lane: 1 };
  const next = stepRun(state, { steer: 0, brake: false, jump: false, mine: true }, 1 / 60);
  assert.equal(next.status, 'running');
  assert.ok(next.cleared.includes(2));
});

test('the finish line ends a run and produces a nonnegative score', () => {
  const state = { ...createRun(), distance: 1949.5, speed: 210 };
  const next = stepRun(state, { steer: 0, brake: false, jump: false, mine: true }, 1 / 60);
  assert.equal(next.status, 'finished');
  assert.ok(calculateScore(next) >= 0);
});

test('a full Canyon Run can be completed by steering, mining, and timing jumps', () => {
  let state = createRun();
  let hazardIndex = 0;
  for (let frame = 0; frame < 60 * 60 && state.status === 'running'; frame += 1) {
    while (state.cleared.includes(hazardIndex)) hazardIndex += 1;
    const hazard = HAZARDS[hazardIndex];
    const ahead = hazard ? hazard.at - state.distance : Number.POSITIVE_INFINITY;
    const steer = hazard && ahead < 55
      ? state.lane < hazard.lane - 0.05 ? 1 : state.lane > hazard.lane + 0.05 ? -1 : 0
      : 0;
    const input = {
      steer,
      brake: false,
      jump: hazard?.kind === 'gap' && ahead < 20,
      mine: hazard?.kind !== 'gap',
    };
    state = stepRun(state, input, 1 / 60);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.cleared.length, 15);
  assert.equal(state.emeralds, 7);
  assert.ok(calculateScore(state) > 0);
});

test('daily challenge specs and PRNG are deterministic per UTC date', () => {
  const specA1 = getDailyChallengeSpec('2026-12-04');
  const specA2 = getDailyChallengeSpec('2026-12-04');
  const specB = getDailyChallengeSpec('2026-12-05');

  assert.deepEqual(specA1, specA2);
  assert.notEqual(specA1.seed, specB.seed);
  assert.equal(specA1.routeNumber, 1204);

  const rng1 = createSeededRng(hashSeedString(specA1.seed));
  const rng2 = createSeededRng(hashSeedString(specA2.seed));
  for (let i = 0; i < 8; i++) {
    assert.equal(rng1(), rng2());
  }
});

test('validateAndScoreDailyRun rejects speed hacks and assigns bounded scores and medals', () => {
  const tampered = validateAndScoreDailyRun({
    runId: 'run_cheat',
    dateKey: '2026-12-04',
    seed: 'redstone-rails-daily-2026-12-04',
    distanceMeters: 4000,
    durationSec: 5,
    goldCollected: 99999,
    diamondsCollected: 99999,
    shardsCollected: 0,
    treasuresCollected: 0,
    maxCombo: 999,
    waterSectionsCleared: 99,
    endReason: 'collision',
  });
  assert.equal(tampered.valid, false);

  const legit = validateAndScoreDailyRun({
    runId: 'run_legit',
    dateKey: '2026-12-04',
    seed: 'redstone-rails-daily-2026-12-04',
    distanceMeters: 980,
    durationSec: 46,
    goldCollected: 85,
    diamondsCollected: 4,
    shardsCollected: 2,
    treasuresCollected: 1,
    maxCombo: 18,
    waterSectionsCleared: 2,
    endReason: 'collision',
  });
  assert.equal(legit.valid, true);
  assert.equal(legit.medal, 'gold');
  assert.equal(computeDailyMedal(260, 1000), 'bronze');

  const comment = buildDailyCommentText({
    spec: getDailyChallengeSpec('2026-12-04'),
    distanceMeters: legit.distanceMeters,
    score: legit.score,
    medal: legit.medal,
    streak: 4,
  });
  assert.ok(comment.includes('Daily #1204'));
  assert.ok(comment.includes('4-day streak'));
});

test('terrain biome weights blend monotonically and reach Crystal Cavern at 950 m Gold gate', () => {
  const seed = hashSeedString('redstone-rails-daily-2026-12-05');
  const distances = [0, 120, 240, 300, 450, 625, 760, 950, 1100, 1300, 1480, 1700, 1860];

  for (const d of distances) {
    const w = evaluateBiomeWeightsAtDistance(d, seed);
    const sum = w.meadow + w.forest + w.canyon + w.crystalCavern + w.frozen + w.foundry;
    assert.ok(Math.abs(sum - 1) < 1e-6, `weights sum mismatch at ${d}m: ${sum}`);
  }

  assert.equal(evaluateBiomeWeightsAtDistance(120, seed).dominant, 'meadow');
  assert.equal(evaluateBiomeWeightsAtDistance(950, seed).dominant, 'crystal-cavern');
  assert.equal(evaluateBiomeWeightsAtDistance(1480, seed).dominant, 'frozen');
  assert.equal(evaluateBiomeWeightsAtDistance(1860, seed).dominant, 'foundry');

  // At boundary 300 m, blend between meadow and seeded middle biome is balanced (~0.5 / 0.5)
  const boundary300 = evaluateBiomeWeightsAtDistance(300, seed);
  assert.ok(Math.abs(boundary300.meadow - 0.5) < 0.01);

  // Mid-band alternation flips between even & odd seeds while preserving 950 m Crystal Cavern
  const evenMid = evaluateBiomeWeightsAtDistance(460, 100).dominant;
  const oddMid = evaluateBiomeWeightsAtDistance(460, 101).dominant;
  assert.notEqual(evenMid, oddMid);
  assert.equal(evaluateBiomeWeightsAtDistance(1080, 100).dominant, 'crystal-cavern');
  assert.equal(evaluateBiomeWeightsAtDistance(1080, 101).dominant, 'crystal-cavern');
});

test('terrain heightfield is deterministic, clears ballast corridor, and carves bridge gorges', () => {
  const seed = 424242;
  const weights = evaluateBiomeWeightsAtDistance(750, seed);

  const h1 = sampleTerrainHeight(seed, 28.5, -740.2, 740);
  const h2 = sampleTerrainHeight(seed, 28.5, -740.2, 740);
  assert.equal(h1, h2);

  // Center track corridor must stay cleanly below rail bed (trackY - 0.74)
  const center = evaluateTracksideTerrain({
    seedNum: seed,
    worldX: 0,
    worldZ: -750,
    trackY: 2.0,
    lateralDist: 0,
    isBridge: false,
    isWater: false,
    isTunnel: false,
    weights,
  });
  assert.ok(center.y <= 2.0 - 0.73);
  assert.ok(center.trackAo > 0.9);

  // Bridge gorge must carve deep riverbed below -4.5 m water plane
  const gorge = evaluateTracksideTerrain({
    seedNum: seed,
    worldX: 0,
    worldZ: -750,
    trackY: 2.0,
    lateralDist: 0,
    isBridge: true,
    isWater: false,
    isTunnel: false,
    weights,
  });
  assert.ok(gorge.y < -4.7);
  assert.ok(gorge.isGorge > 0.9);
});

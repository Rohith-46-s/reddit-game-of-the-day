import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateScore, createRun, HAZARDS, stepRun } from './simulation.ts';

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

export type RunInput = {
  steer: -1 | 0 | 1;
  brake: boolean;
  jump: boolean;
  mine: boolean;
};

export type HazardKind = 'gap' | 'barrier' | 'gravel';

export type Hazard = {
  at: number;
  lane: -1 | 0 | 1;
  kind: HazardKind;
};

export type RunState = {
  distance: number;
  speed: number;
  lane: number;
  jumpHeight: number;
  verticalSpeed: number;
  elapsed: number;
  crashes: number;
  emeralds: number;
  cleared: number[];
  status: 'running' | 'crashed' | 'finished';
};

export const TRACK_LENGTH = 1950;
export const HAZARDS: readonly Hazard[] = [
  { at: 110, lane: 0, kind: 'gravel' },
  { at: 225, lane: -1, kind: 'gap' },
  { at: 345, lane: 1, kind: 'barrier' },
  { at: 485, lane: 0, kind: 'gap' },
  { at: 620, lane: -1, kind: 'gravel' },
  { at: 755, lane: 1, kind: 'gap' },
  { at: 885, lane: 0, kind: 'barrier' },
  { at: 1010, lane: -1, kind: 'gap' },
  { at: 1115, lane: 1, kind: 'gravel' },
  { at: 1235, lane: 0, kind: 'gap' },
  { at: 1365, lane: -1, kind: 'barrier' },
  { at: 1495, lane: 1, kind: 'gravel' },
  { at: 1615, lane: 0, kind: 'gap' },
  { at: 1745, lane: -1, kind: 'gap' },
  { at: 1865, lane: 1, kind: 'barrier' },
];

export const createRun = (): RunState => ({
  distance: 0,
  speed: 110,
  lane: 0,
  jumpHeight: 0,
  verticalSpeed: 0,
  elapsed: 0,
  crashes: 0,
  emeralds: 0,
  cleared: [],
  status: 'running',
});

export const stepRun = (state: RunState, input: RunInput, dt: number): RunState => {
  if (state.status !== 'running' || dt <= 0) return state;
  const seconds = Math.min(dt, 0.05);
  const next = { ...state, cleared: [...state.cleared] };

  next.elapsed += seconds;
  next.speed = Math.max(65, Math.min(210, next.speed + (input.brake ? -165 : 42) * seconds));
  next.lane = Math.max(-1, Math.min(1, next.lane + input.steer * seconds * 3.8));

  if (input.jump && next.jumpHeight <= 0) next.verticalSpeed = 310;
  if (next.jumpHeight > 0 || next.verticalSpeed > 0) {
    next.jumpHeight = Math.max(0, next.jumpHeight + next.verticalSpeed * seconds);
    next.verticalSpeed -= 760 * seconds;
    if (next.jumpHeight === 0) next.verticalSpeed = 0;
  }

  const previous = next.distance;
  next.distance = Math.min(TRACK_LENGTH, previous + (next.speed / 3.6) * seconds);
  for (let i = 0; i < HAZARDS.length; i += 1) {
    const hazard = HAZARDS[i];
    if (!hazard) continue;
    if (next.cleared.includes(i) || hazard.at <= previous || hazard.at > next.distance) continue;
    if (Math.abs(next.lane - hazard.lane) > 0.42) continue;
    const airborne = next.jumpHeight > 14 || next.verticalSpeed > 0;
    const escaped = hazard.kind === 'gap' ? airborne : hazard.kind === 'barrier' ? input.mine : airborne || input.mine;
    if (escaped) {
      next.cleared.push(i);
      next.emeralds += hazard.kind === 'gap' ? 1 : 0;
    } else {
      next.status = 'crashed';
      next.crashes += 1;
      break;
    }
  }

  if (next.distance >= TRACK_LENGTH) next.status = 'finished';
  return next;
};

export const calculateScore = (state: RunState): number =>
  state.status === 'finished'
    ? Math.max(0, Math.round(5000 + state.emeralds * 1000 + Math.max(0, 120 - state.elapsed) * 20 - state.crashes * 600))
    : 0;

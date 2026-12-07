export type SpeedProfileId = 'story' | 'chill' | 'normal' | 'fast';
export type DailySpeedProfileId = 'chill' | 'normal' | 'fast';

export interface SpeedProfileSpec {
  id: SpeedProfileId;
  label: string;
  startSpeed: number;
  capSpeed: number;
  rampPerMeter: number;
  boostBonus: number;
  /** Story cap scales +1 m/s per level up to maxCapSpeed. */
  perLevelCapIncrement?: number;
  maxCapSpeed?: number;
  tutorialCapSpeed?: number;
}

export const SPEED_PROFILES: Record<SpeedProfileId, SpeedProfileSpec> = {
  story: {
    id: 'story',
    label: 'Story',
    startSpeed: 10,
    capSpeed: 13,
    perLevelCapIncrement: 1,
    maxCapSpeed: 18,
    tutorialCapSpeed: 10,
    rampPerMeter: 0.0008,
    boostBonus: 4,
  },
  chill: {
    id: 'chill',
    label: 'Daily Chill',
    startSpeed: 12,
    capSpeed: 18,
    rampPerMeter: 0.0012,
    boostBonus: 5,
  },
  normal: {
    id: 'normal',
    label: 'Daily Normal',
    startSpeed: 14,
    capSpeed: 22,
    rampPerMeter: 0.0016,
    boostBonus: 6,
  },
  fast: {
    id: 'fast',
    label: 'Daily Fast',
    startSpeed: 18,
    capSpeed: 29,
    rampPerMeter: 0.0022,
    boostBonus: 10,
  },
};

export const DAILY_SPEED_PROFILE_IDS: ReadonlyArray<DailySpeedProfileId> = ['chill', 'normal', 'fast'];
export const DEFAULT_DAILY_SPEED_PROFILE: DailySpeedProfileId = 'normal';

export function isValidSpeedProfileId(value: unknown): value is SpeedProfileId {
  return value === 'story' || value === 'chill' || value === 'normal' || value === 'fast';
}

export function isValidDailySpeedProfileId(value: unknown): value is DailySpeedProfileId {
  return value === 'chill' || value === 'normal' || value === 'fast';
}

export function getSpeedProfileSpec(id: SpeedProfileId): SpeedProfileSpec {
  return SPEED_PROFILES[id];
}

export function getProfileCapSpeed(profileId: SpeedProfileId, storyLevel = 1): number {
  const spec = SPEED_PROFILES[profileId];
  if (profileId !== 'story') {
    return spec.capSpeed;
  }
  if (storyLevel <= 0 && spec.tutorialCapSpeed !== undefined) {
    return spec.tutorialCapSpeed;
  }
  const inc = spec.perLevelCapIncrement ?? 1;
  const maxCap = spec.maxCapSpeed ?? spec.capSpeed;
  return Math.min(maxCap, spec.capSpeed + Math.max(0, storyLevel - 1) * inc);
}

export interface ComputeTargetSpeedInput {
  profileId: SpeedProfileId;
  distanceMeters: number;
  boosting: boolean;
  storyLevel?: number;
  cartLevel?: number;
  waterBoatLevel?: number;
  isWater?: boolean;
  slopeY?: number;
}

/**
 * Pure speed-curve function used by the ride loop and tests.
 * Scales upgrade and slope bonuses proportionally to the profile so Story/Chill never overshoot cap + boost.
 */
export function computeRideTargetSpeed(input: ComputeTargetSpeedInput): number {
  const spec = SPEED_PROFILES[input.profileId];
  const storyLevel = input.storyLevel ?? 1;
  const dist = Math.max(0, Number.isFinite(input.distanceMeters) ? input.distanceMeters : 0);
  const cap = getProfileCapSpeed(input.profileId, storyLevel);

  const scale = spec.boostBonus / SPEED_PROFILES.fast.boostBonus;
  const cartLvl = Math.max(1, Math.min(5, input.cartLevel ?? 1));
  const waterLvl = Math.max(1, Math.min(5, input.waterBoatLevel ?? 1));

  // Cart upgrades help accelerate smoothly and raise cruise floor, capped strictly by profile cap.
  const cartBonus = (cartLvl - 1) * 0.75 * scale;
  const waterBonus = input.isWater ? (waterLvl - 1) * 0.75 * scale : 0;
  const slopeY = input.slopeY ?? 0;
  const slopeBonus = slopeY < -0.09 ? 3.2 * scale : slopeY > 0.09 ? -1.4 * scale : 0;

  const baseRamp = spec.startSpeed + dist * spec.rampPerMeter + cartBonus;
  const unboosted = Math.max(spec.startSpeed * 0.75, Math.min(cap, baseRamp + waterBonus + slopeBonus));

  if (!input.boosting) {
    return unboosted;
  }
  return Math.min(cap + spec.boostBonus, unboosted + spec.boostBonus);
}

export function getMaxAllowedDailyAvgSpeed(profileId: DailySpeedProfileId): number {
  const spec = SPEED_PROFILES[profileId];
  // Cap + boost + 10% tolerance per spec
  return (spec.capSpeed + spec.boostBonus) * 1.1;
}

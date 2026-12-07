import type { TerrainBiomeId } from '../terrain.ts';

export const STORY_KEY_SPACING_METERS = 500;
export const STORY_GATE_OFFSET_AFTER_LAST_KEY_METERS = 100;

export interface StoryLevelSpec {
  level: number;
  name: string;
  keysRequired: number;
  gateDistanceMeters: number;
  biomeLabel: string;
  terrainBiome: TerrainBiomeId;
  speedCap: number;
  hazardFocus: string;
  startingDensity: number;
}

export const STORY_LEVELS: ReadonlyArray<StoryLevelSpec> = [
  {
    level: 0,
    name: 'Mine Camp',
    keysRequired: 0,
    gateDistanceMeters: 300,
    biomeLabel: 'Starting Canyon',
    terrainBiome: 'meadow',
    speedCap: 10,
    hazardFocus: 'Training stretch: JUMP, DUCK and STEER',
    startingDensity: 0,
  },
  {
    level: 1,
    name: 'The Rusty Line',
    keysRequired: 5,
    gateDistanceMeters: 5 * STORY_KEY_SPACING_METERS + STORY_GATE_OFFSET_AFTER_LAST_KEY_METERS,
    biomeLabel: 'Canyon',
    terrainBiome: 'canyon',
    speedCap: 13,
    hazardFocus: 'JUMP, DUCK and STEER, slowly mixed',
    startingDensity: 0.22,
  },
  {
    level: 2,
    name: 'Crystal Cavern',
    keysRequired: 6,
    gateDistanceMeters: 6 * STORY_KEY_SPACING_METERS + STORY_GATE_OFFSET_AFTER_LAST_KEY_METERS,
    biomeLabel: 'Cave',
    terrainBiome: 'crystal-cavern',
    speedCap: 14,
    hazardFocus: 'Gaps and moving obstacles',
    startingDensity: 0.34,
  },
  {
    level: 3,
    name: 'Lava Works',
    keysRequired: 7,
    gateDistanceMeters: 7 * STORY_KEY_SPACING_METERS + STORY_GATE_OFFSET_AFTER_LAST_KEY_METERS,
    biomeLabel: 'Lava',
    terrainBiome: 'foundry',
    speedCap: 15,
    hazardFocus: 'Fast pairs: jump then duck',
    startingDensity: 0.44,
  },
  {
    level: 4,
    name: 'Frozen Tunnels',
    keysRequired: 8,
    gateDistanceMeters: 8 * STORY_KEY_SPACING_METERS + STORY_GATE_OFFSET_AFTER_LAST_KEY_METERS,
    biomeLabel: 'Ice',
    terrainBiome: 'frozen',
    speedCap: 16,
    hazardFocus: 'Narrow lanes',
    startingDensity: 0.54,
  },
  {
    level: 5,
    name: "The Baron's Fortress",
    keysRequired: 9,
    gateDistanceMeters: 9 * STORY_KEY_SPACING_METERS + STORY_GATE_OFFSET_AFTER_LAST_KEY_METERS,
    biomeLabel: 'Fortress',
    terrainBiome: 'foundry',
    speedCap: 17,
    hazardFocus: 'All hazards, longest level',
    startingDensity: 0.64,
  },
];

export function isValidStoryLevel(level: unknown): level is number {
  return typeof level === 'number' && Number.isInteger(level) && level >= 0 && level < STORY_LEVELS.length;
}

export function getStoryLevelSpec(level: number): StoryLevelSpec {
  const clamped = Math.max(0, Math.min(STORY_LEVELS.length - 1, Math.floor(level)));
  return STORY_LEVELS[clamped]!;
}

/**
 * Returns exact key distances in metres for a Story level:
 * Level 0 => [] (tutorial)
 * Level N >= 1 => [500, 1000, ..., (N + 4) * 500]
 */
export function getStoryLevelKeyDistances(level: number): number[] {
  const spec = getStoryLevelSpec(level);
  const distances: number[] = [];
  for (let i = 0; i < spec.keysRequired; i++) {
    distances.push((i + 1) * STORY_KEY_SPACING_METERS);
  }
  return distances;
}

export function deriveStoryLevelSeed(storySeed: string, level: number): string {
  const cleanSeed = storySeed.trim() || 'story-default';
  const clamped = Math.max(0, Math.min(STORY_LEVELS.length - 1, Math.floor(level)));
  return `${cleanSeed}:level-${clamped}`;
}

export function createNewStorySeed(nowMs = Date.now(), nonce = Math.floor(Math.random() * 1e6)): string {
  return `story-${nowMs}-${nonce}`;
}

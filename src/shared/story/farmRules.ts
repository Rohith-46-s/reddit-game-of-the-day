import { CropId, getCropDefinition } from './cropCatalog';

export type HungerStateId = 'fed' | 'hungry' | 'starving' | 'dead';

export interface StoryFarmPlotState {
  id: number;
  unlocked: boolean;
  cropId: CropId | null;
  plantedAt: number | null;
  wateredAt: number | null;
}

export interface StoryPantryInventory {
  wheat: number;
  carrots: number;
  potatoes: number;
  corn: number;
  pumpkins: number;
}

export interface StoryFarmHungerState {
  fedUntil: number;
  mercyMealsUsed: number;
  maxPantryCapacity: number;
  restartsCount: number;
  pantry: StoryPantryInventory;
  plots: StoryFarmPlotState[];
}

export const MERCY_MEALS_PER_RUN = 1;
export const MAX_FED_HOURS = 48;
export const HUNGRY_THRESHOLD_HOURS = 6;
export const GRACE_WINDOW_HOURS = 6;

export const CROP_MEAL_HOURS: Record<CropId, number> = {
  wheat: 6,
  carrots: 8,
  potatoes: 10,
  corn: 12,
  pumpkins: 14,
};

export function getCropMealHours(cropId: CropId): number {
  return CROP_MEAL_HOURS[cropId] ?? 8;
}

export function computeStoryCropProgress(
  plot: StoryFarmPlotState,
  nowMs: number,
  sprinklerLevel = 0,
): { progress: number; ready: boolean; remainingSec: number } {
  if (!plot.cropId || plot.plantedAt === null) {
    return { progress: 0, ready: false, remainingSec: 0 };
  }
  const def = getCropDefinition(plot.cropId);
  const elapsedSec = Math.max(0, (nowMs - plot.plantedAt) / 1000);
  const isWatered = (plot.wateredAt !== null && plot.wateredAt >= plot.plantedAt) || sprinklerLevel > 0;
  const waterMult = isWatered ? 1.5 : 1.0;
  const effectiveElapsed = elapsedSec * waterMult;
  const progress = Math.min(1, effectiveElapsed / def.growDurationSec);
  const ready = progress >= 1;
  const remainingSec = ready ? 0 : Math.ceil((def.growDurationSec - effectiveElapsed) / waterMult);
  return { progress, ready, remainingSec };
}

export function evaluateHungerState(
  fedUntil: number,
  mercyMealsUsed: number,
  nowMs: number,
): {
  state: HungerStateId;
  remainingMs: number;
  remainingHours: number;
  inGraceWindow: boolean;
  canUseMercyMeal: boolean;
} {
  const diffMs = fedUntil - nowMs;
  const remainingHours = diffMs / (1000 * 60 * 60);

  if (diffMs > HUNGRY_THRESHOLD_HOURS * 3600 * 1000) {
    return {
      state: 'fed',
      remainingMs: diffMs,
      remainingHours,
      inGraceWindow: false,
      canUseMercyMeal: mercyMealsUsed < MERCY_MEALS_PER_RUN,
    };
  }

  if (diffMs > 0) {
    return {
      state: 'hungry',
      remainingMs: diffMs,
      remainingHours,
      inGraceWindow: false,
      canUseMercyMeal: mercyMealsUsed < MERCY_MEALS_PER_RUN,
    };
  }

  const graceMs = GRACE_WINDOW_HOURS * 3600 * 1000;
  const timePastZero = -diffMs;

  if (timePastZero <= graceMs) {
    const canUseMercyMeal = mercyMealsUsed < MERCY_MEALS_PER_RUN;
    return {
      state: 'starving',
      remainingMs: diffMs,
      remainingHours,
      inGraceWindow: true,
      canUseMercyMeal,
    };
  }

  return {
    state: 'dead',
    remainingMs: diffMs,
    remainingHours,
    inGraceWindow: false,
    canUseMercyMeal: false,
  };
}

export function applyMealToHunger(
  fedUntil: number,
  cropId: CropId,
  nowMs: number,
): { newFedUntil: number; hoursAdded: number } {
  const hours = getCropMealHours(cropId);
  const msToAdd = hours * 3600 * 1000;
  const currentBase = Math.max(nowMs, fedUntil);
  const maxAllowedBase = nowMs + MAX_FED_HOURS * 3600 * 1000;
  const newFedUntil = Math.min(maxAllowedBase, currentBase + msToAdd);
  return { newFedUntil, hoursAdded: hours };
}

export function applyEmergencyMercyMeal(
  fedUntil: number,
  nowMs: number,
): { newFedUntil: number } {
  const msToAdd = 12 * 3600 * 1000; // 12 emergency hours from Fern
  const currentBase = Math.max(nowMs, fedUntil);
  return { newFedUntil: currentBase + msToAdd };
}

export function createDefaultStoryPantry(): StoryPantryInventory {
  return {
    wheat: 3,
    carrots: 2,
    potatoes: 1,
    corn: 0,
    pumpkins: 0,
  };
}

export function createDefaultStoryPlots(unlockedCount = 6): StoryFarmPlotState[] {
  const plots: StoryFarmPlotState[] = [];
  for (let i = 0; i < 16; i++) {
    plots.push({
      id: i,
      unlocked: i < unlockedCount,
      cropId: null,
      plantedAt: null,
      wateredAt: null,
    });
  }
  return plots;
}

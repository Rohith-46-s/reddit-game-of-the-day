import { describe, expect, it } from 'vitest';
import {
  evaluateHungerState,
  applyMealToHunger,
  applyEmergencyMercyMeal,
  createDefaultStoryPantry,
  createDefaultStoryPlots,
  MAX_FED_HOURS,
  GRACE_WINDOW_HOURS,
} from './farmRules';
import { getCropDefinition } from './cropCatalog';

describe('M5 Farm Rules & Hunger Mechanics', () => {
  it('evaluates hunger states accurately across fed, hungry, starving grace window, and dead', () => {
    const now = 1000000;
    const oneHour = 3600 * 1000;

    // 1. Fed (> 6 hours remaining)
    const fedUntil1 = now + 24 * oneHour;
    const h1 = evaluateHungerState(fedUntil1, 0, now);
    expect(h1.state).toBe('fed');
    expect(h1.inGraceWindow).toBe(false);
    expect(h1.canUseMercyMeal).toBe(true);

    // 2. Hungry (0 to 6 hours remaining)
    const fedUntil2 = now + 3 * oneHour;
    const h2 = evaluateHungerState(fedUntil2, 0, now);
    expect(h2.state).toBe('hungry');
    expect(h2.inGraceWindow).toBe(false);

    // 3. Starving (within 6 hour grace window past 0)
    const fedUntil3 = now - 2 * oneHour;
    const h3 = evaluateHungerState(fedUntil3, 0, now);
    expect(h3.state).toBe('starving');
    expect(h3.inGraceWindow).toBe(true);
    expect(h3.canUseMercyMeal).toBe(true);

    // When mercy meal is already used
    const h3Used = evaluateHungerState(fedUntil3, 1, now);
    expect(h3Used.state).toBe('starving');
    expect(h3Used.canUseMercyMeal).toBe(false);

    // 4. Dead (past 6 hour grace window)
    const fedUntil4 = now - (GRACE_WINDOW_HOURS + 1) * oneHour;
    const h4 = evaluateHungerState(fedUntil4, 0, now);
    expect(h4.state).toBe('dead');
    expect(h4.inGraceWindow).toBe(false);
    expect(h4.canUseMercyMeal).toBe(false);
  });

  it('applies meal hours and enforces the 48-hour maximum cap', () => {
    const now = 1000000;
    const oneHour = 3600 * 1000;

    // Eating wheat (+6 hours) when fed for 10 hours
    const fedUntil = now + 10 * oneHour;
    const res = applyMealToHunger(fedUntil, 'wheat', now);
    expect(res.hoursAdded).toBe(6);
    expect(res.newFedUntil).toBe(fedUntil + 6 * oneHour);

    // Eating pumpkins when close to 48 hour cap
    const nearCapFedUntil = now + 42 * oneHour;
    const resCap = applyMealToHunger(nearCapFedUntil, 'pumpkins', now); // +14 hours
    const maxAllowed = now + MAX_FED_HOURS * oneHour;
    expect(resCap.newFedUntil).toBe(maxAllowed);
  });

  it('applies emergency mercy meal correctly', () => {
    const now = 1000000;
    const oneHour = 3600 * 1000;
    const starvingFedUntil = now - 2 * oneHour;
    const mercy = applyEmergencyMercyMeal(starvingFedUntil, now);
    expect(mercy.newFedUntil).toBe(now + 12 * oneHour);
  });

  it('initializes default pantry and unlockable plots', () => {
    const pantry = createDefaultStoryPantry();
    expect(pantry.wheat).toBe(3);
    expect(pantry.carrots).toBe(2);
    expect(pantry.potatoes).toBe(1);

    const plots = createDefaultStoryPlots(6);
    expect(plots).toHaveLength(16);
    expect(plots.filter((p) => p.unlocked)).toHaveLength(6);
    expect(plots[0]?.unlocked).toBe(true);
    expect(plots[6]?.unlocked).toBe(false);

    const wheatDef = getCropDefinition('wheat');
    expect(wheatDef.seedGoldCost).toBe(0);
    expect(wheatDef.growDurationSec).toBe(35);
  });
});

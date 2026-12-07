import { describe, expect, it } from 'vitest';
import {
  DAILY_SPEED_PROFILE_IDS,
  SPEED_PROFILES,
  computeRideTargetSpeed,
  getMaxAllowedDailyAvgSpeed,
  getProfileCapSpeed,
} from './speedProfile';
import {
  DEFAULT_TELEGRAPH_LEAD_SECONDS,
  computeTelegraphLeadMeters,
  computeTelegraphMarkerDistance,
  isWithinTelegraphWindow,
} from './telegraph';
import { validateAndScoreDailyRun } from './daily';

describe('M1 Speed Profiles & Bounds', () => {
  it('caps Story profile speeds across tutorial (Lv 0), Lv 1, and Lv 5 bounds', () => {
    expect(getProfileCapSpeed('story', 0)).toBe(10);
    expect(getProfileCapSpeed('story', 1)).toBe(13);
    expect(getProfileCapSpeed('story', 5)).toBe(17);
    expect(getProfileCapSpeed('story', 8)).toBe(18);
  });

  it('keeps target speed strictly bounded within each profile curve across 0 / 500 / 2,500 / 10,000 m', () => {
    const distances = [0, 500, 2500, 10000];
    const allProfiles = ['story', ...DAILY_SPEED_PROFILE_IDS] as const;

    for (const profileId of allProfiles) {
      const spec = SPEED_PROFILES[profileId];
      const cap = getProfileCapSpeed(profileId, 1);

      for (const distanceMeters of distances) {
        const unboosted = computeRideTargetSpeed({
          profileId,
          distanceMeters,
          boosting: false,
          cartLevel: 5,
          waterBoatLevel: 5,
          isWater: true,
          slopeY: -0.2,
        });
        const boosted = computeRideTargetSpeed({
          profileId,
          distanceMeters,
          boosting: true,
          cartLevel: 5,
          waterBoatLevel: 5,
          isWater: true,
          slopeY: -0.2,
        });

        expect(unboosted).toBeGreaterThanOrEqual(spec.startSpeed * 0.75);
        expect(unboosted).toBeLessThanOrEqual(cap);
        expect(boosted).toBeGreaterThanOrEqual(unboosted);
        expect(boosted).toBeLessThanOrEqual(cap + spec.boostBonus);
      }

      const farUnboosted = computeRideTargetSpeed({
        profileId,
        distanceMeters: 10000,
        boosting: false,
      });
      expect(farUnboosted).toBeLessThanOrEqual(cap);
    }
  });
});

describe('M1 Daily Server Validation Per Speed Profile', () => {
  it('accepts valid Daily submissions for chill, normal, and fast profiles', () => {
    const validCases: Array<{ profile: 'chill' | 'normal' | 'fast'; dist: number; dur: number }> = [
      { profile: 'chill', dist: 900, dur: 65 },
      { profile: 'normal', dist: 1200, dur: 65 },
      { profile: 'fast', dist: 1600, dur: 60 },
    ];

    for (const c of validCases) {
      const res = validateAndScoreDailyRun({
        runId: `run-${c.profile}`,
        dateKey: '2026-12-06',
        seed: 'daily-2026-12-06',
        speedProfile: c.profile,
        distanceMeters: c.dist,
        durationSec: c.dur,
        goldCollected: 120,
        diamondsCollected: 4,
        shardsCollected: 2,
        treasuresCollected: 1,
        maxCombo: 18,
        waterSectionsCleared: 2,
        endReason: 'collision',
      });

      expect(res.valid).toBe(true);
      expect(res.speedProfile).toBe(c.profile);
      expect(res.distanceMeters).toBe(c.dist);
      expect(res.score).toBeGreaterThan(0);
    }
  });

  it('rejects chill run telemetry exceeding chill profile speed ceiling and rejects non-daily/unknown profiles', () => {
    const chillMax = getMaxAllowedDailyAvgSpeed('chill');
    expect(chillMax).toBeCloseTo((18 + 5) * 1.1, 6);

    const tooFastForChill = validateAndScoreDailyRun({
      runId: 'fast-in-chill',
      dateKey: '2026-12-06',
      seed: 'daily-2026-12-06',
      speedProfile: 'chill',
      distanceMeters: 1500,
      durationSec: 45, // 33.3 m/s >> 25.3 m/s chill cap
      goldCollected: 100,
      diamondsCollected: 2,
      shardsCollected: 0,
      treasuresCollected: 0,
      maxCombo: 10,
      waterSectionsCleared: 1,
      endReason: 'collision',
    });
    expect(tooFastForChill.valid).toBe(false);
    expect(tooFastForChill.reason).toContain('chill');

    const storySubmitted = validateAndScoreDailyRun({
      runId: 'story-invalid',
      dateKey: '2026-12-06',
      seed: 'daily-2026-12-06',
      speedProfile: 'story',
      distanceMeters: 400,
      durationSec: 40,
      goldCollected: 10,
      diamondsCollected: 0,
      shardsCollected: 0,
      treasuresCollected: 0,
      maxCombo: 4,
      waterSectionsCleared: 0,
      endReason: 'manual',
    });
    expect(storySubmitted.valid).toBe(false);

    const unknownProfile = validateAndScoreDailyRun({
      runId: 'unknown-profile',
      dateKey: '2026-12-06',
      seed: 'daily-2026-12-06',
      speedProfile: 'hyper',
      distanceMeters: 400,
      durationSec: 40,
      goldCollected: 10,
      diamondsCollected: 0,
      shardsCollected: 0,
      treasuresCollected: 0,
      maxCombo: 4,
      waterSectionsCleared: 0,
      endReason: 'manual',
    });
    expect(unknownProfile.valid).toBe(false);
  });
});

describe('M1 Telegraph Lead-Time Math (2.5s window)', () => {
  it('computes 25 m lead at 10 m/s and 72.5 m lead at 29 m/s', () => {
    expect(DEFAULT_TELEGRAPH_LEAD_SECONDS).toBe(2.5);
    expect(computeTelegraphLeadMeters(10)).toBeCloseTo(25, 6);
    expect(computeTelegraphLeadMeters(29)).toBeCloseTo(72.5, 6);

    expect(computeTelegraphMarkerDistance(300, 10)).toBeCloseTo(275, 6);
    expect(computeTelegraphMarkerDistance(300, 29)).toBeCloseTo(227.5, 6);
    expect(computeTelegraphMarkerDistance(20, 29)).toBe(0);

    expect(isWithinTelegraphWindow(220, 300, 29)).toBe(false);
    expect(isWithinTelegraphWindow(228, 300, 29)).toBe(true);
    expect(isWithinTelegraphWindow(275, 300, 10)).toBe(true);
    expect(isWithinTelegraphWindow(301, 300, 10)).toBe(false);
  });
});

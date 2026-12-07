import { describe, expect, it } from 'vitest';
import {
  ALL_OBSTACLE_KINDS,
  HAZARD_ACTION_STYLES,
  HAZARD_LANGUAGE_TABLE,
  formatHazardCrashReason,
  formatHazardPrompt,
  getHazardSpec,
  resolveSteerSafeDirection,
} from './hazardLanguage';

describe('M1 Hazard Visual Language Mapping', () => {
  it('maps every one of the 11 obstacle kinds to a single unambiguous action, distinct colour, and distinct shape', () => {
    expect(ALL_OBSTACLE_KINDS).toHaveLength(11);
    expect(Object.keys(HAZARD_LANGUAGE_TABLE).sort()).toEqual([...ALL_OBSTACLE_KINDS].sort());

    expect(HAZARD_ACTION_STYLES.JUMP.cssColor).not.toBe(HAZARD_ACTION_STYLES.DUCK.cssColor);
    expect(HAZARD_ACTION_STYLES.DUCK.cssColor).not.toBe(HAZARD_ACTION_STYLES.STEER.cssColor);
    expect(HAZARD_ACTION_STYLES.JUMP.cssColor).not.toBe(HAZARD_ACTION_STYLES.STEER.cssColor);

    expect(HAZARD_ACTION_STYLES.JUMP.shapeCue).toBe('chevron-up');
    expect(HAZARD_ACTION_STYLES.DUCK.shapeCue).toBe('chevron-down');
    expect(HAZARD_ACTION_STYLES.STEER.shapeCue).toBe('arrow-side');

    for (const kind of ALL_OBSTACLE_KINDS) {
      const spec = getHazardSpec(kind);
      expect(['JUMP', 'DUCK', 'STEER']).toContain(spec.action);
      const expectedStyle = HAZARD_ACTION_STYLES[spec.action];
      expect(spec.colorHex).toBe(expectedStyle.colorHex);
      expect(spec.cssColor).toBe(expectedStyle.cssColor);
      expect(spec.shapeCue).toBe(expectedStyle.shapeCue);
      expect(spec.objectNoun.length).toBeGreaterThan(3);
    }
  });

  it('produces readable HUD prompt arrows/words and explicit crash reasons for all obstacle kinds', () => {
    expect(formatHazardPrompt('low-barrier')).toMatchObject({
      action: 'JUMP',
      icon: '▲',
      word: 'JUMP',
      color: '#facc15',
    });
    expect(formatHazardPrompt('overhead-beam')).toMatchObject({
      action: 'DUCK',
      icon: '▼',
      word: 'DUCK',
      color: '#22d3ee',
    });

    expect(resolveSteerSafeDirection(0.85, 0)).toBe(-1);
    expect(resolveSteerSafeDirection(-0.85, 0)).toBe(1);
    expect(formatHazardPrompt('rock-formation', 0.85, 0)).toMatchObject({
      action: 'STEER',
      icon: '◀',
      word: 'STEER LEFT',
      color: '#f97316',
    });
    expect(formatHazardPrompt('rock-formation', -0.85, 0)).toMatchObject({
      action: 'STEER',
      icon: '▶',
      word: 'STEER RIGHT',
      color: '#f97316',
    });

    for (const kind of ALL_OBSTACLE_KINDS) {
      const reason = formatHazardCrashReason(kind, 0.7, 0);
      expect(reason).toMatch(/^You hit .+\. Press (JUMP|DUCK|STEER LEFT|STEER RIGHT)\.$/);
    }
  });
});

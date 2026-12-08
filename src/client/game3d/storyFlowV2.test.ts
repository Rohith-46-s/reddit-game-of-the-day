import { describe, expect, it } from 'vitest';
import { DAILY_CHALLENGE_LABEL, PLAY_MENU_ITEMS, SETTINGS_ITEMS } from './ui';
import { SAVE_SCHEMA_VERSION, createDefaultSaveData, sanitizeSaveData } from './storage';

describe('V2 story-only menu surface', () => {
  it('exposes only the approved play menu items', () => {
    expect(PLAY_MENU_ITEMS.map((item) => item.label)).toEqual(['Resume', 'Restart from last key', 'Settings']);
    expect(PLAY_MENU_ITEMS.map((item) => item.id)).toEqual(['resume', 'restart', 'settings']);
  });
  it('keeps today’s shared challenge directly reachable from the current-level card', () => {
    expect(DAILY_CHALLENGE_LABEL).toBe('Daily Challenge');
  });
  it('exposes only the approved settings', () => {
    expect(SETTINGS_ITEMS).toEqual(['Sound', 'Colour-blind assist', 'Graphics quality', 'Auto-eat', 'Show the house rule again']);
  });
  it('contains no retired menu labels', () => {
    const surface = [...PLAY_MENU_ITEMS.map((item) => item.label), ...SETTINGS_ITEMS].join(' ').toLowerCase();
    for (const retired of ['daily', 'home', 'build', 'shop', 'collections', 'story map', 'replay']) expect(surface).not.toContain(retired);
  });
  it('migrates prior saves with auto-eat disabled by default', () => {
    const prior = createDefaultSaveData();
    const oldV5 = { ...prior, version: 5, settings: { ...prior.settings, autoEat: undefined } };
    const migrated = sanitizeSaveData(oldV5);
    expect(SAVE_SCHEMA_VERSION).toBe(6);
    expect(migrated.version).toBe(6);
    expect(migrated.settings.autoEat).toBe(false);
  });
});

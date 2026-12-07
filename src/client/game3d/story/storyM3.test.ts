import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ANIMAL_POSES, FernFoxRig, PrisonCageRig, RailBaronRig } from './characters';
import { StoryCutsceneRunner, buildGateCutsceneBeats, buildIntroCutsceneBeats } from './cutscene';
import { STORY_SCRIPT, getGateCutsceneCopy, getIntroBeatCopy, getKeyPickupLine, getMenuFernLine } from './storyText';
import { SAVE_SCHEMA_VERSION, createDefaultSaveData, sanitizeSaveData } from '../storage';

describe('M3 Story Characters, Script & Cutscenes', () => {
  it('constructs FernFoxRig, RailBaronRig, and PrisonCageRig and updates across all 5 poses', () => {
    const fern = new FernFoxRig();
    const baron = new RailBaronRig();
    const cage = new PrisonCageRig(5);

    expect(fern.group.children.length).toBeGreaterThan(0);
    expect(baron.group.children.length).toBeGreaterThan(0);
    expect(cage.lockSockets).toHaveLength(5);
    expect(cage.flyingKeys).toHaveLength(5);

    for (const pose of ANIMAL_POSES) {
      fern.setPose(pose);
      baron.setPose(pose);
      expect(fern.getPose()).toBe(pose);
      expect(baron.getPose()).toBe(pose);
      for (let step = 0; step < 5; step++) {
        fern.update(0.05);
        baron.update(0.05);
      }
    }

    cage.setSocketsUnlockedCount(3);
    cage.setOpenFraction(1);
    expect(cage.doorPivot.rotation.y).toBeLessThan(-1.5);

    fern.dispose();
    baron.dispose();
    cage.dispose();
  });

  it('provides central Story script captions and Fern HUD speech helpers', () => {
    expect(STORY_SCRIPT.introBeats).toHaveLength(5);
    expect(getIntroBeatCopy(0).caption).toBe('Every miner needs a friend.');
    expect(getIntroBeatCopy(2).caption).toBe('The Rail Baron has taken Fern!');

    expect(getKeyPickupLine(1, 5)).toContain('One key');
    expect(getKeyPickupLine(5, 5)).toBe('All keys found! Break the gate!');

    expect(
      getMenuFernLine({
        highestUnlockedLevel: 1,
        currentLevel: 0,
        collectedKeysCount: 0,
        freeRideUnlocked: false,
        isHungry: true,
      }),
    ).toBe('Fern is hungry. Visit the farm!');

    expect(
      getMenuFernLine({
        highestUnlockedLevel: 2,
        currentLevel: 2,
        collectedKeysCount: 2,
        freeRideUnlocked: false,
      }),
    ).toBe('4 keys left in Crystal Cavern!');

    expect(
      getMenuFernLine({
        highestUnlockedLevel: 5,
        currentLevel: 5,
        collectedKeysCount: 0,
        freeRideUnlocked: true,
      }),
    ).toContain('beat the Rail Baron');

    const lv1Copy = getGateCutsceneCopy(1, 2);
    expect(lv1Copy.freeLine).toBe('Fern is free!');
    expect(lv1Copy.isFinale).toBe(false);

    const lv5Copy = getGateCutsceneCopy(5, null);
    expect(lv5Copy.freeLine).toBe('Fern is free!');
    expect(lv5Copy.isFinale).toBe(true);
  });

  it('builds a 5-beat ~20-25s Intro and ~8s Gate Rescue cutscene and supports full playback + Skip', () => {
    const introBeats = buildIntroCutsceneBeats();
    expect(introBeats).toHaveLength(5);
    const introTotalSec = introBeats.reduce((sum, b) => sum + b.durationSec, 0);
    expect(introTotalSec).toBeGreaterThanOrEqual(20);
    expect(introTotalSec).toBeLessThanOrEqual(25);

    const gateBeats = buildGateCutsceneBeats(1, 2);
    expect(gateBeats).toHaveLength(4);
    const gateTotalSec = gateBeats.reduce((sum, b) => sum + b.durationSec, 0);
    expect(gateTotalSec).toBeGreaterThanOrEqual(7.5);
    expect(gateTotalSec).toBeLessThanOrEqual(9.5);

    const scene = new THREE.Scene();
    const fern = new FernFoxRig();
    const baron = new RailBaronRig();
    const cage = new PrisonCageRig(5);
    const runner = new StoryCutsceneRunner({ scene, fern, baron, cage });

    const seenBeats: string[] = [];
    let completedResult: { kind: string; skipped: boolean; level: number } | null = null;
    runner.start(
      {
        kind: 'intro',
        level: 0,
        anchor: new THREE.Vector3(0, 0, -2),
        forward: new THREE.Vector3(0, 0, -1),
        right: new THREE.Vector3(1, 0, 0),
      },
      {
        onBeatStart: (beat) => seenBeats.push(beat.id),
        onComplete: (res) => {
          completedResult = res;
        },
      },
    );

    expect(runner.isActive()).toBe(true);
    expect(scene.children).toContain(fern.group);
    expect(scene.children).toContain(baron.group);

    // Advance past total duration via 0.05s steps
    for (let t = 0; t < 24 && runner.isActive(); t += 0.05) {
      runner.update(0.05);
    }

    expect(runner.isActive()).toBe(false);
    expect(seenBeats).toHaveLength(5);
    expect(completedResult).toEqual({ kind: 'intro', skipped: false, level: 0 });
    expect(scene.children).not.toContain(fern.group);

    // Skip immediately cleans actors & invokes onComplete(skipped: true)
    let skipResult: { kind: string; skipped: boolean; level: number } | null = null;
    runner.start(
      {
        kind: 'gate',
        level: 1,
        nextLevel: 2,
        anchor: new THREE.Vector3(0, 0, -2600),
        forward: new THREE.Vector3(0, 0, -1),
        right: new THREE.Vector3(1, 0, 0),
      },
      {
        onComplete: (res) => {
          skipResult = res;
        },
      },
    );
    expect(runner.isActive()).toBe(true);
    runner.update(0.1);
    runner.skip();
    expect(runner.isActive()).toBe(false);
    expect(skipResult).toEqual({ kind: 'gate', skipped: true, level: 1 });
    expect(scene.children).not.toContain(cage.group);

    runner.dispose();
    fern.dispose();
    baron.dispose();
    cage.dispose();
  });

  it('migrates save schema to v5 with story.introSeen defaulting false and preserved true', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(5);
    const fresh = createDefaultSaveData();
    expect(fresh.version).toBe(5);
    expect(fresh.story.introSeen).toBe(false);

    const legacyV4 = sanitizeSaveData({
      version: 4,
      story: { highestUnlockedLevel: 2, currentLevel: 2, completedLevels: [0, 1] },
    });
    expect(legacyV4.version).toBe(5);
    expect(legacyV4.story.introSeen).toBe(false);
    expect(legacyV4.story.highestUnlockedLevel).toBe(2);

    const returning = sanitizeSaveData({
      version: 5,
      story: { introSeen: true, highestUnlockedLevel: 3 },
    });
    expect(returning.story.introSeen).toBe(true);
  });
});

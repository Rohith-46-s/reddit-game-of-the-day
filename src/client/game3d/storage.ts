import { CropId } from './economy';
import {
  DEFAULT_DAILY_SPEED_PROFILE,
  isValidDailySpeedProfileId,
  type DailySpeedProfileId,
} from '../../shared/speedProfile';
import {
  STORY_LEVELS,
  createNewStorySeed,
  getStoryLevelSpec,
} from '../../shared/story/levels';
import { createStoryCheckpointState } from '../../shared/story/keys';

export const SAVE_SCHEMA_VERSION = 6;
const IDB_NAME = 'mine-coaster-redstone-rails-db';
const IDB_STORE = 'account';
const IDB_KEY = 'player-profile-v2';
const LS_KEY = 'mine_coaster_save_v2';

export interface PlacedBuildingSave {
  id: string;
  catalogId: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
  level: number;
}

export interface FarmPlotSave {
  id: number;
  unlocked: boolean;
  cropId: CropId | null;
  plantedAt: number | null;
  wateredAt: number | null;
}

export interface FarmUpgradesSave {
  sprinklerLevel: number; // 0 = manual, 1+ auto-waters newly planted crops
  fertilizerLevel: number; // 1..4 faster crop growth & higher diamond chance
  unlockedPlots: number; // 6..16 plots
}

export interface PlayerUpgradesSave {
  cartLevel: number;
  magnetLevel: number;
  boostLevel: number;
  waterBoatLevel: number;
}

export interface PlayerSettingsSave {
  colorBlindAssist: boolean;
  soundEnabled: boolean;
  dailySpeedProfile: DailySpeedProfileId;
  autoEat: boolean;
}

export interface TutorialClearsSave {
  JUMP: number;
  DUCK: number;
  STEER: number;
}

export interface StoryProgressSave {
  storySeed: string;
  highestUnlockedLevel: number;
  currentLevel: number;
  collectedKeyIndices: number[];
  checkpointDistanceMeters: number;
  completedLevels: number[];
  bestDistancePerLevel: Record<string, number>;
  storyRestarts: number;
  freeRideUnlocked: boolean;
  introSeen: boolean;
}

export interface SaveAccountData {
  version: number;
  totalGold: number;
  totalDiamonds: number;
  lifetimeGold: number;
  lifetimeDiamonds: number;
  lifetimeShards: number;
  lifetimeTreasures: number;
  totalExpeditions: number;
  totalDistanceMeters: number;
  bestDistanceMeters: number;
  bestScore: number;
  bestCombo: number;
  buildings: PlacedBuildingSave[];
  farmPlots: FarmPlotSave[];
  farmUpgrades: FarmUpgradesSave;
  upgrades: PlayerUpgradesSave;
  settings: PlayerSettingsSave;
  tutorialClears: TutorialClearsSave;
  story: StoryProgressSave;
  processedRunIds: string[];
  updatedAt: number;
}

export interface SaveStorageAdapter {
  getBackendLabel(): string;
  loadSync(): SaveAccountData;
  load(): Promise<SaveAccountData>;
  save(data: SaveAccountData): Promise<void>;
}

const VALID_CROPS = new Set<CropId>(['wheat', 'carrots', 'potatoes', 'pumpkins', 'corn']);

export function createDefaultFarmPlots(unlockedCount = 6): FarmPlotSave[] {
  const plots: FarmPlotSave[] = [];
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

export function createDefaultSaveData(): SaveAccountData {
  return {
    version: SAVE_SCHEMA_VERSION,
    totalGold: 60, // Starter coin purse so new explorers can try a crop or fence right away
    totalDiamonds: 0,
    lifetimeGold: 60,
    lifetimeDiamonds: 0,
    lifetimeShards: 0,
    lifetimeTreasures: 0,
    totalExpeditions: 0,
    totalDistanceMeters: 0,
    bestDistanceMeters: 0,
    bestScore: 0,
    bestCombo: 0,
    buildings: [],
    farmPlots: createDefaultFarmPlots(6),
    farmUpgrades: {
      sprinklerLevel: 0,
      fertilizerLevel: 1,
      unlockedPlots: 6,
    },
    upgrades: {
      cartLevel: 1,
      magnetLevel: 1,
      boostLevel: 1,
      waterBoatLevel: 1,
    },
    settings: {
      colorBlindAssist: false,
      soundEnabled: true,
      dailySpeedProfile: DEFAULT_DAILY_SPEED_PROFILE,
      autoEat: false,
    },
    tutorialClears: {
      JUMP: 0,
      DUCK: 0,
      STEER: 0,
    },
    story: {
      storySeed: createNewStorySeed(),
      highestUnlockedLevel: 1,
      currentLevel: 0,
      collectedKeyIndices: [],
      checkpointDistanceMeters: 0,
      completedLevels: [],
      bestDistancePerLevel: {},
      storyRestarts: 0,
      freeRideUnlocked: false,
      introSeen: false,
    },
    processedRunIds: [],
    updatedAt: Date.now(),
  };
}

function nonNegInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function clampedInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function finiteNum(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Validates and migrates any raw parsed save object cleanly without throwing on corrupt fields. */
export function sanitizeSaveData(raw: unknown): SaveAccountData {
  const base = createDefaultSaveData();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const unlockedPlots = clampedInt(
    (obj.farmUpgrades as Record<string, unknown> | undefined)?.unlockedPlots,
    6,
    16,
    6,
  );

  const buildingsRaw = Array.isArray(obj.buildings) ? obj.buildings : [];
  const buildings: PlacedBuildingSave[] = [];
  for (const item of buildingsRaw) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    if (typeof b.id !== 'string' || typeof b.catalogId !== 'string' || !b.id || !b.catalogId) continue;
    buildings.push({
      id: b.id.slice(0, 64),
      catalogId: b.catalogId.slice(0, 48),
      x: finiteNum(b.x, 0),
      y: finiteNum(b.y, 0),
      z: finiteNum(b.z, 0),
      rotation: finiteNum(b.rotation, 0),
      level: clampedInt(b.level, 1, 3, 1),
    });
  }

  const farmPlots = createDefaultFarmPlots(unlockedPlots);
  if (Array.isArray(obj.farmPlots)) {
    for (let i = 0; i < Math.min(16, obj.farmPlots.length); i++) {
      const pRaw = obj.farmPlots[i];
      if (!pRaw || typeof pRaw !== 'object') continue;
      const p = pRaw as Record<string, unknown>;
      const cropId = typeof p.cropId === 'string' && VALID_CROPS.has(p.cropId as CropId) ? (p.cropId as CropId) : null;
      const plantedAt = cropId && typeof p.plantedAt === 'number' && Number.isFinite(p.plantedAt) ? p.plantedAt : null;
      const wateredAt =
        plantedAt !== null && typeof p.wateredAt === 'number' && Number.isFinite(p.wateredAt) ? p.wateredAt : null;
      farmPlots[i] = {
        id: i,
        unlocked: i < unlockedPlots || p.unlocked === true,
        cropId: plantedAt !== null ? cropId : null,
        plantedAt,
        wateredAt,
      };
    }
  }

  const upgRaw = (obj.upgrades && typeof obj.upgrades === 'object' ? obj.upgrades : {}) as Record<string, unknown>;
  const farmUpgRaw = (obj.farmUpgrades && typeof obj.farmUpgrades === 'object'
    ? obj.farmUpgrades
    : {}) as Record<string, unknown>;
  const settingsRaw = (obj.settings && typeof obj.settings === 'object'
    ? obj.settings
    : {}) as Record<string, unknown>;
  const clearsRaw = (obj.tutorialClears && typeof obj.tutorialClears === 'object'
    ? obj.tutorialClears
    : {}) as Record<string, unknown>;
  const storyRaw = (obj.story && typeof obj.story === 'object'
    ? obj.story
    : {}) as Record<string, unknown>;

  const storyCurrentLevel = clampedInt(storyRaw.currentLevel, 0, STORY_LEVELS.length - 1, 0);
  const storyHighestUnlocked = clampedInt(
    storyRaw.highestUnlockedLevel,
    1,
    STORY_LEVELS.length - 1,
    1,
  );
  const checkpointBase = createStoryCheckpointState(
    storyCurrentLevel,
    Array.isArray(storyRaw.collectedKeyIndices)
      ? storyRaw.collectedKeyIndices.filter((x): x is number => typeof x === 'number')
      : [],
  );
  const storySpec = getStoryLevelSpec(storyCurrentLevel);
  const rawCpDist = finiteNum(storyRaw.checkpointDistanceMeters, checkpointBase.checkpointDistanceMeters);
  const checkpointDistanceMeters =
    checkpointBase.collectedKeyIndices.length > 0
      ? Math.max(checkpointBase.checkpointDistanceMeters, Math.min(storySpec.gateDistanceMeters, Math.max(0, Math.round(rawCpDist))))
      : 0;
  const completedLevels = Array.isArray(storyRaw.completedLevels)
    ? Array.from(
        new Set(
          storyRaw.completedLevels.filter(
            (x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < STORY_LEVELS.length,
          ),
        ),
      ).sort((a, b) => a - b)
    : [];
  const bestDistancePerLevel: Record<string, number> = {};
  if (storyRaw.bestDistancePerLevel && typeof storyRaw.bestDistancePerLevel === 'object') {
    for (const [k, v] of Object.entries(storyRaw.bestDistancePerLevel as Record<string, unknown>)) {
      const lvlNum = Number(k);
      if (Number.isInteger(lvlNum) && lvlNum >= 0 && lvlNum < STORY_LEVELS.length) {
        bestDistancePerLevel[String(lvlNum)] = nonNegInt(v, 0);
      }
    }
  }

  const processedRunIds = Array.isArray(obj.processedRunIds)
    ? obj.processedRunIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(-40)
    : [];

  return {
    version: SAVE_SCHEMA_VERSION,
    totalGold: nonNegInt(obj.totalGold, base.totalGold),
    totalDiamonds: nonNegInt(obj.totalDiamonds, base.totalDiamonds),
    lifetimeGold: nonNegInt(obj.lifetimeGold, base.lifetimeGold),
    lifetimeDiamonds: nonNegInt(obj.lifetimeDiamonds, base.lifetimeDiamonds),
    lifetimeShards: nonNegInt(obj.lifetimeShards, 0),
    lifetimeTreasures: nonNegInt(obj.lifetimeTreasures, 0),
    totalExpeditions: nonNegInt(obj.totalExpeditions, 0),
    totalDistanceMeters: nonNegInt(obj.totalDistanceMeters, 0),
    bestDistanceMeters: nonNegInt(obj.bestDistanceMeters, 0),
    bestScore: nonNegInt(obj.bestScore, 0),
    bestCombo: nonNegInt(obj.bestCombo, 0),
    buildings,
    farmPlots,
    farmUpgrades: {
      sprinklerLevel: clampedInt(farmUpgRaw.sprinklerLevel, 0, 3, 0),
      fertilizerLevel: clampedInt(farmUpgRaw.fertilizerLevel, 1, 4, 1),
      unlockedPlots,
    },
    upgrades: {
      cartLevel: clampedInt(upgRaw.cartLevel, 1, 5, 1),
      magnetLevel: clampedInt(upgRaw.magnetLevel, 1, 5, 1),
      boostLevel: clampedInt(upgRaw.boostLevel, 1, 5, 1),
      waterBoatLevel: clampedInt(upgRaw.waterBoatLevel, 1, 5, 1),
    },
    settings: {
      colorBlindAssist: settingsRaw.colorBlindAssist === true,
      soundEnabled: settingsRaw.soundEnabled !== false,
      dailySpeedProfile: isValidDailySpeedProfileId(settingsRaw.dailySpeedProfile)
        ? settingsRaw.dailySpeedProfile
        : DEFAULT_DAILY_SPEED_PROFILE,
      autoEat: settingsRaw.autoEat === true,
    },
    tutorialClears: {
      JUMP: clampedInt(clearsRaw.JUMP, 0, 999, 0),
      DUCK: clampedInt(clearsRaw.DUCK, 0, 999, 0),
      STEER: clampedInt(clearsRaw.STEER, 0, 999, 0),
    },
    story: {
      storySeed:
        typeof storyRaw.storySeed === 'string' && storyRaw.storySeed.trim().length > 0
          ? storyRaw.storySeed.slice(0, 80)
          : base.story.storySeed,
      highestUnlockedLevel: storyHighestUnlocked,
      currentLevel: storyCurrentLevel,
      collectedKeyIndices: checkpointBase.collectedKeyIndices,
      checkpointDistanceMeters,
      completedLevels,
      bestDistancePerLevel,
      storyRestarts: nonNegInt(storyRaw.storyRestarts, 0),
      freeRideUnlocked: storyRaw.freeRideUnlocked === true,
      introSeen: storyRaw.introSeen === true,
    },
    processedRunIds,
    updatedAt: finiteNum(obj.updatedAt, Date.now()),
  };
}

/**
 * Browser persistence adapter backed by IndexedDB with synchronous localStorage fallback/mirror.
 * Designed behind SaveStorageAdapter so future Reddit Devvit user-data sync can swap cleanly.
 */
export class BrowserPersistenceAdapter implements SaveStorageAdapter {
  public getBackendLabel(): string {
    return 'Browser IndexedDB (Local Profile · Ready for Future Account Sync)';
  }

  private getLocalStorage(): Storage | null {
    try {
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
      const g = globalThis as unknown as { localStorage?: Storage };
      return g.localStorage ?? null;
    } catch {
      return null;
    }
  }

  public loadSync(): SaveAccountData {
    const ls = this.getLocalStorage();
    if (!ls) {
      return createDefaultSaveData();
    }
    try {
      const raw = ls.getItem(LS_KEY);
      if (!raw) return createDefaultSaveData();
      return sanitizeSaveData(JSON.parse(raw));
    } catch {
      return createDefaultSaveData();
    }
  }

  public async load(): Promise<SaveAccountData> {
    const lsData = this.loadSync();
    if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
      return lsData;
    }
    try {
      const idbRaw = await this.readFromIdb();
      if (!idbRaw) {
        // Seed IndexedDB from localStorage if available
        await this.writeToIdb(lsData);
        return lsData;
      }
      const idbData = sanitizeSaveData(idbRaw);
      // Prefer whichever copy has newer updatedAt or richer progress
      if (lsData.updatedAt > idbData.updatedAt && lsData.totalExpeditions >= idbData.totalExpeditions) {
        await this.writeToIdb(lsData);
        return lsData;
      }
      this.writeLocalStorageMirror(idbData);
      return idbData;
    } catch {
      return lsData;
    }
  }

  public async save(data: SaveAccountData): Promise<void> {
    const clean = sanitizeSaveData({ ...data, updatedAt: Date.now() });
    this.writeLocalStorageMirror(clean);
    if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
      return;
    }
    try {
      await this.writeToIdb(clean);
    } catch {
      // localStorage mirror already holds latest state
    }
  }

  private writeLocalStorageMirror(data: SaveAccountData): void {
    try {
      const ls = this.getLocalStorage();
      if (ls) {
        ls.setItem(LS_KEY, JSON.stringify(data));
      }
    } catch {
      // Ignore quota/private-mode storage exceptions
    }
  }

  private openIdb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open error'));
    });
  }

  private async readFromIdb(): Promise<unknown> {
    const db = await this.openIdb();
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const getReq = store.get(IDB_KEY);
        getReq.onsuccess = () => {
          db.close();
          resolve(getReq.result);
        };
        getReq.onerror = () => {
          db.close();
          reject(getReq.error ?? new Error('IndexedDB read error'));
        };
      } catch (err) {
        db.close();
        reject(err);
      }
    });
  }

  private async writeToIdb(data: SaveAccountData): Promise<void> {
    const db = await this.openIdb();
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.put(data, IDB_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB write error'));
        };
      } catch (err) {
        db.close();
        reject(err);
      }
    });
  }
}

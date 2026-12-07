import {
  BUILDING_CATALOG,
  BuildingDefinition,
  CropId,
  UPGRADE_CATALOG,
  UpgradeKey,
  computeCropProgress,
  getBuildingDefinition,
  getBuildingUpgradeCost,
  getCropDefinition,
  getUpgradeCost,
} from './economy';
import {
  BrowserPersistenceAdapter,
  PlacedBuildingSave,
  PlayerSettingsSave,
  SaveAccountData,
  SaveStorageAdapter,
  sanitizeSaveData,
} from './storage';
import type { HazardAction } from './hazardLanguage';
import {
  STORY_LEVELS,
  StoryLevelSpec,
  createNewStorySeed,
  deriveStoryLevelSeed,
  getStoryLevelSpec,
} from '../../shared/story/levels';
import {
  createStoryCheckpointState,
  getCheckpointResumeDistance,
  recordKeyCheckpoint,
} from '../../shared/story/keys';
import type {
  StoryKeyPickupClaim,
  StoryProgressState,
  StoryRunOutcome,
  StoryRunReport,
} from '../../shared/story/validate';

export type RunMode = 'daily' | 'story' | 'free';

export interface StoryLevelCompletionSummary {
  level: number;
  levelName: string;
  elapsedSec: number;
  keysCollected: number;
  keysRequired: number;
  goldCollected: number;
  diamondsCollected: number;
  distanceMeters: number;
  bestDistanceForLevel: number;
  nextLevel: number | null;
  freeRideUnlocked: boolean;
  report: StoryRunReport;
}

export type ExpeditionState =
  | 'home'
  | 'boarded'
  | 'riding'
  | 'paused'
  | 'crashing'
  | 'results'
  | 'exploring'
  | 'build'
  | 'farm'
  | 'cutscene';

export type ResourceKind = 'orange' | 'emerald' | 'blue';
export type RideCollectibleKind = 'gold' | 'diamond' | 'shard' | 'treasure';

export interface ExpeditionInventory {
  orange: number;
  emerald: number;
  blue: number;
  depositsMined: number;
}

export interface RideRunStats {
  runId: string;
  distanceMeters: number;
  gold: number;
  diamonds: number;
  shards: number;
  treasures: number;
  combo: number;
  maxCombo: number;
  comboTimer: number;
  boostCharge: number;
  boostActive: boolean;
  score: number;
  nearMisses: number;
  waterSectionsCleared: number;
  endReason: 'collision' | 'manual' | 'none';
  hitObstacleLabel: string;
}

export interface PersistentStorage extends ExpeditionInventory {
  gold: number;
  diamonds: number;
  shards: number;
  treasures: number;
  bestScore: number;
  bestCombo: number;
}

export interface CollectResult {
  multiplier: number;
  goldDelta: number;
  diamondDelta: number;
  shardDelta: number;
  treasureDelta: number;
  scoreDelta: number;
  milestone: boolean;
}

export interface ExpeditionSummary {
  runId: string;
  endReason: 'collision' | 'manual';
  hitObstacleLabel: string;
  distanceMeters: number;
  goldCollected: number;
  diamondsCollected: number;
  shardsCollected: number;
  treasuresCollected: number;
  maxCombo: number;
  waterSectionsCleared: number;
  score: number;
  permanentGoldAfter: number;
  permanentDiamondsAfter: number;
}

let runCounter = 0;
function makeRunId(): string {
  runCounter += 1;
  return `run_${Date.now()}_${runCounter}_${Math.floor(Math.random() * 1e6)}`;
}

/** Owns expedition state, permanent economy ledger, farm timestamps, and building purchases. */
export class ExpeditionController {
  public state: ExpeditionState = 'home';
  public progress = 0;
  public stationIndex = 0;
  public readonly stationProgress: number[] = [];
  public readonly inventory: ExpeditionInventory = { orange: 0, emerald: 0, blue: 0, depositsMined: 0 };

  private readonly storageAdapter: SaveStorageAdapter;
  public account: SaveAccountData;

  public readonly runStats: RideRunStats = {
    runId: makeRunId(),
    distanceMeters: 0,
    gold: 0,
    diamonds: 0,
    shards: 0,
    treasures: 0,
    combo: 0,
    maxCombo: 0,
    comboTimer: 0,
    boostCharge: 70,
    boostActive: false,
    score: 0,
    nearMisses: 0,
    waterSectionsCleared: 0,
    endReason: 'none',
    hitObstacleLabel: '',
  };

  public coins = 0;
  public runMode: RunMode = 'daily';
  public activeStoryLevel = 0;
  private runStartedAtMs = Date.now();
  private storyLegStartDistanceMeters = 0;
  private storyLegPriorKeyIndices: number[] = [];
  private storyLegPickups: StoryKeyPickupClaim[] = [];
  private lastSummary: ExpeditionSummary | null = null;
  private onAccountChanged: ((account: SaveAccountData) => void) | null = null;

  constructor(adapter: SaveStorageAdapter = new BrowserPersistenceAdapter()) {
    this.storageAdapter = adapter;
    this.account = this.storageAdapter.loadSync();
  }

  public async hydrateAccount(): Promise<SaveAccountData> {
    const loaded = await this.storageAdapter.load();
    // Preserve any coins earned during initial synchronous boot if higher
    if (loaded.updatedAt >= this.account.updatedAt || loaded.totalExpeditions >= this.account.totalExpeditions) {
      this.account = loaded;
    }
    this.onAccountChanged?.(this.account);
    return this.account;
  }

  public mergeCloudAccount(raw: unknown): SaveAccountData {
    const cloud = sanitizeSaveData(raw);
    if (
      cloud.updatedAt > this.account.updatedAt ||
      cloud.totalExpeditions > this.account.totalExpeditions ||
      cloud.buildings.length > this.account.buildings.length
    ) {
      this.account = cloud;
      void this.storageAdapter.save(this.account);
      this.onAccountChanged?.(this.account);
    }
    return this.account;
  }

  public setOnAccountChanged(cb: ((account: SaveAccountData) => void) | null): void {
    this.onAccountChanged = cb;
  }

  public getBackendLabel(): string {
    return this.storageAdapter.getBackendLabel();
  }

  private persist(): void {
    this.account.updatedAt = Date.now();
    this.onAccountChanged?.(this.account);
    void this.storageAdapter.save(this.account);
  }

  public async flushSave(): Promise<void> {
    this.account.updatedAt = Date.now();
    await this.storageAdapter.save(this.account);
  }

  /** Compatibility view for legacy panels. */
  public get storage(): PersistentStorage {
    return {
      orange: 0,
      emerald: 0,
      blue: 0,
      depositsMined: 0,
      gold: this.account.totalGold,
      diamonds: this.account.totalDiamonds,
      shards: this.account.lifetimeShards,
      treasures: this.account.lifetimeTreasures,
      bestScore: this.account.bestScore,
      bestCombo: this.account.bestCombo,
    };
  }

  public resetRunStats(): void {
    const boostBonus = (this.account.upgrades.boostLevel - 1) * 7.5;
    this.runStats.runId = makeRunId();
    this.runStats.distanceMeters = 0;
    this.runStats.gold = 0;
    this.runStats.diamonds = 0;
    this.runStats.shards = 0;
    this.runStats.treasures = 0;
    this.runStats.combo = 0;
    this.runStats.maxCombo = 0;
    this.runStats.comboTimer = 0;
    this.runStats.boostCharge = Math.min(100, 70 + boostBonus);
    this.runStats.boostActive = false;
    this.runStats.score = 0;
    this.runStats.nearMisses = 0;
    this.runStats.waterSectionsCleared = 0;
    this.runStats.endReason = 'none';
    this.runStats.hitObstacleLabel = '';
    this.lastSummary = null;
  }

  public getHouseGoldMultiplier(): number {
    let bonus = 1 + (this.account.upgrades.cartLevel - 1) * 0.12;
    for (const b of this.account.buildings) {
      const levelMult = 1 + (b.level - 1) * 0.35;
      if (b.catalogId === 'wooden-house') bonus += 0.05 * levelMult;
      else if (b.catalogId === 'stone-house') bonus += 0.06 * levelMult;
      else if (b.catalogId === 'mining-mansion') bonus += 0.15 * levelMult;
      else if (b.catalogId === 'smelting-forge') bonus += 0.1 * levelMult;
    }
    return Math.min(2.6, bonus);
  }

  public getWatermillCount(): number {
    let count = 0;
    for (const b of this.account.buildings) {
      if (b.catalogId === 'watermill') count += b.level;
    }
    return count;
  }

  public getGreenhouseBonus(): number {
    let bonus = 1;
    for (const b of this.account.buildings) {
      if (b.catalogId === 'greenhouse') bonus += 0.15 * b.level;
    }
    return Math.min(1.8, bonus);
  }

  public startNewExpedition(mode: 'daily' | 'free' = 'daily'): boolean {
    if (this.state === 'riding' || this.state === 'paused' || this.state === 'crashing') {
      return false;
    }
    this.runMode = mode;
    this.progress = 0;
    this.stationIndex = 0;
    this.resetRunStats();
    this.runStartedAtMs = Date.now();
    this.state = 'riding';
    return true;
  }

  public startStoryExpedition(
    level: number,
    resumeFromCheckpoint = false,
  ): {
    ok: boolean;
    levelSpec: StoryLevelSpec;
    storySeed: string;
    resumeDistanceMeters: number;
    collectedKeyIndices: number[];
  } {
    const clampedLevel = Math.max(0, Math.min(STORY_LEVELS.length - 1, Math.floor(level)));
    const spec = getStoryLevelSpec(clampedLevel);
    if (this.state === 'riding' || this.state === 'paused' || this.state === 'crashing') {
      return {
        ok: false,
        levelSpec: spec,
        storySeed: this.account.story.storySeed,
        resumeDistanceMeters: 0,
        collectedKeyIndices: [...this.account.story.collectedKeyIndices],
      };
    }

    if (!this.account.story.storySeed) {
      this.account.story.storySeed = createNewStorySeed();
    }

    const switchingLevels = this.account.story.currentLevel !== clampedLevel;
    if (switchingLevels || !resumeFromCheckpoint) {
      this.account.story.currentLevel = clampedLevel;
      this.account.story.collectedKeyIndices = [];
      this.account.story.checkpointDistanceMeters = 0;
      this.persist();
    }

    const cpState = createStoryCheckpointState(clampedLevel, this.account.story.collectedKeyIndices);
    const resumeDistanceMeters = resumeFromCheckpoint ? getCheckpointResumeDistance(cpState) : 0;

    this.runMode = 'story';
    this.activeStoryLevel = clampedLevel;
    this.progress = 0;
    this.stationIndex = 0;
    this.resetRunStats();
    this.runStats.distanceMeters = resumeDistanceMeters;
    this.runStartedAtMs = Date.now();
    this.storyLegStartDistanceMeters = resumeDistanceMeters;
    this.storyLegPriorKeyIndices = [...cpState.collectedKeyIndices];
    this.storyLegPickups = [];
    this.state = 'riding';

    return {
      ok: true,
      levelSpec: spec,
      storySeed: this.account.story.storySeed,
      resumeDistanceMeters,
      collectedKeyIndices: [...cpState.collectedKeyIndices],
    };
  }

  public reconcileServerStoryProgress(
    server: StoryProgressState,
    hasServerProgress: boolean,
  ): { reconciled: boolean; disagreed: boolean } {
    if (!hasServerProgress) {
      return { reconciled: false, disagreed: false };
    }
    const local = this.account.story;
    const sameNumberList = (a: readonly number[], b: readonly number[]): boolean =>
      a.length === b.length && a.every((v, idx) => v === b[idx]);

    const disagreed =
      local.storySeed !== server.storySeed ||
      local.highestUnlockedLevel !== server.highestUnlockedLevel ||
      local.currentLevel !== server.currentLevel ||
      !sameNumberList(local.collectedKeyIndices, server.collectedKeyIndices) ||
      !sameNumberList(local.completedLevels, server.completedLevels) ||
      local.freeRideUnlocked !== server.freeRideUnlocked;

    const mergedBest: Record<string, number> = { ...local.bestDistancePerLevel };
    for (const [k, v] of Object.entries(server.bestDistancePerLevel)) {
      mergedBest[k] = Math.max(mergedBest[k] ?? 0, v);
    }

    this.account.story = {
      ...local,
      storySeed: server.storySeed,
      highestUnlockedLevel: server.highestUnlockedLevel,
      currentLevel: server.currentLevel,
      collectedKeyIndices: [...server.collectedKeyIndices],
      checkpointDistanceMeters: server.checkpointDistanceMeters,
      completedLevels: [...server.completedLevels],
      bestDistancePerLevel: mergedBest,
      storyRestarts: Math.max(local.storyRestarts, server.storyRestarts),
      freeRideUnlocked: server.freeRideUnlocked,
    };
    this.persist();
    return { reconciled: true, disagreed };
  }

  private buildCurrentStoryLegReport(
    outcome: StoryRunOutcome,
    finalDistanceOverride?: number,
  ): StoryRunReport {
    const level = this.activeStoryLevel;
    const storySeed = this.account.story.storySeed;
    const finalDist = Math.max(
      this.storyLegStartDistanceMeters,
      finalDistanceOverride ?? Math.round(this.runStats.distanceMeters),
    );
    return {
      runId: this.runStats.runId,
      level,
      storySeed,
      levelSeed: deriveStoryLevelSeed(storySeed, level),
      startDistanceMeters: this.storyLegStartDistanceMeters,
      priorKeyIndices: [...this.storyLegPriorKeyIndices],
      pickups: this.storyLegPickups.map((p) => ({ ...p })),
      finalDistanceMeters: finalDist,
      elapsedSec: Number(this.getRunElapsedSec().toFixed(2)),
      outcome,
    };
  }

  public shouldPlayStoryIntro(): boolean {
    return !this.account.story.introSeen;
  }

  public markStoryIntroSeen(): void {
    if (!this.account.story.introSeen) {
      this.account.story.introSeen = true;
      this.persist();
    }
  }

  public collectStoryKey(
    keyIndex: number,
    worldDist: number,
  ): { isNew: boolean; totalCollected: number; totalRequired: number; checkpointDistanceMeters: number } {
    const spec = getStoryLevelSpec(this.activeStoryLevel);
    const current = createStoryCheckpointState(this.activeStoryLevel, this.account.story.collectedKeyIndices);
    const { next, isNew } = recordKeyCheckpoint(current, keyIndex, worldDist);
    if (isNew) {
      this.account.story.currentLevel = this.activeStoryLevel;
      this.account.story.collectedKeyIndices = [...next.collectedKeyIndices];
      this.account.story.checkpointDistanceMeters = next.checkpointDistanceMeters;
      this.storyLegPickups.push({
        keyIndex,
        distanceMeters: Math.round(worldDist * 100) / 100,
        elapsedSec: Number(this.getRunElapsedSec().toFixed(2)),
      });
      this.runStats.score += 250;
      this.runStats.boostCharge = Math.min(100, this.runStats.boostCharge + 35);
      this.persist();
    }
    return {
      isNew,
      totalCollected: next.collectedKeyIndices.length,
      totalRequired: spec.keysRequired,
      checkpointDistanceMeters: next.checkpointDistanceMeters,
    };
  }

  public getStoryCheckpointResumeDistance(): number {
    const cp = createStoryCheckpointState(this.activeStoryLevel, this.account.story.collectedKeyIndices);
    return getCheckpointResumeDistance(cp);
  }

  public finalizeStoryCheckpointCrash(outcome: 'crash' | 'abort' = 'crash'): {
    resumeDistanceMeters: number;
    collectedKeyIndices: number[];
    hitObstacleLabel: string;
    report: StoryRunReport;
  } {
    const report = this.buildCurrentStoryLegReport(outcome);
    const distRounded = Math.round(this.runStats.distanceMeters);
    const key = String(this.activeStoryLevel);
    const prevBest = this.account.story.bestDistancePerLevel[key] ?? 0;
    if (distRounded > prevBest) {
      this.account.story.bestDistancePerLevel[key] = distRounded;
    }

    // Coins & diamonds collected on this leg are kept safely without throwing away Story Keys!
    this.account.totalGold += this.runStats.gold;
    this.account.totalDiamonds += this.runStats.diamonds;
    this.account.lifetimeGold += this.runStats.gold;
    this.account.lifetimeDiamonds += this.runStats.diamonds;
    this.account.lifetimeShards += this.runStats.shards;
    this.account.lifetimeTreasures += this.runStats.treasures;
    this.coins = this.account.totalGold;

    const cpState = createStoryCheckpointState(this.activeStoryLevel, this.account.story.collectedKeyIndices);
    const resumeDistanceMeters = getCheckpointResumeDistance(cpState);
    this.account.story.checkpointDistanceMeters = resumeDistanceMeters;
    this.persist();

    const hitObstacleLabel = this.runStats.hitObstacleLabel;
    this.resetRunStats();
    this.runStats.distanceMeters = resumeDistanceMeters;
    this.runStartedAtMs = Date.now();
    this.storyLegStartDistanceMeters = resumeDistanceMeters;
    this.storyLegPriorKeyIndices = [...cpState.collectedKeyIndices];
    this.storyLegPickups = [];
    this.state = 'riding';

    return {
      resumeDistanceMeters,
      collectedKeyIndices: [...cpState.collectedKeyIndices],
      hitObstacleLabel,
      report,
    };
  }

  public completeStoryLevelRun(): StoryLevelCompletionSummary {
    const spec = getStoryLevelSpec(this.activeStoryLevel);
    const elapsedSec = Math.max(1, Math.round(this.getRunElapsedSec()));
    const keysCollected = this.account.story.collectedKeyIndices.length;

    const distPreSettle = Math.max(spec.gateDistanceMeters, Math.round(this.runStats.distanceMeters));
    const report = this.buildCurrentStoryLegReport('gate', distPreSettle);

    const summary = this.settleCurrentRun('manual');
    const distFinal = Math.max(spec.gateDistanceMeters, summary.distanceMeters);
    const lvlKey = String(spec.level);
    const prevBest = this.account.story.bestDistancePerLevel[lvlKey] ?? 0;
    const bestDistanceForLevel = Math.max(prevBest, distFinal);
    this.account.story.bestDistancePerLevel[lvlKey] = bestDistanceForLevel;

    if (!this.account.story.completedLevels.includes(spec.level)) {
      this.account.story.completedLevels = [...this.account.story.completedLevels, spec.level].sort((a, b) => a - b);
    }

    const nextLevel = spec.level + 1 < STORY_LEVELS.length ? spec.level + 1 : null;
    if (nextLevel !== null) {
      this.account.story.highestUnlockedLevel = Math.max(this.account.story.highestUnlockedLevel, nextLevel);
      this.account.story.currentLevel = nextLevel;
    } else {
      this.account.story.freeRideUnlocked = true;
    }
    this.account.story.collectedKeyIndices = [];
    this.account.story.checkpointDistanceMeters = 0;
    this.storyLegStartDistanceMeters = 0;
    this.storyLegPriorKeyIndices = [];
    this.storyLegPickups = [];
    this.persist();
    this.state = 'results';

    return {
      level: spec.level,
      levelName: spec.name,
      elapsedSec,
      keysCollected,
      keysRequired: spec.keysRequired,
      goldCollected: summary.goldCollected,
      diamondsCollected: summary.diamondsCollected,
      distanceMeters: distFinal,
      bestDistanceForLevel,
      nextLevel,
      freeRideUnlocked: this.account.story.freeRideUnlocked,
      report,
    };
  }

  public getRunElapsedSec(): number {
    return Math.max(1, (Date.now() - this.runStartedAtMs) / 1000);
  }

  public board(): boolean {
    if (this.state !== 'home' && this.state !== 'exploring' && this.state !== 'build' && this.state !== 'farm') {
      return false;
    }
    this.state = 'boarded';
    return true;
  }

  public start(): boolean {
    if (this.state !== 'boarded') return false;
    this.progress = 0;
    this.resetRunStats();
    this.state = 'riding';
    return true;
  }

  public pauseRide(): boolean {
    if (this.state !== 'riding') return false;
    this.state = 'paused';
    return true;
  }

  public resumeRide(): boolean {
    if (this.state !== 'paused') return false;
    this.state = 'riding';
    return true;
  }

  public beginCrash(obstacleLabel: string): boolean {
    if (this.state !== 'riding') return false;
    this.runStats.boostActive = false;
    this.runStats.endReason = 'collision';
    this.runStats.hitObstacleLabel = obstacleLabel;
    this.state = 'crashing';
    return true;
  }

  public finalizeCollisionToResults(): ExpeditionSummary {
    const summary = this.settleCurrentRun('collision');
    this.state = 'results';
    return summary;
  }

  public exitRideAndReturnHome(): ExpeditionSummary {
    if (this.state === 'results' && this.lastSummary) {
      return this.lastSummary;
    }
    const summary = this.settleCurrentRun('manual');
    this.state = 'results';
    return summary;
  }

  public advanceDistance(meters: number): void {
    if (this.state !== 'riding') return;
    const d = Math.max(0, meters);
    this.runStats.distanceMeters += d;
    this.runStats.score += Math.floor(d * 1.4);
  }

  public advance(distanceFraction: number): 'station' | 'arrived' | null {
    if (this.state !== 'riding') return null;
    this.progress = (this.progress + Math.max(0, distanceFraction)) % 1;
    return null;
  }

  public exit(): boolean {
    if (this.state !== 'riding' && this.state !== 'paused' && this.state !== 'boarded') {
      return false;
    }
    this.runStats.boostActive = false;
    if (this.state === 'boarded') {
      this.state = 'home';
      this.resetRunStats();
      return true;
    }
    this.settleCurrentRun('manual');
    this.state = 'results';
    return true;
  }

  public completeReturnToHome(): void {
    this.resetRunStats();
    this.progress = 0;
    this.stationIndex = 0;
    this.state = 'home';
  }

  public enterMode(mode: 'home' | 'build' | 'farm'): boolean {
    if (
      this.state === 'riding' ||
      this.state === 'paused' ||
      this.state === 'crashing' ||
      this.state === 'results' ||
      this.state === 'cutscene'
    ) {
      return false;
    }
    this.state = mode;
    return true;
  }

  public get comboMultiplier(): number {
    return 1 + Math.min(5, Math.floor(this.runStats.combo / 5));
  }

  public collectRideItem(kind: RideCollectibleKind, inWater = false): CollectResult {
    const prevMultiplier = this.comboMultiplier;
    this.runStats.combo += 1;
    if (this.runStats.combo > this.runStats.maxCombo) {
      this.runStats.maxCombo = this.runStats.combo;
    }
    this.runStats.comboTimer = 4.5;
    const multiplier = this.comboMultiplier;
    const milestone = multiplier > prevMultiplier && multiplier >= 2;

    const houseMult = this.getHouseGoldMultiplier();
    const waterMult = inWater ? 1 + (this.account.upgrades.waterBoatLevel - 1) * 0.15 : 1;

    let goldDelta = 0;
    let diamondDelta = 0;
    let shardDelta = 0;
    let treasureDelta = 0;
    let baseScore = 0;
    let boostGain = 0;

    switch (kind) {
      case 'gold':
        goldDelta = Math.max(1, Math.round(1 * multiplier * houseMult));
        baseScore = 12;
        boostGain = 4.5;
        break;
      case 'diamond':
        diamondDelta = 1;
        goldDelta = Math.max(2, Math.round(2 * multiplier * houseMult));
        baseScore = 70;
        boostGain = 14;
        break;
      case 'shard':
        shardDelta = 1;
        goldDelta = Math.max(3, Math.round(4 * multiplier * houseMult));
        baseScore = 100;
        boostGain = 18;
        break;
      case 'treasure':
        treasureDelta = 1;
        goldDelta = Math.max(8, Math.round(10 * multiplier * houseMult));
        diamondDelta = 1;
        baseScore = 220;
        boostGain = 32;
        break;
    }

    const scoreDelta = Math.round(baseScore * multiplier * waterMult);
    this.runStats.gold += goldDelta;
    this.runStats.diamonds += diamondDelta;
    this.runStats.shards += shardDelta;
    this.runStats.treasures += treasureDelta;
    this.runStats.score += scoreDelta;
    this.runStats.boostCharge = Math.min(100, this.runStats.boostCharge + boostGain);

    return {
      multiplier,
      goldDelta,
      diamondDelta,
      shardDelta,
      treasureDelta,
      scoreDelta,
      milestone,
    };
  }

  public registerMiss(optional = false): void {
    if (optional) return;
    this.runStats.combo = 0;
    this.runStats.comboTimer = 0;
  }

  public registerNearMiss(): number {
    this.runStats.nearMisses += 1;
    const bonus = 30 * this.comboMultiplier;
    this.runStats.score += bonus;
    this.runStats.boostCharge = Math.min(100, this.runStats.boostCharge + 10);
    return bonus;
  }

  public registerWaterSectionCleared(): void {
    this.runStats.waterSectionsCleared += 1;
    this.runStats.score += 120 * (1 + (this.account.upgrades.waterBoatLevel - 1) * 0.25);
  }

  public collect(resource: ResourceKind): void {
    this.inventory[resource] += 1;
    this.inventory.depositsMined += 1;
    const bonusGold = resource === 'emerald' ? 12 : resource === 'blue' ? 8 : 6;
    this.account.totalGold += bonusGold;
    this.account.lifetimeGold += bonusGold;
    if (resource === 'emerald') {
      this.account.totalDiamonds += 1;
      this.account.lifetimeDiamonds += 1;
    }
    this.persist();
  }

  public updateRideTimers(dt: number, wantsBoost: boolean): boolean {
    if (this.state !== 'riding') {
      this.runStats.boostActive = false;
      return false;
    }
    if (this.runStats.combo > 0) {
      this.runStats.comboTimer -= dt;
      if (this.runStats.comboTimer <= 0) {
        this.runStats.combo = 0;
        this.runStats.comboTimer = 0;
      }
    }
    const drainRate = Math.max(14, 24 - (this.account.upgrades.boostLevel - 1) * 2.2);
    const hasGenerator = this.account.buildings.some((b) => b.catalogId === 'crystal-generator');
    const rechargeRate = (3.8 + (this.account.upgrades.boostLevel - 1) * 0.9) * (hasGenerator ? 1.15 : 1);

    if (wantsBoost && this.runStats.boostCharge > (this.runStats.boostActive ? 1 : 12)) {
      this.runStats.boostActive = true;
      this.runStats.boostCharge = Math.max(0, this.runStats.boostCharge - dt * drainRate);
      if (this.runStats.boostCharge <= 0.5) {
        this.runStats.boostActive = false;
      }
    } else {
      this.runStats.boostActive = false;
      this.runStats.boostCharge = Math.min(100, this.runStats.boostCharge + dt * rechargeRate);
    }
    return this.runStats.boostActive;
  }

  /**
   * Idempotently credits run rewards into permanent account balances using runId deduplication.
   * Never subtracts or resets pre-existing permanent balances.
   */
  public settleCurrentRun(reason: 'collision' | 'manual'): ExpeditionSummary {
    if (this.lastSummary && this.lastSummary.runId === this.runStats.runId) {
      return this.lastSummary;
    }
    this.runStats.endReason = reason;
    const alreadyProcessed = this.account.processedRunIds.includes(this.runStats.runId);
    const distRounded = Math.round(this.runStats.distanceMeters);

    if (!alreadyProcessed) {
      this.account.totalGold += this.runStats.gold;
      this.account.totalDiamonds += this.runStats.diamonds;
      this.account.lifetimeGold += this.runStats.gold;
      this.account.lifetimeDiamonds += this.runStats.diamonds;
      this.account.lifetimeShards += this.runStats.shards;
      this.account.lifetimeTreasures += this.runStats.treasures;
      this.account.totalExpeditions += 1;
      this.account.totalDistanceMeters += distRounded;
      if (distRounded > this.account.bestDistanceMeters) {
        this.account.bestDistanceMeters = distRounded;
      }
      if (this.runStats.score > this.account.bestScore) {
        this.account.bestScore = this.runStats.score;
      }
      if (this.runStats.maxCombo > this.account.bestCombo) {
        this.account.bestCombo = this.runStats.maxCombo;
      }
      this.account.processedRunIds = [...this.account.processedRunIds.slice(-39), this.runStats.runId];
      this.coins = this.account.totalGold;
      this.persist();
    }

    this.lastSummary = {
      runId: this.runStats.runId,
      endReason: reason,
      hitObstacleLabel: this.runStats.hitObstacleLabel,
      distanceMeters: distRounded,
      goldCollected: this.runStats.gold,
      diamondsCollected: this.runStats.diamonds,
      shardsCollected: this.runStats.shards,
      treasuresCollected: this.runStats.treasures,
      maxCombo: this.runStats.maxCombo,
      waterSectionsCleared: this.runStats.waterSectionsCleared,
      score: this.runStats.score,
      permanentGoldAfter: this.account.totalGold,
      permanentDiamondsAfter: this.account.totalDiamonds,
    };
    return this.lastSummary;
  }

  public canAfford(gold: number, diamonds: number): boolean {
    return this.account.totalGold >= gold && this.account.totalDiamonds >= diamonds;
  }

  // ── Building Purchases, Repositioning & Upgrades ─────────────────────────
  public purchaseAndPlaceBuilding(
    catalogId: string,
    x: number,
    y: number,
    z: number,
    rotation: number,
  ): { ok: boolean; reason?: string; building?: PlacedBuildingSave } {
    const def: BuildingDefinition | undefined = getBuildingDefinition(catalogId);
    if (!def) return { ok: false, reason: 'Unknown structure.' };
    if (!this.canAfford(def.goldCost, def.diamondCost)) {
      return {
        ok: false,
        reason: `Need ${def.goldCost} Gold${def.diamondCost > 0 ? ` and ${def.diamondCost} Diamonds` : ''}.`,
      };
    }

    this.account.totalGold -= def.goldCost;
    this.account.totalDiamonds -= def.diamondCost;

    const placed: PlacedBuildingSave = {
      id: `bld_${Date.now()}_${Math.floor(Math.random() * 1e5)}`,
      catalogId: def.id,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(z * 100) / 100,
      rotation,
      level: 1,
    };
    this.account.buildings.push(placed);
    this.persist();
    return { ok: true, building: placed };
  }

  public moveBuilding(buildingId: string, x: number, y: number, z: number, rotation: number): boolean {
    const target = this.account.buildings.find((b) => b.id === buildingId);
    if (!target) return false;
    target.x = Math.round(x * 100) / 100;
    target.y = Math.round(y * 100) / 100;
    target.z = Math.round(z * 100) / 100;
    target.rotation = rotation;
    this.persist();
    return true;
  }

  public upgradeBuilding(buildingId: string): { ok: boolean; reason?: string; building?: PlacedBuildingSave } {
    const target = this.account.buildings.find((b) => b.id === buildingId);
    if (!target) return { ok: false, reason: 'Building not found.' };
    if (target.level >= 3) return { ok: false, reason: 'Already at max level (Lv 3).' };
    const def = getBuildingDefinition(target.catalogId);
    if (!def) return { ok: false, reason: 'Unknown building type.' };

    const cost = getBuildingUpgradeCost(def, target.level);
    if (!this.canAfford(cost.gold, cost.diamonds)) {
      return {
        ok: false,
        reason: `Need ${cost.gold} Gold${cost.diamonds > 0 ? ` & ${cost.diamonds} Diamonds` : ''}.`,
      };
    }

    this.account.totalGold -= cost.gold;
    this.account.totalDiamonds -= cost.diamonds;
    target.level += 1;
    this.persist();
    return { ok: true, building: target };
  }

  // ── Permanent Equipment Upgrades ─────────────────────────────────────────
  public purchaseUpgrade(key: UpgradeKey): { ok: boolean; reason?: string; newLevel?: number } {
    const def = UPGRADE_CATALOG.find((u) => u.key === key);
    if (!def) return { ok: false, reason: 'Unknown upgrade.' };
    const current = this.account.upgrades[key];
    if (current >= def.maxLevel) return { ok: false, reason: 'Already maxed out!' };

    const cost = getUpgradeCost(def, current);
    if (!this.canAfford(cost.gold, cost.diamonds)) {
      return {
        ok: false,
        reason: `Need ${cost.gold} Gold & ${cost.diamonds} Diamonds.`,
      };
    }
    this.account.totalGold -= cost.gold;
    this.account.totalDiamonds -= cost.diamonds;
    this.account.upgrades[key] = current + 1;
    this.persist();
    return { ok: true, newLevel: this.account.upgrades[key] };
  }

  // ── Farming Economy & Timestamp-Based Growth ─────────────────────────────
  public plantCrop(plotId: number, cropId: CropId, nowMs = Date.now()): { ok: boolean; reason?: string } {
    const plot = this.account.farmPlots[plotId];
    if (!plot || !plot.unlocked) return { ok: false, reason: 'Plot locked.' };
    if (plot.cropId !== null) return { ok: false, reason: 'Plot already has a crop.' };

    const crop = getCropDefinition(cropId);
    if (!this.canAfford(crop.seedGoldCost, 0)) {
      return { ok: false, reason: `Need ${crop.seedGoldCost} Gold for ${crop.name} seeds.` };
    }
    this.account.totalGold -= crop.seedGoldCost;
    plot.cropId = crop.id;
    plot.plantedAt = nowMs;
    plot.wateredAt = this.account.farmUpgrades.sprinklerLevel > 0 ? nowMs : null;
    this.persist();
    return { ok: true };
  }

  public waterPlot(plotId: number, nowMs = Date.now()): boolean {
    const plot = this.account.farmPlots[plotId];
    if (!plot || !plot.unlocked || !plot.cropId || plot.plantedAt === null) return false;
    if (plot.wateredAt !== null && plot.wateredAt >= plot.plantedAt) return false;
    plot.wateredAt = nowMs;
    this.persist();
    return true;
  }

  public harvestPlot(
    plotId: number,
    nowMs = Date.now(),
  ): { ok: boolean; goldEarned: number; diamondsEarned: number; cropName?: string } {
    const plot = this.account.farmPlots[plotId];
    if (!plot || !plot.unlocked || !plot.cropId || plot.plantedAt === null) {
      return { ok: false, goldEarned: 0, diamondsEarned: 0 };
    }
    const status = computeCropProgress(
      plot.cropId,
      plot.plantedAt,
      plot.wateredAt,
      nowMs,
      this.account.farmUpgrades.fertilizerLevel,
      this.getWatermillCount(),
    );
    if (!status.ready) {
      return { ok: false, goldEarned: 0, diamondsEarned: 0 };
    }

    const crop = getCropDefinition(plot.cropId);
    const fertBonus = 1 + (this.account.farmUpgrades.fertilizerLevel - 1) * 0.15;
    const goldEarned = Math.round(crop.harvestGold * fertBonus * this.getGreenhouseBonus());
    const diamondRoll = crop.diamondChance + (this.account.farmUpgrades.fertilizerLevel - 1) * 0.08;
    const diamondsEarned = Math.random() < diamondRoll ? 1 : 0;

    this.account.totalGold += goldEarned;
    this.account.lifetimeGold += goldEarned;
    if (diamondsEarned > 0) {
      this.account.totalDiamonds += diamondsEarned;
      this.account.lifetimeDiamonds += diamondsEarned;
    }

    plot.cropId = null;
    plot.plantedAt = null;
    plot.wateredAt = null;
    this.persist();
    return { ok: true, goldEarned, diamondsEarned, cropName: crop.name };
  }

  public unlockMoreFarmPlots(): { ok: boolean; reason?: string } {
    if (this.account.farmUpgrades.unlockedPlots >= 16) {
      return { ok: false, reason: 'All 16 plots unlocked!' };
    }
    const costGold = this.account.farmUpgrades.unlockedPlots >= 12 ? 150 : 90;
    if (!this.canAfford(costGold, 0)) {
      return { ok: false, reason: `Need ${costGold} Gold to expand farmland.` };
    }
    this.account.totalGold -= costGold;
    const nextCount = Math.min(16, this.account.farmUpgrades.unlockedPlots + 2);
    this.account.farmUpgrades.unlockedPlots = nextCount;
    for (let i = 0; i < nextCount; i++) {
      if (this.account.farmPlots[i]) this.account.farmPlots[i]!.unlocked = true;
    }
    this.persist();
    return { ok: true };
  }

  public upgradeFarmSprinkler(): { ok: boolean; reason?: string } {
    if (this.account.farmUpgrades.sprinklerLevel >= 1) {
      return { ok: false, reason: 'Auto-Sprinkler already active!' };
    }
    const costGold = 140;
    const costDiamonds = 1;
    if (!this.canAfford(costGold, costDiamonds)) {
      return { ok: false, reason: `Need ${costGold} Gold & ${costDiamonds} Diamond.` };
    }
    this.account.totalGold -= costGold;
    this.account.totalDiamonds -= costDiamonds;
    this.account.farmUpgrades.sprinklerLevel = 1;
    const now = Date.now();
    for (const p of this.account.farmPlots) {
      if (p.cropId && p.wateredAt === null) p.wateredAt = now;
    }
    this.persist();
    return { ok: true };
  }

  public upgradeFarmFertilizer(): { ok: boolean; reason?: string } {
    const lvl = this.account.farmUpgrades.fertilizerLevel;
    if (lvl >= 4) return { ok: false, reason: 'Compost already at max Lv 4!' };
    const costGold = 80 * lvl;
    const costDiamonds = lvl >= 2 ? 1 : 0;
    if (!this.canAfford(costGold, costDiamonds)) {
      return {
        ok: false,
        reason: `Need ${costGold} Gold${costDiamonds > 0 ? ` & ${costDiamonds} Diamond` : ''}.`,
      };
    }
    this.account.totalGold -= costGold;
    this.account.totalDiamonds -= costDiamonds;
    this.account.farmUpgrades.fertilizerLevel = lvl + 1;
    this.persist();
    return { ok: true };
  }

  public updateSettings(patch: Partial<PlayerSettingsSave>): PlayerSettingsSave {
    this.account.settings = {
      ...this.account.settings,
      ...patch,
    };
    this.persist();
    return this.account.settings;
  }

  public recordHazardClear(action: HazardAction): number {
    const next = Math.min(999, (this.account.tutorialClears[action] ?? 0) + 1);
    this.account.tutorialClears[action] = next;
    this.persist();
    return next;
  }

  public resetTutorialClears(): void {
    this.account.tutorialClears = { JUMP: 0, DUCK: 0, STEER: 0 };
    this.persist();
  }

  public getBuildingCatalogCount(): number {
    return BUILDING_CATALOG.length;
  }

  public returnHome(): void {
    this.completeReturnToHome();
  }

  public get reward(): number {
    return this.runStats.gold;
  }
}

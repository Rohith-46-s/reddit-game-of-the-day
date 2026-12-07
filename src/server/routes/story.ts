import { Hono } from 'hono';
import { context, reddit, redis as devvitRedis } from '@devvit/web/server';
import type {
  StoryProgressResponse,
  StoryReportResponse,
  StoryFarmStateResponse,
  StoryRestartResponse,
  StoryPlantRequest,
  StoryWaterRequest,
  StoryHarvestRequest,
  StoryEatRequest,
} from '../../shared/api';
import { STORY_LEVELS, createNewStorySeed } from '../../shared/story/levels';
import {
  createDefaultStoryProgressState,
  sanitizeStoryRunId,
  validateStoryRunReport,
  type StoryProgressState,
  type StoryRunReport,
} from '../../shared/story/validate';
import {
  applyMealToHunger,
  applyEmergencyMercyMeal,
  createDefaultStoryPlots,
  createDefaultStoryPantry,
  evaluateHungerState,
  type StoryFarmPlotState,
  type StoryPantryInventory,
} from '../../shared/story/farmRules';
import { CropId } from '../../shared/story/cropCatalog';

export interface StoryRedisLike {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<string>;
  expire(key: string, seconds: number): Promise<void>;
  incrBy(key: string, value: number): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
}

export interface StoryResolvedUser {
  username: string | null;
  memberKey: string;
  connectedToReddit: boolean;
}

export interface StoryRouteDeps {
  redis: StoryRedisLike;
  resolveUser: () => Promise<StoryResolvedUser>;
  now: () => number;
}

const STORY_RUN_TTL_SECONDS = 60 * 60 * 48;
const INITIAL_FED_HOURS = 24;

export const storyProgressKey = (memberKey: string) => `story:progress:${memberKey}`;
export const storyFarmKey = (memberKey: string) => `story:farm:${memberKey}`;
const storyRunSeqKey = (cleanRunId: string) => `story:run:seq:${cleanRunId}`;
const storyRunOwnerKey = (cleanRunId: string) => `story:run:owner:${cleanRunId}`;

const VALID_CROPS = new Set<CropId>(['wheat', 'carrots', 'potatoes', 'pumpkins', 'corn']);

async function defaultResolveUser(): Promise<StoryResolvedUser> {
  let username: string | null = null;
  try {
    const resolved = await reddit.getCurrentUsername();
    if (resolved) {
      username = resolved;
    }
  } catch {
    username = null;
  }
  const connectedToReddit = Boolean(context.postId || context.subredditName);
  const memberKey = username ?? `guest_${context.postId ?? 'local'}`;
  return { username, memberKey, connectedToReddit };
}

function parseIntList(raw: string | undefined, maxExclusive: number): number[] {
  if (!raw) return [];
  const nums: number[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const n = Number(trimmed);
    if (Number.isInteger(n) && n >= 0 && n < maxExclusive && !nums.includes(n)) {
      nums.push(n);
    }
  }
  return nums.sort((a, b) => a - b);
}

function parseBestDistances(raw: string | undefined): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const lvl = Number(k);
      if (Number.isInteger(lvl) && lvl >= 0 && lvl < STORY_LEVELS.length && typeof v === 'number' && Number.isFinite(v)) {
        out[String(lvl)] = Math.max(0, Math.round(v));
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function parseStoryProgressHash(
  hash: Record<string, string>,
  fallbackSeed: string,
  nowMs: number,
): { hasProgress: boolean; progress: StoryProgressState } {
  const keys = Object.keys(hash);
  if (keys.length === 0 || !hash['storySeed']) {
    return {
      hasProgress: false,
      progress: createDefaultStoryProgressState(fallbackSeed, nowMs),
    };
  }

  const highestRaw = Number(hash['highestUnlockedLevel'] ?? '1');
  const currentRaw = Number(hash['currentLevel'] ?? '0');
  const highestUnlockedLevel = Number.isFinite(highestRaw)
    ? Math.max(1, Math.min(STORY_LEVELS.length - 1, Math.floor(highestRaw)))
    : 1;
  const currentLevel = Number.isFinite(currentRaw)
    ? Math.max(0, Math.min(highestUnlockedLevel, Math.floor(currentRaw)))
    : 0;

  const collectedKeyIndices = parseIntList(hash['collectedKeyIndices'], 20);
  const checkpointDistRaw = Number(hash['checkpointDistanceMeters'] ?? '0');
  const checkpointDistanceMeters =
    collectedKeyIndices.length > 0 && Number.isFinite(checkpointDistRaw)
      ? Math.max(0, Math.round(checkpointDistRaw))
      : 0;

  const completedLevels = parseIntList(hash['completedLevels'], STORY_LEVELS.length);
  const bestDistancePerLevel = parseBestDistances(hash['bestDistancePerLevel']);
  const restartsRaw = Number(hash['storyRestarts'] ?? '0');
  const updatedRaw = Number(hash['updatedAt'] ?? String(nowMs));

  return {
    hasProgress: true,
    progress: {
      storySeed: hash['storySeed'].slice(0, 80),
      highestUnlockedLevel,
      currentLevel,
      collectedKeyIndices,
      checkpointDistanceMeters,
      completedLevels,
      bestDistancePerLevel,
      storyRestarts: Number.isFinite(restartsRaw) ? Math.max(0, Math.floor(restartsRaw)) : 0,
      freeRideUnlocked: hash['freeRideUnlocked'] === '1',
      updatedAt: Number.isFinite(updatedRaw) ? updatedRaw : nowMs,
    },
  };
}

export function serializeStoryProgressHash(progress: StoryProgressState): Record<string, string> {
  return {
    storySeed: progress.storySeed.slice(0, 80),
    highestUnlockedLevel: String(progress.highestUnlockedLevel),
    currentLevel: String(progress.currentLevel),
    collectedKeyIndices: progress.collectedKeyIndices.join(','),
    checkpointDistanceMeters: String(Math.max(0, Math.round(progress.checkpointDistanceMeters))),
    completedLevels: progress.completedLevels.join(','),
    bestDistancePerLevel: JSON.stringify(progress.bestDistancePerLevel),
    storyRestarts: String(Math.max(0, Math.floor(progress.storyRestarts))),
    freeRideUnlocked: progress.freeRideUnlocked ? '1' : '0',
    updatedAt: String(Math.round(progress.updatedAt)),
  };
}

export interface StoryFarmStorageState {
  fedUntil: number;
  mercyMealsUsed: number;
  restartsCount: number;
  pantry: StoryPantryInventory;
  plots: StoryFarmPlotState[];
}

export function parseStoryFarmHash(
  hash: Record<string, string>,
  nowMs: number,
): StoryFarmStorageState {
  const defaultFed = nowMs + INITIAL_FED_HOURS * 3600 * 1000;
  const fedUntilRaw = Number(hash['fedUntil'] ?? defaultFed);
  const fedUntil = Number.isFinite(fedUntilRaw) ? fedUntilRaw : defaultFed;

  const mercyRaw = Number(hash['mercyMealsUsed'] ?? '0');
  const mercyMealsUsed = Number.isFinite(mercyRaw) ? Math.max(0, Math.floor(mercyRaw)) : 0;

  const restartsRaw = Number(hash['restartsCount'] ?? '0');
  const restartsCount = Number.isFinite(restartsRaw) ? Math.max(0, Math.floor(restartsRaw)) : 0;

  let pantry = createDefaultStoryPantry();
  if (hash['pantry']) {
    try {
      const parsed = JSON.parse(hash['pantry']) as unknown;
      if (parsed && typeof parsed === 'object') {
        const p = parsed as Record<string, unknown>;
        pantry = {
          wheat: Math.max(0, Number(p['wheat'] ?? 3)),
          carrots: Math.max(0, Number(p['carrots'] ?? 2)),
          potatoes: Math.max(0, Number(p['potatoes'] ?? 1)),
          corn: Math.max(0, Number(p['corn'] ?? 0)),
          pumpkins: Math.max(0, Number(p['pumpkins'] ?? 0)),
        };
      }
    } catch {
      // Keep default pantry
    }
  }

  let plots = createDefaultStoryPlots(6);
  if (hash['plots']) {
    try {
      const parsed = JSON.parse(hash['plots']) as unknown;
      if (Array.isArray(parsed)) {
        plots = createDefaultStoryPlots(16);
        for (let i = 0; i < Math.min(16, parsed.length); i++) {
          const item = parsed[i] as Record<string, unknown>;
          if (!item) continue;
          const cropId = typeof item['cropId'] === 'string' && VALID_CROPS.has(item['cropId'] as CropId) ? (item['cropId'] as CropId) : null;
          const plantedAt = cropId && typeof item['plantedAt'] === 'number' && Number.isFinite(item['plantedAt']) ? item['plantedAt'] : null;
          const wateredAt = plantedAt !== null && typeof item['wateredAt'] === 'number' && Number.isFinite(item['wateredAt']) ? item['wateredAt'] : null;
          plots[i] = {
            id: i,
            unlocked: i < 6 || item['unlocked'] === true,
            cropId: plantedAt !== null ? cropId : null,
            plantedAt,
            wateredAt,
          };
        }
      }
    } catch {
      // Keep default plots
    }
  }

  return {
    fedUntil,
    mercyMealsUsed,
    restartsCount,
    pantry,
    plots,
  };
}

export function serializeStoryFarmHash(farm: StoryFarmStorageState): Record<string, string> {
  return {
    fedUntil: String(Math.round(farm.fedUntil)),
    mercyMealsUsed: String(Math.max(0, Math.floor(farm.mercyMealsUsed))),
    restartsCount: String(Math.max(0, Math.floor(farm.restartsCount))),
    pantry: JSON.stringify(farm.pantry),
    plots: JSON.stringify(farm.plots),
  };
}

export function evaluateAndProcessHunger(
  farm: StoryFarmStorageState,
  serverNow: number,
): { farm: StoryFarmStorageState; restarted: boolean } {
  const current = { ...farm };
  const hunger = evaluateHungerState(current.fedUntil, current.mercyMealsUsed, serverNow);

  if (hunger.state === 'dead') {
    // Starvation death! Reset Story level and keys to Level 0, increment restarts, grant emergency grace meal
    current.restartsCount += 1;
    current.mercyMealsUsed = 0;
    const mercy = applyEmergencyMercyMeal(serverNow, serverNow);
    current.fedUntil = mercy.newFedUntil;
    return { farm: current, restarted: true };
  }

  if (hunger.state === 'starving' && hunger.canUseMercyMeal) {
    // Automatically consume the 1 mercy meal to rescue the boy
    current.mercyMealsUsed += 1;
    const mercy = applyEmergencyMercyMeal(current.fedUntil, serverNow);
    current.fedUntil = mercy.newFedUntil;
  }

  return { farm: current, restarted: false };
}

export function createStoryRouter(overrides?: Partial<StoryRouteDeps>): Hono {
  const router = new Hono();
  const deps: StoryRouteDeps = {
    redis: overrides?.redis ?? devvitRedis,
    resolveUser: overrides?.resolveUser ?? defaultResolveUser,
    now: overrides?.now ?? (() => Date.now()),
  };

  router.get('/progress', async (c) => {
    const serverNow = deps.now();
    try {
      const user = await deps.resolveUser();
      const requestedUser = c.req.query('expectedUsername');
      if (requestedUser && user.username && requestedUser !== user.username) {
        return c.json<StoryProgressResponse>(
          {
            ok: false,
            reason: 'User identity mismatch.',
            connectedToReddit: user.connectedToReddit,
            username: user.username,
            hasServerProgress: false,
            serverNow,
            progress: createDefaultStoryProgressState(createNewStorySeed(serverNow), serverNow),
          },
          403,
        );
      }

      const rawHash = await deps.redis.hGetAll(storyProgressKey(user.memberKey));
      const parsed = parseStoryProgressHash(rawHash, createNewStorySeed(serverNow), serverNow);
      return c.json<StoryProgressResponse>({
        ok: true,
        connectedToReddit: user.connectedToReddit,
        username: user.username,
        hasServerProgress: parsed.hasProgress,
        serverNow,
        progress: parsed.progress,
      });
    } catch (error) {
      console.error('Error loading story progress:', error);
      return c.json<StoryProgressResponse>(
        {
          ok: false,
          reason: 'Could not load story progress.',
          connectedToReddit: false,
          username: null,
          hasServerProgress: false,
          serverNow,
          progress: createDefaultStoryProgressState(createNewStorySeed(serverNow), serverNow),
        },
        500,
      );
    }
  });

  router.post('/report', async (c) => {
    const serverNow = deps.now();
    const fallbackProgress = createDefaultStoryProgressState(createNewStorySeed(serverNow), serverNow);
    try {
      const user = await deps.resolveUser();
      if (user.connectedToReddit && !user.username) {
        return c.json<StoryReportResponse>(
          {
            ok: false,
            reason: 'Sign in to Reddit to save Story progress.',
            serverNow,
            progress: fallbackProgress,
          },
          401,
        );
      }

      let body: StoryRunReport;
      try {
        body = await c.req.json<StoryRunReport>();
      } catch {
        return c.json<StoryReportResponse>(
          {
            ok: false,
            reason: 'Malformed JSON body.',
            serverNow,
            progress: fallbackProgress,
          },
          400,
        );
      }

      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return c.json<StoryReportResponse>(
          {
            ok: false,
            reason: 'Invalid story report payload.',
            serverNow,
            progress: fallbackProgress,
          },
          400,
        );
      }

      if (typeof body.username === 'string' && body.username.trim().length > 0) {
        const claimed = body.username.trim();
        const actual = user.username ?? user.memberKey;
        if (claimed !== actual) {
          return c.json<StoryReportResponse>(
            {
              ok: false,
              reason: 'User identity mismatch.',
              serverNow,
              progress: fallbackProgress,
            },
            403,
          );
        }
      }

      const rawHash = await deps.redis.hGetAll(storyProgressKey(user.memberKey));
      const existing = parseStoryProgressHash(
        rawHash,
        typeof body.storySeed === 'string' && body.storySeed.trim().length >= 3
          ? body.storySeed.trim()
          : createNewStorySeed(serverNow),
        serverNow,
      );
      const currentProgress = existing.progress;

      const cleanRunId = sanitizeStoryRunId(body.runId);
      if (cleanRunId.length < 4 || cleanRunId !== body.runId) {
        return c.json<StoryReportResponse>(
          {
            ok: false,
            reason: 'Invalid or missing runId.',
            serverNow,
            progress: currentProgress,
          },
          400,
        );
      }

      const priorOwner = await deps.redis.get(storyRunOwnerKey(cleanRunId));
      if (priorOwner) {
        if (priorOwner !== user.memberKey) {
          return c.json<StoryReportResponse>(
            {
              ok: false,
              reason: 'Run report belongs to a different user.',
              serverNow,
              progress: currentProgress,
            },
            403,
          );
        }
        return c.json<StoryReportResponse>(
          {
            ok: false,
            duplicate: true,
            reason: 'Duplicate runId: story run report already processed.',
            serverNow,
            progress: currentProgress,
          },
          409,
        );
      }

      if (typeof body.level !== 'number' || !Number.isInteger(body.level) || body.level < 0 || body.level >= STORY_LEVELS.length) {
        return c.json<StoryReportResponse>(
          {
            ok: false,
            reason: 'Invalid story level.',
            serverNow,
            progress: currentProgress,
          },
          400,
        );
      }

      if (body.level > currentProgress.highestUnlockedLevel) {
        return c.json<StoryReportResponse>(
          {
            ok: false,
            reason: `Level ${body.level} is still locked on your account.`,
            serverNow,
            progress: currentProgress,
          },
          403,
        );
      }

      const authorizedPriorKeys =
        existing.hasProgress &&
        body.level === currentProgress.currentLevel &&
        typeof body.startDistanceMeters === 'number' &&
        body.startDistanceMeters > 5
          ? currentProgress.collectedKeyIndices
          : [];

      const validation = validateStoryRunReport(body, {
        authorizedPriorKeys,
        ...(existing.hasProgress ? { expectedStorySeed: currentProgress.storySeed } : {}),
      });

      if (!validation.valid) {
        return c.json<StoryReportResponse>(
          {
            ok: false,
            reason: validation.reason ?? 'Story run validation failed.',
            serverNow,
            progress: currentProgress,
          },
          400,
        );
      }

      const seq = await deps.redis.incrBy(storyRunSeqKey(cleanRunId), 1);
      await deps.redis.expire(storyRunSeqKey(cleanRunId), STORY_RUN_TTL_SECONDS);
      if (seq > 1) {
        return c.json<StoryReportResponse>(
          {
            ok: false,
            duplicate: true,
            reason: 'Duplicate runId: story run report already processed.',
            serverNow,
            progress: currentProgress,
          },
          409,
        );
      }

      await deps.redis.set(storyRunOwnerKey(cleanRunId), user.memberKey);
      await deps.redis.expire(storyRunOwnerKey(cleanRunId), STORY_RUN_TTL_SECONDS);

      const bestDistancePerLevel = { ...currentProgress.bestDistancePerLevel };
      const lvlKey = String(validation.level);
      const prevBest = bestDistancePerLevel[lvlKey] ?? 0;
      bestDistancePerLevel[lvlKey] = Math.max(prevBest, validation.finalDistanceMeters);

      const completedSet = new Set(currentProgress.completedLevels);
      let highestUnlockedLevel = currentProgress.highestUnlockedLevel;
      let currentLevel = validation.level;
      let collectedKeyIndices = [...validation.allCollectedKeyIndices];
      let checkpointDistanceMeters = validation.checkpointDistanceMeters;
      let freeRideUnlocked = currentProgress.freeRideUnlocked;

      if (validation.levelCompleted) {
        completedSet.add(validation.level);
        if (validation.nextLevel !== null) {
          highestUnlockedLevel = Math.max(highestUnlockedLevel, validation.nextLevel);
          currentLevel = validation.nextLevel;
        } else {
          freeRideUnlocked = true;
          currentLevel = validation.level;
        }
        collectedKeyIndices = [];
        checkpointDistanceMeters = 0;
      }

      const nextProgress: StoryProgressState = {
        storySeed: currentProgress.storySeed,
        highestUnlockedLevel,
        currentLevel,
        collectedKeyIndices,
        checkpointDistanceMeters,
        completedLevels: Array.from(completedSet).sort((a, b) => a - b),
        bestDistancePerLevel,
        storyRestarts: currentProgress.storyRestarts,
        freeRideUnlocked,
        updatedAt: serverNow,
      };

      await deps.redis.hSet(storyProgressKey(user.memberKey), serializeStoryProgressHash(nextProgress));

      return c.json<StoryReportResponse>({
        ok: true,
        serverNow,
        progress: nextProgress,
        acceptedKeys: validation.acceptedNewKeyIndices,
        levelCompleted: validation.levelCompleted,
        nextLevel: validation.nextLevel,
      });
    } catch (error) {
      console.error('Error submitting story report:', error);
      return c.json<StoryReportResponse>(
        {
          ok: false,
          reason: 'Could not record story run report.',
          serverNow,
          progress: fallbackProgress,
        },
        500,
      );
    }
  });

  // ── Farm & Hunger Endpoints ──────────────────────────────────────────────
  async function loadAndEvaluateFarm(memberKey: string, serverNow: number): Promise<{
    farm: StoryFarmStorageState;
    restarted: boolean;
    progress: StoryProgressState;
  }> {
    const [farmHash, progHash] = await Promise.all([
      deps.redis.hGetAll(storyFarmKey(memberKey)),
      deps.redis.hGetAll(storyProgressKey(memberKey)),
    ]);

    const farmState = parseStoryFarmHash(farmHash, serverNow);
    const evalRes = evaluateAndProcessHunger(farmState, serverNow);
    const farm = evalRes.farm;
    const progSeed = createNewStorySeed(serverNow);
    const progParsed = parseStoryProgressHash(progHash, progSeed, serverNow);
    let progress = progParsed.progress;

    if (evalRes.restarted) {
      // Starvation death! Reset Story level and keys to Level 0
      progress = {
        ...progress,
        currentLevel: 0,
        collectedKeyIndices: [],
        checkpointDistanceMeters: 0,
        storyRestarts: progress.storyRestarts + 1,
        storySeed: createNewStorySeed(serverNow, Math.floor(Math.random() * 1e6)),
        updatedAt: serverNow,
      };
      await Promise.all([
        deps.redis.hSet(storyProgressKey(memberKey), serializeStoryProgressHash(progress)),
        deps.redis.hSet(storyFarmKey(memberKey), serializeStoryFarmHash(farm)),
      ]);
    } else if (Object.keys(farmHash).length === 0) {
      await deps.redis.hSet(storyFarmKey(memberKey), serializeStoryFarmHash(farm));
    }

    return { farm, restarted: evalRes.restarted, progress };
  }

  router.get('/farm', async (c) => {
    const serverNow = deps.now();
    try {
      const user = await deps.resolveUser();
      const { farm } = await loadAndEvaluateFarm(user.memberKey, serverNow);
      const hunger = evaluateHungerState(farm.fedUntil, farm.mercyMealsUsed, serverNow);

      const resp: StoryFarmStateResponse = {
        ok: true,
        serverNow,
        fedUntil: farm.fedUntil,
        mercyMealsUsed: farm.mercyMealsUsed,
        restartsCount: farm.restartsCount,
        hungerState: hunger.state,
        remainingHours: hunger.remainingHours,
        inGraceWindow: hunger.inGraceWindow,
        canUseMercyMeal: hunger.canUseMercyMeal,
        pantry: farm.pantry,
        plots: farm.plots,
      };
      return c.json(resp);
    } catch (error) {
      console.error('Error loading farm state:', error);
      return c.json<StoryFarmStateResponse>(
        {
          ok: false,
          reason: 'Could not load farm state.',
          serverNow,
          fedUntil: serverNow + INITIAL_FED_HOURS * 3600 * 1000,
          mercyMealsUsed: 0,
          restartsCount: 0,
          hungerState: 'fed',
          remainingHours: INITIAL_FED_HOURS,
          inGraceWindow: false,
          canUseMercyMeal: true,
          pantry: createDefaultStoryPantry(),
          plots: createDefaultStoryPlots(6),
        },
        500,
      );
    }
  });

  router.post('/plant', async (c) => {
    const serverNow = deps.now();
    try {
      const user = await deps.resolveUser();
      const body = await c.req.json<StoryPlantRequest>();
      if (!body || typeof body !== 'object' || typeof body.plotId !== 'number' || !VALID_CROPS.has(body.cropId)) {
        return c.json({ ok: false, reason: 'Invalid plant request.' }, 400);
      }

      const { farm } = await loadAndEvaluateFarm(user.memberKey, serverNow);
      const plot = farm.plots[body.plotId];
      if (!plot || !plot.unlocked) {
        return c.json({ ok: false, reason: 'Plot is locked.' }, 400);
      }
      if (plot.cropId !== null) {
        return c.json({ ok: false, reason: 'Plot already has a growing crop.' }, 400);
      }

      plot.cropId = body.cropId;
      plot.plantedAt = serverNow;
      plot.wateredAt = serverNow; // auto-watered on plant

      await deps.redis.hSet(storyFarmKey(user.memberKey), serializeStoryFarmHash(farm));
      const hunger = evaluateHungerState(farm.fedUntil, farm.mercyMealsUsed, serverNow);

      return c.json<StoryFarmStateResponse>({
        ok: true,
        serverNow,
        fedUntil: farm.fedUntil,
        mercyMealsUsed: farm.mercyMealsUsed,
        restartsCount: farm.restartsCount,
        hungerState: hunger.state,
        remainingHours: hunger.remainingHours,
        inGraceWindow: hunger.inGraceWindow,
        canUseMercyMeal: hunger.canUseMercyMeal,
        pantry: farm.pantry,
        plots: farm.plots,
      });
    } catch {
      return c.json({ ok: false, reason: 'Could not plant crop.' }, 500);
    }
  });

  router.post('/water', async (c) => {
    const serverNow = deps.now();
    try {
      const user = await deps.resolveUser();
      const body = await c.req.json<StoryWaterRequest>();
      if (!body || typeof body !== 'object' || typeof body.plotId !== 'number') {
        return c.json({ ok: false, reason: 'Invalid water request.' }, 400);
      }

      const { farm } = await loadAndEvaluateFarm(user.memberKey, serverNow);
      const plot = farm.plots[body.plotId];
      if (!plot || !plot.unlocked || !plot.cropId || plot.plantedAt === null) {
        return c.json({ ok: false, reason: 'No growing crop on this plot.' }, 400);
      }
      plot.wateredAt = serverNow;

      await deps.redis.hSet(storyFarmKey(user.memberKey), serializeStoryFarmHash(farm));
      const hunger = evaluateHungerState(farm.fedUntil, farm.mercyMealsUsed, serverNow);

      return c.json<StoryFarmStateResponse>({
        ok: true,
        serverNow,
        fedUntil: farm.fedUntil,
        mercyMealsUsed: farm.mercyMealsUsed,
        restartsCount: farm.restartsCount,
        hungerState: hunger.state,
        remainingHours: hunger.remainingHours,
        inGraceWindow: hunger.inGraceWindow,
        canUseMercyMeal: hunger.canUseMercyMeal,
        pantry: farm.pantry,
        plots: farm.plots,
      });
    } catch {
      return c.json({ ok: false, reason: 'Could not water crop.' }, 500);
    }
  });

  router.post('/harvest', async (c) => {
    const serverNow = deps.now();
    try {
      const user = await deps.resolveUser();
      const body = await c.req.json<StoryHarvestRequest>();
      if (!body || typeof body !== 'object' || typeof body.plotId !== 'number') {
        return c.json({ ok: false, reason: 'Invalid harvest request.' }, 400);
      }

      const { farm } = await loadAndEvaluateFarm(user.memberKey, serverNow);
      const plot = farm.plots[body.plotId];
      if (!plot || !plot.unlocked || !plot.cropId || plot.plantedAt === null) {
        return c.json({ ok: false, reason: 'No active crop to harvest.' }, 400);
      }

      const cropId = plot.cropId;
      const elapsedSec = (serverNow - plot.plantedAt) / 1000;
      // Growth check with server authoritative time
      const requiredSec = cropId === 'wheat' ? 35 : cropId === 'carrots' ? 55 : cropId === 'potatoes' ? 80 : cropId === 'corn' ? 110 : 145;
      if (elapsedSec < requiredSec * 0.95) {
        return c.json({ ok: false, reason: 'Crop is not ready to harvest yet.' }, 400);
      }

      // Add to pantry
      farm.pantry[cropId] = (farm.pantry[cropId] ?? 0) + 1;
      plot.cropId = null;
      plot.plantedAt = null;
      plot.wateredAt = null;

      await deps.redis.hSet(storyFarmKey(user.memberKey), serializeStoryFarmHash(farm));
      const hunger = evaluateHungerState(farm.fedUntil, farm.mercyMealsUsed, serverNow);

      return c.json<StoryFarmStateResponse>({
        ok: true,
        serverNow,
        fedUntil: farm.fedUntil,
        mercyMealsUsed: farm.mercyMealsUsed,
        restartsCount: farm.restartsCount,
        hungerState: hunger.state,
        remainingHours: hunger.remainingHours,
        inGraceWindow: hunger.inGraceWindow,
        canUseMercyMeal: hunger.canUseMercyMeal,
        pantry: farm.pantry,
        plots: farm.plots,
      });
    } catch {
      return c.json({ ok: false, reason: 'Could not harvest crop.' }, 500);
    }
  });

  router.post('/eat', async (c) => {
    const serverNow = deps.now();
    try {
      const user = await deps.resolveUser();
      const body = await c.req.json<StoryEatRequest>();
      if (!body || typeof body !== 'object' || !VALID_CROPS.has(body.cropId)) {
        return c.json({ ok: false, reason: 'Invalid eat request.' }, 400);
      }

      const { farm } = await loadAndEvaluateFarm(user.memberKey, serverNow);
      const count = farm.pantry[body.cropId] ?? 0;
      if (count <= 0) {
        return c.json({ ok: false, reason: 'No crops of this kind in pantry.' }, 400);
      }

      farm.pantry[body.cropId] = count - 1;
      const res = applyMealToHunger(farm.fedUntil, body.cropId, serverNow);
      farm.fedUntil = res.newFedUntil;

      await deps.redis.hSet(storyFarmKey(user.memberKey), serializeStoryFarmHash(farm));
      const hunger = evaluateHungerState(farm.fedUntil, farm.mercyMealsUsed, serverNow);

      return c.json<StoryFarmStateResponse>({
        ok: true,
        serverNow,
        fedUntil: farm.fedUntil,
        mercyMealsUsed: farm.mercyMealsUsed,
        restartsCount: farm.restartsCount,
        hungerState: hunger.state,
        remainingHours: hunger.remainingHours,
        inGraceWindow: hunger.inGraceWindow,
        canUseMercyMeal: hunger.canUseMercyMeal,
        pantry: farm.pantry,
        plots: farm.plots,
      });
    } catch {
      return c.json({ ok: false, reason: 'Could not eat crop.' }, 500);
    }
  });

  router.post('/restart', async (c) => {
    const serverNow = deps.now();
    try {
      const user = await deps.resolveUser();
      const [progHash, farmHash] = await Promise.all([
        deps.redis.hGetAll(storyProgressKey(user.memberKey)),
        deps.redis.hGetAll(storyFarmKey(user.memberKey)),
      ]);

      const progSeed = createNewStorySeed(serverNow);
      const progParsed = parseStoryProgressHash(progHash, progSeed, serverNow);
      const progress = progParsed.progress;
      const farmState = parseStoryFarmHash(farmHash, serverNow);

      const nextRestarts = farmState.restartsCount + 1;
      const newSeed = createNewStorySeed(serverNow, Math.floor(Math.random() * 1e6));

      const nextProgress: StoryProgressState = {
        ...progress,
        storySeed: newSeed,
        currentLevel: 0,
        collectedKeyIndices: [],
        checkpointDistanceMeters: 0,
        storyRestarts: nextRestarts,
        updatedAt: serverNow,
      };

      const nextFarm: StoryFarmStorageState = {
        ...farmState,
        restartsCount: nextRestarts,
        fedUntil: serverNow + INITIAL_FED_HOURS * 3600 * 1000,
        mercyMealsUsed: 0,
      };

      await Promise.all([
        deps.redis.hSet(storyProgressKey(user.memberKey), serializeStoryProgressHash(nextProgress)),
        deps.redis.hSet(storyFarmKey(user.memberKey), serializeStoryFarmHash(nextFarm)),
      ]);

      const hunger = evaluateHungerState(nextFarm.fedUntil, nextFarm.mercyMealsUsed, serverNow);

      return c.json<StoryRestartResponse>({
        ok: true,
        serverNow,
        progress: nextProgress,
        farmState: {
          ok: true,
          serverNow,
          fedUntil: nextFarm.fedUntil,
          mercyMealsUsed: nextFarm.mercyMealsUsed,
          restartsCount: nextFarm.restartsCount,
          hungerState: hunger.state,
          remainingHours: hunger.remainingHours,
          inGraceWindow: hunger.inGraceWindow,
          canUseMercyMeal: hunger.canUseMercyMeal,
          pantry: nextFarm.pantry,
          plots: nextFarm.plots,
        },
      });
    } catch (error) {
      console.error('Error restarting story:', error);
      return c.json<StoryRestartResponse>(
        {
          ok: false,
          reason: 'Could not restart story mode.',
          serverNow,
          progress: createDefaultStoryProgressState(createNewStorySeed(serverNow), serverNow),
          farmState: {
            ok: false,
            serverNow,
            fedUntil: serverNow + INITIAL_FED_HOURS * 3600 * 1000,
            mercyMealsUsed: 0,
            restartsCount: 0,
            hungerState: 'fed',
            remainingHours: INITIAL_FED_HOURS,
            inGraceWindow: false,
            canUseMercyMeal: true,
            pantry: createDefaultStoryPantry(),
            plots: createDefaultStoryPlots(6),
          },
        },
        500,
      );
    }
  });

  return router;
}

export const story = createStoryRouter();

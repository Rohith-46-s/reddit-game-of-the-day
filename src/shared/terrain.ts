export type TerrainBiomeId =
  | 'meadow'
  | 'forest'
  | 'canyon'
  | 'crystal-cavern'
  | 'frozen'
  | 'foundry';

export interface BiomeWeights {
  meadow: number;
  forest: number;
  canyon: number;
  crystalCavern: number;
  frozen: number;
  foundry: number;
  dominant: TerrainBiomeId;
}

export interface TracksideTerrainSample {
  y: number;
  slopeFactor: number;
  trackAo: number;
  isGorge: number;
}

export const BIOME_BLEND_WIDTH_METERS = 120;

export function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function hashCoords2D(ix: number, iz: number, seedNum: number): number {
  let n = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seedNum | 0, 1442695041)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function terrainNoise2D(seedNum: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hashCoords2D(ix, iz, seedNum);
  const b = hashCoords2D(ix + 1, iz, seedNum);
  const c = hashCoords2D(ix, iz + 1, seedNum);
  const d = hashCoords2D(ix + 1, iz + 1, seedNum);

  const ab = a + (b - a) * ux;
  const cd = c + (d - c) * ux;
  return ab + (cd - ab) * uz;
}

export function terrainFbm2D(seedNum: number, x: number, z: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += (terrainNoise2D(seedNum + i * 97, x * freq, z * freq) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return norm > 0 ? sum / norm : 0;
}

export function terrainRidged2D(seedNum: number, x: number, z: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = terrainNoise2D(seedNum + 313 + i * 131, x * freq, z * freq) * 2 - 1;
    const ridge = 1 - Math.abs(n);
    sum += ridge * ridge * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.13;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Evaluates normalized macro-biome blend weights using monotonic 120 m smoothstep transitions:
 * - 0..300 m: Emerald Meadow (Home & gentle onboarding)
 * - 300..890 m: Seeded Middle A <-> Middle B (Pine Forest & Red Canyon)
 * - 890..1300 m: Crystal Cavern (completes blend cleanly at the 950 m Gold milestone)
 * - 1300..1700 m: Frozen Depths
 * - 1700..2100 m: Nether Foundry (then cycles cleanly through biomes every 400 m)
 */
export function evaluateBiomeWeightsAtDistance(distanceMeters: number, seedNum: number): BiomeWeights {
  const d = Math.max(0, distanceMeters);
  const forestFirst = (seedNum & 1) === 0;
  const midA: TerrainBiomeId = forestFirst ? 'forest' : 'canyon';
  const midB: TerrainBiomeId = forestFirst ? 'canyon' : 'forest';

  const cycleSchedule: TerrainBiomeId[] = [
    midA,
    midB,
    'crystal-cavern',
    'frozen',
    'foundry',
  ];

  // Segment boundaries & half-blend (60 m each side => 120 m monotonic blend window)
  const halfBlend = BIOME_BLEND_WIDTH_METERS * 0.5;

  const getBandBiome = (idx: number): TerrainBiomeId => {
    if (idx <= 0) return 'meadow';
    if (idx === 1) return midA;
    if (idx === 2) return midB;
    if (idx === 3) return 'crystal-cavern';
    if (idx === 4) return 'frozen';
    if (idx === 5) return 'foundry';
    return cycleSchedule[(idx - 6) % cycleSchedule.length]!;
  };

  const boundaries = [0, 300, 595, 890, 1300, 1700];
  const getBoundary = (idx: number): number => {
    if (idx < boundaries.length) return boundaries[idx]!;
    return 1700 + (idx - 5) * 400;
  };

  let bandIdx = 0;
  while (d >= getBoundary(bandIdx + 1) && bandIdx < 200) {
    bandIdx++;
  }

  const currBiome = getBandBiome(bandIdx);
  const currStart = getBoundary(bandIdx);
  const nextStart = getBoundary(bandIdx + 1);

  const weights: BiomeWeights = {
    meadow: 0,
    forest: 0,
    canyon: 0,
    crystalCavern: 0,
    frozen: 0,
    foundry: 0,
    dominant: currBiome,
  };

  const addWeight = (biome: TerrainBiomeId, w: number): void => {
    if (w <= 0) return;
    switch (biome) {
      case 'meadow':
        weights.meadow += w;
        break;
      case 'forest':
        weights.forest += w;
        break;
      case 'canyon':
        weights.canyon += w;
        break;
      case 'crystal-cavern':
        weights.crystalCavern += w;
        break;
      case 'frozen':
        weights.frozen += w;
        break;
      case 'foundry':
        weights.foundry += w;
        break;
    }
  };

  // Blend smoothly across the 120 m window centered at each boundary [B - 60, B + 60]
  if (bandIdx > 0 && d < currStart + halfBlend) {
    const prevBiome = getBandBiome(bandIdx - 1);
    const t = smoothstep(currStart - halfBlend, currStart + halfBlend, d);
    addWeight(prevBiome, 1 - t);
    addWeight(currBiome, t);
  } else if (d > nextStart - halfBlend) {
    const nextBiome = getBandBiome(bandIdx + 1);
    const t = smoothstep(nextStart - halfBlend, nextStart + halfBlend, d);
    addWeight(currBiome, 1 - t);
    addWeight(nextBiome, t);
  } else {
    addWeight(currBiome, 1);
  }

  // Normalize strictly to 1.0 and pick dominant biome
  const sum =
    weights.meadow +
    weights.forest +
    weights.canyon +
    weights.crystalCavern +
    weights.frozen +
    weights.foundry;
  if (sum > 0.0001) {
    const inv = 1 / sum;
    weights.meadow *= inv;
    weights.forest *= inv;
    weights.canyon *= inv;
    weights.crystalCavern *= inv;
    weights.frozen *= inv;
    weights.foundry *= inv;
  } else {
    weights.meadow = 1;
  }

  let maxW = weights.meadow;
  let dom: TerrainBiomeId = 'meadow';
  if (weights.forest > maxW) {
    maxW = weights.forest;
    dom = 'forest';
  }
  if (weights.canyon > maxW) {
    maxW = weights.canyon;
    dom = 'canyon';
  }
  if (weights.crystalCavern > maxW) {
    maxW = weights.crystalCavern;
    dom = 'crystal-cavern';
  }
  if (weights.frozen > maxW) {
    maxW = weights.frozen;
    dom = 'frozen';
  }
  if (weights.foundry > maxW) {
    dom = 'foundry';
  }
  weights.dominant = dom;
  return weights;
}

/**
 * Pure deterministic natural terrain relief heightfield sample (meters relative to local track grade).
 * Shared coordinates (x, z) ensure seamless G0/C0 boundaries across consecutive corridor chunks.
 */
export function sampleBiomeRelief(
  seedNum: number,
  x: number,
  z: number,
  weights: BiomeWeights,
): number {
  const macro = terrainFbm2D(seedNum, x * 0.016, z * 0.016, 3);
  const detail = terrainFbm2D(seedNum + 701, x * 0.055, z * 0.055, 2);
  const ridge = terrainRidged2D(seedNum + 1201, x * 0.022, z * 0.022, 3);

  const meadowH = macro * 2.2 + detail * 0.55;
  const forestH = macro * 3.4 + detail * 0.9 + ridge * 1.4;
  // Stepped sandstone mesas for Red Canyon
  const rawCanyon = ridge * 8.5 + macro * 2.8;
  const canyonTerraced = Math.floor(rawCanyon * 0.65) / 0.65 + (rawCanyon - Math.floor(rawCanyon * 0.65) / 0.65) * 0.35;
  const canyonH = lerp(rawCanyon, canyonTerraced, 0.72);
  const cavernH = ridge * 7.2 + detail * 1.1;
  const frozenH = ridge * 5.8 + macro * 2.6 + detail * 0.45;
  const foundryH = ridge * 7.8 + Math.abs(macro) * 2.4;

  return (
    meadowH * weights.meadow +
    forestH * weights.forest +
    canyonH * weights.canyon +
    cavernH * weights.crystalCavern +
    frozenH * weights.frozen +
    foundryH * weights.foundry
  );
}

/** Pure world-space heightfield exported for shared simulation / inspection. */
export function sampleTerrainHeight(seedNum: number, x: number, z: number, distanceApprox = Math.max(0, -z)): number {
  const weights = evaluateBiomeWeightsAtDistance(distanceApprox, seedNum);
  return sampleBiomeRelief(seedNum, x, z, weights);
}

/**
 * Evaluates terrain elevation along a track corridor cross-section while guaranteeing
 * zero ballast clipping, carved gorges beneath bridges, and sweeping outer canyon/valley rims.
 */
export function evaluateTracksideTerrain(params: {
  seedNum: number;
  worldX: number;
  worldZ: number;
  trackY: number;
  lateralDist: number;
  isBridge: boolean;
  isWater: boolean;
  isTunnel: boolean;
  weights: BiomeWeights;
}): TracksideTerrainSample {
  const { seedNum, worldX, worldZ, trackY, lateralDist, isBridge, isWater, isTunnel, weights } = params;
  const absLat = Math.abs(lateralDist);

  // Track-bed seat height matches BALLAST_PRISM_PROFILE toe (-0.72) and WATER_FLUME_PROFILE apron (-0.68)
  const bedOffset = isWater ? -0.76 : -0.74;
  const bedY = trackY + bedOffset;

  // Bridge gorge excavation directly beneath elevated trestles
  if (isBridge) {
    const gorgeMask = 1 - smoothstep(10, 26, absLat);
    const gorgeFloor = Math.min(-5.25, trackY - 5.65) + terrainFbm2D(seedNum + 41, worldX * 0.04, worldZ * 0.04, 2) * 0.35;
    const bankRelief = sampleBiomeRelief(seedNum, worldX, worldZ, weights);
    const outerWall = smoothstep(20, 42, absLat) * (6.5 + terrainRidged2D(seedNum + 99, worldX * 0.018, worldZ * 0.018, 2) * 11);
    const bankY = trackY - 0.55 + bankRelief + outerWall;
    const y = lerp(bankY, gorgeFloor, gorgeMask);
    return {
      y,
      slopeFactor: smoothstep(12, 24, absLat) * (1 - smoothstep(24, 38, absLat)),
      trackAo: 0,
      isGorge: gorgeMask,
    };
  }

  // Smooth transition from flat track-bed cradle out into full procedural biome relief
  const corridorClear = isWater ? 3.45 : 2.95;
  const valleyBlend = smoothstep(corridorClear, corridorClear + 10.5, absLat);
  const outerCliffBlend = smoothstep(18, 42, absLat);

  const relief = sampleBiomeRelief(seedNum, worldX, worldZ, weights);
  const horizonRidge =
    outerCliffBlend *
    (4.8 +
      terrainRidged2D(seedNum + 509, worldX * 0.017, worldZ * 0.017, 3) *
        (7.5 + weights.canyon * 9.5 + weights.crystalCavern * 7.5 + weights.foundry * 8.5 + weights.frozen * 6.5));

  // Cavern / tunnel sections flank the track with steep flanking mountainside walls
  const tunnelWall = isTunnel ? smoothstep(5.4, 20, absLat) * (6.8 + Math.max(0, relief) * 0.8) : 0;

  const y = bedY + valleyBlend * Math.max(-1.6, relief * 0.72 + 0.35) + horizonRidge + tunnelWall;
  const trackAo = 1 - smoothstep(1.2, 3.6, absLat);

  return {
    y,
    slopeFactor: clamp01(outerCliffBlend * 0.8 + (isTunnel ? smoothstep(4.8, 12, absLat) * 0.7 : 0)),
    trackAo,
    isGorge: 0,
  };
}

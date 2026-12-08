import * as THREE from 'three';
import type { BiomeWeights, TerrainBiomeId } from '../../shared/terrain';

export type QualityTier = 'high' | 'medium' | 'low';
export type PostFxMode = 'high' | 'medium' | 'off';
export type AtmosphereBiomeKey =
  | 'meadow'
  | 'forest'
  | 'canyon'
  | 'tunnel'
  | 'crystal-cave'
  | 'bridge'
  | 'water'
  | 'frozen'
  | 'foundry';

export type IblProfileKey = 'meadow' | 'forest' | 'canyon' | 'cavern' | 'water' | 'frozen' | 'foundry';

export interface QualityPreset {
  tier: QualityTier;
  shadowMapSize: number;
  shadowHalfExtent: number;
  shadowsEnabled: boolean;
  maxParticles: number;
  anisotropy: number;
  pixelRatioCap: number;
  postFxMode: PostFxMode;
  foliageDensity: number;
  gtaoScale: number;
}

export const QUALITY_PRESETS: Record<QualityTier, QualityPreset> = {
  high: {
    tier: 'high',
    shadowMapSize: 2048,
    shadowHalfExtent: 28,
    shadowsEnabled: true,
    maxParticles: 1000,
    anisotropy: 8,
    pixelRatioCap: 1.5,
    postFxMode: 'high',
    foliageDensity: 1.0,
    gtaoScale: 0.5,
  },
  medium: {
    tier: 'medium',
    shadowMapSize: 1024,
    shadowHalfExtent: 18,
    shadowsEnabled: true,
    maxParticles: 500,
    anisotropy: 4,
    pixelRatioCap: 1.25,
    postFxMode: 'medium',
    foliageDensity: 0.7,
    gtaoScale: 0,
  },
  low: {
    tier: 'low',
    shadowMapSize: 512,
    shadowHalfExtent: 14,
    shadowsEnabled: true,
    maxParticles: 250,
    anisotropy: 1,
    pixelRatioCap: 1.0,
    postFxMode: 'off',
    foliageDensity: 0.45,
    gtaoScale: 0,
  },
};

export interface BiomeAtmosphereSpec {
  sunColor: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  skyZenith: number;
  skyHorizon: number;
  skyGround: number;
  fogColor: number;
  fogDensity: number;
  gradeTint: [number, number, number];
  gradeContrast: number;
  gradeSaturation: number;
  vignetteStrength: number;
  cavernFactor: number;
  iblProfile: IblProfileKey;
}

export const BIOME_ATMOSPHERE: Record<AtmosphereBiomeKey, BiomeAtmosphereSpec> = {
  meadow: {
    sunColor: 0xfff1d0,
    sunElevationDeg: 34,
    sunAzimuthDeg: 36,
    sunIntensity: 2.55,
    hemiSky: 0x8fd8ff,
    hemiGround: 0x3e5c38,
    hemiIntensity: 0.78,
    skyZenith: 0x4e9ce0,
    skyHorizon: 0xc2eae2,
    skyGround: 0x3f613b,
    fogColor: 0xb2e0d6,
    fogDensity: 0.0034,
    gradeTint: [1.02, 1.01, 0.98],
    gradeContrast: 1.06,
    gradeSaturation: 1.06,
    vignetteStrength: 0.16,
    cavernFactor: 0,
    iblProfile: 'meadow',
  },
  forest: {
    sunColor: 0xffe6b5,
    sunElevationDeg: 28,
    sunAzimuthDeg: 42,
    sunIntensity: 2.25,
    hemiSky: 0x74b8d8,
    hemiGround: 0x2e4530,
    hemiIntensity: 0.72,
    skyZenith: 0x3b7fa8,
    skyHorizon: 0xa6cfbd,
    skyGround: 0x2f4932,
    fogColor: 0x96c2b0,
    fogDensity: 0.0040,
    gradeTint: [0.97, 1.02, 0.96],
    gradeContrast: 1.08,
    gradeSaturation: 1.04,
    vignetteStrength: 0.2,
    cavernFactor: 0,
    iblProfile: 'forest',
  },
  canyon: {
    sunColor: 0xffd099,
    sunElevationDeg: 25,
    sunAzimuthDeg: 32,
    sunIntensity: 2.68,
    hemiSky: 0x84b3e0,
    hemiGround: 0x6e3e26,
    hemiIntensity: 0.74,
    skyZenith: 0x497cb8,
    skyHorizon: 0xedc095,
    skyGround: 0x6a3c27,
    fogColor: 0xdda984,
    fogDensity: 0.0036,
    gradeTint: [1.05, 0.99, 0.94],
    gradeContrast: 1.09,
    gradeSaturation: 1.08,
    vignetteStrength: 0.18,
    cavernFactor: 0,
    iblProfile: 'canyon',
  },
  bridge: {
    sunColor: 0xffeed0,
    sunElevationDeg: 32,
    sunAzimuthDeg: 38,
    sunIntensity: 2.6,
    hemiSky: 0x94dcff,
    hemiGround: 0x3b636e,
    hemiIntensity: 0.82,
    skyZenith: 0x458cd6,
    skyHorizon: 0xcbeaf0,
    skyGround: 0x3d6870,
    fogColor: 0xb7e2e8,
    fogDensity: 0.0032,
    gradeTint: [1.01, 1.01, 1.02],
    gradeContrast: 1.06,
    gradeSaturation: 1.05,
    vignetteStrength: 0.15,
    cavernFactor: 0,
    iblProfile: 'meadow',
  },
  tunnel: {
    sunColor: 0xa4c6ff,
    sunElevationDeg: 45,
    sunAzimuthDeg: 25,
    sunIntensity: 0.45,
    hemiSky: 0x24485e,
    hemiGround: 0x101a22,
    hemiIntensity: 0.52,
    skyZenith: 0x0a141e,
    skyHorizon: 0x18303d,
    skyGround: 0x0d151c,
    fogColor: 0x122836,
    fogDensity: 0.0078,
    gradeTint: [0.92, 0.99, 1.08],
    gradeContrast: 1.12,
    gradeSaturation: 1.06,
    vignetteStrength: 0.28,
    cavernFactor: 1,
    iblProfile: 'cavern',
  },
  'crystal-cave': {
    sunColor: 0x9bd6ff,
    sunElevationDeg: 38,
    sunAzimuthDeg: 28,
    sunIntensity: 1.48,
    hemiSky: 0x5aa6d6,
    hemiGround: 0x1e3952,
    hemiIntensity: 0.88,
    skyZenith: 0x18345a,
    skyHorizon: 0x3b76a1,
    skyGround: 0x152c44,
    fogColor: 0x265278,
    fogDensity: 0.0044,
    gradeTint: [0.94, 1.03, 1.08],
    gradeContrast: 1.06,
    gradeSaturation: 1.08,
    vignetteStrength: 0.22,
    cavernFactor: 0.45,
    iblProfile: 'cavern',
  },
  water: {
    sunColor: 0xdff8ff,
    sunElevationDeg: 36,
    sunAzimuthDeg: 40,
    sunIntensity: 2.65,
    hemiSky: 0x89e2f0,
    hemiGround: 0x226875,
    hemiIntensity: 0.88,
    skyZenith: 0x3b96d4,
    skyHorizon: 0xb7eef5,
    skyGround: 0x1e6f7d,
    fogColor: 0x7ad8e6,
    fogDensity: 0.0028,
    gradeTint: [0.94, 1.03, 1.06],
    gradeContrast: 1.07,
    gradeSaturation: 1.1,
    vignetteStrength: 0.16,
    cavernFactor: 0,
    iblProfile: 'water',
  },
  frozen: {
    sunColor: 0xddf0ff,
    sunElevationDeg: 30,
    sunAzimuthDeg: 34,
    sunIntensity: 2.15,
    hemiSky: 0xa8d8fa,
    hemiGround: 0x4a657a,
    hemiIntensity: 0.84,
    skyZenith: 0x5f99cc,
    skyHorizon: 0xdcf1fc,
    skyGround: 0x627c91,
    fogColor: 0xc2e2f2,
    fogDensity: 0.0042,
    gradeTint: [0.95, 1.0, 1.07],
    gradeContrast: 1.07,
    gradeSaturation: 0.98,
    vignetteStrength: 0.18,
    cavernFactor: 0,
    iblProfile: 'frozen',
  },
  foundry: {
    sunColor: 0xffb36b,
    sunElevationDeg: 26,
    sunAzimuthDeg: 32,
    sunIntensity: 1.95,
    hemiSky: 0xd46a42,
    hemiGround: 0x4f2016,
    hemiIntensity: 0.86,
    skyZenith: 0x421a1a,
    skyHorizon: 0xc25426,
    skyGround: 0x3b1712,
    fogColor: 0x8a371c,
    fogDensity: 0.0040,
    gradeTint: [1.06, 0.97, 0.92],
    gradeContrast: 1.06,
    gradeSaturation: 1.08,
    vignetteStrength: 0.21,
    cavernFactor: 0.35,
    iblProfile: 'foundry',
  },
};

export interface BlendedAtmosphereState {
  sunColor: THREE.Color;
  sunDir: THREE.Vector3;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  skyZenith: THREE.Color;
  skyHorizon: THREE.Color;
  skyGround: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  gradeTint: THREE.Vector3;
  gradeContrast: number;
  gradeSaturation: number;
  vignetteStrength: number;
  cavernFactor: number;
  iblProfile: IblProfileKey;
}

export const RIDE_VISIBILITY_FLOOR = {
  minHemisphereIntensity: 0.95,
  minSunIntensity: 1.3,
  maxFogDensity: 0.0045,
  maxVignetteStrength: 0.16,
  minToneMappingExposure: 1.15,
  headlampOutsideTunnel: 2.0,
  headlampInsideTunnel: 3.4,
  headlampRange: 30,
  headlampAheadMeters: 7,
} as const;

/** Returns a ride-safe copy while preserving the active biome's colour palette. */
export function applyRideVisibilityFloor(state: BlendedAtmosphereState): BlendedAtmosphereState {
  return {
    ...state,
    hemiIntensity: Math.max(state.hemiIntensity, RIDE_VISIBILITY_FLOOR.minHemisphereIntensity),
    sunIntensity: Math.max(state.sunIntensity, RIDE_VISIBILITY_FLOOR.minSunIntensity),
    fogDensity: Math.min(state.fogDensity, RIDE_VISIBILITY_FLOOR.maxFogDensity),
    vignetteStrength: Math.min(state.vignetteStrength, RIDE_VISIBILITY_FLOOR.maxVignetteStrength),
  };
}

export function createBlendedAtmosphereState(): BlendedAtmosphereState {
  return {
    sunColor: new THREE.Color(BIOME_ATMOSPHERE.meadow.sunColor),
    sunDir: new THREE.Vector3(0.55, 0.56, 0.62).normalize(),
    sunIntensity: BIOME_ATMOSPHERE.meadow.sunIntensity,
    hemiSky: new THREE.Color(BIOME_ATMOSPHERE.meadow.hemiSky),
    hemiGround: new THREE.Color(BIOME_ATMOSPHERE.meadow.hemiGround),
    hemiIntensity: BIOME_ATMOSPHERE.meadow.hemiIntensity,
    skyZenith: new THREE.Color(BIOME_ATMOSPHERE.meadow.skyZenith),
    skyHorizon: new THREE.Color(BIOME_ATMOSPHERE.meadow.skyHorizon),
    skyGround: new THREE.Color(BIOME_ATMOSPHERE.meadow.skyGround),
    fogColor: new THREE.Color(BIOME_ATMOSPHERE.meadow.fogColor),
    fogDensity: BIOME_ATMOSPHERE.meadow.fogDensity,
    gradeTint: new THREE.Vector3(...BIOME_ATMOSPHERE.meadow.gradeTint),
    gradeContrast: BIOME_ATMOSPHERE.meadow.gradeContrast,
    gradeSaturation: BIOME_ATMOSPHERE.meadow.gradeSaturation,
    vignetteStrength: BIOME_ATMOSPHERE.meadow.vignetteStrength,
    cavernFactor: 0,
    iblProfile: 'meadow',
  };
}

const _tmpColor = new THREE.Color();
const _tmpVec = new THREE.Vector3();

function sunDirectionFromAngles(elevDeg: number, azimDeg: number, out: THREE.Vector3): THREE.Vector3 {
  const el = THREE.MathUtils.degToRad(elevDeg);
  const az = THREE.MathUtils.degToRad(azimDeg);
  const cosEl = Math.cos(el);
  return out.set(Math.cos(az) * cosEl, Math.sin(el), Math.sin(az) * cosEl).normalize();
}

export function dampAtmosphereToward(
  state: BlendedAtmosphereState,
  biome: AtmosphereBiomeKey,
  tunnelFactor: number,
  waterFactor: number,
  dt: number,
): void {
  const base = BIOME_ATMOSPHERE[biome] ?? BIOME_ATMOSPHERE.meadow;
  const tunnelSpec = BIOME_ATMOSPHERE.tunnel;
  const waterSpec = BIOME_ATMOSPHERE.water;
  const lambda = 4.5;
  const alpha = 1 - Math.exp(-lambda * Math.min(dt, 0.1));

  // Target values combine biome base + water overlay + tunnel enclosure
  _tmpColor.setHex(base.sunColor);
  if (waterFactor > 0.01) {
    _tmpColor.lerp(new THREE.Color(waterSpec.sunColor), waterFactor * 0.6);
  }
  if (tunnelFactor > 0.01) {
    _tmpColor.lerp(new THREE.Color(tunnelSpec.sunColor), tunnelFactor);
  }
  state.sunColor.lerp(_tmpColor, alpha);

  const targetElev = THREE.MathUtils.lerp(base.sunElevationDeg, tunnelSpec.sunElevationDeg, tunnelFactor);
  const targetAzim = THREE.MathUtils.lerp(base.sunAzimuthDeg, tunnelSpec.sunAzimuthDeg, tunnelFactor);
  sunDirectionFromAngles(targetElev, targetAzim, _tmpVec);
  state.sunDir.lerp(_tmpVec, alpha).normalize();

  const targetSunInt = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(base.sunIntensity, waterSpec.sunIntensity, waterFactor * 0.4),
    tunnelSpec.sunIntensity,
    tunnelFactor,
  );
  state.sunIntensity = THREE.MathUtils.lerp(state.sunIntensity, targetSunInt, alpha);

  _tmpColor.setHex(base.hemiSky);
  if (waterFactor > 0.01) _tmpColor.lerp(new THREE.Color(waterSpec.hemiSky), waterFactor * 0.5);
  if (tunnelFactor > 0.01) _tmpColor.lerp(new THREE.Color(tunnelSpec.hemiSky), tunnelFactor);
  state.hemiSky.lerp(_tmpColor, alpha);

  _tmpColor.setHex(base.hemiGround);
  if (waterFactor > 0.01) _tmpColor.lerp(new THREE.Color(waterSpec.hemiGround), waterFactor * 0.45);
  if (tunnelFactor > 0.01) _tmpColor.lerp(new THREE.Color(tunnelSpec.hemiGround), tunnelFactor);
  state.hemiGround.lerp(_tmpColor, alpha);

  const targetHemiInt = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(base.hemiIntensity, waterSpec.hemiIntensity, waterFactor * 0.45),
    tunnelSpec.hemiIntensity,
    tunnelFactor,
  );
  state.hemiIntensity = THREE.MathUtils.lerp(state.hemiIntensity, targetHemiInt, alpha);

  _tmpColor.setHex(base.skyZenith);
  if (waterFactor > 0.01) _tmpColor.lerp(new THREE.Color(waterSpec.skyZenith), waterFactor * 0.5);
  if (tunnelFactor > 0.01) _tmpColor.lerp(new THREE.Color(tunnelSpec.skyZenith), tunnelFactor);
  state.skyZenith.lerp(_tmpColor, alpha);

  _tmpColor.setHex(base.skyHorizon);
  if (waterFactor > 0.01) _tmpColor.lerp(new THREE.Color(waterSpec.skyHorizon), waterFactor * 0.55);
  if (tunnelFactor > 0.01) _tmpColor.lerp(new THREE.Color(tunnelSpec.skyHorizon), tunnelFactor);
  state.skyHorizon.lerp(_tmpColor, alpha);

  _tmpColor.setHex(base.skyGround);
  if (waterFactor > 0.01) _tmpColor.lerp(new THREE.Color(waterSpec.skyGround), waterFactor * 0.45);
  if (tunnelFactor > 0.01) _tmpColor.lerp(new THREE.Color(tunnelSpec.skyGround), tunnelFactor);
  state.skyGround.lerp(_tmpColor, alpha);

  _tmpColor.setHex(base.fogColor);
  if (waterFactor > 0.01) _tmpColor.lerp(new THREE.Color(waterSpec.fogColor), waterFactor * 0.65);
  if (tunnelFactor > 0.01) _tmpColor.lerp(new THREE.Color(tunnelSpec.fogColor), tunnelFactor);
  state.fogColor.lerp(_tmpColor, alpha);

  const targetFogDensity = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(base.fogDensity, waterSpec.fogDensity, waterFactor * 0.6),
    tunnelSpec.fogDensity,
    tunnelFactor,
  );
  state.fogDensity = THREE.MathUtils.lerp(state.fogDensity, targetFogDensity, alpha);

  _tmpVec.set(...base.gradeTint);
  if (waterFactor > 0.01) _tmpVec.lerp(new THREE.Vector3(...waterSpec.gradeTint), waterFactor * 0.6);
  if (tunnelFactor > 0.01) _tmpVec.lerp(new THREE.Vector3(...tunnelSpec.gradeTint), tunnelFactor);
  state.gradeTint.lerp(_tmpVec, alpha);

  const targetContrast = THREE.MathUtils.lerp(base.gradeContrast, tunnelSpec.gradeContrast, tunnelFactor);
  state.gradeContrast = THREE.MathUtils.lerp(state.gradeContrast, targetContrast, alpha);

  const targetSat = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(base.gradeSaturation, waterSpec.gradeSaturation, waterFactor * 0.5),
    tunnelSpec.gradeSaturation,
    tunnelFactor,
  );
  state.gradeSaturation = THREE.MathUtils.lerp(state.gradeSaturation, targetSat, alpha);

  const targetVignette = THREE.MathUtils.lerp(base.vignetteStrength, tunnelSpec.vignetteStrength, tunnelFactor);
  state.vignetteStrength = THREE.MathUtils.lerp(state.vignetteStrength, targetVignette, alpha);

  const targetCavern = Math.max(base.cavernFactor, tunnelFactor);
  state.cavernFactor = THREE.MathUtils.lerp(state.cavernFactor, targetCavern, alpha);

  if (tunnelFactor > 0.55 || biome === 'tunnel' || biome === 'crystal-cave') {
    state.iblProfile = 'cavern';
  } else if (waterFactor > 0.55) {
    state.iblProfile = 'water';
  } else {
    state.iblProfile = base.iblProfile;
  }
}

export function terrainBiomeToAtmosphereKey(biome: TerrainBiomeId): AtmosphereBiomeKey {
  return biome === 'crystal-cavern' ? 'crystal-cave' : biome;
}

const _wSunCol = new THREE.Color();
const _wHemiSky = new THREE.Color();
const _wHemiGround = new THREE.Color();
const _wSkyZen = new THREE.Color();
const _wSkyHor = new THREE.Color();
const _wSkyGnd = new THREE.Color();
const _wFogCol = new THREE.Color();
const _wGradeTint = new THREE.Vector3();

export function dampAtmosphereWeighted(
  state: BlendedAtmosphereState,
  weights: BiomeWeights,
  bridgeFactor: number,
  tunnelFactor: number,
  waterFactor: number,
  dt: number,
): void {
  const entries: Array<[number, BiomeAtmosphereSpec]> = [
    [weights.meadow, BIOME_ATMOSPHERE.meadow],
    [weights.forest, BIOME_ATMOSPHERE.forest],
    [weights.canyon, BIOME_ATMOSPHERE.canyon],
    [weights.crystalCavern, BIOME_ATMOSPHERE['crystal-cave']],
    [weights.frozen, BIOME_ATMOSPHERE.frozen],
    [weights.foundry, BIOME_ATMOSPHERE.foundry],
  ];

  _wSunCol.setRGB(0, 0, 0);
  _wHemiSky.setRGB(0, 0, 0);
  _wHemiGround.setRGB(0, 0, 0);
  _wSkyZen.setRGB(0, 0, 0);
  _wSkyHor.setRGB(0, 0, 0);
  _wSkyGnd.setRGB(0, 0, 0);
  _wFogCol.setRGB(0, 0, 0);
  _wGradeTint.set(0, 0, 0);

  let sunElev = 0;
  let sunAzim = 0;
  let sunInt = 0;
  let hemiInt = 0;
  let fogDensity = 0;
  let gradeContrast = 0;
  let gradeSat = 0;
  let vignette = 0;
  let cavernF = 0;

  for (const [w, spec] of entries) {
    if (w <= 0.0001) continue;
    _tmpColor.setHex(spec.sunColor);
    _wSunCol.r += _tmpColor.r * w;
    _wSunCol.g += _tmpColor.g * w;
    _wSunCol.b += _tmpColor.b * w;

    _tmpColor.setHex(spec.hemiSky);
    _wHemiSky.r += _tmpColor.r * w;
    _wHemiSky.g += _tmpColor.g * w;
    _wHemiSky.b += _tmpColor.b * w;

    _tmpColor.setHex(spec.hemiGround);
    _wHemiGround.r += _tmpColor.r * w;
    _wHemiGround.g += _tmpColor.g * w;
    _wHemiGround.b += _tmpColor.b * w;

    _tmpColor.setHex(spec.skyZenith);
    _wSkyZen.r += _tmpColor.r * w;
    _wSkyZen.g += _tmpColor.g * w;
    _wSkyZen.b += _tmpColor.b * w;

    _tmpColor.setHex(spec.skyHorizon);
    _wSkyHor.r += _tmpColor.r * w;
    _wSkyHor.g += _tmpColor.g * w;
    _wSkyHor.b += _tmpColor.b * w;

    _tmpColor.setHex(spec.skyGround);
    _wSkyGnd.r += _tmpColor.r * w;
    _wSkyGnd.g += _tmpColor.g * w;
    _wSkyGnd.b += _tmpColor.b * w;

    _tmpColor.setHex(spec.fogColor);
    _wFogCol.r += _tmpColor.r * w;
    _wFogCol.g += _tmpColor.g * w;
    _wFogCol.b += _tmpColor.b * w;

    _wGradeTint.x += spec.gradeTint[0] * w;
    _wGradeTint.y += spec.gradeTint[1] * w;
    _wGradeTint.z += spec.gradeTint[2] * w;

    sunElev += spec.sunElevationDeg * w;
    sunAzim += spec.sunAzimuthDeg * w;
    sunInt += spec.sunIntensity * w;
    hemiInt += spec.hemiIntensity * w;
    fogDensity += spec.fogDensity * w;
    gradeContrast += spec.gradeContrast * w;
    gradeSat += spec.gradeSaturation * w;
    vignette += spec.vignetteStrength * w;
    cavernF += spec.cavernFactor * w;
  }

  const bridgeSpec = BIOME_ATMOSPHERE.bridge;
  const waterSpec = BIOME_ATMOSPHERE.water;
  const tunnelSpec = BIOME_ATMOSPHERE.tunnel;

  if (bridgeFactor > 0.01) {
    const bAmt = bridgeFactor * 0.45;
    _wSunCol.lerp(_tmpColor.setHex(bridgeSpec.sunColor), bAmt);
    _wHemiSky.lerp(_tmpColor.setHex(bridgeSpec.hemiSky), bAmt);
    _wSkyZen.lerp(_tmpColor.setHex(bridgeSpec.skyZenith), bAmt);
    _wSkyHor.lerp(_tmpColor.setHex(bridgeSpec.skyHorizon), bAmt);
    _wFogCol.lerp(_tmpColor.setHex(bridgeSpec.fogColor), bAmt);
    sunInt = THREE.MathUtils.lerp(sunInt, bridgeSpec.sunIntensity, bAmt);
    hemiInt = THREE.MathUtils.lerp(hemiInt, bridgeSpec.hemiIntensity, bAmt);
    fogDensity = THREE.MathUtils.lerp(fogDensity, bridgeSpec.fogDensity, bAmt);
  }

  if (waterFactor > 0.01) {
    _wSunCol.lerp(_tmpColor.setHex(waterSpec.sunColor), waterFactor * 0.55);
    _wHemiSky.lerp(_tmpColor.setHex(waterSpec.hemiSky), waterFactor * 0.5);
    _wHemiGround.lerp(_tmpColor.setHex(waterSpec.hemiGround), waterFactor * 0.45);
    _wSkyZen.lerp(_tmpColor.setHex(waterSpec.skyZenith), waterFactor * 0.5);
    _wSkyHor.lerp(_tmpColor.setHex(waterSpec.skyHorizon), waterFactor * 0.55);
    _wSkyGnd.lerp(_tmpColor.setHex(waterSpec.skyGround), waterFactor * 0.45);
    _wFogCol.lerp(_tmpColor.setHex(waterSpec.fogColor), waterFactor * 0.6);
    _wGradeTint.lerp(_tmpVec.set(...waterSpec.gradeTint), waterFactor * 0.55);
    sunInt = THREE.MathUtils.lerp(sunInt, waterSpec.sunIntensity, waterFactor * 0.4);
    hemiInt = THREE.MathUtils.lerp(hemiInt, waterSpec.hemiIntensity, waterFactor * 0.45);
    fogDensity = THREE.MathUtils.lerp(fogDensity, waterSpec.fogDensity, waterFactor * 0.55);
    gradeSat = THREE.MathUtils.lerp(gradeSat, waterSpec.gradeSaturation, waterFactor * 0.5);
  }

  if (tunnelFactor > 0.01) {
    _wSunCol.lerp(_tmpColor.setHex(tunnelSpec.sunColor), tunnelFactor);
    _wHemiSky.lerp(_tmpColor.setHex(tunnelSpec.hemiSky), tunnelFactor);
    _wHemiGround.lerp(_tmpColor.setHex(tunnelSpec.hemiGround), tunnelFactor);
    _wSkyZen.lerp(_tmpColor.setHex(tunnelSpec.skyZenith), tunnelFactor);
    _wSkyHor.lerp(_tmpColor.setHex(tunnelSpec.skyHorizon), tunnelFactor);
    _wSkyGnd.lerp(_tmpColor.setHex(tunnelSpec.skyGround), tunnelFactor);
    _wFogCol.lerp(_tmpColor.setHex(tunnelSpec.fogColor), tunnelFactor);
    _wGradeTint.lerp(_tmpVec.set(...tunnelSpec.gradeTint), tunnelFactor);
    sunElev = THREE.MathUtils.lerp(sunElev, tunnelSpec.sunElevationDeg, tunnelFactor);
    sunAzim = THREE.MathUtils.lerp(sunAzim, tunnelSpec.sunAzimuthDeg, tunnelFactor);
    sunInt = THREE.MathUtils.lerp(sunInt, tunnelSpec.sunIntensity, tunnelFactor);
    hemiInt = THREE.MathUtils.lerp(hemiInt, tunnelSpec.hemiIntensity, tunnelFactor);
    fogDensity = THREE.MathUtils.lerp(fogDensity, tunnelSpec.fogDensity, tunnelFactor);
    gradeContrast = THREE.MathUtils.lerp(gradeContrast, tunnelSpec.gradeContrast, tunnelFactor);
    gradeSat = THREE.MathUtils.lerp(gradeSat, tunnelSpec.gradeSaturation, tunnelFactor);
    vignette = THREE.MathUtils.lerp(vignette, tunnelSpec.vignetteStrength, tunnelFactor);
  }

  const alpha = 1 - Math.exp(-4.5 * Math.min(dt, 0.1));
  state.sunColor.lerp(_wSunCol, alpha);
  sunDirectionFromAngles(sunElev, sunAzim, _tmpVec);
  state.sunDir.lerp(_tmpVec, alpha).normalize();
  state.sunIntensity = THREE.MathUtils.lerp(state.sunIntensity, sunInt, alpha);
  state.hemiSky.lerp(_wHemiSky, alpha);
  state.hemiGround.lerp(_wHemiGround, alpha);
  state.hemiIntensity = THREE.MathUtils.lerp(state.hemiIntensity, hemiInt, alpha);
  state.skyZenith.lerp(_wSkyZen, alpha);
  state.skyHorizon.lerp(_wSkyHor, alpha);
  state.skyGround.lerp(_wSkyGnd, alpha);
  state.fogColor.lerp(_wFogCol, alpha);
  state.fogDensity = THREE.MathUtils.lerp(state.fogDensity, fogDensity, alpha);
  state.gradeTint.lerp(_wGradeTint, alpha);
  state.gradeContrast = THREE.MathUtils.lerp(state.gradeContrast, gradeContrast, alpha);
  state.gradeSaturation = THREE.MathUtils.lerp(state.gradeSaturation, gradeSat, alpha);
  state.vignetteStrength = THREE.MathUtils.lerp(state.vignetteStrength, vignette, alpha);
  state.cavernFactor = THREE.MathUtils.lerp(state.cavernFactor, Math.max(cavernF, tunnelFactor), alpha);

  if (tunnelFactor > 0.55 || weights.dominant === 'crystal-cavern') {
    state.iblProfile = 'cavern';
  } else if (waterFactor > 0.55) {
    state.iblProfile = 'water';
  } else {
    state.iblProfile = BIOME_ATMOSPHERE[terrainBiomeToAtmosphereKey(weights.dominant)].iblProfile;
  }
}

const QUALITY_STORAGE_KEY = 'redstone-quality-tier';

export function resolveInitialQualityTier(isSoftwareGl: boolean): {
  tier: QualityTier;
  explicitOverride: boolean;
} {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('quality')?.toLowerCase();
      if (q === 'high' || q === 'medium' || q === 'low') {
        return { tier: q, explicitOverride: true };
      }
      const saved = window.localStorage.getItem(QUALITY_STORAGE_KEY);
      if (saved === 'high' || saved === 'medium' || saved === 'low') {
        return { tier: saved, explicitOverride: true };
      }
    } catch {
      // ignore storage/URL failures in sandboxed frames
    }
  }

  if (isSoftwareGl) {
    return { tier: 'low', explicitOverride: false };
  }

  if (typeof window !== 'undefined') {
    const isNarrowMobile = window.innerWidth <= 540 || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;
    if (isNarrowMobile || cores <= 4) {
      return { tier: 'medium', explicitOverride: false };
    }
  }

  return { tier: 'high', explicitOverride: false };
}

export function saveQualityTierPreference(tier: QualityTier): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, tier);
  } catch {
    // ignore storage errors
  }
}

export class FrameBudgetMonitor {
  private readonly samples: number[] = [];
  private elapsed = 0;
  private cooldown = 0;
  private autoStepped = false;

  public recordFrame(rawDtSec: number, canDowngrade: boolean, onStepDown: () => void): void {
    const ms = Math.min(Math.max(rawDtSec * 1000, 1), 250);
    this.samples.push(ms);
    this.elapsed += rawDtSec;
    if (this.cooldown > 0) {
      this.cooldown -= rawDtSec;
    }

    if (this.samples.length > 360) {
      this.samples.shift();
    }

    if (!canDowngrade || this.autoStepped || this.cooldown > 0 || this.elapsed < 5.0 || this.samples.length < 45) {
      return;
    }

    let sum = 0;
    for (let i = 0; i < this.samples.length; i++) {
      sum += this.samples[i]!;
    }
    const avgMs = sum / this.samples.length;
    if (avgMs > 28) {
      this.autoStepped = true;
      this.cooldown = 12;
      this.samples.length = 0;
      this.elapsed = 0;
      onStepDown();
    }
  }

  public getAverageFrameMs(): number {
    if (this.samples.length === 0) return 16.7;
    let sum = 0;
    for (let i = 0; i < this.samples.length; i++) sum += this.samples[i]!;
    return sum / this.samples.length;
  }
}

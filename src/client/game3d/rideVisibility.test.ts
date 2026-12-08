import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BIOME_ATMOSPHERE,
  RIDE_VISIBILITY_FLOOR,
  applyRideVisibilityFloor,
  createBlendedAtmosphereState,
  dampAtmosphereWeighted,
} from './quality';
import { contrastRatio, getContrastingHazardColor, type HazardAction } from './hazardLanguage';
import { EndlessTrackManager } from './endlessTrack';

describe('ride visibility floor', () => {
  it('defines the required renderer and headlamp minimums', () => {
    expect(RIDE_VISIBILITY_FLOOR.minToneMappingExposure).toBeGreaterThanOrEqual(1.15);
    expect(RIDE_VISIBILITY_FLOOR.headlampOutsideTunnel).toBeGreaterThanOrEqual(2.0);
    expect(RIDE_VISIBILITY_FLOOR.headlampInsideTunnel).toBeGreaterThanOrEqual(3.4);
    expect(RIDE_VISIBILITY_FLOOR.headlampRange).toBe(30);
    expect(RIDE_VISIBILITY_FLOOR.headlampAheadMeters).toBeGreaterThanOrEqual(6);
    expect(RIDE_VISIBILITY_FLOOR.headlampAheadMeters).toBeLessThanOrEqual(8);
  });

  it('keeps every biome atmosphere inside the riding limits without mutating its input', () => {
    for (const spec of Object.values(BIOME_ATMOSPHERE)) {
      const state = createBlendedAtmosphereState();
      state.sunIntensity = spec.sunIntensity;
      state.hemiIntensity = spec.hemiIntensity;
      state.fogDensity = spec.fogDensity;
      state.vignetteStrength = spec.vignetteStrength;
      const floored = applyRideVisibilityFloor(state);

      expect(floored).not.toBe(state);
      expect(floored.sunIntensity).toBeGreaterThanOrEqual(1.3);
      expect(floored.hemiIntensity).toBeGreaterThanOrEqual(0.95);
      expect(floored.fogDensity).toBeLessThanOrEqual(0.0045);
      expect(floored.vignetteStrength).toBeLessThanOrEqual(0.16);
      expect(floored.fogColor.getHex()).toBe(state.fogColor.getHex());
    }
  });

  it('keeps tunnel and water overlay blends above the same floor', () => {
    const weights = { meadow: 1, forest: 0, canyon: 0, crystalCavern: 0, frozen: 0, foundry: 0, dominant: 'meadow' as const };
    const overlays: Array<[tunnel: number, water: number]> = [[1, 0], [0, 1], [1, 1]];
    for (const [tunnel, water] of overlays) {
      const state = createBlendedAtmosphereState();
      dampAtmosphereWeighted(state, weights, 0, tunnel, water, 0.1);
      const floored = applyRideVisibilityFloor(state);
      expect(floored.sunIntensity).toBeGreaterThanOrEqual(1.3);
      expect(floored.hemiIntensity).toBeGreaterThanOrEqual(0.95);
      expect(floored.fogDensity).toBeLessThanOrEqual(0.0045);
      expect(floored.vignetteStrength).toBeLessThanOrEqual(0.16);
    }
  });
});

describe('hazard-to-fog contrast', () => {
  it('keeps every action colour at or above 3:1 against every biome fog colour', () => {
    const actions: HazardAction[] = ['JUMP', 'DUCK', 'STEER'];
    for (const spec of Object.values(BIOME_ATMOSPHERE)) {
      for (const action of actions) {
        const hazardColor = getContrastingHazardColor(action, spec.fogColor);
        expect(contrastRatio(hazardColor, spec.fogColor)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('open tunnel arches', () => {
  it('uses open arch ribs and has no solid tunnel roof shell', () => {
    const manager = new EndlessTrackManager();
    try {
      let tunnelChunks: typeof manager.chunks = [];
      for (let seed = 0; seed < 20 && tunnelChunks.length === 0; seed++) {
        manager.startNewExpedition(`visibility-ribs-${seed}`);
        tunnelChunks = manager.chunks.filter((chunk) => chunk.isTunnel);
      }
      expect(tunnelChunks.length).toBeGreaterThan(0);

      for (const chunk of tunnelChunks) {
        const meshes: THREE.Mesh[] = [];
        chunk.group.traverse((object) => {
          if (object instanceof THREE.Mesh) meshes.push(object);
        });
        expect(meshes.some((mesh) => mesh.name === 'open-tunnel-arch-ribs')).toBe(true);
        expect(
          meshes.some((mesh) => {
            const parameters = (mesh.geometry as THREE.CylinderGeometry).parameters;
            return mesh.geometry.type === 'CylinderGeometry' && Math.max(parameters.radiusTop ?? 0, parameters.radiusBottom ?? 0) > 5;
          }),
        ).toBe(false);
      }
    } finally {
      manager.dispose();
    }
  });
});

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  type BiomeWeights,
  type TerrainBiomeId,
  evaluateBiomeWeightsAtDistance,
  evaluateTracksideTerrain,
  hashCoords2D,
} from '../../shared/terrain';
import { TrackChunk } from './endlessTrack';
import { PbrTextureBank, enhanceWindSwayMaterial } from './textures';
import { normalizeAndMergeParts } from './trackGeometry';

const ROWS = 17;
const LATERAL_OFFSETS: readonly number[] = [
  -46, -42, -32, -23, -15.5, -10.5, -7.2, -5.0, -3.5, -2.5, -1.65, -0.75,
  0,
  0.75, 1.65, 2.5, 3.5, 5.0, 7.2, 10.5, 15.5, 23, 32, 42, 46,
];
const COLS = LATERAL_OFFSETS.length; // 25
const VERT_COUNT = ROWS * COLS; // 425 verts, 768 tris per chunk
const POOL_SIZE = 9;

const UP = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
const _t = new THREE.Vector3();
const _r = new THREE.Vector3();
const _mtx = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3();
const _eul = new THREE.Euler();
const _col = new THREE.Color();

interface TerrainChunkSlot {
  assignedChunkIndex: number;
  endDist: number;
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  posAttr: THREE.BufferAttribute;
  normAttr: THREE.BufferAttribute;
  uvAttr: THREE.BufferAttribute;
  biomeAAttr: THREE.BufferAttribute;
  biomeBAttr: THREE.BufferAttribute;
}

export function buildBiomeTerrainMaterial(
  textures: PbrTextureBank | undefined,
): THREE.MeshStandardMaterial {
  const grassMap = textures ? textures.grass.map.clone() : null;
  const grassNorm = textures ? textures.grass.normalMap.clone() : null;
  const grassRough = textures ? textures.grass.roughnessMap.clone() : null;
  if (grassMap) grassMap.needsUpdate = true;
  if (grassNorm) grassNorm.needsUpdate = true;
  if (grassRough) grassRough.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: grassMap,
    normalMap: grassNorm,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: grassRough,
    roughness: 0.9,
    metalness: 0.02,
  });

  if (!textures) return mat;

  mat.userData.ownedTextures = [grassMap, grassNorm, grassRough].filter(Boolean);
  mat.customProgramCacheKey = () => 'redstone_biome_terrain_r4_v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRockAlbedo = { value: textures.rock.map };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aBiomeA;
attribute vec4 aBiomeB;
varying vec3 vBiomeWorldPos;
varying vec3 vBiomeWorldNorm;
varying vec4 vBiomeA;
varying vec4 vBiomeB;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 bWp = modelMatrix * vec4(transformed, 1.0);
vBiomeWorldPos = bWp.xyz;
vBiomeWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
vBiomeA = aBiomeA;
vBiomeB = aBiomeB;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uRockAlbedo;
varying vec3 vBiomeWorldPos;
varying vec3 vBiomeWorldNorm;
varying vec4 vBiomeA;
varying vec4 vBiomeB;

float r4Hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float r4Noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = r4Hash2(i);
  float b = r4Hash2(i + vec2(1.0, 0.0));
  float c = r4Hash2(i + vec2(0.0, 1.0));
  float d = r4Hash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vBiomeWorldPos.xz * 0.14 );
  diffuseColor *= sampledDiffuseColor;
#endif
float macroA = r4Noise2(vBiomeWorldPos.xz * 0.042);
float macroB = r4Noise2(vBiomeWorldPos.xz * 0.16 + vec2(19.7, 7.3));
float macroMix = macroA * 0.65 + macroB * 0.35;
float rockDetail = texture2D(uRockAlbedo, vBiomeWorldPos.xz * 0.16).r;

// 6-Biome ground palettes (authored in linear RGB working space)
vec3 meadowCol = diffuseColor.rgb * mix(vec3(0.76, 0.94, 0.68), vec3(1.14, 1.10, 0.84), macroMix);
vec3 forestCol = diffuseColor.rgb * mix(vec3(0.32, 0.56, 0.30), vec3(0.56, 0.72, 0.38), macroMix);

// Terraced terracotta sandstone strata for Red Canyon
float strata = sin(vBiomeWorldPos.y * 1.95 + macroA * 3.4) * 0.5 + 0.5;
vec3 canyonBase = mix(vec3(0.36, 0.085, 0.024), vec3(0.68, 0.28, 0.095), strata * 0.72 + macroB * 0.28);
vec3 canyonCol = canyonBase * (0.72 + rockDetail * 0.56);

// Bioluminescent slate & mineral blue basalt for Crystal Cavern
vec3 cavernCol = mix(vec3(0.082, 0.125, 0.205), vec3(0.165, 0.235, 0.340), macroMix) * (0.76 + rockDetail * 0.48);

// Alpine snow & glacial blue ice tint for Frozen Depths
vec3 frozenCol = mix(vec3(0.24, 0.48, 0.74), vec3(0.86, 0.94, 1.00), smoothstep(0.30, 0.70, macroMix));

// Scorched volcanic basalt & blazing magma veins for Nether Foundry
float lavaRidges = 1.0 - abs(r4Noise2(vBiomeWorldPos.xz * 0.11 + vec2(3.1, 8.7)) * 2.0 - 1.0);
float lavaCrack = smoothstep(0.76, 0.94, lavaRidges) * (1.0 - vBiomeB.z * 0.75);
vec3 foundryCol = mix(vec3(0.075, 0.052, 0.058), vec3(0.165, 0.088, 0.064), macroMix) * (0.76 + rockDetail * 0.48);
foundryCol = mix(foundryCol, vec3(1.18, 0.32, 0.04), lavaCrack);

vec3 groundCol =
  meadowCol * vBiomeA.x +
  forestCol * vBiomeA.y +
  canyonCol * vBiomeA.z +
  cavernCol * vBiomeA.w +
  frozenCol * vBiomeB.x +
  foundryCol * vBiomeB.y;

// Triplanar cliff rock projection above slope threshold
float slopeMask = smoothstep(0.84, 0.50, abs(vBiomeWorldNorm.y));
if (slopeMask > 0.01) {
  vec3 blendW = pow(abs(vBiomeWorldNorm), vec3(3.0));
  blendW /= max(blendW.x + blendW.y + blendW.z, 0.0001);
  vec3 rockTex =
    texture2D(uRockAlbedo, vBiomeWorldPos.zy * 0.14).rgb * blendW.x +
    texture2D(uRockAlbedo, vBiomeWorldPos.xz * 0.14).rgb * blendW.y +
    texture2D(uRockAlbedo, vBiomeWorldPos.xy * 0.14).rgb * blendW.z;

  vec3 cliffTint =
    vec3(0.76, 0.88, 0.72) * vBiomeA.x +
    vec3(0.58, 0.68, 0.54) * vBiomeA.y +
    vec3(1.52, 0.64, 0.28) * vBiomeA.z +
    vec3(0.52, 0.74, 1.04) * vBiomeA.w +
    vec3(0.62, 0.86, 1.15) * vBiomeB.x +
    vec3(0.54, 0.31, 0.26) * vBiomeB.y;

  vec3 cliffCol = rockTex * cliffTint;
  if (vBiomeA.z > 0.05) {
    cliffCol = mix(cliffCol, canyonCol * 0.96, vBiomeA.z * 0.52);
  }
  groundCol = mix(groundCol, cliffCol, slopeMask);
}

// Track-bed contact AO & gorge bed depth shadow
float aoShade = (1.0 - vBiomeB.z * 0.34) * (1.0 - vBiomeB.w * 0.22);
diffuseColor.rgb = groundCol * aoShade;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
float wetIce = clamp(vBiomeB.x * 0.62 + vBiomeA.w * 0.35 + vBiomeB.w * 0.35, 0.0, 1.0);
roughnessFactor = mix(roughnessFactor, 0.30, wetIce);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (vBiomeB.y > 0.05) {
  float eRidge = 1.0 - abs(r4Noise2(vBiomeWorldPos.xz * 0.11 + vec2(3.1, 8.7)) * 2.0 - 1.0);
  float eLava = smoothstep(0.82, 0.96, eRidge) * (1.0 - vBiomeB.z * 0.7);
  totalEmissiveRadiance += vec3(1.35, 0.32, 0.05) * (eLava * vBiomeB.y);
}`,
      );
  };
  mat.needsUpdate = true;
  return mat;
}

export class TerrainCorridorManager {
  public readonly group = new THREE.Group();

  private readonly pool: TerrainChunkSlot[] = [];
  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  // Global pooled biome landmark InstancedMeshes (updated only when active chunks change)
  private readonly trunkInst: THREE.InstancedMesh;
  private readonly canopyInst: THREE.InstancedMesh;
  private readonly pineInst: THREE.InstancedMesh;
  private readonly hoodooInst: THREE.InstancedMesh;
  private readonly crystalInst: THREE.InstancedMesh;
  private readonly iceSpireInst: THREE.InstancedMesh;
  private readonly obsidianInst: THREE.InstancedMesh;
  private readonly magmaInst: THREE.InstancedMesh;

  private lastSignature = '';
  private lastForcedBiome: TerrainBiomeId | undefined = undefined;

  constructor(
    textures?: PbrTextureBank,
    windTimeUniform: { value: number } = { value: 0 },
  ) {
    this.terrainMat = buildBiomeTerrainMaterial(textures);
    this.sharedMats.push(this.terrainMat);

    // Pre-build reusable shared index buffer for all corridor strip slots
    const indices: number[] = [];
    for (let r = 0; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS - 1; c++) {
        const a = r * COLS + c;
        const b = a + 1;
        const d = (r + 1) * COLS + c;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }

    for (let s = 0; s < POOL_SIZE; s++) {
      const geo = new THREE.BufferGeometry();
      const posArr = new Float32Array(VERT_COUNT * 3);
      const normArr = new Float32Array(VERT_COUNT * 3);
      const uvArr = new Float32Array(VERT_COUNT * 2);
      const biomeAArr = new Float32Array(VERT_COUNT * 4);
      const biomeBArr = new Float32Array(VERT_COUNT * 4);

      const posAttr = new THREE.BufferAttribute(posArr, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      const normAttr = new THREE.BufferAttribute(normArr, 3);
      normAttr.setUsage(THREE.DynamicDrawUsage);
      const uvAttr = new THREE.BufferAttribute(uvArr, 2);
      uvAttr.setUsage(THREE.DynamicDrawUsage);
      const biomeAAttr = new THREE.BufferAttribute(biomeAArr, 4);
      biomeAAttr.setUsage(THREE.DynamicDrawUsage);
      const biomeBAttr = new THREE.BufferAttribute(biomeBArr, 4);
      biomeBAttr.setUsage(THREE.DynamicDrawUsage);

      geo.setAttribute('position', posAttr);
      geo.setAttribute('normal', normAttr);
      geo.setAttribute('uv', uvAttr);
      geo.setAttribute('aBiomeA', biomeAAttr);
      geo.setAttribute('aBiomeB', biomeBAttr);
      geo.setIndex(indices);

      const mesh = new THREE.Mesh(geo, this.terrainMat);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);

      this.pool.push({
        assignedChunkIndex: -1,
        endDist: -Infinity,
        mesh,
        geo,
        posAttr,
        normAttr,
        uvAttr,
        biomeAAttr,
        biomeBAttr,
      });
    }

    // ── Global Biome Landmark Geometries & Materials ──────────────────────────
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 6.5, 7);
    this.sharedGeos.push(trunkGeo);
    const trunkMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0xc29e88,
          map: textures.bark.map,
          normalMap: textures.bark.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: textures.bark.roughnessMap,
          roughness: 0.92,
        })
      : new THREE.MeshStandardMaterial({ color: 0x694532, roughness: 0.92 });
    this.sharedMats.push(trunkMat);

    const p1 = new THREE.PlaneGeometry(5.0, 4.2);
    const p2 = new THREE.PlaneGeometry(5.0, 4.2);
    p2.rotateY(Math.PI * 0.5);
    const canopyGeo = mergeGeometries([p1, p2], false) ?? new THREE.DodecahedronGeometry(2.2, 1);
    p1.dispose();
    p2.dispose();
    this.sharedGeos.push(canopyGeo);
    const canopyMat = textures?.foliageCardMap
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: textures.foliageCardMap,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.78,
        })
      : new THREE.MeshStandardMaterial({ color: 0x4b9448, roughness: 0.85 });
    if (textures?.foliageCardMap) {
      enhanceWindSwayMaterial(canopyMat, windTimeUniform, 0.075);
    }
    this.sharedMats.push(canopyMat);

    const pineGeo = new THREE.ConeGeometry(2.5, 4.4, 7);
    this.sharedGeos.push(pineGeo);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02 });
    this.sharedMats.push(pineMat);

    // Red Canyon terracotta hoodoo / stepped mesa tower
    const hoodooGeo = normalizeAndMergeParts(
      [
        { geo: new THREE.CylinderGeometry(1.9, 2.6, 3.6, 7), pos: [0, 1.6, 0] },
        { geo: new THREE.CylinderGeometry(1.25, 1.7, 3.2, 7), pos: [0.18, 4.6, -0.1] },
        { geo: new THREE.CylinderGeometry(1.55, 1.15, 1.4, 7), pos: [0.1, 6.6, 0] },
      ],
      this.sharedGeos,
    );
    const hoodooMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0xff9d66,
          emissive: 0x381205,
          emissiveIntensity: 0.16,
          map: textures.rock.map,
          normalMap: textures.rock.normalMap,
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughnessMap: textures.rock.roughnessMap,
          roughness: 0.88,
        })
      : new THREE.MeshStandardMaterial({ color: 0xd96b3e, roughness: 0.88 });
    this.sharedMats.push(hoodooMat);

    // Crystal cluster monolith (Crystal Cavern, Meadow, Canyon veins)
    const crystalGeo = normalizeAndMergeParts(
      [
        { geo: new THREE.CylinderGeometry(0.24, 0.66, 3.6, 6), pos: [0, 1.6, 0] },
        { geo: new THREE.ConeGeometry(0.24, 0.78, 6), pos: [0, 3.78, 0] },
        { geo: new THREE.CylinderGeometry(0.16, 0.42, 2.4, 6), pos: [0.58, 1.1, 0.25], rot: [0.22, 0.4, -0.35] },
      ],
      this.sharedGeos,
    );
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: 0x102830,
      emissiveIntensity: 0.32,
      roughness: 0.16,
      metalness: 0.1,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    this.sharedMats.push(crystalMat);

    // Frozen Depths faceted glacial ice spire
    const iceGeo = normalizeAndMergeParts(
      [
        { geo: new THREE.ConeGeometry(1.35, 6.2, 6), pos: [0, 2.9, 0] },
        { geo: new THREE.ConeGeometry(0.82, 4.1, 5), pos: [-0.85, 1.9, 0.35], rot: [0.15, 0.4, 0.28] },
        { geo: new THREE.ConeGeometry(0.75, 3.5, 5), pos: [0.8, 1.6, -0.3], rot: [-0.14, 0.2, -0.25] },
      ],
      this.sharedGeos,
    );
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xa8ebff,
      emissive: 0x16556e,
      emissiveIntensity: 0.22,
      roughness: 0.12,
      metalness: 0.05,
      clearcoat: 0.95,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.92,
    });
    this.sharedMats.push(iceMat);

    // Nether Foundry obsidian pylon & glowing magma crystal core
    const obsidianGeo = normalizeAndMergeParts(
      [
        { geo: new THREE.CylinderGeometry(0.75, 1.45, 6.4, 6), pos: [0, 3.0, 0] },
        { geo: new THREE.BoxGeometry(1.7, 0.55, 1.7), pos: [0, 4.9, 0], rot: [0, 0.4, 0] },
      ],
      this.sharedGeos,
    );
    const obsidianMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0x524148,
          emissive: 0x220a04,
          emissiveIntensity: 0.22,
          map: textures.rock.map,
          normalMap: textures.rock.normalMap,
          roughnessMap: textures.rock.roughnessMap,
          roughness: 0.72,
          metalness: 0.22,
        })
      : new THREE.MeshStandardMaterial({ color: 0x45353c, roughness: 0.76, metalness: 0.22 });
    this.sharedMats.push(obsidianMat);

    const magmaGeo = new THREE.OctahedronGeometry(0.72, 0);
    this.sharedGeos.push(magmaGeo);
    const magmaMat = new THREE.MeshStandardMaterial({
      color: 0xff6b24,
      emissive: 0xff4510,
      emissiveIntensity: 1.35,
      roughness: 0.24,
    });
    this.sharedMats.push(magmaMat);

    const makeGlobalInst = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, castShadow: boolean) => {
      const im = new THREE.InstancedMesh(geo, mat, cap);
      im.castShadow = castShadow;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      im.visible = false;
      this.group.add(im);
      return im;
    };

    this.trunkInst = makeGlobalInst(trunkGeo, trunkMat, 96, true);
    this.canopyInst = makeGlobalInst(canopyGeo, canopyMat, 64, false);
    this.pineInst = makeGlobalInst(pineGeo, pineMat, 128, true);
    this.hoodooInst = makeGlobalInst(hoodooGeo, hoodooMat, 64, true);
    this.crystalInst = makeGlobalInst(crystalGeo, crystalMat, 80, false);
    this.iceSpireInst = makeGlobalInst(iceGeo, iceMat, 64, true);
    this.obsidianInst = makeGlobalInst(obsidianGeo, obsidianMat, 64, true);
    this.magmaInst = makeGlobalInst(magmaGeo, magmaMat, 64, false);
  }

  public reset(): void {
    this.lastSignature = '';
    this.lastForcedBiome = undefined;
    for (const slot of this.pool) {
      slot.assignedChunkIndex = -1;
      slot.endDist = -Infinity;
      slot.mesh.visible = false;
    }
    for (const im of [
      this.trunkInst,
      this.canopyInst,
      this.pineInst,
      this.hoodooInst,
      this.crystalInst,
      this.iceSpireInst,
      this.obsidianInst,
      this.magmaInst,
    ]) {
      im.count = 0;
      im.visible = false;
    }
  }

  public syncChunks(
    chunks: readonly TrackChunk[],
    seedNum: number,
    playerDist = -Infinity,
    forcedBiome?: TerrainBiomeId,
  ): void {
    const signature = `${forcedBiome ?? 'auto'}:${chunks.map((c) => c.index).join(',')}`;
    if (forcedBiome !== this.lastForcedBiome) {
      this.lastForcedBiome = forcedBiome;
      for (const slot of this.pool) {
        slot.assignedChunkIndex = -1;
        slot.endDist = -Infinity;
        slot.mesh.visible = false;
      }
    }
    if (signature !== this.lastSignature) {
      this.lastSignature = signature;
      const activeSet = new Set<number>(chunks.map((c) => c.index));

      // 1. Release slots whose chunks scrolled out behind player
      for (const slot of this.pool) {
        if (slot.assignedChunkIndex >= 0 && !activeSet.has(slot.assignedChunkIndex)) {
          slot.assignedChunkIndex = -1;
          slot.endDist = -Infinity;
          slot.mesh.visible = false;
        }
      }

      // 2. Populate newly streamed chunks into free pool slots
      for (const chunk of chunks) {
        let slot = this.pool.find((s) => s.assignedChunkIndex === chunk.index);
        if (!slot) {
          slot = this.pool.find((s) => s.assignedChunkIndex === -1);
          if (slot) {
            slot.assignedChunkIndex = chunk.index;
            slot.endDist = chunk.endDist;
            this.populateSlotGeometry(slot, chunk, seedNum, forcedBiome);
          }
        }
      }

      // 3. Rebuild global pooled biome landmarks across active outdoor chunks
      this.rebuildLandmarks(chunks, seedNum, forcedBiome);
    }

    for (const slot of this.pool) {
      if (slot.assignedChunkIndex < 0) {
        slot.mesh.visible = false;
      } else {
        slot.mesh.visible = slot.endDist >= playerDist - 24;
      }
    }
  }

  private populateSlotGeometry(
    slot: TerrainChunkSlot,
    chunk: TrackChunk,
    seedNum: number,
    forcedBiome?: TerrainBiomeId,
  ): void {
    const { curve, startDist, length, type, isWater, isTunnel } = chunk;
    const isBridge = type === 'bridge';
    const isChunkZero = chunk.index === 0;

    const posArr = slot.posAttr.array as Float32Array;
    const uvArr = slot.uvAttr.array as Float32Array;
    const biomeAArr = slot.biomeAAttr.array as Float32Array;
    const biomeBArr = slot.biomeBAttr.array as Float32Array;

    for (let r = 0; r < ROWS; r++) {
      const rawU = r / (ROWS - 1);
      // Chunk 0 overlaps Home Base ground up to ~44 m; build only a tucked transition skirt (u = 0.82..1.0)
      const u = isChunkZero ? 0.82 + rawU * 0.18 : rawU;
      const dist = startDist + u * length;
      const weights = forcedBiome
        ? createForcedBiomeWeights(forcedBiome)
        : evaluateBiomeWeightsAtDistance(dist, seedNum);

      curve.getPointAt(u, _p);
      curve.getTangentAt(u, _t).normalize();
      _r.crossVectors(_t, UP);
      if (_r.lengthSq() < 0.0001) _r.set(1, 0, 0);
      else _r.normalize();

      // Taper bridge gorge up smoothly at chunk ends so adjacent non-bridge chunks join seamlessly
      const bridgeMask = isBridge ? smoothRamp(0.03, 0.16, u) * (1 - smoothRamp(0.84, 0.97, u)) : 0;
      // Tuck chunk 0 skirt softly beneath Home Base meadow (-0.28 -> 0.0 at seam u = 1.0)
      const chunk0SkirtDip = isChunkZero ? (1 - rawU) * -0.32 : 0;

      for (let c = 0; c < COLS; c++) {
        const lat = LATERAL_OFFSETS[c]!;
        const wx = _p.x + _r.x * lat;
        const wz = _p.z + _r.z * lat;

        const evalSample = evaluateTracksideTerrain({
          seedNum,
          worldX: wx,
          worldZ: wz,
          trackY: _p.y,
          lateralDist: lat,
          isBridge: bridgeMask > 0.01,
          isWater,
          isTunnel,
          weights,
        });

        let finalY = evalSample.y;
        if (isBridge && bridgeMask < 0.999) {
          const flatEval = evaluateTracksideTerrain({
            seedNum,
            worldX: wx,
            worldZ: wz,
            trackY: _p.y,
            lateralDist: lat,
            isBridge: false,
            isWater: false,
            isTunnel: false,
            weights,
          });
          finalY = flatEval.y + (evalSample.y - flatEval.y) * bridgeMask;
        }
        finalY += chunk0SkirtDip;
        // Ground outermost rim columns down below the horizon plane to eliminate floating ridge undersides on curves
        if (c === 0 || c === COLS - 1) {
          finalY = Math.min(finalY - 24, _p.y - 24);
        }

        const vIdx = r * COLS + c;
        const p3 = vIdx * 3;
        posArr[p3] = wx;
        posArr[p3 + 1] = finalY;
        posArr[p3 + 2] = wz;

        const u2 = vIdx * 2;
        uvArr[u2] = wx * 0.14;
        uvArr[u2 + 1] = wz * 0.14;

        const b4 = vIdx * 4;
        biomeAArr[b4] = weights.meadow;
        biomeAArr[b4 + 1] = weights.forest;
        biomeAArr[b4 + 2] = weights.canyon;
        biomeAArr[b4 + 3] = weights.crystalCavern;

        biomeBArr[b4] = weights.frozen;
        biomeBArr[b4 + 1] = weights.foundry;
        biomeBArr[b4 + 2] = evalSample.trackAo;
        biomeBArr[b4 + 3] = evalSample.isGorge * bridgeMask;
      }
    }

    slot.posAttr.needsUpdate = true;
    slot.uvAttr.needsUpdate = true;
    slot.biomeAAttr.needsUpdate = true;
    slot.biomeBAttr.needsUpdate = true;
    slot.geo.computeVertexNormals();
    slot.geo.computeBoundingSphere();
  }

  private rebuildLandmarks(
    chunks: readonly TrackChunk[],
    seedNum: number,
    forcedBiome?: TerrainBiomeId,
  ): void {
    let trunkCount = 0;
    let canopyCount = 0;
    let pineCount = 0;
    let hoodooCount = 0;
    let crystalCount = 0;
    let iceCount = 0;
    let obsidianCount = 0;
    let magmaCount = 0;

    const leafShades = [0x6fd468, 0x8be278, 0x5ab858];
    const pineShades = [0x2c6b42, 0x387d4b, 0x255a37];
    const frozenPineShades = [0x89c4c9, 0xa8dbe0, 0x6ba7b0];
    const crystalCols = [0x54ebff, 0x3cf5a9, 0xff943d];

    const pushInst = (
      im: THREE.InstancedMesh,
      idx: number,
      x: number,
      y: number,
      z: number,
      rx: number,
      ry: number,
      rz: number,
      sx: number,
      sy: number,
      sz: number,
      colorHex?: number,
    ): boolean => {
      if (idx >= im.instanceMatrix.count) return false;
      _pos.set(x, y, z);
      _eul.set(rx, ry, rz);
      _quat.setFromEuler(_eul);
      _scl.set(sx, sy, sz);
      _mtx.compose(_pos, _quat, _scl);
      im.setMatrixAt(idx, _mtx);
      if (colorHex !== undefined) {
        _col.setHex(colorHex);
        im.setColorAt(idx, _col);
      }
      return true;
    };

    for (const chunk of chunks) {
      if (chunk.index < 1 || chunk.isTunnel || chunk.type === 'bridge') continue;
      const { curve, startDist, length, isWater } = chunk;
      const propCount = 8;

      for (let i = 0; i < propCount; i++) {
        const u = (i + 0.5) / propCount;
        const dist = startDist + u * length;
        const weights = forcedBiome
          ? createForcedBiomeWeights(forcedBiome)
          : evaluateBiomeWeightsAtDistance(dist, seedNum);
        const biome = weights.dominant;

        curve.getPointAt(u, _p);
        curve.getTangentAt(u, _t).normalize();
        _r.crossVectors(_t, UP).normalize();

        const side = i % 2 === 0 ? 1 : -1;
        const jitter = hashCoords2D(chunk.index * 19 + i, seedNum & 0xffff, 71);
        const latAbs = (isWater ? 6.6 : 5.4) + (i % 3) * 4.6 + jitter * 3.8;
        const lat = side * latAbs;
        const px = _p.x + _r.x * lat;
        const pz = _p.z + _r.z * lat;

        const ground = evaluateTracksideTerrain({
          seedNum,
          worldX: px,
          worldZ: pz,
          trackY: _p.y,
          lateralDist: lat,
          isBridge: false,
          isWater,
          isTunnel: false,
          weights,
        });
        const py = ground.y - 0.18;

        if (biome === 'canyon') {
          if (i % 3 === 0) {
            if (pushInst(this.crystalInst, crystalCount, px, py, pz, 0.1 * side, i * 0.9, 0.08 * side, 0.95, 1.0 + jitter * 0.4, 0.95, 0x38d6ce)) {
              crystalCount++;
            }
          } else {
            const sc = 0.85 + jitter * 0.75;
            if (pushInst(this.hoodooInst, hoodooCount, px, py, pz, 0, jitter * Math.PI * 2, 0, sc, sc * (0.9 + (i % 2) * 0.35), sc)) {
              hoodooCount++;
            }
          }
        } else if (biome === 'crystal-cavern') {
          const col = crystalCols[i % crystalCols.length]!;
          const sc = 1.05 + jitter * 0.85;
          if (pushInst(this.crystalInst, crystalCount, px, py, pz, 0.12 * side, i * 1.1, -0.14 * side, sc, sc * 1.25, sc, col)) {
            crystalCount++;
          }
        } else if (biome === 'frozen') {
          if (i % 2 === 0) {
            const sc = 0.85 + jitter * 0.7;
            if (pushInst(this.iceSpireInst, iceCount, px, py, pz, 0.06 * side, jitter * Math.PI * 2, 0, sc, sc * 1.15, sc)) {
              iceCount++;
            }
          } else {
            const h = 5.8 + (i % 3) * 1.3;
            if (pushInst(this.trunkInst, trunkCount, px, py + h * 0.45, pz, 0, 0, 0, 0.9, h / 6.5, 0.9)) trunkCount++;
            const fCol = frozenPineShades[i % frozenPineShades.length]!;
            if (pushInst(this.pineInst, pineCount, px, py + h * 0.7, pz, 0, 0, 0, 0.95, 1.0, 0.95, fCol)) pineCount++;
            if (pushInst(this.pineInst, pineCount, px, py + h * 1.04, pz, 0, 0, 0, 0.72, 0.88, 0.72, fCol)) pineCount++;
          }
        } else if (biome === 'foundry') {
          const sc = 0.9 + jitter * 0.65;
          if (pushInst(this.obsidianInst, obsidianCount, px, py, pz, 0.05 * side, jitter * Math.PI * 2, 0, sc, sc * 1.1, sc)) {
            obsidianCount++;
            if (pushInst(this.magmaInst, magmaCount, px, py + 5.65 * sc, pz, i * 0.4, i * 0.7, 0, sc, sc, sc)) {
              magmaCount++;
            }
          }
        } else {
          // Meadow & Pine Forest
          if (i % 4 === 0 && !isWater && biome === 'meadow') {
            if (pushInst(this.crystalInst, crystalCount, px, py, pz, 0.12 * side, i, 0.08 * side, 0.9, 1.0 + (i % 2) * 0.3, 0.9, i % 2 === 0 ? 0x3cf5a9 : 0xff943d)) {
              crystalCount++;
            }
          } else {
            const h = 4.9 + (i % 4) * 0.95;
            if (pushInst(this.trunkInst, trunkCount, px, py + h * 0.45, pz, 0, 0, 0, 1, h / 6.5, 1)) trunkCount++;
            if (biome === 'forest' || i % 2 === 0) {
              const pCol = pineShades[i % pineShades.length]!;
              if (pushInst(this.pineInst, pineCount, px, py + h * 0.76, pz, 0, 0, 0, 1.0, 1.0, 1.0, pCol)) pineCount++;
              if (pushInst(this.pineInst, pineCount, px, py + h * 1.12, pz, 0, 0, 0, 0.76, 0.86, 0.76, pineShades[(i + 1) % pineShades.length]!)) pineCount++;
            } else {
              if (pushInst(this.canopyInst, canopyCount, px, py + h * 0.88, pz, 0, i * 1.1, 0, 1.12, 0.96, 1.12, leafShades[i % leafShades.length]!)) canopyCount++;
            }
          }
        }
      }
    }

    const finalize = (im: THREE.InstancedMesh, count: number, hasColor: boolean) => {
      im.count = count;
      im.visible = count > 0;
      if (count > 0) {
        im.instanceMatrix.needsUpdate = true;
        if (hasColor && im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    };

    finalize(this.trunkInst, trunkCount, false);
    finalize(this.canopyInst, canopyCount, true);
    finalize(this.pineInst, pineCount, true);
    finalize(this.hoodooInst, hoodooCount, false);
    finalize(this.crystalInst, crystalCount, true);
    finalize(this.iceSpireInst, iceCount, false);
    finalize(this.obsidianInst, obsidianCount, false);
    finalize(this.magmaInst, magmaCount, false);
  }

  public dispose(): void {
    this.reset();
    for (const slot of this.pool) {
      slot.geo.dispose();
    }
    this.pool.length = 0;
    for (const g of this.sharedGeos) g.dispose();
    this.sharedGeos.length = 0;
    for (const m of this.sharedMats) {
      const owned = m.userData.ownedTextures as THREE.Texture[] | undefined;
      if (owned) {
        for (const t of owned) t.dispose();
      }
      m.dispose();
    }
    this.sharedMats.length = 0;
  }
}

function createForcedBiomeWeights(biome: TerrainBiomeId): BiomeWeights {
  return {
    meadow: biome === 'meadow' ? 1 : 0,
    forest: biome === 'forest' ? 1 : 0,
    canyon: biome === 'canyon' ? 1 : 0,
    crystalCavern: biome === 'crystal-cavern' ? 1 : 0,
    frozen: biome === 'frozen' ? 1 : 0,
    foundry: biome === 'foundry' ? 1 : 0,
    dominant: biome,
  };
}

function smoothRamp(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

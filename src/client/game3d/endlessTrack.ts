import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSeededRng, getDailyChallengeSpec, hashSeedString } from '../../shared/daily';
import {
  type StoryLevelSpec,
  deriveStoryLevelSeed,
  getStoryLevelKeyDistances,
  getStoryLevelSpec,
} from '../../shared/story/levels';
import {
  type StoryHazardWindow,
  chooseSafeKeyLaneAndHeight,
} from '../../shared/story/keys';
import { RideCollectibleKind } from './expedition';
import type { AccentLightAnchor } from './environment';
import { type PbrTextureBank, enhanceWindSwayMaterial } from './textures';
import {
  getContrastingHazardColor,
  HAZARD_ACTION_STYLES,
  HazardAction,
  formatHazardCrashReason,
  formatHazardPrompt,
  getHazardSpec,
  resolveSteerSafeDirection,
} from './hazardLanguage';
import {
  DEFAULT_TELEGRAPH_LEAD_SECONDS,
  computeTelegraphMarkerDistance,
  isWithinTelegraphWindow,
} from '../../shared/telegraph';
import {
  BALLAST_PRISM_PROFILE,
  BRIDGE_DECK_PROFILE,
  BRIDGE_GUARD_PROFILE_LEFT,
  BRIDGE_GUARD_PROFILE_RIGHT,
  HurdleKitMap,
  HurdleMaterialKey,
  I_BEAM_RAIL_PROFILE,
  SharedHazardCueGeos,
  SharedStoryGeos,
  SharedTrackGeos,
  WATER_FLUME_FOAM_LEFT,
  WATER_FLUME_FOAM_RIGHT,
  WATER_FLUME_PROFILE,
  buildSharedHurdleKits,
  buildSweptProfileGeometry,
  createHazardCueGeos,
  createHazardLabelTexture,
  createMilepostLabelTexture,
  createSharedTrackGeos,
  createStoryGateSignTexture,
  createStoryGeos,
} from './trackGeometry';

export type BiomeKind = 'meadow' | 'forest' | 'canyon' | 'tunnel' | 'crystal-cave' | 'bridge' | 'water';

export type EndlessSegmentType =
  | 'straight'
  | 'curve-left'
  | 'curve-right'
  | 'uphill'
  | 'downhill'
  | 'bridge'
  | 'tunnel'
  | 'crystal-cave'
  | 'forest'
  | 'water-entry'
  | 'water-flume'
  | 'water-curve'
  | 'water-tunnel'
  | 'water-exit'
  | 'branch';

export type EndlessObstacleKind =
  | 'low-barrier'
  | 'broken-rail'
  | 'overhead-beam'
  | 'hanging-stalactite'
  | 'fallen-tree'
  | 'rock-formation'
  | 'mine-equipment'
  | 'moving-cart'
  | 'collapsing-arch'
  | 'water-buoy'
  | 'water-gate';

export interface EndlessCollectible {
  id: number;
  kind: RideCollectibleKind;
  u: number;
  worldDist: number;
  laneOffset: number;
  heightOffset: number;
  branchSide: -1 | 0 | 1;
  optional: boolean;
  collected: boolean;
  missed: boolean;
  magnetized: boolean;
  magnetBlend: number;
  phase: number;
  worldPos: THREE.Vector3;
  curPos: THREE.Vector3;
  curScale: number;
}

export interface EndlessObstacle {
  id: number;
  kind: EndlessObstacleKind;
  label: string;
  u: number;
  worldDist: number;
  laneOffset: number;
  halfWidth: number;
  minY: number;
  maxY: number;
  branchSide: -1 | 0 | 1;
  movingAmp: number;
  movingSpeed: number;
  movingPhase: number;
  collapsing: boolean;
  triggered: boolean;
  nearMissed: boolean;
  telegraphed: boolean;
  cleared: boolean;
  worldPos: THREE.Vector3;
  mesh: THREE.Group;
  labelMesh?: THREE.Mesh;
}

export interface TrackChunk {
  index: number;
  type: EndlessSegmentType;
  biome: BiomeKind;
  isWater: boolean;
  isTunnel: boolean;
  isBranch: boolean;
  branchLeftLabel?: string;
  branchRightLabel?: string;
  startDist: number;
  length: number;
  endDist: number;
  curve: THREE.CatmullRomCurve3;
  group: THREE.Group;
  collectibles: EndlessCollectible[];
  obstacles: EndlessObstacle[];
  ownedGeos: THREE.BufferGeometry[];
  lightAnchors: AccentLightAnchor[];
  waterSurface?: THREE.Mesh;
}

export interface TrackSample {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  biome: BiomeKind;
  isWater: boolean;
  isTunnel: boolean;
  isBranch: boolean;
  branchProgress: number; // 0..1 inside branch chunk
  branchLeftLabel: string;
  branchRightLabel: string;
  slopeY: number;
}

export interface EndlessCollectEvent {
  kind: RideCollectibleKind;
  worldPos: THREE.Vector3;
  inWater: boolean;
}

export interface EndlessCollisionEvent {
  kind: EndlessObstacleKind;
  action: HazardAction;
  label: string;
  failReason: string;
  worldPos: THREE.Vector3;
}

export interface EndlessTelegraphHudState {
  obstacleId: number;
  action: HazardAction;
  icon: string;
  word: string;
  color: string;
}

export interface EndlessHazardClearEvent {
  action: HazardAction;
  kind: EndlessObstacleKind;
  worldPos: THREE.Vector3;
  colorHex: number;
  cssColor: string;
}

export interface StoryKeyCollectEvent {
  keyIndex: number;
  worldDist: number;
  worldPos: THREE.Vector3;
}

export interface StoryGateReachedEvent {
  level: number;
  gateDist: number;
}

export interface StoryKeyEntity {
  keyIndex: number;
  worldDist: number;
  laneOffset: number;
  heightOffset: number;
  collected: boolean;
  worldPos: THREE.Vector3;
  group: THREE.Group;
  keyMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  beamMesh: THREE.Mesh;
}

export interface EndlessTelegraphCallbacks {
  onTelegraph?: (action: HazardAction, kind: EndlessObstacleKind) => void;
  onTelegraphHud?: (hud: EndlessTelegraphHudState | null) => void;
  onHazardCleared?: (ev: EndlessHazardClearEvent) => void;
  onStoryKeyCollected?: (ev: StoryKeyCollectEvent) => void;
  onStoryGateReached?: (ev: StoryGateReachedEvent) => void;
}

interface GroundTelegraphSlot {
  group: THREE.Group;
  padMesh: THREE.Mesh;
  upMesh: THREE.Mesh;
  downMesh: THREE.Mesh;
  arrowMesh: THREE.Mesh;
  labelMesh: THREE.Mesh;
}

export interface EndlessApproachHint {
  relativeSide: number;
  heightOffset: number;
  distance: number;
}

interface PoolParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
  gravity: number;
}

interface PoolDebris {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: THREE.Vector3;
  floorY: number;
  color: THREE.Color;
}

const UP = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
const _t = new THREE.Vector3();
const _r = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();

const MAX_PARTICLES = 240;
const MAX_DEBRIS = 96;
const STREAK_COUNT = 36;
const VISIBLE_CHUNKS_AHEAD = 6;
const KEEP_CHUNKS_BEHIND = 1;

export class EndlessTrackManager {
  public readonly group = new THREE.Group();
  public readonly chunks: TrackChunk[] = [];

  private nextChunkIndex = 0;
  private cursorPos = new THREE.Vector3(0, 0.24, -2);
  private cursorYaw = 0; // 0 = -Z
  private cursorDist = 0;
  private waterSequenceRemaining = 0;
  private waterCooldown = 2;
  private branchCooldown = 3;
  private nextEntityId = 1;
  private elapsed = 0;
  private currentSeed = '';
  private rng: () => number = createSeededRng(1);

  // Shared materials & reusable unit geometries (disposed on manager dispose)
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly sharedTrack: SharedTrackGeos;
  private readonly cueGeos: SharedHazardCueGeos;
  private readonly storyGeos: SharedStoryGeos;
  private readonly hurdleKits: HurdleKitMap;
  private readonly milepostSignCache = new Map<string, { mat: THREE.MeshStandardMaterial; tex: THREE.CanvasTexture }>();
  private readonly labelTextures: THREE.CanvasTexture[] = [];
  private readonly labelMats: Record<HazardAction, THREE.MeshBasicMaterial>;
  private readonly groundTelegraphPool: GroundTelegraphSlot[] = [];
  private colorBlindAssist = false;
  private storyConfig: {
    spec: StoryLevelSpec;
    collectedKeySet: Set<number>;
    spawnedKeyIndices: Set<number>;
    gateSpawned: boolean;
    gateTriggered: boolean;
    gateSignTex: THREE.CanvasTexture | null;
    gateSignMat: THREE.MeshStandardMaterial | null;
    gateLockOrbs: THREE.Mesh[];
    gateLockRings: THREE.Mesh[];
  } | null = null;
  private readonly storyKeys: StoryKeyEntity[] = [];
  private readonly storyKeyMat: THREE.MeshStandardMaterial;
  private readonly storyKeyHaloMat: THREE.MeshBasicMaterial;
  private readonly storyKeyBeamMat: THREE.MeshBasicMaterial;
  private readonly gateLockedOrbMat: THREE.MeshStandardMaterial;
  private readonly gateUnlockedOrbMat: THREE.MeshStandardMaterial;
  private readonly gateLockedRingMat: THREE.MeshBasicMaterial;
  private readonly gateUnlockedRingMat: THREE.MeshBasicMaterial;

  private readonly railMat: THREE.MeshStandardMaterial;
  private readonly ballastMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly darkWoodMat: THREE.MeshStandardMaterial;
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly mossMat: THREE.MeshStandardMaterial;
  private readonly trunkMat: THREE.MeshStandardMaterial;
  private readonly hazardRedMat: THREE.MeshStandardMaterial;
  private readonly hazardAmberMat: THREE.MeshStandardMaterial;
  private readonly jumpCueMat: THREE.MeshStandardMaterial;
  private readonly duckCueMat: THREE.MeshStandardMaterial;
  private readonly steerCueMat: THREE.MeshStandardMaterial;
  private readonly ironMat: THREE.MeshStandardMaterial;
  private readonly crystalCyanMat: THREE.MeshStandardMaterial;
  private readonly crystalEmeraldMat: THREE.MeshStandardMaterial;
  private readonly crystalAmberMat: THREE.MeshStandardMaterial;
  private readonly lanternMat: THREE.MeshStandardMaterial;
  private readonly flumeWallMat: THREE.MeshStandardMaterial;
  private readonly waterTex: THREE.Texture | null;
  private readonly waterNormalTex: THREE.Texture | null;
  private readonly waterfallTex: THREE.Texture | null;
  private readonly waterfallNormalTex: THREE.Texture | null;
  private readonly waterMat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
  private readonly waterfallMat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
  private readonly foamMat: THREE.MeshStandardMaterial;
  private readonly crystalClusterMat: THREE.MeshPhysicalMaterial;
  private readonly canopyCardGeo: THREE.BufferGeometry;
  private readonly windTimeUniform: { value: number };

  // Collectible geometries/materials
  private readonly goldMergedGeo: THREE.BufferGeometry;
  private readonly goldMat: THREE.MeshStandardMaterial;
  private readonly diamondOuterGeo: THREE.BufferGeometry;
  private readonly diamondCoreGeo: THREE.OctahedronGeometry;
  private readonly diamondMat: THREE.MeshPhysicalMaterial;
  private readonly diamondCoreMat: THREE.MeshStandardMaterial;
  private readonly shardMergedGeo: THREE.BufferGeometry;
  private readonly treasureOrbGeo: THREE.OctahedronGeometry;
  private readonly treasureHaloGeo: THREE.TorusGeometry;
  private readonly treasureMat: THREE.MeshStandardMaterial;
  private readonly treasureHaloMat: THREE.MeshStandardMaterial;
  private readonly shardInstMat: THREE.MeshPhysicalMaterial;

  private readonly goldInst: THREE.InstancedMesh;
  private readonly diamondOuterInst: THREE.InstancedMesh;
  private readonly diamondCoreInst: THREE.InstancedMesh;
  private readonly shardInst: THREE.InstancedMesh;
  private readonly treasureOrbInst: THREE.InstancedMesh;
  private readonly treasureHaloInst: THREE.InstancedMesh;

  // Pooled particles (sparks, splashes, collectible bursts)
  private readonly particlePool: PoolParticle[] = [];
  private readonly particleMesh: THREE.InstancedMesh;
  private particleBudget = MAX_PARTICLES;
  private visibleChunksAhead = VISIBLE_CHUNKS_AHEAD;

  // Pooled ballistic fracture debris (obstacle crashes & collapsing arch splinters)
  private readonly debrisPool: PoolDebris[] = [];
  private readonly debrisMesh: THREE.InstancedMesh;

  // Pooled boost speed streaks
  private readonly streakMesh: THREE.InstancedMesh;
  private readonly streakOffsets: Array<{ x: number; y: number; z: number; speed: number }> = [];

  constructor(
    textures?: PbrTextureBank,
    windTimeUniform: { value: number } = { value: 0 },
    maxBurstParticles = MAX_PARTICLES,
  ) {
    this.windTimeUniform = windTimeUniform;
    this.particleBudget = THREE.MathUtils.clamp(maxBurstParticles, 40, MAX_PARTICLES);

    if (textures) {
      const wMap = textures.water.map.clone();
      wMap.repeat.set(2, 6);
      wMap.needsUpdate = true;
      const wNorm = textures.water.normalMap.clone();
      wNorm.repeat.set(2, 6);
      wNorm.needsUpdate = true;
      const wfMap = textures.waterfall.map.clone();
      wfMap.repeat.set(2, 4);
      wfMap.needsUpdate = true;
      const wfNorm = textures.waterfall.normalMap.clone();
      wfNorm.repeat.set(2, 4);
      wfNorm.needsUpdate = true;
      this.waterTex = wMap;
      this.waterNormalTex = wNorm;
      this.waterfallTex = wfMap;
      this.waterfallNormalTex = wfNorm;
    } else {
      this.waterTex = this.createWaterTexture(false);
      this.waterNormalTex = null;
      this.waterfallTex = this.createWaterTexture(true);
      this.waterfallNormalTex = null;
    }

    this.railMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0xc8d2de,
          map: textures.steel.map,
          normalMap: textures.steel.normalMap,
          normalScale: new THREE.Vector2(0.6, 0.6),
          roughnessMap: textures.steel.roughnessMap,
          metalnessMap: textures.steel.metalnessMap ?? null,
          roughness: 0.28,
          metalness: 0.88,
        })
      : this.trackMat(0x8896a8, 0.28, 0.82);

    this.ballastMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0x62666e,
          map: textures.ballast.map,
          normalMap: textures.ballast.normalMap,
          roughnessMap: textures.ballast.roughnessMap,
          roughness: 0.88,
          metalness: 0.06,
        })
      : this.trackMat(0x3a404c, 0.65, 0.4);

    this.woodMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0xb68664,
          map: textures.wood.map,
          normalMap: textures.wood.normalMap,
          normalScale: new THREE.Vector2(0.8, 0.8),
          roughnessMap: textures.wood.roughnessMap,
          roughness: 0.84,
          metalness: 0.02,
        })
      : this.trackMat(0x845438, 0.85, 0.04);

    this.darkWoodMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0x7e5a44,
          map: textures.wood.map,
          normalMap: textures.wood.normalMap,
          roughnessMap: textures.wood.roughnessMap,
          roughness: 0.88,
          metalness: 0.02,
        })
      : this.trackMat(0x4f3529, 0.88, 0.04);

    this.stoneMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0x9aa49e,
          map: textures.rock.map,
          normalMap: textures.rock.normalMap,
          normalScale: new THREE.Vector2(0.9, 0.9),
          roughnessMap: textures.rock.roughnessMap,
          roughness: 0.92,
          metalness: 0.02,
        })
      : this.trackMat(0x5c6862, 0.92, 0.02);

    if (textures?.foliageCardMap) {
      this.mossMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.foliageCardMap,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.78,
      });
      enhanceWindSwayMaterial(this.mossMat, this.windTimeUniform, 0.075);
      this.sharedMats.push(this.mossMat);

      const p1 = new THREE.PlaneGeometry(5.0, 4.2);
      const p2 = new THREE.PlaneGeometry(5.0, 4.2);
      p2.rotateY(Math.PI * 0.5);
      const merged = mergeGeometries([p1, p2], false);
      p1.dispose();
      p2.dispose();
      this.canopyCardGeo = this.trackGeo(merged ?? new THREE.DodecahedronGeometry(2.2, 1));
    } else {
      this.mossMat = this.trackMat(0x3d7d47, 0.88, 0.02);
      this.canopyCardGeo = this.trackGeo(new THREE.DodecahedronGeometry(2.2, 1));
    }

    this.trunkMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0xc29e88,
          map: textures.bark.map,
          normalMap: textures.bark.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: textures.bark.roughnessMap,
          roughness: 0.92,
        })
      : this.trackMat(0x694532, 0.92, 0);
    this.ironMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0x6c7789,
          map: textures.steel.map,
          normalMap: textures.steel.normalMap,
          roughnessMap: textures.steel.roughnessMap,
          metalnessMap: textures.steel.metalnessMap ?? null,
          roughness: 0.36,
          metalness: 0.78,
        })
      : this.trackMat(0x4a5568, 0.35, 0.72);
    if (textures) {
      this.sharedMats.push(this.railMat, this.ballastMat, this.woodMat, this.darkWoodMat, this.stoneMat, this.trunkMat, this.ironMat);
    }

    this.hazardRedMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0x991b1b,
      emissiveIntensity: 0.48,
      roughness: 0.38,
    });
    this.hazardAmberMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xb45309,
      emissiveIntensity: 0.48,
      roughness: 0.38,
    });
    this.jumpCueMat = new THREE.MeshStandardMaterial({
      color: HAZARD_ACTION_STYLES.JUMP.colorHex,
      emissive: HAZARD_ACTION_STYLES.JUMP.emissiveHex,
      emissiveIntensity: 0.78,
      roughness: 0.24,
    });
    this.duckCueMat = new THREE.MeshStandardMaterial({
      color: HAZARD_ACTION_STYLES.DUCK.colorHex,
      emissive: HAZARD_ACTION_STYLES.DUCK.emissiveHex,
      emissiveIntensity: 0.78,
      roughness: 0.24,
    });
    this.steerCueMat = new THREE.MeshStandardMaterial({
      color: HAZARD_ACTION_STYLES.STEER.colorHex,
      emissive: HAZARD_ACTION_STYLES.STEER.emissiveHex,
      emissiveIntensity: 0.78,
      roughness: 0.24,
    });
    this.crystalCyanMat = new THREE.MeshPhysicalMaterial({
      color: 0x45d6ee,
      emissive: 0x0e6e88,
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    this.crystalEmeraldMat = new THREE.MeshPhysicalMaterial({
      color: 0x35d694,
      emissive: 0x0f7a50,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.1,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    this.crystalAmberMat = new THREE.MeshPhysicalMaterial({
      color: 0xf08834,
      emissive: 0x9a3a08,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      clearcoat: 0.85,
    });
    this.crystalClusterMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: 0x163840,
      emissiveIntensity: 0.38,
      roughness: 0.16,
      metalness: 0.1,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    this.lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffe494,
      emissive: 0xffaa38,
      emissiveIntensity: 2.1,
      roughness: 0.15,
    });
    this.flumeWallMat = textures
      ? new THREE.MeshStandardMaterial({
          color: 0x2689a0,
          normalMap: textures.rock.normalMap,
          normalScale: new THREE.Vector2(0.22, 0.22),
          roughness: 0.28,
          metalness: 0.14,
        })
      : this.trackMat(0x1f7e94, 0.32, 0.15);
    if (textures) {
      this.sharedMats.push(this.flumeWallMat);
    }
    this.waterMat = textures
      ? new THREE.MeshPhysicalMaterial({
          color: 0x26c6da,
          map: this.waterTex,
          normalMap: this.waterNormalTex,
          normalScale: new THREE.Vector2(0.85, 0.85),
          emissive: 0x0a566b,
          emissiveIntensity: 0.45,
          metalness: 0.12,
          roughness: 0.08,
          clearcoat: 0.88,
          clearcoatRoughness: 0.08,
          transparent: true,
          opacity: 0.88,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x26c6da,
          map: this.waterTex,
          emissive: 0x0a566b,
          emissiveIntensity: 0.55,
          metalness: 0.48,
          roughness: 0.1,
          transparent: true,
          opacity: 0.88,
        });
    this.waterfallMat = textures
      ? new THREE.MeshPhysicalMaterial({
          color: 0x62d9eb,
          map: this.waterfallTex,
          normalMap: this.waterfallNormalTex,
          normalScale: new THREE.Vector2(0.8, 0.8),
          emissive: 0x136a82,
          emissiveIntensity: 0.24,
          roughness: 0.16,
          clearcoat: 0.7,
          transparent: true,
          opacity: 0.84,
          side: THREE.DoubleSide,
        })
      : new THREE.MeshStandardMaterial({
          color: 0x62d9eb,
          map: this.waterfallTex,
          emissive: 0x136a82,
          emissiveIntensity: 0.24,
          roughness: 0.18,
          transparent: true,
          opacity: 0.82,
          side: THREE.DoubleSide,
        });
    this.foamMat = new THREE.MeshStandardMaterial({
      color: 0xd9f2f7,
      emissive: 0x1d5f6e,
      emissiveIntensity: 0.12,
      roughness: 0.56,
      transparent: true,
      opacity: 0.78,
    });

    this.sharedMats.push(
      this.hazardRedMat,
      this.hazardAmberMat,
      this.jumpCueMat,
      this.duckCueMat,
      this.steerCueMat,
      this.crystalCyanMat,
      this.crystalEmeraldMat,
      this.crystalAmberMat,
      this.crystalClusterMat,
      this.lanternMat,
      this.waterMat,
      this.waterfallMat,
      this.foamMat,
    );

    // Merged collectible geometries to halve collectible draw calls
    const discGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 8);
    discGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.TorusGeometry(0.22, 0.042, 6, 8);
    this.goldMergedGeo = this.trackGeo(mergeGeometries([discGeo, rimGeo], false) ?? discGeo.clone());
    discGeo.dispose();
    rimGeo.dispose();
    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xf8be38,
      emissive: 0xa45b05,
      emissiveIntensity: 0.55,
      metalness: 0.92,
      roughness: 0.16,
    });

    const crownGeo = new THREE.CylinderGeometry(0.18, 0.34, 0.17, 8);
    crownGeo.translate(0, 0.085, 0);
    const pavGeo = new THREE.ConeGeometry(0.34, 0.44, 8);
    pavGeo.rotateX(Math.PI);
    pavGeo.translate(0, -0.22, 0);
    this.diamondOuterGeo = this.trackGeo(mergeGeometries([crownGeo, pavGeo], false) ?? crownGeo.clone());
    crownGeo.dispose();
    pavGeo.dispose();
    this.diamondCoreGeo = this.trackGeo(new THREE.OctahedronGeometry(0.16, 0));
    this.diamondMat = new THREE.MeshPhysicalMaterial({
      color: 0x62f2ff,
      emissive: 0x16b9ec,
      emissiveIntensity: 1.25,
      metalness: 0.18,
      roughness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.94,
    });
    this.diamondCoreMat = new THREE.MeshStandardMaterial({
      color: 0xe6fdff,
      emissive: 0x9bf6ff,
      emissiveIntensity: 1.8,
      roughness: 0.1,
    });

    const shardBody = new THREE.CylinderGeometry(0.17, 0.28, 0.64, 6);
    const shardTip = new THREE.ConeGeometry(0.17, 0.26, 6);
    shardTip.translate(0, 0.45, 0);
    this.shardMergedGeo = this.trackGeo(mergeGeometries([shardBody, shardTip], false) ?? shardBody.clone());
    shardBody.dispose();
    shardTip.dispose();

    this.treasureOrbGeo = this.trackGeo(new THREE.OctahedronGeometry(0.34, 0));
    this.treasureHaloGeo = this.trackGeo(new THREE.TorusGeometry(0.49, 0.048, 8, 18));
    this.treasureMat = new THREE.MeshStandardMaterial({
      color: 0xffd754,
      emissive: 0xff8c1a,
      emissiveIntensity: 1.45,
      metalness: 0.65,
      roughness: 0.12,
    });
    this.treasureHaloMat = new THREE.MeshStandardMaterial({
      color: 0x5ff6ff,
      emissive: 0x20d6ef,
      emissiveIntensity: 1.5,
      roughness: 0.15,
    });
    this.shardInstMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: 0x164a38,
      emissiveIntensity: 0.9,
      roughness: 0.16,
      metalness: 0.1,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    this.sharedMats.push(
      this.goldMat,
      this.diamondMat,
      this.diamondCoreMat,
      this.treasureMat,
      this.treasureHaloMat,
      this.shardInstMat,
    );

    const setupDynamicInst = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number): THREE.InstancedMesh => {
      const im = new THREE.InstancedMesh(geo, mat, cap);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.count = 0;
      im.visible = false;
      this.group.add(im);
      return im;
    };
    this.goldInst = setupDynamicInst(this.goldMergedGeo, this.goldMat, 320);
    this.diamondOuterInst = setupDynamicInst(this.diamondOuterGeo, this.diamondMat, 120);
    this.diamondCoreInst = setupDynamicInst(this.diamondCoreGeo, this.diamondCoreMat, 120);
    this.shardInst = setupDynamicInst(this.shardMergedGeo, this.shardInstMat, 120);
    this.treasureOrbInst = setupDynamicInst(this.treasureOrbGeo, this.treasureMat, 48);
    this.treasureHaloInst = setupDynamicInst(this.treasureHaloGeo, this.treasureHaloMat, 48);

    // Pooled instanced particles
    const pGeo = this.trackGeo(new THREE.OctahedronGeometry(0.12, 0));
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sharedMats.push(pMat);
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = this.particleBudget;
    this.group.add(this.particleMesh);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        scale: 1,
        color: new THREE.Color(0xffcf48),
        gravity: 10,
      });
      _mat.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat);
      this.particleMesh.setColorAt(i, this.particlePool[i]!.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    // Pooled boost streaks
    const streakGeo = this.trackGeo(new THREE.BoxGeometry(0.036, 0.036, 2.3));
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xfff4cf,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.sharedMats.push(streakMat);
    this.streakMesh = new THREE.InstancedMesh(streakGeo, streakMat, STREAK_COUNT);
    this.streakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.streakMesh.frustumCulled = false;
    this.streakMesh.visible = false;
    this.group.add(this.streakMesh);
    for (let i = 0; i < STREAK_COUNT; i++) {
      const ang = (i / STREAK_COUNT) * Math.PI * 2;
      const rad = 2.0 + (i % 4) * 0.75;
      this.streakOffsets.push({
        x: Math.cos(ang) * rad,
        y: 1.0 + Math.sin(ang) * 0.9 + (i % 3) * 0.35,
        z: ((i * 7) % 18) - 2,
        speed: 30 + (i % 5) * 6,
      });
    }

    // Shared R3 track unit geos + Story geos + multi-part hurdle kits + pooled ballistic fracture debris
    this.sharedTrack = createSharedTrackGeos(this.sharedGeos);
    this.cueGeos = createHazardCueGeos(this.sharedGeos);
    this.storyGeos = createStoryGeos(this.sharedGeos);
    this.hurdleKits = buildSharedHurdleKits(this.sharedGeos, this.canopyCardGeo);

    this.storyKeyMat = new THREE.MeshStandardMaterial({
      color: 0xffdc5e,
      emissive: 0xffa61a,
      emissiveIntensity: 1.35,
      metalness: 0.88,
      roughness: 0.14,
    });
    this.storyKeyHaloMat = new THREE.MeshBasicMaterial({
      color: 0x6bf7ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.storyKeyBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.gateLockedOrbMat = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      emissive: 0xdc2626,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    this.gateUnlockedOrbMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x16a34a,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    this.gateLockedRingMat = new THREE.MeshBasicMaterial({
      color: 0xff5c68,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.gateUnlockedRingMat = new THREE.MeshBasicMaterial({
      color: 0x79ff9a,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sharedMats.push(
      this.storyKeyMat,
      this.storyKeyHaloMat,
      this.storyKeyBeamMat,
      this.gateLockedOrbMat,
      this.gateUnlockedOrbMat,
      this.gateLockedRingMat,
      this.gateUnlockedRingMat,
    );

    const mkLabelMat = (action: HazardAction): THREE.MeshBasicMaterial => {
      const tex = createHazardLabelTexture(action, HAZARD_ACTION_STYLES[action].cssColor);
      if (tex) this.labelTextures.push(tex);
      const m = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: tex,
        side: THREE.DoubleSide,
      });
      this.sharedMats.push(m);
      return m;
    };
    this.labelMats = {
      JUMP: mkLabelMat('JUMP'),
      DUCK: mkLabelMat('DUCK'),
      STEER: mkLabelMat('STEER'),
    };

    // Pool of 6 ground telegraph markers placed 2.5s * speed ahead of hazards
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const padMesh = new THREE.Mesh(this.cueGeos.floorRingGeo, this.jumpCueMat);
      padMesh.position.set(0, 0.04, 0);
      const upMesh = new THREE.Mesh(this.cueGeos.upChevronGeo, this.jumpCueMat);
      upMesh.position.set(0, 0.34, 0);
      upMesh.visible = false;
      const downMesh = new THREE.Mesh(this.cueGeos.downChevronGeo, this.duckCueMat);
      downMesh.position.set(0, 0.34, 0);
      downMesh.visible = false;
      const arrowMesh = new THREE.Mesh(this.cueGeos.sideArrowGeo, this.steerCueMat);
      arrowMesh.position.set(0, 0.09, 0);
      arrowMesh.visible = false;
      const labelMesh = new THREE.Mesh(this.cueGeos.labelPlaneGeo, this.labelMats.JUMP);
      labelMesh.position.set(0, 0.72, 0);
      labelMesh.visible = this.colorBlindAssist;
      g.add(padMesh, upMesh, downMesh, arrowMesh, labelMesh);
      this.group.add(g);
      this.groundTelegraphPool.push({
        group: g,
        padMesh,
        upMesh,
        downMesh,
        arrowMesh,
        labelMesh,
      });
    }

    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.74,
      metalness: 0.12,
    });
    this.sharedMats.push(debrisMat);
    this.debrisMesh = new THREE.InstancedMesh(this.sharedTrack.debrisGeo, debrisMat, MAX_DEBRIS);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.castShadow = true;
    this.group.add(this.debrisMesh);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debrisPool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1.1,
        scale: new THREE.Vector3(1, 1, 1),
        floorY: 0,
        color: new THREE.Color(0x9a6b48),
      });
      _mat.makeScale(0, 0, 0);
      this.debrisMesh.setMatrixAt(i, _mat);
      this.debrisMesh.setColorAt(i, this.debrisPool[i]!.color);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  public setColorBlindAssist(enabled: boolean): void {
    this.colorBlindAssist = enabled;
    for (const chunk of this.chunks) {
      for (const obs of chunk.obstacles) {
        if (obs.labelMesh) {
          obs.labelMesh.visible = enabled;
        }
      }
    }
    for (const slot of this.groundTelegraphPool) {
      slot.labelMesh.visible = enabled;
    }
  }

  public setParticleBudget(maxParticles: number): void {
    this.particleBudget = THREE.MathUtils.clamp(maxParticles, 40, MAX_PARTICLES);
    for (let i = this.particleBudget; i < MAX_PARTICLES; i++) {
      this.particlePool[i]!.active = false;
    }
    this.particleMesh.count = this.particleBudget;
  }

  public setVisibleChunksAhead(count: number): void {
    this.visibleChunksAhead = THREE.MathUtils.clamp(Math.round(count), 4, VISIBLE_CHUNKS_AHEAD);
  }

  public getActiveParticleCount(): number {
    let live = 0;
    for (let i = 0; i < this.particleBudget; i++) {
      if (this.particlePool[i]!.active) live++;
    }
    return live;
  }

  public getNearestAccentLight(refPos: THREE.Vector3): AccentLightAnchor | null {
    let best: AccentLightAnchor | null = null;
    let bestDistSq = 28 * 28;
    for (const chunk of this.chunks) {
      for (const a of chunk.lightAnchors) {
        const dSq = a.pos.distanceToSquared(refPos);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = a;
        }
      }
    }
    return best;
  }

  private trackMat(color: number, roughness = 0.85, metalness = 0): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.sharedMats.push(m);
    return m;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.sharedGeos.push(geo);
    return geo;
  }

  private createWaterTexture(isWaterfall: boolean): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (!isWaterfall) {
      const grad = ctx.createLinearGradient(0, 0, 256, 256);
      grad.addColorStop(0, '#0f7889');
      grad.addColorStop(0.5, '#27c5cf');
      grad.addColorStop(1, '#126d7d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 85; i++) {
        ctx.strokeStyle = 'rgba(186, 252, 255, 0.36)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse((i * 67) % 256, (i * 43) % 256, 16 + (i % 12), 6 + (i % 6), 0.25, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      const grad = ctx.createLinearGradient(0, 0, 256, 0);
      grad.addColorStop(0, '#229bb8');
      grad.addColorStop(0.5, '#96f6ff');
      grad.addColorStop(1, '#229bb8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(244, 254, 255, 0.62)' : 'rgba(145, 240, 255, 0.38)';
        ctx.fillRect((i * 37) % 252, (i * 71) % 256, 4 + (i % 6), 28 + (i % 24));
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(isWaterfall ? 2 : 2, isWaterfall ? 4 : 6);
    return tex;
  }

  public reset(): void {
    for (const c of this.chunks) {
      this.disposeChunk(c);
    }
    this.chunks.length = 0;
    this.storyKeys.length = 0;
    if (this.storyConfig) {
      this.storyConfig.gateSignMat?.dispose();
      this.storyConfig.gateSignTex?.dispose();
    }
    this.storyConfig = null;
    this.nextChunkIndex = 0;
    this.cursorPos.set(0, 0.24, -2);
    this.cursorYaw = 0;
    this.cursorDist = 0;
    this.waterSequenceRemaining = 0;
    this.waterCooldown = 2;
    this.branchCooldown = 3;
    this.nextEntityId = 1;
    this.streakMesh.visible = false;
    for (const im of [this.goldInst, this.diamondOuterInst, this.diamondCoreInst, this.shardInst, this.treasureOrbInst, this.treasureHaloInst]) {
      im.count = 0;
      im.visible = false;
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePool[i]!.active = false;
      _mat.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debrisPool[i]!.active = false;
      _mat.makeScale(0, 0, 0);
      this.debrisMesh.setMatrixAt(i, _mat);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    for (const slot of this.groundTelegraphPool) {
      slot.group.visible = false;
    }
  }

  public getCurrentSeed(): string {
    return this.currentSeed;
  }

  public getSeedNum(): number {
    return hashSeedString(this.currentSeed || getDailyChallengeSpec().seed);
  }

  public streamToDistance(playerDist: number): void {
    let safety = 0;
    while (safety < 120) {
      safety++;
      let activeChunkIdx = 0;
      for (const c of this.chunks) {
        if (playerDist >= c.startDist && playerDist <= c.endDist) {
          activeChunkIdx = c.index;
          break;
        }
        if (playerDist > c.endDist) activeChunkIdx = c.index;
      }
      const needMore = this.nextChunkIndex <= activeChunkIdx + VISIBLE_CHUNKS_AHEAD ||
        (this.chunks.length > 0 && this.chunks[this.chunks.length - 1]!.endDist < playerDist + 10);
      if (needMore) {
        this.appendNextChunk();
      } else {
        while (this.chunks.length > 0 && this.chunks[0]!.index < activeChunkIdx - KEEP_CHUNKS_BEHIND) {
          const old = this.chunks.shift()!;
          this.disposeChunk(old);
        }
        break;
      }
    }
    this.syncCollectibleInstances();
  }

  public startNewExpedition(seed?: string): void {
    this.reset();
    const activeSeed = seed ?? getDailyChallengeSpec().seed;
    this.currentSeed = activeSeed;
    this.rng = createSeededRng(hashSeedString(activeSeed));
    for (let i = 0; i <= VISIBLE_CHUNKS_AHEAD; i++) {
      this.appendNextChunk();
    }
    this.syncCollectibleInstances();
  }

  public startStoryLevel(
    storySeed: string,
    level: number,
    collectedKeyIndices: readonly number[] = [],
  ): void {
    this.reset();
    const spec = getStoryLevelSpec(level);
    this.storyConfig = {
      spec,
      collectedKeySet: new Set(collectedKeyIndices),
      spawnedKeyIndices: new Set<number>(),
      gateSpawned: false,
      gateTriggered: false,
      gateSignTex: null,
      gateSignMat: null,
      gateLockOrbs: [],
      gateLockRings: [],
    };
    this.currentSeed = deriveStoryLevelSeed(storySeed, spec.level);
    this.rng = createSeededRng(hashSeedString(this.currentSeed));
    for (let i = 0; i <= VISIBLE_CHUNKS_AHEAD; i++) {
      this.appendNextChunk();
    }
    this.syncCollectibleInstances();
  }

  public getStoryLevelConfig(): StoryLevelSpec | null {
    return this.storyConfig ? this.storyConfig.spec : null;
  }

  public markStoryKeyCollected(keyIndex: number): void {
    if (!this.storyConfig) return;
    this.storyConfig.collectedKeySet.add(keyIndex);
    for (const key of this.storyKeys) {
      if (key.keyIndex === keyIndex && !key.collected) {
        key.collected = true;
        key.group.visible = false;
      }
    }
    this.refreshGateLockOrbs();
  }

  public getStoryNextTarget(playerDist: number): {
    nextKeyIndex: number | null;
    nextKeyDist: number;
    remainingMeters: number;
    isGateTarget: boolean;
  } | null {
    if (!this.storyConfig) return null;
    const { spec, collectedKeySet } = this.storyConfig;
    const keyDistances = getStoryLevelKeyDistances(spec.level);
    for (let i = 0; i < keyDistances.length; i++) {
      const kd = keyDistances[i]!;
      if (!collectedKeySet.has(i) && kd >= playerDist - 2) {
        return {
          nextKeyIndex: i,
          nextKeyDist: kd,
          remainingMeters: Math.max(0, Math.round(kd - playerDist)),
          isGateTarget: false,
        };
      }
    }
    return {
      nextKeyIndex: null,
      nextKeyDist: spec.gateDistanceMeters,
      remainingMeters: Math.max(0, Math.round(spec.gateDistanceMeters - playerDist)),
      isGateTarget: true,
    };
  }

  public resetHazardsAroundCheckpoint(checkpointDist: number): void {
    const minClear = checkpointDist - 8;
    const maxClear = checkpointDist + 42;
    for (const chunk of this.chunks) {
      for (const obs of chunk.obstacles) {
        if (obs.worldDist >= minClear && obs.worldDist <= maxClear) {
          obs.triggered = true;
          obs.cleared = true;
          obs.mesh.visible = false;
        }
      }
    }
  }

  public getStoryKeyPlacements(): Array<{
    keyIndex: number;
    worldDist: number;
    laneOffset: number;
    heightOffset: number;
    collected: boolean;
  }> {
    return this.storyKeys.map((k) => ({
      keyIndex: k.keyIndex,
      worldDist: k.worldDist,
      laneOffset: k.laneOffset,
      heightOffset: k.heightOffset,
      collected: k.collected,
    }));
  }

  private pickStorySegmentType(idx: number, spec: StoryLevelSpec): EndlessSegmentType {
    if (spec.level === 0) return 'straight';
    if (idx === 0) return 'straight';
    if (idx === 1) return spec.terrainBiome === 'forest' ? 'forest' : 'straight';

    if (this.waterSequenceRemaining > 0) {
      this.waterSequenceRemaining -= 1;
      if (this.waterSequenceRemaining === 0) return 'water-exit';
      if (this.waterSequenceRemaining === 2) return 'water-flume';
      return this.rng() < 0.5 ? 'water-tunnel' : 'water-curve';
    }

    const allowWater = spec.terrainBiome === 'canyon' || spec.terrainBiome === 'meadow' || spec.terrainBiome === 'forest';
    if (allowWater && this.waterCooldown <= 0 && idx >= 4 && this.rng() < 0.28) {
      this.waterSequenceRemaining = 3;
      this.waterCooldown = 6 + Math.floor(this.rng() * 3);
      return 'water-entry';
    }
    this.waterCooldown = Math.max(0, this.waterCooldown - 1);

    if (spec.terrainBiome === 'crystal-cavern') {
      const cavePool: EndlessSegmentType[] = ['crystal-cave', 'tunnel', 'curve-left', 'curve-right', 'downhill', 'straight'];
      return cavePool[Math.floor(this.rng() * cavePool.length)]!;
    }
    if (spec.terrainBiome === 'foundry') {
      const foundryPool: EndlessSegmentType[] = ['tunnel', 'bridge', 'uphill', 'downhill', 'curve-left', 'curve-right', 'straight'];
      return foundryPool[Math.floor(this.rng() * foundryPool.length)]!;
    }
    if (spec.terrainBiome === 'frozen') {
      const icePool: EndlessSegmentType[] = ['tunnel', 'crystal-cave', 'downhill', 'curve-left', 'curve-right', 'straight'];
      return icePool[Math.floor(this.rng() * icePool.length)]!;
    }
    const canyonPool: EndlessSegmentType[] = ['straight', 'uphill', 'downhill', 'bridge', 'curve-left', 'curve-right', 'tunnel'];
    return canyonPool[Math.floor(this.rng() * canyonPool.length)]!;
  }

  private pickNextSegmentType(idx: number): EndlessSegmentType {
    if (this.storyConfig) {
      return this.pickStorySegmentType(idx, this.storyConfig.spec);
    }
    if (idx === 0) return 'straight';
    if (idx === 1) return 'forest';
    if (idx === 2) return this.rng() < 0.5 ? 'curve-left' : 'curve-right';

    // Continue active Wonderla water ride sequence smoothly before exiting
    if (this.waterSequenceRemaining > 0) {
      this.waterSequenceRemaining -= 1;
      if (this.waterSequenceRemaining === 0) return 'water-exit';
      if (this.waterSequenceRemaining === 2) return 'water-flume';
      if (this.waterSequenceRemaining === 1) return this.rng() < 0.5 ? 'water-tunnel' : 'water-curve';
      return 'water-flume';
    }

    // Trigger a Wonderla water-ride sequence reliably at chunk 3 and seeded periodically afterward
    if (idx === 3 || (this.waterCooldown <= 0 && this.rng() < 0.42)) {
      this.waterSequenceRemaining = 3; // flume + curve/tunnel + exit
      this.waterCooldown = 4 + Math.floor(this.rng() * 3);
      return 'water-entry';
    }
    this.waterCooldown = Math.max(0, this.waterCooldown - 1);

    // Branching route fork periodically
    if (this.branchCooldown <= 0 && idx >= 7 && this.rng() < 0.55) {
      this.branchCooldown = 4 + Math.floor(this.rng() * 3);
      return 'branch';
    }
    this.branchCooldown = Math.max(0, this.branchCooldown - 1);

    const pool: EndlessSegmentType[] = [
      'forest',
      'curve-right',
      'uphill',
      'bridge',
      'downhill',
      'tunnel',
      'crystal-cave',
      'curve-left',
      'straight',
    ];
    return pool[Math.floor(this.rng() * pool.length)]!;
  }

  private biomeForType(type: EndlessSegmentType): BiomeKind {
    switch (type) {
      case 'water-entry':
      case 'water-flume':
      case 'water-curve':
      case 'water-tunnel':
      case 'water-exit':
        return 'water';
      case 'tunnel':
        return 'tunnel';
      case 'crystal-cave':
        return 'crystal-cave';
      case 'bridge':
        return 'bridge';
      case 'forest':
        return 'forest';
      case 'uphill':
      case 'downhill':
        return 'canyon';
      default:
        return 'meadow';
    }
  }

  private appendNextChunk(): TrackChunk {
    const idx = this.nextChunkIndex++;
    const type = this.pickNextSegmentType(idx);
    const biome = this.biomeForType(type);
    const isWater = biome === 'water';
    const isTunnel = type === 'tunnel' || type === 'crystal-cave' || type === 'water-tunnel';
    const isBranch = type === 'branch';

    // Control point deltas for C1 continuity
    const stepLen = isBranch ? 10 : 8.5;
    const steps = 6;
    const points: THREE.Vector3[] = [];
    const cur = this.cursorPos.clone();
    let yaw = this.cursorYaw;

    // Gentle deterministic yaw/pitch steering per segment type
    const targetYawTurn =
      type === 'curve-left' || type === 'water-curve'
        ? 0.42
        : type === 'curve-right'
          ? -0.42
          : type === 'forest'
            ? (idx % 2 === 0 ? 0.22 : -0.22)
            : 0;

    // Keep track yaw bounded softly around -Z so sunlight & direction feel natural
    const clampedTurn = THREE.MathUtils.clamp(yaw + targetYawTurn, -1.05, 1.05) - yaw;
    const turnPerStep = clampedTurn / (steps - 1);

    // Elevation profile per segment
    let dyPerStep = 0;
    if (type === 'uphill') dyPerStep = 1.65;
    else if (type === 'downhill') dyPerStep = -1.55;
    else if (type === 'water-entry') dyPerStep = -0.55;
    else if (type === 'water-flume') dyPerStep = -1.85;
    else if (type === 'water-exit') dyPerStep = 0.35;
    else if (type === 'bridge') dyPerStep = 0.15;

    // First two points strictly align with incoming tangent for C1 continuity!
    points.push(cur.clone());
    const initFwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    cur.addScaledVector(initFwd, stepLen);
    points.push(cur.clone());

    for (let s = 2; s <= steps; s++) {
      yaw += turnPerStep;
      const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      cur.addScaledVector(fwd, stepLen);
      const nextY = THREE.MathUtils.clamp(cur.y + dyPerStep, 0.24, 34);
      cur.y = nextY;
      points.push(cur.clone());
    }

    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const length = curve.getLength();
    const startDist = this.cursorDist;
    const endDist = startDist + length;

    const branchLeftLabel = isBranch ? '◆ Crystal Risk' : undefined;
    const branchRightLabel = isBranch ? '⬡ Emerald Safe' : undefined;

    const chunkGroup = new THREE.Group();
    const ownedGeos: THREE.BufferGeometry[] = [];
    const chunk: TrackChunk = {
      index: idx,
      type,
      biome,
      isWater,
      isTunnel,
      isBranch,
      ...(branchLeftLabel ? { branchLeftLabel } : {}),
      ...(branchRightLabel ? { branchRightLabel } : {}),
      startDist,
      length,
      endDist,
      curve,
      group: chunkGroup,
      collectibles: [],
      obstacles: [],
      ownedGeos,
      lightAnchors: [],
    };

    this.buildChunkGeometry(chunk);
    this.populateChunkGameplay(chunk);

    this.group.add(chunkGroup);
    this.chunks.push(chunk);

    // Advance cursor cleanly to end of chunk
    const endPos = curve.getPointAt(1);
    const endTan = curve.getTangentAt(1);
    this.cursorPos.copy(endPos);
    this.cursorYaw = Math.atan2(-endTan.x, -endTan.z);
    this.cursorDist = endDist;

    return chunk;
  }

  private addChunkMesh(
    chunk: TrackChunk,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot?: [number, number, number],
    scale?: [number, number, number],
    castShadow = false,
  ): THREE.Mesh {
    chunk.ownedGeos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    if (rot) mesh.rotation.set(...rot);
    if (scale) mesh.scale.set(...scale);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    chunk.group.add(mesh);
    return mesh;
  }

  private addChunkInstanced(
    chunk: TrackChunk,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    transforms: Array<{ pos: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number]; quat?: THREE.Quaternion; color?: number }>,
    castShadow = false,
    receiveShadow = true,
    disposeWithChunk = true,
  ): THREE.InstancedMesh | null {
    if (transforms.length === 0) {
      if (disposeWithChunk) geo.dispose();
      return null;
    }
    if (disposeWithChunk) {
      chunk.ownedGeos.push(geo);
    }
    const inst = new THREE.InstancedMesh(geo, mat, transforms.length);
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const eul = new THREE.Euler();
    const col = new THREE.Color();
    let hasColor = false;
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i]!;
      pos.set(t.pos[0], t.pos[1], t.pos[2]);
      if (t.quat) {
        quat.copy(t.quat);
      } else if (t.rot) {
        eul.set(t.rot[0], t.rot[1], t.rot[2]);
        quat.setFromEuler(eul);
      } else {
        quat.identity();
      }
      if (t.scale) scl.set(t.scale[0], t.scale[1], t.scale[2]);
      else scl.set(1, 1, 1);
      _mat.compose(pos, quat, scl);
      inst.setMatrixAt(i, _mat);
      if (t.color !== undefined) {
        col.setHex(t.color);
        inst.setColorAt(i, col);
        hasColor = true;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (hasColor && inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    chunk.group.add(inst);
    return inst;
  }

  private getMilepostSignMat(
    label: string,
    accent: 'standard' | 'bronze' | 'silver' | 'gold',
  ): THREE.MeshStandardMaterial {
    const key = `${accent}:${label}`;
    const existing = this.milepostSignCache.get(key);
    if (existing) return existing.mat;

    const tex = createMilepostLabelTexture(label, accent);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: accent === 'standard' ? 0.24 : 0.42,
      roughness: 0.46,
      metalness: accent === 'standard' ? 0.08 : 0.35,
    });
    if (tex) {
      this.milepostSignCache.set(key, { mat, tex });
    } else {
      this.sharedMats.push(mat);
    }
    return mat;
  }

  private addChunkRailHardware(chunk: TrackChunk, tieCount: number): void {
    const { curve } = chunk;
    const xAxis = new THREE.Vector3(1, 0, 0);
    const sleepers: Array<{ pos: [number, number, number]; quat: THREE.Quaternion }> = [];
    const plates: Array<{ pos: [number, number, number]; quat: THREE.Quaternion }> = [];

    for (let i = 0; i < tieCount; i++) {
      const u = (i + 0.5) / tieCount;
      curve.getPointAt(u, _p);
      curve.getTangentAt(u, _t).normalize();
      _r.crossVectors(_t, UP).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(xAxis, _r);
      sleepers.push({ pos: [_p.x, _p.y - 0.35, _p.z], quat });
      plates.push({ pos: [_p.x, _p.y - 0.25, _p.z], quat });
    }

    this.addChunkInstanced(chunk, this.sharedTrack.sleeperGeo, this.woodMat, sleepers, true, true, false);
    this.addChunkInstanced(chunk, this.sharedTrack.tiePlateSpikeGeo, this.ironMat, plates, false, true, false);

    // Bolted rail-joint fishplates spaced along rails
    const jointUs = [0.06, 0.36, 0.66, 0.94];
    const joints: Array<{ pos: [number, number, number]; quat: THREE.Quaternion }> = [];
    for (const u of jointUs) {
      curve.getPointAt(u, _p);
      curve.getTangentAt(u, _t).normalize();
      _r.crossVectors(_t, UP).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(xAxis, _r);
      joints.push({ pos: [_p.x, _p.y - 0.25, _p.z], quat });
    }
    this.addChunkInstanced(chunk, this.sharedTrack.fishplateGeo, this.ironMat, joints, false, true, false);
  }

  private addChunkMileposts(chunk: TrackChunk): void {
    const { curve, startDist, length, endDist, isWater } = chunk;
    const milestones: Array<{ dist: number; label: string; accent: 'standard' | 'bronze' | 'silver' | 'gold' }> = [];

    const medalDefs: Array<{ dist: number; label: string; accent: 'bronze' | 'silver' | 'gold' }> = [
      { dist: 250, label: '250 m', accent: 'bronze' },
      { dist: 550, label: '550 m', accent: 'silver' },
      { dist: 950, label: '950 m', accent: 'gold' },
    ];
    for (const medal of medalDefs) {
      if (medal.dist >= startDist && medal.dist < endDist) {
        milestones.push(medal);
      }
    }

    const firstHundred = Math.ceil(Math.max(100, startDist) / 100) * 100;
    for (let d = firstHundred; d < endDist; d += 100) {
      if (d === 250 || d === 550 || d === 950) continue;
      milestones.push({ dist: d, label: `${d} m`, accent: 'standard' });
    }

    for (const ms of milestones) {
      const u = THREE.MathUtils.clamp((ms.dist - startDist) / Math.max(0.01, length), 0.08, 0.92);
      curve.getPointAt(u, _p);
      curve.getTangentAt(u, _t).normalize();
      _r.crossVectors(_t, UP).normalize();
      const signYaw = Math.atan2(-_t.x, -_t.z);

      if (ms.accent === 'standard') {
        const lat = isWater ? 3.25 : 2.65;
        const postPos: [number, number, number] = [_p.x + _r.x * lat, _p.y - 0.25, _p.z + _r.z * lat];
        const rotY = signYaw + 0.34;

        const frame = new THREE.Mesh(this.sharedTrack.milepostFrameGeo, this.darkWoodMat);
        frame.position.set(...postPos);
        frame.rotation.y = rotY;
        frame.castShadow = true;
        frame.receiveShadow = true;
        chunk.group.add(frame);

        const plaque = new THREE.Mesh(
          this.sharedTrack.milepostSignGeo,
          this.getMilepostSignMat(ms.label, 'standard'),
        );
        plaque.position.set(...postPos);
        plaque.rotation.y = rotY;
        chunk.group.add(plaque);
      } else {
        const archPos: [number, number, number] = [_p.x, _p.y - 0.25, _p.z];
        const archMat =
          ms.accent === 'gold'
            ? this.crystalAmberMat
            : ms.accent === 'silver'
              ? this.ironMat
              : this.woodMat;

        const archFrame = new THREE.Mesh(this.sharedTrack.medalArchFrameGeo, archMat);
        archFrame.position.set(...archPos);
        archFrame.rotation.y = signYaw;
        archFrame.castShadow = true;
        archFrame.receiveShadow = true;
        chunk.group.add(archFrame);

        const banner = new THREE.Mesh(
          this.sharedTrack.medalArchBannerGeo,
          this.getMilepostSignMat(ms.label, ms.accent),
        );
        banner.position.set(...archPos);
        banner.rotation.y = signYaw;
        chunk.group.add(banner);

        chunk.lightAnchors.push({
          pos: new THREE.Vector3(_p.x, _p.y + 4.3, _p.z),
          color: ms.accent === 'gold' ? 0xffd54f : ms.accent === 'silver' ? 0xcbe8ff : 0xff9f55,
          intensity: 1.75,
          distance: 18,
        });
      }
    }
  }

  private buildChunkGeometry(chunk: TrackChunk): void {
    const { curve, isWater, isTunnel, isBranch, type, biome } = chunk;
    const samples = 24;

    // 1. Valley terrain embankment / water flume / bridge deck + true I-beam rails
    if (isWater) {
      this.buildWaterFlumeGeometry(chunk, samples);
    } else if (isBranch) {
      this.buildBranchTrackGeometry(chunk, samples);
    } else {
      // Swept Vignoles I-beam steel rails (flat running crown at y = -0.085, web & foot)
      const railParts: THREE.BufferGeometry[] = [];
      for (const side of [-1, 1]) {
        railParts.push(
          buildSweptProfileGeometry(curve, {
            samples,
            profile: I_BEAM_RAIL_PROFILE,
            closed: true,
            uRepeat: 1,
            vRepeat: 14,
            getLateralOffset: () => side * 0.94,
          }),
        );
      }
      const mergedRail = mergeGeometries(railParts, false);
      for (const g of railParts) g.dispose();
      if (mergedRail) this.addChunkMesh(chunk, mergedRail, this.railMat, [0, 0, 0], undefined, undefined, true);

      // Sloped crushed-gravel ballast embankment on non-bridge chunks
      if (type !== 'bridge') {
        const ballastGeo = buildSweptProfileGeometry(curve, {
          samples,
          profile: BALLAST_PRISM_PROFILE,
          closed: false,
          uRepeat: 3,
          vRepeat: 12,
        });
        this.addChunkMesh(chunk, ballastGeo, this.ballastMat, [0, 0, 0]);
      }

      // Instanced beveled sleepers, twin iron tie plates + rail spikes, and bolted fishplates
      this.addChunkRailHardware(chunk, 26);

      // Cross-braced timber trestle bridge OR lush green valley floor strips
      if (type === 'bridge') {
        const deckGeo = buildSweptProfileGeometry(curve, {
          samples,
          profile: BRIDGE_DECK_PROFILE,
          closed: true,
          uRepeat: 3,
          vRepeat: 10,
        });
        this.addChunkMesh(chunk, deckGeo, this.darkWoodMat, [0, 0, 0], undefined, undefined, true);

        const guardParts = [
          buildSweptProfileGeometry(curve, {
            samples,
            profile: BRIDGE_GUARD_PROFILE_LEFT,
            closed: true,
            uRepeat: 1,
            vRepeat: 12,
          }),
          buildSweptProfileGeometry(curve, {
            samples,
            profile: BRIDGE_GUARD_PROFILE_RIGHT,
            closed: true,
            uRepeat: 1,
            vRepeat: 12,
          }),
        ];
        const mergedGuards = mergeGeometries(guardParts, false);
        for (const g of guardParts) g.dispose();
        if (mergedGuards) this.addChunkMesh(chunk, mergedGuards, this.ironMat, [0, 0, 0], undefined, undefined, true);

        const caps: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];
        const posts: Array<{ pos: [number, number, number]; rot: [number, number, number]; scale: [number, number, number] }> = [];
        const braces: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];
        const piers: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];
        const stanchions: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];

        for (let i = 0; i <= 6; i++) {
          const u = i / 6;
          curve.getPointAt(u, _p);
          curve.getTangentAt(u, _t).normalize();
          const yaw = Math.atan2(_t.x, _t.z);
          const h = Math.max(4.4, _p.y + 4.8);
          caps.push({ pos: [_p.x, _p.y - 0.78, _p.z], rot: [0, yaw, 0] });
          posts.push({ pos: [_p.x, _p.y - 0.68 - h * 0.5, _p.z], rot: [0, yaw, 0], scale: [1, h, 1] });
          stanchions.push({ pos: [_p.x, _p.y - 0.14, _p.z], rot: [0, yaw, 0] });
          piers.push({ pos: [_p.x, -4.45, _p.z], rot: [0, yaw, 0] });
          if (h > 4.6) {
            braces.push({ pos: [_p.x, _p.y - 2.65, _p.z], rot: [0, yaw, 0] });
          }
        }
        this.addChunkInstanced(chunk, this.sharedTrack.bridgeCapGeo, this.woodMat, caps, true, true, false);
        this.addChunkInstanced(chunk, this.sharedTrack.bridgePostGeo, this.woodMat, posts, true, true, false);
        this.addChunkInstanced(chunk, this.sharedTrack.bridgeXBraceGeo, this.darkWoodMat, braces, true, true, false);
        this.addChunkInstanced(chunk, this.sharedTrack.bridgePierGeo, this.stoneMat, piers, false, true, false);
        this.addChunkInstanced(chunk, this.sharedTrack.bridgeStanchionGeo, this.ironMat, stanchions, true, true, false);

        // Water gorge far beneath bridge
        curve.getPointAt(0.5, _p);
        curve.getTangentAt(0.5, _t).normalize();
        this.addChunkMesh(
          chunk,
          new THREE.PlaneGeometry(44, chunk.length + 12),
          this.waterMat,
          [_p.x, -4.5, _p.z],
          [-Math.PI / 2, 0, Math.atan2(_t.x, _t.z)],
        );
      }
    }

    // Distance Mileposts & Bronze/Silver/Gold Milestone Arches
    this.addChunkMileposts(chunk);

    // 2. Instanced Biome Scenery (Tunnel shells, crystal clusters, forest trees, trackside arches)
    if (isTunnel) {
      const archSteps = Math.max(1, Math.ceil(chunk.length / 11));
      const ribTransforms: Array<{ pos: [number, number, number]; quat: THREE.Quaternion }> = [];
      const postTransforms: Array<{ pos: [number, number, number] }> = [];
      const lanternTransforms: Array<{ pos: [number, number, number] }> = [];
      const tunnelForward = new THREE.Vector3(0, 0, 1);
      const archQuat = new THREE.Quaternion();
      const archEuler = new THREE.Euler();
      const localOffset = new THREE.Vector3();

      for (let i = 0; i <= archSteps; i++) {
        const u = i / archSteps;
        curve.getPointAt(u, _p);
        curve.getTangentAt(u, _t).normalize();
        const yaw = Math.atan2(_t.x, _t.z);
        const pitch = -Math.asin(THREE.MathUtils.clamp(_t.y, -0.5, 0.5));

        archEuler.set(pitch, yaw, 0);
        archQuat.setFromEuler(archEuler);
        localOffset.set(0, 0.25, 0).applyQuaternion(archQuat).add(_p);
        const ribQuat = new THREE.Quaternion().setFromUnitVectors(tunnelForward, _t);
        ribTransforms.push({ pos: [localOffset.x, localOffset.y, localOffset.z], quat: ribQuat });

        if (i % 2 === 0) {
          for (const side of [-1, 1]) {
            postTransforms.push({
              pos: [
                _p.x + Math.cos(yaw) * side * 3.8,
                _p.y + 3.0,
                _p.z - Math.sin(yaw) * side * 3.8,
              ],
            });
          }
          const lx = _p.x + Math.cos(yaw) * (i % 4 === 0 ? -3.2 : 3.2);
          const ly = _p.y + 4.1;
          const lz = _p.z - Math.sin(yaw) * (i % 4 === 0 ? -3.2 : 3.2);
          lanternTransforms.push({ pos: [lx, ly, lz] });
          chunk.lightAnchors.push({
            pos: new THREE.Vector3(lx, ly - 0.5, lz),
            color: isWater ? 0x45ebff : biome === 'crystal-cave' ? 0x3ef5ad : 0xffae4e,
            intensity: 1.65,
            distance: 18,
          });
        }
      }

      const openRibGeo = new THREE.TorusGeometry(3.8, 0.12, 6, 20, Math.PI);
      const lMat = isWater ? this.crystalCyanMat : biome === 'crystal-cave' ? this.crystalEmeraldMat : this.lanternMat;
      const ribMesh = this.addChunkInstanced(chunk, openRibGeo, this.stoneMat, ribTransforms);
      if (ribMesh) ribMesh.name = 'open-tunnel-arch-ribs';
      this.addChunkInstanced(chunk, new THREE.BoxGeometry(0.55, 6.2, 0.55), this.woodMat, postTransforms);
      this.addChunkInstanced(chunk, new THREE.SphereGeometry(0.28, 8, 6), lMat, lanternTransforms, false, false);
    }

    // Instanced crystal cave clusters
    if (type === 'crystal-cave') {
      const caveCrystals: Array<{ pos: [number, number, number]; rot: [number, number, number]; color: number }> = [];
      const cols = [0x54ebff, 0x3cf5a9, 0xff943d];
      for (let i = 0; i < 8; i++) {
        const u = (i + 0.5) / 8;
        curve.getPointAt(u, _p);
        curve.getTangentAt(u, _t).normalize();
        _r.crossVectors(_t, UP).normalize();
        const side = i % 2 === 0 ? 1 : -1;
        caveCrystals.push({
          pos: [_p.x + _r.x * side * 3.8, _p.y + 1.2, _p.z + _r.z * side * 3.8],
          rot: [0.2, i, -0.35 * side],
          color: cols[i % 3]!,
        });
      }
      this.addChunkInstanced(chunk, new THREE.CylinderGeometry(0.28, 0.62, 2.8, 6), this.crystalClusterMat, caveCrystals, false, true);
    }
  }

  private buildWaterFlumeGeometry(chunk: TrackChunk, samples: number): void {
    const { curve, type } = chunk;
    const flumeGeo = buildSweptProfileGeometry(curve, {
      samples,
      profile: WATER_FLUME_PROFILE,
      closed: true,
      uRepeat: 3,
      vRepeat: 12,
    });
    this.addChunkMesh(chunk, flumeGeo, this.flumeWallMat, [0, 0, 0], undefined, undefined, true);

    const foamParts = [
      buildSweptProfileGeometry(curve, {
        samples,
        profile: WATER_FLUME_FOAM_LEFT,
        closed: true,
        uRepeat: 1,
        vRepeat: 10,
      }),
      buildSweptProfileGeometry(curve, {
        samples,
        profile: WATER_FLUME_FOAM_RIGHT,
        closed: true,
        uRepeat: 1,
        vRepeat: 10,
      }),
    ];
    const mergedFoam = mergeGeometries(foamParts, false);
    for (const g of foamParts) g.dispose();
    if (mergedFoam) this.addChunkMesh(chunk, mergedFoam, this.foamMat, [0, 0, 0]);

    const cliffBlocks: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];
    const falls: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];

    for (let i = 0; i < 8; i++) {
      if ((type === 'water-flume' || type === 'water-entry') && (i === 2 || i === 6)) {
        const u = (i + 0.5) / 8;
        curve.getPointAt(u, _p);
        curve.getTangentAt(u, _t).normalize();
        _r.crossVectors(_t, UP).normalize();
        const yaw = Math.atan2(_t.x, _t.z);
        for (const side of [-1, 1]) {
          const wx = _p.x + _r.x * side * 5.2;
          const wz = _p.z + _r.z * side * 5.2;
          cliffBlocks.push({ pos: [wx + _r.x * side * 1.4, _p.y + 4.5, wz + _r.z * side * 1.4], rot: [0, yaw + i * 0.4, 0] });
          falls.push({ pos: [wx, _p.y + 4.6, wz], rot: [0, yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0] });
        }
      }
    }

    this.addChunkInstanced(chunk, new THREE.CylinderGeometry(1.75, 2.35, 11, 7), this.stoneMat, cliffBlocks);
    this.addChunkInstanced(chunk, new THREE.PlaneGeometry(3.2, 11), this.waterfallMat, falls, false, false);

    // Smooth curved animated water surface ribbon inside the trough
    const ribbon = this.buildWaterRibbonGeometry(curve, samples, 1.92);
    const mesh = this.addChunkMesh(chunk, ribbon, this.waterMat, [0, 0.08, 0]);
    chunk.waterSurface = mesh;

    // Entry splash banner arch (framed timber lintel + teal flume trim + crystal finials)
    if (type === 'water-entry') {
      curve.getPointAt(0.15, _p);
      curve.getTangentAt(0.15, _t).normalize();
      const yaw = Math.atan2(_t.x, _t.z);
      for (const side of [-1, 1]) {
        const px = _p.x + Math.cos(yaw) * side * 3.1;
        const pz = _p.z - Math.sin(yaw) * side * 3.1;
        this.addChunkMesh(chunk, new THREE.CylinderGeometry(0.24, 0.3, 6.0, 8), this.woodMat, [px, _p.y + 2.8, pz]);
        this.addChunkMesh(chunk, new THREE.OctahedronGeometry(0.32, 0), this.crystalCyanMat, [px, _p.y + 6.0, pz]);
      }
      this.addChunkMesh(chunk, new THREE.BoxGeometry(6.9, 0.66, 0.56), this.darkWoodMat, [_p.x, _p.y + 5.7, _p.z], [0, yaw, 0], undefined, true);
      this.addChunkMesh(chunk, new THREE.BoxGeometry(5.6, 0.34, 0.62), this.flumeWallMat, [_p.x, _p.y + 5.7, _p.z], [0, yaw, 0]);
      chunk.lightAnchors.push({ pos: new THREE.Vector3(_p.x, _p.y + 4.8, _p.z), color: 0x45ebff, intensity: 1.5, distance: 18 });
    }
  }

  private buildWaterRibbonGeometry(curve: THREE.CatmullRomCurve3, samples: number, halfWidth: number): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      curve.getPointAt(u, _p);
      curve.getTangentAt(u, _t).normalize();
      _r.crossVectors(_t, UP).normalize();
      const lx = _p.x - _r.x * halfWidth;
      const ly = _p.y;
      const lz = _p.z - _r.z * halfWidth;
      const rx = _p.x + _r.x * halfWidth;
      const ry = _p.y;
      const rz = _p.z + _r.z * halfWidth;
      positions.push(lx, ly, lz, rx, ry, rz);
      uvs.push(0, u * 4, 1, u * 4);
      if (i < samples) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildBranchTrackGeometry(chunk: TrackChunk, samples: number): void {
    const { curve } = chunk;
    // Left & Right diverging I-beam steel rails smoothly separating to ±1.75m and merging back at u = 1
    const branchRails: THREE.BufferGeometry[] = [];
    for (const branchSide of [-1, 1] as const) {
      for (const railSide of [-1, 1]) {
        branchRails.push(
          buildSweptProfileGeometry(curve, {
            samples,
            profile: I_BEAM_RAIL_PROFILE,
            closed: true,
            uRepeat: 1,
            vRepeat: 14,
            getLateralOffset: (u) => branchSide * 1.75 * this.branchSpread(u) + railSide * 0.94,
          }),
        );
      }
    }
    const mergedBranchRails = mergeGeometries(branchRails, false);
    for (const g of branchRails) g.dispose();
    if (mergedBranchRails) {
      this.addChunkMesh(chunk, mergedBranchRails, this.railMat, [0, 0, 0], undefined, undefined, true);
    }

    // Widening crushed-gravel ballast bed supporting the split Y-fork
    const branchBallast = buildSweptProfileGeometry(curve, {
      samples,
      profile: BALLAST_PRISM_PROFILE,
      closed: false,
      uRepeat: 4,
      vRepeat: 12,
      getScaleX: (u) => 1 + this.branchSpread(u) * 1.15,
    });
    this.addChunkMesh(chunk, branchBallast, this.ballastMat, [0, 0, 0]);

    // Instanced wide beveled sleepers + left/right iron tie plates & spikes under the split zone
    const tieCount = 28;
    const xAxis = new THREE.Vector3(1, 0, 0);
    const branchTies: Array<{ pos: [number, number, number]; quat: THREE.Quaternion; scale: [number, number, number] }> = [];
    const branchPlates: Array<{ pos: [number, number, number]; quat: THREE.Quaternion }> = [];
    for (let i = 0; i < tieCount; i++) {
      const u = (i + 0.5) / tieCount;
      const spread = this.branchSpread(u);
      curve.getPointAt(u, _p);
      curve.getTangentAt(u, _t).normalize();
      _r.crossVectors(_t, UP).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(xAxis, _r);
      const tieScaleX = (2.96 + spread * 3.5) / 2.96;
      branchTies.push({
        pos: [_p.x, _p.y - 0.35, _p.z],
        quat,
        scale: [tieScaleX, 1, 1],
      });
      for (const branchSide of [-1, 1] as const) {
        const lat = branchSide * 1.75 * spread;
        branchPlates.push({
          pos: [_p.x + _r.x * lat, _p.y - 0.25, _p.z + _r.z * lat],
          quat,
        });
      }
    }
    this.addChunkInstanced(chunk, this.sharedTrack.sleeperGeo, this.woodMat, branchTies, true, true, false);
    this.addChunkInstanced(chunk, this.sharedTrack.tiePlateSpikeGeo, this.ironMat, branchPlates, false, true, false);

    // Glowing overhead Y-Split Direction Signpost at u = 0.06
    curve.getPointAt(0.06, _p);
    curve.getTangentAt(0.06, _t).normalize();
    const yaw = Math.atan2(_t.x, _t.z);
    for (const side of [-1, 1]) {
      this.addChunkMesh(chunk, new THREE.CylinderGeometry(0.22, 0.28, 6.2, 7), this.woodMat, [_p.x + Math.cos(yaw) * side * 3.6, _p.y + 3.0, _p.z - Math.sin(yaw) * side * 3.6]);
    }
    this.addChunkMesh(chunk, new THREE.BoxGeometry(7.8, 0.6, 0.45), this.darkWoodMat, [_p.x, _p.y + 5.8, _p.z], [0, yaw, 0]);
    this.addChunkMesh(chunk, new THREE.BoxGeometry(2.6, 0.52, 0.55), this.crystalCyanMat, [_p.x - Math.cos(yaw) * 1.8, _p.y + 5.8, _p.z + Math.sin(yaw) * 1.8], [0, yaw, 0]);
    this.addChunkMesh(chunk, new THREE.BoxGeometry(2.6, 0.52, 0.55), this.crystalEmeraldMat, [_p.x + Math.cos(yaw) * 1.8, _p.y + 5.8, _p.z - Math.sin(yaw) * 1.8], [0, yaw, 0]);
    chunk.lightAnchors.push({ pos: new THREE.Vector3(_p.x, _p.y + 4.8, _p.z), color: 0x52f2c8, intensity: 1.6, distance: 16 });
  }

  public branchSpread(u: number): number {
    if (u < 0.18) return THREE.MathUtils.smoothstep(u, 0.02, 0.18);
    if (u > 0.82) return 1 - THREE.MathUtils.smoothstep(u, 0.82, 0.98);
    return 1;
  }

  private populateChunkGameplay(chunk: TrackChunk): void {
    if (this.storyConfig) {
      this.populateStoryChunkGameplay(chunk);
      return;
    }

    const idx = chunk.index;
    const difficulty = Math.min(1, chunk.startDist / 2600); // ramps smoothly with distance

    // Keep chunk 0 and chunk 2 curve completely obstacle-free for smooth launch & early flow
    if (idx === 0 || idx === 2) {
      for (let i = 0; i < 5; i++) {
        this.spawnCollectible(chunk, 'gold', 0.25 + i * 0.14, idx === 2 ? Math.sin(i * 0.8) * 0.55 : 0, 1.4, 0, false);
      }
      return;
    }

    // Chunk 1 gentle onboarding: 1 clearly visible steer-able tree + safe-lane coin arc
    if (idx === 1) {
      const steerLane = this.rng() < 0.5 ? -0.85 : 0.85;
      const safeLane = -steerLane;
      this.spawnObstacle(chunk, 'fallen-tree', 0.52, steerLane, 0);
      for (let i = 0; i < 5; i++) {
        this.spawnCollectible(chunk, i === 2 ? 'diamond' : 'gold', 0.22 + i * 0.14, safeLane, 1.42, 0, false);
      }
      return;
    }

    if (chunk.isBranch) {
      // Left branch (-1): Higher risk (2 obstacles) + Diamonds & Treasure!
      this.spawnObstacle(chunk, 'low-barrier', 0.36, -1.75, -1);
      this.spawnObstacle(chunk, 'overhead-beam', 0.68, -1.75, -1);
      this.spawnCollectible(chunk, 'diamond', 0.36, -1.75, 2.5, -1, true);
      this.spawnCollectible(chunk, 'treasure', 0.52, -1.75, 1.45, -1, true);
      this.spawnCollectible(chunk, 'diamond', 0.68, -1.75, 0.95, -1, true);

      // Right branch (+1): Safer scenic gold & emerald shard ribbon + 1 dodgeable side obstacle
      this.spawnObstacle(chunk, 'fallen-tree', 0.52, 1.75 + 0.82, 1);
      for (let i = 0; i < 5; i++) {
        const u = 0.26 + i * 0.12;
        this.spawnCollectible(chunk, i === 2 ? 'shard' : 'gold', u, 1.75 - 0.65, 1.42, 1, true);
      }
      return;
    }

    // Choose 1..2 obstacle slots spaced well apart inside the chunk
    const obstacleSlots = difficulty > 0.5 ? [0.28, 0.68] : [0.4 + (this.rng() - 0.5) * 0.14];
    const usedCollectibleZones: number[] = [];

    for (let sIdx = 0; sIdx < obstacleSlots.length; sIdx++) {
      const u = obstacleSlots[sIdx]!;
      const obsKind = this.pickObstacleKind(chunk);
      const isFullTrackAction =
        obsKind === 'low-barrier' ||
        obsKind === 'broken-rail' ||
        obsKind === 'overhead-beam' ||
        obsKind === 'hanging-stalactite' ||
        obsKind === 'water-gate' ||
        obsKind === 'moving-cart';
      // Always place steer obstacles cleanly on left (-0.82) or right (+0.82) so opposite lane is wide open
      const lanePick = isFullTrackAction ? 0 : (this.rng() < 0.5 ? -0.82 : 0.82);

      this.spawnObstacle(chunk, obsKind, u, lanePick, 0);
      usedCollectibleZones.push(u);

      // Place action-rewarding collectibles tied to each obstacle type!
      if (obsKind === 'low-barrier' || obsKind === 'broken-rail') {
        // Jump arc over obstacle!
        for (const off of [-0.07, 0, 0.07]) {
          const arcY = off === 0 ? 2.55 : 2.1;
          this.spawnCollectible(chunk, off === 0 ? 'diamond' : 'gold', u + off, 0, arcY, 0, false);
        }
      } else if (obsKind === 'overhead-beam' || obsKind === 'hanging-stalactite' || obsKind === 'water-gate') {
        // Low duck ribbon beneath beam!
        for (const off of [-0.06, 0, 0.06]) {
          this.spawnCollectible(chunk, off === 0 ? 'shard' : 'gold', u + off, 0, 0.95, 0, false);
        }
      } else {
        // Safe steer lane reward beside solid obstacle
        const safeLane = lanePick > 0 ? -0.92 : lanePick < 0 ? 0.92 : (this.rng() < 0.5 ? -0.92 : 0.92);
        this.spawnCollectible(chunk, this.rng() < 0.28 ? 'diamond' : 'gold', u, safeLane, 1.42, 0, false);
      }
    }

    // Add extra gold wave or water collectible trail between obstacles
    const waveStart = obstacleSlots.length === 1 ? 0.68 : 0.08;
    const wavePhase = this.rng() * Math.PI * 2;
    for (let i = 0; i < 4; i++) {
      const u = waveStart + i * 0.055;
      if (usedCollectibleZones.some((zu) => Math.abs(zu - u) < 0.09)) continue;
      const lane = Math.sin(wavePhase + i * 0.75) * 0.85;
      const kind: RideCollectibleKind =
        i === 3 && this.rng() < 0.22 ? 'treasure' : i === 3 && chunk.isWater ? 'diamond' : 'gold';
      this.spawnCollectible(chunk, kind, u, lane, chunk.isWater ? 1.5 : 1.4, 0, false);
    }
  }

  private populateStoryChunkGameplay(chunk: TrackChunk): void {
    const cfg = this.storyConfig;
    if (!cfg) return;
    const { spec } = cfg;

    if (chunk.startDist > spec.gateDistanceMeters + 25) {
      return;
    }

    // Spawn Prison Gate Arch if this chunk covers gateDistanceMeters
    if (!cfg.gateSpawned && chunk.startDist <= spec.gateDistanceMeters && spec.gateDistanceMeters < chunk.endDist) {
      cfg.gateSpawned = true;
      const gateU = THREE.MathUtils.clamp(
        (spec.gateDistanceMeters - chunk.startDist) / Math.max(0.01, chunk.length),
        0.05,
        0.95,
      );
      this.spawnStoryGateArch(chunk, gateU, spec);
    }

    // Level 0: Mine Camp tutorial — 3 well-spaced hurdles (>= 65 m apart)
    if (spec.level === 0) {
      if (chunk.index === 0) {
        for (let i = 0; i < 5; i++) {
          this.spawnCollectible(chunk, 'gold', 0.24 + i * 0.14, 0, 1.4, 0, false);
        }
        return;
      }

      const tutorialSteps: Array<{ targetDist: number; kind: EndlessObstacleKind; lane: number }> = [
        { targetDist: 95, kind: 'low-barrier', lane: 0 },
        { targetDist: 165, kind: 'overhead-beam', lane: 0 },
        { targetDist: 235, kind: 'fallen-tree', lane: 0.82 },
      ];

      let spawnedInChunk = false;
      for (const step of tutorialSteps) {
        if (step.targetDist >= chunk.startDist && step.targetDist < chunk.endDist) {
          const u = THREE.MathUtils.clamp((step.targetDist - chunk.startDist) / Math.max(0.01, chunk.length), 0.16, 0.86);
          this.spawnObstacle(chunk, step.kind, u, step.lane, 0);
          spawnedInChunk = true;
          if (step.kind === 'low-barrier') {
            this.spawnCollectible(chunk, 'diamond', u, 0, 2.52, 0, false);
          } else if (step.kind === 'overhead-beam') {
            this.spawnCollectible(chunk, 'shard', u, 0, 0.95, 0, false);
          } else {
            this.spawnCollectible(chunk, 'gold', u, -0.88, 1.42, 0, false);
          }
        }
      }

      if (!spawnedInChunk && chunk.endDist < spec.gateDistanceMeters - 10) {
        for (let i = 0; i < 4; i++) {
          this.spawnCollectible(chunk, 'gold', 0.25 + i * 0.16, 0, 1.42, 0, false);
        }
      }
      return;
    }

    // Levels 1-5: Seeded story track with +-22 m key clearance & gate clearance
    const keyDistances = getStoryLevelKeyDistances(spec.level);
    const isNearKeyOrGate = (worldDist: number, keyPad: number, gatePad: number): boolean => {
      if (worldDist >= spec.gateDistanceMeters - gatePad) return true;
      for (const kd of keyDistances) {
        if (Math.abs(worldDist - kd) < keyPad) return true;
      }
      return false;
    };

    if (chunk.index === 0) {
      for (let i = 0; i < 5; i++) {
        this.spawnCollectible(chunk, 'gold', 0.25 + i * 0.14, 0, 1.4, 0, false);
      }
    } else if (chunk.index === 1) {
      const steerLane = this.rng() < 0.5 ? -0.82 : 0.82;
      this.spawnObstacle(chunk, 'fallen-tree', 0.52, steerLane, 0);
      for (let i = 0; i < 5; i++) {
        this.spawnCollectible(chunk, i === 2 ? 'diamond' : 'gold', 0.22 + i * 0.14, -steerLane, 1.42, 0, false);
      }
    } else {
      const density = Math.min(0.84, spec.startingDensity + chunk.startDist / 4500);
      const obstacleSlots = this.rng() < density ? [0.28, 0.68] : [0.42 + (this.rng() - 0.5) * 0.14];
      const usedCollectibleZones: number[] = [];

      for (const rawU of obstacleSlots) {
        const u = THREE.MathUtils.clamp(rawU, 0.14, 0.88);
        const slotDist = chunk.startDist + u * chunk.length;
        if (isNearKeyOrGate(slotDist, 22, 20)) continue;

        const obsKind = this.pickStoryObstacleKind(chunk, spec);
        const isFullTrackAction =
          obsKind === 'low-barrier' ||
          obsKind === 'broken-rail' ||
          obsKind === 'overhead-beam' ||
          obsKind === 'hanging-stalactite' ||
          obsKind === 'water-gate' ||
          obsKind === 'moving-cart';
        const lanePick = isFullTrackAction ? 0 : (this.rng() < 0.5 ? -0.82 : 0.82);

        this.spawnObstacle(chunk, obsKind, u, lanePick, 0);
        usedCollectibleZones.push(u);

        if (obsKind === 'low-barrier' || obsKind === 'broken-rail') {
          for (const off of [-0.07, 0, 0.07]) {
            const cDist = chunk.startDist + (u + off) * chunk.length;
            if (!isNearKeyOrGate(cDist, 18, 16)) {
              this.spawnCollectible(chunk, off === 0 ? 'diamond' : 'gold', u + off, 0, off === 0 ? 2.55 : 2.1, 0, false);
            }
          }
        } else if (obsKind === 'overhead-beam' || obsKind === 'hanging-stalactite' || obsKind === 'water-gate') {
          for (const off of [-0.06, 0, 0.06]) {
            const cDist = chunk.startDist + (u + off) * chunk.length;
            if (!isNearKeyOrGate(cDist, 18, 16)) {
              this.spawnCollectible(chunk, off === 0 ? 'shard' : 'gold', u + off, 0, 0.95, 0, false);
            }
          }
        } else {
          const safeLane = lanePick > 0 ? -0.92 : lanePick < 0 ? 0.92 : (this.rng() < 0.5 ? -0.92 : 0.92);
          if (!isNearKeyOrGate(slotDist, 18, 16)) {
            this.spawnCollectible(chunk, this.rng() < 0.28 ? 'diamond' : 'gold', u, safeLane, 1.42, 0, false);
          }
        }
      }

      const waveStart = obstacleSlots.length === 1 ? 0.68 : 0.08;
      const wavePhase = this.rng() * Math.PI * 2;
      for (let i = 0; i < 4; i++) {
        const u = waveStart + i * 0.055;
        if (usedCollectibleZones.some((zu) => Math.abs(zu - u) < 0.09)) continue;
        const cDist = chunk.startDist + u * chunk.length;
        if (isNearKeyOrGate(cDist, 18, 16)) continue;
        const lane = Math.sin(wavePhase + i * 0.75) * 0.85;
        const kind: RideCollectibleKind =
          i === 3 && this.rng() < 0.22 ? 'treasure' : i === 3 && chunk.isWater ? 'diamond' : 'gold';
        this.spawnCollectible(chunk, kind, u, lane, chunk.isWater ? 1.5 : 1.4, 0, false);
      }
    }

    // Place any Story Keys whose 500 m distance falls inside this chunk
    for (let keyIdx = 0; keyIdx < keyDistances.length; keyIdx++) {
      const kDist = keyDistances[keyIdx]!;
      if (kDist < chunk.startDist || kDist >= chunk.endDist || cfg.spawnedKeyIndices.has(keyIdx)) {
        continue;
      }
      cfg.spawnedKeyIndices.add(keyIdx);

      const nearbyHazards: StoryHazardWindow[] = [];
      const prevChunk = this.chunks[this.chunks.length - 1];
      for (const srcChunk of [prevChunk, chunk]) {
        if (!srcChunk) continue;
        for (const obs of srcChunk.obstacles) {
          nearbyHazards.push({
            worldDist: obs.worldDist,
            action: getHazardSpec(obs.kind).action,
            laneOffset: obs.laneOffset,
            halfWidth: obs.halfWidth,
            branchSide: obs.branchSide,
          });
        }
      }

      const placement = chooseSafeKeyLaneAndHeight(keyIdx, kDist, this.rng(), nearbyHazards);
      this.spawnStoryKey(
        chunk,
        keyIdx,
        kDist,
        placement.laneOffset,
        placement.heightOffset,
        cfg.collectedKeySet.has(keyIdx),
      );
    }
  }

  private pickStoryObstacleKind(chunk: TrackChunk, spec: StoryLevelSpec): EndlessObstacleKind {
    if (chunk.isWater) {
      const waterPool: EndlessObstacleKind[] = ['water-buoy', 'water-gate', 'water-buoy', 'low-barrier'];
      return waterPool[Math.floor(this.rng() * waterPool.length)]!;
    }
    if (spec.level === 1) {
      const lv1Pool: EndlessObstacleKind[] = ['low-barrier', 'overhead-beam', 'fallen-tree', 'rock-formation'];
      return lv1Pool[Math.floor(this.rng() * lv1Pool.length)]!;
    }
    if (spec.level === 2) {
      const lv2Pool: EndlessObstacleKind[] = [
        'broken-rail',
        'hanging-stalactite',
        'moving-cart',
        'mine-equipment',
        'low-barrier',
        'overhead-beam',
      ];
      return lv2Pool[Math.floor(this.rng() * lv2Pool.length)]!;
    }
    return this.pickObstacleKind(chunk);
  }

  private spawnStoryKey(
    chunk: TrackChunk,
    keyIndex: number,
    worldDist: number,
    laneOffset: number,
    heightOffset: number,
    alreadyCollected: boolean,
  ): void {
    const u = THREE.MathUtils.clamp((worldDist - chunk.startDist) / Math.max(0.01, chunk.length), 0.02, 0.98);
    chunk.curve.getPointAt(u, _p);
    chunk.curve.getTangentAt(u, _t).normalize();
    _r.crossVectors(_t, UP).normalize();

    const worldPos = _p.clone().addScaledVector(_r, laneOffset);
    worldPos.y += heightOffset;

    const group = new THREE.Group();
    group.position.copy(worldPos);
    group.visible = !alreadyCollected;

    const keyMesh = new THREE.Mesh(this.storyGeos.keyBodyGeo, this.storyKeyMat);
    const haloMesh = new THREE.Mesh(this.storyGeos.keyHaloGeo, this.storyKeyHaloMat);
    const beamMesh = new THREE.Mesh(this.storyGeos.keyBeamGeo, this.storyKeyBeamMat);
    beamMesh.position.y = 2.8;
    group.add(keyMesh, haloMesh, beamMesh);
    chunk.group.add(group);

    this.storyKeys.push({
      keyIndex,
      worldDist,
      laneOffset,
      heightOffset,
      collected: alreadyCollected,
      worldPos,
      group,
      keyMesh,
      haloMesh,
      beamMesh,
    });
  }

  private spawnStoryGateArch(chunk: TrackChunk, u: number, spec: StoryLevelSpec): void {
    const cfg = this.storyConfig;
    if (!cfg) return;
    chunk.curve.getPointAt(u, _p);
    chunk.curve.getTangentAt(u, _t).normalize();
    const yaw = Math.atan2(_t.x, _t.z);

    const gateGroup = new THREE.Group();
    gateGroup.position.copy(_p);
    gateGroup.rotation.y = yaw;

    const leftPillar = new THREE.Mesh(this.storyGeos.gatePillarGeo, this.ironMat);
    leftPillar.position.set(-2.95, 2.9, 0);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(this.storyGeos.gatePillarGeo, this.ironMat);
    rightPillar.position.set(2.95, 2.9, 0);
    rightPillar.castShadow = true;

    const archBeam = new THREE.Mesh(this.storyGeos.gateArchGeo, this.darkWoodMat);
    archBeam.position.set(0, 5.7, 0);
    archBeam.castShadow = true;

    const signTex = createStoryGateSignTexture(
      spec.name,
      spec.keysRequired === 0 ? 'CAMP EXIT GATE' : `PRISON GATE · ${spec.keysRequired} KEYS`,
    );
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.35,
      roughness: 0.4,
      side: THREE.DoubleSide,
    });
    cfg.gateSignTex = signTex;
    cfg.gateSignMat = signMat;

    const banner = new THREE.Mesh(this.storyGeos.gateBannerGeo, signMat);
    banner.position.set(0, 5.7, 0.46);
    banner.rotation.y = 0;
    const bannerBack = new THREE.Mesh(this.storyGeos.gateBannerGeo, signMat);
    bannerBack.position.set(0, 5.7, -0.46);
    bannerBack.rotation.y = Math.PI;
    gateGroup.add(leftPillar, rightPillar, archBeam, banner, bannerBack);

    cfg.gateLockOrbs = [];
    cfg.gateLockRings = [];
    const orbCount = Math.max(1, spec.keysRequired);
    for (let i = 0; i < orbCount; i++) {
      const span = orbCount === 1 ? 0 : (i / (orbCount - 1) - 0.5) * 4.4;
      const unlocked = spec.keysRequired === 0 || cfg.collectedKeySet.has(i);
      const orb = new THREE.Mesh(
        this.storyGeos.gateLockOrbGeo,
        unlocked ? this.gateUnlockedOrbMat : this.gateLockedOrbMat,
      );
      orb.position.set(span, 4.75, 0);
      gateGroup.add(orb);
      cfg.gateLockOrbs.push(orb);
      const ring = new THREE.Mesh(
        this.storyGeos.gateLockRingGeo,
        unlocked ? this.gateUnlockedRingMat : this.gateLockedRingMat,
      );
      ring.position.set(span, 4.75, 0.22);
      gateGroup.add(ring);
      cfg.gateLockRings.push(ring);
    }

    chunk.group.add(gateGroup);
    chunk.lightAnchors.push({
      pos: new THREE.Vector3(_p.x, _p.y + 4.8, _p.z),
      color: 0xfbbf24,
      intensity: 2.0,
      distance: 20,
    });
  }

  private refreshGateLockOrbs(): void {
    const cfg = this.storyConfig;
    if (!cfg || cfg.gateLockOrbs.length === 0) return;
    for (let i = 0; i < cfg.gateLockOrbs.length; i++) {
      const orb = cfg.gateLockOrbs[i]!;
      const unlocked = cfg.spec.keysRequired === 0 || cfg.collectedKeySet.has(i);
      orb.material = unlocked ? this.gateUnlockedOrbMat : this.gateLockedOrbMat;
      const ring = cfg.gateLockRings[i];
      if (ring) ring.material = unlocked ? this.gateUnlockedRingMat : this.gateLockedRingMat;
    }
  }

  private pickObstacleKind(chunk: TrackChunk): EndlessObstacleKind {
    if (chunk.isWater) {
      const waterPool: EndlessObstacleKind[] = ['water-buoy', 'water-gate', 'water-buoy', 'low-barrier'];
      return waterPool[Math.floor(this.rng() * waterPool.length)]!;
    }
    if (chunk.isTunnel || chunk.biome === 'crystal-cave') {
      const cavePool: EndlessObstacleKind[] = [
        'hanging-stalactite',
        'mine-equipment',
        'overhead-beam',
        'moving-cart',
      ];
      return cavePool[Math.floor(this.rng() * cavePool.length)]!;
    }
    if (chunk.biome === 'forest') {
      const forestPool: EndlessObstacleKind[] = [
        'fallen-tree',
        'low-barrier',
        'overhead-beam',
        'collapsing-arch',
      ];
      return forestPool[Math.floor(this.rng() * forestPool.length)]!;
    }
    if (chunk.biome === 'bridge') {
      const bridgePool: EndlessObstacleKind[] = ['broken-rail', 'overhead-beam', 'moving-cart', 'low-barrier'];
      return bridgePool[Math.floor(this.rng() * bridgePool.length)]!;
    }
    const openPool: EndlessObstacleKind[] = [
      'low-barrier',
      'overhead-beam',
      'broken-rail',
      'mine-equipment',
      'fallen-tree',
      'moving-cart',
      'collapsing-arch',
    ];
    return openPool[Math.floor(this.rng() * openPool.length)]!;
  }

  private spawnCollectible(
    chunk: TrackChunk,
    kind: RideCollectibleKind,
    rawU: number,
    laneOffset: number,
    heightOffset: number,
    branchSide: -1 | 0 | 1,
    optional: boolean,
  ): void {
    const u = THREE.MathUtils.clamp(rawU, 0.04, 0.96);
    chunk.curve.getPointAt(u, _p);
    chunk.curve.getTangentAt(u, _t).normalize();
    _r.crossVectors(_t, UP).normalize();

    const worldPos = _p.clone().addScaledVector(_r, laneOffset);
    worldPos.y += heightOffset;

    const id = this.nextEntityId++;
    chunk.collectibles.push({
      id,
      kind,
      u,
      worldDist: chunk.startDist + u * chunk.length,
      laneOffset,
      heightOffset,
      branchSide,
      optional,
      collected: false,
      missed: false,
      magnetized: false,
      magnetBlend: 0,
      phase: (id * 0.73) % (Math.PI * 2),
      worldPos,
      curPos: worldPos.clone(),
      curScale: 1,
    });
  }

  private resolveHurdleMaterial(key: HurdleMaterialKey, action: HazardAction): THREE.Material {
    switch (key) {
      case 'wood':
        return this.woodMat;
      case 'darkWood':
        return this.darkWoodMat;
      case 'stone':
        return this.stoneMat;
      case 'trunk':
        return this.trunkMat;
      case 'moss':
        return this.mossMat;
      case 'iron':
        return this.ironMat;
      case 'rail':
        return this.railMat;
      case 'hazardRed':
      case 'hazardAmber':
        return this.getCueMaterial(action);
      case 'hazardJump':
        return this.jumpCueMat;
      case 'hazardDuck':
        return this.duckCueMat;
      case 'hazardSteer':
        return this.steerCueMat;
      case 'crystalAmber':
        return this.crystalAmberMat;
      case 'flumeWall':
        return this.flumeWallMat;
      case 'foam':
        return this.foamMat;
      case 'waterfall':
        return this.waterfallMat;
    }
  }

  private getCueMaterial(action: HazardAction): THREE.MeshStandardMaterial {
    if (action === 'JUMP') return this.jumpCueMat;
    if (action === 'DUCK') return this.duckCueMat;
    return this.steerCueMat;
  }

  public setHazardContrastFog(fogColor: THREE.Color): void {
    const fogHex = fogColor.getHex();
    for (const action of ['JUMP', 'DUCK', 'STEER'] as const) {
      this.getCueMaterial(action).color.setHex(getContrastingHazardColor(action, fogHex));
    }
  }

  private spawnObstacle(
    chunk: TrackChunk,
    kind: EndlessObstacleKind,
    rawU: number,
    laneOffset: number,
    branchSide: -1 | 0 | 1,
  ): void {
    const u = THREE.MathUtils.clamp(rawU, 0.14, 0.88);
    chunk.curve.getPointAt(u, _p);
    chunk.curve.getTangentAt(u, _t).normalize();
    _r.crossVectors(_t, UP).normalize();
    const yaw = Math.atan2(_t.x, _t.z);

    const worldPos = _p.clone().addScaledVector(_r, laneOffset);
    const mesh = new THREE.Group();
    mesh.position.copy(worldPos);
    mesh.rotation.y = yaw;

    let label = 'Track Hazard';
    let halfWidth = 0.64;
    let minY = 0;
    let maxY = 2.8;
    let movingAmp = 0;
    let movingSpeed = 0;
    let collapsing = false;

    // Disambiguated obstacle hitboxes: DUCK & STEER use maxY = 4.2 (> 3.89m jump apex)
    // while JUMP uses minY = 0 & halfWidth >= 1.65 so only the matching action passes cleanly.
    switch (kind) {
      case 'low-barrier':
        label = 'Wooden Barrier (Jump!)';
        halfWidth = 1.65;
        minY = 0;
        maxY = 1.05;
        break;
      case 'broken-rail':
        label = 'Broken Railway Gap (Jump!)';
        halfWidth = 1.7;
        minY = 0;
        maxY = 0.96;
        break;
      case 'overhead-beam':
        label = 'Low Stone Arch (Duck!)';
        halfWidth = 1.72;
        minY = 1.18;
        maxY = 4.2;
        break;
      case 'hanging-stalactite':
        label = 'Hanging Stalactites (Duck!)';
        halfWidth = 1.7;
        minY = 1.18;
        maxY = 4.2;
        break;
      case 'fallen-tree':
        label = 'Fallen Tree (Steer!)';
        halfWidth = 0.42;
        minY = 0;
        maxY = 4.2;
        break;
      case 'rock-formation':
        label = 'Boulder Spire (Steer!)';
        halfWidth = 0.42;
        minY = 0;
        maxY = 4.2;
        break;
      case 'mine-equipment':
        label = 'Stalled Ore Cart (Steer!)';
        halfWidth = 0.42;
        minY = 0;
        maxY = 4.2;
        break;
      case 'moving-cart':
        label = 'Swinging Ore Pendulum (Time Steer!)';
        halfWidth = 0.4;
        minY = 0;
        maxY = 4.2;
        movingAmp = 0.72;
        movingSpeed = 2.0;
        break;
      case 'collapsing-arch':
        label = 'Collapsing Timber Brace (Steer!)';
        halfWidth = 0.42;
        minY = 0;
        maxY = 4.2;
        collapsing = true;
        break;
      case 'water-buoy':
        label = 'Whirlpool Buoy (Steer!)';
        halfWidth = 0.42;
        minY = 0;
        maxY = 4.2;
        break;
      case 'water-gate':
        label = 'Low Splash Gate (Duck!)';
        halfWidth = 1.75;
        minY = 1.18;
        maxY = 4.2;
        break;
    }

    const kit = this.hurdleKits[kind];
    for (const part of kit) {
      const m = new THREE.Mesh(part.geo, this.resolveHurdleMaterial(part.matKey, getHazardSpec(kind).action));
      m.castShadow = part.castShadow;
      m.receiveShadow = true;
      mesh.add(m);
    }

    // Attach 3D action shape cue + optional colour-blind text plaque in oncoming-player frame (+X=right, +Z=toward player)
    const spec = getHazardSpec(kind);
    const cueHolder = new THREE.Group();
    cueHolder.rotation.y = Math.PI;
    const cueMat = this.getCueMaterial(spec.action);
    const stripeGeo = new THREE.BoxGeometry(Math.min(halfWidth * 2, 3.1), 0.1, 0.14);
    chunk.ownedGeos.push(stripeGeo);
    const stripe = new THREE.Mesh(stripeGeo, cueMat);
    stripe.position.set(0, Math.max(0.15, maxY - 0.08), 0.58);
    stripe.castShadow = false;
    stripe.receiveShadow = false;
    mesh.add(stripe);

    let labelMesh: THREE.Mesh | undefined;
    if (spec.action === 'JUMP') {
      const chev = new THREE.Mesh(this.cueGeos.upChevronGeo, cueMat);
      chev.position.set(0, 1.56, 0.25);
      cueHolder.add(chev);

      labelMesh = new THREE.Mesh(this.cueGeos.labelPlaneGeo, this.labelMats.JUMP);
      labelMesh.position.set(0, 2.22, 0.25);
      labelMesh.visible = this.colorBlindAssist;
      cueHolder.add(labelMesh);
    } else if (spec.action === 'DUCK') {
      const chev = new THREE.Mesh(this.cueGeos.downChevronGeo, cueMat);
      chev.position.set(0, 2.15, 0.36);
      cueHolder.add(chev);

      labelMesh = new THREE.Mesh(this.cueGeos.labelPlaneGeo, this.labelMats.DUCK);
      labelMesh.position.set(0, 2.82, 0.36);
      labelMesh.visible = this.colorBlindAssist;
      cueHolder.add(labelMesh);
    } else {
      const safeDir = resolveSteerSafeDirection(laneOffset, branchSide);
      const arrow = new THREE.Mesh(this.cueGeos.sideArrowGeo, cueMat);
      arrow.position.set(safeDir * 0.96, 0.12, 1.35);
      arrow.rotation.y = safeDir > 0 ? 0 : Math.PI;
      cueHolder.add(arrow);

      labelMesh = new THREE.Mesh(this.cueGeos.labelPlaneGeo, this.labelMats.STEER);
      labelMesh.position.set(0, 2.48, 0.56);
      labelMesh.visible = this.colorBlindAssist;
      cueHolder.add(labelMesh);
    }
    mesh.add(cueHolder);

    chunk.group.add(mesh);
    chunk.obstacles.push({
      id: this.nextEntityId++,
      kind,
      label,
      u,
      worldDist: chunk.startDist + u * chunk.length,
      laneOffset,
      halfWidth,
      minY,
      maxY,
      branchSide,
      movingAmp,
      movingSpeed,
      movingPhase: (chunk.index * 1.37) % (Math.PI * 2),
      collapsing,
      triggered: false,
      nearMissed: false,
      telegraphed: false,
      cleared: false,
      worldPos,
      mesh,
      labelMesh,
    });
  }

  public sampleAtDistance(worldDist: number, activeBranchSide: -1 | 0 | 1): TrackSample {
    const chunk = this.chunks.find((c) => worldDist >= c.startDist && worldDist <= c.endDist) ?? this.chunks[this.chunks.length - 1];
    if (!chunk) {
      return {
        pos: new THREE.Vector3(0, 0.24, -2),
        tangent: new THREE.Vector3(0, 0, -1),
        right: new THREE.Vector3(1, 0, 0),
        biome: 'meadow',
        isWater: false,
        isTunnel: false,
        isBranch: false,
        branchProgress: 0,
        branchLeftLabel: '',
        branchRightLabel: '',
        slopeY: 0,
      };
    }

    const u = THREE.MathUtils.clamp((worldDist - chunk.startDist) / Math.max(0.01, chunk.length), 0, 1);
    const pos = chunk.curve.getPointAt(u);
    const tangent = chunk.curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, UP);
    if (right.lengthSq() < 0.001) right.set(1, 0, 0);
    else right.normalize();

    if (chunk.isBranch && activeBranchSide !== 0) {
      const spread = this.branchSpread(u) * 1.75 * activeBranchSide;
      pos.addScaledVector(right, spread);
    }

    return {
      pos,
      tangent,
      right,
      biome: chunk.biome,
      isWater: chunk.isWater,
      isTunnel: chunk.isTunnel,
      isBranch: chunk.isBranch,
      branchProgress: u,
      branchLeftLabel: chunk.branchLeftLabel ?? '',
      branchRightLabel: chunk.branchRightLabel ?? '',
      slopeY: tangent.y,
    };
  }

  public spawnBurst(worldPos: THREE.Vector3, colorHex: number, count = 14, speed = 7.5): void {
    let spawned = 0;
    for (let i = 0; i < this.particleBudget && spawned < count; i++) {
      const p = this.particlePool[i]!;
      if (p.active) continue;
      p.active = true;
      p.pos.copy(worldPos);
      const theta = (spawned / count) * Math.PI * 2 + (i % 3) * 0.4;
      const lift = 0.45 + ((i * 7) % 10) * 0.12;
      const spd = speed * (0.55 + ((i * 11) % 7) * 0.12);
      p.vel.set(Math.cos(theta) * spd * 0.72, lift * spd, Math.sin(theta) * spd * 0.72);
      p.life = 0;
      p.maxLife = 0.42 + (i % 4) * 0.08;
      p.scale = 0.8 + (i % 3) * 0.35;
      p.color.setHex(colorHex);
      p.gravity = 11;
      spawned++;
    }
  }

  public spawnWaterSplash(worldPos: THREE.Vector3, backwardDir: THREE.Vector3, heavy = false): void {
    const count = heavy ? 24 : 4;
    let spawned = 0;
    for (let i = 0; i < this.particleBudget && spawned < count; i++) {
      const p = this.particlePool[i]!;
      if (p.active) continue;
      p.active = true;
      p.pos.copy(worldPos);
      const spreadSide = (spawned % 2 === 0 ? 1 : -1) * (1.8 + (spawned % 4) * 0.85);
      p.pos.x += (Math.random() - 0.5) * 1.1;
      p.vel.copy(backwardDir).multiplyScalar(heavy ? 6 : 9);
      p.vel.x += spreadSide + (Math.random() - 0.5) * 1.4;
      p.vel.y += heavy ? 5.5 + Math.random() * 4 : 2.6 + Math.random() * 2.2;
      p.vel.z += (Math.random() - 0.5) * 1.8;
      p.life = 0;
      p.maxLife = heavy ? 0.55 : 0.3;
      p.scale = heavy ? 1.25 : 0.78;
      p.color.setHex(spawned % 3 === 0 ? 0xf0ffff : 0x5be8ff);
      p.gravity = 14;
      spawned++;
    }
  }

  public spawnWheelSparks(worldPos: THREE.Vector3, backwardDir: THREE.Vector3, boosting: boolean): void {
    const burst = boosting ? 3 : 1;
    let spawned = 0;
    for (let i = 0; i < this.particleBudget && spawned < burst; i++) {
      const p = this.particlePool[i]!;
      if (p.active) continue;
      p.active = true;
      p.pos.copy(worldPos);
      p.pos.x += (Math.random() - 0.5) * 0.8;
      p.vel.copy(backwardDir).multiplyScalar(boosting ? 11 : 6);
      p.vel.x += (Math.random() - 0.5) * 2.2;
      p.vel.y += 1.6 + Math.random() * 2.2;
      p.vel.z += (Math.random() - 0.5) * 2.2;
      p.life = 0;
      p.maxLife = boosting ? 0.28 : 0.18;
      p.scale = boosting ? 0.9 : 0.55;
      p.color.setHex(boosting ? 0x67f2ff : 0xffaa3b);
      p.gravity = 14;
      spawned++;
    }
  }

  public spawnImpactDebris(
    worldPos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    kind: EndlessObstacleKind,
    count = 16,
  ): void {
    const palette: [number, number, number] =
      kind === 'fallen-tree' || kind === 'low-barrier' || kind === 'collapsing-arch' || kind === 'overhead-beam'
        ? [0x9e6e48, 0x6f4a32, 0xfbbf24]
        : kind === 'rock-formation' || kind === 'hanging-stalactite'
          ? [0x7e8783, 0x5c6462, 0xff943d]
          : kind === 'water-buoy' || kind === 'water-gate'
            ? [0x2689a0, 0xf43f5e, 0xeaffff]
            : [0x586475, 0xf43f5e, 0xfbbf24];

    let spawned = 0;
    for (let i = 0; i < MAX_DEBRIS && spawned < count; i++) {
      const d = this.debrisPool[i]!;
      if (d.active) continue;
      d.active = true;
      const angle = (spawned / count) * Math.PI * 2 + (i % 5) * 0.35;
      const spd = 4.5 + ((i * 13) % 7) * 1.25;
      d.pos.set(
        worldPos.x + Math.cos(angle) * 0.45,
        worldPos.y + 0.55 + ((i * 3) % 5) * 0.25,
        worldPos.z + Math.sin(angle) * 0.45,
      );
      d.vel
        .copy(forwardDir)
        .multiplyScalar(7 + (i % 4) * 2.2)
        .addScaledVector(UP, 4.2 + (i % 5) * 1.35);
      d.vel.x += Math.cos(angle) * spd;
      d.vel.z += Math.sin(angle) * spd;
      d.rot.set(i * 0.7, i * 1.1, i * 0.5);
      d.angVel.set((i % 2 === 0 ? 1 : -1) * (8 + (i % 5) * 2), (i % 3 === 0 ? -1 : 1) * 10, (i % 2 === 0 ? -1 : 1) * 9);
      d.life = 0;
      d.maxLife = 0.85 + (i % 4) * 0.14;
      d.scale.set(0.75 + (i % 3) * 0.35, 0.7 + (i % 2) * 0.45, 0.75 + (i % 4) * 0.25);
      d.floorY = worldPos.y - 0.16;
      d.color.setHex(palette[spawned % 3]!);
      spawned++;
    }
  }

  public update(
    dt: number,
    playerDist: number,
    riding: boolean,
    playerLaneOffset: number,
    playerJumpHeight: number,
    playerDuckAmount: number,
    activeBranchSide: -1 | 0 | 1,
    magnetTargetWorld: THREE.Vector3,
    magnetLevel: number,
    boosting: boolean,
    onCollect: (event: EndlessCollectEvent) => void,
    onMiss: (optional: boolean) => void,
    onObstacleCollision: (event: EndlessCollisionEvent) => void,
    onNearMiss: (worldPos: THREE.Vector3) => void,
    onWaterSectionExited: () => void,
    currentSpeed = 14,
    telegraphCallbacks?: EndlessTelegraphCallbacks,
  ): EndlessApproachHint | null {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.1);
    this.elapsed += safeDt;

    if (this.waterTex) {
      this.waterTex.offset.y = (this.waterTex.offset.y - safeDt * 1.1) % 1;
    }
    if (this.waterNormalTex) {
      this.waterNormalTex.offset.x = (this.waterNormalTex.offset.x + safeDt * 0.08) % 1;
      this.waterNormalTex.offset.y = (this.waterNormalTex.offset.y - safeDt * 1.25) % 1;
    }
    if (this.waterfallTex) {
      this.waterfallTex.offset.y = (this.waterfallTex.offset.y + safeDt * 1.4) % 1;
    }
    if (this.waterfallNormalTex) {
      this.waterfallNormalTex.offset.y = (this.waterfallNormalTex.offset.y + safeDt * 1.65) % 1;
    }

    // 1. Stream chunks ahead & recycle old chunks behind
    let activeChunkIdx = 0;
    for (const c of this.chunks) {
      if (playerDist >= c.startDist && playerDist <= c.endDist) {
        activeChunkIdx = c.index;
        break;
      }
      if (playerDist > c.endDist) activeChunkIdx = c.index;
    }

    while (this.nextChunkIndex <= activeChunkIdx + VISIBLE_CHUNKS_AHEAD) {
      this.appendNextChunk();
    }

    while (this.chunks.length > 0 && this.chunks[0]!.index < activeChunkIdx - KEEP_CHUNKS_BEHIND) {
      const old = this.chunks.shift()!;
      if (old.isWater) {
        onWaterSectionExited();
      }
      this.disposeChunk(old);
    }

    for (const chunk of this.chunks) {
      chunk.group.visible =
        chunk.endDist >= playerDist - 18 &&
        chunk.index <= activeChunkIdx + this.visibleChunksAhead;
    }

    const playerMinY = playerJumpHeight + 0.05;
    const playerMaxY = playerJumpHeight + (playerDuckAmount > 0.5 ? 1.02 : 2.12);
    const magnetBonus = (magnetLevel - 1) * 0.25;
    let nearestApproach: EndlessApproachHint | null = null;
    let nearestDist = Infinity;

    const upcomingObs: Array<{ obs: EndlessObstacle; obsLane: number }> = [];

    // 2. Update collectibles & obstacles across active chunks
    for (const chunk of this.chunks) {
      for (const item of chunk.collectibles) {
        if (item.collected) continue;
        const dDist = item.worldDist - playerDist;
        const bob = Math.sin(this.elapsed * 3.4 + item.phase) * 0.12;

        if (!riding) {
          item.curPos.set(item.worldPos.x, item.worldPos.y + bob, item.worldPos.z);
          item.curScale = 1;
          continue;
        }

        const branchMatch = item.branchSide === 0 || activeBranchSide === 0 || item.branchSide === activeBranchSide;
        const effLane = chunk.isBranch
          ? playerLaneOffset + activeBranchSide * 1.75 * this.branchSpread(item.u)
          : playerLaneOffset;

        if (branchMatch && dDist > -0.8 && dDist < 14 && dDist < nearestDist) {
          nearestDist = dDist;
          nearestApproach = {
            relativeSide: THREE.MathUtils.clamp(item.laneOffset - effLane, -1.2, 1.2),
            heightOffset: item.heightOffset,
            distance: dDist,
          };
        }

        const laneDiff = Math.abs(item.laneOffset - effLane);
        const heightDiff = Math.abs(item.heightOffset - (1.3 + playerJumpHeight));
        const maxAhead = (boosting ? 9.5 : 7.0) + magnetBonus * 2;
        const maxLane = (boosting ? 1.25 : 0.96) + magnetBonus;

        if (!item.magnetized && branchMatch && dDist <= maxAhead && dDist >= -2.5 && laneDiff <= maxLane && heightDiff <= 1.38 + magnetBonus) {
          item.magnetized = true;
        }

        if (item.magnetized) {
          item.magnetBlend = Math.min(1, item.magnetBlend + safeDt * 10.0);
          _tmp.lerpVectors(item.worldPos, magnetTargetWorld, item.magnetBlend * item.magnetBlend);
          item.curPos.copy(_tmp);
          item.curScale = 1 - item.magnetBlend * 0.35;

          if (item.magnetBlend >= 0.92 || item.curPos.distanceToSquared(magnetTargetWorld) < 0.4) {
            item.collected = true;
            const burstColor =
              item.kind === 'gold'
                ? 0xffcf48
                : item.kind === 'diamond'
                  ? 0x5bf2ff
                  : item.kind === 'shard'
                    ? 0x3ef5ad
                    : 0xff9f3b;
            this.spawnBurst(magnetTargetWorld, burstColor, item.kind === 'gold' ? 10 : 18, 8);
            onCollect({
              kind: item.kind,
              worldPos: magnetTargetWorld.clone(),
              inWater: chunk.isWater,
            });
          }
        } else {
          item.curPos.set(item.worldPos.x, item.worldPos.y + bob, item.worldPos.z);
          item.curScale = 1;
          if (!item.missed && dDist < -4.2) {
            item.missed = true;
            onMiss(item.optional);
          }
        }
      }

      // Obstacles
      for (const obs of chunk.obstacles) {
        let obsLane = obs.laneOffset;
        if (obs.movingAmp > 0) {
          const swing = Math.sin(this.elapsed * obs.movingSpeed + obs.movingPhase) * obs.movingAmp;
          obsLane = obs.laneOffset + swing;
          chunk.curve.getPointAt(obs.u, _p);
          chunk.curve.getTangentAt(obs.u, _t).normalize();
          _r.crossVectors(_t, UP).normalize();
          obs.worldPos.copy(_p).addScaledVector(_r, obsLane);
          obs.mesh.position.copy(obs.worldPos);
        }
        if (obs.collapsing && riding && !obs.triggered) {
          const dDist = obs.worldDist - playerDist;
          if (dDist < 24 && dDist > -4) {
            obs.mesh.rotation.z = Math.sin(this.elapsed * 22) * 0.045;
          }
        }

        if (!riding || obs.triggered) continue;

        const branchMatch = obs.branchSide === 0 || activeBranchSide === 0 || obs.branchSide === activeBranchSide;
        if (!branchMatch) continue;

        const dDist = obs.worldDist - playerDist;
        if (dDist >= -0.25 && dDist <= 95) {
          upcomingObs.push({ obs, obsLane });
        }

        const effLane = chunk.isBranch
          ? playerLaneOffset + activeBranchSide * 1.75 * this.branchSpread(obs.u)
          : playerLaneOffset;

        const laneGap = Math.abs(effLane - obsLane);
        const lateralHit = laneGap < obs.halfWidth + 0.28;
        const verticalHit = playerMaxY > obs.minY && playerMinY < obs.maxY;

        if (Math.abs(dDist) < 1.15 && lateralHit && verticalHit) {
          obs.triggered = true;
          const spec = getHazardSpec(obs.kind);
          chunk.curve.getTangentAt(obs.u, _t).normalize();
          obs.mesh.rotation.x = 0.55;
          obs.mesh.position.y -= 0.32;
          this.spawnBurst(obs.worldPos, 0xf87171, 22, 9);
          this.spawnImpactDebris(obs.worldPos, _t, obs.kind, 18);
          onObstacleCollision({
            kind: obs.kind,
            action: spec.action,
            label: obs.label,
            failReason: formatHazardCrashReason(obs.kind, obsLane, obs.branchSide),
            worldPos: obs.worldPos.clone(),
          });
        } else {
          if (!obs.cleared && dDist < -1.15 && dDist > -8.0) {
            obs.cleared = true;
            const spec = getHazardSpec(obs.kind);
            const ringPos = obs.worldPos.clone();
            ringPos.y += spec.action === 'JUMP' ? 1.55 : spec.action === 'DUCK' ? 0.95 : 1.3;
            this.spawnBurst(ringPos, spec.colorHex, 10, 5.4);
            telegraphCallbacks?.onHazardCleared?.({
              action: spec.action,
              kind: obs.kind,
              worldPos: ringPos,
              colorHex: spec.colorHex,
              cssColor: spec.cssColor,
            });
          }
          if (!obs.nearMissed && dDist < -1.2 && dDist > -5.5) {
            const nearLateral = laneGap < obs.halfWidth + 0.92;
            if (nearLateral || (verticalHit === false && lateralHit)) {
              obs.nearMissed = true;
              if (obs.collapsing) {
                chunk.curve.getTangentAt(obs.u, _t).normalize();
                obs.mesh.rotation.z = 0.42;
                this.spawnImpactDebris(obs.worldPos, _t, obs.kind, 10);
              }
              onNearMiss(obs.worldPos.clone());
            }
          }
        }
      }
    }

    // 2a. Story Keys & Prison Gate checks
    if (this.storyConfig) {
      for (const key of this.storyKeys) {
        if (key.collected) continue;
        key.keyMesh.rotation.y = this.elapsed * 2.6 + key.keyIndex;
        key.haloMesh.rotation.x = Math.sin(this.elapsed * 2.2) * 0.45;
        key.haloMesh.rotation.y = -this.elapsed * 1.9;
        key.group.position.y = key.worldPos.y + Math.sin(this.elapsed * 3.1 + key.keyIndex) * 0.16;

        if (!riding) continue;
        const dDist = key.worldDist - playerDist;
        const laneDiff = Math.abs(key.laneOffset - playerLaneOffset);
        const heightDiff = Math.abs(key.heightOffset - (1.28 + playerJumpHeight));
        if (Math.abs(dDist) <= 2.65 && laneDiff <= 1.28 && heightDiff <= 1.65) {
          key.collected = true;
          key.group.visible = false;
          this.storyConfig.collectedKeySet.add(key.keyIndex);
          this.refreshGateLockOrbs();
          this.spawnBurst(key.worldPos, 0xffd754, 24, 9.5);
          telegraphCallbacks?.onStoryKeyCollected?.({
            keyIndex: key.keyIndex,
            worldDist: key.worldDist,
            worldPos: key.worldPos.clone(),
          });
        }
      }

      if (
        riding &&
        !this.storyConfig.gateTriggered &&
        playerDist >= this.storyConfig.spec.gateDistanceMeters
      ) {
        this.storyConfig.gateTriggered = true;
        telegraphCallbacks?.onStoryGateReached?.({
          level: this.storyConfig.spec.level,
          gateDist: this.storyConfig.spec.gateDistanceMeters,
        });
      }
    }

    // 2b. Telegraph ground markers + single nearest HUD prompt (2.5s lead time)
    upcomingObs.sort((a, b) => a.obs.worldDist - b.obs.worldDist);
    const speedForLead = Math.max(8, currentSpeed);

    if (riding && upcomingObs.length > 0) {
      const first = upcomingObs[0]!;
      const inWindow = isWithinTelegraphWindow(
        playerDist,
        first.obs.worldDist,
        speedForLead,
        DEFAULT_TELEGRAPH_LEAD_SECONDS,
      );
      if (inWindow) {
        const prompt = formatHazardPrompt(first.obs.kind, first.obsLane, first.obs.branchSide);
        if (!first.obs.telegraphed) {
          first.obs.telegraphed = true;
          telegraphCallbacks?.onTelegraph?.(prompt.action, first.obs.kind);
        }
        telegraphCallbacks?.onTelegraphHud?.({
          obstacleId: first.obs.id,
          action: prompt.action,
          icon: prompt.icon,
          word: prompt.word,
          color: prompt.color,
        });
      } else {
        telegraphCallbacks?.onTelegraphHud?.(null);
      }
    } else {
      telegraphCallbacks?.onTelegraphHud?.(null);
    }

    for (let sIdx = 0; sIdx < this.groundTelegraphPool.length; sIdx++) {
      const slot = this.groundTelegraphPool[sIdx]!;
      const item = upcomingObs[sIdx];
      if (!riding || !item) {
        slot.group.visible = false;
        continue;
      }
      const markerDist = computeTelegraphMarkerDistance(
        item.obs.worldDist,
        speedForLead,
        DEFAULT_TELEGRAPH_LEAD_SECONDS,
      );
      if (markerDist < playerDist - 1.5 || item.obs.worldDist < playerDist + 0.4) {
        slot.group.visible = false;
        continue;
      }
      const sample = this.sampleAtDistance(
        markerDist,
        item.obs.branchSide !== 0 ? item.obs.branchSide : activeBranchSide,
      );
      const spec = getHazardSpec(item.obs.kind);
      const cueMat = this.getCueMaterial(spec.action);
      slot.group.visible = true;
      slot.group.position.copy(sample.pos);
      slot.group.position.y += 0.06;
      slot.group.rotation.set(0, Math.atan2(-sample.tangent.x, -sample.tangent.z), 0);

      slot.padMesh.material = cueMat;
      slot.upMesh.visible = spec.action === 'JUMP';
      slot.downMesh.visible = spec.action === 'DUCK';
      slot.arrowMesh.visible = spec.action === 'STEER';
      if (spec.action === 'STEER') {
        const dir = resolveSteerSafeDirection(item.obsLane, item.obs.branchSide);
        slot.arrowMesh.position.set(dir * 0.45, 0.09, 0);
        slot.arrowMesh.rotation.y = dir > 0 ? 0 : Math.PI;
      }
      slot.labelMesh.material = this.labelMats[spec.action];
      slot.labelMesh.visible = this.colorBlindAssist;
    }

    // 3. Update pooled particles
    let anyActive = false;
    let dirtyParticles = this.elapsed < 0.25;
    for (let i = 0; i < this.particleBudget; i++) {
      const p = this.particlePool[i]!;
      if (!p.active) continue;
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat);
        dirtyParticles = true;
        continue;
      }
      anyActive = true;
      dirtyParticles = true;
      p.vel.y -= p.gravity * safeDt;
      p.pos.addScaledVector(p.vel, safeDt);
      const t = p.life / p.maxLife;
      const s = p.scale * (1 - t * 0.85);
      _euler.set(p.life * 8, p.life * 11, p.life * 5);
      _quat.setFromEuler(_euler);
      _scale.setScalar(s);
      _mat.compose(p.pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat);
      this.particleMesh.setColorAt(i, p.color);
    }
    this.particleMesh.visible = anyActive;
    if (dirtyParticles) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    // 3b. Update pooled ballistic fracture debris
    let anyDebris = false;
    let dirtyDebris = this.elapsed < 0.25;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debrisPool[i]!;
      if (!d.active) continue;
      d.life += safeDt;
      if (d.life >= d.maxLife) {
        d.active = false;
        _mat.makeScale(0, 0, 0);
        this.debrisMesh.setMatrixAt(i, _mat);
        dirtyDebris = true;
        continue;
      }
      anyDebris = true;
      dirtyDebris = true;
      d.vel.y -= 24 * safeDt;
      d.pos.addScaledVector(d.vel, safeDt);
      if (d.pos.y < d.floorY) {
        d.pos.y = d.floorY;
        d.vel.y = Math.abs(d.vel.y) * 0.42;
        d.vel.x *= 0.78;
        d.vel.z *= 0.78;
      }
      d.rot.x += d.angVel.x * safeDt;
      d.rot.y += d.angVel.y * safeDt;
      d.rot.z += d.angVel.z * safeDt;
      const fade = 1 - Math.max(0, (d.life / d.maxLife - 0.65) / 0.35);
      _quat.setFromEuler(d.rot);
      _scale.copy(d.scale).multiplyScalar(fade);
      _mat.compose(d.pos, _quat, _scale);
      this.debrisMesh.setMatrixAt(i, _mat);
      this.debrisMesh.setColorAt(i, d.color);
    }
    this.debrisMesh.visible = anyDebris;
    if (dirtyDebris) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
      if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    }

    // 4. Update boost wind streaks around active cart position
    this.streakMesh.visible = riding && boosting;
    if (this.streakMesh.visible) {
      const sample = this.sampleAtDistance(playerDist, activeBranchSide);
      const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      _quat.setFromAxisAngle(UP, yaw);
      _scale.set(1, 1, 1);
      for (let i = 0; i < STREAK_COUNT; i++) {
        const s = this.streakOffsets[i]!;
        s.z -= s.speed * safeDt;
        if (s.z < -4) s.z = 16;
        _tmp.copy(sample.pos).addScaledVector(sample.right, s.x).addScaledVector(sample.tangent, s.z);
        _tmp.y += s.y;
        _mat.compose(_tmp, _quat, _scale);
        this.streakMesh.setMatrixAt(i, _mat);
      }
      this.streakMesh.instanceMatrix.needsUpdate = true;
    }

    this.syncCollectibleInstances();

    return nearestApproach;
  }

  private syncCollectibleInstances(): void {
    let goldCount = 0;
    let diamondCount = 0;
    let shardCount = 0;
    let treasureCount = 0;
    const shardCol = new THREE.Color();

    for (const chunk of this.chunks) {
      if (!chunk.group.visible) continue;
      for (const item of chunk.collectibles) {
        if (item.collected) continue;
        const rotY = this.elapsed * (item.kind === 'treasure' ? 3.2 : 2.3) + item.phase;
        _scale.setScalar(item.curScale);

        if (item.kind === 'gold') {
          if (goldCount >= this.goldInst.instanceMatrix.count) continue;
          _euler.set(0, rotY, 0);
          _quat.setFromEuler(_euler);
          _mat.compose(item.curPos, _quat, _scale);
          this.goldInst.setMatrixAt(goldCount++, _mat);
        } else if (item.kind === 'diamond') {
          if (diamondCount >= this.diamondOuterInst.instanceMatrix.count) continue;
          _euler.set(0, rotY, 0);
          _quat.setFromEuler(_euler);
          _mat.compose(item.curPos, _quat, _scale);
          this.diamondOuterInst.setMatrixAt(diamondCount, _mat);
          this.diamondCoreInst.setMatrixAt(diamondCount, _mat);
          diamondCount++;
        } else if (item.kind === 'shard') {
          if (shardCount >= this.shardInst.instanceMatrix.count) continue;
          _euler.set(0, rotY, 0);
          _quat.setFromEuler(_euler);
          _mat.compose(item.curPos, _quat, _scale);
          this.shardInst.setMatrixAt(shardCount, _mat);
          shardCol.setHex(item.id % 2 === 0 ? 0x3cf5a9 : 0xff9f3d);
          this.shardInst.setColorAt(shardCount, shardCol);
          shardCount++;
        } else {
          if (treasureCount >= this.treasureOrbInst.instanceMatrix.count) continue;
          _euler.set(0, rotY, 0);
          _quat.setFromEuler(_euler);
          _mat.compose(item.curPos, _quat, _scale);
          this.treasureOrbInst.setMatrixAt(treasureCount, _mat);

          _euler.set(0.6, rotY + 0.4, this.elapsed * 3.6);
          _quat.setFromEuler(_euler);
          _mat.compose(item.curPos, _quat, _scale);
          this.treasureHaloInst.setMatrixAt(treasureCount, _mat);
          treasureCount++;
        }
      }
    }

    this.goldInst.count = goldCount;
    this.goldInst.visible = goldCount > 0;
    if (goldCount > 0) this.goldInst.instanceMatrix.needsUpdate = true;

    this.diamondOuterInst.count = diamondCount;
    this.diamondOuterInst.visible = diamondCount > 0;
    this.diamondCoreInst.count = diamondCount;
    this.diamondCoreInst.visible = diamondCount > 0;
    if (diamondCount > 0) {
      this.diamondOuterInst.instanceMatrix.needsUpdate = true;
      this.diamondCoreInst.instanceMatrix.needsUpdate = true;
    }

    this.shardInst.count = shardCount;
    this.shardInst.visible = shardCount > 0;
    if (shardCount > 0) {
      this.shardInst.instanceMatrix.needsUpdate = true;
      if (this.shardInst.instanceColor) this.shardInst.instanceColor.needsUpdate = true;
    }

    this.treasureOrbInst.count = treasureCount;
    this.treasureOrbInst.visible = treasureCount > 0;
    this.treasureHaloInst.count = treasureCount;
    this.treasureHaloInst.visible = treasureCount > 0;
    if (treasureCount > 0) {
      this.treasureOrbInst.instanceMatrix.needsUpdate = true;
      this.treasureHaloInst.instanceMatrix.needsUpdate = true;
    }
  }

  private disposeChunk(chunk: TrackChunk): void {
    this.group.remove(chunk.group);
    chunk.group.clear();
    for (const g of chunk.ownedGeos) {
      g.dispose();
    }
    chunk.ownedGeos.length = 0;
  }

  public dispose(): void {
    this.reset();
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    for (const entry of this.milepostSignCache.values()) {
      entry.mat.dispose();
      entry.tex.dispose();
    }
    this.milepostSignCache.clear();
    for (const tex of this.labelTextures) {
      tex.dispose();
    }
    this.labelTextures.length = 0;
    this.groundTelegraphPool.length = 0;
    this.waterTex?.dispose();
    this.waterNormalTex?.dispose();
    this.waterfallTex?.dispose();
    this.waterfallNormalTex?.dispose();
    this.group.clear();
  }
}

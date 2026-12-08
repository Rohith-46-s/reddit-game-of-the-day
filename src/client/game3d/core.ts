import * as THREE from 'three';
import { Character } from './character';
import { ThirdPersonCamera } from './camera';
import { Environment } from './environment';
import { InteractionSystem } from './interaction';
import { ExpeditionController, ExpeditionSummary } from './expedition';
import { DailyClient } from './dailyClient';
import { UI, PanelType } from './ui';
import { AudioDiagnostics, AudioSystem } from './audio';
import { BiomeKind, EndlessCollisionEvent, EndlessTrackManager } from './endlessTrack';
import { VillageSystem } from './village';
import { getBuildingDefinition } from './economy';
import { SaveAccountData } from './storage';
import type { StoryFarmStateResponse } from '../../shared/api';
import {
  AtmosphereBiomeKey,
  BlendedAtmosphereState,
  FrameBudgetMonitor,
  QUALITY_PRESETS,
  RIDE_VISIBILITY_FLOOR,
  QualityPreset,
  QualityTier,
  createBlendedAtmosphereState,
  applyRideVisibilityFloor,
  dampAtmosphereWeighted,
  resolveInitialQualityTier,
  saveQualityTierPreference,
  terrainBiomeToAtmosphereKey,
} from './quality';
import { TerrainCorridorManager } from './terrainChunks';
import {
  BiomeWeights,
  TerrainBiomeId,
  evaluateBiomeWeightsAtDistance,
} from '../../shared/terrain';
import { PbrTextureBank } from './textures';
import { SkyAtmosphere } from './sky';
import { AtmosphereParticles } from './particles';
import { PostFXManager } from './postfx';
import { SPEED_PROFILES, computeRideTargetSpeed } from '../../shared/speedProfile';
import { getStoryLevelSpec } from '../../shared/story/levels';
import { FernFoxRig, PrisonCageRig, RailBaronRig } from './story/characters';
import { StoryCutsceneRunner, type CutsceneSoundCue } from './story/cutscene';
import { getKeyPickupLine, getMenuFernLine } from './story/storyText';
import { StoryClient } from './story/storyClient';
import type { StoryRunReport } from '../../shared/story/validate';

const INTERACT_KEY_COOLDOWN = 0.3;
const WALK_MOVE_SPEED = 5.2;
const RUN_MOVE_SPEED = 9.4;

const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _lookDir = new THREE.Vector3();
const _magnetTarget = new THREE.Vector3();
const _sparkDir = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _prevTangent = new THREE.Vector3();
const _focusPos = new THREE.Vector3();
const _snapTarget = new THREE.Vector3();
const _stackWorld = new THREE.Vector3();
const _cartRearWorld = new THREE.Vector3();
const _headlampWorld = new THREE.Vector3();
const _backwardDir = new THREE.Vector3();
const _lightUp = new THREE.Vector3(0, 1, 0);
const _lightRight = new THREE.Vector3();
const _lightCamUp = new THREE.Vector3();
const _accentColor = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function wrapAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return diff;
}

function formatMacroBiomeLabel(biome: TerrainBiomeId): string {
  switch (biome) {
    case 'meadow':
      return 'EMERALD MEADOW';
    case 'forest':
      return 'PINE FOREST';
    case 'canyon':
      return 'RED CANYON';
    case 'crystal-cavern':
      return 'CRYSTAL CAVERN';
    case 'frozen':
      return 'FROZEN DEPTHS';
    case 'foundry':
      return 'NETHER FOUNDRY';
  }
}

function resolveRideBiomeTag(chunkBiome: BiomeKind, macroBiome: TerrainBiomeId): string {
  if (chunkBiome === 'water') return 'WONDERLA FLUME';
  if (chunkBiome === 'bridge') return 'SKY BRIDGE';
  if (chunkBiome === 'tunnel') return 'DEEP TUNNEL';
  if (chunkBiome === 'crystal-cave') return 'CRYSTAL CAVERN';
  return formatMacroBiomeLabel(macroBiome);
}

window.addEventListener('error', (e) => {
  console.error('Uncaught error:', e.error?.message || e.message);
  const status = document.getElementById('hud-status');
  if (status) {
    status.textContent = 'ERROR: ' + (e.error?.message || e.message);
    status.style.color = '#ff4444';
  }
});

export class Game3D {
  private container: HTMLElement;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private clock!: THREE.Clock;
  private isSoftwareGl = false;
  private frameId = 0;
  private disposed = false;

  // R1 Quality, PBR Textures, Sky IBL, Pooled Particles & PostFX
  private qualityTier: QualityTier = 'high';
  private qualityPreset: QualityPreset = QUALITY_PRESETS.high;
  private explicitQualityOverride = false;
  private textures!: PbrTextureBank;
  private skyAtmosphere!: SkyAtmosphere;
  private atmosphereParticles!: AtmosphereParticles;
  private postfx!: PostFXManager;
  private atmosphereState: BlendedAtmosphereState = createBlendedAtmosphereState();
  private readonly windTimeUniform = { value: 0 };
  private readonly frameBudget = new FrameBudgetMonitor();
  private lastShadowHalfExtent = -1;
  private elapsedTime = 0;
  private boostBlurAmount = 0;
  private lastRenderCalls = 0;
  private lastRenderTriangles = 0;
  private renderFrameCount = 0;

  // Lights kept for open-valley vs dark-tunnel vs water transitions (strictly max 2 dynamic PointLights)
  private ambientLight!: THREE.HemisphereLight;
  private dirLight!: THREE.DirectionalLight;
  private heroTorchLight!: THREE.PointLight;
  private accentPoolLight!: THREE.PointLight;
  private fog!: THREE.FogExp2;

  // Systems
  private character!: Character;
  private thirdPersonCamera!: ThirdPersonCamera;
  private environment!: Environment;
  private endlessTrack!: EndlessTrackManager;
  private terrainCorridor!: TerrainCorridorManager;
  private village!: VillageSystem;
  private interaction!: InteractionSystem;
  private audio = new AudioSystem();
  private ui!: UI;
  private readonly expedition = new ExpeditionController();
  private readonly storyClient = new StoryClient();
  private readonly dailyClient = new DailyClient();
  private storyFarmState: StoryFarmStateResponse | null = null;
  private farmRefreshClock = 0;
  private autoEatUsedForHunger = false;
  private farmReturnToRide = false;
  private farmRestartCount: number | null = null;

  private hudClock = 0;

  // On-foot physics
  private grounded = true;
  private verticalVelocity = 0;
  private velX = 0;
  private velZ = 0;
  private jumpBufferTimer = 0;
  private faceTargetYaw: number | null = null;
  private faceTargetTimer = 0;

  // Endless ride physics & Temple-Run + Wonderla controls
  private rideDistance = 0;
  private currentRideSpeed = 0;
  private rideLateral = 0;
  private rideBank = 0;
  private rideJumpHeight = 0;
  private rideJumpVel = 0;
  private rideJumpBuffer = 0;
  private rideDuck = 0;
  private rideDuckLatch = 0;
  private rideSwipeSteer = 0;
  private rideSwipeSteerTimer = 0;
  private activeBranchSide: -1 | 0 | 1 = 0;
  private branchLocked = false;
  private reachSide = 0;
  private reachLift = 0;
  private rideLookYaw = 0;
  private wasBoosting = false;
  private wasInTunnel = false;
  private wasInWater = false;
  private currentBiome: BiomeKind = 'meadow';
  private currentMacroBiome: TerrainBiomeId = 'meadow';
  private currentBiomeWeights: BiomeWeights = evaluateBiomeWeightsAtDistance(0, 1);
  private sparkTimer = 0;
  private splashTimer = 0;
  private crashTimer = 0;
  private crashDir = 1;
  private rideLandingImpulse = 0;
  private storyCountdownTimer = 0;
  private storyCountdownStep = 0;
  private storyGoBannerTimer = 0;
  private fernRig!: FernFoxRig;
  private baronRig!: RailBaronRig;
  private prisonCageRig!: PrisonCageRig;
  private cutsceneRunner!: StoryCutsceneRunner;

  // Build & Farm interaction raycasting
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly buildPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly planeHit = new THREE.Vector3();
  private movingBuildingId: string | null = null;
  private pointerMovedDist = 0;

  // Input
  private input = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    run: false,
    jump: false,
    interact: false,
  };
  private touchRideInput = {
    left: false,
    right: false,
    jump: false,
    duck: false,
    boost: false,
  };
  private interactCooldown = 0;
  private interactQueued = false;

  // Camera look & ride touch swipe
  private lookPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private swipeStartX = 0;
  private swipeStartY = 0;
  private swipeHandled = false;
  private joystickActive = false;
  private readonly joystickDelta = new THREE.Vector2();

  constructor() {
    this.container = document.getElementById('game-container')!;

    try {
      this.init();
    } catch (err) {
      console.error('Game3D init failed:', err);
      this.showError(err instanceof Error ? err.message : String(err));
    }
  }

  private showError(message: string): void {
    const loading = document.getElementById('startup-loading');
    const loadingTitle = loading?.querySelector<HTMLElement>('.startup-loading-title');
    const loadingCopy = loading?.querySelector<HTMLElement>('.startup-loading-copy');
    const loadingSpinner = loading?.querySelector<HTMLElement>('.startup-loading-spinner');
    if (loading && loadingTitle && loadingCopy) {
      loadingTitle.textContent = 'The mine could not open';
      loadingCopy.textContent = 'Refresh this post to try again.';
      if (loadingSpinner) loadingSpinner.hidden = true;
      return;
    }
    const status = document.getElementById('hud-status');
    if (status) {
      status.textContent = 'ERROR: ' + message;
      status.style.color = '#ff4444';
    }
  }

  private init(): void {
    this.isSoftwareGl = detectSoftwareGl();
    const initialQuality = resolveInitialQualityTier(this.isSoftwareGl);
    this.qualityTier = initialQuality.tier;
    this.explicitQualityOverride = initialQuality.explicitOverride;
    this.qualityPreset = QUALITY_PRESETS[this.qualityTier];

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(this.atmosphereState.fogColor.getHex(), this.atmosphereState.fogDensity);
    this.scene.fog = this.fog;

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.15, 1100);
    this.camera.position.set(0, 3.2, 5.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const pixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.qualityPreset.pixelRatioCap);
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.qualityPreset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    this.container.appendChild(this.renderer.domElement);

    if (this.renderer.domElement.width === 0 || this.renderer.domElement.height === 0) {
      throw new Error('WebGL canvas has zero size');
    }

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (this.expedition.state === 'riding') {
        this.pauseEndlessRide(false);
      }
      this.ui.showToast('Graphics context paused — restoring scene...', 'warn');
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.clock.getDelta();
      this.ui.showToast('Graphics restored.', 'ok');
    });

    this.clock = new THREE.Clock();
    this.textures = new PbrTextureBank(this.qualityPreset.anisotropy);
    this.skyAtmosphere = new SkyAtmosphere(this.renderer, this.scene);

    this.character = new Character(this.textures);
    this.character.setForceLowDetail(this.qualityTier === 'low');
    this.scene.add(this.character.group);

    this.thirdPersonCamera = new ThirdPersonCamera(this.character, this.camera);

    this.environment = new Environment(this.textures, this.windTimeUniform, this.qualityPreset.foliageDensity);
    this.environment.setTrainContactShadowsVisible(this.qualityTier === 'low');
    this.character.group.position.set(0, 1 + this.environment.getGroundHeight(0, 2.4), 2.4);
    for (const child of [...this.environment.scene.children]) this.scene.add(child);
    this.thirdPersonCamera.setGroundHeightProvider((x, z) => this.environment.getGroundHeight(x, z));
    this.thirdPersonCamera.addToScene(this.scene);

    // Endless procedural track + 6-biome sculpted terrain corridor + Home Building & Farming systems
    this.endlessTrack = new EndlessTrackManager(
      this.textures,
      this.windTimeUniform,
      Math.min(240, this.qualityPreset.maxParticles),
    );
    this.endlessTrack.setVisibleChunksAhead(this.qualityTier === 'low' ? 4 : this.qualityTier === 'medium' ? 5 : 6);
    this.scene.add(this.endlessTrack.group);

    this.terrainCorridor = new TerrainCorridorManager(this.textures, this.windTimeUniform);
    this.scene.add(this.terrainCorridor.group);

    this.atmosphereParticles = new AtmosphereParticles(
      this.scene,
      Math.max(120, this.qualityPreset.maxParticles - 240),
    );

    this.village = new VillageSystem((x, z) => this.environment.getGroundHeight(x, z));
    this.scene.add(this.village.group);

    this.interaction = new InteractionSystem();
    for (const interactable of this.environment.interactables) {
      this.interaction.add(interactable);
    }

    this.ui = new UI();
    this.ui.setLocation('Crystal Canyon · Home Base');

    this.fernRig = new FernFoxRig();
    this.baronRig = new RailBaronRig();
    this.prisonCageRig = new PrisonCageRig(5);
    this.cutsceneRunner = new StoryCutsceneRunner({
      scene: this.scene,
      fern: this.fernRig,
      baron: this.baronRig,
      cage: this.prisonCageRig,
    });

    this.wireCallbacks();

    this.expedition.setOnAccountChanged((acc) => {
      this.syncAccountState(acc);
    });
    this.syncAccountState(this.expedition.account);
    void this.expedition.hydrateAccount().then((acc) => {
      if (this.disposed) return;
      this.syncAccountState(acc);
      return this.beginStorySession();
    }).catch((error: unknown) => {
      console.error('Could not prepare the Story intro:', error);
      this.showError(error instanceof Error ? error.message : String(error));
    });

    this.setupLights();
    this.postfx = new PostFXManager(
      this.renderer,
      this.scene,
      this.camera,
      this.qualityPreset.postFxMode,
      width,
      height,
      pixelRatio,
    );
    this.setupInput();
    this.setupResize();
    this.registerDebugHook();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.animate();
  }

  private registerDebugHook(): void {
    const win = window as unknown as {
      __REDSTONE_DEBUG__?: {
        getStats: () => {
          tier: QualityTier;
          postFxMode: string;
          calls: number;
          triangles: number;
          activeParticles: number;
          pointLights: number;
          shadowMapSize: number;
          biome: string;
          macroBiome: TerrainBiomeId;
          biomeWeights: BiomeWeights;
          avgFrameMs: number;
          distance: number;
          state: string;
          frameCount: number;
          trainTris: ReturnType<Environment['train']['getDiagnostics']>;
          characterTris: ReturnType<Character['getDiagnostics']>;
          audio: AudioDiagnostics;
        };
        setQuality: (tier: QualityTier) => void;
        setWaterPreview: (active: boolean) => void;
        setCameraInspect: (yawDeg: number | null, pitchDeg?: number, dist?: number, lookAhead?: number) => void;
        warpToDistance: (meters: number) => void;
        findSegmentDist: (match: string, minDist?: number) => number | null;
      };
    };
    const _dbgCharPos = new THREE.Vector3();
    win.__REDSTONE_DEBUG__ = {
      getStats: () => {
        let pointLights = 0;
        this.scene.traverse((obj) => {
          if (obj instanceof THREE.PointLight) pointLights++;
        });
        this.character.group.getWorldPosition(_dbgCharPos);
        return {
          tier: this.qualityTier,
          postFxMode: this.postfx.getMode(),
          calls: this.lastRenderCalls,
          triangles: this.lastRenderTriangles,
          activeParticles: this.atmosphereParticles.getActiveCount() + this.endlessTrack.getActiveParticleCount(),
          pointLights,
          shadowMapSize: this.qualityPreset.shadowMapSize,
          biome: this.currentBiome,
          macroBiome: this.currentMacroBiome,
          biomeWeights: this.currentBiomeWeights,
          avgFrameMs: Number(this.frameBudget.getAverageFrameMs().toFixed(2)),
          distance: Number(this.rideDistance.toFixed(1)),
          state: this.expedition.state,
          frameCount: this.renderFrameCount,
          camToCharDist: Number(this.camera.position.distanceTo(_dbgCharPos).toFixed(2)),
          camYOffset: Number((this.camera.position.y - _dbgCharPos.y).toFixed(2)),
          cartY: Number(this.environment.cartGroup.position.y.toFixed(2)),
          locoY: Number(this.environment.train.locoGroup.position.y.toFixed(2)),
          trainTris: this.environment.train.getDiagnostics(),
          characterTris: this.character.getDiagnostics(),
          audio: this.audio.getDiagnostics(),
        };
      },
      setQuality: (tier: QualityTier) => {
        if (tier === 'high' || tier === 'medium' || tier === 'low') {
          this.explicitQualityOverride = true;
          this.applyQualityTier(tier, false);
        }
      },
      setWaterPreview: (active: boolean) => {
        this.environment.setWaterBoatMode(active);
      },
      setCameraInspect: (yawDeg: number | null, pitchDeg = 18, dist = 5.6, lookAhead = 0) => {
        this.thirdPersonCamera.setDebugOrbit(yawDeg, pitchDeg, dist, lookAhead);
      },
      findSegmentDist: (match: string, minDist = 0) => {
        if (this.expedition.state !== 'riding') return null;
        const firstChunk = this.endlessTrack.chunks[0];
        if (firstChunk && minDist < firstChunk.startDist) {
          this.endlessTrack.startNewExpedition(this.endlessTrack.getCurrentSeed());
        }
        for (let probe = minDist; probe <= minDist + 600; probe += 80) {
          this.endlessTrack.streamToDistance(probe);
          for (const c of this.endlessTrack.chunks) {
            if (c.startDist < minDist) continue;
            if (c.type === match || c.biome === match) {
              return Number((c.startDist + c.length * 0.45).toFixed(1));
            }
          }
        }
        return null;
      },
      warpToDistance: (meters: number) => {
        if (this.expedition.state !== 'riding') return;
        this.rideDistance = Math.max(0, meters);
        const firstChunk = this.endlessTrack.chunks[0];
        if (firstChunk && this.rideDistance < firstChunk.startDist) {
          this.endlessTrack.startNewExpedition(this.endlessTrack.getCurrentSeed());
          this.terrainCorridor.reset();
        }
        this.rideLateral = 0;
        this.rideBank = 0;
        this.rideJumpHeight = 0;
        this.rideJumpVel = 0;
        this.rideJumpBuffer = 0;
        this.rideDuck = 0;
        this.rideDuckLatch = 0;
        this.activeBranchSide = 0;
        this.branchLocked = false;
        this.environment.train.resetSuspension();
        this.thirdPersonCamera.setDebugOrbit(null);

        this.endlessTrack.streamToDistance(this.rideDistance);
        for (const c of this.endlessTrack.chunks) {
          for (const obs of c.obstacles) {
            if (obs.worldDist >= this.rideDistance - 6 && obs.worldDist <= this.rideDistance + 22) {
              obs.triggered = true;
              obs.mesh.visible = false;
            }
          }
        }
        const seedNum = this.endlessTrack.getSeedNum();
        this.terrainCorridor.syncChunks(this.endlessTrack.chunks, seedNum, this.rideDistance);
        const sample = this.endlessTrack.sampleAtDistance(this.rideDistance, 0);
        const loco = this.endlessTrack.sampleAtDistance(this.rideDistance + 4.35, 0);
        this.currentBiome = sample.biome;
        this.setWorldMode(this.rideDistance > 65 ? 'deep' : 'launching');
        this.environment.setWaterBoatMode(sample.isWater);
        this.wasInWater = sample.isWater;
        this.environment.placeTrainTransform(
          sample.pos,
          sample.tangent,
          sample.right,
          loco.pos,
          loco.tangent,
          loco.right,
          0,
          0,
          0,
          false,
          0,
        );
        this.character.group.position.set(0, 1.78, -0.14);
        this.character.group.rotation.set(0, Math.PI, 0);
        this.character.setFacing(sample.tangent);
        this.environment.cartGroup.updateMatrixWorld(true);
        this.character.group.updateMatrixWorld(true);
        this.thirdPersonCamera.alignBehind(sample.tangent);
        this.thirdPersonCamera.snapImmediate();
        this.thirdPersonCamera.update(0.016);
        for (let i = 0; i < 24; i++) {
          this.updateAtmosphere(
            0.1,
            sample.biome === 'bridge' ? 1 : 0,
            sample.isTunnel ? 1 : 0,
            sample.isWater ? 1 : 0,
          );
        }
        this.ui.setLocation(`${resolveRideBiomeTag(this.currentBiome, this.currentMacroBiome)} · ${Math.floor(this.rideDistance)} m`);
      },
    };
  }

  private stepDownQualityTier(): void {
    if (this.qualityTier === 'high') {
      this.applyQualityTier('medium', false);
    } else if (this.qualityTier === 'medium') {
      this.applyQualityTier('low', false);
    }
  }

  public applyQualityTier(tier: QualityTier, persist = true): void {
    this.qualityTier = tier;
    this.ui?.setGraphicsQuality(tier);
    this.qualityPreset = QUALITY_PRESETS[tier];
    if (persist) {
      saveQualityTierPreference(tier);
    }

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const pr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.qualityPreset.pixelRatioCap);

    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = this.qualityPreset.shadowsEnabled;
    this.dirLight.castShadow = this.qualityPreset.shadowsEnabled;
    if (this.dirLight.shadow.mapSize.width !== this.qualityPreset.shadowMapSize) {
      this.dirLight.shadow.mapSize.set(this.qualityPreset.shadowMapSize, this.qualityPreset.shadowMapSize);
      this.dirLight.shadow.map?.dispose();
      this.dirLight.shadow.map = null;
    }
    this.lastShadowHalfExtent = -1;

    this.textures.setAnisotropy(this.qualityPreset.anisotropy);
    this.character.setForceLowDetail(tier === 'low');
    this.environment.setTrainContactShadowsVisible(tier === 'low');
    this.endlessTrack.setParticleBudget(Math.min(240, this.qualityPreset.maxParticles));
    this.endlessTrack.setVisibleChunksAhead(tier === 'low' ? 4 : tier === 'medium' ? 5 : 6);
    this.atmosphereParticles.setBudget(Math.max(120, this.qualityPreset.maxParticles - 240));
    this.postfx.setMode(this.qualityPreset.postFxMode);
    this.postfx.resize(width, height, pr);
  }

  private setWorldMode(stage: 'home' | 'launching' | 'deep'): void {
    this.environment.setEndlessMode(stage);
    this.village.group.visible = stage !== 'deep';
  }

  private openStoryLevelCard(): void { this.ui.openPanel('story'); }

  private async openDailyChallenge(): Promise<void> {
    const profile = this.expedition.account.settings.dailySpeedProfile;
    const overview = await this.dailyClient.refreshOverview(profile);
    if (!this.disposed) this.ui.showDailyChallengeCard(overview, () => this.startEndlessRide());
  }

  private async beginStorySession(): Promise<void> {
    const serverStory = await this.storyClient.fetchServerProgress();
    if (this.disposed) return;
    if (serverStory?.ok && serverStory.hasServerProgress) {
      const { reconciled } = this.expedition.reconcileServerStoryProgress(serverStory.progress, true);
      if (reconciled) this.syncAccountState(this.expedition.account);
    }
    await this.refreshStoryFarm();
    if (this.disposed) return;
    void this.dailyClient.refreshOverview(this.expedition.account.settings.dailySpeedProfile);
    this.playStoryIntroCutscene(() => this.openStoryLevelCard());
  }

  private async refreshStoryFarm(): Promise<StoryFarmStateResponse | null> {
    const state = await this.storyClient.fetchFarmState();
    if (this.disposed || !state) return null;
    this.storyFarmState = state;
    this.ui.setStoryFarmState(state);
    if (state.hungerState === 'fed') this.autoEatUsedForHunger = false;
    if (this.farmRestartCount !== null && state.restartsCount > this.farmRestartCount) {
      this.farmRestartCount = state.restartsCount;
      const progress = await this.storyClient.fetchServerProgress();
      if (progress?.ok && progress.hasServerProgress) this.expedition.reconcileServerStoryProgress(progress.progress, true);
      if (this.expedition.state === 'riding' || this.expedition.state === 'paused') this.cleanupRideToHomeBase();
      this.syncAccountState(this.expedition.account);
      this.ui.showStarvationDeath(() => this.openStoryLevelCard());
      return null;
    }
    this.farmRestartCount = state.restartsCount;
    if (this.expedition.account.settings.autoEat && !this.autoEatUsedForHunger && state.ok && state.hungerState !== 'fed') {
      const food = Object.entries(state.pantry).find(([, count]) => count > 0);
      if (food) {
        this.autoEatUsedForHunger = true;
        const updated = await this.storyClient.eatCrop({ cropId: food[0] as import('../../shared/story/cropCatalog').CropId });
        if (!this.disposed && updated) { this.storyFarmState = updated; this.ui.setStoryFarmState(updated); }
      }
    }
    return this.storyFarmState;
  }

  private async submitStoryLegReport(report: StoryRunReport): Promise<void> {
    const res = await this.storyClient.submitStoryReport(report);
    if (this.disposed || !res) return;

    if (res.ok) {
      // Do not clobber keys already picked up in a faster follow-up leg while riding
      if (this.expedition.state !== 'riding') {
        this.expedition.reconcileServerStoryProgress(res.progress, true);
        this.syncAccountState(this.expedition.account);
      }
      return;
    }

    if (res.progress) {
      const { disagreed } = this.expedition.reconcileServerStoryProgress(res.progress, true);
      this.syncAccountState(this.expedition.account);
      if (disagreed || !res.duplicate) {
        this.ui.showToast(
          disagreed ? 'Progress restored from your account.' : (res.reason ?? 'Story progress check failed.'),
          'warn',
        );
      }
    }
  }

  private applySettingsSideEffects(account: SaveAccountData): void {
    this.ui.setGraphicsQuality(this.qualityTier);
    this.audio.setMuted(!account.settings.soundEnabled);
    this.ui.setMutedIcon(!account.settings.soundEnabled);
    this.endlessTrack.setColorBlindAssist(account.settings.colorBlindAssist);
    if (this.dailyClient.getSpeedProfile() !== account.settings.dailySpeedProfile) this.dailyClient.setSpeedProfile(account.settings.dailySpeedProfile);
  }

  private syncAccountState(account: SaveAccountData): void {
    this.village.syncPlacedBuildings(account.buildings, (x, z) => this.environment.getGroundHeight(x, z));
    this.applySettingsSideEffects(account);
    this.ui.syncAccountSummaries(
      account,
      this.expedition.getHouseGoldMultiplier(),
      this.expedition.getGreenhouseBonus(),
      this.expedition.getWatermillCount(),
      this.expedition.getBackendLabel(),
    );
  }

  private wireCallbacks(): void {
    void this.enterBuildMode;
    void this.enterFarmMode;
    this.ui.setRideControlCallbacks({
      onSteer: (dir, pressed) => {
        this.audio.unlock();
        if (dir < 0) this.touchRideInput.left = pressed;
        else this.touchRideInput.right = pressed;
        if (pressed) this.applyBranchSteerInput(dir);
      },
      onJump: (pressed) => {
        this.audio.unlock();
        this.touchRideInput.jump = pressed;
        if (pressed) this.rideJumpBuffer = 0.14;
      },
      onDuck: (pressed) => {
        this.audio.unlock();
        this.touchRideInput.duck = pressed;
        if (pressed) this.triggerRideDuck();
      },
      onBoost: (pressed) => {
        this.audio.unlock();
        this.touchRideInput.boost = pressed;
      },
      onToggleMute: () => {
        this.audio.unlock();
        const muted = this.audio.toggleMute();
        this.expedition.updateSettings({ soundEnabled: !muted });
        return muted;
      },
    });

    this.ui.setPlayMenuCallbacks({
      onOpenMenu: () => {
        if (this.expedition.state === 'crashing' || this.expedition.state === 'results' || this.expedition.state === 'cutscene') return;
        if (this.expedition.state === 'riding') this.pauseEndlessRide(true);
        else if (this.expedition.state === 'paused') this.resumeEndlessRide();
        else this.ui.openPlayMenu(false, this.expedition.account);
      },
      onResumeRide: () => this.resumeEndlessRide(),
      onRestartFromLastKey: () => {
        const level = this.expedition.activeStoryLevel;
        this.cleanupRideToHomeBase();
        this.startStoryRide(level, true);
      },
      onOpenSettings: () => this.ui.openPanel('settings'),
    });
    this.ui.setStoryCallbacks({ onPlayLevel: (level, resume) => this.startStoryRide(level, resume), onOpenDaily: () => { void this.openDailyChallenge(); } });
    this.ui.setSettingsCallbacks({
      onUpdateSettings: (patch) => { this.expedition.updateSettings(patch); this.applySettingsSideEffects(this.expedition.account); void this.refreshStoryFarm(); },
      onSetQuality: (tier) => this.applyQualityTier(tier),
      onShowHouseRule: () => this.ui.showHouseRule(),
      onCloseSettings: (returnToStory) => {
        if (returnToStory) this.openStoryLevelCard();
        else if (this.expedition.state === 'paused') this.ui.openPlayMenu(true, this.expedition.account);
        else this.openStoryLevelCard();
      },
    });
    this.ui.setStoryFarmCallbacks({
      onOpen: () => {
        this.farmReturnToRide = this.expedition.state === 'riding';
        if (this.farmReturnToRide) this.pauseEndlessRide(false);
        void this.refreshStoryFarm().then((state) => state && this.ui.showFarmAndFeed(state));
      },
      onPlant: (request) => { void this.storyClient.plantCrop(request).then(() => this.refreshStoryFarm()); },
      onWater: (plotId) => { void this.storyClient.waterCrop({ plotId }).then(() => this.refreshStoryFarm()); },
      onHarvest: (plotId) => { void this.storyClient.harvestCrop({ plotId }).then(() => this.refreshStoryFarm()); },
      onEat: (cropId) => { void this.storyClient.eatCrop({ cropId }).then(() => this.refreshStoryFarm()); },
      onClose: () => {
        if (this.farmReturnToRide) { this.farmReturnToRide = false; this.resumeEndlessRide(); }
        else this.openStoryLevelCard();
      },
    });

    this.ui.setBuildCallbacks({
      onSelectCatalog: (catalogId) => {
        this.movingBuildingId = null;
        this.village.setPreviewCatalog(catalogId);
        this.updateBuildPreviewAtLastSpot();
      },
      onRotate: () => {
        this.village.rotatePreview();
        this.audio.playLand();
      },
      onConfirmPlace: () => this.confirmBuildPlacement(),
      onCancelBuild: () => this.switchToHomeMode(),
      onSelectOwned: (buildingId) => {
        this.movingBuildingId = null;
        this.ui.setSelectedOwnedBuilding(buildingId);
        const pos = this.village.getOwnedBuildingWorldPos(buildingId);
        if (pos) {
          this.character.group.position.set(pos.x, pos.y + 1, pos.z + 5.5);
        }
      },
      onMoveOwned: (buildingId) => {
        const b = this.expedition.account.buildings.find((entry) => entry.id === buildingId);
        if (!b) return;
        this.movingBuildingId = buildingId;
        this.ui.setMovingOwnedBuilding(buildingId);
        this.village.setPreviewCatalog(b.catalogId);
        this.village.updatePreviewAt(
          b.x,
          b.z,
          (x, z) => this.environment.getGroundHeight(x, z),
          true,
          buildingId,
        );
        this.ui.showToast('Click the meadow terrain, then Confirm Place to relocate.', 'ok');
      },
      onUpgradeOwned: (buildingId) => {
        const res = this.expedition.upgradeBuilding(buildingId);
        if (res.ok && res.building) {
          this.audio.playBuildConfirm();
          this.ui.showToast(`Upgraded to Lv ${res.building.level}!`, 'ok');
          this.ui.renderBuildDock();
        } else {
          this.audio.playError();
          this.ui.showToast(res.reason ?? 'Upgrade failed.', 'warn');
        }
      },
      onClearOwnedSelection: () => {
        this.movingBuildingId = null;
        this.ui.setSelectedOwnedBuilding(null);
        this.village.setPreviewCatalog(this.ui.getSelectedCatalogId());
        this.updateBuildPreviewAtLastSpot();
      },
    });

    this.ui.setFarmCallbacks({
      onSelectSeed: () => {
        this.audio.unlock();
      },
      onPlotAction: (plotId) => this.handleFarmPlotAction(plotId),
      onPlantAllEmpty: () => {
        const seed = this.ui.getSelectedSeed();
        let planted = 0;
        let lastErr = '';
        for (const p of this.expedition.account.farmPlots) {
          if (p.unlocked && p.cropId === null) {
            const res = this.expedition.plantCrop(p.id, seed);
            if (res.ok) planted++;
            else {
              lastErr = res.reason ?? '';
              break;
            }
          }
        }
        if (planted > 0) {
          this.audio.playBuildConfirm();
          this.ui.showToast(`Planted ${planted} ${seed} plot${planted > 1 ? 's' : ''}!`, 'ok');
        } else {
          this.audio.playError();
          this.ui.showToast(lastErr || 'No empty unlocked plots.', 'warn');
        }
      },
      onWaterAll: () => {
        let count = 0;
        for (const p of this.expedition.account.farmPlots) {
          if (this.expedition.waterPlot(p.id)) count++;
        }
        if (count > 0) {
          this.audio.playWaterSplash(false);
          this.ui.showToast(`Watered ${count} crop${count > 1 ? 's' : ''}!`, 'ok');
        } else {
          this.ui.showToast('All planted crops are already watered.', 'warn');
        }
      },
      onHarvestReady: () => {
        let totalGold = 0;
        let totalDiamonds = 0;
        let harvested = 0;
        for (const p of this.expedition.account.farmPlots) {
          const res = this.expedition.harvestPlot(p.id);
          if (res.ok) {
            harvested++;
            totalGold += res.goldEarned;
            totalDiamonds += res.diamondsEarned;
          }
        }
        if (harvested > 0) {
          this.audio.playFarmHarvest();
          this.ui.showToast(
            `Harvested ${harvested} plot${harvested > 1 ? 's' : ''}: +${totalGold} Gold${totalDiamonds > 0 ? ` +${totalDiamonds} ◆` : ''}!`,
            'ok',
          );
        } else {
          this.ui.showToast('No ripe crops ready to harvest yet.', 'warn');
        }
      },
      onExpandPlots: () => {
        const res = this.expedition.unlockMoreFarmPlots();
        if (res.ok) {
          this.audio.playBuildConfirm();
          this.ui.showToast('Unlocked 2 new Farm Plots!', 'ok');
        } else {
          this.audio.playError();
          this.ui.showToast(res.reason ?? 'Cannot expand plots.', 'warn');
        }
      },
      onBuySprinkler: () => {
        const res = this.expedition.upgradeFarmSprinkler();
        if (res.ok) {
          this.audio.playWaterSplash(true);
          this.ui.showToast('Auto-Sprinkler activated for all crops!', 'ok');
        } else {
          this.audio.playError();
          this.ui.showToast(res.reason ?? 'Cannot buy sprinkler.', 'warn');
        }
      },
      onBuyFertilizer: () => {
        const res = this.expedition.upgradeFarmFertilizer();
        if (res.ok) {
          this.audio.playBuildConfirm();
          this.ui.showToast(`Rich Compost upgraded to Lv ${this.expedition.account.farmUpgrades.fertilizerLevel}!`, 'ok');
        } else {
          this.audio.playError();
          this.ui.showToast(res.reason ?? 'Cannot upgrade compost.', 'warn');
        }
      },
    });

    this.ui.setShopCallbacks({
      onBuyUpgrade: (key) => {
        const res = this.expedition.purchaseUpgrade(key);
        if (res.ok) {
          this.audio.playBuildConfirm();
          this.ui.showToast(`Upgraded to Lv ${res.newLevel}!`, 'ok');
        } else {
          this.audio.playError();
          this.ui.showToast(res.reason ?? 'Upgrade unavailable.', 'warn');
        }
      },
    });
  }

  private handleFarmPlotAction(plotId: number): void {
    const plot = this.expedition.account.farmPlots[plotId];
    if (!plot) return;
    if (!plot.unlocked) {
      this.audio.playError();
      this.ui.showToast('Unlock more plots in the Farm panel!', 'warn');
      return;
    }
    if (plot.cropId === null) {
      const seed = this.ui.getSelectedSeed();
      const res = this.expedition.plantCrop(plotId, seed);
      if (res.ok) {
        this.audio.playBuildConfirm();
        this.ui.showToast(`Planted ${seed} on Plot #${plotId + 1}!`, 'ok');
      } else {
        this.audio.playError();
        this.ui.showToast(res.reason ?? 'Cannot plant here.', 'warn');
      }
      return;
    }

    const harvestRes = this.expedition.harvestPlot(plotId);
    if (harvestRes.ok) {
      this.audio.playFarmHarvest();
      this.ui.showToast(
        `Harvested ${harvestRes.cropName}: +${harvestRes.goldEarned} Gold${harvestRes.diamondsEarned > 0 ? ` +${harvestRes.diamondsEarned} ◆` : ''}!`,
        'ok',
      );
      return;
    }

    if (this.expedition.waterPlot(plotId)) {
      this.audio.playWaterSplash(false);
      this.ui.showToast(`Watered Plot #${plotId + 1}!`, 'ok');
    } else {
      this.ui.showToast(`Plot #${plotId + 1} is growing steadily.`, 'ok');
    }
  }

  private updateBuildPreviewAtLastSpot(): void {
    const pos = this.village.getPreviewPosition();
    const fallbackX = Math.abs(pos.x) < 1 && Math.abs(pos.z) < 1 ? 18 : pos.x;
    const fallbackZ = Math.abs(pos.x) < 1 && Math.abs(pos.z) < 1 ? 14 : pos.z;
    const catalogId = this.movingBuildingId
      ? (this.expedition.account.buildings.find((b) => b.id === this.movingBuildingId)?.catalogId ?? this.ui.getSelectedCatalogId())
      : this.ui.getSelectedCatalogId();
    const def = getBuildingDefinition(catalogId);
    const canAfford = this.movingBuildingId
      ? true
      : Boolean(def && this.expedition.canAfford(def.goldCost, def.diamondCost));
    this.village.updatePreviewAt(
      fallbackX,
      fallbackZ,
      (x, z) => this.environment.getGroundHeight(x, z),
      canAfford,
      this.movingBuildingId ?? undefined,
    );
  }

  private confirmBuildPlacement(): void {
    if (this.expedition.state !== 'build') return;
    const pos = this.village.getPreviewPosition();
    const rot = this.village.getPreviewRotation();

    if (this.movingBuildingId) {
      const target = this.expedition.account.buildings.find((b) => b.id === this.movingBuildingId);
      const def = target ? getBuildingDefinition(target.catalogId) : undefined;
      const check = this.village.isBuildPlacementValid(pos.x, pos.z, def?.footprint ?? 3, this.movingBuildingId);
      if (!check.valid) {
        this.audio.playError();
        this.ui.showToast(check.reason ?? 'Invalid build spot.', 'warn');
        return;
      }
      this.expedition.moveBuilding(this.movingBuildingId, pos.x, pos.y, pos.z, rot);
      this.movingBuildingId = null;
      this.ui.setMovingOwnedBuilding(null);
      this.audio.playBuildConfirm();
      this.ui.showToast('Structure moved!', 'ok');
      return;
    }

    const catalogId = this.ui.getSelectedCatalogId();
    const def = getBuildingDefinition(catalogId);
    if (!def) return;
    const check = this.village.isBuildPlacementValid(pos.x, pos.z, def.footprint);
    if (!check.valid) {
      this.audio.playError();
      this.ui.showToast(check.reason ?? 'Cannot build there.', 'warn');
      return;
    }

    const res = this.expedition.purchaseAndPlaceBuilding(catalogId, pos.x, pos.y, pos.z, rot);
    if (res.ok && res.building) {
      this.audio.playBuildConfirm();
      this.ui.showToast(`Built ${def.name}!`, 'ok');
      this.updateBuildPreviewAtLastSpot();
    } else {
      this.audio.playError();
      this.ui.showToast(res.reason ?? 'Not enough currency.', 'warn');
    }
  }

  // ── Mode Transitions ───────────────────────────────────────────────────────
  private switchToHomeMode(): void {
    this.ui.closePanel();
    this.ui.closePlayMenu();
    this.ui.closeDailyChallengeCard();
    this.ui.closeBuildDock();
    this.movingBuildingId = null;
    this.village.setBuildMode(false);
    document.body.classList.remove('in-build', 'in-farm', 'on-cart', 'boosting');

    if (this.expedition.state === 'riding' || this.expedition.state === 'paused') {
      this.exitRideToResults();
      return;
    }
    this.expedition.enterMode('home');
    this.environment.setEndlessMode('home');
    this.environment.setWaterBoatMode(false);
    this.environment.placeCart(0);
    this.endlessTrack.reset();
    this.terrainCorridor.reset();
    this.currentMacroBiome = 'meadow';
    this.currentBiomeWeights = evaluateBiomeWeightsAtDistance(0, this.endlessTrack.getSeedNum());

    const g = this.environment.getGroundHeight(0, 2.4);
    this.character.group.position.set(0, 1 + g, 2.4);
    this.grounded = true;
    this.verticalVelocity = 0;
    this.velX = 0;
    this.velZ = 0;
    this.thirdPersonCamera.setRiding(false);
    this.ui.syncCentralPlayButton('play');
    this.ui.setLocation('Redstone Rails · Rescue Fern');
    this.ui.setControlsHint('Use the food bowl to care for Fern · Tap ▶ to continue');
  }

  private enterBuildMode(): void {
    if (!this.expedition.enterMode('build')) return;
    this.ui.closePanel();
    this.ui.closePlayMenu();
    document.body.classList.remove('in-farm', 'on-cart');
    document.body.classList.add('in-build');

    this.movingBuildingId = null;
    this.village.setBuildMode(true);
    this.village.setPreviewCatalog(this.ui.getSelectedCatalogId());
    this.ui.openBuildDock(this.expedition.account);
    this.ui.syncCentralPlayButton('play');

    // Position miner overlooking the Village Build Meadow
    const gx = 16;
    const gz = 14;
    this.character.group.position.set(gx, 1 + this.environment.getGroundHeight(gx, gz), gz);
    this.velX = 0;
    this.velZ = 0;
    this.updateBuildPreviewAtLastSpot();

    this.ui.setLocation('Home Village · Build Mode');
    this.ui.showToast('Click meadow to place or click owned structures to upgrade/move. Press R to rotate.', 'ok');
  }

  private enterFarmMode(): void {
    if (!this.expedition.enterMode('farm')) return;
    this.ui.closeBuildDock();
    this.ui.closePlayMenu();
    this.village.setBuildMode(false);
    document.body.classList.remove('in-build', 'on-cart');
    document.body.classList.add('in-farm');

    const center = this.village.getFarmCenter();
    this.character.group.position.set(center.x + 12.5, 1 + this.environment.getGroundHeight(center.x + 12.5, center.z), center.z);
    this.velX = 0;
    this.velZ = 0;
    this.ui.syncCentralPlayButton('play');
    this.ui.setLocation('Homestead · 3D Farm Terrace');
    this.ui.openPanel('farm');
  }


  public startEndlessRide(): void {
    if (
      this.expedition.state === 'riding' ||
      this.expedition.state === 'paused' ||
      this.expedition.state === 'crashing' ||
      this.expedition.state === 'cutscene'
    ) {
      return;
    }
    this.audio.unlock();
    this.ui.closePanel();
    this.ui.closePlayMenu();
    this.ui.closeDailyChallengeCard();
    this.ui.closeBuildDock();
    this.ui.hideCompletion();
    this.ui.hideCutsceneOverlay();
    this.ui.hideFernSpeech();
    this.character.setCutsceneMood('none');
    this.village.setBuildMode(false);
    document.body.classList.remove('in-build', 'in-farm', 'boosting');

    if (!this.expedition.startNewExpedition()) return;

    const activeProfile = this.expedition.account.settings.dailySpeedProfile;
    const profileSpec = SPEED_PROFILES[activeProfile];
    this.rideDistance = 0;
    this.currentRideSpeed = profileSpec.startSpeed * 0.78;
    this.rideLateral = 0;
    this.rideBank = 0;
    this.rideJumpHeight = 0;
    this.rideJumpVel = 0;
    this.rideJumpBuffer = 0;
    this.rideDuck = 0;
    this.rideDuckLatch = 0;
    this.activeBranchSide = 0;
    this.branchLocked = false;
    this.wasBoosting = false;
    this.wasInTunnel = false;
    this.wasInWater = false;
    this.currentBiome = 'meadow';
    this.crashTimer = 0;
    this.ui.setHazardPrompt(null);

    const dailySpec = this.dailyClient.getOverview().spec;
    this.endlessTrack.startNewExpedition(dailySpec.seed);
    this.audio.resetRideAccumulators();
    this.terrainCorridor.reset();
    const seedNum = this.endlessTrack.getSeedNum();
    this.terrainCorridor.syncChunks(this.endlessTrack.chunks, seedNum, 0);
    this.currentMacroBiome = 'meadow';
    this.currentBiomeWeights = evaluateBiomeWeightsAtDistance(0, seedNum);
    this.setWorldMode('launching');
    this.environment.setWaterBoatMode(false);

    // Seat character flush into minecart body pivot and align along initial -Z heading
    this.environment.train.cartBodyPivot.attach(this.character.group);
    this.character.group.position.set(0, 1.78, -0.14);
    this.character.group.rotation.set(0, Math.PI, 0);
    this.character.setBoarding(false, 1);
    this.character.setRiding(true);
    this.thirdPersonCamera.setRiding(true);

    const sample0 = this.endlessTrack.sampleAtDistance(0, 0);
    const loco0 = this.endlessTrack.sampleAtDistance(4.35, 0);
    this.environment.placeTrainTransform(
      sample0.pos,
      sample0.tangent,
      sample0.right,
      loco0.pos,
      loco0.tangent,
      loco0.right,
      0,
      0,
      0,
      false,
      0,
    );
    this.character.setFacing(sample0.tangent);
    this.thirdPersonCamera.alignBehind(sample0.tangent);

    this.audio.playBoost();
    this.thirdPersonCamera.addShake(0.16);
    this.storyCountdownTimer = 0;
    this.storyGoBannerTimer = 0;
    this.ui.setStoryCountdown(null);
    this.ui.setStoryKeyHud(null);
    this.ui.syncCentralPlayButton('pause');
    this.ui.setLocation(`Daily #${dailySpec.routeNumber} · ${profileSpec.label} · Emerald Meadow`);
    this.ui.setRideContextHint(null);
    this.ui.setStatus('');
    document.body.classList.add('on-cart');
  }

  public startStoryRide(level: number, resumeFromCheckpoint = false): void {
    if (
      this.expedition.state === 'riding' ||
      this.expedition.state === 'paused' ||
      this.expedition.state === 'crashing' ||
      this.expedition.state === 'cutscene'
    ) {
      return;
    }
    this.audio.unlock();
    this.ui.closePanel();
    this.ui.closePlayMenu();
    this.ui.closeDailyChallengeCard();
    this.ui.closeBuildDock();
    this.ui.hideCompletion();
    this.ui.hideCutsceneOverlay();
    this.ui.hideFernSpeech();
    this.character.setCutsceneMood('none');
    this.village.setBuildMode(false);
    document.body.classList.remove('in-build', 'in-farm', 'boosting');

    const launch = this.expedition.startStoryExpedition(level, resumeFromCheckpoint);
    if (!launch.ok) return;

    const { levelSpec, storySeed, resumeDistanceMeters, collectedKeyIndices } = launch;
    this.rideDistance = resumeDistanceMeters;
    this.currentRideSpeed = SPEED_PROFILES.story.startSpeed * 0.78;
    this.rideLateral = 0;
    this.rideBank = 0;
    this.rideJumpHeight = 0;
    this.rideJumpVel = 0;
    this.rideJumpBuffer = 0;
    this.rideDuck = 0;
    this.rideDuckLatch = 0;
    this.activeBranchSide = 0;
    this.branchLocked = false;
    this.wasBoosting = false;
    this.wasInTunnel = false;
    this.wasInWater = false;
    this.currentBiome = 'meadow';
    this.crashTimer = 0;
    this.ui.setHazardPrompt(null);

    this.endlessTrack.startStoryLevel(storySeed, levelSpec.level, collectedKeyIndices);
    if (resumeDistanceMeters > 0) {
      this.endlessTrack.streamToDistance(resumeDistanceMeters);
      this.endlessTrack.resetHazardsAroundCheckpoint(resumeDistanceMeters);
    }

    this.audio.resetRideAccumulators();
    this.terrainCorridor.reset();
    const seedNum = this.endlessTrack.getSeedNum();
    this.terrainCorridor.syncChunks(this.endlessTrack.chunks, seedNum, resumeDistanceMeters, levelSpec.terrainBiome);
    this.currentMacroBiome = levelSpec.terrainBiome;
    this.currentBiomeWeights = this.buildForcedBiomeWeights(levelSpec.terrainBiome);
    this.setWorldMode(resumeDistanceMeters > 65 ? 'deep' : 'launching');
    this.environment.setWaterBoatMode(false);

    this.environment.train.cartBodyPivot.attach(this.character.group);
    this.character.group.position.set(0, 1.78, -0.14);
    this.character.group.rotation.set(0, Math.PI, 0);
    this.character.setBoarding(false, 1);
    this.character.setRiding(true);
    this.thirdPersonCamera.setRiding(true);

    const sample0 = this.endlessTrack.sampleAtDistance(resumeDistanceMeters, 0);
    const loco0 = this.endlessTrack.sampleAtDistance(resumeDistanceMeters + 4.35, 0);
    this.environment.placeTrainTransform(
      sample0.pos,
      sample0.tangent,
      sample0.right,
      loco0.pos,
      loco0.tangent,
      loco0.right,
      0,
      0,
      0,
      false,
      0,
    );
    this.character.setFacing(sample0.tangent);
    this.thirdPersonCamera.alignBehind(sample0.tangent);
    this.thirdPersonCamera.snapImmediate();

    if (resumeDistanceMeters > 0) {
      this.storyCountdownTimer = 2.1;
      this.storyCountdownStep = 4;
      this.storyGoBannerTimer = 0;
    } else {
      this.storyCountdownTimer = 0;
      this.storyCountdownStep = 0;
      this.storyGoBannerTimer = 0;
      this.ui.setStoryCountdown(null);
      this.audio.playBoost();
      this.thirdPersonCamera.addShake(0.16);
    }

    this.refreshStoryKeyHud(levelSpec.level);
    this.ui.syncCentralPlayButton('pause');
    this.ui.setLocation(`Story Lv ${levelSpec.level} · ${levelSpec.name}`);
    this.ui.setRideContextHint(
      levelSpec.level === 0
        ? 'Mine Camp Training: Space/W Jump · S Duck · A/D Steer'
        : `Collect ${levelSpec.keysRequired} Keys to unlock the Gate!`,
    );
    this.ui.setStatus('');
    document.body.classList.add('on-cart');
  }

  private respawnStoryAtCheckpoint(): void {
    const res = this.expedition.finalizeStoryCheckpointCrash('crash');
    void this.submitStoryLegReport(res.report);
    const spec = getStoryLevelSpec(this.expedition.activeStoryLevel);
    const resumeDist = res.resumeDistanceMeters;

    this.rideDistance = resumeDist;
    this.currentRideSpeed = SPEED_PROFILES.story.startSpeed * 0.78;
    this.rideLateral = 0;
    this.rideBank = 0;
    this.rideJumpHeight = 0;
    this.rideJumpVel = 0;
    this.rideJumpBuffer = 0;
    this.rideDuck = 0;
    this.rideDuckLatch = 0;
    this.activeBranchSide = 0;
    this.branchLocked = false;
    this.wasBoosting = false;
    this.wasInTunnel = false;
    this.wasInWater = false;
    this.crashTimer = 0;
    this.environment.train.resetSuspension();

    this.endlessTrack.startStoryLevel(this.expedition.account.story.storySeed, spec.level, res.collectedKeyIndices);
    if (resumeDist > 0) {
      this.endlessTrack.streamToDistance(resumeDist);
    }
    this.endlessTrack.resetHazardsAroundCheckpoint(resumeDist);

    this.terrainCorridor.reset();
    this.terrainCorridor.syncChunks(this.endlessTrack.chunks, this.endlessTrack.getSeedNum(), resumeDist, spec.terrainBiome);
    this.setWorldMode(resumeDist > 65 ? 'deep' : 'launching');

    const sample = this.endlessTrack.sampleAtDistance(resumeDist, 0);
    const loco = this.endlessTrack.sampleAtDistance(resumeDist + 4.35, 0);
    this.environment.setWaterBoatMode(sample.isWater);
    this.wasInWater = sample.isWater;
    this.environment.placeTrainTransform(
      sample.pos,
      sample.tangent,
      sample.right,
      loco.pos,
      loco.tangent,
      loco.right,
      0,
      0,
      0,
      false,
      0,
    );
    this.character.group.position.set(0, 1.78, -0.14);
    this.character.group.rotation.set(0, Math.PI, 0);
    this.character.setRiding(true);
    this.character.setFacing(sample.tangent);
    this.thirdPersonCamera.alignBehind(sample.tangent);
    this.thirdPersonCamera.snapImmediate();

    this.storyCountdownTimer = 2.1;
    this.storyCountdownStep = 4;
    this.storyGoBannerTimer = 0;
    this.refreshStoryKeyHud(spec.level);
    this.ui.syncCentralPlayButton('pause');
    this.ui.showToast(
      resumeDist > 0
        ? `Checkpoint Restored (${resumeDist} m) · Keys kept!`
        : 'Back at Start · Get Ready!',
      'ok',
    );
  }

  private handleStoryGateReached(): void {
    const spec = getStoryLevelSpec(this.expedition.activeStoryLevel);
    const collectedCount = this.expedition.account.story.collectedKeyIndices.length;

    this.wasBoosting = false;
    this.wasInWater = false;
    this.storyCountdownTimer = 0;
    this.storyGoBannerTimer = 0;
    this.ui.setStoryCountdown(null);
    this.ui.setStoryKeyHud(null);
    this.ui.setRideContextHint(null);
    this.ui.setHazardPrompt(null);
    document.body.classList.remove('boosting', 'on-cart');
    this.audio.updateRoll(0, 0, false, false, false, { active: false, biome: 'home' });
    this.thirdPersonCamera.setFovOffset(0);
    this.environment.setWaterBoatMode(false);
    this.ui.syncCentralPlayButton('hidden');

    if (collectedCount >= spec.keysRequired) {
      const summary = this.expedition.completeStoryLevelRun();
      void this.submitStoryLegReport(summary.report);
      this.playStoryGateRescueCutscene(spec.level, summary);
    } else {
      const cp = this.expedition.finalizeStoryCheckpointCrash('crash');
      void this.submitStoryLegReport(cp.report);
      const totalGoldAfterCrash = this.expedition.account.totalGold;
      this.expedition.state = 'results';
      this.audio.playError();
      this.ui.showStoryGateMissed(
        {
          level: spec.level,
          levelName: spec.name,
          keysCollected: collectedCount,
          keysRequired: spec.keysRequired,
          checkpointMeters: cp.resumeDistanceMeters,
          goldEarned: totalGoldAfterCrash,
        },
        {
          onRetryCheckpoint: () => {
            this.cleanupRideToHomeBase();
            this.startStoryRide(spec.level, cp.resumeDistanceMeters > 0);
          },
          onRestartLevel: () => {
            this.cleanupRideToHomeBase();
            this.startStoryRide(spec.level, false);
          },
        },
      );
    }
  }

  private playCutsceneAudioCue(cue: CutsceneSoundCue): void {
    switch (cue) {
      case 'fernGiggle':
        this.audio.playFernGiggle();
        break;
      case 'baronGrumble':
        this.audio.playBaronGrumble();
        break;
      case 'cageDrop':
        this.audio.playCageDrop();
        break;
      case 'cageUnlock':
        this.audio.playCageUnlock();
        break;
      case 'keySlot':
        this.audio.playStoryKeyPickup();
        break;
    }
  }

  private playStoryIntroCutscene(onFinished: () => void): void {
    if (this.cutsceneRunner.isActive()) {
      this.cutsceneRunner.dispose();
    }
    this.audio.unlock();
    this.ui.closePanel();
    this.ui.closePlayMenu();
    this.ui.closeBuildDock();
    this.ui.hideCompletion();
    this.ui.hideFernSpeech();
    this.village.setBuildMode(false);
    document.body.classList.remove('in-build', 'in-farm', 'boosting', 'on-cart');

    this.endlessTrack.startStoryLevel(this.expedition.account.story.storySeed, 0, []);
    this.terrainCorridor.reset();
    this.terrainCorridor.syncChunks(this.endlessTrack.chunks, this.endlessTrack.getSeedNum(), 0, 'meadow');
    this.setWorldMode('launching');
    this.environment.setWaterBoatMode(false);

    const sample0 = this.endlessTrack.sampleAtDistance(0, 0);
    const loco0 = this.endlessTrack.sampleAtDistance(4.35, 0);
    this.environment.placeTrainTransform(
      sample0.pos,
      sample0.tangent,
      sample0.right,
      loco0.pos,
      loco0.tangent,
      loco0.right,
      0,
      0,
      0,
      false,
      0,
    );

    this.scene.attach(this.character.group);
    this.character.setRiding(false);
    this.character.setBoarding(false, 0);
    this.grounded = true;
    this.verticalVelocity = 0;

    this.expedition.state = 'cutscene';
    this.ui.syncCentralPlayButton('hidden');

    const anchor = sample0.pos.clone();
    anchor.y -= 0.14;
    this.cutsceneRunner.start(
      {
        kind: 'intro',
        level: 0,
        anchor,
        forward: sample0.tangent,
        right: sample0.right,
      },
      {
        onBeatStart: (beat, idx, total) => {
          document.getElementById('startup-loading')?.classList.add('is-hidden');
          this.ui.showCutsceneOverlay(
            beat.speaker,
            beat.caption,
            `STORY INTRO · ${idx + 1}/${total}`,
            () => this.cutsceneRunner.skip(),
          );
        },
        onSoundCue: (cue) => this.playCutsceneAudioCue(cue),
        onCameraUpdate: (pos, lookAt) => {
          this.camera.position.copy(pos);
          this.camera.lookAt(lookAt);
        },
        onBoyUpdate: (worldPos, facing, mood, moveSpeed) => {
          this.character.group.position.set(worldPos.x, worldPos.y + 1, worldPos.z);
          this.character.setFacing(facing);
          this.character.group.rotation.y = Math.atan2(-facing.x, -facing.z);
          this.character.setCutsceneMood(mood);
          this.character.update(1 / 60, { moveSpeed, grounded: true, verticalVelocity: 0, altitude: 0 });
        },
        onComplete: () => {
          this.character.setCutsceneMood('none');
          this.ui.hideCutsceneOverlay();
          this.expedition.state = 'home';
          onFinished();
        },
      },
    );
  }

  private playStoryGateRescueCutscene(
    level: number,
    summary: ReturnType<ExpeditionController['completeStoryLevelRun']>,
  ): void {
    if (this.cutsceneRunner.isActive()) {
      this.cutsceneRunner.dispose();
    }
    const spec = getStoryLevelSpec(level);
    const gateSample = this.endlessTrack.sampleAtDistance(Math.max(0, spec.gateDistanceMeters - 1.5), 0);
    const parkSample = this.endlessTrack.sampleAtDistance(Math.max(0, spec.gateDistanceMeters - 5.5), 0);
    const locoSample = this.endlessTrack.sampleAtDistance(Math.max(0, spec.gateDistanceMeters - 1.2), 0);

    this.environment.placeTrainTransform(
      parkSample.pos,
      parkSample.tangent,
      parkSample.right,
      locoSample.pos,
      locoSample.tangent,
      locoSample.right,
      0,
      0,
      0,
      false,
      0,
    );

    this.scene.attach(this.character.group);
    this.character.setRiding(false);
    this.character.setBoarding(false, 0);
    this.grounded = true;
    this.verticalVelocity = 0;

    this.expedition.state = 'cutscene';
    this.ui.syncCentralPlayButton('hidden');
    this.ui.hideFernSpeech();

    const anchor = gateSample.pos.clone();
    anchor.y -= 0.12;
    this.cutsceneRunner.start(
      {
        kind: 'gate',
        level: spec.level,
        nextLevel: summary.nextLevel,
        anchor,
        forward: gateSample.tangent,
        right: gateSample.right,
        keyCount: Math.max(1, spec.keysRequired),
      },
      {
        onBeatStart: (beat, idx, total) => {
          this.ui.showCutsceneOverlay(
            beat.speaker,
            beat.caption,
            `GATE RESCUE · ${idx + 1}/${total}`,
            () => this.cutsceneRunner.skip(),
          );
        },
        onSoundCue: (cue) => this.playCutsceneAudioCue(cue),
        onCameraUpdate: (pos, lookAt) => {
          this.camera.position.copy(pos);
          this.camera.lookAt(lookAt);
        },
        onBoyUpdate: (worldPos, facing, mood, moveSpeed) => {
          this.character.group.position.set(worldPos.x, worldPos.y + 1, worldPos.z);
          this.character.setFacing(facing);
          this.character.group.rotation.y = Math.atan2(-facing.x, -facing.z);
          this.character.setCutsceneMood(mood);
          this.character.update(1 / 60, { moveSpeed, grounded: true, verticalVelocity: 0, altitude: 0 });
        },
        onComplete: () => {
          this.character.setCutsceneMood('none');
          this.ui.hideCutsceneOverlay();
          this.expedition.state = 'results';
          this.audio.playLevelComplete();
          this.ui.showStoryLevelComplete(summary, {
            onNextLevel: () => {
              this.cleanupRideToHomeBase();
              if (summary.nextLevel !== null) this.startStoryRide(summary.nextLevel, false);
            },
            onFarmAndFeed: () => {
              this.cleanupRideToHomeBase();
              void this.refreshStoryFarm().then((state) => state && this.ui.showFarmAndFeed(state));
            },
            onStartNewStory: () => {
              this.cleanupRideToHomeBase();
              void this.storyClient.restartStory().then((res) => {
                if (this.disposed || !res?.ok) return;
                this.expedition.reconcileServerStoryProgress(res.progress, true);
                this.syncAccountState(this.expedition.account);
                void this.refreshStoryFarm();
                this.openStoryLevelCard();
              });
            },
          });
        },
      },
    );
  }

  private refreshStoryKeyHud(level: number): void {
    const spec = getStoryLevelSpec(level);
    const target = this.endlessTrack.getStoryNextTarget(this.rideDistance);
    const nextLabel = target
      ? target.isGateTarget
        ? `Gate: ${target.remainingMeters} m`
        : `Next key: ${target.remainingMeters} m`
      : `Gate: ${Math.max(0, Math.round(spec.gateDistanceMeters - this.rideDistance))} m`;
    this.ui.setStoryKeyHud({
      visible: true,
      level: spec.level,
      levelName: spec.name,
      keysRequired: spec.keysRequired,
      collectedKeyIndices: this.expedition.account.story.collectedKeyIndices,
      nextTargetLabel: nextLabel,
    });
  }

  private buildForcedBiomeWeights(biome: TerrainBiomeId): BiomeWeights {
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

  private pauseEndlessRide(openMenu = true): void {
    if (!this.expedition.pauseRide()) return;
    this.audio.playPauseToggle();
    this.audio.updateRoll(0, 0, false, false, false, { active: false, biome: 'paused' });
    this.wasBoosting = false;
    this.ui.setRideContextHint(null);
    this.ui.setHazardPrompt(null);
    document.body.classList.remove('boosting');
    this.ui.syncCentralPlayButton('play');
    if (openMenu) {
      this.ui.openPlayMenu(true, this.expedition.account);
    }
  }

  private resumeEndlessRide(): void {
    this.ui.closePlayMenu();
    if (!this.expedition.resumeRide()) return;
    this.audio.playPauseToggle();
    this.ui.syncCentralPlayButton('pause');
  }

  private triggerCrashSequence(ev: EndlessCollisionEvent): void {
    this.crashTimer = this.expedition.runMode === 'story' ? 0.85 : 1.05;
    this.crashDir = Math.random() < 0.5 ? -1 : 1;
    this.wasBoosting = false;
    this.ui.setRideContextHint(null);
    this.ui.setHazardPrompt(null);
    document.body.classList.remove('boosting');
    this.thirdPersonCamera.addShake(0.95);
    this.character.triggerHit();
    this.audio.playObstacleHit();
    this.audio.updateRoll(0, 0, false, false, false, { active: false, biome: 'home' });
    this.ui.syncCentralPlayButton('hidden');
    const screen = this.projectToScreen(ev.worldPos);
    this.ui.spawnFloatingText(screen.x, screen.y, `CRASH: ${ev.label.toUpperCase()}!`, '#f87171');
  }

  private exitRideToResults(): void {
    const summary = this.expedition.exitRideAndReturnHome();
    this.showResultsScreen(summary);
  }

  private showResultsScreen(summary: ExpeditionSummary): void {
    this.wasBoosting = false;
    this.wasInWater = false;
    this.storyCountdownTimer = 0;
    this.storyGoBannerTimer = 0;
    this.ui.setStoryCountdown(null);
    this.ui.setStoryKeyHud(null);
    this.ui.setRideContextHint(null);
    this.ui.setHazardPrompt(null);
    document.body.classList.remove('boosting', 'on-cart');
    this.audio.updateRoll(0, 0, false, false, false, { active: false, biome: 'home' });
    this.thirdPersonCamera.setFovOffset(0);
    this.environment.setWaterBoatMode(false);
    this.ui.syncCentralPlayButton('hidden');

    const overview = this.dailyClient.getOverview();
    const spec = overview.spec;
    const durationSec = this.expedition.getRunElapsedSec();
    const activeProfile = this.expedition.account.settings.dailySpeedProfile;

    const renderCard = (dailyResult: Awaited<ReturnType<DailyClient['submitDailyRun']>> | null) => {
      if (this.expedition.state !== 'results') return;
      const currentOverview = this.dailyClient.getOverview();
      this.ui.showDailyResults(summary, dailyResult, currentOverview, this.dailyClient.wasLastSubmitServerValidated(), {
        onPlayAgain: () => {
          this.ui.hideCompletion();
          this.cleanupRideToHomeBase();
          this.startEndlessRide();
        },
        onReturnToStory: () => {
          this.cleanupRideToHomeBase();
          this.openStoryLevelCard();
        },
        onShareComment: () =>
          this.dailyClient.shareComment({
            dateKey: spec.dateKey,
            distanceMeters: dailyResult?.validatedDistance ?? summary.distanceMeters,
            score: dailyResult?.validatedScore ?? summary.score,
            medal: dailyResult?.medal ?? 'none',
            streak: dailyResult?.streak ?? currentOverview.streak,
          }),
        onSubscribeSubreddit: () => this.dailyClient.subscribeSubreddit(),
      });
    };

    renderCard(null);
    void this.dailyClient
      .submitDailyRun({
        runId: summary.runId,
        dateKey: spec.dateKey,
        seed: this.endlessTrack.getCurrentSeed() || spec.seed,
        speedProfile: activeProfile,
        distanceMeters: summary.distanceMeters,
        durationSec,
        goldCollected: summary.goldCollected,
        diamondsCollected: summary.diamondsCollected,
        shardsCollected: summary.shardsCollected,
        treasuresCollected: summary.treasuresCollected,
        maxCombo: summary.maxCombo,
        waterSectionsCleared: summary.waterSectionsCleared,
        endReason: summary.endReason,
      })
      .then((res) => {
        if (!this.disposed && this.expedition.state === 'results') {
          renderCard(res);
        }
      });
  }

  private cleanupRideToHomeBase(): void {
    const wasStoryRun = this.expedition.runMode === 'story';
    if (this.cutsceneRunner.isActive()) {
      this.cutsceneRunner.dispose();
    }
    this.ui.hideCutsceneOverlay();
    this.character.setCutsceneMood('none');
    this.scene.attach(this.character.group);
    const homeGround = this.environment.getGroundHeight(0, 2.4);
    this.character.group.position.set(0, 1 + homeGround, 2.4);
    this.grounded = true;
    this.verticalVelocity = 0;
    this.character.group.rotation.set(0, Math.PI, 0);
    this.character.setFacing(new THREE.Vector3(0, 0, 1));
    this.character.setRiding(false);
    this.character.triggerLanding(7);
    this.character.setLampBoost(0.35);

    this.velX = 0;
    this.velZ = 0;
    this.rideDistance = 0;
    this.rideLateral = 0;
    this.rideBank = 0;
    this.rideJumpHeight = 0;
    this.rideJumpVel = 0;
    this.rideDuck = 0;
    this.currentRideSpeed = 0;
    this.activeBranchSide = 0;
    this.branchLocked = false;
    this.wasInTunnel = false;
    this.wasInWater = false;

    this.endlessTrack.reset();
    this.terrainCorridor.reset();
    this.storyCountdownTimer = 0;
    this.storyGoBannerTimer = 0;
    this.ui.setStoryCountdown(null);
    this.ui.setStoryKeyHud(null);
    this.ui.setHazardPrompt(null);
    this.currentMacroBiome = 'meadow';
    this.currentBiomeWeights = evaluateBiomeWeightsAtDistance(0, this.endlessTrack.getSeedNum());
    this.setWorldMode('home');
    this.environment.setWaterBoatMode(false);
    this.environment.placeCart(0);
    this.thirdPersonCamera.setRiding(false);
    this.thirdPersonCamera.snapImmediate();

    this.expedition.completeReturnToHome();
    this.syncAccountState(this.expedition.account);
    this.ui.syncCentralPlayButton('play');
    this.ui.setLocation('Redstone Rails · Rescue Fern');
    this.ui.setControlsHint('Use the food bowl to care for Fern · Tap ▶ to continue');
    this.ui.setStatus('');
    this.interactCooldown = 0.4;

    if (wasStoryRun) {
      const st = this.expedition.account.story;
      this.ui.showFernSpeech(
        getMenuFernLine({
          highestUnlockedLevel: st.highestUnlockedLevel,
          currentLevel: st.currentLevel,
          collectedKeysCount: st.collectedKeyIndices.length,
          freeRideUnlocked: st.freeRideUnlocked,
        }),
        3.2,
      );
    }
  }

  private applyBranchSteerInput(dir: -1 | 1): void {
    if (this.expedition.state !== 'riding') return;
    if (!this.branchLocked) {
      this.activeBranchSide = dir;
    }
  }

  private setupLights(): void {
    this.ambientLight = new THREE.HemisphereLight(
      this.atmosphereState.hemiSky.getHex(),
      this.atmosphereState.hemiGround.getHex(),
      this.atmosphereState.hemiIntensity,
    );
    this.scene.add(this.ambientLight);

    this.dirLight = new THREE.DirectionalLight(
      this.atmosphereState.sunColor.getHex(),
      this.atmosphereState.sunIntensity,
    );
    this.dirLight.position.copy(this.atmosphereState.sunDir).multiplyScalar(68);
    this.dirLight.castShadow = this.qualityPreset.shadowsEnabled;
    this.dirLight.shadow.mapSize.width = this.qualityPreset.shadowMapSize;
    this.dirLight.shadow.mapSize.height = this.qualityPreset.shadowMapSize;
    this.dirLight.shadow.bias = -0.0004;
    this.dirLight.shadow.normalBias = 0.025;
    this.dirLight.shadow.camera.near = 10;
    this.dirLight.shadow.camera.far = 160;
    const ext = this.qualityPreset.shadowHalfExtent;
    this.dirLight.shadow.camera.left = -ext;
    this.dirLight.shadow.camera.right = ext;
    this.dirLight.shadow.camera.top = ext;
    this.dirLight.shadow.camera.bottom = -ext;
    this.lastShadowHalfExtent = ext;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Strictly cap active dynamic PointLights at 2: hero headlamp + nearest pooled lantern/crystal accent
    this.heroTorchLight = new THREE.PointLight(0xffbe66, 0, RIDE_VISIBILITY_FLOOR.headlampRange, 1.8);
    this.accentPoolLight = new THREE.PointLight(0xffae4e, 0, 16, 1.8);
    this.scene.add(this.heroTorchLight, this.accentPoolLight);
  }

  private updateShadowRig(focusPos: THREE.Vector3): void {
    const ext = this.qualityPreset.shadowHalfExtent;
    if (this.lastShadowHalfExtent !== ext) {
      this.dirLight.shadow.camera.left = -ext;
      this.dirLight.shadow.camera.right = ext;
      this.dirLight.shadow.camera.top = ext;
      this.dirLight.shadow.camera.bottom = -ext;
      this.dirLight.shadow.camera.updateProjectionMatrix();
      this.lastShadowHalfExtent = ext;
    }

    if (!this.qualityPreset.shadowsEnabled) return;

    // Texel-snap shadow frustum center in light space to eliminate shadow swimming
    const sunDir = this.atmosphereState.sunDir;
    _lightRight.crossVectors(_lightUp, sunDir);
    if (_lightRight.lengthSq() < 0.0001) _lightRight.set(1, 0, 0);
    else _lightRight.normalize();
    _lightCamUp.crossVectors(sunDir, _lightRight).normalize();

    const texelWorld = (2 * ext) / Math.max(1, this.qualityPreset.shadowMapSize);
    const uCoord = Math.round(focusPos.dot(_lightRight) / texelWorld) * texelWorld;
    const vCoord = Math.round(focusPos.dot(_lightCamUp) / texelWorld) * texelWorld;
    const wCoord = focusPos.dot(sunDir);

    _snapTarget
      .set(0, 0, 0)
      .addScaledVector(_lightRight, uCoord)
      .addScaledVector(_lightCamUp, vCoord)
      .addScaledVector(sunDir, wCoord);

    this.dirLight.target.position.copy(_snapTarget);
    this.dirLight.target.updateMatrixWorld();
    this.dirLight.position.copy(_snapTarget).addScaledVector(sunDir, 68);
  }

  private updateDynamicLights(dt: number, focusPos: THREE.Vector3, tunnelFactor: number, inRide: boolean): void {
    const alpha = 1 - Math.exp(-10 * Math.min(dt, 0.1));

    if (inRide) {
      this.environment.getLocoHeadlampWorldPos(_headlampWorld);
      this.environment.cartGroup.getWorldDirection(_backwardDir);
      this.heroTorchLight.position
        .copy(_headlampWorld)
        .addScaledVector(_backwardDir, RIDE_VISIBILITY_FLOOR.headlampAheadMeters);
      const targetHeroIntensity =
        tunnelFactor > 0.2
          ? RIDE_VISIBILITY_FLOOR.headlampInsideTunnel
          : RIDE_VISIBILITY_FLOOR.headlampOutsideTunnel;
      this.heroTorchLight.intensity = THREE.MathUtils.lerp(this.heroTorchLight.intensity, targetHeroIntensity, alpha);
    } else {
      this.character.getHeadlampWorldPos(_headlampWorld);
      this.heroTorchLight.position.copy(_headlampWorld);
      this.heroTorchLight.intensity = THREE.MathUtils.lerp(this.heroTorchLight.intensity, 0.85, alpha);
    }

    if (inRide) {
      this.accentPoolLight.position
        .copy(focusPos)
        .addScaledVector(_backwardDir, -2.4);
      this.accentPoolLight.position.y += 2.1;
      this.accentPoolLight.color.setHex(0x9deaff);
      this.accentPoolLight.distance = 15;
      this.accentPoolLight.intensity = THREE.MathUtils.lerp(this.accentPoolLight.intensity, 0.7, alpha);
      return;
    }

    const envAnchor = this.environment.getNearestAccentLight(focusPos);
    const trackAnchor = this.endlessTrack.getNearestAccentLight(focusPos);
    let chosen = envAnchor;
    if (trackAnchor && (!chosen || trackAnchor.pos.distanceToSquared(focusPos) < chosen.pos.distanceToSquared(focusPos))) {
      chosen = trackAnchor;
    }

    if (chosen) {
      if (this.accentPoolLight.intensity < 0.05) {
        this.accentPoolLight.position.copy(chosen.pos);
        this.accentPoolLight.color.setHex(chosen.color);
      } else {
        this.accentPoolLight.position.lerp(chosen.pos, alpha);
        _accentColor.setHex(chosen.color);
        this.accentPoolLight.color.lerp(_accentColor, alpha);
      }
      this.accentPoolLight.distance = chosen.distance;
      this.accentPoolLight.intensity = THREE.MathUtils.lerp(this.accentPoolLight.intensity, chosen.intensity, alpha);
    } else {
      this.accentPoolLight.intensity = THREE.MathUtils.lerp(this.accentPoolLight.intensity, 0, alpha);
    }
  }

  private triggerRideDuck(): void {
    if (this.expedition.state !== 'riding') return;
    if (this.rideDuckLatch <= 0.1) {
      this.audio.playDuck();
    }
    this.rideDuckLatch = 0.56;
  }

  private setupInput(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      this.audio.unlock();

      if (this.cutsceneRunner.isActive()) {
        if (!e.repeat && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) {
          e.preventDefault();
          this.cutsceneRunner.skip();
        }
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat) {
          if (this.ui.isPlayMenuOpen()) {
            if (this.expedition.state === 'paused') this.resumeEndlessRide();
            else this.ui.closePlayMenu();
            return;
          }
          if (this.ui.isPanelOpen()) {
            this.ui.closePanel();
            return;
          }
          if (this.expedition.state === 'riding') {
            this.pauseEndlessRide(true);
            return;
          }
          if (this.expedition.state === 'paused') {
            this.resumeEndlessRide();
            return;
          }
          if (this.expedition.state === 'build' || this.expedition.state === 'farm') {
            this.switchToHomeMode();
            return;
          }
        }
      }

      if (this.ui.isPanelOpen()) {
        return;
      }

      if (e.code === 'KeyM' && !e.repeat) {
        const muted = this.audio.toggleMute();
        this.expedition.updateSettings({ soundEnabled: !muted });
        return;
      }

      if (this.expedition.state === 'build' && !e.repeat) {
        if (e.code === 'KeyR') {
          this.village.rotatePreview();
          this.audio.playLand();
          return;
        }
        if (e.code === 'Enter') {
          this.confirmBuildPlacement();
          return;
        }
      }

      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.input.forward = true;
          if (this.expedition.state === 'riding' && !e.repeat) {
            this.rideJumpBuffer = 0.14;
          }
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.input.backward = true;
          if (this.expedition.state === 'riding' && !e.repeat) {
            this.triggerRideDuck();
          }
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.input.left = true;
          if (this.expedition.state === 'riding' && !e.repeat) {
            this.applyBranchSteerInput(-1);
          }
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.input.right = true;
          if (this.expedition.state === 'riding' && !e.repeat) {
            this.applyBranchSteerInput(1);
          }
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.input.run = true;
          break;
        case 'Space':
          e.preventDefault();
          this.input.jump = true;
          this.jumpBufferTimer = 0.12;
          if (this.expedition.state === 'riding' && !e.repeat) {
            this.rideJumpBuffer = 0.14;
          }
          break;
        case 'KeyE':
          if (!e.repeat) {
            this.input.interact = true;
            this.interactQueued = true;
          }
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.input.forward = false;
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.input.backward = false;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.input.left = false;
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.input.right = false;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.input.run = false;
          break;
        case 'Space':
          this.input.jump = false;
          break;
        case 'KeyE':
          this.input.interact = false;
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointerNdc.set(
        ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
      );
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    };

    const onPointerDown = (e: PointerEvent) => {
      this.audio.unlock();
      if (this.ui.isPanelOpen()) return;
      if (this.lookPointerId !== null) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '#joystick, #action-buttons, #ride-controls, button, #side-ride-btn, #play-menu, #build-dock, #expedition-complete, [id^="panel-"], .hud-mute-btn',
        )
      ) {
        return;
      }
      this.lookPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.pointerMovedDist = 0;
      this.swipeStartX = e.clientX;
      this.swipeStartY = e.clientY;
      this.swipeHandled = false;
      this.thirdPersonCamera.setPointerActive(true);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (this.ui.isPanelOpen()) return;

      // Live ghost preview tracking in Build Mode
      if (this.expedition.state === 'build' && this.lookPointerId === null) {
        updateNdc(e.clientX, e.clientY);
        if (this.raycaster.ray.intersectPlane(this.buildPlane, this.planeHit)) {
          const catalogId = this.movingBuildingId
            ? (this.expedition.account.buildings.find((b) => b.id === this.movingBuildingId)?.catalogId ?? this.ui.getSelectedCatalogId())
            : this.ui.getSelectedCatalogId();
          const def = getBuildingDefinition(catalogId);
          const canAfford = this.movingBuildingId
            ? true
            : Boolean(def && this.expedition.canAfford(def.goldCost, def.diamondCost));
          this.village.updatePreviewAt(
            this.planeHit.x,
            this.planeHit.z,
            (x, z) => this.environment.getGroundHeight(x, z),
            canAfford,
            this.movingBuildingId ?? undefined,
          );
        }
      }

      if (e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.pointerMovedDist += Math.hypot(dx, dy);

      if (e.pointerType === 'touch' && this.expedition.state === 'riding' && !this.swipeHandled) {
        const totalDx = e.clientX - this.swipeStartX;
        const totalDy = e.clientY - this.swipeStartY;
        if (Math.hypot(totalDx, totalDy) > 28) {
          this.swipeHandled = true;
          if (Math.abs(totalDx) > Math.abs(totalDy)) {
            const dir = totalDx > 0 ? 1 : -1;
            this.rideSwipeSteer = dir;
            this.rideSwipeSteerTimer = 0.65;
            this.applyBranchSteerInput(dir);
          } else if (totalDy < 0) {
            this.rideJumpBuffer = 0.14;
          } else {
            this.triggerRideDuck();
          }
        }
      }

      // During a ride, touch swipes are gameplay input (steer, jump, duck), never camera input.
      // Keep suppressing camera rotation after the swipe is classified so the tail of a long
      // vertical gesture cannot tilt the view after jump/duck has already fired.
      if (e.pointerType === 'touch' && this.expedition.state === 'riding') return;

      this.thirdPersonCamera.handlePointerMove(dx, dy);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.lookPointerId = null;
      this.thirdPersonCamera.setPointerActive(false);

      // Click / Tap in Build or Farm Mode without dragging
      if (this.pointerMovedDist < 9 && !this.ui.isPanelOpen()) {
        updateNdc(e.clientX, e.clientY);
        if (this.expedition.state === 'build') {
          if (!this.movingBuildingId) {
            const pickedId = this.village.pickPlacedBuilding(this.raycaster);
            if (pickedId) {
              this.ui.setSelectedOwnedBuilding(pickedId);
              this.audio.playLand();
              return;
            }
          }
          if (this.raycaster.ray.intersectPlane(this.buildPlane, this.planeHit)) {
            const catalogId = this.movingBuildingId
              ? (this.expedition.account.buildings.find((b) => b.id === this.movingBuildingId)?.catalogId ?? this.ui.getSelectedCatalogId())
              : this.ui.getSelectedCatalogId();
            const def = getBuildingDefinition(catalogId);
            const canAfford = this.movingBuildingId
              ? true
              : Boolean(def && this.expedition.canAfford(def.goldCost, def.diamondCost));
            this.village.updatePreviewAt(
              this.planeHit.x,
              this.planeHit.z,
              (x, z) => this.environment.getGroundHeight(x, z),
              canAfford,
              this.movingBuildingId ?? undefined,
            );
            this.confirmBuildPlacement();
          }
        } else if (this.expedition.state === 'farm' || this.expedition.state === 'home') {
          const plotId = this.village.pickFarmPlot(this.raycaster);
          if (plotId !== null) {
            this.handleFarmPlotAction(plotId);
          }
        }
      }
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    const btnInteract = document.getElementById('btn-interact');
    if (btnInteract) {
      btnInteract.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.audio.unlock();
        this.input.interact = true;
        this.interactQueued = true;
      });
      btnInteract.addEventListener('touchend', () => {
        this.input.interact = false;
      });
      btnInteract.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.audio.unlock();
        this.input.interact = true;
        this.interactQueued = true;
      });
      btnInteract.addEventListener('mouseup', () => {
        this.input.interact = false;
      });
    }

    const joystick = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    if (joystick && knob) {
      const update = (x: number, y: number) => {
        const rect = joystick.getBoundingClientRect();
        let dx = (x - (rect.left + rect.width / 2)) / (rect.width / 2);
        let dy = (y - (rect.top + rect.height / 2)) / (rect.height / 2);
        const length = Math.hypot(dx, dy);
        if (length > 1) {
          dx /= length;
          dy /= length;
        }
        this.joystickDelta.set(dx, -dy);
        knob.style.transform = `translate(calc(-50% + ${dx * 38}px), calc(-50% + ${dy * 38}px))`;
      };
      const point = (event: TouchEvent | MouseEvent) => {
        const touch = (event as TouchEvent).touches?.[0];
        const mouse = event as MouseEvent;
        return touch ? { x: touch.clientX, y: touch.clientY } : { x: mouse.clientX, y: mouse.clientY };
      };
      const start = (event: TouchEvent | MouseEvent) => {
        event.preventDefault();
        this.audio.unlock();
        this.joystickActive = true;
        const p = point(event);
        update(p.x, p.y);
      };
      const move = (event: TouchEvent | MouseEvent) => {
        if (!this.joystickActive) return;
        event.preventDefault();
        const p = point(event);
        update(p.x, p.y);
      };
      const end = () => {
        this.joystickActive = false;
        this.joystickDelta.set(0, 0);
        knob.style.transform = 'translate(-50%, -50%)';
      };
      joystick.addEventListener('touchstart', start, { passive: false });
      joystick.addEventListener('touchmove', move, { passive: false });
      joystick.addEventListener('touchend', end);
      joystick.addEventListener('touchcancel', end);
      joystick.addEventListener('mousedown', start);
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', end);
    }
  }

  private setupResize(): void {
    window.addEventListener('resize', () => {
      const width = this.container.clientWidth || window.innerWidth;
      const height = this.container.clientHeight || window.innerHeight;
      const pr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.qualityPreset.pixelRatioCap);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(pr);
      this.postfx?.resize(width, height, pr);
      this.thirdPersonCamera.resize(width / height);
    });
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number } {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    _projVec.copy(worldPos).project(this.camera);
    return {
      x: THREE.MathUtils.clamp((_projVec.x * 0.5 + 0.5) * width, 64, width - 64),
      y: THREE.MathUtils.clamp((-_projVec.y * 0.5 + 0.5) * height - 18, 76, height - 90),
    };
  }

  private update(dt: number): void {
    const isPaused = this.expedition.state === 'paused';
    const simDt = isPaused ? 0 : dt;
    this.elapsedTime += simDt;
    this.windTimeUniform.value = this.elapsedTime;
    this.farmRefreshClock += simDt;
    if (this.farmRefreshClock >= 30) { this.farmRefreshClock = 0; void this.refreshStoryFarm(); }

    this.environment.update(simDt);
    this.village.update(
      simDt,
      Date.now(),
      this.expedition.account.farmPlots,
      this.expedition.account.farmUpgrades.fertilizerLevel,
      this.expedition.getWatermillCount(),
    );
    const rideTelemetry = this.updateExpedition(dt);
    this.ui.updateFloatingTexts(dt);
    this.ui.updateFernSpeech(dt);

    const inCutscene = this.expedition.state === 'cutscene' && this.cutsceneRunner.isActive();
    if (inCutscene) {
      this.cutsceneRunner.update(dt);
    }

    const canWalk = false;
    const movingAllowed = canWalk && !this.ui.isPanelOpen();

    let rawX = 0;
    let rawZ = 0;
    if (movingAllowed) {
      rawX = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0) + this.joystickDelta.x;
      rawZ = (this.input.forward ? 1 : 0) - (this.input.backward ? 1 : 0) + this.joystickDelta.y;
    }

    const inputLen = Math.hypot(rawX, rawZ);
    const hasInput = inputLen > 0.05;
    const maxSpeed = this.input.run ? RUN_MOVE_SPEED : WALK_MOVE_SPEED;
    this.character.speed = maxSpeed;

    let targetVelX = 0;
    let targetVelZ = 0;
    if (hasInput) {
      const scale = Math.min(1, inputLen) / inputLen;
      const nx = rawX * scale;
      const nz = rawZ * scale;

      this.thirdPersonCamera.getMoveBasis(_camFwd, _camRight);
      _moveDir.set(0, 0, 0).addScaledVector(_camFwd, nz).addScaledVector(_camRight, nx);
      if (_moveDir.lengthSq() > 0.0001) {
        _moveDir.normalize();
      }

      targetVelX = _moveDir.x * maxSpeed;
      targetVelZ = _moveDir.z * maxSpeed;

      const targetRot = Math.atan2(-_moveDir.x, -_moveDir.z);
      this.character.group.rotation.y += wrapAngleDiff(targetRot, this.character.group.rotation.y) * (1 - Math.exp(-12 * dt));
      this.character.setFacing(_moveDir);
      this.faceTargetYaw = null;
    } else if (this.faceTargetYaw !== null && this.faceTargetTimer > 0) {
      this.faceTargetTimer -= dt;
      this.character.group.rotation.y +=
        wrapAngleDiff(this.faceTargetYaw, this.character.group.rotation.y) * (1 - Math.exp(-14 * dt));
    }

    const accelLambda = this.grounded ? 14 : 6;
    this.velX = THREE.MathUtils.damp(this.velX, targetVelX, accelLambda, dt);
    this.velZ = THREE.MathUtils.damp(this.velZ, targetVelZ, accelLambda, dt);

    const actualSpeed = Math.hypot(this.velX, this.velZ);
    if (canWalk && actualSpeed > 0.05) {
      this.moveFreely(this.velX * dt, this.velZ * dt);
    }

    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }
    if (movingAllowed && this.jumpBufferTimer > 0 && this.grounded) {
      this.verticalVelocity = 7.2;
      this.grounded = false;
      this.jumpBufferTimer = 0;
      this.audio.playJump();
    }

    const groundAtPos = this.environment.getGroundHeight(this.character.group.position.x, this.character.group.position.z);
    const floorY = 1 + groundAtPos;

    if (!this.grounded && canWalk) {
      this.verticalVelocity -= 20 * dt;
      this.character.group.position.y += this.verticalVelocity * dt;
      if (this.character.group.position.y <= floorY) {
        this.character.group.position.y = floorY;
        this.verticalVelocity = 0;
        this.grounded = true;
        this.audio.playLand();
      }
    } else if (this.grounded && canWalk) {
      const deltaY = floorY - this.character.group.position.y;
      if (deltaY < -0.65) {
        this.grounded = false;
        this.verticalVelocity = 0;
      } else if (Math.abs(deltaY) <= 1.1) {
        this.character.group.position.y = THREE.MathUtils.damp(this.character.group.position.y, floorY, 20, dt);
      }
    }

    const altitude = Math.max(0, this.character.group.position.y - floorY);

    if (!isPaused && !inCutscene) {
      this.character.update(dt, {
        moveSpeed: canWalk ? actualSpeed : 0,
        grounded: this.grounded,
        verticalVelocity: this.verticalVelocity,
        altitude,
        rideSpeed: rideTelemetry.speed,
        rideTurn: rideTelemetry.turn,
        ridePitch: rideTelemetry.pitch,
        rideLateral: this.rideLateral,
        rideDuck: this.rideDuck,
        rideJumpHeight: this.rideJumpHeight,
        rideJumpVel: this.rideJumpVel,
        reachSide: this.reachSide,
        reachLift: this.reachLift,
        rideLookYaw: this.rideLookYaw,
        boostFactor: this.expedition.runStats.boostActive ? 1 : 0,
      });
    }

    if (this.interactCooldown > 0) this.interactCooldown -= dt;

    const interactRequested = this.interactQueued;
    this.interactQueued = false;
    if (interactRequested && this.interactCooldown <= 0 && !this.ui.isPanelOpen() && canWalk) {
      const hovered = this.interaction.getHoveredId();
      if (hovered) {
        this.interactCooldown = INTERACT_KEY_COOLDOWN;
        const interactable = this.interaction.getInteractable(hovered)!;

        const targetPos = interactable.getWorldPosition();
        _lookDir.subVectors(targetPos, this.character.group.position).setY(0);
        if (_lookDir.lengthSq() > 0.01) {
          _lookDir.normalize();
          this.faceTargetYaw = Math.atan2(-_lookDir.x, -_lookDir.z);
          this.faceTargetTimer = 0.65;
          this.character.setFacing(_lookDir);
        }

        if (interactable.data.type === 'cart') {
          this.openStoryLevelCard();
        } else {
          this.character.triggerInteract();
          const panelType = this.mapInteractableToPanel(interactable.data.type);
          if (panelType) {
            this.ui.openPanel(panelType);
          }
        }
      }
    }

    this.scene.updateMatrixWorld(true);
    this.interaction.update(new THREE.Vector3(1e5, 1e5, 1e5));

    const hovered = this.interaction.getHoveredId();
    if (hovered && !this.ui.isPanelOpen() && this.expedition.state === 'home') {
      const interactable = this.interaction.getInteractable(hovered)!;
      this.ui.setInteractPrompt(true, interactable.data.prompt);
    } else {
      this.ui.setInteractPrompt(false);
    }

    const inRide =
      this.expedition.state === 'riding' ||
      this.expedition.state === 'paused' ||
      this.expedition.state === 'crashing';

    const branchInfo = this.getBranchUiState();
    const storyGateDist =
      this.expedition.runMode === 'story'
        ? getStoryLevelSpec(this.expedition.activeStoryLevel).gateDistanceMeters
        : 0;
    this.ui.updateRideHud(
      this.expedition.runStats,
      this.expedition.comboMultiplier,
      resolveRideBiomeTag(this.currentBiome, this.currentMacroBiome),
      this.wasInWater,
      this.currentRideSpeed,
      this.expedition.account.totalGold,
      this.expedition.account.totalDiamonds,
      inRide,
      branchInfo,
      dt,
      this.expedition.runMode,
      storyGateDist,
    );

    if (!isPaused && !inCutscene) {
      this.thirdPersonCamera.update(dt);
    }

    if (inRide) {
      _focusPos.copy(this.environment.cartGroup.position);
      this.environment.cartGroup.getWorldDirection(_backwardDir).multiplyScalar(-1);
    } else {
      _focusPos.copy(this.character.group.position);
      _backwardDir.set(0, 0, 1);
    }
    this.updateShadowRig(_focusPos);
    const tunnelFactor = inRide && this.wasInTunnel ? 1 : 0;
    this.updateDynamicLights(dt, _focusPos, tunnelFactor, inRide);

    this.environment.getLocoStackWorldPos(_stackWorld);
    this.environment.getCartRearWorldPos(_cartRearWorld);
    const particleBiome: AtmosphereBiomeKey = inRide
      ? (this.currentBiome === 'canyon'
          ? 'canyon'
          : terrainBiomeToAtmosphereKey(this.currentMacroBiome))
      : 'meadow';
    this.atmosphereParticles.update({
      dt: simDt,
      biome: particleBiome,
      inTunnel: inRide && this.wasInTunnel,
      inWater: inRide && this.wasInWater,
      riding: this.expedition.state === 'riding',
      boosting: this.expedition.runStats.boostActive,
      rideSpeed: this.currentRideSpeed,
      focusPos: _focusPos,
      stackWorldPos: _stackWorld,
      cartRearWorldPos: _cartRearWorld,
      backwardDir: _backwardDir,
    });
  }

  private getBranchUiState(): { visible: boolean; selectedSide: -1 | 1; leftLabel: string; rightLabel: string } {
    for (const chunk of this.endlessTrack.chunks) {
      if (!chunk.isBranch) continue;
      if (this.rideDistance >= chunk.startDist - 42 && this.rideDistance <= chunk.endDist - 6) {
        return {
          visible: true,
          selectedSide: this.activeBranchSide < 0 ? -1 : 1,
          leftLabel: chunk.branchLeftLabel ?? 'Crystal Risk',
          rightLabel: chunk.branchRightLabel ?? 'Emerald Safe',
        };
      }
    }
    return { visible: false, selectedSide: 1, leftLabel: '', rightLabel: '' };
  }

  private updateAtmosphere(
    dt: number,
    bridgeFactor: number,
    tunnelFactor: number,
    waterFactor: number,
  ): void {
    const inRideState =
      this.expedition.state === 'riding' ||
      this.expedition.state === 'paused' ||
      this.expedition.state === 'crashing';
    const seedNum = this.endlessTrack.getSeedNum();
    const weights = inRideState
      ? this.expedition.runMode === 'story'
        ? this.buildForcedBiomeWeights(getStoryLevelSpec(this.expedition.activeStoryLevel).terrainBiome)
        : evaluateBiomeWeightsAtDistance(this.rideDistance, seedNum)
      : evaluateBiomeWeightsAtDistance(0, seedNum);
    this.currentBiomeWeights = weights;
    this.currentMacroBiome = weights.dominant;

    dampAtmosphereWeighted(
      this.atmosphereState,
      weights,
      inRideState ? bridgeFactor : 0,
      inRideState ? tunnelFactor : 0,
      inRideState ? waterFactor : 0,
      dt,
    );

    if (inRideState) {
      this.atmosphereState = applyRideVisibilityFloor(this.atmosphereState);
      this.endlessTrack.setHazardContrastFog(this.atmosphereState.fogColor);
      this.renderer.toneMappingExposure = Math.max(
        this.renderer.toneMappingExposure,
        RIDE_VISIBILITY_FLOOR.minToneMappingExposure,
      );
    } else {
      this.renderer.toneMappingExposure = 1.08;
    }

    this.ambientLight.color.copy(this.atmosphereState.hemiSky);
    this.ambientLight.groundColor.copy(this.atmosphereState.hemiGround);
    this.ambientLight.intensity = this.atmosphereState.hemiIntensity;

    this.dirLight.color.copy(this.atmosphereState.sunColor);
    this.dirLight.intensity = this.atmosphereState.sunIntensity;

    this.fog.color.copy(this.atmosphereState.fogColor);
    this.fog.density = this.atmosphereState.fogDensity;

    this.character.setLampBoost(THREE.MathUtils.lerp(0.45, 2.35, tunnelFactor));
    this.skyAtmosphere.update(this.elapsedTime, this.camera.position, this.atmosphereState, this.scene);

    const targetBlur = this.expedition.runStats.boostActive ? 1.0 : 0.0;
    this.boostBlurAmount = THREE.MathUtils.damp(this.boostBlurAmount, targetBlur, 10, dt);
    this.postfx.update(this.elapsedTime, this.atmosphereState, this.boostBlurAmount);

    const inTunnelNow = tunnelFactor > 0.45;
    if (inTunnelNow !== this.wasInTunnel) {
      this.wasInTunnel = inTunnelNow;
      this.audio.playTunnelTransition(inTunnelNow);
    }
  }

  private updateExpedition(dt: number): { speed: number; turn: number; pitch: number } {
    if (this.expedition.state === 'paused') {
      this.audio.updateRoll(dt, 0, false, false, false, { active: false, biome: 'paused' });
      return { speed: 0, turn: 0, pitch: 0 };
    }

    if (this.expedition.state === 'crashing') {
      this.crashTimer -= dt;
      this.currentRideSpeed = THREE.MathUtils.damp(this.currentRideSpeed, 0, 5.2, dt);
      const stepMeters = this.currentRideSpeed * dt;
      this.rideDistance += stepMeters;
      const sample = this.endlessTrack.sampleAtDistance(this.rideDistance, this.activeBranchSide);
      const loco = this.endlessTrack.sampleAtDistance(this.rideDistance + 4.35, this.activeBranchSide);
      const tilt = (1 - Math.max(0, this.crashTimer)) * 0.42 * this.crashDir;
      this.environment.updateTrainKinematics({
        dt,
        distanceDelta: stepMeters,
        rideSpeed: this.currentRideSpeed,
        boosting: false,
        inWater: sample.isWater,
        turnRate: 0,
        pitch: sample.tangent.y,
      });
      this.environment.placeTrainTransform(
        sample.pos,
        sample.tangent,
        sample.right,
        loco.pos,
        loco.tangent,
        loco.right,
        this.rideLateral * 0.44,
        this.rideJumpHeight * 0.25,
        tilt,
        false,
        tilt,
      );
      this.endlessTrack.update(
        dt,
        this.rideDistance,
        false,
        0,
        0,
        0,
        0,
        _magnetTarget,
        1,
        false,
        () => {},
        () => {},
        () => {},
        () => {},
        () => {},
        this.currentRideSpeed,
      );
      const forcedBiome =
        this.expedition.runMode === 'story'
          ? getStoryLevelSpec(this.expedition.activeStoryLevel).terrainBiome
          : undefined;
      this.terrainCorridor.syncChunks(this.endlessTrack.chunks, this.endlessTrack.getSeedNum(), this.rideDistance, forcedBiome);
      this.updateAtmosphere(
        dt,
        sample.biome === 'bridge' ? 1 : 0,
        sample.isTunnel ? 1 : 0,
        sample.isWater ? 1 : 0,
      );
      if (this.crashTimer <= 0) {
        if (this.expedition.runMode === 'story') {
          this.respawnStoryAtCheckpoint();
        } else {
          const summary = this.expedition.finalizeCollisionToResults();
          this.showResultsScreen(summary);
        }
      }
      return { speed: 0, turn: 0, pitch: 0 };
    }

    if (this.expedition.state === 'cutscene') {
      const cutsceneBiome =
        this.cutsceneRunner.getKind() === 'gate'
          ? getStoryLevelSpec(this.expedition.activeStoryLevel).terrainBiome
          : 'meadow';
      this.currentMacroBiome = cutsceneBiome;
      this.currentBiomeWeights = this.buildForcedBiomeWeights(cutsceneBiome);
      this.updateAtmosphere(dt, 0, 0, 0);
      this.audio.updateRoll(dt, 0, false, false, false, { active: false, biome: 'home' });
      return { speed: 0, turn: 0, pitch: 0 };
    }

    if (this.expedition.state !== 'riding') {
      this.updateAtmosphere(dt, 0, 0, 0);
      this.currentRideSpeed = 0;
      this.wasBoosting = false;
      this.rideLandingImpulse = 0;
      document.body.classList.remove('boosting');
      this.audio.updateRoll(dt, 0, false, false, false, { active: false, biome: 'home' });
      this.environment.updateTrainKinematics({
        dt,
        distanceDelta: 0,
        rideSpeed: 0,
        boosting: false,
        inWater: false,
        turnRate: 0,
        pitch: 0,
      });
      return { speed: 0, turn: 0, pitch: 0 };
    }

    // Brief 3-2-1 countdown when resuming Story Mode at a checkpoint
    if (this.storyCountdownTimer > 0) {
      this.storyCountdownTimer = Math.max(0, this.storyCountdownTimer - dt);
      const step = Math.max(1, Math.ceil(this.storyCountdownTimer / 0.7));
      if (this.storyCountdownTimer > 0 && step !== this.storyCountdownStep) {
        this.storyCountdownStep = step;
        this.audio.playCountdownBeep(false);
        this.ui.setStoryCountdown(String(step));
      }
      const sampleIdle = this.endlessTrack.sampleAtDistance(this.rideDistance, 0);
      const locoIdle = this.endlessTrack.sampleAtDistance(this.rideDistance + 4.35, 0);
      this.environment.placeTrainTransform(
        sampleIdle.pos,
        sampleIdle.tangent,
        sampleIdle.right,
        locoIdle.pos,
        locoIdle.tangent,
        locoIdle.right,
        0,
        0,
        0,
        false,
        0,
      );
      this.endlessTrack.update(
        dt,
        this.rideDistance,
        false,
        0,
        0,
        0,
        0,
        _magnetTarget,
        1,
        false,
        () => {},
        () => {},
        () => {},
        () => {},
        () => {},
        0,
      );
      const forcedBiome =
        this.expedition.runMode === 'story'
          ? getStoryLevelSpec(this.expedition.activeStoryLevel).terrainBiome
          : undefined;
      this.terrainCorridor.syncChunks(this.endlessTrack.chunks, this.endlessTrack.getSeedNum(), this.rideDistance, forcedBiome);
      this.updateAtmosphere(
        dt,
        sampleIdle.biome === 'bridge' ? 1 : 0,
        sampleIdle.isTunnel ? 1 : 0,
        sampleIdle.isWater ? 1 : 0,
      );
      if (this.storyCountdownTimer <= 0) {
        this.storyCountdownStep = 0;
        this.audio.playCountdownBeep(true);
        this.audio.playBoost();
        this.ui.setStoryCountdown('GO!');
        this.storyGoBannerTimer = 0.55;
      }
      return { speed: 0, turn: 0, pitch: 0 };
    }

    if (this.storyGoBannerTimer > 0) {
      this.storyGoBannerTimer = Math.max(0, this.storyGoBannerTimer - dt);
      if (this.storyGoBannerTimer === 0) {
        this.ui.setStoryCountdown(null);
      }
    }

    // 1. Sample current track frame & manage branch fork selection
    const preSample = this.endlessTrack.sampleAtDistance(this.rideDistance, this.activeBranchSide);
    if (preSample.isBranch) {
      if (this.activeBranchSide === 0) {
        this.activeBranchSide = 1;
      }
      if (preSample.branchProgress > 0.26) {
        this.branchLocked = true;
      }
    } else {
      this.branchLocked = false;
    }

    // 2. Lateral steer input
    if (this.rideSwipeSteerTimer > 0) {
      this.rideSwipeSteerTimer = Math.max(0, this.rideSwipeSteerTimer - dt);
      if (this.rideSwipeSteerTimer === 0) this.rideSwipeSteer = 0;
    }
    const steerAxis = THREE.MathUtils.clamp(
      ((this.input.right || this.touchRideInput.right) ? 1 : 0) -
        ((this.input.left || this.touchRideInput.left) ? 1 : 0) +
        this.rideSwipeSteer,
      -1,
      1,
    );
    const targetLateral = steerAxis * 1.05;
    this.rideLateral = THREE.MathUtils.damp(this.rideLateral, targetLateral, 12, dt);

    // 3. Duck & Jump Physics
    if (this.rideDuckLatch > 0) this.rideDuckLatch = Math.max(0, this.rideDuckLatch - dt);
    const wantsDuck = this.input.backward || this.touchRideInput.duck || this.rideDuckLatch > 0;
    this.rideDuck = THREE.MathUtils.damp(this.rideDuck, wantsDuck ? 1 : 0, 18, dt);

    if (this.rideJumpBuffer > 0) this.rideJumpBuffer = Math.max(0, this.rideJumpBuffer - dt);
    if (this.rideJumpBuffer > 0 && this.rideJumpHeight <= 0.04) {
      this.rideJumpVel = 9.6;
      this.rideJumpBuffer = 0;
      this.rideDuckLatch = 0;
      this.character.triggerJump();
      this.audio.playJump();
    }

    if (this.rideJumpHeight > 0 || this.rideJumpVel > 0) {
      this.rideJumpVel -= 26 * dt;
      this.rideJumpHeight += this.rideJumpVel * dt;
      if (this.rideJumpHeight <= 0) {
        this.rideJumpHeight = 0;
        const impact = Math.abs(this.rideJumpVel);
        this.rideJumpVel = 0;
        this.rideLandingImpulse = impact;
        this.character.triggerLanding(8);
        this.thirdPersonCamera.addShake(0.14);
        if (preSample.isWater) {
          this.audio.playWaterSplash(false);
          this.endlessTrack.spawnWaterSplash(preSample.pos, preSample.tangent.clone().multiplyScalar(-1), false);
        } else {
          this.audio.playLand();
        }
      }
    }

    // 4. Boost & Distance-Scaled Speed Regulation (per SpeedProfile)
    const wantsBoost = this.input.run || this.touchRideInput.boost;
    const boosting = this.expedition.updateRideTimers(dt, wantsBoost);
    if (boosting && !this.wasBoosting) {
      this.audio.playBoost();
      this.thirdPersonCamera.addShake(0.22);
    }
    this.wasBoosting = boosting;
    document.body.classList.toggle('boosting', boosting);

    const targetSpeed = computeRideTargetSpeed({
      profileId: this.expedition.runMode === 'story' ? 'story' : this.expedition.account.settings.dailySpeedProfile,
      storyLevel: this.expedition.activeStoryLevel,
      distanceMeters: this.rideDistance,
      boosting,
      cartLevel: this.expedition.account.upgrades.cartLevel,
      waterBoatLevel: this.expedition.account.upgrades.waterBoatLevel,
      isWater: preSample.isWater,
      slopeY: preSample.slopeY,
    });

    this.currentRideSpeed = THREE.MathUtils.damp(this.currentRideSpeed, targetSpeed, 5.2, dt);

    // 5. Advance along endless procedural railway
    _prevTangent.copy(preSample.tangent);
    const stepMeters = this.currentRideSpeed * dt;
    this.rideDistance += stepMeters;
    this.expedition.advanceDistance(stepMeters);
    this.setWorldMode(this.rideDistance > 65 ? 'deep' : 'launching');

    const sample = this.endlessTrack.sampleAtDistance(this.rideDistance, this.activeBranchSide);
    const locoSample = this.endlessTrack.sampleAtDistance(this.rideDistance + 4.35, this.activeBranchSide);
    this.currentBiome = sample.biome;
    this.character.setFacing(sample.tangent);

    // Clear branch choice smoothly once past the fork chunk
    if (!sample.isBranch && this.activeBranchSide !== 0) {
      this.activeBranchSide = 0;
    }

    // Water Boat / Flume Transitions
    if (sample.isWater && !this.wasInWater) {
      this.wasInWater = true;
      this.environment.setWaterBoatMode(true);
      this.audio.playWaterSplash(true);
      this.endlessTrack.spawnWaterSplash(sample.pos, sample.tangent.clone().multiplyScalar(-1), true);
      const screen = this.projectToScreen(sample.pos);
      this.ui.spawnFloatingText(screen.x, screen.y - 22, 'HYDRO PONTOONS DEPLOYED!', '#67e8f9');
    } else if (!sample.isWater && this.wasInWater) {
      this.wasInWater = false;
      this.environment.setWaterBoatMode(false);
    }

    this.updateAtmosphere(
      dt,
      sample.biome === 'bridge' ? 1 : 0,
      sample.isTunnel ? 1 : 0,
      sample.isWater ? 1 : 0,
    );

    const prevYaw = Math.atan2(_prevTangent.x, _prevTangent.z);
    const currYaw = Math.atan2(sample.tangent.x, sample.tangent.z);
    const turnRate = dt > 0 ? THREE.MathUtils.clamp(wrapAngleDiff(currYaw, prevYaw) / dt, -1.2, 1.2) : 0;
    const pitch = THREE.MathUtils.clamp(sample.tangent.y, -0.5, 0.5);

    const targetBank = THREE.MathUtils.clamp(-turnRate * 0.22 - this.rideLateral * 0.16, -0.34, 0.34);
    this.rideBank = THREE.MathUtils.damp(this.rideBank, targetBank, 12, dt);

    const cartSlide = this.rideLateral * 0.44;
    const minerLocalLateral = -(this.rideLateral * 0.14);
    const cartPop = this.rideJumpHeight * 0.32;
    this.environment.updateTrainKinematics({
      dt,
      distanceDelta: stepMeters,
      rideSpeed: this.currentRideSpeed,
      boosting,
      inWater: sample.isWater,
      turnRate,
      pitch,
      landingImpulse: this.rideLandingImpulse,
    });
    this.rideLandingImpulse = 0;

    this.environment.placeTrainTransform(
      sample.pos,
      sample.tangent,
      sample.right,
      locoSample.pos,
      locoSample.tangent,
      locoSample.right,
      cartSlide,
      cartPop,
      this.rideBank,
      boosting,
      0,
    );

    this.character.group.position.set(minerLocalLateral, 1.78 + this.rideJumpHeight * 0.72, -0.14);

    _magnetTarget
      .copy(sample.pos)
      .addScaledVector(sample.right, this.rideLateral)
      .setY(sample.pos.y + 1.38 + this.rideJumpHeight);

    const speedNorm = THREE.MathUtils.clamp(this.currentRideSpeed / 42, 0, 1);
    this.audio.updateRoll(dt, speedNorm, sample.isTunnel, this.rideJumpHeight > 0.12, sample.isWater, {
      active: true,
      distanceDelta: stepMeters,
      turnRate,
      biome: this.currentMacroBiome,
      boosting,
      slopeY: pitch,
    });
    this.thirdPersonCamera.setFovOffset((boosting ? 11 : 0) + speedNorm * 4 + (sample.isWater ? 3 : 0));
    if (boosting) {
      this.thirdPersonCamera.addShake(0.03 * dt * 20);
    }

    // Rail sparks on dry track, wake spray in water flumes
    if (sample.isWater) {
      this.splashTimer -= dt;
      if (this.splashTimer <= 0 && this.rideJumpHeight < 0.25) {
        this.splashTimer = 0.075;
        _sparkDir.copy(sample.tangent).multiplyScalar(-1);
        const wakePos = sample.pos.clone().addScaledVector(sample.right, cartSlide);
        wakePos.y += 0.18;
        this.endlessTrack.spawnWaterSplash(wakePos, _sparkDir, false);
      }
    } else {
      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0 && this.rideJumpHeight < 0.08 && this.currentRideSpeed > 15) {
        this.sparkTimer = boosting ? 0.045 : 0.14;
        _sparkDir.copy(sample.tangent).multiplyScalar(-1);
        const sparkPos = sample.pos.clone().addScaledVector(sample.right, cartSlide);
        sparkPos.y += 0.12;
        this.endlessTrack.spawnWheelSparks(sparkPos, _sparkDir, boosting);
      }
    }

    // 6. Update procedural chunks, collectibles, obstacles & hazards
    const approach = this.endlessTrack.update(
      dt,
      this.rideDistance,
      true,
      this.rideLateral,
      this.rideJumpHeight,
      this.rideDuck,
      this.activeBranchSide,
      _magnetTarget,
      this.expedition.account.upgrades.magnetLevel,
      boosting,
      (ev) => {
        const res = this.expedition.collectRideItem(ev.kind, ev.inWater);
        const screen = this.projectToScreen(ev.worldPos);
        if (ev.kind === 'gold') {
          this.audio.playGoldPickup(this.expedition.runStats.combo);
          this.ui.spawnFloatingText(screen.x, screen.y, `+${res.goldDelta} Gold`, '#fde047');
        } else if (ev.kind === 'diamond') {
          this.audio.playDiamondPickup();
          this.character.triggerCelebrate();
          this.ui.spawnFloatingText(screen.x, screen.y, '+1 Diamond!', '#67e8f9');
        } else if (ev.kind === 'shard') {
          this.audio.playShardPickup();
          this.character.triggerCelebrate();
          this.ui.spawnFloatingText(screen.x, screen.y, '+1 Crystal Shard!', '#6ee7b7');
        } else {
          this.audio.playTreasurePickup();
          this.character.triggerCelebrate();
          this.ui.spawnFloatingText(screen.x, screen.y, 'TREASURE! +1 ◆', '#fbbf24');
        }
        if (res.milestone) {
          this.audio.playComboMilestone();
          this.ui.spawnFloatingText(screen.x, Math.max(74, screen.y - 28), `x${res.multiplier} COMBO!`, '#fb923c');
        }
      },
      (optional) => {
        this.expedition.registerMiss(optional);
      },
      (hazardEv) => {
        if (this.expedition.beginCrash(hazardEv.failReason)) {
          this.triggerCrashSequence(hazardEv);
        }
      },
      (nearPos) => {
        const bonus = this.expedition.registerNearMiss();
        this.audio.playNearMiss();
        const screen = this.projectToScreen(nearPos);
        this.ui.spawnFloatingText(screen.x, screen.y, `NICE DODGE +${bonus}`, '#38bdf8');
      },
      () => {
        this.expedition.registerWaterSectionCleared();
      },
      this.currentRideSpeed,
      {
        onTelegraph: (action) => {
          this.audio.playTelegraphTick(action);
        },
        onTelegraphHud: (hud) => {
          if (!hud) {
            this.ui.setHazardPrompt(null);
            return;
          }
          const clears = this.expedition.account.tutorialClears[hud.action] ?? 0;
          this.ui.setHazardPrompt(clears < 3 ? hud : null);
        },
        onHazardCleared: (ev) => {
          this.expedition.recordHazardClear(ev.action);
          this.audio.playHazardClear(ev.action);
          this.ui.triggerHazardClearRing(ev.cssColor);
        },
        onStoryKeyCollected: (ev) => {
          const collectedRes = this.expedition.collectStoryKey(ev.keyIndex, ev.worldDist);
          if (collectedRes.isNew) {
            this.audio.playStoryKeyPickup();
            this.character.triggerCelebrate();
            this.ui.flashStoryKeySlot(ev.keyIndex);
            const screen = this.projectToScreen(ev.worldPos);
            this.ui.spawnFloatingText(
              screen.x,
              screen.y,
              `KEY ${collectedRes.totalCollected}/${collectedRes.totalRequired}! CHECKPOINT`,
              '#fde047',
            );
            this.ui.showFernSpeech(
              getKeyPickupLine(collectedRes.totalCollected, collectedRes.totalRequired),
              3.0,
            );
            this.refreshStoryKeyHud(this.expedition.activeStoryLevel);
          }
        },
        onStoryGateReached: () => {
          this.handleStoryGateReached();
        },
      },
    );
    const forcedBiome =
      this.expedition.runMode === 'story'
        ? getStoryLevelSpec(this.expedition.activeStoryLevel).terrainBiome
        : undefined;
    this.terrainCorridor.syncChunks(this.endlessTrack.chunks, this.endlessTrack.getSeedNum(), this.rideDistance, forcedBiome);

    if (approach && approach.distance < 9.5) {
      const targetReachSide = THREE.MathUtils.clamp(approach.relativeSide * 1.15, -1, 1);
      const targetReachLift = THREE.MathUtils.clamp((approach.heightOffset - 1.35) / 1.1, 0, 1);
      const targetLook = THREE.MathUtils.clamp(approach.relativeSide * 0.45, -0.5, 0.5);
      this.reachSide = THREE.MathUtils.damp(this.reachSide, targetReachSide, 16, dt);
      this.reachLift = THREE.MathUtils.damp(this.reachLift, targetReachLift, 16, dt);
      this.rideLookYaw = THREE.MathUtils.damp(this.rideLookYaw, targetLook, 12, dt);
    } else {
      this.reachSide = THREE.MathUtils.damp(this.reachSide, 0, 12, dt);
      this.reachLift = THREE.MathUtils.damp(this.reachLift, 0, 12, dt);
      this.rideLookYaw = THREE.MathUtils.damp(this.rideLookYaw, 0, 10, dt);
    }

    this.hudClock += dt;
    if (this.hudClock >= 0.25) {
      this.hudClock = 0;
      if (this.expedition.runMode === 'story') {
        const spec = getStoryLevelSpec(this.expedition.activeStoryLevel);
        this.ui.setLocation(`Story Lv ${spec.level} · ${spec.name} · ${Math.floor(this.rideDistance)} m`);
        this.refreshStoryKeyHud(spec.level);
      } else {
        this.ui.setLocation(`${resolveRideBiomeTag(this.currentBiome, this.currentMacroBiome)} · ${Math.floor(this.rideDistance)} m`);
      }
    }

    return { speed: this.currentRideSpeed, turn: turnRate, pitch };
  }

  private mapInteractableToPanel(type: string): PanelType | null {
    switch (type) {
      case 'mission-board':
        return 'mission';
      case 'workshop':
        return 'workshop';
      case 'storage':
        return 'storage';
      default:
        return null;
    }
  }

  private moveFreely(dx: number, dz: number): void {
    const current = this.character.group.position;
    current.x = THREE.MathUtils.clamp(current.x + dx, -352, 352);
    current.z = THREE.MathUtils.clamp(current.z + dz, -352, 352);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private animate(): void {
    if (this.disposed) return;
    try {
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.1);
      this.update(dt);
      this.frameBudget.recordFrame(
        rawDt,
        !this.isSoftwareGl && !this.explicitQualityOverride && this.qualityTier !== 'low',
        () => this.stepDownQualityTier(),
      );
      this.environment.updateTrainLod(this.camera);
      this.character.updateLod(this.camera);
      this.renderer.info.reset();
      this.postfx.render();
      this.renderFrameCount++;
      this.lastRenderCalls = this.renderer.info.render.calls;
      this.lastRenderTriangles = this.renderer.info.render.triangles;
    } catch (err) {
      console.error('Render loop error:', err);
      this.showError(err instanceof Error ? err.message : String(err));
    }
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.animate());
    } else {
      this.frameId = requestAnimationFrame(() => this.animate());
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.audio.dispose();
    this.terrainCorridor.dispose();
    this.endlessTrack.dispose();
    this.village.dispose();
    this.character.dispose();
    this.environment.dispose();
    this.cutsceneRunner?.dispose();
    this.fernRig?.dispose();
    this.baronRig?.dispose();
    this.prisonCageRig?.dispose();
    this.ui.dispose();
    this.postfx?.dispose();
    this.atmosphereParticles?.dispose();
    this.skyAtmosphere?.dispose();
    this.textures?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

new Game3D();

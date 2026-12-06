import * as THREE from 'three';
import { RideCollectibleKind } from './expedition';

export type HazardKind = 'low-barrier' | 'overhead-beam' | 'lane-rock';

export interface CollectibleItem {
  id: number;
  kind: RideCollectibleKind;
  progress: number;
  laneOffset: number; // -1.0 (left) .. +1.0 (right) in metres
  heightOffset: number; // metres above track floor (~1.35 is cart chest height)
  optional: boolean; // optional side-branch items don't punish combo if skipped
  collected: boolean;
  missed: boolean;
  magnetized: boolean;
  magnetBlend: number;
  phase: number;
  mesh: THREE.Group;
  worldPos: THREE.Vector3;
}

export interface TrackHazard {
  id: number;
  kind: HazardKind;
  progress: number;
  laneOffset: number; // 0 for full-width low-barrier/overhead-beam, -0.95/0/+0.95 for lane-rock
  halfWidth: number;
  triggered: boolean;
  nearMissed: boolean;
  mesh: THREE.Group;
  worldPos: THREE.Vector3;
}

export interface CollectEvent {
  kind: RideCollectibleKind;
  worldPos: THREE.Vector3;
  laneOffset: number;
  heightOffset: number;
}

export interface ApproachHint {
  kind: RideCollectibleKind;
  relativeSide: number; // -1 left .. +1 right
  heightOffset: number;
  distance: number;
}

export interface HazardHitEvent {
  kind: HazardKind;
  worldPos: THREE.Vector3;
}

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
  gravity: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const _pos = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _right = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();

const MAX_PARTICLES = 180;
const STREAK_COUNT = 36;

export function getTrackFrame(
  route: THREE.CatmullRomCurve3,
  progress: number,
  outPos: THREE.Vector3,
  outFwd: THREE.Vector3,
  outRight: THREE.Vector3,
): void {
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  route.getPointAt(t, outPos);
  route.getTangentAt(t, outFwd).normalize();
  outRight.crossVectors(outFwd, UP);
  if (outRight.lengthSq() < 0.001) {
    outRight.set(1, 0, 0);
  } else {
    outRight.normalize();
  }
}

export class RideCollectibleSystem {
  public readonly group = new THREE.Group();
  public readonly items: CollectibleItem[] = [];
  public readonly hazards: TrackHazard[] = [];

  private readonly route: THREE.CatmullRomCurve3;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  // Shared collectible geometries & materials
  private readonly goldDiscGeo: THREE.CylinderGeometry;
  private readonly goldRimGeo: THREE.TorusGeometry;
  private readonly goldMat: THREE.MeshStandardMaterial;

  private readonly diamondCrownGeo: THREE.CylinderGeometry;
  private readonly diamondPavilionGeo: THREE.ConeGeometry;
  private readonly diamondCoreGeo: THREE.OctahedronGeometry;
  private readonly diamondMat: THREE.MeshStandardMaterial;
  private readonly diamondCoreMat: THREE.MeshStandardMaterial;

  private readonly shardBodyGeo: THREE.CylinderGeometry;
  private readonly shardTipGeo: THREE.ConeGeometry;
  private readonly shardRingGeo: THREE.TorusGeometry;
  private readonly shardMatEmerald: THREE.MeshStandardMaterial;
  private readonly shardMatAmber: THREE.MeshStandardMaterial;

  private readonly treasureOrbGeo: THREE.OctahedronGeometry;
  private readonly treasureHaloGeo: THREE.TorusGeometry;
  private readonly treasureMat: THREE.MeshStandardMaterial;
  private readonly treasureHaloMat: THREE.MeshStandardMaterial;

  // Pooled burst & spark particles
  private readonly particlePool: Particle[] = [];
  private readonly particleMesh: THREE.InstancedMesh;

  // Pooled boost speed-streak ribbons attached around route ahead
  private readonly streakMesh: THREE.InstancedMesh;
  private readonly streakOffsets: Array<{ x: number; y: number; z: number; speed: number }> = [];

  private elapsed = 0;

  constructor(route: THREE.CatmullRomCurve3) {
    this.route = route;

    // Gold Nugget / Medallion
    this.goldDiscGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 8);
    this.goldRimGeo = new THREE.TorusGeometry(0.22, 0.042, 6, 8);
    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xf8be38,
      emissive: 0xa45b05,
      emissiveIntensity: 0.55,
      metalness: 0.92,
      roughness: 0.16,
    });

    // Faceted Diamond
    this.diamondCrownGeo = new THREE.CylinderGeometry(0.18, 0.34, 0.17, 8);
    this.diamondPavilionGeo = new THREE.ConeGeometry(0.34, 0.44, 8);
    this.diamondCoreGeo = new THREE.OctahedronGeometry(0.16, 0);
    this.diamondMat = new THREE.MeshStandardMaterial({
      color: 0x62f2ff,
      emissive: 0x16b9ec,
      emissiveIntensity: 1.25,
      metalness: 0.28,
      roughness: 0.08,
      transparent: true,
      opacity: 0.94,
    });
    this.diamondCoreMat = new THREE.MeshStandardMaterial({
      color: 0xe6fdff,
      emissive: 0x9bf6ff,
      emissiveIntensity: 1.8,
      roughness: 0.1,
    });

    // Large Crystal Shard
    this.shardBodyGeo = new THREE.CylinderGeometry(0.17, 0.28, 0.64, 6);
    this.shardTipGeo = new THREE.ConeGeometry(0.17, 0.26, 6);
    this.shardRingGeo = new THREE.TorusGeometry(0.27, 0.035, 6, 12);
    this.shardMatEmerald = new THREE.MeshStandardMaterial({
      color: 0x3ef5ad,
      emissive: 0x12ba7e,
      emissiveIntensity: 1.25,
      metalness: 0.2,
      roughness: 0.14,
    });
    this.shardMatAmber = new THREE.MeshStandardMaterial({
      color: 0xff8a3d,
      emissive: 0xd9480f,
      emissiveIntensity: 1.2,
      metalness: 0.22,
      roughness: 0.16,
    });

    // Special Glowing Treasure
    this.treasureOrbGeo = new THREE.OctahedronGeometry(0.34, 0);
    this.treasureHaloGeo = new THREE.TorusGeometry(0.49, 0.048, 8, 18);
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

    // Pooled instanced particle system
    const pGeo = new THREE.OctahedronGeometry(0.11, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.group.add(this.particleMesh);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        scale: 1,
        color: new THREE.Color(0xffd24d),
        gravity: 9.5,
      });
      _mat.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat);
      this.particleMesh.setColorAt(i, this.particlePool[i]!.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    // Pooled 3D speed wind streaks for boost
    const streakGeo = new THREE.BoxGeometry(0.035, 0.035, 2.2);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xfff0c2,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.streakMesh = new THREE.InstancedMesh(streakGeo, streakMat, STREAK_COUNT);
    this.streakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.streakMesh.frustumCulled = false;
    this.streakMesh.visible = false;
    this.group.add(this.streakMesh);
    for (let i = 0; i < STREAK_COUNT; i++) {
      const angle = (i / STREAK_COUNT) * Math.PI * 2;
      const rad = 1.9 + (i % 4) * 0.75;
      this.streakOffsets.push({
        x: Math.cos(angle) * rad,
        y: 1.0 + Math.sin(angle) * 0.9 + (i % 3) * 0.4,
        z: ((i * 7) % 18) - 2,
        speed: 28 + (i % 5) * 6,
      });
    }

    this.ownedGeometries.push(
      this.goldDiscGeo,
      this.goldRimGeo,
      this.diamondCrownGeo,
      this.diamondPavilionGeo,
      this.diamondCoreGeo,
      this.shardBodyGeo,
      this.shardTipGeo,
      this.shardRingGeo,
      this.treasureOrbGeo,
      this.treasureHaloGeo,
      pGeo,
      streakGeo,
    );
    this.ownedMaterials.push(
      this.goldMat,
      this.diamondMat,
      this.diamondCoreMat,
      this.shardMatEmerald,
      this.shardMatAmber,
      this.treasureMat,
      this.treasureHaloMat,
      pMat,
      streakMat,
    );

    this.generateCourse();
  }

  private buildCollectibleMesh(kind: RideCollectibleKind, index: number): THREE.Group {
    const g = new THREE.Group();
    if (kind === 'gold') {
      const disc = new THREE.Mesh(this.goldDiscGeo, this.goldMat);
      disc.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(this.goldRimGeo, this.goldMat);
      g.add(disc, rim);
    } else if (kind === 'diamond') {
      const crown = new THREE.Mesh(this.diamondCrownGeo, this.diamondMat);
      crown.position.y = 0.085;
      const pavilion = new THREE.Mesh(this.diamondPavilionGeo, this.diamondMat);
      pavilion.rotation.x = Math.PI;
      pavilion.position.y = -0.22;
      const core = new THREE.Mesh(this.diamondCoreGeo, this.diamondCoreMat);
      g.add(crown, pavilion, core);
    } else if (kind === 'shard') {
      const mat = index % 2 === 0 ? this.shardMatEmerald : this.shardMatAmber;
      const body = new THREE.Mesh(this.shardBodyGeo, mat);
      const tip = new THREE.Mesh(this.shardTipGeo, mat);
      tip.position.y = 0.45;
      const ring = new THREE.Mesh(this.shardRingGeo, this.goldMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.18;
      g.add(body, tip, ring);
    } else {
      const orb = new THREE.Mesh(this.treasureOrbGeo, this.treasureMat);
      const halo = new THREE.Mesh(this.treasureHaloGeo, this.treasureHaloMat);
      halo.rotation.x = 0.6;
      halo.rotation.y = 0.4;
      g.add(orb, halo);
    }
    g.visible = false;
    return g;
  }

  private addCollectible(
    kind: RideCollectibleKind,
    progress: number,
    laneOffset: number,
    heightOffset: number,
    optional = false,
  ): void {
    const id = this.items.length;
    getTrackFrame(this.route, progress, _pos, _tan, _right);
    const worldPos = _pos.clone().addScaledVector(_right, laneOffset);
    worldPos.y += heightOffset;

    const mesh = this.buildCollectibleMesh(kind, id);
    mesh.position.copy(worldPos);
    this.group.add(mesh);

    this.items.push({
      id,
      kind,
      progress,
      laneOffset,
      heightOffset,
      optional,
      collected: false,
      missed: false,
      magnetized: false,
      magnetBlend: 0,
      phase: (id * 0.73) % (Math.PI * 2),
      mesh,
      worldPos,
    });
  }

  private generateCourse(): void {
    // Continuous collision-free green habitat loop:
    // Leg 1: 0.042 .. 0.258 (Crystal Gateway -> Emerald Forest)
    // Leg 2: 0.320 .. 0.628 (Crystal Lagoon -> Waterfall Meadow)
    // Leg 3: 0.690 .. 0.962 (High Ridge -> Pine Grove -> Home Base)
    const step = 0.0042; // ~7.7m spacing along 1.84km track

    // Helper for straight gold lines
    const addLine = (start: number, count: number, lane: number, height = 1.4, tailDiamond = false) => {
      for (let i = 0; i < count; i++) {
        const isLast = tailDiamond && i === count - 1;
        this.addCollectible(isLast ? 'diamond' : 'gold', start + i * step, lane, height, false);
      }
    };

    // Helper for sinusoidal S-curve ribbon
    const addWave = (start: number, count: number, amp = 0.92, cycles = 1, bonusEnd: RideCollectibleKind = 'shard') => {
      for (let i = 0; i < count; i++) {
        const u = i / Math.max(1, count - 1);
        const lane = Math.sin(u * Math.PI * 2 * cycles) * amp;
        const kind: RideCollectibleKind = i === count - 1 ? bonusEnd : 'gold';
        this.addCollectible(kind, start + i * step, lane, 1.42, false);
      }
    };

    // Helper for scenic elevated Jump Arc (collision-free high collectible ribbon)
    const addJumpArc = (centerT: number, lane = 0, peakKind: RideCollectibleKind = 'diamond') => {
      const offsets = [-2, -1, 0, 1, 2];
      for (const off of offsets) {
        const arc = 1 - (Math.abs(off) / 2.4) ** 2;
        const h = 1.45 + arc * 1.18;
        this.addCollectible(off === 0 ? peakKind : 'gold', centerT + off * (step * 0.92), lane, h, false);
      }
    };

    // Helper for low Duck Ribbon (collision-free low collectible line)
    const addDuckTrail = (centerT: number, lane = 0, rewardKind: RideCollectibleKind = 'shard') => {
      for (const off of [-2, -1, 0, 1, 2]) {
        this.addCollectible(off === 0 ? rewardKind : 'gold', centerT + off * (step * 0.9), lane, 1.02, false);
      }
    };

    // Helper for Dual-Lane Split Choice (center gold trail vs outer bonus trail)
    const addSplitChoice = (start: number, riskSide: -1 | 1, prize: RideCollectibleKind = 'diamond') => {
      for (let i = 0; i < 5; i++) {
        const t = start + i * step;
        this.addCollectible('gold', t, 0, 1.4, true);
        this.addCollectible(i === 2 ? prize : 'gold', t, riskSide * 0.92, i === 2 ? 1.56 : 1.42, true);
      }
    };

    // ── LEG 1 (0.042 .. 0.258) ─────────────────────────────────────────────
    addLine(0.044, 6, 0, 1.42, true);
    addWave(0.076, 8, 0.88, 1, 'diamond');
    addJumpArc(0.118, 0, 'diamond'); // Gateway tunnel portal jump
    addSplitChoice(0.142, 1, 'shard');
    addDuckTrail(0.176, 0, 'diamond');
    addWave(0.204, 7, 0.92, 1.5, 'treasure');
    addLine(0.242, 4, 0, 1.42, true);

    // ── LEG 2 (0.320 .. 0.628) ─────────────────────────────────────────────
    addLine(0.324, 5, -0.85, 1.42, false);
    addLine(0.348, 5, 0.85, 1.42, true);
    addDuckTrail(0.382, 0, 'shard');
    addSplitChoice(0.408, -1, 'diamond');
    addJumpArc(0.445, 0, 'shard'); // Tunnel & Crystal Valley leap
    addWave(0.474, 9, 0.95, 1.5, 'diamond');
    addSplitChoice(0.518, 1, 'treasure');
    addDuckTrail(0.556, 0, 'diamond');
    addJumpArc(0.588, 0, 'diamond');
    addLine(0.610, 4, 0, 1.42, true);

    // ── LEG 3 (0.690 .. 0.962) ─────────────────────────────────────────────
    addWave(0.694, 8, 0.9, 1, 'diamond');
    addJumpArc(0.735, 0, 'shard');
    addSplitChoice(0.764, -1, 'treasure');
    addDuckTrail(0.802, 0, 'diamond');
    addWave(0.832, 9, 0.95, 2, 'shard');
    addJumpArc(0.878, 0, 'diamond');
    addDuckTrail(0.908, 0, 'treasure');
    addLine(0.935, 6, 0, 1.45, true);
  }

  public reset(): void {
    for (const item of this.items) {
      item.collected = false;
      item.missed = false;
      item.magnetized = false;
      item.magnetBlend = 0;
      getTrackFrame(this.route, item.progress, _pos, _tan, _right);
      item.worldPos.copy(_pos).addScaledVector(_right, item.laneOffset);
      item.worldPos.y += item.heightOffset;
      item.mesh.position.copy(item.worldPos);
      item.mesh.scale.setScalar(1);
      item.mesh.visible = false;
    }
    for (const hazard of this.hazards) {
      hazard.triggered = false;
      hazard.nearMissed = false;
      hazard.mesh.visible = false;
    }
  }

  public spawnBurst(worldPos: THREE.Vector3, colorHex: number, count = 14, speed = 7.5): void {
    let spawned = 0;
    for (let i = 0; i < this.particlePool.length && spawned < count; i++) {
      const p = this.particlePool[i]!;
      if (p.active) continue;
      p.active = true;
      p.pos.copy(worldPos);
      const theta = (spawned / count) * Math.PI * 2 + (i % 3) * 0.4;
      const lift = 0.45 + ((i * 7) % 10) * 0.12;
      const spd = speed * (0.55 + ((i * 11) % 7) * 0.12);
      p.vel.set(Math.cos(theta) * spd * 0.7, lift * spd, Math.sin(theta) * spd * 0.7);
      p.life = 0;
      p.maxLife = 0.42 + (i % 4) * 0.08;
      p.scale = 0.8 + (i % 3) * 0.35;
      p.color.setHex(colorHex);
      p.gravity = 11;
      spawned++;
    }
  }

  public spawnWheelSparks(worldPos: THREE.Vector3, backwardDir: THREE.Vector3, boosting: boolean): void {
    const burst = boosting ? 3 : 1;
    let spawned = 0;
    for (let i = 0; i < this.particlePool.length && spawned < burst; i++) {
      const p = this.particlePool[i]!;
      if (p.active) continue;
      p.active = true;
      p.pos.copy(worldPos);
      p.pos.x += (Math.random() - 0.5) * 0.9;
      p.vel.copy(backwardDir).multiplyScalar(boosting ? 11 : 6);
      p.vel.x += (Math.random() - 0.5) * 2.5;
      p.vel.y += 1.6 + Math.random() * 2.4;
      p.vel.z += (Math.random() - 0.5) * 2.5;
      p.life = 0;
      p.maxLife = boosting ? 0.28 : 0.18;
      p.scale = boosting ? 0.9 : 0.55;
      p.color.setHex(boosting ? 0x67f2ff : 0xffaa3b);
      p.gravity = 14;
      spawned++;
    }
  }

  public update(
    dt: number,
    activeProgress: number,
    riding: boolean,
    playerLaneOffset: number,
    playerHeightOffset: number,
    playerDuckAmount: number,
    magnetTargetWorld: THREE.Vector3,
    boosting: boolean,
    onCollect: (event: CollectEvent) => void,
    onMiss: (optional: boolean) => void,
    onHazardHit: (event: HazardHitEvent) => void,
    onNearMiss: (event: HazardHitEvent) => void,
  ): ApproachHint | null {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.1);
    this.elapsed += safeDt;

    const visibleAhead = 0.072; // ~132m ahead
    const visibleBehind = 0.012;
    let nearestApproach: ApproachHint | null = null;
    let nearestDist = Infinity;

    // 1. Update collectibles within active route window
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i]!;
      if (item.collected) {
        item.mesh.visible = false;
        continue;
      }

      const dProgress = item.progress - activeProgress;
      const inWindow = dProgress >= -visibleBehind && dProgress <= visibleAhead;
      item.mesh.visible = inWindow;

      if (!inWindow) {
        if (riding && !item.missed && dProgress < -visibleBehind) {
          item.missed = true;
          onMiss(item.optional);
        }
        continue;
      }

      // Spin & gentle vertical float
      const bob = Math.sin(this.elapsed * 3.4 + item.phase) * 0.12;
      item.mesh.rotation.y = this.elapsed * (item.kind === 'treasure' ? 3.2 : 2.3) + item.phase;
      if (item.kind === 'treasure' && item.mesh.children[1]) {
        item.mesh.children[1].rotation.z = this.elapsed * 3.6;
      }

      if (!riding) {
        item.mesh.position.set(item.worldPos.x, item.worldPos.y + bob, item.worldPos.z);
        continue;
      }

      // Track nearest upcoming collectible for character head/arm reach
      const approxDist = dProgress * 1840;
      if (approxDist > -0.8 && approxDist < 12 && approxDist < nearestDist) {
        nearestDist = approxDist;
        nearestApproach = {
          kind: item.kind,
          relativeSide: THREE.MathUtils.clamp(item.laneOffset - playerLaneOffset, -1.2, 1.2),
          heightOffset: item.heightOffset,
          distance: approxDist,
        };
      }

      // Magnetic attraction check
      const laneDiff = Math.abs(item.laneOffset - playerLaneOffset);
      const heightDiff = Math.abs(item.heightOffset - (1.28 + playerHeightOffset));
      const magnetRadiusAhead = boosting ? 0.0055 : 0.0042; // ~7.7m..10m
      const maxLaneForMagnet = boosting ? 1.15 : 0.88;
      const maxHeightForMagnet = 1.28;

      if (!item.magnetized && dProgress <= magnetRadiusAhead && dProgress >= -0.0024 && laneDiff <= maxLaneForMagnet && heightDiff <= maxHeightForMagnet) {
        item.magnetized = true;
      }

      if (item.magnetized) {
        item.magnetBlend = Math.min(1, item.magnetBlend + safeDt * 9.5);
        _tmp.lerpVectors(item.worldPos, magnetTargetWorld, item.magnetBlend * item.magnetBlend);
        item.mesh.position.copy(_tmp);
        item.mesh.scale.setScalar(1 - item.magnetBlend * 0.35);

        if (item.magnetBlend >= 0.92 || item.mesh.position.distanceToSquared(magnetTargetWorld) < 0.38) {
          item.collected = true;
          item.mesh.visible = false;
          const burstColor =
            item.kind === 'gold'
              ? 0xffcf48
              : item.kind === 'diamond'
                ? 0x5bf2ff
                : item.kind === 'shard'
                  ? 0x3ef5ad
                  : 0xff9f3b;
          this.spawnBurst(magnetTargetWorld, burstColor, item.kind === 'gold' ? 10 : 18, item.kind === 'treasure' ? 9.5 : 7.5);
          onCollect({
            kind: item.kind,
            worldPos: magnetTargetWorld.clone(),
            laneOffset: item.laneOffset,
            heightOffset: item.heightOffset,
          });
        }
      } else {
        item.mesh.position.set(item.worldPos.x, item.worldPos.y + bob, item.worldPos.z);
        if (!item.missed && dProgress < -0.0032) {
          item.missed = true;
          onMiss(item.optional);
        }
      }
    }

    // 2. Collision-free ride: no track hazard hit checks
    void playerDuckAmount;
    void onHazardHit;
    void onNearMiss;

    // 3. Update pooled particles
    let anyActive = false;
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i]!;
      if (!p.active) continue;
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat);
        continue;
      }
      anyActive = true;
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
    if (anyActive || this.elapsed < 0.2) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    // 4. Update boost wind streaks around cart
    this.streakMesh.visible = riding && boosting;
    if (this.streakMesh.visible) {
      getTrackFrame(this.route, activeProgress, _pos, _tan, _right);
      const yaw = Math.atan2(_tan.x, _tan.z);
      _quat.setFromAxisAngle(UP, yaw);
      _scale.set(1, 1, 1);
      for (let i = 0; i < STREAK_COUNT; i++) {
        const s = this.streakOffsets[i]!;
        s.z -= s.speed * safeDt;
        if (s.z < -4) s.z = 16;
        _tmp.copy(_pos).addScaledVector(_right, s.x).addScaledVector(_tan, s.z);
        _tmp.y += s.y;
        _mat.compose(_tmp, _quat, _scale);
        this.streakMesh.setMatrixAt(i, _mat);
      }
      this.streakMesh.instanceMatrix.needsUpdate = true;
    }

    return nearestApproach;
  }

  public dispose(): void {
    this.ownedGeometries.forEach((g) => g.dispose());
    this.ownedMaterials.forEach((m) => m.dispose());
    this.group.clear();
  }
}

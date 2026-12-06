import * as THREE from 'three';
import { AtmosphereBiomeKey } from './quality';

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  gravity: number;
  drag: number;
  color: THREE.Color;
}

const MAX_CAPACITY = 760;

export interface AtmosphereParticleInput {
  dt: number;
  biome: AtmosphereBiomeKey;
  inTunnel: boolean;
  inWater: boolean;
  riding: boolean;
  boosting: boolean;
  rideSpeed: number;
  focusPos: THREE.Vector3;
  stackWorldPos: THREE.Vector3;
  cartRearWorldPos: THREE.Vector3;
  backwardDir: THREE.Vector3;
}

export class AtmosphereParticles {
  private readonly mesh: THREE.InstancedMesh;
  private readonly geo: THREE.DodecahedronGeometry;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly slots: ParticleSlot[] = [];

  private budget = MAX_CAPACITY;
  private activeCount = 0;
  private cursor = 0;
  private steamAcc = 0;
  private dustAcc = 0;
  private ambientAcc = 0;
  private seedState = 1337;

  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();

  constructor(scene: THREE.Scene, initialBudget = MAX_CAPACITY) {
    this.budget = THREE.MathUtils.clamp(initialBudget, 60, MAX_CAPACITY);
    this.geo = new THREE.DodecahedronGeometry(0.14, 0);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });

    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, MAX_CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = this.budget;
    scene.add(this.mesh);

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_CAPACITY; i++) {
      this.slots.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        spin: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        startScale: 1,
        endScale: 0,
        gravity: 0,
        drag: 0.5,
        color: new THREE.Color(0xffffff),
      });
      this.mesh.setMatrixAt(i, zeroMat);
      this.mesh.setColorAt(i, this.slots[i]!.color);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private rand(): number {
    this.seedState = (this.seedState * 1664525 + 1013904223) >>> 0;
    return this.seedState / 4294967296;
  }

  public setBudget(maxParticles: number): void {
    this.budget = THREE.MathUtils.clamp(maxParticles, 60, MAX_CAPACITY);
    for (let i = this.budget; i < MAX_CAPACITY; i++) {
      this.slots[i]!.active = false;
    }
    this.mesh.count = this.budget;
  }

  public getBudget(): number {
    return this.budget;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  private allocSlot(): ParticleSlot | null {
    for (let n = 0; n < this.budget; n++) {
      const idx = (this.cursor + n) % this.budget;
      const s = this.slots[idx]!;
      if (!s.active) {
        this.cursor = (idx + 1) % this.budget;
        return s;
      }
    }
    return null;
  }

  private spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    startScale: number,
    endScale: number,
    gravity: number,
    drag: number,
    colorHex: number,
  ): void {
    const s = this.allocSlot();
    if (!s) return;
    s.active = true;
    s.pos.set(x, y, z);
    s.vel.set(vx, vy, vz);
    s.rot.set(this.rand() * Math.PI, this.rand() * Math.PI, this.rand() * Math.PI);
    s.spin.set((this.rand() - 0.5) * 4, (this.rand() - 0.5) * 4, (this.rand() - 0.5) * 4);
    s.life = 0;
    s.maxLife = maxLife;
    s.startScale = startScale;
    s.endScale = endScale;
    s.gravity = gravity;
    s.drag = drag;
    s.color.setHex(colorHex);
  }

  public update(input: AtmosphereParticleInput): void {
    const dt = Math.min(Math.max(input.dt, 0), 0.1);
    const tierScale = this.budget / MAX_CAPACITY;

    // 1. Locomotive chimney steam / smoke puffs
    const steamRate = input.riding ? (input.boosting ? 28 : 16) * tierScale : 3.5 * tierScale;
    this.steamAcc += dt * steamRate;
    while (this.steamAcc >= 1) {
      this.steamAcc -= 1;
      const warm = input.boosting && this.rand() < 0.35;
      this.spawn(
        input.stackWorldPos.x + (this.rand() - 0.5) * 0.16,
        input.stackWorldPos.y + 0.12,
        input.stackWorldPos.z + (this.rand() - 0.5) * 0.16,
        input.backwardDir.x * (input.riding ? 3.2 : 0.3) + (this.rand() - 0.5) * 0.9,
        2.1 + this.rand() * 1.4,
        input.backwardDir.z * (input.riding ? 3.2 : 0.3) + (this.rand() - 0.5) * 0.9,
        0.7 + this.rand() * 0.55,
        0.95 + this.rand() * 0.4,
        2.4 + this.rand() * 0.8,
        -0.8,
        1.9,
        warm ? 0xffb36b : this.rand() < 0.5 ? 0xe8eff5 : 0xb9c6d4,
      );
    }

    // 2. Wheel rail dust or water mist when riding
    if (input.riding && input.rideSpeed > 6) {
      const dustRate = (input.inWater ? 26 : 14) * tierScale;
      this.dustAcc += dt * dustRate;
      while (this.dustAcc >= 1) {
        this.dustAcc -= 1;
        const side = (this.rand() < 0.5 ? -1 : 1) * (0.75 + this.rand() * 0.45);
        this.spawn(
          input.cartRearWorldPos.x + (this.rand() - 0.5) * 0.6,
          input.cartRearWorldPos.y + (input.inWater ? 0.25 : 0.1),
          input.cartRearWorldPos.z + (this.rand() - 0.5) * 0.6,
          input.backwardDir.x * 4.5 + side * 1.1,
          (input.inWater ? 2.4 : 1.1) + this.rand() * 1.4,
          input.backwardDir.z * 4.5 + (this.rand() - 0.5) * 1.2,
          input.inWater ? 0.48 : 0.42,
          input.inWater ? 0.95 : 0.65,
          input.inWater ? 1.8 : 0.15,
          input.inWater ? 7.5 : 3.5,
          1.4,
          input.inWater ? 0xdffbff : input.biome === 'canyon' ? 0xd99666 : 0xb0a998,
        );
      }
    }

    // 3. Ambient biome leaves / spores / dust motes / snow / embers
    const ambientRate = (input.riding ? 24 : 14) * tierScale;
    this.ambientAcc += dt * ambientRate;
    while (this.ambientAcc >= 1) {
      this.ambientAcc -= 1;
      const spreadX = (this.rand() - 0.5) * 24;
      const spreadZ = (this.rand() - 0.5) * 24;
      const px = input.focusPos.x + spreadX;
      const pz = input.focusPos.z + spreadZ;
      const py = input.focusPos.y + 1.2 + this.rand() * 6.5;

      if (input.inTunnel || input.biome === 'tunnel' || input.biome === 'crystal-cave') {
        const sporeColor = this.rand() < 0.5 ? 0x45f2ff : this.rand() < 0.5 ? 0x4df5b4 : 0xffaa4f;
        this.spawn(
          px,
          py * 0.65 + input.focusPos.y * 0.35,
          pz,
          (this.rand() - 0.5) * 0.45,
          0.18 + this.rand() * 0.3,
          (this.rand() - 0.5) * 0.45,
          2.2 + this.rand() * 1.4,
          0.45,
          0.1,
          -0.12,
          0.3,
          sporeColor,
        );
      } else if (input.biome === 'frozen') {
        this.spawn(
          px,
          py + 2,
          pz,
          0.4 + (this.rand() - 0.5) * 0.6,
          -1.4 - this.rand() * 0.9,
          (this.rand() - 0.5) * 0.6,
          2.4 + this.rand() * 1.2,
          0.52,
          0.18,
          0.35,
          0.4,
          0xeef8ff,
        );
      } else if (input.biome === 'foundry') {
        this.spawn(
          px,
          input.focusPos.y + this.rand() * 2.5,
          pz,
          (this.rand() - 0.5) * 0.9,
          1.4 + this.rand() * 1.8,
          (this.rand() - 0.5) * 0.9,
          1.4 + this.rand() * 1.0,
          0.55,
          0.08,
          -0.6,
          0.4,
          this.rand() < 0.6 ? 0xff7028 : 0xffcc54,
        );
      } else if (input.biome === 'canyon') {
        this.spawn(
          px,
          input.focusPos.y + 0.5 + this.rand() * 4.2,
          pz,
          0.9 + this.rand() * 0.8,
          0.12 + (this.rand() - 0.5) * 0.35,
          (this.rand() - 0.5) * 0.8,
          2.0 + this.rand() * 1.1,
          0.42,
          0.1,
          0.08,
          0.4,
          this.rand() < 0.5 ? 0xf2bf85 : 0xdc9a63,
        );
      } else {
        // Meadow / forest / bridge: sunlit drifting leaves & warm pollen
        const leafColor =
          this.rand() < 0.65
            ? this.rand() < 0.5
              ? 0x76cc62
              : 0x52a84c
            : 0xfbe07a;
        this.spawn(
          px,
          py,
          pz,
          0.65 + (this.rand() - 0.5) * 0.7,
          -0.75 - this.rand() * 0.55,
          0.25 + (this.rand() - 0.5) * 0.6,
          2.6 + this.rand() * 1.4,
          0.65,
          0.2,
          0.22,
          0.55,
          leafColor,
        );
      }
    }

    // 4. Advance particle simulation & update InstancedMesh
    let live = 0;
    for (let i = 0; i < this.budget; i++) {
      const s = this.slots[i]!;
      if (!s.active) {
        this.tmpMat.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.tmpMat);
        continue;
      }

      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        this.tmpMat.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.tmpMat);
        continue;
      }

      live++;
      const damp = Math.exp(-s.drag * dt);
      s.vel.x *= damp;
      s.vel.z *= damp;
      s.vel.y = s.vel.y * damp - s.gravity * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.rot.x += s.spin.x * dt;
      s.rot.y += s.spin.y * dt;
      s.rot.z += s.spin.z * dt;

      const u = s.life / s.maxLife;
      const bell = u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85;
      const scale = THREE.MathUtils.lerp(s.startScale, s.endScale, u) * Math.max(0.05, bell);
      this.tmpQuat.setFromEuler(s.rot);
      this.tmpScale.setScalar(scale);
      this.tmpMat.compose(s.pos, this.tmpQuat, this.tmpScale);
      this.mesh.setMatrixAt(i, this.tmpMat);
      this.mesh.setColorAt(i, s.color);
    }

    this.activeCount = live;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.removeFromParent();
  }
}

import * as THREE from 'three';
import { Character } from './character';

const _charWorldPos = new THREE.Vector3();
const _idealLook = new THREE.Vector3();
const _idealOffset = new THREE.Vector3();
const _idealPos = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _obstacleBounds = new THREE.Box3();

interface ObstacleMaterialState {
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
}

function wrapAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return diff;
}

export class ThirdPersonCamera {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly pivot: THREE.Group;
  private readonly character: Character;

  // Camera settings
  private targetDistance = 5.4;
  private currentDistance = 5.4;
  private currentObstructionDist = 5.4;
  private targetHeight = 2.15;
  private currentHeight = 2.15;
  private targetLookHeight = 1.2;
  private currentLookHeight = 1.2;

  // World-space spherical orbit angles (yaw = 0 looks toward -Z from +Z)
  private yaw = 0;
  private pitch = 0.3;
  private readonly pitchMin = -0.25;
  private readonly pitchMax = 1.05;

  // Input state
  private pointerActive = false;
  private sensitivity = 0.0042;
  private riding = false;
  private rideLookIdleTimer = 0;

  // Smoothed position & look target
  private readonly smoothedPos = new THREE.Vector3();
  private readonly smoothedLook = new THREE.Vector3();
  private initialized = false;

  // Obstruction & terrain clamping
  private readonly raycaster = new THREE.Raycaster();
  private readonly obstacles: THREE.Object3D[] = [];
  private readonly obstacleMaterialStates = new Map<THREE.Material, ObstacleMaterialState>();
  private groundHeightFn: ((x: number, z: number) => number) | null = null;

  // Dynamic ride FOV & camera shake
  private readonly baseFov = 60;
  private targetFovOffset = 0;
  private currentFovOffset = 0;
  private shakeTrauma = 0;
  private shakeTime = 0;
  private debugOrbit: { yaw: number; pitch: number; dist: number; lookAhead: number } | null = null;

  constructor(character: Character, camera: THREE.PerspectiveCamera) {
    this.character = character;
    this.camera = camera;

    this.pivot = new THREE.Group();
    this.pivot.position.copy(character.group.position);
    this.pivot.position.y += this.targetHeight;
  }

  public setGroundHeightProvider(fn: (x: number, z: number) => number): void {
    this.groundHeightFn = fn;
  }

  public addToScene(scene: THREE.Scene): void {
    scene.add(this.pivot);
    this.obstacles.length = 0;
    scene.traverse((object) => {
      if (object.userData.cameraObstacle === true) {
        this.obstacles.push(object);
      }
    });
  }

  public handlePointerMove(deltaX: number, deltaY: number): void {
    if (!this.pointerActive) return;
    this.yaw -= deltaX * this.sensitivity;
    this.pitch += deltaY * this.sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch, this.pitchMin, this.pitchMax);
    this.rideLookIdleTimer = 1.4;
  }

  public setPointerActive(active: boolean): void {
    this.pointerActive = active;
  }

  public setRiding(riding: boolean): void {
    this.riding = riding;
    for (const obstacle of this.obstacles) obstacle.userData.cameraObstacle = !riding;
    this.targetDistance = riding ? 6.6 : 5.4;
    this.targetHeight = riding ? 2.55 : 2.15;
    this.targetLookHeight = riding ? 1.48 : 1.2;
    if (riding) {
      this.rideLookIdleTimer = 0;
    } else {
      this.targetFovOffset = 0;
      this.restoreRideObstacleMaterials();
    }
  }

  public setFovOffset(offset: number): void {
    this.targetFovOffset = THREE.MathUtils.clamp(offset, -4, 16);
  }

  public addShake(intensity: number): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + intensity);
  }

  public setDebugOrbit(yawDeg: number | null, pitchDeg = 18, dist = 5.6, lookAhead = 0): void {
    if (yawDeg === null) {
      this.debugOrbit = null;
      return;
    }
    this.debugOrbit = {
      yaw: THREE.MathUtils.degToRad(yawDeg),
      pitch: THREE.MathUtils.degToRad(THREE.MathUtils.clamp(pitchDeg, -10, 60)),
      dist: THREE.MathUtils.clamp(dist, 2.2, 14),
      lookAhead,
    };
  }

  /** Aligns camera smoothly toward a specific world direction (e.g. behind cart on board). */
  public alignBehind(direction: THREE.Vector3): void {
    if (direction.lengthSq() < 0.0001) return;
    this.yaw = Math.atan2(-direction.x, -direction.z);
  }

  public snapImmediate(): void {
    this.initialized = false;
  }

  /** Returns horizontal camera-relative forward & right basis vectors on XZ plane. */
  public getMoveBasis(outForward: THREE.Vector3, outRight: THREE.Vector3): void {
    outForward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    outRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.1);

    this.character.group.getWorldPosition(_charWorldPos);

    // Smoothly adjust follow offsets when switching between walking and riding
    this.currentDistance = THREE.MathUtils.damp(this.currentDistance, this.targetDistance, 7, safeDt);
    this.currentHeight = THREE.MathUtils.damp(this.currentHeight, this.targetHeight, 7, safeDt);
    this.currentLookHeight = THREE.MathUtils.damp(this.currentLookHeight, this.targetLookHeight, 8, safeDt);

    // When riding the minecart and not dragging mouse/touch, gently align camera behind travel direction
    if (this.debugOrbit) {
      this.yaw = this.debugOrbit.yaw;
      this.pitch = this.debugOrbit.pitch;
      this.currentDistance = this.debugOrbit.dist;
      this.currentObstructionDist = this.debugOrbit.dist;
    } else if (this.riding) {
      if (this.pointerActive) {
        this.rideLookIdleTimer = 1.2;
      } else if (this.rideLookIdleTimer > 0) {
        this.rideLookIdleTimer -= safeDt;
      } else {
        const facing = this.character.facing;
        if (facing.lengthSq() > 0.0001) {
          const targetYaw = Math.atan2(-facing.x, -facing.z);
          this.yaw += wrapAngleDiff(targetYaw, this.yaw) * (1 - Math.exp(-3.4 * safeDt));
        }
      }
    }

    // Ideal spherical offset around character (yaw = 0 places camera at +Z looking toward -Z)
    const cosPitch = Math.cos(this.pitch);
    _idealOffset.set(
      Math.sin(this.yaw) * cosPitch * this.currentDistance,
      Math.sin(this.pitch) * this.currentDistance + this.currentHeight,
      Math.cos(this.yaw) * cosPitch * this.currentDistance,
    );

    _idealLook.copy(_charWorldPos);
    _idealLook.y += this.currentLookHeight;
    if (this.debugOrbit && this.debugOrbit.lookAhead !== 0) {
      _idealLook.addScaledVector(this.character.facing, this.debugOrbit.lookAhead);
    }

    _idealPos.copy(_idealLook).add(_idealOffset);

    // Obstruction raycast from character head/chest to desired camera position (skipped during QA debug orbit)
    let desiredDist = _idealPos.distanceTo(_rayOrigin.copy(_idealLook));
    if (!this.riding && !this.debugOrbit && this.obstacles.length > 0 && desiredDist > 0.01) {
      _rayDir.copy(_idealPos).sub(_rayOrigin).normalize();
      this.raycaster.set(_rayOrigin, _rayDir);
      this.raycaster.far = desiredDist;
      const hits = this.raycaster.intersectObjects(this.obstacles, false);
      const hit = hits.find((entry) => entry.distance > 0.55);
      if (hit) {
        desiredDist = Math.max(0.95, hit.distance - 0.42);
      }
    }

    // Pull in fast to prevent clipping, ease back out smoothly
    const distLambda = this.debugOrbit ? 40 : desiredDist < this.currentObstructionDist ? 24 : 7.5;
    this.currentObstructionDist = THREE.MathUtils.damp(this.currentObstructionDist, desiredDist, distLambda, safeDt);

    if (_idealPos.distanceTo(_rayOrigin) > 0.01) {
      _rayDir.copy(_idealPos).sub(_rayOrigin).normalize();
      _idealPos.copy(_rayOrigin).addScaledVector(_rayDir, this.currentObstructionDist);
    }

    // Prevent camera from clipping below Home Base rolling terrain while on foot
    if (!this.riding && this.groundHeightFn) {
      const groundAtCam = this.groundHeightFn(_idealPos.x, _idealPos.z);
      const minCamY = groundAtCam + 0.6;
      if (_idealPos.y < minCamY) {
        _idealPos.y = minCamY;
      }
    }

    if (!this.initialized || this.debugOrbit) {
      this.smoothedPos.copy(_idealPos);
      this.smoothedLook.copy(_idealLook);
      this.initialized = true;
    } else {
      const posLambda = this.riding ? 14 : 12;
      const lookLambda = this.riding ? 16 : 14;
      this.smoothedPos.x = THREE.MathUtils.damp(this.smoothedPos.x, _idealPos.x, posLambda, safeDt);
      this.smoothedPos.y = THREE.MathUtils.damp(this.smoothedPos.y, _idealPos.y, posLambda, safeDt);
      this.smoothedPos.z = THREE.MathUtils.damp(this.smoothedPos.z, _idealPos.z, posLambda, safeDt);

      this.smoothedLook.x = THREE.MathUtils.damp(this.smoothedLook.x, _idealLook.x, lookLambda, safeDt);
      this.smoothedLook.y = THREE.MathUtils.damp(this.smoothedLook.y, _idealLook.y, lookLambda, safeDt);
      this.smoothedLook.z = THREE.MathUtils.damp(this.smoothedLook.z, _idealLook.z, lookLambda, safeDt);
    }

    this.currentFovOffset = THREE.MathUtils.damp(this.currentFovOffset, this.targetFovOffset, 8, safeDt);
    const desiredFov = this.baseFov + this.currentFovOffset;
    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov = desiredFov;
      this.camera.updateProjectionMatrix();
    }

    this.pivot.position.copy(this.smoothedPos);
    this.pivot.lookAt(this.smoothedLook);

    this.camera.position.copy(this.smoothedPos);
    if (this.riding) this.guardNearbyRideObstacles();
    if (this.shakeTrauma > 0.002) {
      this.shakeTime += safeDt * 42;
      const amp = this.shakeTrauma * this.shakeTrauma * 0.24;
      this.camera.position.x += Math.sin(this.shakeTime * 1.3) * amp;
      this.camera.position.y += Math.cos(this.shakeTime * 1.9) * amp * 0.85;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - safeDt * 2.1);
    }
    this.camera.lookAt(this.smoothedLook);
  }

  private guardNearbyRideObstacles(): void {
    const cameraPosition = this.camera.position;
    const closeMaterials = new Set<THREE.Material>();
    for (const object of this.obstacles) {
      if (!(object instanceof THREE.Mesh)) continue;
      _obstacleBounds.setFromObject(object);
      const close = _obstacleBounds.distanceToPoint(cameraPosition) < 0.5;
      if (!close) continue;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) closeMaterials.add(material);
    }

    for (const material of [...this.obstacleMaterialStates.keys()]) {
      if (!closeMaterials.has(material)) this.restoreObstacleMaterial(material);
    }
    for (const material of closeMaterials) {
      if (!this.obstacleMaterialStates.has(material)) {
        this.obstacleMaterialStates.set(material, {
          opacity: material.opacity,
          transparent: material.transparent,
          depthWrite: material.depthWrite,
        });
      }
      material.transparent = true;
      material.opacity = 0.2;
      material.depthWrite = false;
      material.needsUpdate = true;
    }
  }

  private restoreRideObstacleMaterials(): void {
    for (const material of this.obstacleMaterialStates.keys()) this.restoreObstacleMaterial(material);
    this.obstacleMaterialStates.clear();
  }

  private restoreObstacleMaterial(material: THREE.Material): void {
    const saved = this.obstacleMaterialStates.get(material);
    if (!saved) return;
    material.opacity = saved.opacity;
    material.transparent = saved.transparent;
    material.depthWrite = saved.depthWrite;
    material.needsUpdate = true;
    this.obstacleMaterialStates.delete(material);
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}

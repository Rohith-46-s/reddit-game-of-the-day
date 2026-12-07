import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WALK_SPEED } from './constants';
import type { PbrTextureBank } from './textures';

export type CharacterState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'interact'
  | 'mining'
  | 'boarding'
  | 'riding';

export interface CharacterRig {
  group: THREE.Group;
  hipsPivot: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  backpackPivot: THREE.Group;
  leftShoulderPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightShoulderPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  leftHipPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  leftAnklePivot: THREE.Group;
  rightHipPivot: THREE.Group;
  rightKneePivot: THREE.Group;
  rightAnklePivot: THREE.Group;
  pickaxePivot: THREE.Group;
  holsteredPickaxe: THREE.Group;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  // Compatibility aliases kept for external callers / diagnostics
  body: THREE.Object3D;
  head: THREE.Object3D;
  helmet: THREE.Object3D;
  headlamp: THREE.Mesh;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  backpack: THREE.Group;
  pickaxe: THREE.Group;
}

export interface CharacterUpdateOptions {
  /** Current horizontal movement speed in m/s (for smooth walk/run blending). */
  moveSpeed?: number;
  /** Whether the character is touching walkable ground. */
  grounded?: boolean;
  /** Vertical velocity in m/s (positive = rising, negative = falling). */
  verticalVelocity?: number;
  /** Height above ground in metres (used to project & fade the contact shadow). */
  altitude?: number;
  /** Cart ride motion telemetry when seated in the minecart. */
  rideSpeed?: number;
  rideTurn?: number;
  ridePitch?: number;
  rideLateral?: number;
  rideDuck?: number;
  rideJumpHeight?: number;
  rideJumpVel?: number;
  reachSide?: number;
  reachLift?: number;
  rideLookYaw?: number;
  boostFactor?: number;
}

interface MergePart {
  geo: THREE.BufferGeometry;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  keepSource?: boolean;
}

const UPPER_ARM_LEN = 0.25;
const FORE_ARM_LEN = 0.28;

const _mtx = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _eul = new THREE.Euler();
const _scl = new THREE.Vector3();

const _ikToTarget = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikBendRef = new THREE.Vector3();
const _ikUpperDir = new THREE.Vector3();
const _ikForeDir = new THREE.Vector3();
const _ikLocalY = new THREE.Vector3();
const _ikLocalZ = new THREE.Vector3();
const _ikLocalX = new THREE.Vector3();
const _ikBendPlane = new THREE.Vector3();
const _ikBasis = new THREE.Matrix4();

const _rigToTorsoInv = new THREE.Matrix4();
const _hipsMat = new THREE.Matrix4();
const _torsoMat = new THREE.Matrix4();
const _shoulderLocalPos = new THREE.Vector3();
const _targetRigSpace = new THREE.Vector3();
const _targetTorsoSpace = new THREE.Vector3();
const _poleLeft = new THREE.Vector3(-0.4, -0.22, 0.88).normalize();
const _poleRight = new THREE.Vector3(0.4, -0.22, 0.88).normalize();
const _shoulderQuatTarget = new THREE.Quaternion();
const _shoulderEulerTmp = new THREE.Euler(0, 0, 0, 'XYZ');

const std = (color: number, roughness = 0.6, metalness = 0.04) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

function mergeCharacterParts(parts: MergePart[], track: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    const src = part.geo;
    const nonIdx = src.index ? src.toNonIndexed() : src.clone();
    if (!nonIdx.getAttribute('normal')) {
      nonIdx.computeVertexNormals();
    }
    const posAttr = nonIdx.getAttribute('position');
    if (posAttr && !nonIdx.getAttribute('uv')) {
      nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
    }
    for (const key of Object.keys(nonIdx.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        nonIdx.deleteAttribute(key);
      }
    }
    _pos.set(...(part.pos ?? [0, 0, 0]));
    _eul.set(...(part.rot ?? [0, 0, 0]));
    _quat.setFromEuler(_eul);
    _scl.set(...(part.scale ?? [1, 1, 1]));
    _mtx.compose(_pos, _quat, _scl);
    nonIdx.applyMatrix4(_mtx);
    prepared.push(nonIdx);
    if (!part.keepSource) src.dispose();
  }
  const merged = mergeGeometries(prepared, false) ?? new THREE.BoxGeometry(0.1, 0.1, 0.1);
  for (const g of prepared) g.dispose();
  merged.computeBoundingSphere();
  track.push(merged);
  return merged;
}

/**
 * Exact 2-bone analytical IK solver in torsoPivot local space.
 * Assumes resting arm points along -Y and elbow bends toward -Z (+X rotation).
 */
function solveTwoBoneArmIK(
  shoulderPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  l1: number,
  l2: number,
  poleDir: THREE.Vector3,
  outShoulderQuat: THREE.Quaternion,
): number {
  _ikToTarget.subVectors(targetPos, shoulderPos);
  const rawLen = _ikToTarget.length();
  const minD = Math.abs(l1 - l2) + 0.03;
  const maxD = (l1 + l2) * 0.996;
  const d = THREE.MathUtils.clamp(rawLen, minD, maxD);

  if (rawLen > 1e-5) {
    _ikDir.copy(_ikToTarget).multiplyScalar(1 / rawLen);
  } else {
    _ikDir.set(0, -1, 0);
  }

  const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  _ikBendRef.copy(poleDir).addScaledVector(_ikDir, -poleDir.dot(_ikDir));
  if (_ikBendRef.lengthSq() < 1e-6) {
    _ikBendRef.set(0, 0, 1);
  } else {
    _ikBendRef.normalize();
  }

  _ikUpperDir.copy(_ikDir).multiplyScalar(cosA).addScaledVector(_ikBendRef, sinA).normalize();
  _ikForeDir.copy(_ikDir).multiplyScalar(d).addScaledVector(_ikUpperDir, -l1).normalize();

  _ikLocalY.copy(_ikUpperDir).negate();
  _ikBendPlane.copy(_ikForeDir).addScaledVector(_ikUpperDir, -_ikForeDir.dot(_ikUpperDir));
  if (_ikBendPlane.lengthSq() < 1e-6) {
    _ikBendPlane.copy(_ikBendRef).negate();
  } else {
    _ikBendPlane.normalize();
  }
  _ikLocalZ.copy(_ikBendPlane).negate();
  _ikLocalX.crossVectors(_ikLocalY, _ikLocalZ).normalize();
  _ikLocalZ.crossVectors(_ikLocalX, _ikLocalY).normalize();

  _ikBasis.makeBasis(_ikLocalX, _ikLocalY, _ikLocalZ);
  outShoulderQuat.setFromRotationMatrix(_ikBasis);

  return Math.acos(THREE.MathUtils.clamp(_ikUpperDir.dot(_ikForeDir), -1, 1));
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(10, 8, 18, 0.52)');
    grad.addColorStop(0.55, 'rgba(10, 8, 18, 0.22)');
    grad.addColorStop(1, 'rgba(10, 8, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createPickaxeHeadGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.26, -0.02);
  shape.quadraticCurveTo(-0.14, 0.055, 0, 0.06);
  shape.quadraticCurveTo(0.14, 0.055, 0.25, -0.015);
  shape.lineTo(0.27, -0.045);
  shape.quadraticCurveTo(0.14, 0.005, 0, 0.008);
  shape.quadraticCurveTo(-0.14, 0.005, -0.27, -0.045);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.06,
    curveSegments: 5,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  geo.center();
  return geo;
}

export class Character {
  public readonly rig: CharacterRig;
  public readonly group: THREE.Group;
  public state: CharacterState = 'idle';
  public speed = WALK_SPEED;
  public facing = new THREE.Vector3(0, 0, -1);

  private readonly collisionVolume: THREE.Mesh;
  private readonly contactShadow: THREE.Mesh;
  private readonly shadowTexture: THREE.CanvasTexture;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private lampLensMat!: THREE.MeshStandardMaterial;
  private readonly textures: PbrTextureBank | undefined;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly detailLodMeshes: THREE.Object3D[] = [];
  private forceLowDetail = false;

  // Continuous animation clocks & blend weights
  private elapsed = 0;
  private gaitPhase = 0;
  private moveWeight = 0;
  private runWeight = 0;
  private airWeight = 0;
  private rideWeight = 0;
  private mineWeight = 0;
  private interactWeight = 0;
  private boardWeight = 0;

  // Action timers & springs
  private mining = false;
  private mineElapsed = 0;
  private riding = false;
  private boarding = false;
  private boardProgress = 0;
  private interactTimer = 0;
  private celebrateTimer = 0;
  private hitTimer = 0;
  private jumpTakeoffTimer = 0;
  private landSquash = 0;
  private landSquashVel = 0;
  private wasGrounded = true;
  private prevVerticalVel = 0;
  private cutsceneMood: 'none' | 'wave' | 'worried' | 'hug' | 'cheer' = 'none';

  // Idle personality (blinking + curious look-around)
  private blinkCooldown = 2.6;
  private blinkPhase = 0;
  private lookTimer = 1.8;
  private lookTargetYaw = 0;
  private lookTargetPitch = 0;
  private currentLookYaw = 0;
  private currentLookPitch = 0;

  // Smoothed backpack spring
  private packBounce = 0;
  private packBounceVel = 0;
  private prevHipsY = 0.62;

  constructor(textures?: PbrTextureBank) {
    this.textures = textures;
    this.group = new THREE.Group();
    this.group.position.set(0, 1, 0);

    const built = this.buildRig();
    this.rig = built.rig;
    this.rig.group.position.y = -1;
    this.group.add(this.rig.group);

    // Soft grounded contact shadow projected below feet
    this.shadowTexture = createContactShadowTexture();
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    this.ownedMaterials.push(this.shadowMat);
    this.contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), this.shadowMat);
    this.ownedGeometries.push(this.contactShadow.geometry);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(0, -0.98, 0);
    this.contactShadow.renderOrder = 2;
    this.group.add(this.contactShadow);

    // Collision debug capsule (F3)
    const colGeo = new THREE.CapsuleGeometry(0.36, 1.08, 4, 8);
    const colMat = new THREE.MeshBasicMaterial({
      color: 0x62f5c8,
      wireframe: true,
      depthTest: false,
      transparent: true,
      opacity: 0.8,
    });
    this.ownedGeometries.push(colGeo);
    this.ownedMaterials.push(colMat);
    this.collisionVolume = new THREE.Mesh(colGeo, colMat);
    this.collisionVolume.position.y = 0.98;
    this.collisionVolume.visible = false;
    this.collisionVolume.renderOrder = 20;
    this.group.add(this.collisionVolume);
  }

  public setCollisionDebug(enabled: boolean): void {
    this.collisionVolume.visible = enabled;
  }

  public setForceLowDetail(low: boolean): void {
    this.forceLowDetail = low;
    if (low) {
      for (const m of this.detailLodMeshes) {
        m.visible = false;
      }
    }
  }

  public updateLod(camera: THREE.Camera): void {
    this.group.getWorldPosition(_pos);
    const dist = _pos.distanceTo(camera.position);
    const showDetail = !this.forceLowDetail && dist < 24;
    for (const m of this.detailLodMeshes) {
      m.visible = showDetail;
    }
  }

  public getDiagnostics(): { lod0Tris: number; detailMeshesCount: number } {
    let lod0Tris = 0;
    this.rig.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const geo = obj.geometry;
        if (geo.index) {
          lod0Tris += Math.round(geo.index.count / 3);
        } else {
          const pos = geo.getAttribute('position');
          if (pos) lod0Tris += Math.round(pos.count / 3);
        }
      }
    });
    return {
      lod0Tris,
      detailMeshesCount: this.detailLodMeshes.length,
    };
  }

  private addMergedPart(
    parent: THREE.Object3D,
    parts: MergePart[],
    material: THREE.Material,
    isDetail = false,
    castShadow = true,
  ): THREE.Mesh {
    const geo = mergeCharacterParts(parts, this.ownedGeometries);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    if (isDetail) this.detailLodMeshes.push(mesh);
    return mesh;
  }

  private buildRig(): { rig: CharacterRig } {
    const root = new THREE.Group();

    const fabricMaps = this.textures?.fabric
      ? {
          normalMap: this.textures.fabric.normalMap,
          normalScale: new THREE.Vector2(0.45, 0.45),
          roughnessMap: this.textures.fabric.roughnessMap,
        }
      : {};
    const steelMaps = this.textures?.steel
      ? {
          normalMap: this.textures.steel.normalMap,
          normalScale: new THREE.Vector2(0.6, 0.6),
          roughnessMap: this.textures.steel.roughnessMap,
          metalnessMap: this.textures.steel.metalnessMap ?? null,
        }
      : {};

    const orangeSuit = new THREE.MeshStandardMaterial({ color: 0xe85b2a, roughness: 0.64, metalness: 0.03, ...fabricMaps });
    const orangeWarm = new THREE.MeshStandardMaterial({ color: 0xff8e4b, roughness: 0.58, metalness: 0.03, ...fabricMaps });
    const creamSkin = std(0xfaead8, 0.74, 0.01);
    const creamTrim = std(0xfff4e4, 0.52, 0.04);
    const charcoal = new THREE.MeshStandardMaterial({ color: 0x2a3142, roughness: 0.72, metalness: 0.06, ...fabricMaps });
    const gloveCharcoal = new THREE.MeshStandardMaterial({ color: 0x363e52, roughness: 0.62, metalness: 0.08, ...fabricMaps });
    const leatherDark = std(0x3a2726, 0.62, 0.04);
    const brass = std(0xe8b658, 0.25, 0.85);
    const steel = new THREE.MeshStandardMaterial({ color: 0xb2bfd1, roughness: 0.28, metalness: 0.88, ...steelMaps });
    const wood = std(0x835334, 0.82, 0.02);
    const eyeWhite = std(0xfffaf0, 0.2, 0.0);
    const irisOrange = std(0xff5226, 0.22, 0.05);
    const pupilDark = std(0x1a1724, 0.14, 0.05);
    const smileDark = std(0x2e1f24, 0.45, 0.0);
    const cheekBlush = std(0xf49b76, 0.65, 0.0);
    const lampLensMat = new THREE.MeshStandardMaterial({
      color: 0xfff3bc,
      emissive: 0xffa83c,
      emissiveIntensity: 1.9,
      roughness: 0.12,
      metalness: 0.1,
    });
    this.lampLensMat = lampLensMat;
    const badgeGlowMat = new THREE.MeshStandardMaterial({
      color: 0x76eed9,
      emissive: 0x2fd0b2,
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.15,
    });

    this.ownedMaterials.push(
      orangeSuit,
      orangeWarm,
      creamSkin,
      creamTrim,
      charcoal,
      gloveCharcoal,
      leatherDark,
      brass,
      steel,
      wood,
      eyeWhite,
      irisOrange,
      pupilDark,
      smileDark,
      cheekBlush,
      lampLensMat,
      badgeGlowMat,
    );

    const addDynamicMesh = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      parent: THREE.Object3D,
      pos: [number, number, number],
      scale?: [number, number, number],
      rot?: [number, number, number],
    ): THREE.Mesh => {
      this.ownedGeometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...pos);
      if (scale) mesh.scale.set(...scale);
      if (rot) mesh.rotation.set(...rot);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // ── Hips / Pelvis Pivot (y = 0.62) — Consolidated to 4 draw calls ───────
    const hipsPivot = new THREE.Group();
    hipsPivot.position.set(0, 0.62, 0);
    root.add(hipsPivot);

    this.addMergedPart(
      hipsPivot,
      [{ geo: new THREE.CapsuleGeometry(0.28, 0.12, 4, 10), pos: [0, 0.02, 0], scale: [1.08, 0.72, 0.84] }],
      charcoal,
    );
    this.addMergedPart(
      hipsPivot,
      [
        { geo: new THREE.CylinderGeometry(0.325, 0.34, 0.11, 14), pos: [0, 0.05, 0], scale: [1.04, 1, 0.84] },
        { geo: new THREE.BoxGeometry(0.08, 0.07, 0.065), pos: [0, 0.05, -0.282] },
        { geo: new THREE.BoxGeometry(0.11, 0.16, 0.18), pos: [-0.34, 0.01, -0.02] },
        { geo: new THREE.BoxGeometry(0.11, 0.16, 0.18), pos: [0.34, 0.01, -0.02] },
      ],
      leatherDark,
    );
    this.addMergedPart(
      hipsPivot,
      [
        { geo: new THREE.BoxGeometry(0.16, 0.13, 0.05), pos: [0, 0.05, -0.28] },
        { geo: new THREE.SphereGeometry(0.022, 6, 5), pos: [-0.39, 0.04, -0.02] },
        { geo: new THREE.SphereGeometry(0.022, 6, 5), pos: [0.39, 0.04, -0.02] },
      ],
      brass,
      true,
    );
    this.addMergedPart(
      hipsPivot,
      [
        { geo: new THREE.BoxGeometry(0.12, 0.04, 0.16), pos: [-0.34, 0.07, -0.02] },
        { geo: new THREE.BoxGeometry(0.12, 0.04, 0.16), pos: [0.34, 0.07, -0.02] },
      ],
      orangeWarm,
      true,
    );

    // ── Torso Pivot (+0.08) — Consolidated to 4 draw calls ──────────────────
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.08, 0);
    hipsPivot.add(torsoPivot);

    const body = this.addMergedPart(
      torsoPivot,
      [{ geo: new THREE.CapsuleGeometry(0.33, 0.38, 4, 10), pos: [0, 0.29, 0], scale: [1.06, 1.0, 0.82] }],
      orangeSuit,
    );
    this.addMergedPart(
      torsoPivot,
      [
        { geo: new THREE.TorusGeometry(0.22, 0.055, 6, 12), pos: [0, 0.56, 0], scale: [1.05, 0.9, 1], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.BoxGeometry(0.14, 0.16, 0.045), pos: [-0.18, 0.28, -0.26] },
        { geo: new THREE.BoxGeometry(0.14, 0.16, 0.045), pos: [0.18, 0.28, -0.26] },
        { geo: new THREE.BoxGeometry(0.075, 0.48, 0.06), pos: [-0.21, 0.31, -0.18], rot: [-0.14, 0, 0.05] },
        { geo: new THREE.BoxGeometry(0.075, 0.48, 0.06), pos: [0.21, 0.31, -0.18], rot: [-0.14, 0, -0.05] },
        { geo: new THREE.BoxGeometry(0.08, 0.08, 0.34), pos: [-0.21, 0.54, 0.02] },
        { geo: new THREE.BoxGeometry(0.08, 0.08, 0.34), pos: [0.21, 0.54, 0.02] },
      ],
      orangeWarm,
    );
    this.addMergedPart(
      torsoPivot,
      [
        { geo: new THREE.CylinderGeometry(0.32, 0.34, 0.07, 12), pos: [0, 0.03, 0], scale: [1.04, 1, 0.82] },
        { geo: new THREE.BoxGeometry(0.075, 0.48, 0.035), pos: [0, 0.28, -0.275] },
        { geo: new THREE.BoxGeometry(0.15, 0.04, 0.055), pos: [-0.18, 0.35, -0.265] },
        { geo: new THREE.BoxGeometry(0.15, 0.04, 0.055), pos: [0.18, 0.35, -0.265] },
      ],
      creamTrim,
    );
    this.addMergedPart(
      torsoPivot,
      [
        { geo: new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), pos: [0, 0.16, -0.295], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), pos: [0, 0.29, -0.295], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), pos: [0, 0.42, -0.295], rot: [Math.PI / 2, 0, 0] },
      ],
      brass,
      true,
    );

    // ── Backpack Pivot (+Z Back) — Consolidated ─────────────────────────────
    const backpackPivot = new THREE.Group();
    backpackPivot.position.set(0, 0.29, 0.29);
    torsoPivot.add(backpackPivot);

    this.addMergedPart(backpackPivot, [{ geo: new THREE.BoxGeometry(0.5, 0.56, 0.26), pos: [0, 0, 0.08] }], charcoal);
    this.addMergedPart(backpackPivot, [{ geo: new THREE.BoxGeometry(0.44, 0.25, 0.12), pos: [0, -0.13, 0.19] }], orangeSuit);
    this.addMergedPart(
      backpackPivot,
      [
        { geo: new THREE.BoxGeometry(0.45, 0.05, 0.13), pos: [0, -0.01, 0.195] },
        { geo: new THREE.CylinderGeometry(0.065, 0.065, 0.42, 8), pos: [0.3, 0.02, 0.08] },
      ],
      orangeWarm,
    );
    this.addMergedPart(
      backpackPivot,
      [{ geo: new THREE.CylinderGeometry(0.095, 0.095, 0.48, 8), pos: [0, 0.32, 0.08], rot: [0, 0, Math.PI / 2] }],
      creamTrim,
    );
    this.addMergedPart(
      backpackPivot,
      [
        { geo: new THREE.CylinderGeometry(0.102, 0.102, 0.045, 8), pos: [-0.16, 0.32, 0.08], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.102, 0.102, 0.045, 8), pos: [0.16, 0.32, 0.08], rot: [0, 0, Math.PI / 2] },
      ],
      leatherDark,
      true,
    );
    this.addMergedPart(
      backpackPivot,
      [
        { geo: new THREE.BoxGeometry(0.07, 0.07, 0.04), pos: [0, -0.02, 0.26] },
        { geo: new THREE.CylinderGeometry(0.075, 0.075, 0.38, 8), pos: [-0.3, -0.02, 0.08] },
        { geo: new THREE.BoxGeometry(0.18, 0.1, 0.04), pos: [0, 0.12, 0.21] },
      ],
      brass,
    );
    this.addMergedPart(
      backpackPivot,
      [{ geo: new THREE.BoxGeometry(0.13, 0.06, 0.045), pos: [0, 0.12, 0.22] }],
      badgeGlowMat,
      false,
      false,
    );

    // Holstered pickaxe strapped neatly to the backpack while riding
    const holsteredPickaxe = new THREE.Group();
    holsteredPickaxe.position.set(0.04, 0.02, 0.27);
    holsteredPickaxe.rotation.set(0, 0, -0.58);
    holsteredPickaxe.visible = false;
    backpackPivot.add(holsteredPickaxe);
    this.addMergedPart(
      holsteredPickaxe,
      [{ geo: new THREE.CylinderGeometry(0.024, 0.028, 0.68, 7), pos: [0, 0, 0] }],
      wood,
    );
    this.addMergedPart(
      holsteredPickaxe,
      [{ geo: createPickaxeHeadGeometry(), pos: [0, 0.31, 0], rot: [0, 0, 0] }],
      steel,
    );

    // ── Head Pivot (+0.62) — Static features consolidated by material ───────
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.62, 0);
    torsoPivot.add(headPivot);

    const head = this.addMergedPart(
      headPivot,
      [
        { geo: new THREE.CylinderGeometry(0.13, 0.15, 0.14, 8), pos: [0, 0.02, 0] },
        { geo: new THREE.SphereGeometry(0.36, 14, 10), pos: [0, 0.36, 0.01], scale: [1.08, 0.94, 0.92] },
        { geo: new THREE.SphereGeometry(0.105, 8, 6), pos: [-0.37, 0.38, 0.02], scale: [0.75, 1, 0.85] },
        { geo: new THREE.SphereGeometry(0.105, 8, 6), pos: [0.37, 0.38, 0.02], scale: [0.75, 1, 0.85] },
      ],
      creamSkin,
    );
    this.addMergedPart(
      headPivot,
      [
        { geo: new THREE.SphereGeometry(0.06, 6, 5), pos: [-0.39, 0.38, -0.02], scale: [0.55, 0.75, 0.5] },
        { geo: new THREE.SphereGeometry(0.06, 6, 5), pos: [0.39, 0.38, -0.02], scale: [0.55, 0.75, 0.5] },
        { geo: new THREE.SphereGeometry(0.056, 6, 5), pos: [0, 0.315, -0.342], scale: [1.1, 0.78, 0.72] },
      ],
      orangeWarm,
      true,
    );
    this.addMergedPart(
      headPivot,
      [
        { geo: new THREE.SphereGeometry(0.084, 7, 5), pos: [-0.135, 0.39, -0.295], scale: [0.86, 1.04, 0.5] },
        { geo: new THREE.SphereGeometry(0.084, 7, 5), pos: [0.135, 0.39, -0.295], scale: [0.86, 1.04, 0.5] },
        { geo: new THREE.SphereGeometry(0.013, 5, 4), pos: [-0.151, 0.408, -0.352] },
        { geo: new THREE.SphereGeometry(0.013, 5, 4), pos: [0.119, 0.408, -0.352] },
      ],
      eyeWhite,
      true,
    );
    this.addMergedPart(
      headPivot,
      [
        { geo: new THREE.SphereGeometry(0.054, 6, 5), pos: [-0.135, 0.388, -0.324], scale: [0.9, 1, 0.5] },
        { geo: new THREE.SphereGeometry(0.054, 6, 5), pos: [0.135, 0.388, -0.324], scale: [0.9, 1, 0.5] },
      ],
      irisOrange,
      true,
    );
    this.addMergedPart(
      headPivot,
      [
        { geo: new THREE.SphereGeometry(0.032, 6, 5), pos: [-0.135, 0.386, -0.339], scale: [0.9, 1, 0.5] },
        { geo: new THREE.SphereGeometry(0.032, 6, 5), pos: [0.135, 0.386, -0.339], scale: [0.9, 1, 0.5] },
      ],
      pupilDark,
      true,
    );
    this.addMergedPart(
      headPivot,
      [
        { geo: new THREE.SphereGeometry(0.052, 6, 4), pos: [-0.215, 0.295, -0.275], scale: [1, 0.68, 0.45] },
        { geo: new THREE.SphereGeometry(0.052, 6, 4), pos: [0.215, 0.295, -0.275], scale: [1, 0.68, 0.45] },
      ],
      cheekBlush,
      true,
    );
    this.addMergedPart(
      headPivot,
      [{ geo: new THREE.TorusGeometry(0.095, 0.017, 4, 8, Math.PI), pos: [0, 0.248, -0.315], scale: [1, 0.85, 1], rot: [0, 0, Math.PI] }],
      smileDark,
      true,
    );

    // Animated eyelids & eyebrows
    const leftEyelid = addDynamicMesh(
      new THREE.SphereGeometry(0.086, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.52),
      creamSkin,
      headPivot,
      [-0.135, 0.39, -0.295],
      [0.9, 1.06, 0.56],
      [-0.75, 0, 0],
    );
    const rightEyelid = addDynamicMesh(
      new THREE.SphereGeometry(0.086, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.52),
      creamSkin,
      headPivot,
      [0.135, 0.39, -0.295],
      [0.9, 1.06, 0.56],
      [-0.75, 0, 0],
    );
    this.detailLodMeshes.push(leftEyelid, rightEyelid);

    const leftBrow = addDynamicMesh(
      new THREE.CapsuleGeometry(0.016, 0.085, 3, 5),
      leatherDark,
      headPivot,
      [-0.135, 0.485, -0.31],
      undefined,
      [0, 0, Math.PI / 2 + 0.08],
    );
    const rightBrow = addDynamicMesh(
      new THREE.CapsuleGeometry(0.016, 0.085, 3, 5),
      leatherDark,
      headPivot,
      [0.135, 0.485, -0.31],
      undefined,
      [0, 0, Math.PI / 2 - 0.08],
    );
    this.detailLodMeshes.push(leftBrow, rightBrow);

    // ── Miner Helmet + Crest (attached to headPivot) ────────────────────────
    const helmetGroup = new THREE.Group();
    helmetGroup.position.set(0, 0.52, 0.02);
    helmetGroup.rotation.x = 0.14;
    headPivot.add(helmetGroup);

    const helmet = this.addMergedPart(
      helmetGroup,
      [{ geo: new THREE.SphereGeometry(0.425, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), pos: [0, 0.02, 0], scale: [1.06, 0.82, 1.0] }],
      orangeSuit,
    );
    this.addMergedPart(
      helmetGroup,
      [
        { geo: new THREE.CylinderGeometry(0.44, 0.47, 0.065, 12, 1, false, Math.PI * 0.68, Math.PI * 0.64), pos: [0, -0.01, -0.05] },
        { geo: new THREE.CylinderGeometry(0.43, 0.46, 0.09, 10, 1, false, -Math.PI * 0.3, Math.PI * 0.6), pos: [0, -0.04, 0.04] },
      ],
      orangeWarm,
    );
    this.addMergedPart(
      helmetGroup,
      [
        { geo: new THREE.BoxGeometry(0.11, 0.08, 0.68), pos: [0, 0.31, 0.01] },
        { geo: new THREE.SphereGeometry(0.062, 6, 5), pos: [0.08, 0.54, 0.18] },
      ],
      creamTrim,
    );
    this.addMergedPart(
      helmetGroup,
      [
        { geo: new THREE.CylinderGeometry(0.062, 0.062, 0.075, 7), pos: [-0.42, 0.03, 0], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.062, 0.062, 0.075, 7), pos: [0.42, 0.03, 0], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.115, 0.13, 0.12, 10), pos: [0, 0.12, -0.4], rot: [Math.PI / 2, 0, 0] },
      ],
      brass,
    );
    const antennaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.33, 0.05),
      new THREE.Vector3(0, 0.48, 0.12),
      new THREE.Vector3(0.08, 0.54, 0.18),
    ]);
    this.addMergedPart(
      helmetGroup,
      [{ geo: new THREE.TubeGeometry(antennaCurve, 6, 0.022, 5, false) }],
      charcoal,
      true,
    );
    const headlamp = addDynamicMesh(
      new THREE.SphereGeometry(0.095, 8, 6),
      lampLensMat,
      helmetGroup,
      [0, 0.12, -0.46],
      [1, 1, 0.55],
    );

    // ── Arms (Left & Right Shoulder -> Elbow -> Hand, consolidated per pivot) ─
    const buildArm = (side: -1 | 1) => {
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(side * 0.42, 0.47, 0);
      torsoPivot.add(shoulderPivot);

      this.addMergedPart(shoulderPivot, [{ geo: new THREE.SphereGeometry(0.135, 7, 6) }], orangeWarm);
      this.addMergedPart(
        shoulderPivot,
        [{ geo: new THREE.CapsuleGeometry(0.105, 0.16, 3, 7), pos: [0, -0.13, 0] }],
        orangeSuit,
      );

      const elbowPivot = new THREE.Group();
      elbowPivot.position.set(0, -UPPER_ARM_LEN, 0);
      shoulderPivot.add(elbowPivot);

      this.addMergedPart(
        elbowPivot,
        [
          { geo: new THREE.SphereGeometry(0.102, 7, 5) },
          { geo: new THREE.CapsuleGeometry(0.095, 0.13, 3, 7), pos: [0, -0.11, 0] },
        ],
        orangeSuit,
      );
      this.addMergedPart(
        elbowPivot,
        [{ geo: new THREE.CylinderGeometry(0.108, 0.102, 0.055, 7), pos: [0, -0.2, 0] }],
        creamTrim,
      );
      this.addMergedPart(
        elbowPivot,
        [
          { geo: new THREE.SphereGeometry(0.115, 7, 6), pos: [0, -FORE_ARM_LEN, 0], scale: [0.92, 1.05, 0.96] },
          { geo: new THREE.CapsuleGeometry(0.036, 0.05, 2, 5), pos: [-side * 0.075, -0.26, -0.055], rot: [0.4, 0, side * 0.45] },
        ],
        gloveCharcoal,
      );

      return { shoulderPivot, elbowPivot };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);

    // ── Pickaxe attached cleanly inside Right Hand ─────────────────────────
    const pickaxePivot = new THREE.Group();
    pickaxePivot.position.set(0, -0.29, -0.03);
    rightArm.elbowPivot.add(pickaxePivot);

    this.addMergedPart(
      pickaxePivot,
      [{ geo: new THREE.CylinderGeometry(0.026, 0.032, 0.76, 8), pos: [0, 0, -0.22], rot: [Math.PI / 2, 0, 0] }],
      wood,
    );
    this.addMergedPart(
      pickaxePivot,
      [{ geo: new THREE.CylinderGeometry(0.034, 0.034, 0.16, 7), pos: [0, 0, -0.02], rot: [Math.PI / 2, 0, 0] }],
      leatherDark,
      true,
    );
    this.addMergedPart(
      pickaxePivot,
      [{ geo: new THREE.CylinderGeometry(0.044, 0.042, 0.07, 7), pos: [0, 0, -0.56], rot: [Math.PI / 2, 0, 0] }],
      brass,
      true,
    );
    this.addMergedPart(
      pickaxePivot,
      [{ geo: createPickaxeHeadGeometry(), pos: [0, 0, -0.59], rot: [0, Math.PI / 2, 0] }],
      steel,
    );

    // ── Legs (Left & Right Hip -> Knee -> Ankle -> Boot, consolidated) ───────
    const buildLeg = (side: -1 | 1) => {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(side * 0.185, -0.02, 0);
      hipsPivot.add(hipPivot);

      this.addMergedPart(
        hipPivot,
        [
          { geo: new THREE.SphereGeometry(0.135, 7, 5) },
          { geo: new THREE.CapsuleGeometry(0.125, 0.15, 3, 7), pos: [0, -0.13, 0] },
        ],
        charcoal,
      );

      const kneePivot = new THREE.Group();
      kneePivot.position.set(0, -0.26, 0);
      hipPivot.add(kneePivot);

      this.addMergedPart(
        kneePivot,
        [
          { geo: new THREE.SphereGeometry(0.118, 7, 5) },
          { geo: new THREE.CapsuleGeometry(0.11, 0.14, 3, 7), pos: [0, -0.12, 0] },
        ],
        charcoal,
      );
      this.addMergedPart(
        kneePivot,
        [{ geo: new THREE.BoxGeometry(0.14, 0.12, 0.05), pos: [0, 0, -0.11] }],
        orangeWarm,
        true,
      );

      const anklePivot = new THREE.Group();
      anklePivot.position.set(0, -0.24, 0);
      kneePivot.add(anklePivot);

      this.addMergedPart(
        anklePivot,
        [
          { geo: new THREE.CylinderGeometry(0.128, 0.145, 0.08, 7), pos: [0, 0.01, 0] },
          { geo: new THREE.BoxGeometry(0.24, 0.11, 0.3), pos: [0, -0.035, -0.045] },
          { geo: new THREE.SphereGeometry(0.122, 7, 5), pos: [0, -0.04, -0.175], scale: [1, 0.74, 1.02] },
        ],
        leatherDark,
      );
      this.addMergedPart(
        anklePivot,
        [{ geo: new THREE.BoxGeometry(0.15, 0.035, 0.06), pos: [0, 0.015, -0.13] }],
        brass,
        true,
      );
      this.addMergedPart(
        anklePivot,
        [{ geo: new THREE.BoxGeometry(0.255, 0.038, 0.36), pos: [0, -0.082, -0.055] }],
        creamTrim,
      );

      return { hipPivot, kneePivot, anklePivot };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);

    return {
      rig: {
        group: root,
        hipsPivot,
        torsoPivot,
        headPivot,
        backpackPivot,
        leftShoulderPivot: leftArm.shoulderPivot,
        leftElbowPivot: leftArm.elbowPivot,
        rightShoulderPivot: rightArm.shoulderPivot,
        rightElbowPivot: rightArm.elbowPivot,
        leftHipPivot: leftLeg.hipPivot,
        leftKneePivot: leftLeg.kneePivot,
        leftAnklePivot: leftLeg.anklePivot,
        rightHipPivot: rightLeg.hipPivot,
        rightKneePivot: rightLeg.kneePivot,
        rightAnklePivot: rightLeg.anklePivot,
        pickaxePivot,
        holsteredPickaxe,
        leftEyelid,
        rightEyelid,
        leftBrow,
        rightBrow,
        body,
        head,
        helmet,
        headlamp,
        leftArm: leftArm.shoulderPivot,
        rightArm: rightArm.shoulderPivot,
        leftLeg: leftLeg.hipPivot,
        rightLeg: rightLeg.hipPivot,
        backpack: backpackPivot,
        pickaxe: pickaxePivot,
      },
    };
  }

  public setState(state: CharacterState): void {
    this.state = state;
  }

  public setMining(mining: boolean): void {
    if (mining && !this.mining) {
      this.mineElapsed = 0;
    }
    this.mining = mining;
  }

  public setRiding(riding: boolean): void {
    this.riding = riding;
    if (riding) {
      this.boarding = false;
      this.boardProgress = 0;
      this.mining = false;
    }
  }

  public setBoarding(boarding: boolean, progress = 0): void {
    this.boarding = boarding;
    this.boardProgress = THREE.MathUtils.clamp(progress, 0, 1);
    if (boarding) {
      this.mining = false;
    }
  }

  public triggerInteract(): void {
    this.interactTimer = 0.48;
  }

  public triggerCelebrate(): void {
    this.celebrateTimer = 0.55;
  }

  public setCutsceneMood(mood: 'none' | 'wave' | 'worried' | 'hug' | 'cheer'): void {
    this.cutsceneMood = mood;
  }

  public triggerHit(): void {
    this.hitTimer = 0.55;
  }

  public triggerJump(): void {
    this.jumpTakeoffTimer = 0.14;
  }

  public triggerLanding(impactSpeed: number): void {
    const strength = THREE.MathUtils.clamp(impactSpeed / 12, 0.25, 1.0);
    this.landSquashVel = -4.2 * strength;
  }

  public setLampEnabled(enabled: boolean): void {
    this.lampLensMat.emissiveIntensity = enabled ? 1.85 : 0.2;
  }

  public setLampBoost(intensity: number): void {
    this.lampLensMat.emissiveIntensity = 1.2 + intensity * 0.7;
  }

  public getHeadlampWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.rig.headlamp.getWorldPosition(out);
    return out;
  }

  public setFacing(direction: THREE.Vector3): void {
    this.facing.copy(direction);
    this.facing.y = 0;
    if (this.facing.lengthSq() > 0.0001) {
      this.facing.normalize();
    }
  }

  public update(dt: number, movingOrOptions: boolean | CharacterUpdateOptions): void {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.1);
    this.elapsed += safeDt;

    const opts: CharacterUpdateOptions =
      typeof movingOrOptions === 'boolean'
        ? { moveSpeed: movingOrOptions ? this.speed : 0, grounded: true, verticalVelocity: 0, altitude: 0 }
        : movingOrOptions;

    const moveSpeed = opts.moveSpeed ?? 0;
    const grounded = opts.grounded ?? true;
    const verticalVelocity = opts.verticalVelocity ?? 0;
    const altitude = opts.altitude ?? 0;
    const rideSpeed = opts.rideSpeed ?? 0;
    const rideTurn = opts.rideTurn ?? 0;
    const ridePitch = opts.ridePitch ?? 0;
    const rideLateral = opts.rideLateral ?? 0;
    const rideDuck = opts.rideDuck ?? 0;
    const rideJumpHeight = opts.rideJumpHeight ?? 0;
    const rideJumpVel = opts.rideJumpVel ?? 0;
    const reachSide = opts.reachSide ?? 0;
    const reachLift = opts.reachLift ?? 0;
    const rideLookYaw = opts.rideLookYaw ?? 0;
    const boostFactor = opts.boostFactor ?? 0;

    if (this.wasGrounded && !grounded && verticalVelocity > 0.5) {
      this.triggerJump();
    }
    if (!this.wasGrounded && grounded) {
      this.triggerLanding(Math.abs(this.prevVerticalVel));
    }
    this.wasGrounded = grounded;
    this.prevVerticalVel = verticalVelocity;

    const shadowFade = THREE.MathUtils.clamp(1 - altitude / 4.5, 0.12, 1);
    this.contactShadow.visible = !this.riding && !this.boarding;
    this.contactShadow.position.y = -0.985 - altitude;
    const shadowScale = 0.85 + 0.35 * shadowFade;
    this.contactShadow.scale.set(shadowScale, shadowScale, 1);
    this.shadowMat.opacity = 0.52 * shadowFade;

    if (this.jumpTakeoffTimer > 0) this.jumpTakeoffTimer = Math.max(0, this.jumpTakeoffTimer - safeDt);
    if (this.interactTimer > 0) this.interactTimer = Math.max(0, this.interactTimer - safeDt);
    if (this.celebrateTimer > 0) this.celebrateTimer = Math.max(0, this.celebrateTimer - safeDt);
    if (this.hitTimer > 0) this.hitTimer = Math.max(0, this.hitTimer - safeDt);
    if (this.mining) this.mineElapsed += safeDt;

    const squashForce = -110 * this.landSquash - 14 * this.landSquashVel;
    this.landSquashVel += squashForce * safeDt;
    this.landSquash += this.landSquashVel * safeDt;
    if (Math.abs(this.landSquash) < 0.0005 && Math.abs(this.landSquashVel) < 0.005) {
      this.landSquash = 0;
      this.landSquashVel = 0;
    }

    const isMoving = !this.riding && !this.boarding && moveSpeed > 0.25;
    const targetMoveWeight = isMoving && grounded ? THREE.MathUtils.clamp(moveSpeed / 4.5, 0, 1) : 0;
    const targetRunWeight = isMoving && grounded ? THREE.MathUtils.clamp((moveSpeed - 5.2) / 3.2, 0, 1) : 0;
    const targetAirWeight = !this.riding && !this.boarding && !grounded ? 1 : 0;
    const targetRideWeight = this.riding ? 1 : 0;
    const targetBoardWeight = this.boarding ? 1 : 0;
    const targetMineWeight = this.mining ? 1 : 0;
    const targetInteractWeight = this.interactTimer > 0 ? Math.sin((this.interactTimer / 0.48) * Math.PI) : 0;

    this.moveWeight = THREE.MathUtils.damp(this.moveWeight, targetMoveWeight, 12, safeDt);
    this.runWeight = THREE.MathUtils.damp(this.runWeight, targetRunWeight, 10, safeDt);
    this.airWeight = THREE.MathUtils.damp(this.airWeight, targetAirWeight, 16, safeDt);
    this.rideWeight = THREE.MathUtils.damp(this.rideWeight, targetRideWeight, 11, safeDt);
    this.boardWeight = THREE.MathUtils.damp(this.boardWeight, targetBoardWeight, 14, safeDt);
    this.mineWeight = THREE.MathUtils.damp(this.mineWeight, targetMineWeight, 14, safeDt);
    this.interactWeight = THREE.MathUtils.damp(this.interactWeight, targetInteractWeight, 18, safeDt);

    if (this.boarding) this.state = 'boarding';
    else if (this.riding) this.state = 'riding';
    else if (this.mining) this.state = 'mining';
    else if (this.interactTimer > 0) this.state = 'interact';
    else if (!grounded) this.state = 'jump';
    else if (this.runWeight > 0.45) this.state = 'run';
    else if (this.moveWeight > 0.15) this.state = 'walk';
    else this.state = 'idle';

    if (isMoving) {
      const cadence = THREE.MathUtils.lerp(6.4, 11.2, this.runWeight);
      this.gaitPhase += safeDt * cadence;
    } else if (this.moveWeight > 0.04) {
      this.gaitPhase += safeDt * 3.0 * this.moveWeight;
    }

    this.blinkCooldown -= safeDt;
    if (this.blinkCooldown <= 0 && this.blinkPhase <= 0) {
      this.blinkPhase = 1;
      this.blinkCooldown = 2.6 + ((Math.sin(this.elapsed * 3.7) + 1) * 0.5) * 2.6;
    }
    if (this.blinkPhase > 0) {
      this.blinkPhase = Math.max(0, this.blinkPhase - safeDt * 6.5);
    }

    this.lookTimer -= safeDt;
    if (this.lookTimer <= 0) {
      this.lookTimer = 1.6 + ((Math.cos(this.elapsed * 2.3) + 1) * 0.5) * 2.2;
      if (this.moveWeight < 0.15 && !this.mining && !this.boarding) {
        const pick = Math.sin(this.elapsed * 5.1);
        this.lookTargetYaw = Math.abs(pick) > 0.25 ? pick * 0.34 : 0;
        this.lookTargetPitch = Math.cos(this.elapsed * 3.3) * 0.1;
      } else {
        this.lookTargetYaw = 0;
        this.lookTargetPitch = 0;
      }
    }
    if (this.moveWeight > 0.2 || this.mining || this.boarding) {
      this.lookTargetYaw = 0;
      this.lookTargetPitch = 0;
    }
    this.currentLookYaw = THREE.MathUtils.damp(this.currentLookYaw, this.lookTargetYaw, 4.5, safeDt);
    this.currentLookPitch = THREE.MathUtils.damp(this.currentLookPitch, this.lookTargetPitch, 4.5, safeDt);

    // ── Compute Target Poses (Convention: +X swings -Y limb forward toward -Z) ─
    const breath = Math.sin(this.elapsed * 2.1);
    const idleSway = Math.sin(this.elapsed * 1.15);

    let hipsX = 0;
    let hipsY = 0.62 + breath * 0.008;
    let hipsRotX = 0;
    let hipsRotY = idleSway * 0.04;
    let hipsRotZ = idleSway * 0.02;

    let torsoRotX = -0.02 + breath * 0.015;
    let torsoRotY = -idleSway * 0.03;
    let torsoRotZ = -idleSway * 0.015;
    let torsoScaleY = 1 + breath * 0.012;

    let headRotX = this.currentLookPitch + breath * 0.02;
    let headRotY = this.currentLookYaw;
    let headRotZ = -idleSway * 0.025;

    let lShoulderX = 0.06 + breath * 0.02;
    let lShoulderZ = -0.11 - Math.sin(this.elapsed * 1.7) * 0.025;
    let lElbowX = 0.18;

    let rShoulderX = 0.06 + breath * 0.02;
    let rShoulderZ = 0.12 + Math.sin(this.elapsed * 1.7) * 0.025;
    let rElbowX = 0.22;

    let lHipX = 0;
    let lHipZ = -0.04;
    let lKneeX = -0.04;
    let lAnkleX = 0.04;

    let rHipX = 0;
    let rHipZ = 0.04;
    let rKneeX = -0.04;
    let rAnkleX = 0.04;

    let pickRotX = 0.28;
    let pickRotY = 0;
    let pickRotZ = 0.08;

    // 1) Walk & Run Gait Layer
    if (this.moveWeight > 0.001) {
      const w = this.moveWeight;
      const r = this.runWeight;
      const s = Math.sin(this.gaitPhase);
      const c = Math.cos(this.gaitPhase);
      const doubleBob = -Math.cos(this.gaitPhase * 2);

      const strideAmp = THREE.MathUtils.lerp(0.56, 0.92, r);
      const kneeAmp = THREE.MathUtils.lerp(0.68, 1.12, r);
      const bobAmp = THREE.MathUtils.lerp(0.032, 0.068, r);
      const armAmp = THREE.MathUtils.lerp(0.52, 0.92, r);

      hipsY += (doubleBob * bobAmp + r * 0.015) * w;
      hipsRotY = THREE.MathUtils.lerp(hipsRotY, s * (0.09 + r * 0.07), w);
      hipsRotZ = THREE.MathUtils.lerp(hipsRotZ, c * (0.03 + r * 0.03), w);

      torsoRotX = THREE.MathUtils.lerp(torsoRotX, -(0.06 + r * 0.16), w);
      torsoRotY = THREE.MathUtils.lerp(torsoRotY, -s * (0.12 + r * 0.1), w);
      torsoRotZ = THREE.MathUtils.lerp(torsoRotZ, -c * 0.03, w);

      headRotX = THREE.MathUtils.lerp(headRotX, 0.04 + r * 0.12 + doubleBob * 0.025, w);
      headRotY = THREE.MathUtils.lerp(headRotY, s * 0.04, w);

      const lSwing = s * strideAmp;
      const lKneeFlex = -(Math.max(0, -c) * kneeAmp + 0.08 + Math.max(0, lSwing) * 0.2);
      const lAnkleFlex = lSwing * 0.24;

      const rSwing = -s * strideAmp;
      const rKneeFlex = -(Math.max(0, c) * kneeAmp + 0.08 + Math.max(0, rSwing) * 0.2);
      const rAnkleFlex = rSwing * 0.24;

      lHipX = THREE.MathUtils.lerp(lHipX, lSwing, w);
      lKneeX = THREE.MathUtils.lerp(lKneeX, lKneeFlex, w);
      lAnkleX = THREE.MathUtils.lerp(lAnkleX, lAnkleFlex, w);

      rHipX = THREE.MathUtils.lerp(rHipX, rSwing, w);
      rKneeX = THREE.MathUtils.lerp(rKneeX, rKneeFlex, w);
      rAnkleX = THREE.MathUtils.lerp(rAnkleX, rAnkleFlex, w);

      const baseElbow = THREE.MathUtils.lerp(0.32, 0.88, r);
      lShoulderX = THREE.MathUtils.lerp(lShoulderX, -lSwing * armAmp, w);
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, -0.12 - r * 0.08, w);
      lElbowX = THREE.MathUtils.lerp(lElbowX, baseElbow + Math.max(0, -lSwing) * 0.35, w);

      rShoulderX = THREE.MathUtils.lerp(rShoulderX, -rSwing * armAmp * 0.78 + 0.08, w);
      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, 0.14 + r * 0.08, w);
      rElbowX = THREE.MathUtils.lerp(rElbowX, baseElbow + 0.18 + Math.max(0, -rSwing) * 0.28, w);

      pickRotX = THREE.MathUtils.lerp(pickRotX, 0.42 + r * 0.2, w);
    }

    // 2) Jump & Airborne Layer
    if (this.jumpTakeoffTimer > 0) {
      const t = this.jumpTakeoffTimer / 0.14;
      const crouch = Math.sin(t * Math.PI) * 0.75;
      hipsY -= crouch * 0.09;
      torsoRotX -= crouch * 0.12;
      lKneeX -= crouch * 0.55;
      rKneeX -= crouch * 0.55;
      lHipX += crouch * 0.35;
      rHipX += crouch * 0.35;
    }

    if (this.airWeight > 0.001) {
      const aw = this.airWeight;
      const riseFactor = THREE.MathUtils.clamp(verticalVelocity / 7.0, -1, 1);
      const tuck = THREE.MathUtils.clamp((riseFactor + 0.3) * 0.75, 0, 1);

      hipsY = THREE.MathUtils.lerp(hipsY, 0.65 + riseFactor * 0.04, aw);
      torsoRotX = THREE.MathUtils.lerp(torsoRotX, -0.12 + riseFactor * 0.14, aw);
      headRotX = THREE.MathUtils.lerp(headRotX, -riseFactor * 0.14, aw);

      lShoulderX = THREE.MathUtils.lerp(lShoulderX, 0.55 + riseFactor * 0.55, aw);
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, -0.48 + riseFactor * 0.15, aw);
      lElbowX = THREE.MathUtils.lerp(lElbowX, 0.65, aw);

      rShoulderX = THREE.MathUtils.lerp(rShoulderX, 0.35 + riseFactor * 0.45, aw);
      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, 0.44 - riseFactor * 0.12, aw);
      rElbowX = THREE.MathUtils.lerp(rElbowX, 0.55, aw);

      lHipX = THREE.MathUtils.lerp(lHipX, 0.55 * tuck + 0.15, aw);
      lKneeX = THREE.MathUtils.lerp(lKneeX, -0.95 * tuck - 0.22, aw);
      lAnkleX = THREE.MathUtils.lerp(lAnkleX, 0.25, aw);

      rHipX = THREE.MathUtils.lerp(rHipX, 0.28 * tuck - 0.12, aw);
      rKneeX = THREE.MathUtils.lerp(rKneeX, -0.62 * tuck - 0.14, aw);
      rAnkleX = THREE.MathUtils.lerp(rAnkleX, -0.15, aw);
    }

    if (Math.abs(this.landSquash) > 0.001) {
      const sq = -this.landSquash;
      hipsY -= sq * 0.16;
      torsoScaleY *= 1 - sq * 0.08;
      torsoRotX -= sq * 0.22;
      lHipX += sq * 0.42;
      rHipX += sq * 0.42;
      lKneeX -= sq * 0.78;
      rKneeX -= sq * 0.78;
      lAnkleX += sq * 0.34;
      rAnkleX += sq * 0.34;
      lShoulderZ -= sq * 0.25;
      rShoulderZ += sq * 0.25;
    }

    // 3) Interact Reach Layer
    if (this.interactWeight > 0.001) {
      const iw = this.interactWeight;
      torsoRotX = THREE.MathUtils.lerp(torsoRotX, -0.18, iw);
      torsoRotY = THREE.MathUtils.lerp(torsoRotY, -0.14, iw);
      headRotX = THREE.MathUtils.lerp(headRotX, 0.06, iw);
      lShoulderX = THREE.MathUtils.lerp(lShoulderX, 0.95, iw);
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, -0.08, iw);
      lElbowX = THREE.MathUtils.lerp(lElbowX, 0.22, iw);
      rShoulderX = THREE.MathUtils.lerp(rShoulderX, 0.35, iw);
      rElbowX = THREE.MathUtils.lerp(rElbowX, 0.5, iw);
    }

    // 4) Mining Pickaxe Swing Layer
    let browFocus = 0;
    let squint = 0;
    if (this.mineWeight > 0.001) {
      const mw = this.mineWeight;
      const cycle = (this.mineElapsed % 0.72) / 0.72;
      let swing: number;
      let impact = 0;
      if (cycle < 0.38) {
        const u = cycle / 0.38;
        swing = -THREE.MathUtils.smoothstep(u, 0, 1);
      } else if (cycle < 0.58) {
        const u = (cycle - 0.38) / 0.2;
        swing = -1 + 2 * (u * u);
      } else if (cycle < 0.68) {
        const u = (cycle - 0.58) / 0.1;
        swing = 1 - u * 0.12;
        impact = Math.sin(u * Math.PI);
      } else {
        const u = (cycle - 0.68) / 0.32;
        swing = 0.88 * (1 - THREE.MathUtils.smoothstep(u, 0, 1));
      }

      browFocus = mw * 0.85;
      squint = mw * (0.28 + impact * 0.35);

      hipsY = THREE.MathUtils.lerp(hipsY, 0.57 - Math.max(0, swing) * 0.04, mw);
      hipsRotY = THREE.MathUtils.lerp(hipsRotY, -swing * 0.12, mw);
      torsoRotY = THREE.MathUtils.lerp(torsoRotY, -swing * 0.32, mw);
      torsoRotX = THREE.MathUtils.lerp(torsoRotX, -0.14 - swing * 0.26, mw);
      headRotX = THREE.MathUtils.lerp(headRotX, 0.14 + swing * 0.12, mw);
      headRotY = THREE.MathUtils.lerp(headRotY, swing * 0.18, mw);

      lHipX = THREE.MathUtils.lerp(lHipX, 0.26, mw);
      lKneeX = THREE.MathUtils.lerp(lKneeX, -0.38, mw);
      lAnkleX = THREE.MathUtils.lerp(lAnkleX, 0.14, mw);
      rHipX = THREE.MathUtils.lerp(rHipX, -0.22, mw);
      rKneeX = THREE.MathUtils.lerp(rKneeX, -0.32, mw);
      rAnkleX = THREE.MathUtils.lerp(rAnkleX, 0.18, mw);

      rShoulderX = THREE.MathUtils.lerp(rShoulderX, 1.35 - swing * 1.15, mw);
      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, 0.22, mw);
      rElbowX = THREE.MathUtils.lerp(rElbowX, 0.55 - swing * 0.28, mw);
      pickRotX = THREE.MathUtils.lerp(pickRotX, 0.35 + swing * 0.55, mw);
      pickRotZ = THREE.MathUtils.lerp(pickRotZ, 0.04, mw);

      lShoulderX = THREE.MathUtils.lerp(lShoulderX, 0.55 - swing * 0.22, mw);
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, -0.32, mw);
      lElbowX = THREE.MathUtils.lerp(lElbowX, 0.72, mw);
    }

    // 5) Boarding Minecart Layer
    if (this.boardWeight > 0.001) {
      const bw = this.boardWeight;
      const p = this.boardProgress;
      const hop = Math.sin(THREE.MathUtils.clamp((p - 0.12) / 0.62, 0, 1) * Math.PI);
      const sitEase = THREE.MathUtils.smoothstep(p, 0.45, 1.0);

      hipsY = THREE.MathUtils.lerp(hipsY, 0.58 + hop * 0.18 - sitEase * 0.16, bw);
      torsoRotX = THREE.MathUtils.lerp(torsoRotX, -0.18 * hop - 0.12 * sitEase, bw);

      lHipX = THREE.MathUtils.lerp(lHipX, 0.55 * hop + 1.35 * sitEase, bw);
      lKneeX = THREE.MathUtils.lerp(lKneeX, -0.9 * hop - 1.3 * sitEase, bw);
      rHipX = THREE.MathUtils.lerp(rHipX, 0.45 * hop + 1.35 * sitEase, bw);
      rKneeX = THREE.MathUtils.lerp(rKneeX, -0.85 * hop - 1.3 * sitEase, bw);

      lShoulderX = THREE.MathUtils.lerp(lShoulderX, 0.65 * hop + 0.78 * sitEase, bw);
      lShoulderZ = THREE.MathUtils.lerp(lShoulderZ, -0.28 * hop - 0.06 * sitEase, bw);
      lElbowX = THREE.MathUtils.lerp(lElbowX, 0.55, bw);

      rShoulderX = THREE.MathUtils.lerp(rShoulderX, 0.6 * hop + 0.78 * sitEase, bw);
      rShoulderZ = THREE.MathUtils.lerp(rShoulderZ, 0.28 * hop + 0.06 * sitEase, bw);
      rElbowX = THREE.MathUtils.lerp(rElbowX, 0.55, bw);
      pickRotX = THREE.MathUtils.lerp(pickRotX, 0.75, bw);
      pickRotZ = THREE.MathUtils.lerp(pickRotZ, 0.45, bw);
    }

    // 5b) Cutscene Mood Layer (Wave, Worried, Cheer, Hug)
    if (!this.riding && this.cutsceneMood !== 'none') {
      if (this.cutsceneMood === 'wave') {
        const wv = Math.sin(this.elapsed * 9.5) * 0.24;
        rShoulderX = 2.15 + wv;
        rShoulderZ = 0.36;
        rElbowX = 0.45 + wv * 0.4;
        headRotZ = 0.08;
      } else if (this.cutsceneMood === 'cheer') {
        const bounce = Math.abs(Math.sin(this.elapsed * 7.5));
        hipsY += bounce * 0.09;
        lShoulderX = 2.4;
        lShoulderZ = -0.45;
        rShoulderX = 2.4;
        rShoulderZ = 0.45;
        lElbowX = 0.25;
        rElbowX = 0.25;
      } else if (this.cutsceneMood === 'worried') {
        torsoRotX = -0.14;
        lShoulderX = 0.72;
        lShoulderZ = -0.35;
        rShoulderX = 0.72;
        rShoulderZ = 0.35;
        browFocus = 0.9;
      } else if (this.cutsceneMood === 'hug') {
        torsoRotX = 0.22;
        lShoulderX = 1.12;
        lShoulderZ = 0.32;
        lElbowX = 0.65;
        rShoulderX = 1.12;
        rShoulderZ = -0.32;
        rElbowX = 0.65;
        headRotX = 0.14;
      }
    }

    // 6) Riding Minecart Layer (Seated posture + 2-Bone Analytical IK Grip & Reach!)
    let useArmIK = false;
    let ikLeftTargetRig: THREE.Vector3 | null = null;
    let ikRightTargetRig: THREE.Vector3 | null = null;

    if (this.rideWeight > 0.001) {
      const rw = this.rideWeight;
      const speedNorm = THREE.MathUtils.clamp(rideSpeed / 52, 0, 1);
      const railChatter = Math.sin(this.elapsed * (20 + boostFactor * 10)) * 0.014 * speedNorm;
      const sway = Math.sin(this.elapsed * 3.1) * 0.024 * (0.3 + speedNorm);
      const duck = THREE.MathUtils.clamp(rideDuck, 0, 1);
      const jumpArc = THREE.MathUtils.clamp(rideJumpHeight / 1.1, 0, 1);
      const jumpRise = THREE.MathUtils.clamp(rideJumpVel / 9, -1, 1);

      const celebAmt = this.celebrateTimer > 0 ? Math.sin((this.celebrateTimer / 0.55) * Math.PI) : 0;
      const hitAmt = this.hitTimer > 0 ? Math.sin((this.hitTimer / 0.55) * Math.PI) : 0;

      hipsX = THREE.MathUtils.lerp(hipsX, 0, rw);
      hipsY = THREE.MathUtils.lerp(
        hipsY,
        0.44 + railChatter - duck * 0.14 + jumpArc * 0.14,
        rw,
      );
      hipsRotZ = THREE.MathUtils.lerp(hipsRotZ, -rideTurn * 0.3 - rideLateral * 0.18 + sway, rw);
      hipsRotX = THREE.MathUtils.lerp(hipsRotX, ridePitch * 0.2 + hitAmt * 0.18, rw);

      torsoRotX = THREE.MathUtils.lerp(
        torsoRotX,
        -0.22 - speedNorm * 0.08 - boostFactor * 0.1 - duck * 0.62 + ridePitch * 0.22 + hitAmt * 0.24,
        rw,
      );
      torsoRotZ = THREE.MathUtils.lerp(
        torsoRotZ,
        -rideTurn * 0.38 - rideLateral * 0.24 - reachSide * 0.18 - sway * 0.5,
        rw,
      );
      torsoRotY = THREE.MathUtils.lerp(torsoRotY, rideTurn * 0.2 + reachSide * 0.26, rw);

      headRotX = THREE.MathUtils.lerp(
        headRotX,
        0.08 + speedNorm * 0.08 + duck * 0.44 - ridePitch * 0.18 - celebAmt * 0.15 + hitAmt * 0.16,
        rw,
      );
      headRotY = THREE.MathUtils.lerp(
        headRotY,
        rideTurn * 0.35 + rideLookYaw * 0.65 + reachSide * 0.22,
        rw,
      );
      headRotZ = THREE.MathUtils.lerp(headRotZ, -rideTurn * 0.22 - rideLateral * 0.14, rw);

      // Seated thighs forward (+Z -> -Z via +1.36 rad), shins straight down (-1.32 rad)
      lHipX = THREE.MathUtils.lerp(lHipX, 1.36 + duck * 0.22 - jumpArc * 0.34, rw);
      lHipZ = THREE.MathUtils.lerp(lHipZ, -0.08 - jumpArc * 0.1, rw);
      lKneeX = THREE.MathUtils.lerp(lKneeX, -1.32 - duck * 0.24 + jumpArc * 0.22 - Math.max(0, jumpRise) * 0.28, rw);
      lAnkleX = THREE.MathUtils.lerp(lAnkleX, 0.05 + jumpArc * 0.2, rw);

      rHipX = THREE.MathUtils.lerp(rHipX, 1.36 + duck * 0.22 - jumpArc * 0.24, rw);
      rHipZ = THREE.MathUtils.lerp(rHipZ, 0.08 + jumpArc * 0.1, rw);
      rKneeX = THREE.MathUtils.lerp(rKneeX, -1.32 - duck * 0.24 + jumpArc * 0.18 - Math.max(0, jumpRise) * 0.22, rw);
      rAnkleX = THREE.MathUtils.lerp(rAnkleX, 0.05 + jumpArc * 0.2, rw);

      if (hitAmt > 0.02) {
        squint = Math.max(squint, hitAmt * 0.85);
        browFocus = Math.max(browFocus, hitAmt * 0.9);
      }

      // Compute exact IK hand targets in rig.group coordinates!
      // Cart safety grab-bar sits at y_cart = 1.42, z_cart = 0.27, x_cart = ±0.38; character sits at (minerLat, 1.78 + jump*0.72, -0.14)
      if (rw > 0.55) {
        useArmIK = true;
        const barLateralShift = -rideLateral * 0.14;
        const barY = 0.64 - Math.min(0.28, rideJumpHeight * 0.45);
        const barZ = -0.41;

        const leftBarTarget = new THREE.Vector3(-0.38 + barLateralShift, barY, barZ);
        const rightBarTarget = new THREE.Vector3(0.38 + barLateralShift, barY, barZ);

        // Blend toward jump airtime balance
        if (jumpArc > 0.05) {
          leftBarTarget.lerp(new THREE.Vector3(-0.56, 1.02 + jumpRise * 0.14, -0.26), jumpArc * 0.85);
          rightBarTarget.lerp(new THREE.Vector3(0.56, 1.02 + jumpRise * 0.14, -0.26), jumpArc * 0.85);
        }

        // Blend toward directional collectible reach
        const reachLeft = THREE.MathUtils.clamp(-reachSide, 0, 1);
        const reachRight = THREE.MathUtils.clamp(reachSide, 0, 1);
        const reachCenterHigh = THREE.MathUtils.clamp(reachLift * (1 - Math.abs(reachSide)), 0, 1);
        if (reachLeft > 0.05 || reachCenterHigh > 0.05) {
          const w = Math.max(reachLeft, reachCenterHigh);
          leftBarTarget.lerp(
            new THREE.Vector3(-0.74 * reachLeft - 0.3 * reachCenterHigh, 0.92 + reachLift * 0.34, -0.36),
            w,
          );
        }
        if (reachRight > 0.05) {
          rightBarTarget.lerp(new THREE.Vector3(0.74, 0.92 + reachLift * 0.34, -0.36), reachRight);
        }

        // Rare pickup celebration fist pump
        if (celebAmt > 0.02) {
          leftBarTarget.lerp(new THREE.Vector3(-0.46, 1.44, -0.22), celebAmt);
        }

        // Obstacle crash impact brace
        if (hitAmt > 0.02) {
          leftBarTarget.lerp(new THREE.Vector3(-0.24, 0.96, -0.34), hitAmt);
          rightBarTarget.lerp(new THREE.Vector3(0.24, 0.96, -0.34), hitAmt);
        }

        ikLeftTargetRig = leftBarTarget;
        ikRightTargetRig = rightBarTarget;
      }

      // Pickaxe tucked downward along right seat/lap, completely clear of helmet and grab-bar
      pickRotX = THREE.MathUtils.lerp(pickRotX, -1.24, rw);
      pickRotY = THREE.MathUtils.lerp(pickRotY, 0.18, rw);
      pickRotZ = THREE.MathUtils.lerp(pickRotZ, -0.22, rw);
    }

    // ── Secondary Backpack Spring Physics ──────────────────────────────────
    const verticalAccel = (hipsY - this.prevHipsY) / safeDt;
    this.prevHipsY = hipsY;
    const packTarget = THREE.MathUtils.clamp(-verticalAccel * 0.08, -0.06, 0.06);
    const packForce = -130 * (this.packBounce - packTarget) - 13 * this.packBounceVel;
    this.packBounceVel += packForce * safeDt;
    this.packBounce += this.packBounceVel * safeDt;

    // ── Apply Smooth Frame-Rate-Independent Joint Damping ──────────────────
    const jLambda = 20;
    const r = this.rig;

    r.hipsPivot.position.x = THREE.MathUtils.damp(r.hipsPivot.position.x, hipsX, jLambda, safeDt);
    r.hipsPivot.position.y = THREE.MathUtils.damp(r.hipsPivot.position.y, hipsY, jLambda, safeDt);
    r.hipsPivot.rotation.x = THREE.MathUtils.damp(r.hipsPivot.rotation.x, hipsRotX, jLambda, safeDt);
    r.hipsPivot.rotation.y = THREE.MathUtils.damp(r.hipsPivot.rotation.y, hipsRotY, jLambda, safeDt);
    r.hipsPivot.rotation.z = THREE.MathUtils.damp(r.hipsPivot.rotation.z, hipsRotZ, jLambda, safeDt);

    r.torsoPivot.rotation.x = THREE.MathUtils.damp(r.torsoPivot.rotation.x, torsoRotX, jLambda, safeDt);
    r.torsoPivot.rotation.y = THREE.MathUtils.damp(r.torsoPivot.rotation.y, torsoRotY, jLambda, safeDt);
    r.torsoPivot.rotation.z = THREE.MathUtils.damp(r.torsoPivot.rotation.z, torsoRotZ, jLambda, safeDt);
    r.torsoPivot.scale.y = THREE.MathUtils.damp(r.torsoPivot.scale.y, torsoScaleY, 16, safeDt);

    r.headPivot.rotation.x = THREE.MathUtils.damp(r.headPivot.rotation.x, headRotX, 16, safeDt);
    r.headPivot.rotation.y = THREE.MathUtils.damp(r.headPivot.rotation.y, headRotY, 14, safeDt);
    r.headPivot.rotation.z = THREE.MathUtils.damp(r.headPivot.rotation.z, headRotZ, 16, safeDt);

    r.backpackPivot.position.y = 0.29 + this.packBounce;
    r.backpackPivot.rotation.x = THREE.MathUtils.damp(
      r.backpackPivot.rotation.x,
      0.03 + this.runWeight * 0.14 - this.packBounce * 2.2,
      18,
      safeDt,
    );

    if (useArmIK && ikLeftTargetRig && ikRightTargetRig) {
      // Transform rig-space IK targets into current damped torsoPivot local space
      r.hipsPivot.updateMatrix();
      r.torsoPivot.updateMatrix();
      _hipsMat.copy(r.hipsPivot.matrix);
      _torsoMat.copy(r.torsoPivot.matrix);
      _rigToTorsoInv.multiplyMatrices(_hipsMat, _torsoMat).invert();

      const alphaArm = 1 - Math.exp(-22 * safeDt);

      _targetRigSpace.copy(ikLeftTargetRig);
      _targetTorsoSpace.copy(_targetRigSpace).applyMatrix4(_rigToTorsoInv);
      _shoulderLocalPos.copy(r.leftShoulderPivot.position);
      const lIkElbow = solveTwoBoneArmIK(
        _shoulderLocalPos,
        _targetTorsoSpace,
        UPPER_ARM_LEN,
        FORE_ARM_LEN,
        _poleLeft,
        _shoulderQuatTarget,
      );
      r.leftShoulderPivot.quaternion.slerp(_shoulderQuatTarget, alphaArm);
      r.leftElbowPivot.rotation.x = THREE.MathUtils.damp(r.leftElbowPivot.rotation.x, lIkElbow, 22, safeDt);

      _targetRigSpace.copy(ikRightTargetRig);
      _targetTorsoSpace.copy(_targetRigSpace).applyMatrix4(_rigToTorsoInv);
      _shoulderLocalPos.copy(r.rightShoulderPivot.position);
      const rIkElbow = solveTwoBoneArmIK(
        _shoulderLocalPos,
        _targetTorsoSpace,
        UPPER_ARM_LEN,
        FORE_ARM_LEN,
        _poleRight,
        _shoulderQuatTarget,
      );
      r.rightShoulderPivot.quaternion.slerp(_shoulderQuatTarget, alphaArm);
      r.rightElbowPivot.rotation.x = THREE.MathUtils.damp(r.rightElbowPivot.rotation.x, rIkElbow, 22, safeDt);
    } else {
      const alphaArm = 1 - Math.exp(-jLambda * safeDt);
      _shoulderEulerTmp.set(lShoulderX, 0, lShoulderZ);
      _shoulderQuatTarget.setFromEuler(_shoulderEulerTmp);
      r.leftShoulderPivot.quaternion.slerp(_shoulderQuatTarget, alphaArm);
      r.leftElbowPivot.rotation.x = THREE.MathUtils.damp(r.leftElbowPivot.rotation.x, lElbowX, jLambda, safeDt);

      _shoulderEulerTmp.set(rShoulderX, 0, rShoulderZ);
      _shoulderQuatTarget.setFromEuler(_shoulderEulerTmp);
      r.rightShoulderPivot.quaternion.slerp(_shoulderQuatTarget, alphaArm);
      r.rightElbowPivot.rotation.x = THREE.MathUtils.damp(r.rightElbowPivot.rotation.x, rElbowX, jLambda, safeDt);
    }

    const stowPickaxe = this.rideWeight >= 0.55;
    r.pickaxePivot.visible = !stowPickaxe;
    r.holsteredPickaxe.visible = stowPickaxe;
    r.pickaxePivot.rotation.x = THREE.MathUtils.damp(r.pickaxePivot.rotation.x, pickRotX, jLambda, safeDt);
    r.pickaxePivot.rotation.y = THREE.MathUtils.damp(r.pickaxePivot.rotation.y, pickRotY, jLambda, safeDt);
    r.pickaxePivot.rotation.z = THREE.MathUtils.damp(r.pickaxePivot.rotation.z, pickRotZ, jLambda, safeDt);

    r.leftHipPivot.rotation.x = THREE.MathUtils.damp(r.leftHipPivot.rotation.x, lHipX, jLambda, safeDt);
    r.leftHipPivot.rotation.z = THREE.MathUtils.damp(r.leftHipPivot.rotation.z, lHipZ, jLambda, safeDt);
    r.leftKneePivot.rotation.x = THREE.MathUtils.damp(r.leftKneePivot.rotation.x, lKneeX, jLambda, safeDt);
    r.leftAnklePivot.rotation.x = THREE.MathUtils.damp(r.leftAnklePivot.rotation.x, lAnkleX, jLambda, safeDt);

    r.rightHipPivot.rotation.x = THREE.MathUtils.damp(r.rightHipPivot.rotation.x, rHipX, jLambda, safeDt);
    r.rightHipPivot.rotation.z = THREE.MathUtils.damp(r.rightHipPivot.rotation.z, rHipZ, jLambda, safeDt);
    r.rightKneePivot.rotation.x = THREE.MathUtils.damp(r.rightKneePivot.rotation.x, rKneeX, jLambda, safeDt);
    r.rightAnklePivot.rotation.x = THREE.MathUtils.damp(r.rightAnklePivot.rotation.x, rAnkleX, jLambda, safeDt);

    const blinkAmt = Math.sin(this.blinkPhase * Math.PI);
    const lidPitch = -0.75 + Math.max(blinkAmt * 1.15, squint * 0.45);
    r.leftEyelid.rotation.x = lidPitch;
    r.rightEyelid.rotation.x = lidPitch;

    const jumpRaise = this.airWeight * 0.025;
    r.leftBrow.position.y = 0.485 + jumpRaise - browFocus * 0.015;
    r.rightBrow.position.y = 0.485 + jumpRaise - browFocus * 0.015;
    r.leftBrow.rotation.z = Math.PI / 2 + 0.08 - browFocus * 0.34;
    r.rightBrow.rotation.z = Math.PI / 2 - 0.08 + browFocus * 0.34;
  }

  public dispose(): void {
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.shadowTexture.dispose();
    this.group.clear();
  }
}

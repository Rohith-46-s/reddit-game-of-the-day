import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PbrTextureBank } from './textures';

export interface TrainKinematicsInput {
  dt: number;
  distanceDelta: number;
  rideSpeed: number;
  boosting: boolean;
  inWater: boolean;
  turnRate: number;
  pitch: number;
  landingImpulse?: number;
}

export interface TrainDiagnostics {
  locoLod0Tris: number;
  cartLod0Tris: number;
  totalLod0Tris: number;
  lodLevels: { loco: number; cart: number };
}

interface MergePart {
  geo: THREE.BufferGeometry;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  keepSource?: boolean;
}

const _mtx = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _eul = new THREE.Euler();
const _scl = new THREE.Vector3();

const _cartHitchWorld = new THREE.Vector3();
const _locoHitchWorld = new THREE.Vector3();
const _couplerDir = new THREE.Vector3();

function countMeshTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const geo = obj.geometry;
      if (geo.index) {
        tris += Math.round(geo.index.count / 3);
      } else {
        const pos = geo.getAttribute('position');
        if (pos) tris += Math.round(pos.count / 3);
      }
    }
  });
  return tris;
}

function normalizeAndMergeParts(parts: MergePart[], track: THREE.BufferGeometry[]): THREE.BufferGeometry {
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

    // Keep strictly matching core attributes so mergeGeometries never fails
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

    if (!part.keepSource) {
      src.dispose();
    }
  }

  const merged = mergeGeometries(prepared, false) ?? new THREE.BoxGeometry(0.1, 0.1, 0.1);
  for (const g of prepared) g.dispose();
  merged.computeBoundingSphere();
  track.push(merged);
  return merged;
}

/** Sculpted Lathe profile for flanged steel rail wheels (centered along Y, rotated onto X). */
function createFlangedWheelProfile(
  treadRadius: number,
  flangeRadius: number,
  width: number,
  radialSegments: number,
  flangeOnNegY: boolean,
): { bodyGeo: THREE.BufferGeometry; rimGeo: THREE.BufferGeometry } {
  const hw = width * 0.5;
  const dir = flangeOnNegY ? -1 : 1;

  // Inner dark iron spoked/dished web
  const webPts = [
    new THREE.Vector2(0.06, -hw * 0.72),
    new THREE.Vector2(treadRadius * 0.34, -hw * 0.72),
    new THREE.Vector2(treadRadius * 0.42, -hw * 0.34),
    new THREE.Vector2(treadRadius * 0.78, -hw * 0.36),
    new THREE.Vector2(treadRadius * 0.84, -hw * 0.88),
    new THREE.Vector2(treadRadius * 0.84, hw * 0.88),
    new THREE.Vector2(treadRadius * 0.78, hw * 0.36),
    new THREE.Vector2(treadRadius * 0.42, hw * 0.34),
    new THREE.Vector2(treadRadius * 0.34, hw * 0.72),
    new THREE.Vector2(0.06, hw * 0.72),
  ];
  const bodyGeo = new THREE.LatheGeometry(webPts, radialSegments);

  // Machined steel outer tire + inner track flange
  const fy0 = dir * (hw * 0.55);
  const fy1 = dir * (hw + 0.032);
  const rimPts =
    dir < 0
      ? [
          new THREE.Vector2(treadRadius * 0.83, -hw),
          new THREE.Vector2(flangeRadius, fy1),
          new THREE.Vector2(flangeRadius - 0.015, fy0),
          new THREE.Vector2(treadRadius, -hw * 0.38),
          new THREE.Vector2(treadRadius, hw),
          new THREE.Vector2(treadRadius * 0.83, hw),
          new THREE.Vector2(treadRadius * 0.83, -hw),
        ]
      : [
          new THREE.Vector2(treadRadius * 0.83, -hw),
          new THREE.Vector2(treadRadius, -hw),
          new THREE.Vector2(treadRadius, hw * 0.38),
          new THREE.Vector2(flangeRadius - 0.015, fy0),
          new THREE.Vector2(flangeRadius, fy1),
          new THREE.Vector2(treadRadius * 0.83, hw),
          new THREE.Vector2(treadRadius * 0.83, -hw),
        ];
  const rimGeo = new THREE.LatheGeometry(rimPts, radialSegments);

  return { bodyGeo, rimGeo };
}

function createExtrudedCowcatcherFrame(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-1.02, 0);
  shape.lineTo(0, 0.78);
  shape.lineTo(1.02, 0);
  shape.lineTo(0.84, -0.04);
  shape.lineTo(0, 0.58);
  shape.lineTo(-0.84, -0.04);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createCabCanopyGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-1.08, 0);
  shape.quadraticCurveTo(0, 0.28, 1.08, 0);
  shape.lineTo(1.06, -0.09);
  shape.quadraticCurveTo(0, 0.17, -1.06, -0.09);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.96,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createCartArmorSideGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-1.12, -0.26);
  shape.lineTo(1.12, -0.26);
  shape.lineTo(1.06, 0.34);
  shape.lineTo(0.68, 0.34);
  shape.lineTo(0.45, 0.24);
  shape.lineTo(-0.55, 0.24);
  shape.lineTo(-0.76, 0.38);
  shape.lineTo(-1.08, 0.38);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createTorpedoPontoonGeometry(length: number, radius: number, segments: number): THREE.BufferGeometry {
  const half = length * 0.5;
  const pts = [
    new THREE.Vector2(0.001, -half - 0.18),
    new THREE.Vector2(radius * 0.62, -half - 0.06),
    new THREE.Vector2(radius, -half + 0.14),
    new THREE.Vector2(radius, half - 0.28),
    new THREE.Vector2(radius * 0.72, half + 0.05),
    new THREE.Vector2(0.001, half + 0.34),
  ];
  return new THREE.LatheGeometry(pts, segments);
}

export class MineCoasterTrain {
  public readonly cartGroup = new THREE.Group();
  public readonly cartBodyPivot = new THREE.Group();
  public readonly locoGroup = new THREE.Group();
  public readonly locoBodyPivot = new THREE.Group();
  public readonly couplerGroup = new THREE.Group();

  private readonly locoHeadlampAnchor = new THREE.Object3D();
  private readonly locoStackAnchor = new THREE.Object3D();
  private readonly cartRearAnchor = new THREE.Object3D();

  private readonly locoLod = new THREE.LOD();
  private readonly cartLod = new THREE.LOD();

  // Animated running gear
  private readonly locoAxles: THREE.Group[] = [];
  private readonly cartAxles: THREE.Group[] = [];
  private readonly locoCouplingRods: Array<{ mesh: THREE.Mesh; side: -1 | 1 }> = [];
  private readonly locoMainRods: Array<{ mesh: THREE.Mesh; crosshead: THREE.Mesh; side: -1 | 1 }> = [];

  // Deployable hydro pontoons
  private readonly pontoonNodes: Array<{
    obj: THREE.Object3D;
    side: -1 | 0 | 1;
    retractOffset: THREE.Vector3;
    deployOffset: THREE.Vector3;
    retractScale: number;
  }> = [];

  private boostGlowMat!: THREE.MeshStandardMaterial;
  private headlampMat!: THREE.MeshStandardMaterial;
  private fireboxMat!: THREE.MeshStandardMaterial;
  private contactShadowTex: THREE.CanvasTexture | null = null;
  private cartContactShadow: THREE.Mesh | null = null;
  private locoContactShadow: THREE.Mesh | null = null;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  // Mechanical kinematics & spring suspension state
  private locoWheelTheta = 0;
  private cartWheelTheta = 0;
  private suspensionHeave = 0;
  private suspensionHeaveVel = 0;
  private suspensionPitch = 0;
  private suspensionPitchVel = 0;
  private suspensionRoll = 0;
  private suspensionRollVel = 0;
  private prevTrackPitch = 0;
  private pontoonDeploy = 0;
  private waterModeTarget = false;
  private engineTremorClock = 0;

  private locoLod0Tris = 0;
  private cartLod0Tris = 0;

  constructor(textures?: PbrTextureBank) {
    this.buildTrain(textures);
  }

  private buildTrain(textures?: PbrTextureBank): void {
    const steelMaps = textures?.steel
      ? {
          normalMap: textures.steel.normalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughnessMap: textures.steel.roughnessMap,
          metalnessMap: textures.steel.metalnessMap ?? null,
        }
      : {};
    const woodMaps = textures?.wood
      ? {
          map: textures.wood.map,
          normalMap: textures.wood.normalMap,
          normalScale: new THREE.Vector2(0.7, 0.7),
          roughnessMap: textures.wood.roughnessMap,
        }
      : {};
    const fabricMaps = textures?.fabric
      ? {
          normalMap: textures.fabric.normalMap,
          normalScale: new THREE.Vector2(0.5, 0.5),
          roughnessMap: textures.fabric.roughnessMap,
        }
      : {};

    const darkIron = new THREE.MeshStandardMaterial({
      color: 0x313846,
      roughness: 0.42,
      metalness: 0.82,
      ...steelMaps,
    });
    const steelTrim = new THREE.MeshStandardMaterial({
      color: 0xbcc7d8,
      map: textures?.steel.map ?? null,
      roughness: 0.25,
      metalness: 0.9,
      ...steelMaps,
    });
    const paintedOrange = new THREE.MeshPhysicalMaterial({
      color: 0xe85e2a,
      roughness: 0.34,
      metalness: 0.24,
      clearcoat: 0.62,
      clearcoatRoughness: 0.2,
      ...steelMaps,
    });
    const brass = new THREE.MeshStandardMaterial({
      color: 0xe8b85a,
      roughness: 0.24,
      metalness: 0.88,
      ...steelMaps,
    });
    const wood = new THREE.MeshStandardMaterial({
      color: 0xb68664,
      roughness: 0.82,
      metalness: 0.02,
      ...woodMaps,
    });
    const leather = new THREE.MeshStandardMaterial({
      color: 0x4b2f2a,
      roughness: 0.68,
      metalness: 0.04,
      ...fabricMaps,
    });

    this.boostGlowMat = new THREE.MeshStandardMaterial({
      color: 0x7cf5ff,
      emissive: 0x22cbe8,
      emissiveIntensity: 1.5,
      roughness: 0.16,
      metalness: 0.1,
    });
    this.headlampMat = new THREE.MeshStandardMaterial({
      color: 0xffe89c,
      emissive: 0xffa838,
      emissiveIntensity: 2.4,
      roughness: 0.14,
    });
    this.fireboxMat = new THREE.MeshStandardMaterial({
      color: 0xff924a,
      emissive: 0xff4d16,
      emissiveIntensity: 1.85,
      roughness: 0.25,
    });
    const pontoonMat = new THREE.MeshPhysicalMaterial({
      color: 0x22d3ee,
      roughness: 0.2,
      metalness: 0.22,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
    });
    const pontoonTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.32,
      metalness: 0.16,
    });

    this.ownedMaterials.push(
      darkIron,
      steelTrim,
      paintedOrange,
      brass,
      wood,
      leather,
      this.boostGlowMat,
      this.headlampMat,
      this.fireboxMat,
      pontoonMat,
      pontoonTrimMat,
    );

    // ── 1) BUILD MINER COASTER CART (cartGroup + cartBodyPivot) ──────────────
    this.cartGroup.add(this.cartBodyPivot);
    this.cartBodyPivot.add(this.cartLod);

    const cartLod0 = this.buildCartLod0(darkIron, steelTrim, paintedOrange, brass, wood, leather);
    const cartLod1 = this.buildCartLod1(darkIron, steelTrim, paintedOrange, brass, wood);
    const cartLod2 = this.buildCartLod2(darkIron, paintedOrange);
    this.cartLod0Tris = countMeshTriangles(cartLod0);

    this.cartLod.addLevel(cartLod0, 0);
    this.cartLod.addLevel(cartLod1, 36);
    this.cartLod.addLevel(cartLod2, 78);

    this.buildCartAxles(darkIron, steelTrim, brass);

    this.cartRearAnchor.position.set(0, 0.42, -1.28);
    this.cartBodyPivot.add(this.cartRearAnchor);

    // ── 2) BUILD LEAD CRYSTAL-STEAM LOCOMOTIVE (locoGroup + locoBodyPivot) ───
    this.locoGroup.add(this.locoBodyPivot);
    this.locoBodyPivot.add(this.locoLod);

    const locoLod0 = this.buildLocoLod0(darkIron, steelTrim, paintedOrange, brass, wood);
    const locoLod1 = this.buildLocoLod1(darkIron, steelTrim, paintedOrange, brass);
    const locoLod2 = this.buildLocoLod2(darkIron, paintedOrange);
    this.locoLod0Tris = countMeshTriangles(locoLod0);

    this.locoLod.addLevel(locoLod0, 0);
    this.locoLod.addLevel(locoLod1, 38);
    this.locoLod.addLevel(locoLod2, 82);

    this.buildLocoRunningGear(darkIron, steelTrim, brass);

    this.locoHeadlampAnchor.position.set(0, 1.32, 2.02);
    this.locoBodyPivot.add(this.locoHeadlampAnchor);
    this.locoStackAnchor.position.set(0, 2.46, 0.94);
    this.locoBodyPivot.add(this.locoStackAnchor);

    // ── 3) ARTICULATED COUPLER DRAWBAR ───────────────────────────────────────
    const drawbarParts: MergePart[] = [
      { geo: new THREE.BoxGeometry(0.18, 0.11, 1.0), pos: [0, 0, 0] },
      { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.16, 10), pos: [0, 0, -0.46] },
      { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.16, 10), pos: [0, 0, 0.46] },
    ];
    const drawbarMesh = new THREE.Mesh(
      normalizeAndMergeParts(drawbarParts, this.ownedGeometries),
      steelTrim,
    );
    drawbarMesh.castShadow = true;
    drawbarMesh.receiveShadow = true;
    this.couplerGroup.add(drawbarMesh);

    const clevisRingGeo = new THREE.TorusGeometry(0.1, 0.032, 6, 12);
    const clevisMerged = normalizeAndMergeParts(
      [
        { geo: clevisRingGeo, pos: [0, 0, -0.46], rot: [Math.PI / 2, 0, 0], keepSource: true },
        { geo: clevisRingGeo, pos: [0, 0, 0.46], rot: [Math.PI / 2, 0, 0] },
      ],
      this.ownedGeometries,
    );
    const clevisMesh = new THREE.Mesh(clevisMerged, darkIron);
    this.couplerGroup.add(clevisMesh);

    // ── 4) DEPLOYABLE WONDERLA HYDRO-FLUME PONTOONS ──────────────────────────
    this.buildHydroPontoons(pontoonMat, pontoonTrimMat);

    // ── 5) SOFT LOW-TIER CONTACT SHADOW BLOBS ────────────────────────────────
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      if (ctx) {
        const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
        g.addColorStop(0, 'rgba(10, 12, 16, 0.54)');
        g.addColorStop(0.55, 'rgba(10, 12, 16, 0.26)');
        g.addColorStop(1, 'rgba(10, 12, 16, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 64);
      }
      const tex = new THREE.CanvasTexture(c);
      this.contactShadowTex = tex;
      const blobMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      });
      this.ownedMaterials.push(blobMat);
      const cartShadowGeo = new THREE.PlaneGeometry(2.35, 2.75);
      const locoShadowGeo = new THREE.PlaneGeometry(2.55, 3.6);
      this.ownedGeometries.push(cartShadowGeo, locoShadowGeo);

      const cartBlob = new THREE.Mesh(cartShadowGeo, blobMat);
      cartBlob.rotation.x = -Math.PI / 2;
      cartBlob.position.set(0, 0.04, 0);
      cartBlob.renderOrder = 2;
      cartBlob.visible = false;
      this.cartGroup.add(cartBlob);
      this.cartContactShadow = cartBlob;

      const locoBlob = new THREE.Mesh(locoShadowGeo, blobMat);
      locoBlob.rotation.x = -Math.PI / 2;
      locoBlob.position.set(0, 0.04, 0.1);
      locoBlob.renderOrder = 2;
      locoBlob.visible = false;
      this.locoGroup.add(locoBlob);
      this.locoContactShadow = locoBlob;
    }
  }

  private addMergedGroupMesh(
    parent: THREE.Group,
    parts: MergePart[],
    material: THREE.Material,
    castShadow = true,
  ): THREE.Mesh {
    const geo = normalizeAndMergeParts(parts, this.ownedGeometries);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private buildCartLod0(
    darkIron: THREE.Material,
    steelTrim: THREE.Material,
    paintedOrange: THREE.Material,
    brass: THREE.Material,
    wood: THREE.Material,
    leather: THREE.Material,
  ): THREE.Group {
    const group = new THREE.Group();

    const darkParts: MergePart[] = [
      // Underframe floor deck & twin axle bogie beams
      { geo: new THREE.BoxGeometry(2.06, 0.18, 2.26), pos: [0, 0.54, 0] },
      { geo: new THREE.BoxGeometry(1.94, 0.62, 0.22), pos: [0, 0.95, 1.04] },
      { geo: new THREE.BoxGeometry(1.94, 0.72, 0.22), pos: [0, 1.0, -1.04] },
      // Front bumper coupling pocket
      { geo: new THREE.BoxGeometry(0.46, 0.2, 0.24), pos: [0, 0.52, 1.16] },
    ];
    for (const side of [-1, 1]) {
      darkParts.push({
        geo: createCartArmorSideGeometry(),
        pos: [side * 0.96, 0.94, 0],
        rot: [0, Math.PI / 2, 0],
      });
      // Axlebox journal brackets + bogie hangers
      for (const z of [-0.74, 0.74]) {
        darkParts.push({ geo: new THREE.BoxGeometry(0.24, 0.28, 0.3), pos: [side * 0.94, 0.38, z] });
      }
    }
    this.addMergedGroupMesh(group, darkParts, darkIron);

    // Painted orange armor trim, sloped nose shield, bumper band & padded backrest shell
    const orangeParts: MergePart[] = [
      { geo: new THREE.BoxGeometry(2.16, 0.14, 2.34), pos: [0, 0.63, 0] },
      { geo: new THREE.BoxGeometry(1.42, 0.36, 0.32), pos: [0, 0.98, 0.88], rot: [-0.36, 0, 0] },
      { geo: new THREE.BoxGeometry(1.18, 0.52, 0.16), pos: [0, 1.22, -0.54] },
      { geo: new THREE.BoxGeometry(0.62, 0.22, 0.18), pos: [0, 1.54, -0.52] },
    ];
    this.addMergedGroupMesh(group, orangeParts, paintedOrange);

    // Brushed steel ribs, suspension coils, grab-bar stanchions & rear booster bells
    const nozzlePts = [
      new THREE.Vector2(0.11, -0.14),
      new THREE.Vector2(0.17, -0.02),
      new THREE.Vector2(0.22, 0.14),
      new THREE.Vector2(0.18, 0.14),
      new THREE.Vector2(0.12, -0.14),
    ];
    const nozzleGeo = new THREE.LatheGeometry(nozzlePts, 14);
    const steelParts: MergePart[] = [];
    for (const side of [-1, 1]) {
      for (const rz of [-0.74, 0, 0.74]) {
        steelParts.push({ geo: new THREE.BoxGeometry(0.16, 0.52, 0.11), pos: [side * 1.0, 0.95, rz] });
      }
      // Suspension coil springs over bogies
      for (const z of [-0.74, 0.74]) {
        steelParts.push({
          geo: new THREE.CylinderGeometry(0.085, 0.085, 0.18, 10),
          pos: [side * 0.84, 0.48, z],
        });
      }
      // Stanchions supporting the cockpit IK safety grab-bar
      steelParts.push({
        geo: new THREE.CylinderGeometry(0.036, 0.042, 0.42, 8),
        pos: [side * 0.4, 1.24, 0.36],
        rot: [-0.36, 0, 0],
      });
    }
    for (const tx of [-0.54, 0.54]) {
      steelParts.push({
        geo: nozzleGeo.clone(),
        pos: [tx, 0.88, -1.16],
        rot: [-Math.PI / 2, 0, 0],
      });
    }
    nozzleGeo.dispose();
    this.addMergedGroupMesh(group, steelParts, steelTrim);

    // Brass safety roll-rails, front grab-bar (IK target at y=1.42, z=0.27), dashboard bezel & rivets
    const grabCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.48, 1.28, 0.42),
      new THREE.Vector3(-0.4, 1.42, 0.27),
      new THREE.Vector3(0, 1.44, 0.24),
      new THREE.Vector3(0.4, 1.42, 0.27),
      new THREE.Vector3(0.48, 1.28, 0.42),
    ]);
    const brassParts: MergePart[] = [
      { geo: new THREE.TubeGeometry(grabCurve, 18, 0.038, 8, false) },
      { geo: new THREE.BoxGeometry(1.78, 0.14, 0.24), pos: [0, 1.28, 1.03] },
      { geo: new THREE.CylinderGeometry(0.11, 0.12, 0.08, 12), pos: [0, 1.18, 0.74], rot: [0.65, 0, 0] },
    ];
    for (const side of [-1, 1]) {
      brassParts.push({ geo: new THREE.BoxGeometry(0.17, 0.1, 2.2), pos: [side * 0.98, 1.26, 0] });
    }
    this.addMergedGroupMesh(group, brassParts, brass);

    // Oak seat frame & cushioned leather pads
    this.addMergedGroupMesh(
      group,
      [{ geo: new THREE.BoxGeometry(1.22, 0.14, 0.64), pos: [0, 0.88, -0.18] }],
      wood,
    );
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.BoxGeometry(1.12, 0.12, 0.54), pos: [0, 0.96, -0.18] },
        { geo: new THREE.BoxGeometry(1.04, 0.42, 0.1), pos: [0, 1.22, -0.46] },
      ],
      leather,
    );

    // Emissive rear thruster cores + dashboard dial glow
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.SphereGeometry(0.11, 8, 6), pos: [-0.54, 0.88, -1.24] },
        { geo: new THREE.SphereGeometry(0.11, 8, 6), pos: [0.54, 0.88, -1.24] },
        { geo: new THREE.CylinderGeometry(0.08, 0.08, 0.03, 12), pos: [0, 1.2, 0.71], rot: [0.65, 0, 0] },
      ],
      this.boostGlowMat,
      false,
    );

    return group;
  }

  private buildCartLod1(
    darkIron: THREE.Material,
    steelTrim: THREE.Material,
    paintedOrange: THREE.Material,
    brass: THREE.Material,
    wood: THREE.Material,
  ): THREE.Group {
    const group = new THREE.Group();
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.BoxGeometry(2.08, 0.2, 2.26), pos: [0, 0.54, 0] },
        { geo: new THREE.BoxGeometry(0.14, 0.58, 2.15), pos: [-0.98, 0.96, 0] },
        { geo: new THREE.BoxGeometry(0.14, 0.58, 2.15), pos: [0.98, 0.96, 0] },
        { geo: new THREE.BoxGeometry(1.96, 0.62, 0.22), pos: [0, 0.95, 1.04] },
        { geo: new THREE.BoxGeometry(1.96, 0.72, 0.22), pos: [0, 1.0, -1.04] },
      ],
      darkIron,
    );
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.BoxGeometry(2.16, 0.14, 2.34), pos: [0, 0.62, 0] },
        { geo: new THREE.BoxGeometry(1.16, 0.52, 0.16), pos: [0, 1.22, -0.52] },
      ],
      paintedOrange,
    );
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.BoxGeometry(0.18, 0.1, 2.2), pos: [-0.98, 1.26, 0] },
        { geo: new THREE.BoxGeometry(0.18, 0.1, 2.2), pos: [0.98, 1.26, 0] },
        { geo: new THREE.BoxGeometry(0.92, 0.08, 0.08), pos: [0, 1.42, 0.27] },
      ],
      brass,
    );
    this.addMergedGroupMesh(
      group,
      [{ geo: new THREE.BoxGeometry(1.18, 0.16, 0.62), pos: [0, 0.92, -0.18] }],
      wood,
    );
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.CylinderGeometry(0.16, 0.2, 0.24, 8), pos: [-0.54, 0.88, -1.16], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.CylinderGeometry(0.16, 0.2, 0.24, 8), pos: [0.54, 0.88, -1.16], rot: [Math.PI / 2, 0, 0] },
      ],
      steelTrim,
    );
    return group;
  }

  private buildCartLod2(darkIron: THREE.Material, paintedOrange: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    this.addMergedGroupMesh(
      group,
      [{ geo: new THREE.BoxGeometry(2.05, 0.82, 2.25), pos: [0, 0.88, 0] }],
      darkIron,
      false,
    );
    this.addMergedGroupMesh(
      group,
      [{ geo: new THREE.BoxGeometry(2.14, 0.22, 2.34), pos: [0, 0.62, 0] }],
      paintedOrange,
      false,
    );
    return group;
  }

  private buildCartAxles(darkIron: THREE.Material, steelTrim: THREE.Material, brass: THREE.Material): void {
    const { bodyGeo, rimGeo } = createFlangedWheelProfile(0.28, 0.325, 0.15, 18, true);
    const bodyNeg = bodyGeo.clone();
    const rimNeg = rimGeo.clone();

    for (const z of [-0.74, 0.74]) {
      const axle = new THREE.Group();
      axle.position.set(0, 0.32, z);

      const wheelBodyMerged = normalizeAndMergeParts(
        [
          { geo: bodyNeg.clone(), pos: [-0.94, 0, 0], rot: [0, 0, -Math.PI / 2] },
          { geo: bodyNeg.clone(), pos: [0.94, 0, 0], rot: [0, 0, Math.PI / 2] },
        ],
        this.ownedGeometries,
      );
      const wheelBodyMesh = new THREE.Mesh(wheelBodyMerged, darkIron);
      wheelBodyMesh.castShadow = true;
      axle.add(wheelBodyMesh);

      const steelParts: MergePart[] = [
        { geo: new THREE.CylinderGeometry(0.068, 0.068, 1.92, 10), rot: [0, 0, Math.PI / 2] },
        { geo: rimNeg.clone(), pos: [-0.94, 0, 0], rot: [0, 0, -Math.PI / 2] },
        { geo: rimNeg.clone(), pos: [0.94, 0, 0], rot: [0, 0, Math.PI / 2] },
      ];
      const wheelRimMesh = new THREE.Mesh(
        normalizeAndMergeParts(steelParts, this.ownedGeometries),
        steelTrim,
      );
      wheelRimMesh.castShadow = true;
      axle.add(wheelRimMesh);

      const hubMesh = new THREE.Mesh(
        normalizeAndMergeParts(
          [
            { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.18, 10), pos: [-0.94, 0, 0], rot: [0, 0, Math.PI / 2] },
            { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.18, 10), pos: [0.94, 0, 0], rot: [0, 0, Math.PI / 2] },
            // Off-center crank stud bolt so wheel spin is visibly crisp!
            { geo: new THREE.BoxGeometry(0.06, 0.11, 0.07), pos: [-1.02, 0.12, 0] },
            { geo: new THREE.BoxGeometry(0.06, 0.11, 0.07), pos: [1.02, 0.12, 0] },
          ],
          this.ownedGeometries,
        ),
        brass,
      );
      axle.add(hubMesh);

      this.cartGroup.add(axle);
      this.cartAxles.push(axle);
    }

    bodyGeo.dispose();
    rimGeo.dispose();
    bodyNeg.dispose();
    rimNeg.dispose();
  }

  private buildLocoLod0(
    darkIron: THREE.Material,
    steelTrim: THREE.Material,
    paintedOrange: THREE.Material,
    brass: THREE.Material,
    wood: THREE.Material,
  ): THREE.Group {
    const group = new THREE.Group();

    // Sculpted boiler barrel + tapered smokebox + nose dish via LatheGeometry
    const boilerPts = [
      new THREE.Vector2(0.01, -1.04),
      new THREE.Vector2(0.7, -1.04),
      new THREE.Vector2(0.72, 0.45),
      new THREE.Vector2(0.73, 0.48),
      new THREE.Vector2(0.7, 1.24),
      new THREE.Vector2(0.62, 1.38),
      new THREE.Vector2(0.32, 1.49),
      new THREE.Vector2(0.01, 1.52),
    ];
    const stackPts = [
      new THREE.Vector2(0.16, 0),
      new THREE.Vector2(0.18, 0.24),
      new THREE.Vector2(0.24, 0.56),
      new THREE.Vector2(0.31, 0.68),
      new THREE.Vector2(0.25, 0.7),
      new THREE.Vector2(0.14, 0.66),
      new THREE.Vector2(0.13, 0.1),
    ];
    const bezelPts = [
      new THREE.Vector2(0.11, -0.14),
      new THREE.Vector2(0.16, -0.02),
      new THREE.Vector2(0.19, 0.12),
      new THREE.Vector2(0.14, 0.14),
      new THREE.Vector2(0.1, 0.04),
    ];

    const darkParts: MergePart[] = [
      // Heavy chassis bed + side frame beams + rear bumper
      { geo: new THREE.BoxGeometry(2.14, 0.24, 2.98), pos: [0, 0.56, 0] },
      { geo: new THREE.BoxGeometry(0.16, 0.28, 3.02), pos: [-0.96, 0.42, 0] },
      { geo: new THREE.BoxGeometry(0.16, 0.28, 3.02), pos: [0.96, 0.42, 0] },
      // Smokebox front & bell smokestack
      { geo: new THREE.CylinderGeometry(0.71, 0.72, 0.68, 20), pos: [0, 1.24, 1.02], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.LatheGeometry(stackPts, 18), pos: [0, 1.72, 0.96] },
      // Cowcatcher main chevron frame + slanted guard ribs
      { geo: createExtrudedCowcatcherFrame(), pos: [0, 0.42, 1.74], rot: [Math.PI / 2 + 0.34, 0, 0] },
      // Front steam cylinder blocks (left & right)
      { geo: new THREE.CylinderGeometry(0.24, 0.24, 0.68, 14), pos: [-1.02, 0.38, 1.06], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(0.24, 0.24, 0.68, 14), pos: [1.02, 0.38, 1.06], rot: [Math.PI / 2, 0, 0] },
      // Cab inner bulkhead shadow frame
      { geo: new THREE.BoxGeometry(1.78, 0.96, 0.16), pos: [0, 1.22, -0.72] },
    ];
    // Cowcatcher guard bars
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.24;
      const zFront = 1.96 - Math.abs(i) * 0.12;
      darkParts.push({
        geo: new THREE.BoxGeometry(0.06, 0.48, 0.08),
        pos: [x, 0.44, zFront],
        rot: [-0.52, i * -0.14, 0],
      });
    }
    this.addMergedGroupMesh(group, darkParts, darkIron);

    // Painted orange boiler shell, cab, fenders & stepped steam dome
    const domePts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.27, 0),
      new THREE.Vector2(0.27, 0.2),
      new THREE.Vector2(0.22, 0.3),
      new THREE.Vector2(0.12, 0.35),
      new THREE.Vector2(0.01, 0.37),
    ];
    const orangeParts: MergePart[] = [
      { geo: new THREE.LatheGeometry(boilerPts, 20), pos: [0, 1.24, 0.28], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.BoxGeometry(2.24, 0.12, 3.06), pos: [0, 0.68, 0] },
      { geo: new THREE.LatheGeometry(domePts, 14), pos: [0, 1.88, 0.38] },
      // Cab walls & sculpted arched canopy
      { geo: new THREE.BoxGeometry(0.18, 0.94, 0.78), pos: [-0.92, 1.18, -1.04] },
      { geo: new THREE.BoxGeometry(0.18, 0.94, 0.78), pos: [0.92, 1.18, -1.04] },
      { geo: new THREE.BoxGeometry(1.96, 0.56, 0.2), pos: [0, 0.98, -1.36] },
      { geo: createCabCanopyGeometry(), pos: [0, 1.76, -1.04] },
    ];
    this.addMergedGroupMesh(group, orangeParts, paintedOrange);

    // Brushed steel running boards, slide bars, valve chests & cab grab handles
    const railCurveL = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.78, 1.38, 1.28),
      new THREE.Vector3(-0.78, 1.38, 0.35),
      new THREE.Vector3(-0.82, 1.28, -0.58),
    ]);
    const railCurveR = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.78, 1.38, 1.28),
      new THREE.Vector3(0.78, 1.38, 0.35),
      new THREE.Vector3(0.82, 1.28, -0.58),
    ]);
    const steelParts: MergePart[] = [
      { geo: new THREE.TubeGeometry(railCurveL, 14, 0.028, 6, false) },
      { geo: new THREE.TubeGeometry(railCurveR, 14, 0.028, 6, false) },
      // Smokebox door handle & center bolt
      { geo: new THREE.CylinderGeometry(0.28, 0.32, 0.12, 14), pos: [0, 1.24, 1.74], rot: [Math.PI / 2, 0, 0] },
    ];
    for (const side of [-1, 1]) {
      // Running boards along boiler sides
      steelParts.push({ geo: new THREE.BoxGeometry(0.24, 0.06, 2.15), pos: [side * 0.96, 0.84, 0.28] });
      // Crosshead slide guide bars connecting cylinder block -> guide yoke
      steelParts.push({ geo: new THREE.BoxGeometry(0.06, 0.06, 0.82), pos: [side * 1.05, 0.44, 0.52] });
      steelParts.push({ geo: new THREE.BoxGeometry(0.06, 0.06, 0.82), pos: [side * 1.05, 0.28, 0.52] });
      steelParts.push({ geo: new THREE.BoxGeometry(0.14, 0.38, 0.12), pos: [side * 1.02, 0.46, 0.16] });
      // Bogie suspension coil housings
      for (const z of [-1.05, 0, 1.05]) {
        steelParts.push({ geo: new THREE.CylinderGeometry(0.08, 0.08, 0.18, 8), pos: [side * 0.85, 0.48, z] });
      }
    }
    this.addMergedGroupMesh(group, steelParts, steelTrim);

    // Brass boiler bands, smokestack crown, dome collar, headlamp bezels, crystal cage, hugging steam pipes & cab trim
    const steamPipeL = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.24, 1.96, 0.38),
      new THREE.Vector3(-0.68, 1.56, 0.72),
      new THREE.Vector3(-0.76, 1.12, 0.96),
      new THREE.Vector3(-0.98, 0.56, 1.04),
    ]);
    const steamPipeR = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.24, 1.96, 0.38),
      new THREE.Vector3(0.68, 1.56, 0.72),
      new THREE.Vector3(0.76, 1.12, 0.96),
      new THREE.Vector3(0.98, 0.56, 1.04),
    ]);
    const brassParts: MergePart[] = [
      { geo: new THREE.BoxGeometry(2.02, 0.12, 0.18), pos: [0, 0.69, 1.54] },
      { geo: new THREE.TorusGeometry(0.27, 0.045, 8, 18), pos: [0, 2.38, 0.96], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.TorusGeometry(0.27, 0.032, 6, 14), pos: [0, 1.96, 0.38], rot: [Math.PI / 2, 0, 0] },
      { geo: new THREE.CylinderGeometry(0.32, 0.36, 0.32, 8), pos: [0, 1.88, -0.08] },
      { geo: new THREE.TubeGeometry(steamPipeL, 14, 0.04, 7, false) },
      { geo: new THREE.TubeGeometry(steamPipeR, 14, 0.04, 7, false) },
      { geo: new THREE.BoxGeometry(2.14, 0.08, 0.98), pos: [0, 1.73, -1.04] },
      // Upper central brow headlamp bezel
      { geo: new THREE.LatheGeometry(bezelPts, 14), pos: [0, 1.66, 1.58], rot: [Math.PI / 2, 0, 0] },
    ];
    for (const bz of [-0.46, 0.06, 0.58, 1.18]) {
      brassParts.push({
        geo: new THREE.CylinderGeometry(0.728, 0.728, 0.085, 20, 1, true),
        pos: [0, 1.24, bz],
        rot: [Math.PI / 2, 0, 0],
      });
    }
    for (const hx of [-0.54, 0.54]) {
      brassParts.push({
        geo: new THREE.LatheGeometry(bezelPts, 14),
        pos: [hx, 1.12, 1.5],
        rot: [Math.PI / 2, 0, 0],
      });
    }
    this.addMergedGroupMesh(group, brassParts, brass);

    // Timber cab coal bunker deck
    this.addMergedGroupMesh(
      group,
      [{ geo: new THREE.BoxGeometry(1.58, 0.16, 0.58), pos: [0, 0.8, -1.08] }],
      wood,
    );

    // Emissive Redstone-Crystal core + twin headlamps + brow lamp
    this.addMergedGroupMesh(
      group,
      [{ geo: new THREE.OctahedronGeometry(0.3, 0), pos: [0, 2.15, -0.08] }],
      this.boostGlowMat,
      false,
    );
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.SphereGeometry(0.125, 10, 8), pos: [-0.54, 1.12, 1.62] },
        { geo: new THREE.SphereGeometry(0.125, 10, 8), pos: [0.54, 1.12, 1.62] },
        { geo: new THREE.SphereGeometry(0.12, 10, 8), pos: [0, 1.66, 1.7] },
      ],
      this.headlampMat,
      false,
    );
    // Warm cab firebox glow
    this.addMergedGroupMesh(
      group,
      [{ geo: new THREE.BoxGeometry(0.46, 0.3, 0.08), pos: [0, 0.98, -0.66] }],
      this.fireboxMat,
      false,
    );

    return group;
  }

  private buildLocoLod1(
    darkIron: THREE.Material,
    steelTrim: THREE.Material,
    paintedOrange: THREE.Material,
    brass: THREE.Material,
  ): THREE.Group {
    const group = new THREE.Group();
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.BoxGeometry(2.14, 0.24, 2.95), pos: [0, 0.56, 0] },
        { geo: new THREE.CylinderGeometry(0.24, 0.17, 0.64, 10), pos: [0, 1.98, 0.92] },
        { geo: new THREE.ConeGeometry(0.95, 0.9, 4), pos: [0, 0.45, 1.72], scale: [1.15, 0.65, 1], rot: [Math.PI / 2, Math.PI / 4, 0] },
      ],
      darkIron,
    );
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.BoxGeometry(2.24, 0.12, 3.05), pos: [0, 0.68, 0] },
        { geo: new THREE.CylinderGeometry(0.68, 0.72, 2.05, 12), pos: [0, 1.24, 0.34], rot: [Math.PI / 2, 0, 0] },
        { geo: new THREE.SphereGeometry(0.68, 12, 8), pos: [0, 1.24, 1.32], scale: [1, 1, 0.5] },
        { geo: new THREE.BoxGeometry(2.0, 0.95, 0.72), pos: [0, 1.2, -1.04] },
      ],
      paintedOrange,
    );
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.BoxGeometry(2.0, 0.14, 0.18), pos: [0, 0.68, 1.56] },
        { geo: new THREE.BoxGeometry(2.14, 0.12, 0.86), pos: [0, 1.72, -1.04] },
        { geo: new THREE.CylinderGeometry(0.32, 0.36, 0.34, 8), pos: [0, 1.88, -0.05] },
      ],
      brass,
    );
    this.addMergedGroupMesh(
      group,
      [{ geo: new THREE.OctahedronGeometry(0.28, 0), pos: [0, 2.14, -0.05] }],
      this.boostGlowMat,
      false,
    );
    void steelTrim;
    return group;
  }

  private buildLocoLod2(darkIron: THREE.Material, paintedOrange: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.BoxGeometry(2.14, 0.42, 3.1), pos: [0, 0.56, 0.08] },
        { geo: new THREE.CylinderGeometry(0.22, 0.18, 0.6, 8), pos: [0, 1.98, 0.92] },
      ],
      darkIron,
      false,
    );
    this.addMergedGroupMesh(
      group,
      [
        { geo: new THREE.BoxGeometry(1.5, 0.95, 2.1), pos: [0, 1.22, 0.32] },
        { geo: new THREE.BoxGeometry(2.02, 1.1, 0.78), pos: [0, 1.28, -1.04] },
      ],
      paintedOrange,
      false,
    );
    return group;
  }

  private buildLocoRunningGear(darkIron: THREE.Material, steelTrim: THREE.Material, brass: THREE.Material): void {
    const { bodyGeo, rimGeo } = createFlangedWheelProfile(0.32, 0.368, 0.15, 20, true);

    for (const z of [-1.05, 0, 1.05]) {
      const axle = new THREE.Group();
      axle.position.set(0, 0.36, z);

      const bodyMesh = new THREE.Mesh(
        normalizeAndMergeParts(
          [
            { geo: bodyGeo.clone(), pos: [-0.95, 0, 0], rot: [0, 0, -Math.PI / 2] },
            { geo: bodyGeo.clone(), pos: [0.95, 0, 0], rot: [0, 0, Math.PI / 2] },
          ],
          this.ownedGeometries,
        ),
        darkIron,
      );
      bodyMesh.castShadow = true;
      axle.add(bodyMesh);

      const rimMesh = new THREE.Mesh(
        normalizeAndMergeParts(
          [
            { geo: new THREE.CylinderGeometry(0.08, 0.08, 1.96, 10), rot: [0, 0, Math.PI / 2] },
            { geo: rimGeo.clone(), pos: [-0.95, 0, 0], rot: [0, 0, -Math.PI / 2] },
            { geo: rimGeo.clone(), pos: [0.95, 0, 0], rot: [0, 0, Math.PI / 2] },
          ],
          this.ownedGeometries,
        ),
        steelTrim,
      );
      rimMesh.castShadow = true;
      axle.add(rimMesh);

      const crankStudMesh = new THREE.Mesh(
        normalizeAndMergeParts(
          [
            { geo: new THREE.CylinderGeometry(0.12, 0.12, 0.17, 10), pos: [-0.95, 0, 0], rot: [0, 0, Math.PI / 2] },
            { geo: new THREE.CylinderGeometry(0.12, 0.12, 0.17, 10), pos: [0.95, 0, 0], rot: [0, 0, Math.PI / 2] },
            // Left & right quartered crank bosses (90° offset: left at +Z, right at +Y)
            { geo: new THREE.CylinderGeometry(0.042, 0.042, 0.09, 8), pos: [-1.04, 0, 0.135], rot: [0, 0, Math.PI / 2] },
            { geo: new THREE.CylinderGeometry(0.042, 0.042, 0.09, 8), pos: [1.04, 0.135, 0], rot: [0, 0, Math.PI / 2] },
          ],
          this.ownedGeometries,
        ),
        brass,
      );
      axle.add(crankStudMesh);

      this.locoGroup.add(axle);
      this.locoAxles.push(axle);
    }

    bodyGeo.dispose();
    rimGeo.dispose();

    // Animated Coupling Rods + Slider-Crank Main Connecting Rods + Reciprocating Crossheads
    const couplingGeo = normalizeAndMergeParts(
      [
        { geo: new THREE.BoxGeometry(0.065, 0.075, 2.22), pos: [0, 0, 0] },
        { geo: new THREE.CylinderGeometry(0.055, 0.055, 0.075, 8), pos: [0, 0, -1.05], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.055, 0.055, 0.075, 8), pos: [0, 0, 0], rot: [0, 0, Math.PI / 2] },
        { geo: new THREE.CylinderGeometry(0.055, 0.055, 0.075, 8), pos: [0, 0, 1.05], rot: [0, 0, Math.PI / 2] },
      ],
      this.ownedGeometries,
    );
    const mainRodGeo = new THREE.BoxGeometry(0.055, 0.065, 1.05);
    const crossheadGeo = normalizeAndMergeParts(
      [
        { geo: new THREE.BoxGeometry(0.11, 0.15, 0.18), pos: [0, 0, 0] },
        { geo: new THREE.CylinderGeometry(0.032, 0.032, 0.55, 8), pos: [0, 0, 0.34], rot: [Math.PI / 2, 0, 0] },
      ],
      this.ownedGeometries,
    );
    this.ownedGeometries.push(mainRodGeo);

    for (const side of [-1, 1] as const) {
      const couplingRod = new THREE.Mesh(couplingGeo, steelTrim);
      couplingRod.position.set(side * 1.07, 0.36, 0);
      couplingRod.castShadow = true;
      this.locoGroup.add(couplingRod);
      this.locoCouplingRods.push({ mesh: couplingRod, side });

      const mainRod = new THREE.Mesh(mainRodGeo, brass);
      mainRod.position.set(side * 1.12, 0.36, 0.52);
      mainRod.castShadow = true;
      this.locoGroup.add(mainRod);

      const crosshead = new THREE.Mesh(crossheadGeo, steelTrim);
      crosshead.position.set(side * 1.05, 0.36, 0.72);
      crosshead.castShadow = true;
      this.locoGroup.add(crosshead);

      this.locoMainRods.push({ mesh: mainRod, crosshead, side });
    }
  }

  private buildHydroPontoons(pontoonMat: THREE.Material, pontoonTrimMat: THREE.Material): void {
    const cartPodGeo = createTorpedoPontoonGeometry(2.15, 0.24, 12);
    const locoPodGeo = createTorpedoPontoonGeometry(2.85, 0.26, 12);

    for (const side of [-1, 1] as const) {
      const cartPodGroup = new THREE.Group();
      this.addMergedGroupMesh(
        cartPodGroup,
        [{ geo: cartPodGeo.clone(), rot: [Math.PI / 2, 0, 0] }],
        pontoonMat,
      );
      this.addMergedGroupMesh(
        cartPodGroup,
        [{ geo: new THREE.BoxGeometry(0.12, 0.16, 1.95), pos: [side * 0.16, 0.06, 0] }],
        pontoonTrimMat,
      );
      cartPodGroup.visible = false;
      this.cartBodyPivot.add(cartPodGroup);
      this.pontoonNodes.push({
        obj: cartPodGroup,
        side,
        retractOffset: new THREE.Vector3(side * 0.92, 0.56, 0),
        deployOffset: new THREE.Vector3(side * 1.24, 0.4, 0),
        retractScale: 0.45,
      });

      const locoPodGroup = new THREE.Group();
      this.addMergedGroupMesh(
        locoPodGroup,
        [{ geo: locoPodGeo.clone(), rot: [Math.PI / 2, 0, 0] }],
        pontoonMat,
      );
      this.addMergedGroupMesh(
        locoPodGroup,
        [{ geo: new THREE.BoxGeometry(0.12, 0.16, 2.55), pos: [side * 0.17, 0.06, 0] }],
        pontoonTrimMat,
      );
      locoPodGroup.visible = false;
      this.locoBodyPivot.add(locoPodGroup);
      this.pontoonNodes.push({
        obj: locoPodGroup,
        side,
        retractOffset: new THREE.Vector3(side * 0.96, 0.58, 0.12),
        deployOffset: new THREE.Vector3(side * 1.28, 0.42, 0.12),
        retractScale: 0.45,
      });
    }

    cartPodGeo.dispose();
    locoPodGeo.dispose();

    const bowProwGeo = new THREE.ConeGeometry(1.12, 1.08, 4);
    this.ownedGeometries.push(bowProwGeo);
    const bowProw = new THREE.Mesh(bowProwGeo, pontoonMat);
    bowProw.rotation.set(Math.PI / 2, Math.PI / 4, 0);
    bowProw.scale.set(1.2, 0.56, 1.0);
    bowProw.visible = false;
    this.locoBodyPivot.add(bowProw);
    this.pontoonNodes.push({
      obj: bowProw,
      side: 0,
      retractOffset: new THREE.Vector3(0, 0.58, 1.56),
      deployOffset: new THREE.Vector3(0, 0.5, 1.94),
      retractScale: 0.4,
    });
  }

  public setWaterBoatMode(active: boolean): void {
    this.waterModeTarget = active;
    if (active) {
      for (const n of this.pontoonNodes) n.obj.visible = true;
    }
  }

  public updateKinematics(input: TrainKinematicsInput): void {
    const safeDt = Math.min(Math.max(input.dt, 0), 0.1);
    const dist = Math.max(0, input.distanceDelta);

    // 1) True rolling distance -> wheel rotation radians
    this.locoWheelTheta += dist / 0.32;
    this.cartWheelTheta += dist / 0.28;
    for (const axle of this.locoAxles) {
      axle.rotation.x = this.locoWheelTheta;
    }
    for (const axle of this.cartAxles) {
      axle.rotation.x = this.cartWheelTheta;
    }

    // 2) True crank pins, coupling rods & slider-crank main rods (90° quartered L/R!)
    const rPin = 0.135;
    const rodLen = 1.05;
    for (const item of this.locoCouplingRods) {
      const phase = item.side === -1 ? this.locoWheelTheta : this.locoWheelTheta - Math.PI * 0.5;
      const py = Math.sin(phase) * rPin;
      const pz = Math.cos(phase) * rPin;
      // RotateX(+theta) moves (0,0,+r) -> (0, -sin(theta)*r, cos(theta)*r); (0,+r,0) -> (0, cos(theta)*r, sin(theta)*r)
      if (item.side === -1) {
        item.mesh.position.set(-1.07, 0.36 - py, pz);
      } else {
        const pyR = Math.cos(this.locoWheelTheta) * rPin;
        const pzR = Math.sin(this.locoWheelTheta) * rPin;
        item.mesh.position.set(1.07, 0.36 + pyR, pzR);
      }
    }

    for (const item of this.locoMainRods) {
      let yC: number;
      let zC: number;
      if (item.side === -1) {
        yC = -Math.sin(this.locoWheelTheta) * rPin;
        zC = Math.cos(this.locoWheelTheta) * rPin;
      } else {
        yC = Math.cos(this.locoWheelTheta) * rPin;
        zC = Math.sin(this.locoWheelTheta) * rPin;
      }
      const zP = zC + Math.sqrt(Math.max(0.05, rodLen * rodLen - yC * yC));
      item.crosshead.position.set(item.side * 1.05, 0.36, zP);
      item.mesh.position.set(item.side * 1.12, 0.36 + yC * 0.5, (zC + zP) * 0.5);
      item.mesh.rotation.x = Math.atan2(yC, zP - zC);
    }

    // 3) Second-order spring suspension (pitch crests, landings, lateral roll, steam chug)
    if (safeDt > 0) {
      this.engineTremorClock += safeDt * (10 + Math.min(24, input.rideSpeed * 0.55) + (input.boosting ? 10 : 0));

      const pitchDelta = (input.pitch - this.prevTrackPitch) / Math.max(0.008, safeDt);
      this.prevTrackPitch = input.pitch;

      const targetHeave = THREE.MathUtils.clamp(-pitchDelta * 0.045, -0.05, 0.05);
      if (input.landingImpulse && input.landingImpulse > 0) {
        this.suspensionHeaveVel -= Math.min(1.8, input.landingImpulse * 0.14);
        this.suspensionPitchVel += Math.min(2.4, input.landingImpulse * 0.18);
      }
      if (input.boosting) {
        this.suspensionPitchVel -= 0.65 * safeDt;
      }

      const heaveForce = -170 * (this.suspensionHeave - targetHeave) - 16 * this.suspensionHeaveVel;
      this.suspensionHeaveVel += heaveForce * safeDt;
      this.suspensionHeave += this.suspensionHeaveVel * safeDt;

      const targetPitch = (input.boosting ? -0.025 : 0) + THREE.MathUtils.clamp(pitchDelta * 0.03, -0.04, 0.04);
      const pitchForce = -140 * (this.suspensionPitch - targetPitch) - 14 * this.suspensionPitchVel;
      this.suspensionPitchVel += pitchForce * safeDt;
      this.suspensionPitch += this.suspensionPitchVel * safeDt;

      const targetRoll = THREE.MathUtils.clamp(-input.turnRate * 0.05, -0.07, 0.07);
      const rollForce = -130 * (this.suspensionRoll - targetRoll) - 13 * this.suspensionRollVel;
      this.suspensionRollVel += rollForce * safeDt;
      this.suspensionRoll += this.suspensionRollVel * safeDt;
    }

    // 4) Smooth Wonderla hydro-pontoon deployment
    const targetDeploy = this.waterModeTarget ? 1 : 0;
    this.pontoonDeploy = THREE.MathUtils.damp(this.pontoonDeploy, targetDeploy, 11, safeDt || 0.016);
    const hidePontoons = !this.waterModeTarget && this.pontoonDeploy < 0.02;
    for (const node of this.pontoonNodes) {
      if (hidePontoons) {
        node.obj.visible = false;
      } else {
        node.obj.visible = true;
        node.obj.position.lerpVectors(node.retractOffset, node.deployOffset, this.pontoonDeploy);
        const s = THREE.MathUtils.lerp(node.retractScale, 1, this.pontoonDeploy);
        if (node.side === 0) {
          node.obj.scale.set(1.2 * s, 0.56 * s, 1.0 * s);
        } else {
          node.obj.scale.setScalar(s);
        }
      }
    }

    this.boostGlowMat.emissiveIntensity = input.boosting ? 3.2 : 1.48;
  }

  public resetSuspension(): void {
    this.suspensionHeave = 0;
    this.suspensionHeaveVel = 0;
    this.suspensionPitch = 0;
    this.suspensionPitchVel = 0;
    this.suspensionRoll = 0;
    this.suspensionRollVel = 0;
    this.prevTrackPitch = 0;
  }

  public setContactShadowsVisible(visible: boolean): void {
    if (this.cartContactShadow) this.cartContactShadow.visible = visible;
    if (this.locoContactShadow) this.locoContactShadow.visible = visible;
  }

  public updateLod(camera: THREE.Camera): void {
    this.locoLod.update(camera);
    this.cartLod.update(camera);
  }

  public placeTrainTransform(
    cartPos: THREE.Vector3,
    cartFwd: THREE.Vector3,
    cartRight: THREE.Vector3,
    locoPos: THREE.Vector3,
    locoFwd: THREE.Vector3,
    locoRight: THREE.Vector3,
    lateralSlide = 0,
    jumpLift = 0,
    bankRoll = 0,
    boosting = false,
    crashTilt = 0,
  ): void {
    const tremor = boosting
      ? Math.sin(this.engineTremorClock * 1.4) * 0.012
      : Math.sin(this.engineTremorClock) * 0.004;

    this.cartGroup.position.copy(cartPos).addScaledVector(cartRight, lateralSlide);
    this.cartGroup.position.y += -0.14 + jumpLift;
    const cartPitch = -Math.asin(THREE.MathUtils.clamp(cartFwd.y, -0.55, 0.55));
    this.cartGroup.rotation.set(cartPitch, Math.atan2(cartFwd.x, cartFwd.z), 0, 'YXZ');
    this.cartBodyPivot.position.y = this.suspensionHeave + tremor * 0.5;
    this.cartBodyPivot.rotation.z = bankRoll + this.suspensionRoll + crashTilt;
    this.cartBodyPivot.rotation.x = this.suspensionPitch + crashTilt * 0.45;

    this.locoGroup.position.copy(locoPos).addScaledVector(locoRight, lateralSlide * 0.88);
    this.locoGroup.position.y += -0.14 + jumpLift * 0.65;
    const locoPitch = -Math.asin(THREE.MathUtils.clamp(locoFwd.y, -0.55, 0.55));
    this.locoGroup.rotation.set(locoPitch, Math.atan2(locoFwd.x, locoFwd.z), 0, 'YXZ');
    this.locoBodyPivot.position.y = this.suspensionHeave * 0.65 + tremor;
    this.locoBodyPivot.rotation.z = bankRoll * 0.85 + this.suspensionRoll * 0.65 - crashTilt * 0.7;
    this.locoBodyPivot.rotation.x = this.suspensionPitch * 0.6;

    // Articulated drawbar cleanly bridges cart front hitch <-> loco rear hitch
    this.cartGroup.updateMatrixWorld();
    this.locoGroup.updateMatrixWorld();
    _cartHitchWorld.set(0, 0.5, 1.16).applyMatrix4(this.cartGroup.matrixWorld);
    _locoHitchWorld.set(0, 0.5, -1.48).applyMatrix4(this.locoGroup.matrixWorld);
    _couplerDir.subVectors(_locoHitchWorld, _cartHitchWorld);
    const span = Math.max(0.45, _couplerDir.length());
    this.couplerGroup.position.lerpVectors(_cartHitchWorld, _locoHitchWorld, 0.5);
    this.couplerGroup.lookAt(_locoHitchWorld);
    this.couplerGroup.scale.set(1, 1, span / 1.0);

    this.boostGlowMat.emissiveIntensity = boosting ? 3.2 : 1.48;
  }

  public getLocoHeadlampWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.locoHeadlampAnchor.getWorldPosition(out);
    return out;
  }

  public getLocoStackWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.locoStackAnchor.getWorldPosition(out);
    return out;
  }

  public getCartRearWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.cartRearAnchor.getWorldPosition(out);
    return out;
  }

  public getDiagnostics(): TrainDiagnostics {
    const locoGearTris =
      this.locoAxles.reduce((sum, g) => sum + countMeshTriangles(g), 0) +
      this.locoCouplingRods.reduce((sum, item) => sum + countMeshTriangles(item.mesh), 0) +
      this.locoMainRods.reduce(
        (sum, item) => sum + countMeshTriangles(item.mesh) + countMeshTriangles(item.crosshead),
        0,
      );
    const cartGearTris =
      this.cartAxles.reduce((sum, g) => sum + countMeshTriangles(g), 0) +
      countMeshTriangles(this.couplerGroup);
    const locoTotal = this.locoLod0Tris + locoGearTris;
    const cartTotal = this.cartLod0Tris + cartGearTris;
    return {
      locoLod0Tris: locoTotal,
      cartLod0Tris: cartTotal,
      totalLod0Tris: locoTotal + cartTotal,
      lodLevels: {
        loco: this.locoLod.getCurrentLevel(),
        cart: this.cartLod.getCurrentLevel(),
      },
    };
  }

  public dispose(): void {
    this.contactShadowTex?.dispose();
    this.contactShadowTex = null;
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
  }
}

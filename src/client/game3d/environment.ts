import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Interactable, InteractableData } from './interaction';
import { PbrTextureBank, enhanceTerrainMaterial, enhanceWindSwayMaterial } from './textures';
import { MineCoasterTrain, TrainKinematicsInput } from './train';

export interface AccentLightAnchor {
  pos: THREE.Vector3;
  color: number;
  intensity: number;
  distance: number;
}

const interactableData: InteractableData[] = [
  { id: 'mission-board', type: 'mission-board', title: 'Mission Board', prompt: 'E  ·  Read expedition notes', position: new THREE.Vector3(-6, 0, -4) },
  { id: 'workshop', type: 'workshop', title: 'Minecart Workshop', prompt: 'E  ·  Visit the cart builder', position: new THREE.Vector3(6, 0, -4) },
  { id: 'storage', type: 'storage', title: 'Storage Chest', prompt: 'E  ·  Open supply chest', position: new THREE.Vector3(0, 0, 8) },
  { id: 'minecart', type: 'cart', title: 'Minecart', prompt: 'E  ·  Board minecart', position: new THREE.Vector3(0, 0, -2) },
];

export interface MiningStation {
  progress: number;
  name: string;
  position: THREE.Vector3;
  platformPosition: THREE.Vector3;
}

export interface SolidCollider {
  kind: 'box' | 'cylinder';
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  radius?: number;
  minY: number;
  maxY: number;
  category: 'structure' | 'rock' | 'tree' | 'boundary' | 'station';
}

interface GroundRamp {
  start: THREE.Vector3;
  direction: THREE.Vector3;
  length: number;
  width: number;
  high: number;
  low: number;
}
interface GroundPad { center: THREE.Vector3; tangent: THREE.Vector3; lateral: THREE.Vector3; height: number; halfWidth: number; halfLength: number; }

const mat = (color: number, roughness = 0.85, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

export class Environment {
  public readonly scene = new THREE.Scene();
  /** Simplified gameplay collision shapes, independent of rendered mesh detail. */
  public readonly colliders: SolidCollider[] = [];
  public readonly interactables: Interactable[] = [];
  public readonly train: MineCoasterTrain;
  private collisionDebug: THREE.Group | null = null;
  public readonly route = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.24, -2), new THREE.Vector3(0, 0.24, -55),
    new THREE.Vector3(-35, 4, -105), new THREE.Vector3(-105, 6, -142),
    new THREE.Vector3(-185, 8, -120), new THREE.Vector3(-235, 14, -48),
    new THREE.Vector3(-220, 24, 40), new THREE.Vector3(-155, 32, 112),
    new THREE.Vector3(-70, 39, 150), new THREE.Vector3(25, 45, 130),
    new THREE.Vector3(112, 40, 72), new THREE.Vector3(168, 31, 0),
    new THREE.Vector3(155, 36, -85), new THREE.Vector3(98, 44, -152),
    new THREE.Vector3(8, 50, -183), new THREE.Vector3(-88, 42, -157),
    new THREE.Vector3(-165, 30, -92), new THREE.Vector3(-178, 19, -10),
    new THREE.Vector3(-138, 11, 68), new THREE.Vector3(-65, 6, 96),
    new THREE.Vector3(-15, 4, 52), new THREE.Vector3(-15, 0.24, -12),
  ], true, 'centripetal');
  public readonly stations: MiningStation[] = [];
  private readonly groundRamps: GroundRamp[] = [];
  private readonly groundPads: GroundPad[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly tunnelSpans: Array<[number, number]> = [
    [0.10, 0.145],
    [0.42, 0.465],
    [0.76, 0.81],
    [0.89, 0.93],
  ];
  private waterTexture: THREE.Texture | null = null;
  private waterNormalTexture: THREE.Texture | null = null;
  private waterfallTexture: THREE.Texture | null = null;
  private waterfallNormalTexture: THREE.Texture | null = null;
  private fireflyMesh: THREE.InstancedMesh | null = null;
  private readonly fireflySeeds: Array<{ x: number; y: number; z: number; phase: number; radius: number }> = [];
  private fireflyTime = 0;
  private readonly trackUp = new THREE.Vector3(0, 1, 0);
  private readonly trackFwd = new THREE.Vector3();
  private readonly trackRight = new THREE.Vector3();
  private readonly trackPoint = new THREE.Vector3();
  private readonly locoPoint = new THREE.Vector3();
  private readonly locoFwd = new THREE.Vector3();
  private readonly locoRight = new THREE.Vector3();
  private readonly animMat = new THREE.Matrix4();
  private readonly animPos = new THREE.Vector3();
  private readonly animQuat = new THREE.Quaternion();
  private readonly animScale = new THREE.Vector3();
  public readonly closedLoopGroup = new THREE.Group();
  public readonly distantWorldGroup = new THREE.Group();
  public readonly homeOutpostGroup = new THREE.Group();
  private readonly accentLightAnchors: AccentLightAnchor[] = [];
  private readonly textures: PbrTextureBank | undefined;
  private readonly windTimeUniform: { value: number };
  private readonly foliageDensity: number;

  constructor(
    textures?: PbrTextureBank,
    windTimeUniform: { value: number } = { value: 0 },
    foliageDensity = 1.0,
  ) {
    this.textures = textures;
    this.windTimeUniform = windTimeUniform;
    this.foliageDensity = THREE.MathUtils.clamp(foliageDensity, 0.35, 1.0);
    this.train = new MineCoasterTrain(this.textures);
    this.scene.background = new THREE.Color(0x7cc4b4);
    this.scene.fog = new THREE.FogExp2(0x8ed1be, 0.0021);
    this.scene.add(this.distantWorldGroup);
    this.scene.add(this.closedLoopGroup);
    this.scene.add(this.homeOutpostGroup);
    this.buildFloor();
    this.buildRailway();
    this.buildCave();
    this.buildOutpost();
    this.buildMiningStations();
    this.buildCrystalBeds();
    this.buildInteractables();
    this.buildWorldRegions();
    this.buildWaterFeatures();
  }

  public get cartGroup(): THREE.Group {
    return this.train.cartGroup;
  }

  public getLocoHeadlampWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return this.train.getLocoHeadlampWorldPos(out);
  }

  public getLocoStackWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return this.train.getLocoStackWorldPos(out);
  }

  public getCartRearWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return this.train.getCartRearWorldPos(out);
  }

  public getNearestAccentLight(refPos: THREE.Vector3): AccentLightAnchor | null {
    let best: AccentLightAnchor | null = null;
    let bestDistSq = 28 * 28;
    for (const a of this.accentLightAnchors) {
      const dSq = a.pos.distanceToSquared(refPos);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = a;
      }
    }
    return best;
  }

  private createProceduralTexture(kind: 'rock' | 'grass' | 'bark' | 'wood' | 'water' | 'waterfall'): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (kind === 'grass') {
      ctx.fillStyle = '#4f8f47';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 420; i++) {
        const x = (i * 73) % 256;
        const y = (i * 137) % 256;
        const r = 8 + (i % 16);
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(104, 174, 82, 0.25)'
            : i % 3 === 1
              ? 'rgba(54, 112, 54, 0.24)'
              : 'rgba(130, 194, 96, 0.16)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 520; i++) {
        const x = (i * 59) % 254;
        const y = (i * 103) % 250;
        ctx.fillStyle = i % 4 === 0 ? 'rgba(176, 224, 118, 0.28)' : 'rgba(42, 92, 46, 0.26)';
        ctx.fillRect(x, y, 2, 5 + (i % 4));
      }
      for (let i = 0; i < 48; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 244, 180, 0.36)' : 'rgba(220, 252, 232, 0.34)';
        ctx.fillRect((i * 89) % 252, (i * 61) % 252, 3, 3);
      }
    } else if (kind === 'rock') {
      ctx.fillStyle = '#5a635e';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 420; i++) {
        const x = (i * 73) % 256;
        const y = (i * 137) % 256;
        const w = 10 + (i % 24);
        const h = 4 + (i % 10);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(122,138,124,0.22)' : i % 3 === 1 ? 'rgba(44,54,48,0.28)' : 'rgba(92,118,96,0.2)';
        ctx.fillRect(x, y, w, h);
      }
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(94, 212, 168, 0.16)' : 'rgba(142, 214, 128, 0.16)';
        ctx.fillRect((i * 97) % 254, (i * 53) % 254, 3, 3);
      }
    } else if (kind === 'bark') {
      ctx.fillStyle = '#5a3b2c';
      ctx.fillRect(0, 0, 256, 256);
      for (let x = 0; x < 256; x += 6) {
        ctx.fillStyle = x % 12 === 0 ? '#3f281d' : '#734e3a';
        ctx.fillRect(x, 0, 3, 256);
      }
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = 'rgba(42, 88, 44, 0.24)';
        ctx.fillRect((i * 41) % 256, (i * 67) % 256, 5, 24);
      }
    } else if (kind === 'wood') {
      ctx.fillStyle = '#85583a';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = '#563723';
        ctx.fillRect(0, y, 256, 3);
        ctx.fillStyle = y % 64 === 0 ? '#976645' : '#774d33';
        ctx.fillRect(0, y + 3, 256, 29);
      }
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = 'rgba(42,24,14,0.16)';
        ctx.fillRect((i * 53) % 256, (i * 29) % 256, 36, 2);
      }
    } else if (kind === 'water') {
      const grad = ctx.createLinearGradient(0, 0, 256, 256);
      grad.addColorStop(0, '#137c8a');
      grad.addColorStop(0.5, '#25b5bd');
      grad.addColorStop(1, '#126d7e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 85; i++) {
        ctx.strokeStyle = 'rgba(176, 250, 255, 0.32)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse((i * 67) % 256, (i * 43) % 256, 18 + (i % 12), 7 + (i % 6), 0.3, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      const grad = ctx.createLinearGradient(0, 0, 256, 0);
      grad.addColorStop(0, '#239cb8');
      grad.addColorStop(0.5, '#8af4ff');
      grad.addColorStop(1, '#239cb8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 140; i++) {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(242, 254, 255, 0.58)' : 'rgba(142, 240, 255, 0.36)';
        ctx.fillRect((i * 37) % 252, (i * 71) % 256, 4 + (i % 6), 28 + (i % 24));
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    this.ownedTextures.push(texture);
    return texture;
  }

  public addBoxCollider(
    _x: number,
    _z: number,
    _halfX: number,
    _halfZ: number,
    _minY = 0,
    _maxY = 8,
    _category: SolidCollider['category'] = 'structure',
  ): void {
    // Prop & environment collision intentionally disabled for clean free exploration
  }

  public addCylinderCollider(
    _x: number,
    _z: number,
    _radius: number,
    _minY = 0,
    _maxY = 12,
    _category: SolidCollider['category'] = 'rock',
  ): void {
    // Prop & environment collision intentionally disabled for clean free exploration
  }

  /** Walkable terrain height in world metres; regions blend gently into one another. */
  public getGroundHeight(x: number, z: number): number {
    const rolling = Math.sin(x * 0.018) * Math.cos(z * 0.014) * 0.7 + Math.sin((x + z) * 0.009) * 0.45;
    const shelf = Math.max(0, 1 - Math.hypot(x + 160, z - 125) / 190) * 4;
    const valley = Math.max(0, 1 - Math.hypot(x - 180, z + 100) / 220) * 1.5;
    const terrain = rolling + shelf + valley;
    for (const pad of this.groundPads) {
      const offset = new THREE.Vector3(x - pad.center.x, 0, z - pad.center.z);
      if (Math.abs(offset.dot(pad.lateral)) <= pad.halfWidth && Math.abs(offset.dot(pad.tangent)) <= pad.halfLength) return pad.height;
    }
    for (const ramp of this.groundRamps) {
      const offset = new THREE.Vector3(x - ramp.start.x, 0, z - ramp.start.z);
      const along = offset.dot(ramp.direction);
      const across = Math.abs(offset.x * ramp.direction.z - offset.z * ramp.direction.x);
      if (along >= 0 && along <= ramp.length && across <= ramp.width / 2) {
        const rampHeight = THREE.MathUtils.lerp(ramp.high, ramp.low, along / ramp.length);
        return Math.max(terrain, rampHeight);
      }
    }
    return terrain;
  }

  public checkSolid(_x: number, _z: number, _radius: number, _y = 0): SolidCollider | undefined {
    return undefined;
  }

  public setCollisionDebug(_enabled: boolean): void {
    if (this.collisionDebug) this.collisionDebug.visible = false;
  }

  private addMesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, position: [number, number, number], scale?: [number, number, number], rotation?: [number, number, number]): THREE.Mesh {
    this.ownedGeometries.push(geometry);
    if (!this.ownedMaterials.includes(material)) this.ownedMaterials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    if (scale) mesh.scale.set(...scale);
    if (rotation) mesh.rotation.set(...rotation);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private buildFloor(): void {
    const geometry = new THREE.PlaneGeometry(740, 740, 148, 148);
    const position = geometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    const tmpColor = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = -position.getY(i);
      const h = this.getGroundHeight(x, z);
      position.setZ(i, h);

      const meadowNoise = Math.sin(x * 0.045) * Math.cos(z * 0.045);
      const homeDist = Math.hypot(x, z);
      const waterDist = Math.min(
        Math.hypot(x - 118, z + 22),
        Math.hypot(x + 120, z + 38),
        Math.hypot(x - 24, z - 75),
        Math.hypot(x + 48, z + 132),
      );
      if (waterDist < 34) {
        tmpColor.setRGB(0.68, 0.92, 0.76);
      } else if (homeDist < 17) {
        tmpColor.setRGB(0.84, 0.94, 0.76);
      } else if (h > 2.4) {
        tmpColor.setRGB(0.92, 1.0, 0.78);
      } else if (meadowNoise > 0.25) {
        tmpColor.setRGB(0.88, 1.0, 0.74);
      } else {
        tmpColor.setRGB(0.72, 0.94, 0.68);
      }
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    let floorMat: THREE.MeshStandardMaterial;
    if (this.textures) {
      const grassMap = this.textures.grass.map.clone();
      grassMap.repeat.set(58, 58);
      grassMap.needsUpdate = true;
      const grassNorm = this.textures.grass.normalMap.clone();
      grassNorm.repeat.set(58, 58);
      grassNorm.needsUpdate = true;
      const grassRough = this.textures.grass.roughnessMap.clone();
      grassRough.repeat.set(58, 58);
      grassRough.needsUpdate = true;
      this.ownedTextures.push(grassMap, grassNorm, grassRough);
      floorMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: grassMap,
        normalMap: grassNorm,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: grassRough,
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.01,
      });
      enhanceTerrainMaterial(floorMat, this.textures.rock, this.windTimeUniform);
    } else {
      const grassTex = this.createProceduralTexture('grass');
      if (grassTex) grassTex.repeat.set(54, 54);
      floorMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: grassTex,
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.02,
      });
    }
    const floor = this.addMesh(geometry, floorMat, this.distantWorldGroup, [0, -0.12, 0], undefined, [-Math.PI / 2, 0, 0]);
    floor.castShadow = false;
    floor.receiveShadow = true;

    // Instanced stone courtyard pavers & moss rims leading cleanly between Home Base landmarks
    const stoneMat = this.textures
      ? new THREE.MeshStandardMaterial({
          color: 0x9aa49a,
          map: this.textures.rock.map,
          normalMap: this.textures.rock.normalMap,
          normalScale: new THREE.Vector2(0.75, 0.75),
          roughnessMap: this.textures.rock.roughnessMap,
          roughness: 0.86,
        })
      : mat(0x889488, 0.86);
    const mossRimMat = mat(0x47854b, 0.9);
    this.ownedMaterials.push(stoneMat, mossRimMat);

    const paverGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.14, 8);
    const mossRimGeo = new THREE.CylinderGeometry(1.12, 1.18, 0.06, 8);
    this.ownedGeometries.push(paverGeo, mossRimGeo);

    const paverPositions: Array<{ x: number; y: number; z: number; sx: number; sz: number }> = [];
    const rimPositions: Array<{ x: number; y: number; z: number }> = [];
    for (let i = -3; i <= 4; i++) {
      const z = i * 2.1;
      const g = this.getGroundHeight(0, z);
      paverPositions.push({ x: 0, y: g - 0.03, z, sx: 1, sz: 1 });
      if (i % 2 === 0) {
        rimPositions.push({ x: 0, y: g - 0.07, z });
      }
    }
    for (const side of [-1, 1]) {
      for (let step = 1; step <= 3; step++) {
        const px = side * step * 1.85;
        const pz = -3.8;
        const g = this.getGroundHeight(px, pz);
        paverPositions.push({ x: px, y: g - 0.03, z: pz, sx: 0.8, sz: 0.8 });
      }
    }
    const paverInst = new THREE.InstancedMesh(paverGeo, stoneMat, paverPositions.length);
    paverInst.receiveShadow = true;
    const rimInst = new THREE.InstancedMesh(mossRimGeo, mossRimMat, rimPositions.length);
    rimInst.receiveShadow = true;
    const pmtx = new THREE.Matrix4();
    const ppos = new THREE.Vector3();
    const pquat = new THREE.Quaternion();
    const pscl = new THREE.Vector3();
    paverPositions.forEach((p, idx) => {
      ppos.set(p.x, p.y, p.z);
      pscl.set(p.sx, 1, p.sz);
      pmtx.compose(ppos, pquat, pscl);
      paverInst.setMatrixAt(idx, pmtx);
    });
    rimPositions.forEach((p, idx) => {
      ppos.set(p.x, p.y, p.z);
      pscl.set(1, 1, 1);
      pmtx.compose(ppos, pquat, pscl);
      rimInst.setMatrixAt(idx, pmtx);
    });
    paverInst.instanceMatrix.needsUpdate = true;
    rimInst.instanceMatrix.needsUpdate = true;
    paverInst.computeBoundingSphere();
    rimInst.computeBoundingSphere();
    this.homeOutpostGroup.add(paverInst, rimInst);
  }

  private buildCave(): void {
    const cliffRockMat = this.textures
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.textures.rock.map,
          normalMap: this.textures.rock.normalMap,
          normalScale: new THREE.Vector2(1.1, 1.1),
          roughnessMap: this.textures.rock.roughnessMap,
          roughness: 0.92,
        })
      : mat(0x526158, 0.92);
    const mossCapMat = this.textures
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.textures.grass.map,
          normalMap: this.textures.grass.normalMap,
          roughness: 0.88,
        })
      : mat(0x3f8446, 0.88);
    const mossRidgeMat = mat(0x529950, 0.86);
    this.ownedMaterials.push(cliffRockMat, mossCapMat, mossRidgeMat);

    // Instanced perimeter mossy green cliffs framing the 740m habitat horizon (104 meshes -> 2 draw calls)
    const cliffGeo = new THREE.DodecahedronGeometry(1, 1);
    const cliffCapGeo = new THREE.DodecahedronGeometry(1, 1);
    this.ownedGeometries.push(cliffGeo, cliffCapGeo);
    const cliffTotal = 104;
    const cliffInst = new THREE.InstancedMesh(cliffGeo, cliffRockMat, cliffTotal);
    const cliffCapInst = new THREE.InstancedMesh(cliffCapGeo, mossCapMat, cliffTotal);
    cliffInst.castShadow = false;
    cliffInst.receiveShadow = true;
    cliffCapInst.castShadow = false;
    cliffCapInst.receiveShadow = true;
    cliffInst.userData.cameraObstacle = true;

    const cmtx = new THREE.Matrix4();
    const cpos = new THREE.Vector3();
    const cquat = new THREE.Quaternion();
    const cscl = new THREE.Vector3();
    const ceuler = new THREE.Euler();
    const ctint = new THREE.Color();
    const cliffShades = [0x6e7e73, 0x7d8f82, 0x5c6d63];
    const mossShades = [0x468d4b, 0x569e54];
    let cIdx = 0;

    for (const side of [-1, 1]) {
      for (let i = 0; i < 26; i++) {
        const along = -330 + i * 26;
        const x = side * (352 + Math.sin(i * 1.7) * 9);
        const z = along;
        const height = 22 + (i % 5) * 7;
        const w = 24 + (i % 3) * 5;
        const d = 18 + (i % 4) * 4;
        cpos.set(x, height * 0.38, z);
        ceuler.set(0.12 * i, i * 0.31, i * 0.1);
        cquat.setFromEuler(ceuler);
        cscl.set(w, height, d);
        cmtx.compose(cpos, cquat, cscl);
        cliffInst.setMatrixAt(cIdx, cmtx);
        ctint.setHex(cliffShades[i % 3]!);
        cliffInst.setColorAt(cIdx, ctint);

        cpos.set(x, height * 0.86, z);
        ceuler.set(0, i * 0.4, 0);
        cquat.setFromEuler(ceuler);
        cscl.set(w * 0.82, height * 0.24, d * 0.82);
        cmtx.compose(cpos, cquat, cscl);
        cliffCapInst.setMatrixAt(cIdx, cmtx);
        ctint.setHex(mossShades[i % 2]!);
        cliffCapInst.setColorAt(cIdx, ctint);
        cIdx++;
      }
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 26; i++) {
        const along = -330 + i * 26;
        const z = side * (352 + Math.cos(i * 1.2) * 9);
        const height = 24 + (i % 4) * 8;
        const w = 20 + (i % 4) * 4;
        const d = 23 + (i % 3) * 4;
        cpos.set(along, height * 0.38, z);
        ceuler.set(i * 0.14, i * 0.37, i * 0.11);
        cquat.setFromEuler(ceuler);
        cscl.set(w, height, d);
        cmtx.compose(cpos, cquat, cscl);
        cliffInst.setMatrixAt(cIdx, cmtx);
        ctint.setHex(cliffShades[(i + 1) % 3]!);
        cliffInst.setColorAt(cIdx, ctint);

        cpos.set(along, height * 0.86, z);
        ceuler.set(0, i * 0.5, 0);
        cquat.setFromEuler(ceuler);
        cscl.set(w * 0.82, height * 0.24, d * 0.82);
        cmtx.compose(cpos, cquat, cscl);
        cliffCapInst.setMatrixAt(cIdx, cmtx);
        ctint.setHex(mossShades[(i + 1) % 2]!);
        cliffCapInst.setColorAt(cIdx, ctint);
        cIdx++;
      }
    }
    cliffInst.count = cIdx;
    cliffCapInst.count = cIdx;
    cliffInst.instanceMatrix.needsUpdate = true;
    cliffCapInst.instanceMatrix.needsUpdate = true;
    if (cliffInst.instanceColor) cliffInst.instanceColor.needsUpdate = true;
    if (cliffCapInst.instanceColor) cliffCapInst.instanceColor.needsUpdate = true;
    cliffInst.computeBoundingSphere();
    cliffCapInst.computeBoundingSphere();
    this.distantWorldGroup.add(cliffInst, cliffCapInst);

    // Scenic mossy boulder spires around distant meadows
    const spireGeo = new THREE.ConeGeometry(1.4, 1, 7);
    const spires = new THREE.InstancedMesh(spireGeo, cliffRockMat, 64);
    const smat = new THREE.Matrix4();
    const spos = new THREE.Vector3();
    const squat = new THREE.Quaternion();
    const sscale = new THREE.Vector3();
    let spireCount = 0;
    for (let i = 0; i < 84 && spireCount < 64; i++) {
      const angle = i * 2.399;
      const rad = 205 + (i % 10) * 13;
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;
      if (this.nearTrack(x, z, 13)) continue;
      const h = 4.2 + (i % 5) * 2.1;
      const g = this.getGroundHeight(x, z);
      spos.set(x, g + h * 0.44, z);
      squat.setFromEuler(new THREE.Euler(0, angle, 0));
      sscale.set(1.0 + (i % 3) * 0.35, h, 1.0 + (i % 3) * 0.35);
      smat.compose(spos, squat, sscale);
      spires.setMatrixAt(spireCount++, smat);
    }
    spires.count = spireCount;
    spires.instanceMatrix.needsUpdate = true;
    spires.computeBoundingSphere();
    this.distantWorldGroup.add(spires);
    this.ownedGeometries.push(spireGeo);

    // Monumental vine-draped Crystal Gateway on the outbound track
    const timber = this.textures
      ? new THREE.MeshStandardMaterial({
          color: 0xb68664,
          map: this.textures.wood.map,
          normalMap: this.textures.wood.normalMap,
          roughnessMap: this.textures.wood.roughnessMap,
          roughness: 0.86,
        })
      : mat(0x785038);
    this.ownedMaterials.push(timber);
    const gate = new THREE.Vector3(-31, 0, -99);
    for (const x of [-7, 7]) {
      this.addMesh(new THREE.CylinderGeometry(0.75, 1.0, 24, 9), timber, this.closedLoopGroup, [gate.x + x, 12, gate.z], undefined, [0, 0, -x * 0.004]);
      this.addMesh(new THREE.DodecahedronGeometry(1.5, 1), mossCapMat, this.closedLoopGroup, [gate.x + x, 20, gate.z], [1.4, 1.9, 1.4]);
    }
    this.addMesh(new THREE.BoxGeometry(18, 1.5, 2), timber, this.closedLoopGroup, [gate.x, 23.5, gate.z]);
    this.addMesh(new THREE.TorusGeometry(8, 1.1, 8, 28, Math.PI), mat(0x4c9452), this.closedLoopGroup, [gate.x, 13, gate.z], undefined, [0, 0, Math.PI]);
    for (let v = -5; v <= 5; v += 2) {
      const len = 3.2 + (Math.abs(v) % 3) * 1.4;
      this.addMesh(new THREE.CylinderGeometry(0.14, 0.08, len, 6), mossRidgeMat, this.closedLoopGroup, [gate.x + v, 22.8 - len * 0.5, gate.z + 0.9]);
    }
    const archCrystal = new THREE.MeshPhysicalMaterial({
      color: 0x45f2b4,
      emissive: 0x16b888,
      emissiveIntensity: 1.35,
      roughness: 0.16,
      clearcoat: 0.85,
    });
    this.ownedMaterials.push(archCrystal);
    for (let i = 0; i < 12; i++) this.addMesh(new THREE.CylinderGeometry(0.5 + (i % 3) * 0.25, 1, 6 + (i % 4), 6), archCrystal, this.closedLoopGroup,
      [gate.x + Math.sin(i * 1.13) * 10, 3 + (i % 4) * 1.1, gate.z + Math.cos(i * 1.13) * 7], undefined, [0.15 * i, i, 0.4]);
  }

  private buildRailway(): void {
    const railMat = this.textures
      ? new THREE.MeshStandardMaterial({
          color: 0xc2ccd8,
          map: this.textures.steel.map,
          normalMap: this.textures.steel.normalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughnessMap: this.textures.steel.roughnessMap,
          metalnessMap: this.textures.steel.metalnessMap ?? null,
          roughness: 0.34,
          metalness: 0.88,
        })
      : mat(0x788292, 0.28, 0.78);
    const darkRail = this.textures
      ? new THREE.MeshStandardMaterial({
          color: 0x62666e,
          map: this.textures.ballast.map,
          normalMap: this.textures.ballast.normalMap,
          roughnessMap: this.textures.ballast.roughnessMap,
          roughness: 0.88,
          metalness: 0.08,
        })
      : mat(0x343540, 0.55, 0.55);
    let tieMat: THREE.MeshStandardMaterial;
    if (this.textures) {
      tieMat = new THREE.MeshStandardMaterial({
        color: 0xb88968,
        map: this.textures.wood.map,
        normalMap: this.textures.wood.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: this.textures.wood.roughnessMap,
        roughness: 0.84,
      });
    } else {
      const woodTex = this.createProceduralTexture('wood');
      if (woodTex) woodTex.repeat.set(2, 1);
      tieMat = new THREE.MeshStandardMaterial({ color: 0x7c4e36, map: woodTex, roughness: 0.86 });
    }
    const boltMat = mat(0xc1a28a, 0.28, 0.78);
    this.ownedMaterials.push(railMat, darkRail, tieMat, boltMat);
    // One closed Catmull–Rom spline runs from home through the gateway, the high
    // crystal chamber and a distinct return leg before arriving at this station.
    const samples = 700;
    for (const railSide of [-1, 1]) {
      const railPoints: THREE.Vector3[] = [];
      for (let i = 0; i <= samples; i++) {
        const t = i / samples;
        const point = this.route.getPointAt(t);
        const tangent = this.route.getTangentAt(t).normalize();
        const lateral = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
        if (lateral.lengthSq() < 0.5) lateral.set(1, 0, 0);
        railPoints.push(point.addScaledVector(lateral, railSide * 0.94));
      }
      const curve = new THREE.CatmullRomCurve3(railPoints, true, 'centripetal');
      const ballast = this.addMesh(new THREE.TubeGeometry(curve, samples, 0.16, 8, true), darkRail, this.closedLoopGroup, [0, 0, 0]);
      ballast.receiveShadow = true;
      const rail = this.addMesh(new THREE.TubeGeometry(curve, samples, 0.1, 8, true), railMat, this.closedLoopGroup, [0, 0, 0]);
      rail.receiveShadow = true;
    }

    // Repeated sleepers, fasteners, and instanced timber trestles
    const tieCount = 640;
    const xAxis = new THREE.Vector3(1, 0, 0);
    const sleeperGeometry = new THREE.BoxGeometry(2.85, 0.24, 0.52);
    const sleeperInstances = new THREE.InstancedMesh(sleeperGeometry, tieMat, tieCount);
    const fastenerGeometry = new THREE.BoxGeometry(0.32, 0.09, 0.2);
    const fastenerInstances = new THREE.InstancedMesh(fastenerGeometry, boltMat, tieCount * 2);
    const trestlePostGeo = new THREE.BoxGeometry(0.24, 1, 0.24);
    const trestleBeamGeo = new THREE.BoxGeometry(2.75, 0.24, 0.28);
    const trestleBraceGeo = new THREE.BoxGeometry(2.8, 0.14, 0.14);
    const trestlePosts = new THREE.InstancedMesh(trestlePostGeo, darkRail, 160);
    const trestleBeams = new THREE.InstancedMesh(trestleBeamGeo, tieMat, 80);
    const trestleBraces = new THREE.InstancedMesh(trestleBraceGeo, tieMat, 48);

    sleeperInstances.castShadow = true;
    fastenerInstances.castShadow = true;
    trestlePosts.castShadow = true;
    trestleBeams.castShadow = true;
    const objectMatrix = new THREE.Matrix4();
    const objectQuaternion = new THREE.Quaternion();
    const objectScale = new THREE.Vector3(1, 1, 1);
    const braceEuler = new THREE.Euler();
    const braceQuat = new THREE.Quaternion();
    let fastenerIndex = 0;
    let postIndex = 0;
    let beamIndex = 0;
    let braceIndex = 0;
    for (let i = 0; i < tieCount; i++) {
      const t = i / tieCount;
      const point = this.route.getPointAt(t);
      const tangent = this.route.getTangentAt(t).normalize();
      const lateral = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
      if (lateral.lengthSq() < 0.5) lateral.set(1, 0, 0);
      objectQuaternion.setFromUnitVectors(xAxis, lateral);
      objectMatrix.compose(new THREE.Vector3(point.x, point.y - 0.16, point.z), objectQuaternion, objectScale);
      sleeperInstances.setMatrixAt(i, objectMatrix);
      for (const railSide of [-1, 1]) {
        const fastenerPoint = point.clone().addScaledVector(lateral, railSide * 0.94);
        objectMatrix.compose(new THREE.Vector3(fastenerPoint.x, point.y + 0.04, fastenerPoint.z), objectQuaternion, objectScale);
        fastenerInstances.setMatrixAt(fastenerIndex++, objectMatrix);
      }
      if (i % 10 === 0 && point.y > 0.9) {
        const height = point.y - 0.24;
        for (const side of [-1, 1]) {
          if (postIndex < trestlePosts.count) {
            const postPoint = point.clone().addScaledVector(lateral, side * 1.24);
            objectMatrix.compose(
              new THREE.Vector3(postPoint.x, height / 2, postPoint.z),
              new THREE.Quaternion(),
              new THREE.Vector3(1, height, 1),
            );
            trestlePosts.setMatrixAt(postIndex++, objectMatrix);
          }
        }
        if (beamIndex < trestleBeams.count) {
          objectMatrix.compose(new THREE.Vector3(point.x, point.y - 0.32, point.z), objectQuaternion, objectScale);
          trestleBeams.setMatrixAt(beamIndex++, objectMatrix);
        }
        if (height > 4.2 && i % 20 === 0 && braceIndex < trestleBraces.count) {
          braceEuler.set(0, 0, 0.45);
          braceQuat.copy(objectQuaternion).multiply(new THREE.Quaternion().setFromEuler(braceEuler));
          objectMatrix.compose(
            new THREE.Vector3(point.x, point.y - Math.min(height * 0.45, 3.2), point.z),
            braceQuat,
            objectScale,
          );
          trestleBraces.setMatrixAt(braceIndex++, objectMatrix);
        }
      }
    }
    trestlePosts.count = postIndex;
    trestleBeams.count = beamIndex;
    trestleBraces.count = braceIndex;
    for (const im of [sleeperInstances, fastenerInstances, trestlePosts, trestleBeams, trestleBraces]) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.closedLoopGroup.add(im);
    }
    this.ownedGeometries.push(sleeperGeometry, fastenerGeometry, trestlePostGeo, trestleBeamGeo, trestleBraceGeo);

    // ── 2-Car Mine Coaster Train (Lead Crystal-Steam Locomotive + Miner Coaster Car) ──
    const cart = this.train.cartGroup;
    this.scene.add(cart, this.train.locoGroup, this.train.couplerGroup);
    this.placeCart(0);

    // A lit departure lever is the physical boarding point beside the cart.
    const leverMaterial = new THREE.MeshStandardMaterial({ color: 0xf27a39, emissive: 0x9f3415, emissiveIntensity: 0.6 });
    const leverData = { ...interactableData[3]!, position: new THREE.Vector3(0, 0, 0) };
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.05, 0.34), leverMaterial);
    lever.position.set(0, 0.52, 0);
    const interactable = new Interactable(leverData, lever);
    interactable.group.position.set(0.55, 0, 0);
    this.interactables.push(interactable);
    cart.add(interactable.group);
    this.addBoxCollider(-0.08, -2, 0.35, 0.35, 0, 1.3, 'structure');
  }

  public setEndlessMode(stage: 'home' | 'launching' | 'deep'): void {
    if (stage === 'home') {
      this.closedLoopGroup.visible = true;
      this.distantWorldGroup.visible = true;
      this.homeOutpostGroup.visible = true;
    } else if (stage === 'launching') {
      this.closedLoopGroup.visible = false;
      this.distantWorldGroup.visible = true;
      this.homeOutpostGroup.visible = true;
    } else {
      this.closedLoopGroup.visible = false;
      this.distantWorldGroup.visible = false;
      this.homeOutpostGroup.visible = false;
    }
  }

  public setWaterBoatMode(active: boolean): void {
    this.train.setWaterBoatMode(active);
  }

  public updateTrainKinematics(input: TrainKinematicsInput): void {
    this.train.updateKinematics(input);
  }

  public updateTrainLod(camera: THREE.Camera): void {
    this.train.updateLod(camera);
  }

  public setTrainContactShadowsVisible(visible: boolean): void {
    this.train.setContactShadowsVisible(visible);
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
    this.train.placeTrainTransform(
      cartPos,
      cartFwd,
      cartRight,
      locoPos,
      locoFwd,
      locoRight,
      lateralSlide,
      jumpLift,
      bankRoll,
      boosting,
      crashTilt,
    );
  }

  public placeCart(progress: number, lateralSlide = 0, jumpLift = 0, bankRoll = 0, boosting = false): void {
    const t = THREE.MathUtils.clamp(progress, 0, 1);
    this.route.getPointAt(t, this.trackPoint);
    this.route.getTangentAt(t, this.trackFwd).normalize();
    this.trackRight.crossVectors(this.trackFwd, this.trackUp);
    if (this.trackRight.lengthSq() < 0.001) this.trackRight.set(1, 0, 0);
    else this.trackRight.normalize();

    const locoT = (t + 0.00185) % 1;
    this.route.getPointAt(locoT, this.locoPoint);
    this.route.getTangentAt(locoT, this.locoFwd).normalize();
    this.locoRight.crossVectors(this.locoFwd, this.trackUp);
    if (this.locoRight.lengthSq() < 0.001) this.locoRight.set(1, 0, 0);
    else this.locoRight.normalize();

    this.placeTrainTransform(
      this.trackPoint,
      this.trackFwd,
      this.trackRight,
      this.locoPoint,
      this.locoFwd,
      this.locoRight,
      lateralSlide,
      jumpLift,
      bankRoll,
      boosting,
      0,
    );
  }

  public getTunnelFactor(progress: number): number {
    let best = 0;
    const edge = 0.012;
    for (const [start, end] of this.tunnelSpans) {
      if (progress < start - edge || progress > end + edge) continue;
      const enter = THREE.MathUtils.smoothstep(progress, start - edge, start + edge * 0.5);
      const exit = 1 - THREE.MathUtils.smoothstep(progress, end - edge * 0.5, end + edge);
      best = Math.max(best, Math.min(enter, exit));
    }
    return best;
  }

  public resetDeposits(): void {
    for (const interactable of this.interactables) {
      if (interactable.data.type === 'crystal') interactable.mesh.visible = true;
    }
  }

  private buildMiningStations(): void {
    const wood = mat(0x805539);
    const iron = mat(0x69717d, 0.4, 0.6);
    const lantern = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffa83e, emissiveIntensity: 2 });
    const stationSpecs = [
      { progress: 0.29, name: 'Ember Shelf', resource: 'orange' as const, color: 0xff843b },
      { progress: 0.66, name: 'Deep Crystal Chamber', resource: 'blue' as const, color: 0x55c9ee },
    ];
    for (const [stationIndex, spec] of stationSpecs.entries()) {
      const position = this.route.getPointAt(spec.progress);
      const tangent = this.route.getTangentAt(spec.progress).normalize();
      const lateral = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
      const stationSide = stationIndex === 0 ? 1 : -1;
      const platformPosition = position.clone().addScaledVector(lateral, stationSide * 13.5);
      this.stations.push({ progress: spec.progress, name: spec.name, position, platformPosition });
      const outward = lateral.clone().multiplyScalar(stationSide);
      const platformHeight = position.y - 0.12;
      this.groundPads.push({ center: platformPosition.clone(), tangent: tangent.clone(), lateral: lateral.clone(), height: platformHeight, halfWidth: 9.2, halfLength: 7.2 });
      const platform = this.addMesh(new THREE.BoxGeometry(18.4, 0.42, 14.4), wood, this.closedLoopGroup, [platformPosition.x, platformHeight, platformPosition.z]);
      platform.rotation.y = Math.atan2(tangent.x, tangent.z);
      platform.userData.cameraObstacle = true;
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const support = platformPosition.clone().addScaledVector(tangent, end * 6.4).addScaledVector(lateral, side * 8.2);
        const height = Math.max(1, platformHeight - this.getGroundHeight(support.x, support.z));
        const timberSupport = this.addMesh(new THREE.BoxGeometry(0.65, height, 0.65), wood, this.closedLoopGroup, [support.x, platformHeight - height / 2, support.z]);
        const metalShoe = this.addMesh(new THREE.BoxGeometry(0.78, 0.28, 0.78), iron, this.closedLoopGroup, [support.x, platformHeight - height + 0.14, support.z]);
        timberSupport.castShadow = metalShoe.castShadow = true;
        this.addBoxCollider(support.x, support.z, 0.38, 0.38, platformHeight - height, platformHeight, 'station');
      }
      this.addMesh(new THREE.BoxGeometry(5.55, 0.1, 0.14), iron, this.closedLoopGroup, [platformPosition.x, platformHeight + 0.23, platformPosition.z + 2.65]);
      const rampStart = platformPosition.clone().addScaledVector(outward, 9.2);
      const rampLength = THREE.MathUtils.clamp(Math.abs(platformHeight - this.getGroundHeight(rampStart.x + outward.x * 30, rampStart.z + outward.z * 30)) * 1.55, 28, 76);
      const rampEndX = rampStart.x + outward.x * rampLength;
      const rampEndZ = rampStart.z + outward.z * rampLength;
      const lowHeight = this.getGroundHeight(rampEndX, rampEndZ) + 0.18;
      const slope = new THREE.Vector3(outward.x, (lowHeight - platformHeight) / rampLength, outward.z).normalize();
      const rampX = new THREE.Vector3(-outward.z, 0, outward.x).normalize();
      const rampY = new THREE.Vector3().crossVectors(slope, rampX).normalize();
      const rampQuaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rampX, rampY, slope));
      const rampMesh = this.addMesh(new THREE.BoxGeometry(5.4, 0.36, rampLength), wood, this.closedLoopGroup,
        [rampStart.x + outward.x * rampLength / 2, (platformHeight + lowHeight) / 2, rampStart.z + outward.z * rampLength / 2]);
      rampMesh.quaternion.copy(rampQuaternion);
      this.groundRamps.push({ start: rampStart, direction: outward, length: rampLength, width: 5.4, high: platformHeight, low: lowHeight });
      for (const side of [-1, 1]) {
        const railOffset = rampX.clone().multiplyScalar(side * 2.55);
        const rail = this.addMesh(new THREE.BoxGeometry(0.18, 0.68, rampLength), iron, this.closedLoopGroup,
          [rampStart.x + outward.x * rampLength / 2 + railOffset.x, (platformHeight + lowHeight) / 2 + 0.4, rampStart.z + outward.z * rampLength / 2 + railOffset.z]);
        rail.quaternion.copy(rampQuaternion);
      }
      // A short loading gangway joins the raised outpost to the safe cart side.
      const gangwayStart = position.clone().addScaledVector(lateral, stationSide * 0.9);
      const gangwayEnd = platformPosition.clone().addScaledVector(outward, -9.2);
      const gangwayVector = gangwayEnd.clone().sub(gangwayStart);
      const gangway = this.addMesh(new THREE.BoxGeometry(3.2, 0.3, gangwayVector.length()), wood, this.closedLoopGroup,
        [(gangwayStart.x + gangwayEnd.x) / 2, platformHeight, (gangwayStart.z + gangwayEnd.z) / 2]);
      gangway.rotation.y = Math.atan2(gangwayVector.x, gangwayVector.z);
      this.addBoxCollider((gangwayStart.x + gangwayEnd.x) / 2, (gangwayStart.z + gangwayEnd.z) / 2,
        Math.abs(lateral.x * 2) + 1.5, Math.abs(lateral.z * 2) + 1.5, platformHeight - 0.2, platformHeight + 0.2, 'station');

      // Roofed tool bay, ore winch and beam bracing turn each stop into a small
      // extraction outpost. The central pad remains open around deposits.
      const shelter = platformPosition.clone().addScaledVector(outward, 4.5).addScaledVector(tangent, -2.2);
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const post = shelter.clone().addScaledVector(lateral, side * 3.3).addScaledVector(tangent, end * 2.8);
        this.addMesh(new THREE.CylinderGeometry(0.16, 0.22, 4.7, 7), wood, this.closedLoopGroup, [post.x, platformHeight + 2.45, post.z]);
        this.addBoxCollider(post.x, post.z, 0.25, 0.25, platformHeight, platformHeight + 5, 'structure');
      }
      const roof = this.addMesh(new THREE.BoxGeometry(7.4, 0.32, 6.5), mat(0x4b3734), this.closedLoopGroup,
        [shelter.x, platformHeight + 4.85, shelter.z]);
      roof.rotation.y = Math.atan2(tangent.x, tangent.z);
      roof.userData.cameraObstacle = true;
      for (let plank = 0; plank < 5; plank++) this.addMesh(new THREE.BoxGeometry(1.45, 0.12, 6.3), wood, this.closedLoopGroup,
        [shelter.x - 2.9 + plank * 1.45, platformHeight + 4.66, shelter.z], undefined, [0, Math.atan2(tangent.x, tangent.z), 0]);
      const winch = shelter.clone().addScaledVector(tangent, 5.3);
      this.addMesh(new THREE.BoxGeometry(2.5, 1.2, 1.5), iron, this.closedLoopGroup, [winch.x, platformHeight + 0.8, winch.z]);
      this.addMesh(new THREE.TorusGeometry(0.72, 0.13, 7, 14), wood, this.closedLoopGroup, [winch.x, platformHeight + 1.9, winch.z], undefined, [Math.PI / 2, 0, Math.atan2(tangent.x, tangent.z)]);
      this.addBoxCollider(winch.x, winch.z, 1.35, 0.85, platformHeight, platformHeight + 1.5, 'structure');
      // Rail-side handrail and a warm station lantern mark the safe stopping area.
      for (const side of [-1, 1]) {
        const postPos = platformPosition.clone().addScaledVector(tangent, side * 6.3).addScaledVector(outward, 8.2);
        this.addMesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), mat(0x49333b), this.closedLoopGroup, [postPos.x, position.y + 0.5, postPos.z]);
      }
      this.addMesh(new THREE.SphereGeometry(0.2, 10, 8), lantern, this.closedLoopGroup, [platformPosition.x, position.y + 2.1, platformPosition.z]);
      this.accentLightAnchors.push({
        pos: new THREE.Vector3(platformPosition.x, position.y + 2, platformPosition.z),
        color: 0xffae4e,
        intensity: 1.4,
        distance: 14,
      });
      // Two collectible deposits sit on each walkable platform.
      for (let deposit = 0; deposit < 2; deposit++) {
        const resource = deposit === 0 ? spec.resource : stationIndex === 0 ? 'emerald' as const : 'orange' as const;
        const crystalColor = resource === 'orange' ? spec.color : resource === 'emerald' ? 0x43e0a7 : 0x55c9ee;
        const depositPos = platformPosition.clone().add(new THREE.Vector3(deposit === 0 ? -1.25 : 1.2, 0.65, deposit === 0 ? -0.65 : 0.85));
        const crystalMat = new THREE.MeshStandardMaterial({ color: crystalColor, emissive: crystalColor, emissiveIntensity: 1.2, roughness: 0.24 });
        const crystal = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.58, 1.55, 6), crystalMat);
        crystal.position.y = 0.76;
        crystal.castShadow = true;
        const crystalTip = new THREE.Mesh(new THREE.ConeGeometry(0.43, 0.72, 6), crystalMat);
        crystalTip.position.y = 1.75;
        crystal.add(crystalTip);
        const data: InteractableData = {
          id: `deposit-${stationIndex}-${deposit}`, type: 'crystal', title: resource === 'orange' ? 'Orange Crystal' : resource === 'emerald' ? 'Emerald' : 'Blue Crystal',
          prompt: 'E  ·  Mine crystal', position: depositPos, resource,
        };
        const depositInteractable = new Interactable(data, crystal);
        this.interactables.push(depositInteractable);
        this.closedLoopGroup.add(depositInteractable.group);
        this.addCylinderCollider(depositPos.x, depositPos.z, 0.48, position.y, position.y + 2.2, 'rock');
      }
      // Small ore bins make each mining stop read as a working station.
      for (let i = 0; i < 2; i++) this.addMesh(new THREE.BoxGeometry(0.8, 0.65, 0.7), i ? wood : iron, this.closedLoopGroup,
        [platformPosition.x + (i ? 1.85 : -1.9), position.y + 0.48, platformPosition.z - 1.8]);
      this.addBoxCollider(platformPosition.x + 1.85, platformPosition.z - 1.8, 0.42, 0.38, position.y, position.y + 1, 'station');
      this.addBoxCollider(platformPosition.x - 1.9, platformPosition.z - 1.8, 0.42, 0.38, position.y, position.y + 1, 'station');
    }
  }

  private buildOutpost(): void {
    const wood = mat(0x76503d);
    const darkWood = mat(0x49333b);
    const iron = mat(0x626875, 0.4, 0.65);
    // Beam and plank workshop at left edge, keeping the central rail sightline open.
    const workshop = new THREE.Group();
    workshop.position.set(-8, 0, -5);
    for (const x of [-4.2, 0, 4.2]) for (const z of [-2.5, 2.5]) this.addMesh(new THREE.BoxGeometry(0.32, 4.5, 0.32), wood, workshop, [x, 2.25, z]);
    for (const y of [0.6, 1.8, 3]) this.addMesh(new THREE.BoxGeometry(8.7, 0.18, 0.24), darkWood, workshop, [0, y, 2.55]);
    for (let i = 0; i < 8; i++) {
      const plank = this.addMesh(new THREE.BoxGeometry(1.05, 0.15, 5.3), i % 2 ? wood : darkWood, workshop, [-3.7 + i * 1.05, 4.15, 0], undefined, [0, 0, i % 2 ? 0.08 : -0.08]);
      plank.userData.cameraObstacle = true;
    }
    // Workbench plus tools and a forge with warm emissive core.
    this.addMesh(new THREE.BoxGeometry(3.8, 0.28, 1.2), wood, workshop, [0, 1.2, 1.4]);
    for (const x of [-1.6, 1.6]) for (const z of [1, 1.8]) this.addMesh(new THREE.BoxGeometry(0.18, 1.15, 0.18), darkWood, workshop, [x, 0.58, z]);
    this.addMesh(new THREE.BoxGeometry(0.7, 0.8, 0.7), iron, workshop, [1.2, 0.72, 1.2]);
    this.addMesh(new THREE.BoxGeometry(0.42, 0.32, 0.12), mat(0xff6b35, 0.35), workshop, [1.2, 0.76, 0.84]);
    const forgeGlow = new THREE.MeshStandardMaterial({ color: 0xffa04a, emissive: 0xff5a20, emissiveIntensity: 2.1 });
    this.addMesh(new THREE.SphereGeometry(0.26, 10, 8), forgeGlow, workshop, [1.2, 0.78, 0.75]);
    this.accentLightAnchors.push({
      pos: new THREE.Vector3(-8 + 1.2, 1.1, -5 + 0.9),
      color: 0xff792e,
      intensity: 1.6,
      distance: 12,
    });
    // Mission board on the inner wall.
    this.addMesh(new THREE.BoxGeometry(1.8, 1.4, 0.14), darkWood, workshop, [2.7, 2.35, 2.38]);
    for (let i = 0; i < 3; i++) this.addMesh(new THREE.BoxGeometry(1.15, 0.045, 0.025), mat(0xe9b66f), workshop, [2.65, 2.62 - i * 0.32, 2.28]);
    this.homeOutpostGroup.add(workshop);

    // Workshop door interaction marker is a cart builder bench on the right.
    const station = new THREE.Group(); station.position.set(7, 0, -5);
    for (const x of [-2.8, 2.8]) for (const z of [-2.2, 2.2]) this.addMesh(new THREE.CylinderGeometry(0.15, 0.2, 3.8, 8), wood, station, [x, 1.9, z]);
    for (let i = 0; i < 6; i++) this.addMesh(new THREE.BoxGeometry(1.05, 0.14, 4.6), i % 2 ? wood : darkWood, station, [-2.55 + i * 1.02, 3.75, 0], undefined, [0, 0, (i % 2 ? 1 : -1) * 0.06]);
    this.addMesh(new THREE.BoxGeometry(3.1, 0.42, 1.5), iron, station, [0, 0.9, 0.8]);
    this.addMesh(new THREE.BoxGeometry(2.5, 0.18, 0.14), mat(0xe56a2d, 0.45, 0.18), station, [0, 1.18, 0.8]);
    this.homeOutpostGroup.add(station);

    // Supply crates, flower planter boxes, and warm lantern posts
    const planterGreen = mat(0x478c49, 0.88);
    const bloomYellow = mat(0xfcd34d, 0.65);
    const bloomCoral = mat(0xfb7185, 0.65);
    for (let i = 0; i < 4; i++) {
      const x = -7.5 + (i % 2) * 1.5; const z = 7.2 + Math.floor(i / 2) * 1.5;
      this.addMesh(new THREE.BoxGeometry(0.95, 0.85, 0.95), i % 2 ? wood : darkWood, this.homeOutpostGroup, [x, 0.42, z]);
      this.addMesh(new THREE.BoxGeometry(1, 0.1, 0.08), iron, this.homeOutpostGroup, [x, 0.42, z + 0.49]);
    }
    for (const [px, pz] of [[-4.2, 4.5], [4.2, 4.5], [-4.2, -1.2], [4.2, -1.2]]) {
      const g = this.getGroundHeight(px!, pz!);
      this.addMesh(new THREE.BoxGeometry(1.7, 0.45, 0.75), wood, this.homeOutpostGroup, [px!, g + 0.22, pz!]);
      this.addMesh(new THREE.DodecahedronGeometry(0.45, 1), planterGreen, this.homeOutpostGroup, [px! - 0.35, g + 0.56, pz!], [1.2, 0.7, 0.9]);
      this.addMesh(new THREE.DodecahedronGeometry(0.45, 1), planterGreen, this.homeOutpostGroup, [px! + 0.35, g + 0.56, pz!], [1.2, 0.7, 0.9]);
      this.addMesh(new THREE.SphereGeometry(0.11, 6, 5), bloomYellow, this.homeOutpostGroup, [px! - 0.3, g + 0.86, pz!]);
      this.addMesh(new THREE.SphereGeometry(0.11, 6, 5), bloomCoral, this.homeOutpostGroup, [px! + 0.32, g + 0.85, pz!]);
    }
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffa83e, emissiveIntensity: 2.35 });
    this.ownedMaterials.push(forgeGlow, planterGreen, bloomYellow, bloomCoral, lanternMat);
    for (const [x, z] of [[-11, -10], [10, -13], [-11, 10], [11, 7]]) {
      this.addMesh(new THREE.CylinderGeometry(0.09, 0.14, 3.1, 7), darkWood, this.homeOutpostGroup, [x!, 1.55, z!]);
      this.addMesh(new THREE.SphereGeometry(0.22, 10, 8), lanternMat, this.homeOutpostGroup, [x!, 3.05, z!]);
      this.accentLightAnchors.push({ pos: new THREE.Vector3(x!, 3, z!), color: 0xffae4e, intensity: 1.45, distance: 12 });
    }
  }

  private buildCrystalBeds(): void {
    const clusters = [
      { x: -3.5, z: -2.8, c: 0xff873e }, { x: 3.5, z: -3.6, c: 0x42d7bd },
      { x: -10.2, z: -14, c: 0x50bbef }, { x: 10.5, z: -17, c: 0xff8b47 },
      { x: -7.8, z: 12, c: 0x64c8f3 }, { x: 7.8, z: 11, c: 0xffa34a },
    ];
    // Instanced HDR crystal beds + flecks (60 meshes -> 1 draw call)
    const crystalGeo = new THREE.OctahedronGeometry(0.42, 0);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: 0x26484e,
      emissiveIntensity: 1.15,
      roughness: 0.16,
      metalness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    this.ownedGeometries.push(crystalGeo);
    this.ownedMaterials.push(crystalMat);

    const totalCount = clusters.length * 7 + 18;
    const crystalInst = new THREE.InstancedMesh(crystalGeo, crystalMat, totalCount);
    crystalInst.castShadow = true;
    const mtx = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const eul = new THREE.Euler();
    const tint = new THREE.Color();
    let idx = 0;

    for (const [index, cluster] of clusters.entries()) {
      tint.setHex(cluster.c);
      for (let i = 0; i < 7; i++) {
        const height = 0.8 + ((i * 7 + index * 3) % 5) * 0.27;
        const sizeScale = (0.42 + (i % 3) * 0.08) / 0.42;
        pos.set(
          cluster.x + Math.sin(i * 2.4) * 0.72,
          height * 0.48,
          cluster.z + Math.cos(i * 2.4) * 0.65,
        );
        eul.set(0.1 * i, i * 0.83, 0.16 * (i % 2 ? 1 : -1));
        quat.setFromEuler(eul);
        scl.set(0.72 * sizeScale, height * sizeScale, 0.7 * sizeScale);
        mtx.compose(pos, quat, scl);
        crystalInst.setMatrixAt(idx, mtx);
        crystalInst.setColorAt(idx, tint);
        idx++;
      }
      this.accentLightAnchors.push({
        pos: new THREE.Vector3(cluster.x, 1.4, cluster.z),
        color: cluster.c,
        intensity: 1.8,
        distance: 13,
      });
    }
    tint.setHex(0x65d5eb);
    for (let i = 0; i < 18; i++) {
      const side = i % 2 ? 1 : -1;
      const rScale = (0.2 + (i % 3) * 0.06) / 0.42;
      pos.set(side * (10.5 + (i % 4) * 0.45), 1.4 + (i % 4) * 0.48, 16 - i * 2.1);
      eul.set(0, i * 0.6, 0.2);
      quat.setFromEuler(eul);
      scl.set(0.65 * rScale, 1.5 * rScale, 0.7 * rScale);
      mtx.compose(pos, quat, scl);
      crystalInst.setMatrixAt(idx, mtx);
      crystalInst.setColorAt(idx, tint);
      idx++;
    }
    crystalInst.count = idx;
    crystalInst.instanceMatrix.needsUpdate = true;
    if (crystalInst.instanceColor) crystalInst.instanceColor.needsUpdate = true;
    crystalInst.computeBoundingSphere();
    this.homeOutpostGroup.add(crystalInst);
  }

  private buildInteractables(): void {
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x885333, emissive: 0x24130c, roughness: 0.82 });
    const workshopMat = new THREE.MeshStandardMaterial({ color: 0xc96836, emissive: 0x2d1109, roughness: 0.5, metalness: 0.18 });
    const chestMat = new THREE.MeshStandardMaterial({ color: 0x986329, emissive: 0x221506, roughness: 0.5, metalness: 0.2 });
    const meshes = [
      new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.25, 0.22), boardMat),
      new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.15, 1.05), workshopMat),
      new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.85, 0.95), chestMat),
    ];
    for (const [i, mesh] of meshes.entries()) {
      mesh.position.set(0, i === 2 ? 0.48 : i === 0 ? 1.5 : 0.62, 0);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const interaction = new Interactable(interactableData[i]!, mesh);
      this.interactables.push(interaction);
      this.homeOutpostGroup.add(interaction.group);
      this.addBoxCollider(interactableData[i]!.position.x, interactableData[i]!.position.z, i === 0 ? 0.85 : 0.8, i === 0 ? 0.16 : 0.55, 0, 3.2, 'structure');
    }
    // Chest lid rim and readable brass clasps.
    const chest = this.interactables[2]!.group;
    const brass = mat(0xd8a84c, 0.3, 0.68);
    this.addMesh(new THREE.BoxGeometry(0.18, 0.28, 0.08), brass, chest, [0, 0.47, 0.51]);
    this.addMesh(new THREE.BoxGeometry(1.42, 0.12, 1.0), brass, chest, [0, 0.95, 0]);
  }

  private buildWorldRegions(): void {
    let trunkMaterial: THREE.MeshStandardMaterial;
    if (this.textures) {
      trunkMaterial = new THREE.MeshStandardMaterial({
        color: 0xc29e88,
        map: this.textures.bark.map,
        normalMap: this.textures.bark.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: this.textures.bark.roughnessMap,
        roughness: 0.92,
      });
    } else {
      const barkTex = this.createProceduralTexture('bark');
      if (barkTex) barkTex.repeat.set(2, 4);
      trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x6f4b38, map: barkTex, roughness: 0.92 });
    }
    const branchMaterial = mat(0x78513a, 0.93);
    const canopyMat = this.textures?.foliageCardMap
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.textures.foliageCardMap,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.78,
        })
      : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    if (this.textures?.foliageCardMap) {
      enhanceWindSwayMaterial(canopyMat, this.windTimeUniform, 0.075);
    }
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x222014, emissiveIntensity: 0.28, roughness: 0.5 });

    const trunkGeometry = new THREE.CylinderGeometry(0.38, 0.7, 8, 8);
    const branchGeometry = new THREE.CylinderGeometry(0.15, 0.24, 4.4, 6);
    let canopyGeometry: THREE.BufferGeometry;
    if (this.textures?.foliageCardMap) {
      // Crossed double-card foliage crown cluster for organic botanical silhouette
      const p1 = new THREE.PlaneGeometry(5.1, 4.3);
      const p2 = new THREE.PlaneGeometry(5.1, 4.3);
      p2.rotateY(Math.PI * 0.5);
      const pos1 = p1.getAttribute('position') as THREE.BufferAttribute;
      const pos2 = p2.getAttribute('position') as THREE.BufferAttribute;
      const nrm1 = p1.getAttribute('normal') as THREE.BufferAttribute;
      const nrm2 = p2.getAttribute('normal') as THREE.BufferAttribute;
      const uv1 = p1.getAttribute('uv') as THREE.BufferAttribute;
      const uv2 = p2.getAttribute('uv') as THREE.BufferAttribute;
      const mergedPos = new Float32Array((pos1.count + pos2.count) * 3);
      mergedPos.set(pos1.array as Float32Array, 0);
      mergedPos.set(pos2.array as Float32Array, pos1.count * 3);
      const mergedNrm = new Float32Array((nrm1.count + nrm2.count) * 3);
      mergedNrm.set(nrm1.array as Float32Array, 0);
      mergedNrm.set(nrm2.array as Float32Array, nrm1.count * 3);
      const mergedUv = new Float32Array((uv1.count + uv2.count) * 2);
      mergedUv.set(uv1.array as Float32Array, 0);
      mergedUv.set(uv2.array as Float32Array, uv1.count * 2);
      const idx1 = Array.from(p1.getIndex()!.array);
      const idx2 = Array.from(p2.getIndex()!.array).map((v) => v + pos1.count);
      canopyGeometry = new THREE.BufferGeometry();
      canopyGeometry.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
      canopyGeometry.setAttribute('normal', new THREE.BufferAttribute(mergedNrm, 3));
      canopyGeometry.setAttribute('uv', new THREE.BufferAttribute(mergedUv, 2));
      canopyGeometry.setIndex([...idx1, ...idx2]);
      p1.dispose();
      p2.dispose();
    } else {
      canopyGeometry = new THREE.DodecahedronGeometry(2.35, 1);
    }
    const pineConeGeo = new THREE.ConeGeometry(2.35, 4.6, 8);
    const bushGeo = new THREE.DodecahedronGeometry(1.15, 1);
    const flowerGeo = new THREE.OctahedronGeometry(0.24, 0);

    const maxBroadleaf = Math.round(440 * this.foliageDensity);
    const maxPines = Math.round(270 * this.foliageDensity);
    const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, maxBroadleaf + maxPines);
    const branches = new THREE.InstancedMesh(branchGeometry, branchMaterial, maxBroadleaf * 2);
    const canopies = new THREE.InstancedMesh(canopyGeometry, canopyMat, maxBroadleaf * 4);
    const pineTiers = new THREE.InstancedMesh(pineConeGeo, pineMat, maxPines * 3);
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, Math.round(560 * this.foliageDensity));
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, Math.round(480 * this.foliageDensity));

    const fernGeometry = new THREE.ConeGeometry(0.13, 1.5, 5);
    const fernMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
    const fernInstances = new THREE.InstancedMesh(fernGeometry, fernMat, Math.round(2200 * this.foliageDensity));

    let grassBladeGeo: THREE.BufferGeometry;
    if (this.textures?.grassTuftCardMap) {
      const g1 = new THREE.PlaneGeometry(1.18, 0.74);
      const g2 = new THREE.PlaneGeometry(1.18, 0.74);
      g2.rotateY(Math.PI * 0.5);
      const mergedGrass = mergeGeometries([g1, g2], false);
      g1.dispose();
      g2.dispose();
      grassBladeGeo = mergedGrass ?? new THREE.PlaneGeometry(1.18, 0.74);
    } else {
      grassBladeGeo = new THREE.ConeGeometry(0.11, 0.72, 4);
    }
    const grassBladeMat = this.textures?.grassTuftCardMap
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.textures.grassTuftCardMap,
          alphaTest: 0.36,
          side: THREE.DoubleSide,
          roughness: 0.86,
        })
      : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    if (this.textures?.grassTuftCardMap) {
      enhanceWindSwayMaterial(grassBladeMat, this.windTimeUniform, 0.09);
    }
    const grassInstances = new THREE.InstancedMesh(grassBladeGeo, grassBladeMat, Math.round(3600 * this.foliageDensity));
    grassInstances.castShadow = false;
    grassInstances.receiveShadow = true;

    // Glowing underground mushrooms
    const mushroomStemGeo = new THREE.CylinderGeometry(0.08, 0.13, 0.55, 6);
    const mushroomCapGeo = new THREE.ConeGeometry(0.42, 0.32, 8);
    const mushroomStemMat = mat(0xf4ead8, 0.85);
    const mushroomCapMat = new THREE.MeshStandardMaterial({ color: 0x4df2c5, emissive: 0x1cb892, emissiveIntensity: 1.15, roughness: 0.32 });
    const mushroomStems = new THREE.InstancedMesh(mushroomStemGeo, mushroomStemMat, 180);
    const mushroomCaps = new THREE.InstancedMesh(mushroomCapGeo, mushroomCapMat, 180);

    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const tint = new THREE.Color();

    const broadleafGreens = [0x429150, 0x52a658, 0x67bd60, 0x7bd16a, 0x4b9c56];
    const grassTints = [0x60b34e, 0x73c45b, 0x88d468, 0x54a348];
    const pineGreens = [0x2a6942, 0x357c4b, 0x418f54, 0x4ca15c];
    const bushGreens = [0x449652, 0x5ab05a, 0x70c663, 0x3a874d];
    const flowerColors = [0xfcd34d, 0xfb7185, 0x7dd3fc, 0xfef3c7, 0xc084fc];

    let treeCount = 0;
    let branchCount = 0;
    let canopyCount = 0;
    let pineTierCount = 0;
    let bushCount = 0;
    let flowerCount = 0;
    let fernCount = 0;
    let grassCount = 0;
    let mushroomCount = 0;

    const isInWater = (x: number, z: number): boolean =>
      Math.hypot(x - 118, z + 22) < 34 ||
      Math.hypot(x + 120, z + 38) < 31 ||
      Math.hypot(x - 24, z - 75) < 28 ||
      Math.hypot(x + 48, z + 132) < 28;

    // 1. Valley-wide lush broadleaf grove & hillside pines across all 4 quadrants
    for (let i = 0; i < 820 && (treeCount < trunks.count); i++) {
      const angle = i * 2.39996;
      const rad = 24 + Math.sqrt((i + 0.5) / 820) * 308;
      const x = Math.cos(angle) * rad + Math.sin(i * 1.7) * 6;
      const z = Math.sin(angle) * rad + Math.cos(i * 1.3) * 6;
      if (Math.abs(x) > 332 || Math.abs(z) > 332) continue;
      if (Math.hypot(x, z) < 22 || isInWater(x, z) || this.nearTrack(x, z, 11.5)) continue;

      const ground = this.getGroundHeight(x, z);
      const isPine = (i % 5 === 1 || i % 5 === 4) && pineTierCount + 3 <= pineTiers.count;
      const yaw = (i * 0.61) % (Math.PI * 2);

      if (isPine) {
        const height = 9.0 + (i % 7) * 1.05;
        position.set(x, ground + height * 0.36, z);
        quaternion.setFromAxisAngle(up, yaw);
        scale.set(0.66 + (i % 4) * 0.08, height / 9.2, 0.66 + (i % 4) * 0.08);
        matrix.compose(position, quaternion, scale);
        trunks.setMatrixAt(treeCount++, matrix);

        for (let tier = 0; tier < 3; tier++) {
          const tScale = (1.12 - tier * 0.24) * (0.85 + (i % 4) * 0.08);
          position.set(x, ground + height * (0.52 + tier * 0.22), z);
          quaternion.setFromAxisAngle(up, yaw + tier * 0.6);
          scale.set(tScale, tScale * 0.95, tScale);
          matrix.compose(position, quaternion, scale);
          tint.setHex(pineGreens[(i + tier) % pineGreens.length]!);
          pineTiers.setMatrixAt(pineTierCount, matrix);
          pineTiers.setColorAt(pineTierCount, tint);
          pineTierCount++;
        }
      } else if (canopyCount + 4 <= canopies.count) {
        const height = 7.4 + (i % 9) * 0.72;
        position.set(x, ground + height * 0.5, z);
        quaternion.setFromAxisAngle(up, yaw);
        scale.set(0.8 + (i % 5) * 0.1, height / 8, 0.8 + (i % 4) * 0.11);
        matrix.compose(position, quaternion, scale);
        trunks.setMatrixAt(treeCount++, matrix);

        for (let limb = 0; limb < 2 && branchCount < branches.count; limb++) {
          position.set(
            x + Math.sin(yaw + limb * Math.PI) * 1.45,
            ground + height * (0.67 + 0.09 * limb),
            z + Math.cos(yaw + limb * Math.PI) * 1.45,
          );
          const dir = new THREE.Vector3(Math.sin(yaw + limb * Math.PI) * 0.76, 0.58, Math.cos(yaw + limb * Math.PI) * 0.76).normalize();
          quaternion.setFromUnitVectors(up, dir);
          scale.set(0.75 + (i % 3) * 0.12, 0.84 + (i % 4) * 0.1, 0.75 + (i % 3) * 0.12);
          matrix.compose(position, quaternion, scale);
          branches.setMatrixAt(branchCount++, matrix);
        }

        const clumps = 3 + (i % 2);
        for (let leaf = 0; leaf < clumps && canopyCount < canopies.count; leaf++) {
          const cAngle = (leaf / clumps) * Math.PI * 2 + yaw;
          position.set(x + Math.cos(cAngle) * 2.45, ground + height + (leaf % 2) * 1.2, z + Math.sin(cAngle) * 2.25);
          quaternion.setFromAxisAngle(up, cAngle);
          const puff = 0.84 + ((i + leaf * 3) % 6) * 0.12;
          scale.set(puff * 1.25, puff * 0.84, puff);
          matrix.compose(position, quaternion, scale);
          tint.setHex(broadleafGreens[(i + leaf) % broadleafGreens.length]!);
          canopies.setMatrixAt(canopyCount, matrix);
          canopies.setColorAt(canopyCount, tint);
          canopyCount++;
        }
      }

      // Surround trees with ferns & glowing mushrooms
      if (fernCount + 5 <= fernInstances.count) {
        const px = x + Math.sin(i * 3.1) * 2.5;
        const pz = z + Math.cos(i * 3.1) * 2.5;
        const fg = this.getGroundHeight(px, pz);
        for (let frond = 0; frond < 5; frond++) {
          position.set(px + Math.cos(frond * 1.25) * 0.4, fg + 0.5, pz + Math.sin(frond * 1.25) * 0.4);
          quaternion.setFromEuler(new THREE.Euler(0.18, frond * 1.25, -0.28));
          scale.set(1, 1 + frond * 0.06, 0.55);
          matrix.compose(position, quaternion, scale);
          tint.setHex(frond % 2 === 0 ? 0x458b52 : 0x76b868);
          fernInstances.setMatrixAt(fernCount, matrix);
          fernInstances.setColorAt(fernCount, tint);
          fernCount++;
        }
      }
      if (i % 4 === 0 && mushroomCount < 180) {
        const mx = x + Math.cos(i) * 3.1;
        const mz = z + Math.sin(i) * 3.1;
        const mg = this.getGroundHeight(mx, mz);
        const ms = 0.78 + (i % 4) * 0.25;
        position.set(mx, mg + 0.25 * ms, mz);
        quaternion.setFromAxisAngle(up, yaw);
        scale.set(ms, ms, ms);
        matrix.compose(position, quaternion, scale);
        mushroomStems.setMatrixAt(mushroomCount, matrix);
        position.set(mx, mg + 0.54 * ms, mz);
        matrix.compose(position, quaternion, scale);
        mushroomCaps.setMatrixAt(mushroomCount, matrix);
        mushroomCount++;
      }
    }

    // 2. Trackside flowering bushes, wildflowers & lush grass embankments along the 1.84km railway
    for (let i = 0; i < 420 && bushCount < bushes.count; i++) {
      const t = i / 420;
      if (t < 0.035 || t > 0.965) continue;
      const pt = this.route.getPointAt(t);
      const tan = this.route.getTangentAt(t).normalize();
      const lat = new THREE.Vector3().crossVectors(tan, up).normalize();
      const side = i % 2 === 0 ? 1 : -1;
      const dist = 4.2 + (i % 5) * 1.8;
      const bx = pt.x + lat.x * side * dist;
      const bz = pt.z + lat.z * side * dist;
      if (isInWater(bx, bz)) continue;
      const bg = this.getGroundHeight(bx, bz);
      if (Math.abs(bg - pt.y) > 8) continue;

      const bs = 0.75 + (i % 4) * 0.24;
      position.set(bx, bg + bs * 0.52, bz);
      quaternion.setFromAxisAngle(up, i * 0.7);
      scale.set(bs * 1.25, bs * 0.85, bs * 1.15);
      matrix.compose(position, quaternion, scale);
      tint.setHex(bushGreens[i % bushGreens.length]!);
      bushes.setMatrixAt(bushCount, matrix);
      bushes.setColorAt(bushCount, tint);
      bushCount++;

      if (flowerCount + 2 <= flowers.count) {
        for (let fl = 0; fl < 2; fl++) {
          const fx = bx + Math.sin(i + fl * 2.1) * 0.58 * bs;
          const fz = bz + Math.cos(i + fl * 2.1) * 0.58 * bs;
          position.set(fx, bg + bs * 0.92, fz);
          quaternion.setFromEuler(new THREE.Euler(0.2, fl + i, 0.1));
          scale.setScalar(0.85 + (fl % 2) * 0.35);
          matrix.compose(position, quaternion, scale);
          tint.setHex(flowerColors[(i + fl) % flowerColors.length]!);
          flowers.setMatrixAt(flowerCount, matrix);
          flowers.setColorAt(flowerCount, tint);
          flowerCount++;
        }
      }
    }

    // 3. Meadow grass tufts & wildflowers across open glades
    for (let i = 0; i < 3600 && grassCount < grassInstances.count; i++) {
      const angle = i * 2.39996;
      const rad = 12 + Math.sqrt((i + 0.5) / 3600) * 320;
      const gx = Math.cos(angle) * rad;
      const gz = Math.sin(angle) * rad;
      if (isInWater(gx, gz) || this.nearTrack(gx, gz, 3.6)) continue;
      const gy = this.getGroundHeight(gx, gz);
      position.set(gx, gy + 0.32, gz);
      quaternion.setFromEuler(new THREE.Euler(0, angle, 0));
      scale.set(0.75 + (i % 4) * 0.18, 0.65 + (i % 5) * 0.16, 0.75 + (i % 4) * 0.18);
      matrix.compose(position, quaternion, scale);
      tint.setHex(grassTints[i % grassTints.length]!);
      grassInstances.setMatrixAt(grassCount, matrix);
      grassInstances.setColorAt(grassCount, tint);
      grassCount++;
    }

    trunks.count = treeCount;
    branches.count = branchCount;
    canopies.count = canopyCount;
    pineTiers.count = pineTierCount;
    bushes.count = bushCount;
    flowers.count = flowerCount;
    fernInstances.count = fernCount;
    grassInstances.count = grassCount;
    mushroomStems.count = mushroomCount;
    mushroomCaps.count = mushroomCount;

    for (const im of [trunks, branches, canopies, pineTiers, bushes, flowers, fernInstances, grassInstances, mushroomStems, mushroomCaps]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      this.distantWorldGroup.add(im);
    }
    trunks.castShadow = true;
    branches.castShadow = true;
    canopies.castShadow = true;
    pineTiers.castShadow = true;

    this.ownedGeometries.push(
      trunkGeometry,
      branchGeometry,
      canopyGeometry,
      pineConeGeo,
      bushGeo,
      flowerGeo,
      fernGeometry,
      grassBladeGeo,
      mushroomStemGeo,
      mushroomCapGeo,
    );
    this.ownedMaterials.push(
      trunkMaterial,
      branchMaterial,
      canopyMat,
      pineMat,
      bushMat,
      flowerMat,
      fernMat,
      grassBladeMat,
      mushroomStemMat,
      mushroomCapMat,
    );

    // Instanced Crystal Valley & Cavern Landmarks (9 clusters -> 3 draw calls instead of 297)
    const landmarkSpecs = [
      { x: 206, z: -38, c: 0xff8a3d, count: 18, scale: 1.35 },
      { x: 178, z: -94, c: 0x39e89f, count: 14, scale: 1.0 },
      { x: 45, z: -164, c: 0x45d2f7, count: 15, scale: 1.15 },
      { x: 138, z: 42, c: 0xb86bff, count: 14, scale: 1.25 },
      { x: -115, z: -110, c: 0x45e8ff, count: 12, scale: 1.05 },
      { x: 43, z: 178, c: 0xff963f, count: 22, scale: 1.7 },
      { x: -78, z: 220, c: 0x5bd8f0, count: 18, scale: 1.45 },
      { x: 118, z: 205, c: 0x42e8a4, count: 16, scale: 1.25 },
      { x: 180, z: 118, c: 0xc072ff, count: 16, scale: 1.45 },
    ];
    const lmShaftTotal = landmarkSpecs.reduce((s, e) => s + e.count, 0);
    const lmBaseGeo = new THREE.DodecahedronGeometry(1.5, 0);
    const lmShaftGeo = new THREE.CylinderGeometry(0.62, 1.0, 1.0, 6, 1);
    const lmTipGeo = new THREE.ConeGeometry(0.62, 1.0, 6);
    const lmRockMat = this.textures
      ? new THREE.MeshStandardMaterial({
          color: 0x6a7c70,
          map: this.textures.rock.map,
          normalMap: this.textures.rock.normalMap,
          roughness: 0.94,
        })
      : mat(0x4b5c50, 0.94);
    const lmCrystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: 0x1e383c,
      emissiveIntensity: 1.15,
      roughness: 0.16,
      metalness: 0.08,
      clearcoat: 0.9,
    });
    const lmBases = new THREE.InstancedMesh(lmBaseGeo, lmRockMat, landmarkSpecs.length);
    const lmShafts = new THREE.InstancedMesh(lmShaftGeo, lmCrystalMat, lmShaftTotal);
    const lmTips = new THREE.InstancedMesh(lmTipGeo, lmCrystalMat, lmShaftTotal);
    lmBases.castShadow = false;
    lmBases.receiveShadow = true;
    lmShafts.castShadow = false;
    lmTips.castShadow = false;
    this.ownedGeometries.push(lmBaseGeo, lmShaftGeo, lmTipGeo);
    this.ownedMaterials.push(lmRockMat, lmCrystalMat);

    const lmQuat = new THREE.Quaternion();
    const lmEuler = new THREE.Euler();
    let lmIdx = 0;
    for (let bIdx = 0; bIdx < landmarkSpecs.length; bIdx++) {
      const lm = landmarkSpecs[bIdx]!;
      const gy = this.getGroundHeight(lm.x, lm.z);
      position.set(lm.x, gy + lm.scale * 0.22, lm.z);
      lmEuler.set(0, 0.3, 0);
      lmQuat.setFromEuler(lmEuler);
      scale.set(1.9 * lm.scale, 0.36 * lm.scale, 1.6 * lm.scale);
      matrix.compose(position, lmQuat, scale);
      lmBases.setMatrixAt(bIdx, matrix);

      tint.setHex(lm.c);
      for (let i = 0; i < lm.count; i++) {
        const angle = i * 2.399;
        const height = lm.scale * (1.4 + (i % 6) * 0.58);
        const radius = lm.scale * (0.18 + (i % 4) * 0.25);
        const sx = lm.x + Math.cos(angle) * lm.scale * (i % 3) * 0.43;
        const sy = gy + lm.scale * 0.35 + height / 2;
        const sz = lm.z + Math.sin(angle) * lm.scale * (i % 3) * 0.43;
        position.set(sx, sy, sz);
        lmEuler.set(Math.sin(angle) * 0.16, angle, Math.cos(angle) * 0.16);
        lmQuat.setFromEuler(lmEuler);
        scale.set(radius, height, radius);
        matrix.compose(position, lmQuat, scale);
        lmShafts.setMatrixAt(lmIdx, matrix);
        lmShafts.setColorAt(lmIdx, tint);

        position.set(sx, sy + height * 0.52, sz);
        lmEuler.set(Math.PI, angle, 0);
        lmQuat.setFromEuler(lmEuler);
        scale.set(radius, height * 0.24, radius);
        matrix.compose(position, lmQuat, scale);
        lmTips.setMatrixAt(lmIdx, matrix);
        lmTips.setColorAt(lmIdx, tint);
        lmIdx++;
      }
    }
    lmShafts.count = lmIdx;
    lmTips.count = lmIdx;
    for (const im of [lmBases, lmShafts, lmTips]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      this.distantWorldGroup.add(im);
    }

    // Trackside crystal mineral accents
    const trackShardGeo = new THREE.OctahedronGeometry(0.45, 0);
    const trackShardColors = [0xff8a3d, 0x42e8ff, 0x45e6a8, 0xb86bff];
    const trackShards = trackShardColors.map((c) => {
      const m = new THREE.MeshPhysicalMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 1.05,
        roughness: 0.16,
        clearcoat: 0.85,
      });
      this.ownedMaterials.push(m);
      return new THREE.InstancedMesh(trackShardGeo, m, 60);
    });
    const tsCounts = [0, 0, 0, 0];
    for (let i = 0; i < 120; i++) {
      const t = i / 120;
      if (t < 0.04 || t > 0.96) continue;
      const pt = this.route.getPointAt(t);
      const tan = this.route.getTangentAt(t).normalize();
      const lat = new THREE.Vector3().crossVectors(tan, up).normalize();
      const side = i % 2 === 0 ? 1 : -1;
      const dist = 6.2 + (i % 5) * 2.2;
      const sx = pt.x + lat.x * side * dist;
      const sz = pt.z + lat.z * side * dist;
      if (isInWater(sx, sz)) continue;
      const sy = this.getGroundHeight(sx, sz);
      const idx = i % trackShards.length;
      if (tsCounts[idx]! < trackShards[idx]!.count) {
        const s = 0.72 + (i % 4) * 0.42;
        position.set(sx, sy + s * 0.55, sz);
        quaternion.setFromEuler(new THREE.Euler(0.2 * side, i * 0.9, 0.25 * side));
        scale.set(s * 0.65, s * 1.85, s * 0.65);
        matrix.compose(position, quaternion, scale);
        trackShards[idx]!.setMatrixAt(tsCounts[idx]!, matrix);
        tsCounts[idx] = tsCounts[idx]! + 1;
      }
    }
    this.ownedGeometries.push(trackShardGeo);
    for (let i = 0; i < trackShards.length; i++) {
      trackShards[i]!.count = tsCounts[i]!;
      trackShards[i]!.instanceMatrix.needsUpdate = true;
      trackShards[i]!.computeBoundingSphere();
      this.distantWorldGroup.add(trackShards[i]!);
    }

    // Instanced mossy boulders & hillside rocks around outer valley (128 meshes -> 2 draw calls)
    const boulderGeo = new THREE.DodecahedronGeometry(1, 1);
    const boulderMossGeo = new THREE.DodecahedronGeometry(1, 1);
    const boulderMat = this.textures
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.textures.rock.map,
          normalMap: this.textures.rock.normalMap,
          roughnessMap: this.textures.rock.roughnessMap,
          roughness: 0.92,
        })
      : mat(0x5d6e62, 0.92);
    const boulderMossMat = mat(0x428a49, 0.88);
    this.ownedGeometries.push(boulderGeo, boulderMossGeo);
    this.ownedMaterials.push(boulderMat, boulderMossMat);

    const outerBoulders = new THREE.InstancedMesh(boulderGeo, boulderMat, 64);
    const outerBoulderMoss = new THREE.InstancedMesh(boulderMossGeo, boulderMossMat, 64);
    outerBoulders.receiveShadow = true;
    outerBoulderMoss.receiveShadow = true;
    const boulderTints = [0x76887c, 0x88998d, 0x627a6c];
    let boulderIdx = 0;
    for (let i = 0; i < 64; i++) {
      const angle = i * 2.399;
      const radius = 248 + (i % 9) * 8;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (this.nearTrack(x, z, 12)) continue;
      const size = 3.8 + (i % 6) * 1.1;
      const ground = this.getGroundHeight(x, z);
      position.set(x, ground + size * 0.42, z);
      quaternion.setFromEuler(new THREE.Euler(angle, angle * 0.73, angle * 0.27));
      scale.set(size * 1.45, size * (0.95 + (i % 3) * 0.25), size);
      matrix.compose(position, quaternion, scale);
      outerBoulders.setMatrixAt(boulderIdx, matrix);
      tint.setHex(boulderTints[i % boulderTints.length]!);
      outerBoulders.setColorAt(boulderIdx, tint);

      position.set(x, ground + size * 0.92, z);
      quaternion.setFromEuler(new THREE.Euler(0, angle, 0));
      scale.set(size * 1.15, size * 0.28, size * 0.85);
      matrix.compose(position, quaternion, scale);
      outerBoulderMoss.setMatrixAt(boulderIdx, matrix);
      boulderIdx++;
    }
    outerBoulders.count = boulderIdx;
    outerBoulderMoss.count = boulderIdx;
    outerBoulders.instanceMatrix.needsUpdate = true;
    outerBoulderMoss.instanceMatrix.needsUpdate = true;
    if (outerBoulders.instanceColor) outerBoulders.instanceColor.needsUpdate = true;
    outerBoulders.computeBoundingSphere();
    outerBoulderMoss.computeBoundingSphere();
    this.distantWorldGroup.add(outerBoulders, outerBoulderMoss);

    this.buildTrackArches();
    this.buildBridgeSpans();
    this.buildTunnelPortals();
    this.buildFireflies();
  }

  private buildTrackArches(): void {
    const timber = mat(0x7d5137, 0.88);
    const vineMat = mat(0x4a9b53, 0.85);
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0xffe494, emissive: 0xffb347, emissiveIntensity: 2.2 });
    this.ownedMaterials.push(timber, vineMat, lanternMat);

    // Clean decorative vine-covered timber arches along sunlit open railway stretches (48 meshes -> 5 instanced draws)
    const archProgresses = [0.068, 0.21, 0.34, 0.54, 0.69, 0.85];
    const count = archProgresses.length;
    const postGeo = new THREE.CylinderGeometry(0.24, 0.3, 6.2, 7);
    const vinePuffGeo = new THREE.DodecahedronGeometry(0.85, 1);
    const lanternGeo = new THREE.SphereGeometry(0.18, 8, 6);
    const beamGeo = new THREE.BoxGeometry(7.6, 0.48, 0.58);
    const topVineGeo = new THREE.BoxGeometry(6.8, 0.28, 0.72);
    this.ownedGeometries.push(postGeo, vinePuffGeo, lanternGeo, beamGeo, topVineGeo);

    const posts = new THREE.InstancedMesh(postGeo, timber, count * 2);
    const vinePuffs = new THREE.InstancedMesh(vinePuffGeo, vineMat, count * 2);
    const lanterns = new THREE.InstancedMesh(lanternGeo, lanternMat, count * 2);
    const beams = new THREE.InstancedMesh(beamGeo, timber, count);
    const topVines = new THREE.InstancedMesh(topVineGeo, vineMat, count);

    const mtx = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const eul = new THREE.Euler();
    const local = new THREE.Vector3();

    let sideIdx = 0;
    for (let i = 0; i < count; i++) {
      const p = archProgresses[i]!;
      const center = this.route.getPointAt(p);
      const tangent = this.route.getTangentAt(p).normalize();
      const yaw = Math.atan2(tangent.x, tangent.z);
      eul.set(0, yaw, 0);
      quat.setFromEuler(eul);

      for (const side of [-1, 1]) {
        local.set(side * 3.4, 3.1, 0).applyQuaternion(quat).add(center);
        scl.set(1, 1, 1);
        mtx.compose(local, quat, scl);
        posts.setMatrixAt(sideIdx, mtx);

        local.set(side * 3.2, 5.7, 0).applyQuaternion(quat).add(center);
        scl.set(1.1, 0.8, 1.1);
        mtx.compose(local, quat, scl);
        vinePuffs.setMatrixAt(sideIdx, mtx);

        local.set(side * 3.0, 4.3, 0).applyQuaternion(quat).add(center);
        scl.set(1, 1, 1);
        mtx.compose(local, quat, scl);
        lanterns.setMatrixAt(sideIdx, mtx);
        sideIdx++;
      }

      pos.set(0, 6.1, 0).applyQuaternion(quat).add(center);
      scl.set(1, 1, 1);
      mtx.compose(pos, quat, scl);
      beams.setMatrixAt(i, mtx);

      pos.set(0, 6.42, 0).applyQuaternion(quat).add(center);
      mtx.compose(pos, quat, scl);
      topVines.setMatrixAt(i, mtx);
    }

    for (const im of [posts, vinePuffs, lanterns, beams, topVines]) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.closedLoopGroup.add(im);
    }
  }

  private buildFireflies(): void {
    const geo = new THREE.OctahedronGeometry(0.13, 0);
    const matGlow = new THREE.MeshBasicMaterial({ color: 0xd9ff85 });
    const count = 180;
    const mesh = new THREE.InstancedMesh(geo, matGlow, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const angle = i * 2.39996;
      const rad = 14 + Math.sqrt((i + 0.5) / count) * 260;
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;
      const y = this.getGroundHeight(x, z) + 1.4 + (i % 5) * 0.75;
      this.fireflySeeds.push({ x, y, z, phase: i * 0.47, radius: 1.5 + (i % 4) * 0.65 });
    }
    this.fireflyMesh = mesh;
    this.distantWorldGroup.add(mesh);
    this.ownedGeometries.push(geo);
    this.ownedMaterials.push(matGlow);
  }

  private buildWaterFeatures(): void {
    let poolMat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
    let cascadeMat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;

    if (this.textures) {
      const wMap = this.textures.water.map.clone();
      wMap.repeat.set(5, 5);
      wMap.needsUpdate = true;
      const wNorm = this.textures.water.normalMap.clone();
      wNorm.repeat.set(5, 5);
      wNorm.needsUpdate = true;
      const cMap = this.textures.waterfall.map.clone();
      cMap.repeat.set(2, 4);
      cMap.needsUpdate = true;
      const cNorm = this.textures.waterfall.normalMap.clone();
      cNorm.repeat.set(2, 4);
      cNorm.needsUpdate = true;
      this.ownedTextures.push(wMap, wNorm, cMap, cNorm);
      this.waterTexture = wMap;
      this.waterNormalTexture = wNorm;
      this.waterfallTexture = cMap;
      this.waterfallNormalTexture = cNorm;

      poolMat = new THREE.MeshPhysicalMaterial({
        color: 0x26b6cb,
        map: wMap,
        normalMap: wNorm,
        normalScale: new THREE.Vector2(0.85, 0.85),
        emissive: 0x094252,
        emissiveIntensity: 0.35,
        metalness: 0.12,
        roughness: 0.08,
        clearcoat: 0.88,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.9,
      });
      cascadeMat = new THREE.MeshPhysicalMaterial({
        color: 0x86f4ff,
        map: cMap,
        normalMap: cNorm,
        normalScale: new THREE.Vector2(0.8, 0.8),
        emissive: 0x24b4d4,
        emissiveIntensity: 0.65,
        roughness: 0.14,
        clearcoat: 0.7,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
      });
    } else {
      const wt = this.createProceduralTexture('water');
      if (wt) wt.repeat.set(5, 5);
      const ct = this.createProceduralTexture('waterfall');
      if (ct) ct.repeat.set(2, 4);
      this.waterTexture = wt;
      this.waterfallTexture = ct;
      poolMat = new THREE.MeshStandardMaterial({
        color: 0x1ea3b8,
        map: wt,
        emissive: 0x0c4959,
        emissiveIntensity: 0.45,
        metalness: 0.62,
        roughness: 0.08,
        transparent: true,
        opacity: 0.88,
      });
      cascadeMat = new THREE.MeshStandardMaterial({
        color: 0x86f4ff,
        map: ct,
        emissive: 0x24b4d4,
        emissiveIntensity: 0.7,
        roughness: 0.18,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      });
    }
    const foamMat = new THREE.MeshStandardMaterial({
      color: 0xe6fcff,
      emissive: 0x9af0ff,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      transparent: true,
      opacity: 0.78,
    });
    const lilyMat = mat(0x3ba84f, 0.72);
    const lotusMat = mat(0xfda4af, 0.55);
    const reedMat = mat(0x528f44, 0.86);
    const shoreRockMat = mat(0x637369, 0.92);
    this.ownedMaterials.push(poolMat, cascadeMat, foamMat, lilyMat, lotusMat, reedMat, shoreRockMat);

    // 4 turquoise lagoons & cascading waterfalls
    const pools: Array<{ x: number; z: number; rx: number; rz: number; cascadeHeight?: number; rotY?: number }> = [
      { x: 118, z: -22, rx: 32, rz: 22, cascadeHeight: 28, rotY: 0.6 },
      { x: -120, z: -38, rx: 28, rz: 20, cascadeHeight: 24, rotY: -0.9 },
      { x: 24, z: 75, rx: 26, rz: 18 },
      { x: -48, z: -132, rx: 24, rz: 17, cascadeHeight: 20, rotY: 2.1 },
    ];

    const lilyGeo = new THREE.CylinderGeometry(0.85, 0.85, 0.06, 12);
    const lotusGeo = new THREE.OctahedronGeometry(0.26, 0);
    const reedGeo = new THREE.CylinderGeometry(0.05, 0.08, 1.85, 5);
    const lilies = new THREE.InstancedMesh(lilyGeo, lilyMat, 72);
    const lotuses = new THREE.InstancedMesh(lotusGeo, lotusMat, 36);
    const reeds = new THREE.InstancedMesh(reedGeo, reedMat, 140);
    let lilyIdx = 0;
    let lotusIdx = 0;
    let reedIdx = 0;
    const mtx = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();

    const shoreRockGeo = new THREE.DodecahedronGeometry(1.25, 0);
    const shoreRocks = new THREE.InstancedMesh(shoreRockGeo, shoreRockMat, pools.length * 6);
    let rockIdx = 0;

    for (const [pIdx, p] of pools.entries()) {
      const ground = this.getGroundHeight(p.x, p.z);
      const poolMesh = this.addMesh(new THREE.CircleGeometry(1, 28), poolMat, this.distantWorldGroup, [p.x, ground + 0.16, p.z], [p.rx, p.rz, 1], [-Math.PI / 2, 0, 0]);
      poolMesh.receiveShadow = true;

      // Shore stones & cattail reeds along the water's rim
      for (let r = 0; r < 18; r++) {
        const ang = (r / 18) * Math.PI * 2 + pIdx * 0.5;
        const sx = p.x + Math.cos(ang) * (p.rx * 0.96);
        const sz = p.z + Math.sin(ang) * (p.rz * 0.96);
        const sg = this.getGroundHeight(sx, sz);
        if (r % 3 === 0 && rockIdx < shoreRocks.count) {
          const rs = 0.88 + (r % 2) * 0.4;
          pos.set(sx, sg + 0.35, sz);
          quat.setFromEuler(new THREE.Euler(0, ang, 0));
          scl.set(1.4 * rs, 0.7 * rs, 1.2 * rs);
          mtx.compose(pos, quat, scl);
          shoreRocks.setMatrixAt(rockIdx++, mtx);
        }
        if (reedIdx < reeds.count) {
          pos.set(sx + Math.sin(r) * 0.6, sg + 0.85, sz + Math.cos(r) * 0.6);
          quat.setFromEuler(new THREE.Euler(0.08 * Math.sin(r), ang, 0.08 * Math.cos(r)));
          scl.set(1, 0.8 + (r % 3) * 0.22, 1);
          mtx.compose(pos, quat, scl);
          reeds.setMatrixAt(reedIdx++, mtx);
        }
      }

      // Floating lily pads & lotus blossoms
      for (let l = 0; l < 16 && lilyIdx < lilies.count; l++) {
        const ang = l * 2.399 + pIdx;
        const dist = 0.25 + ((l * 0.13) % 0.55);
        const lx = p.x + Math.cos(ang) * p.rx * dist;
        const lz = p.z + Math.sin(ang) * p.rz * dist;
        const ls = 0.75 + (l % 4) * 0.22;
        pos.set(lx, ground + 0.22, lz);
        quat.setFromEuler(new THREE.Euler(0, ang, 0));
        scl.set(ls, 1, ls);
        mtx.compose(pos, quat, scl);
        lilies.setMatrixAt(lilyIdx++, mtx);
        if (l % 2 === 0 && lotusIdx < lotuses.count) {
          pos.set(lx, ground + 0.38, lz);
          scl.setScalar(0.85);
          mtx.compose(pos, quat, scl);
          lotuses.setMatrixAt(lotusIdx++, mtx);
        }
      }

      if (p.cascadeHeight) {
        const ch = p.cascadeHeight;
        const rot = p.rotY ?? 0;
        const fallPos = new THREE.Vector3(p.x + Math.sin(rot) * (p.rx * 0.55), ground + ch * 0.5, p.z + Math.cos(rot) * (p.rz * 0.55));
        const cliff = this.addMesh(new THREE.DodecahedronGeometry(1, 1), shoreRockMat, this.distantWorldGroup,
          [fallPos.x + Math.sin(rot) * 6, ground + ch * 0.45, fallPos.z + Math.cos(rot) * 6], [10, ch * 0.65, 8], [0, rot, 0]);
        cliff.userData.cameraObstacle = true;
        // Mossy cliff top
        this.addMesh(new THREE.DodecahedronGeometry(1, 1), lilyMat, this.distantWorldGroup,
          [fallPos.x + Math.sin(rot) * 6, ground + ch * 0.85, fallPos.z + Math.cos(rot) * 6], [8.5, ch * 0.18, 6.8], [0, rot, 0]);
        this.addMesh(new THREE.PlaneGeometry(7.5, ch, 1, 6), cascadeMat, this.distantWorldGroup,
          [fallPos.x, fallPos.y, fallPos.z], undefined, [-0.14, rot + Math.PI, 0]);
        this.addMesh(new THREE.TorusGeometry(4.4, 0.95, 6, 18), foamMat, this.distantWorldGroup,
          [fallPos.x, ground + 0.35, fallPos.z], [1, 1, 0.35], [-Math.PI / 2, 0, 0]);
      }
    }
    shoreRocks.count = rockIdx;
    lilies.count = lilyIdx;
    lotuses.count = lotusIdx;
    reeds.count = reedIdx;
    for (const im of [shoreRocks, lilies, lotuses, reeds]) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.distantWorldGroup.add(im);
    }
    this.ownedGeometries.push(shoreRockGeo, lilyGeo, lotusGeo, reedGeo);
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.fireflyTime += safeDt;
    if (this.waterTexture) {
      this.waterTexture.offset.x = (this.waterTexture.offset.x + safeDt * 0.04) % 1;
      this.waterTexture.offset.y = (this.waterTexture.offset.y + safeDt * 0.025) % 1;
    }
    if (this.waterNormalTexture) {
      this.waterNormalTexture.offset.x = (this.waterNormalTexture.offset.x - safeDt * 0.032) % 1;
      this.waterNormalTexture.offset.y = (this.waterNormalTexture.offset.y + safeDt * 0.028) % 1;
    }
    if (this.waterfallTexture) {
      this.waterfallTexture.offset.y = (this.waterfallTexture.offset.y + safeDt * 0.85) % 1;
    }
    if (this.waterfallNormalTexture) {
      this.waterfallNormalTexture.offset.y = (this.waterfallNormalTexture.offset.y + safeDt * 1.1) % 1;
    }
    if (this.fireflyMesh) {
      this.animQuat.identity();
      for (let i = 0; i < this.fireflySeeds.length; i++) {
        const s = this.fireflySeeds[i]!;
        const t = this.fireflyTime * 0.9 + s.phase;
        this.animPos.set(
          s.x + Math.cos(t) * s.radius,
          s.y + Math.sin(t * 1.6) * 0.55,
          s.z + Math.sin(t * 0.85) * s.radius,
        );
        const pulse = 0.65 + 0.45 * Math.sin(t * 3.1);
        this.animScale.setScalar(pulse);
        this.animMat.compose(this.animPos, this.animQuat, this.animScale);
        this.fireflyMesh.setMatrixAt(i, this.animMat);
      }
      this.fireflyMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private nearTrack(x: number, z: number, clearance: number): boolean {
    for (let i = 0; i <= 160; i++) {
      const point = this.route.getPointAt(i / 160);
      if ((point.x - x) ** 2 + (point.z - z) ** 2 < clearance ** 2) return true;
    }
    return false;
  }

  private buildBridgeSpans(): void {
    const timber = mat(0x785038, 0.9);
    const iron = mat(0x6d7982, 0.35, 0.66);
    this.ownedMaterials.push(timber, iron);
    const xAxis = new THREE.Vector3(1, 0, 0);
    const tieGeo = new THREE.BoxGeometry(3.4, 0.32, 0.42);
    const postGeo = new THREE.BoxGeometry(0.22, 1.45, 0.22);
    const pillarGeo = new THREE.BoxGeometry(0.5, 1, 0.5);
    this.ownedGeometries.push(tieGeo, postGeo, pillarGeo);

    const ties = new THREE.InstancedMesh(tieGeo, timber, 121);
    const posts = new THREE.InstancedMesh(postGeo, iron, 242);
    const pillars = new THREE.InstancedMesh(pillarGeo, timber, 40);
    let tieIdx = 0;
    let postIdx = 0;
    let pillarIdx = 0;
    const mtx = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const idQuat = new THREE.Quaternion();
    const scl = new THREE.Vector3(1, 1, 1);

    for (let i = 0; i <= 120; i++) {
      const point = this.route.getPointAt(i / 120);
      if (point.y < this.getGroundHeight(point.x, point.z) + 9) continue;
      const tangent = this.route.getTangentAt(i / 120).normalize();
      const lateral = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
      if (lateral.lengthSq() < 0.5) lateral.set(1, 0, 0);
      quat.setFromUnitVectors(xAxis, lateral);
      pos.set(point.x, point.y - 0.52, point.z);
      scl.set(1, 1, 1);
      mtx.compose(pos, quat, scl);
      ties.setMatrixAt(tieIdx++, mtx);

      for (const side of [-1, 1]) {
        const railPoint = point.clone().addScaledVector(lateral, side * 1.72);
        railPoint.y += 0.72;
        pos.set(railPoint.x, railPoint.y - 0.72, railPoint.z);
        mtx.compose(pos, quat, scl);
        posts.setMatrixAt(postIdx++, mtx);
        if (i % 8 === 0 && pillarIdx < pillars.count) {
          const base = this.getGroundHeight(railPoint.x, railPoint.z);
          const height = Math.max(1, point.y - base);
          pos.set(railPoint.x, base + height / 2, railPoint.z);
          scl.set(1, height, 1);
          mtx.compose(pos, idQuat, scl);
          pillars.setMatrixAt(pillarIdx++, mtx);
          scl.set(1, 1, 1);
        }
      }
    }
    ties.count = tieIdx;
    posts.count = postIdx;
    pillars.count = pillarIdx;
    for (const im of [ties, posts, pillars]) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.closedLoopGroup.add(im);
    }
  }

  private buildTunnelPortals(): void {
    const wood = mat(0x7e5339, 0.92);
    const iron = mat(0x656b76, 0.4, 0.6);
    const mossShell = new THREE.MeshStandardMaterial({ color: 0x3b5944, roughness: 0.94, side: THREE.DoubleSide });
    const vineTrim = mat(0x4a9650, 0.88);
    const lanternGlow = new THREE.MeshStandardMaterial({ color: 0xd8ff96, emissive: 0x6ef0a4, emissiveIntensity: 2.0 });
    this.ownedMaterials.push(wood, iron, mossShell, vineTrim, lanternGlow);

    const steps = 10;
    const totalArches = this.tunnelSpans.length * (steps + 1);
    const postGeo = new THREE.BoxGeometry(1, 1, 1);
    const braceGeo = new THREE.BoxGeometry(0.42, 3.2, 0.42);
    const beamGeo = new THREE.BoxGeometry(1, 0.72, 1);
    const vineGeo = new THREE.BoxGeometry(9.8, 0.45, 1.45);
    const shellGeo = new THREE.CylinderGeometry(5.6, 5.9, 10.5, 10, 1, true, -Math.PI * 0.1, Math.PI * 1.2);
    const lanternGeo = new THREE.SphereGeometry(0.24, 8, 6);
    this.ownedGeometries.push(postGeo, braceGeo, beamGeo, vineGeo, shellGeo, lanternGeo);

    const posts = new THREE.InstancedMesh(postGeo, wood, totalArches * 2);
    const braces = new THREE.InstancedMesh(braceGeo, iron, totalArches * 2);
    const beams = new THREE.InstancedMesh(beamGeo, wood, totalArches);
    const vines = new THREE.InstancedMesh(vineGeo, vineTrim, this.tunnelSpans.length * 2);
    const shells = new THREE.InstancedMesh(shellGeo, mossShell, totalArches);
    const lanterns = new THREE.InstancedMesh(lanternGeo, lanternGlow, totalArches);
    posts.castShadow = true;
    braces.castShadow = true;

    let postIdx = 0;
    let braceIdx = 0;
    let beamIdx = 0;
    let vineIdx = 0;
    let shellIdx = 0;
    let lanternIdx = 0;

    const archQuat = new THREE.Quaternion();
    const archEuler = new THREE.Euler();
    const localQuat = new THREE.Quaternion();
    const worldQuat = new THREE.Quaternion();
    const shellRotQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    const localPos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const mtx = new THREE.Matrix4();

    for (const [start, end] of this.tunnelSpans) {
      for (let s = 0; s <= steps; s++) {
        const t = THREE.MathUtils.lerp(start, end, s / steps);
        const center = this.route.getPointAt(t);
        const tangent = this.route.getTangentAt(t).normalize();
        const yaw = Math.atan2(tangent.x, tangent.z);
        const pitch = -Math.asin(THREE.MathUtils.clamp(tangent.y, -0.5, 0.5));
        archEuler.set(pitch, yaw, 0);
        archQuat.setFromEuler(archEuler);

        const isPortal = s === 0 || s === steps;
        for (const side of [-1, 1]) {
          localPos.set(side * 4.2, isPortal ? 4.75 : 3.2, 0).applyQuaternion(archQuat).add(center);
          scl.set(isPortal ? 0.85 : 0.48, isPortal ? 9.5 : 6.4, isPortal ? 1.1 : 0.55);
          mtx.compose(localPos, archQuat, scl);
          posts.setMatrixAt(postIdx++, mtx);

          localPos.set(side * 3.1, 5.2, 0).applyQuaternion(archQuat).add(center);
          localQuat.setFromEuler(new THREE.Euler(0, 0, side * -0.7));
          worldQuat.copy(archQuat).multiply(localQuat);
          scl.set(1, 1, 1);
          mtx.compose(localPos, worldQuat, scl);
          braces.setMatrixAt(braceIdx++, mtx);
        }

        localPos.set(0, isPortal ? 9.4 : 6.3, 0).applyQuaternion(archQuat).add(center);
        scl.set(9.4, 1, isPortal ? 1.2 : 0.65);
        mtx.compose(localPos, archQuat, scl);
        beams.setMatrixAt(beamIdx++, mtx);

        if (isPortal && vineIdx < vines.count) {
          localPos.set(0, 9.95, 0).applyQuaternion(archQuat).add(center);
          scl.set(1, 1, 1);
          mtx.compose(localPos, archQuat, scl);
          vines.setMatrixAt(vineIdx++, mtx);
        }

        localPos.set(0, 1.4, 0).applyQuaternion(archQuat).add(center);
        worldQuat.copy(archQuat).multiply(shellRotQuat);
        scl.set(1, 1, 1.15);
        mtx.compose(localPos, worldQuat, scl);
        shells.setMatrixAt(shellIdx++, mtx);

        if (s % 2 === 1 && lanternIdx < lanterns.count) {
          localPos.set(s % 4 === 1 ? -3.4 : 3.4, 4.3, 0).applyQuaternion(archQuat).add(center);
          scl.set(1, 1, 1);
          mtx.compose(localPos, archQuat, scl);
          lanterns.setMatrixAt(lanternIdx++, mtx);
        }
      }
    }
    posts.count = postIdx;
    braces.count = braceIdx;
    beams.count = beamIdx;
    vines.count = vineIdx;
    shells.count = shellIdx;
    lanterns.count = lanternIdx;
    for (const im of [posts, braces, beams, vines, shells, lanterns]) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.closedLoopGroup.add(im);
    }
  }

  public dispose(): void {
    this.interactables.forEach((interactable) => interactable.dispose());
    this.interactables.length = 0;
    this.colliders.length = 0;
    this.train.dispose();
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.ownedMaterials.forEach((material) => material.dispose());
    this.ownedTextures.forEach((texture) => texture.dispose());
    this.collisionDebug?.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose()); else material.dispose();
      }
    });
    this.scene.clear();
  }
}

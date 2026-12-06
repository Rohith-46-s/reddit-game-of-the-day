import * as THREE from 'three';
import {
  BUILDING_CATALOG,
  BuildingDefinition,
  CropId,
  computeCropProgress,
  getBuildingDefinition,
} from './economy';
import { FarmPlotSave, PlacedBuildingSave } from './storage';

interface AnimatedVillageProp {
  kind: 'wheel' | 'generator-core' | 'generator-ring' | 'flag' | 'ready-crop';
  object: THREE.Object3D;
  phase: number;
}

interface FarmPlotVisual {
  id: number;
  root: THREE.Group;
  hitMesh: THREE.Mesh;
  soilMesh: THREE.Mesh;
  soilMat: THREE.MeshStandardMaterial;
  lockGroup: THREE.Group;
  cropRoot: THREE.Group;
  readyRing: THREE.Mesh;
  waterBadge: THREE.Mesh;
  renderedKey: string;
}

interface PlacedVisual {
  save: PlacedBuildingSave;
  group: THREE.Group;
  hitBox: THREE.Mesh;
}

const FARM_CENTER_X = -24;
const FARM_CENTER_Z = 26;
const FARM_COLS = 4;
const FARM_SPACING = 4.4;

export class VillageSystem {
  public readonly group = new THREE.Group();
  private readonly buildingsRoot = new THREE.Group();
  private readonly farmRoot = new THREE.Group();
  private readonly gridOverlay = new THREE.Group();
  private readonly previewRoot = new THREE.Group();

  private readonly placedMap = new Map<string, PlacedVisual>();
  private readonly farmVisuals: FarmPlotVisual[] = [];
  private readonly animatedProps: AnimatedVillageProp[] = [];
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  // Shared materials for Village & Crops
  private readonly timberMat = this.makeMat(0x7c5137, 0.86, 0.04);
  private readonly darkTimberMat = this.makeMat(0x4b3124, 0.88, 0.04);
  private readonly roofRedMat = this.makeMat(0xb84a2d, 0.78, 0.05);
  private readonly roofSlateMat = this.makeMat(0x475569, 0.74, 0.14);
  private readonly roofCopperMat = this.makeMat(0x2a8c82, 0.42, 0.45);
  private readonly stoneWallMat = this.makeMat(0x7c858b, 0.9, 0.02);
  private readonly plasterMat = this.makeMat(0xe7dec8, 0.88, 0);
  private readonly ironMat = this.makeMat(0x475569, 0.34, 0.74);
  private readonly brassMat = this.makeMat(0xe2b14e, 0.28, 0.78);
  private readonly glassMat = new THREE.MeshStandardMaterial({
    color: 0xa5f3fc,
    emissive: 0x0e7490,
    emissiveIntensity: 0.3,
    roughness: 0.15,
    metalness: 0.25,
    transparent: true,
    opacity: 0.72,
  });
  private readonly warmWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffeba8,
    emissive: 0xffa73b,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  private readonly cyanCrystalMat = new THREE.MeshStandardMaterial({
    color: 0x54ebff,
    emissive: 0x16b6d8,
    emissiveIntensity: 1.25,
    roughness: 0.18,
  });
  private readonly emeraldCrystalMat = new THREE.MeshStandardMaterial({
    color: 0x3ef5a9,
    emissive: 0x15b476,
    emissiveIntensity: 1.2,
    roughness: 0.18,
  });
  private readonly foliageMat = this.makeMat(0x3f8d4a, 0.85, 0.02);
  private readonly foliageLightMat = this.makeMat(0x63b859, 0.84, 0.02);
  private readonly blossomGoldMat = this.makeMat(0xfbbf24, 0.55, 0);
  private readonly blossomCoralMat = this.makeMat(0xfb7185, 0.55, 0);
  private readonly waterMat = new THREE.MeshStandardMaterial({
    color: 0x26c6da,
    emissive: 0x0891b2,
    emissiveIntensity: 0.55,
    roughness: 0.12,
    metalness: 0.4,
    transparent: true,
    opacity: 0.88,
  });
  private readonly hearthMat = new THREE.MeshStandardMaterial({
    color: 0xff9f43,
    emissive: 0xff521b,
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });

  // Preview ghost state
  private previewCatalogId: string | null = null;
  private previewMesh: THREE.Group | null = null;
  private previewMatValid: THREE.MeshStandardMaterial;
  private previewMatInvalid: THREE.MeshStandardMaterial;
  private previewRingMat: THREE.MeshBasicMaterial;
  private previewRing: THREE.Mesh;
  private previewRotation = 0;
  private readonly previewPos = new THREE.Vector3(16, 0, 14);
  private previewValid = false;
  private elapsed = 0;

  constructor(getGroundHeight: (x: number, z: number) => number) {
    this.ownedMats.push(
      this.glassMat,
      this.warmWindowMat,
      this.cyanCrystalMat,
      this.emeraldCrystalMat,
      this.waterMat,
      this.hearthMat,
    );

    this.previewMatValid = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.previewMatInvalid = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      emissive: 0xdc2626,
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.previewRingMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });
    this.ownedMats.push(this.previewMatValid, this.previewMatInvalid, this.previewRingMat);

    const ringGeo = this.trackGeo(new THREE.RingGeometry(1.5, 1.85, 28));
    this.previewRing = new THREE.Mesh(ringGeo, this.previewRingMat);
    this.previewRing.rotation.x = -Math.PI / 2;
    this.previewRing.position.y = 0.08;
    this.previewRoot.add(this.previewRing);
    this.previewRoot.visible = false;

    this.group.add(this.buildingsRoot, this.farmRoot, this.gridOverlay, this.previewRoot);

    this.buildBuildGridOverlay(getGroundHeight);
    this.buildFarmTerrace(getGroundHeight);
  }

  private makeMat(color: number, roughness = 0.85, metalness = 0): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.ownedMats.push(m);
    return m;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeos.push(geo);
    return geo;
  }

  private buildBuildGridOverlay(getGroundHeight: (x: number, z: number) => number): void {
    const gridMat = new THREE.LineBasicMaterial({ color: 0x6ee7b7, transparent: true, opacity: 0.34 });
    this.ownedMats.push(gridMat);

    const verts: number[] = [];
    const minX = -42;
    const maxX = 42;
    const minZ = -22;
    const maxZ = 58;
    const step = 4;

    for (let x = minX; x <= maxX; x += step) {
      const y0 = getGroundHeight(x, minZ) + 0.08;
      const y1 = getGroundHeight(x, maxZ) + 0.08;
      verts.push(x, y0, minZ, x, y1, maxZ);
    }
    for (let z = minZ; z <= maxZ; z += step) {
      const y0 = getGroundHeight(minX, z) + 0.08;
      const y1 = getGroundHeight(maxX, z) + 0.08;
      verts.push(minX, y0, z, maxX, y1, z);
    }

    const lineGeo = this.trackGeo(new THREE.BufferGeometry());
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const lines = new THREE.LineSegments(lineGeo, gridMat);
    this.gridOverlay.add(lines);
    this.gridOverlay.visible = false;
  }

  private buildFarmTerrace(getGroundHeight: (x: number, z: number) => number): void {
    const startX = FARM_CENTER_X - ((FARM_COLS - 1) * FARM_SPACING) / 2;
    const startZ = FARM_CENTER_Z - ((FARM_COLS - 1) * FARM_SPACING) / 2;

    // Decorative Farm Terrace Fence & Signpost
    const gCenter = getGroundHeight(FARM_CENTER_X, FARM_CENTER_Z);
    const signGroup = new THREE.Group();
    signGroup.position.set(FARM_CENTER_X + 10.2, getGroundHeight(FARM_CENTER_X + 10.2, FARM_CENTER_Z - 6), FARM_CENTER_Z - 6);
    const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 2.6, 7)), this.darkTimberMat);
    post.position.y = 1.3;
    const board = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.1, 0.9, 0.16)), this.timberMat);
    board.position.y = 2.25;
    const emblem = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.24, 0)), this.blossomGoldMat);
    emblem.position.set(0, 2.85, 0);
    signGroup.add(post, board, emblem);
    this.farmRoot.add(signGroup);

    // Subtle stone terrace rim around the 16-plot garden
    const borderMat = this.makeMat(0x738275, 0.92, 0.02);
    const frameGeo = this.trackGeo(new THREE.BoxGeometry(19.2, 0.22, 19.2));
    const terracePad = new THREE.Mesh(frameGeo, borderMat);
    terracePad.position.set(FARM_CENTER_X, gCenter - 0.06, FARM_CENTER_Z);
    terracePad.receiveShadow = true;
    this.farmRoot.add(terracePad);

    const frameRimGeo = this.trackGeo(new THREE.BoxGeometry(3.55, 0.28, 3.55));
    const soilGeo = this.trackGeo(new THREE.BoxGeometry(3.15, 0.32, 3.15));
    const hitGeo = this.trackGeo(new THREE.BoxGeometry(3.5, 1.5, 3.5));
    const ringGeo = this.trackGeo(new THREE.RingGeometry(1.38, 1.62, 24));
    const lockPostGeo = this.trackGeo(new THREE.BoxGeometry(2.6, 0.16, 0.16));
    const lockPillarGeo = this.trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 0.72, 6));
    const waterDropGeo = this.trackGeo(new THREE.OctahedronGeometry(0.16, 0));

    const readyRingMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const lockMat = this.makeMat(0x64748b, 0.65, 0.25);
    this.ownedMats.push(readyRingMat);

    for (let i = 0; i < 16; i++) {
      const col = i % FARM_COLS;
      const row = Math.floor(i / FARM_COLS);
      const px = startX + col * FARM_SPACING;
      const pz = startZ + row * FARM_SPACING;
      const py = getGroundHeight(px, pz);

      const root = new THREE.Group();
      root.position.set(px, py, pz);

      const frame = new THREE.Mesh(frameRimGeo, this.timberMat);
      frame.position.y = 0.14;
      frame.castShadow = true;
      frame.receiveShadow = true;

      const soilMat = new THREE.MeshStandardMaterial({ color: 0x866143, roughness: 0.95 });
      this.ownedMats.push(soilMat);
      const soilMesh = new THREE.Mesh(soilGeo, soilMat);
      soilMesh.position.y = 0.17;
      soilMesh.receiveShadow = true;

      const hitMesh = new THREE.Mesh(hitGeo, soilMat);
      hitMesh.position.y = 0.75;
      hitMesh.visible = false;
      hitMesh.userData.farmPlotId = i;

      const readyRing = new THREE.Mesh(ringGeo, readyRingMat);
      readyRing.rotation.x = -Math.PI / 2;
      readyRing.position.y = 0.36;
      readyRing.visible = false;

      const waterBadge = new THREE.Mesh(waterDropGeo, this.waterMat);
      waterBadge.position.set(1.25, 0.52, 1.25);
      waterBadge.visible = false;

      const lockGroup = new THREE.Group();
      const cross1 = new THREE.Mesh(lockPostGeo, lockMat);
      cross1.position.y = 0.56;
      cross1.rotation.y = Math.PI / 4;
      const cross2 = new THREE.Mesh(lockPostGeo, lockMat);
      cross2.position.y = 0.56;
      cross2.rotation.y = -Math.PI / 4;
      for (const sx of [-1.2, 1.2]) {
        for (const sz of [-1.2, 1.2]) {
          const lp = new THREE.Mesh(lockPillarGeo, this.darkTimberMat);
          lp.position.set(sx, 0.38, sz);
          lockGroup.add(lp);
        }
      }
      lockGroup.add(cross1, cross2);

      const cropRoot = new THREE.Group();
      cropRoot.position.y = 0.32;

      root.add(frame, soilMesh, hitMesh, readyRing, waterBadge, lockGroup, cropRoot);
      this.farmRoot.add(root);

      this.farmVisuals.push({
        id: i,
        root,
        hitMesh,
        soilMesh,
        soilMat,
        lockGroup,
        cropRoot,
        readyRing,
        waterBadge,
        renderedKey: '',
      });
    }
  }

  public getFarmCenter(): THREE.Vector3 {
    return new THREE.Vector3(FARM_CENTER_X, 0, FARM_CENTER_Z);
  }

  public setBuildMode(active: boolean): void {
    this.gridOverlay.visible = active;
    this.previewRoot.visible = active && this.previewCatalogId !== null;
  }

  public setPreviewCatalog(catalogId: string | null): void {
    if (this.previewCatalogId === catalogId) return;
    this.previewCatalogId = catalogId;
    if (this.previewMesh) {
      this.previewRoot.remove(this.previewMesh);
      this.disposeObjectTree(this.previewMesh);
      this.previewMesh = null;
    }
    if (!catalogId) {
      this.previewRoot.visible = false;
      return;
    }
    const def = getBuildingDefinition(catalogId);
    if (!def) return;

    const ghost = this.buildBuildingMesh(catalogId, 1, true);
    ghost.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.material = this.previewMatValid;
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    this.previewMesh = ghost;
    this.previewMesh.rotation.y = this.previewRotation;
    this.previewRoot.add(ghost);
    const radiusScale = Math.max(0.75, def.footprint * 0.42);
    this.previewRing.scale.set(radiusScale, radiusScale, 1);
    this.previewRoot.visible = this.gridOverlay.visible;
  }

  public rotatePreview(): number {
    this.previewRotation = (this.previewRotation + Math.PI / 4) % (Math.PI * 2);
    if (this.previewMesh) {
      this.previewMesh.rotation.y = this.previewRotation;
    }
    return this.previewRotation;
  }

  public getPreviewRotation(): number {
    return this.previewRotation;
  }

  public getPreviewPosition(): THREE.Vector3 {
    return this.previewPos.clone();
  }

  public isPreviewValid(): boolean {
    return this.previewValid;
  }

  public isBuildPlacementValid(
    x: number,
    z: number,
    footprint: number,
    ignoreBuildingId?: string,
  ): { valid: boolean; reason?: string } {
    if (x < -44 || x > 44 || z < -24 || z > 60) {
      return { valid: false, reason: 'Outside Village Build Meadow bounds.' };
    }
    // Keep departure track clear
    if (Math.abs(x) < 5.2 + footprint * 0.4 && z < 8) {
      return { valid: false, reason: 'Keep the railway departure lane clear.' };
    }
    // Keep Home Base workshop/chest courtyard clear
    if (Math.abs(x) < 13 && z > -11 && z < 11.5) {
      return { valid: false, reason: 'Keep Home Base courtyard clear.' };
    }
    // Keep Farm Terrace clear
    if (x > FARM_CENTER_X - 11.5 - footprint * 0.3 && x < FARM_CENTER_X + 11.5 + footprint * 0.3 &&
        z > FARM_CENTER_Z - 11.5 - footprint * 0.3 && z < FARM_CENTER_Z + 11.5 + footprint * 0.3) {
      return { valid: false, reason: 'Reserved for the Farm Terrace.' };
    }
    for (const [id, vis] of this.placedMap) {
      if (id === ignoreBuildingId) continue;
      const otherDef = getBuildingDefinition(vis.save.catalogId);
      const otherFootprint = otherDef?.footprint ?? 3;
      const minGap = (footprint + otherFootprint) * 0.56;
      if (Math.hypot(x - vis.save.x, z - vis.save.z) < minGap) {
        return { valid: false, reason: 'Too close to another building.' };
      }
    }
    return { valid: true };
  }

  public updatePreviewAt(
    rawX: number,
    rawZ: number,
    getGroundHeight: (x: number, z: number) => number,
    canAfford: boolean,
    ignoreBuildingId?: string,
  ): { valid: boolean; reason?: string } {
    if (!this.previewCatalogId || !this.previewMesh) {
      this.previewValid = false;
      return { valid: false, reason: 'Select a structure first.' };
    }
    const def = getBuildingDefinition(this.previewCatalogId);
    const footprint = def?.footprint ?? 3;
    const x = Math.round(rawX);
    const z = Math.round(rawZ);
    const y = getGroundHeight(x, z);

    this.previewPos.set(x, y, z);
    this.previewRoot.position.set(x, y, z);

    const check = this.isBuildPlacementValid(x, z, footprint, ignoreBuildingId);
    const valid = check.valid && canAfford;
    this.previewValid = valid;

    const targetMat = valid ? this.previewMatValid : this.previewMatInvalid;
    this.previewMesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.material = targetMat;
    });
    this.previewRingMat.color.setHex(valid ? 0x34d399 : 0xf87171);

    if (!canAfford && check.valid) {
      return { valid: false, reason: 'Not enough Gold or Diamonds.' };
    }
    return check;
  }

  public syncPlacedBuildings(
    buildings: PlacedBuildingSave[],
    getGroundHeight: (x: number, z: number) => number,
  ): void {
    const incomingIds = new Set(buildings.map((b) => b.id));

    // Remove deleted
    for (const [id, vis] of this.placedMap) {
      if (!incomingIds.has(id)) {
        this.buildingsRoot.remove(vis.group);
        this.disposeObjectTree(vis.group);
        this.placedMap.delete(id);
      }
    }

    // Add or update existing
    for (const b of buildings) {
      const existing = this.placedMap.get(b.id);
      const groundY = getGroundHeight(b.x, b.z);
      if (existing && existing.save.level === b.level && existing.save.catalogId === b.catalogId) {
        existing.save = { ...b };
        existing.group.position.set(b.x, groundY, b.z);
        existing.group.rotation.y = b.rotation;
        continue;
      }
      if (existing) {
        this.buildingsRoot.remove(existing.group);
        this.disposeObjectTree(existing.group);
        this.placedMap.delete(b.id);
      }

      const def = getBuildingDefinition(b.catalogId);
      const meshGroup = this.buildBuildingMesh(b.catalogId, b.level, false);
      meshGroup.position.set(b.x, groundY, b.z);
      meshGroup.rotation.y = b.rotation;

      const hitSize = Math.max(2.2, (def?.footprint ?? 3) * 0.9);
      const hitGeo = new THREE.BoxGeometry(hitSize, 4.2, hitSize);
      const hitBox = new THREE.Mesh(hitGeo, this.ironMat);
      hitBox.position.y = 2.1;
      hitBox.visible = false;
      hitBox.userData.buildingId = b.id;
      meshGroup.add(hitBox);

      this.buildingsRoot.add(meshGroup);
      this.placedMap.set(b.id, { save: { ...b }, group: meshGroup, hitBox });
    }
  }

  public pickPlacedBuilding(raycaster: THREE.Raycaster): string | null {
    const targets: THREE.Object3D[] = [];
    for (const vis of this.placedMap.values()) targets.push(vis.hitBox);
    if (targets.length === 0) return null;
    const hits = raycaster.intersectObjects(targets, false);
    const first = hits[0];
    if (!first) return null;
    return typeof first.object.userData.buildingId === 'string'
      ? (first.object.userData.buildingId as string)
      : null;
  }

  public pickFarmPlot(raycaster: THREE.Raycaster): number | null {
    const targets = this.farmVisuals.map((v) => v.hitMesh);
    const hits = raycaster.intersectObjects(targets, false);
    const first = hits[0];
    if (!first) return null;
    return typeof first.object.userData.farmPlotId === 'number'
      ? (first.object.userData.farmPlotId as number)
      : null;
  }

  public getOwnedBuildingWorldPos(id: string): THREE.Vector3 | null {
    const vis = this.placedMap.get(id);
    return vis ? vis.group.position.clone() : null;
  }

  public update(
    dt: number,
    nowMs: number,
    farmPlots: FarmPlotSave[],
    fertilizerLevel: number,
    watermillCount: number,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.elapsed += safeDt;

    // 1. Animate dynamic village buildings (watermill wheels, generator cores, banners)
    for (let i = this.animatedProps.length - 1; i >= 0; i--) {
      const prop = this.animatedProps[i]!;
      if (!prop.object.parent) {
        this.animatedProps.splice(i, 1);
        continue;
      }
      if (prop.kind === 'wheel') {
        prop.object.rotation.x += safeDt * 1.4;
      } else if (prop.kind === 'generator-core') {
        prop.object.rotation.y += safeDt * 2.1;
        prop.object.position.y = 2.45 + Math.sin(this.elapsed * 2.8 + prop.phase) * 0.16;
      } else if (prop.kind === 'generator-ring') {
        prop.object.rotation.y += safeDt * 1.3;
        prop.object.rotation.x += safeDt * 0.9;
      } else if (prop.kind === 'flag') {
        prop.object.rotation.y = Math.sin(this.elapsed * 3.4 + prop.phase) * 0.22;
      } else if (prop.kind === 'ready-crop') {
        prop.object.position.y = Math.sin(this.elapsed * 3.6 + prop.phase) * 0.05;
      }
    }

    // 2. Sync 3D Farm Terrace visuals with real-time timestamp growth
    for (let i = 0; i < this.farmVisuals.length && i < farmPlots.length; i++) {
      const vis = this.farmVisuals[i]!;
      const plot = farmPlots[i]!;

      vis.lockGroup.visible = !plot.unlocked;
      const isWatered = Boolean(plot.cropId && plot.wateredAt !== null && plot.plantedAt !== null && plot.wateredAt >= plot.plantedAt);
      vis.soilMat.color.setHex(isWatered ? 0x452d1f : 0x866143);
      vis.waterBadge.visible = isWatered;
      if (isWatered) {
        vis.waterBadge.rotation.y = this.elapsed * 2.2;
      }

      const growth = computeCropProgress(
        plot.cropId,
        plot.plantedAt,
        plot.wateredAt,
        nowMs,
        fertilizerLevel,
        watermillCount,
      );
      vis.readyRing.visible = Boolean(plot.cropId && growth.ready);
      if (vis.readyRing.visible) {
        vis.readyRing.rotation.z = this.elapsed * 0.8;
      }

      const key = `${plot.unlocked ? 1 : 0}:${plot.cropId ?? 'empty'}:${growth.stage}`;
      if (key !== vis.renderedKey) {
        vis.renderedKey = key;
        this.rebuildPlotCropMesh(vis, plot.cropId, growth.stage);
      }
    }
  }

  private rebuildPlotCropMesh(vis: FarmPlotVisual, cropId: CropId | null, stage: 0 | 1 | 2 | 3): void {
    this.disposeObjectTree(vis.cropRoot);
    vis.cropRoot.clear();
    if (!cropId) return;

    const stemMat = this.makeTemporaryOrSharedCropMat(0x4ade80);
    const scaleY = stage === 0 ? 0.28 : stage === 1 ? 0.56 : stage === 2 ? 0.82 : 1.05;

    const spots: Array<[number, number]> = [
      [-0.75, -0.75],
      [0.75, -0.75],
      [-0.75, 0.75],
      [0.75, 0.75],
      [0, 0],
    ];

    for (let idx = 0; idx < spots.length; idx++) {
      const [sx, sz] = spots[idx]!;
      if (cropId === 'wheat') {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.05 * scaleY, 5), stage >= 2 ? this.blossomGoldMat : stemMat);
        stalk.position.set(sx, 0.5 * scaleY, sz);
        vis.cropRoot.add(stalk);
        if (stage >= 2) {
          const head = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.35, 5), this.blossomGoldMat);
          head.position.set(sx, 1.05 * scaleY, sz);
          vis.cropRoot.add(head);
        }
      } else if (cropId === 'carrots') {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.65 * scaleY, 5), this.foliageLightMat);
        frond.position.set(sx, 0.35 * scaleY, sz);
        vis.cropRoot.add(frond);
        if (stage >= 2) {
          const rootTop = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 6), this.makeMatNoTrack(0xfb923c));
          rootTop.rotation.x = Math.PI;
          rootTop.position.set(sx, 0.14, sz);
          vis.cropRoot.add(rootTop);
        }
      } else if (cropId === 'potatoes') {
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 * (0.45 + scaleY * 0.55), 0), this.foliageMat);
        bush.position.set(sx, 0.22 * scaleY, sz);
        vis.cropRoot.add(bush);
        if (stage === 3) {
          const flower = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), this.blossomGoldMat);
          flower.position.set(sx, 0.48, sz);
          vis.cropRoot.add(flower);
        }
      } else if (cropId === 'corn') {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.55 * scaleY, 6), this.foliageMat);
        stalk.position.set(sx, 0.78 * scaleY, sz);
        vis.cropRoot.add(stalk);
        if (stage >= 2) {
          const cob = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.34, 6), this.blossomGoldMat);
          cob.position.set(sx + 0.14, 0.85 * scaleY, sz);
          cob.rotation.z = -0.3;
          vis.cropRoot.add(cob);
        }
      } else {
        // Pumpkins
        const vine = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2 * scaleY, 0), this.foliageMat);
        vine.position.set(sx, 0.16, sz);
        vis.cropRoot.add(vine);
        if (stage >= 2 && idx % 2 === 0) {
          const r = stage === 3 ? 0.36 : 0.22;
          const gourd = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), this.makeMatNoTrack(0xf97316));
          gourd.scale.set(1.15, 0.85, 1.15);
          gourd.position.set(sx, r * 0.78, sz);
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.18, 5), this.darkTimberMat);
          stem.position.set(sx, r * 1.5, sz);
          vis.cropRoot.add(gourd, stem);
        }
      }
    }

    if (stage === 3) {
      this.animatedProps.push({ kind: 'ready-crop', object: vis.cropRoot, phase: vis.id * 0.6 });
    }
  }

  private makeTemporaryOrSharedCropMat(hex: number): THREE.MeshStandardMaterial {
    return hex === 0x4ade80 ? this.foliageLightMat : this.foliageMat;
  }

  private makeMatNoTrack(hex: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65 });
  }

  /**
   * Builds a rich multi-part procedural 3D building/prop for any of the 25 catalog entries.
   * Origin is strictly bottom-center (y = 0) so structures sit flush on terrain.
   */
  public buildBuildingMesh(catalogId: string, level = 1, isPreview = false): THREE.Group {
    const g = new THREE.Group();
    const part = (
      geo: THREE.BufferGeometry,
      material: THREE.Material,
      pos: [number, number, number],
      rot?: [number, number, number],
      scale?: [number, number, number],
    ) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(...pos);
      if (rot) m.rotation.set(...rot);
      if (scale) m.scale.set(...scale);
      m.castShadow = !isPreview;
      m.receiveShadow = !isPreview;
      g.add(m);
      return m;
    };

    switch (catalogId) {
      case 'wooden-house': {
        part(new THREE.BoxGeometry(3.8, 0.3, 3.6), this.stoneWallMat, [0, 0.15, 0]);
        part(new THREE.BoxGeometry(3.4, 2.2, 3.1), this.timberMat, [0, 1.4, -0.1]);
        part(new THREE.ConeGeometry(2.85, 1.75, 4), this.roofRedMat, [0, 3.35, -0.1], [0, Math.PI / 4, 0]);
        part(new THREE.BoxGeometry(0.78, 1.45, 0.14), this.darkTimberMat, [0, 1.0, 1.48]);
        part(new THREE.BoxGeometry(0.62, 0.62, 0.14), this.warmWindowMat, [-1.05, 1.55, 1.48]);
        part(new THREE.BoxGeometry(0.62, 0.62, 0.14), this.warmWindowMat, [1.05, 1.55, 1.48]);
        part(new THREE.BoxGeometry(0.45, 1.25, 0.45), this.stoneWallMat, [1.0, 3.4, -0.7]);
        break;
      }
      case 'stone-house': {
        part(new THREE.BoxGeometry(3.9, 0.32, 3.7), this.darkTimberMat, [0, 0.16, 0]);
        part(new THREE.BoxGeometry(3.5, 2.4, 3.2), this.stoneWallMat, [0, 1.5, 0]);
        part(new THREE.ConeGeometry(2.95, 1.8, 4), this.roofSlateMat, [0, 3.55, 0], [0, Math.PI / 4, 0]);
        part(new THREE.BoxGeometry(0.82, 1.5, 0.16), this.timberMat, [0, 1.05, 1.62]);
        part(new THREE.BoxGeometry(0.65, 0.72, 0.15), this.warmWindowMat, [-1.08, 1.6, 1.62]);
        part(new THREE.BoxGeometry(0.65, 0.72, 0.15), this.warmWindowMat, [1.08, 1.6, 1.62]);
        part(new THREE.BoxGeometry(0.55, 1.55, 0.55), this.stoneWallMat, [-1.1, 3.6, -0.75]);
        break;
      }
      case 'miner-cabin': {
        part(new THREE.BoxGeometry(3.4, 0.25, 3.2), this.stoneWallMat, [0, 0.12, 0]);
        part(new THREE.BoxGeometry(3.1, 2.0, 2.8), this.darkTimberMat, [0, 1.25, 0]);
        part(new THREE.BoxGeometry(3.5, 0.24, 3.3), this.timberMat, [0, 2.38, 0], [0.1, 0, 0]);
        part(new THREE.BoxGeometry(3.3, 0.24, 3.1), this.roofRedMat, [0, 2.6, 0], [0.1, 0, 0]);
        part(new THREE.BoxGeometry(0.75, 1.35, 0.14), this.timberMat, [0, 0.92, 1.42]);
        part(new THREE.SphereGeometry(0.18, 8, 6), this.warmWindowMat, [0.68, 1.85, 1.55]);
        part(new THREE.BoxGeometry(0.65, 0.55, 0.65), this.brassMat, [-1.1, 0.52, 1.25]);
        break;
      }
      case 'workshop': {
        part(new THREE.BoxGeometry(4.2, 0.26, 3.6), this.stoneWallMat, [0, 0.13, 0]);
        for (const sx of [-1.8, 1.8]) {
          for (const sz of [-1.5, 1.5]) {
            part(new THREE.CylinderGeometry(0.14, 0.16, 2.7, 7), this.darkTimberMat, [sx, 1.5, sz]);
          }
        }
        part(new THREE.BoxGeometry(4.5, 0.28, 3.9), this.roofRedMat, [0, 2.95, 0], [0.08, 0, 0]);
        part(new THREE.BoxGeometry(2.1, 0.24, 0.95), this.timberMat, [-0.5, 1.05, 0]);
        part(new THREE.BoxGeometry(0.75, 0.65, 0.55), this.ironMat, [1.05, 0.6, 0.4]);
        part(new THREE.SphereGeometry(0.24, 8, 6), this.hearthMat, [1.05, 0.95, 0.4]);
        break;
      }
      case 'storage-shed': {
        part(new THREE.BoxGeometry(2.9, 0.22, 2.7), this.stoneWallMat, [0, 0.11, 0]);
        part(new THREE.BoxGeometry(2.6, 1.9, 2.4), this.timberMat, [0, 1.15, 0]);
        part(new THREE.ConeGeometry(2.1, 1.2, 4), this.darkTimberMat, [0, 2.7, 0], [0, Math.PI / 4, 0]);
        part(new THREE.BoxGeometry(1.1, 1.35, 0.12), this.darkTimberMat, [0, 0.9, 1.22]);
        part(new THREE.CylinderGeometry(0.32, 0.34, 0.72, 8), this.timberMat, [-0.95, 0.56, 1.35]);
        part(new THREE.BoxGeometry(0.18, 0.2, 0.16), this.brassMat, [0, 1.05, 1.28]);
        break;
      }
      case 'fence': {
        part(new THREE.BoxGeometry(0.22, 1.05, 0.22), this.darkTimberMat, [-0.85, 0.52, 0]);
        part(new THREE.BoxGeometry(0.22, 1.05, 0.22), this.darkTimberMat, [0.85, 0.52, 0]);
        part(new THREE.BoxGeometry(2.05, 0.16, 0.12), this.timberMat, [0, 0.78, 0]);
        part(new THREE.BoxGeometry(2.05, 0.16, 0.12), this.timberMat, [0, 0.38, 0]);
        break;
      }
      case 'wooden-gate': {
        for (const sx of [-1.05, 1.05]) {
          part(new THREE.BoxGeometry(0.28, 2.35, 0.28), this.darkTimberMat, [sx, 1.17, 0]);
          part(new THREE.SphereGeometry(0.16, 8, 6), this.warmWindowMat, [sx, 2.45, 0]);
        }
        part(new THREE.BoxGeometry(2.65, 0.32, 0.34), this.timberMat, [0, 2.2, 0]);
        part(new THREE.BoxGeometry(0.95, 1.15, 0.1), this.timberMat, [-0.52, 0.7, 0], [0, 0.2, 0]);
        part(new THREE.BoxGeometry(0.95, 1.15, 0.1), this.timberMat, [0.52, 0.7, 0], [0, -0.2, 0]);
        break;
      }
      case 'stone-pathway': {
        for (const [px, pz, r] of [[-0.45, -0.45, 0.52], [0.42, -0.35, 0.48], [-0.35, 0.42, 0.46], [0.45, 0.45, 0.52]] as const) {
          part(new THREE.CylinderGeometry(r, r * 1.08, 0.14, 7), this.stoneWallMat, [px, 0.07, pz]);
        }
        break;
      }
      case 'lantern-post': {
        part(new THREE.CylinderGeometry(0.18, 0.24, 0.3, 6), this.stoneWallMat, [0, 0.15, 0]);
        part(new THREE.CylinderGeometry(0.09, 0.13, 2.6, 7), this.darkTimberMat, [0, 1.45, 0]);
        part(new THREE.BoxGeometry(0.65, 0.12, 0.12), this.darkTimberMat, [0.24, 2.65, 0]);
        part(new THREE.OctahedronGeometry(0.24, 0), this.warmWindowMat, [0.5, 2.35, 0]);
        break;
      }
      case 'mining-mansion': {
        part(new THREE.BoxGeometry(5.6, 0.38, 4.8), this.stoneWallMat, [0, 0.19, 0]);
        part(new THREE.BoxGeometry(5.1, 2.2, 4.3), this.stoneWallMat, [0, 1.48, 0]);
        part(new THREE.BoxGeometry(4.8, 1.9, 4.0), this.plasterMat, [0, 3.45, 0]);
        part(new THREE.ConeGeometry(3.9, 2.1, 4), this.roofRedMat, [0, 5.45, 0], [0, Math.PI / 4, 0]);
        part(new THREE.BoxGeometry(5.3, 0.2, 0.9), this.timberMat, [0, 2.58, 2.45]);
        part(new THREE.BoxGeometry(0.95, 1.65, 0.16), this.darkTimberMat, [0, 1.15, 2.18]);
        for (const wx of [-1.55, 1.55]) {
          part(new THREE.BoxGeometry(0.72, 0.72, 0.16), this.warmWindowMat, [wx, 1.6, 2.18]);
          part(new THREE.BoxGeometry(0.72, 0.72, 0.16), this.warmWindowMat, [wx, 3.45, 2.04]);
        }
        part(new THREE.BoxGeometry(0.6, 1.7, 0.6), this.stoneWallMat, [-1.5, 5.3, -1.1]);
        part(new THREE.BoxGeometry(0.6, 1.7, 0.6), this.stoneWallMat, [1.5, 5.3, -1.1]);
        break;
      }
      case 'crystal-workshop': {
        part(new THREE.CylinderGeometry(2.3, 2.5, 0.34, 8), this.stoneWallMat, [0, 0.17, 0]);
        part(new THREE.CylinderGeometry(2.0, 2.15, 2.5, 8), this.roofSlateMat, [0, 1.55, 0]);
        part(new THREE.ConeGeometry(2.35, 1.5, 8), this.roofCopperMat, [0, 3.55, 0]);
        part(new THREE.OctahedronGeometry(0.55, 0), this.cyanCrystalMat, [0, 4.65, 0], [0, 0.3, 0], [0.85, 1.4, 0.85]);
        for (const sx of [-1.5, 1.5]) {
          part(new THREE.CylinderGeometry(0.14, 0.24, 1.25, 6), this.cyanCrystalMat, [sx, 0.9, 1.45]);
        }
        part(new THREE.BoxGeometry(0.8, 1.4, 0.16), this.brassMat, [0, 1.0, 2.02]);
        break;
      }
      case 'smelting-forge': {
        part(new THREE.BoxGeometry(4.0, 0.35, 3.6), this.stoneWallMat, [0, 0.17, 0]);
        part(new THREE.BoxGeometry(3.2, 2.3, 2.8), this.roofRedMat, [0, 1.5, -0.2]);
        part(new THREE.CylinderGeometry(0.52, 0.72, 2.8, 8), this.ironMat, [0.7, 3.3, -0.6]);
        part(new THREE.BoxGeometry(1.3, 1.15, 0.5), this.ironMat, [-0.4, 0.95, 1.25]);
        part(new THREE.SphereGeometry(0.45, 10, 8), this.hearthMat, [-0.4, 0.88, 1.4]);
        part(new THREE.CylinderGeometry(0.16, 0.2, 0.65, 7), this.brassMat, [-1.45, 0.68, 1.35]);
        break;
      }
      case 'mining-tower': {
        part(new THREE.BoxGeometry(3.4, 0.4, 3.4), this.stoneWallMat, [0, 0.2, 0]);
        for (const sx of [-1.2, 1.2]) {
          for (const sz of [-1.2, 1.2]) {
            part(new THREE.BoxGeometry(0.28, 4.8, 0.28), this.darkTimberMat, [sx, 2.6, sz]);
          }
        }
        part(new THREE.BoxGeometry(3.1, 0.26, 3.1), this.timberMat, [0, 3.2, 0]);
        part(new THREE.BoxGeometry(3.4, 0.28, 3.4), this.timberMat, [0, 5.0, 0]);
        part(new THREE.ConeGeometry(2.5, 1.5, 4), this.roofRedMat, [0, 5.9, 0], [0, Math.PI / 4, 0]);
        part(new THREE.OctahedronGeometry(0.32, 0), this.warmWindowMat, [0, 6.85, 0]);
        break;
      }
      case 'watermill': {
        part(new THREE.BoxGeometry(4.2, 0.32, 3.8), this.stoneWallMat, [0, 0.16, 0]);
        part(new THREE.BoxGeometry(3.3, 2.4, 3.2), this.plasterMat, [-0.3, 1.5, 0]);
        part(new THREE.ConeGeometry(2.75, 1.65, 4), this.roofSlateMat, [-0.3, 3.5, 0], [0, Math.PI / 4, 0]);
        part(new THREE.BoxGeometry(0.75, 1.4, 0.15), this.darkTimberMat, [-0.3, 1.0, 1.62]);
        const wheel = new THREE.Group();
        wheel.position.set(1.65, 1.45, 0);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.12, 8, 16), this.timberMat);
        rim.rotation.y = Math.PI / 2;
        wheel.add(rim);
        for (let p = 0; p < 6; p++) {
          const ang = (p / 6) * Math.PI * 2;
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.95, 0.12), this.darkTimberMat);
          spoke.rotation.x = ang;
          wheel.add(spoke);
        }
        g.add(wheel);
        if (!isPreview) this.animatedProps.push({ kind: 'wheel', object: wheel, phase: 0 });
        break;
      }
      case 'crystal-generator': {
        part(new THREE.CylinderGeometry(1.75, 2.0, 0.45, 8), this.stoneWallMat, [0, 0.22, 0]);
        part(new THREE.CylinderGeometry(1.1, 1.4, 1.15, 8), this.ironMat, [0, 1.0, 0]);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.09, 8, 20), this.brassMat);
        ring.position.set(0, 2.45, 0);
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), this.emeraldCrystalMat);
        core.position.set(0, 2.45, 0);
        g.add(ring, core);
        if (!isPreview) {
          this.animatedProps.push({ kind: 'generator-ring', object: ring, phase: 0.4 });
          this.animatedProps.push({ kind: 'generator-core', object: core, phase: 0.9 });
        }
        break;
      }
      case 'observatory': {
        part(new THREE.CylinderGeometry(2.15, 2.35, 0.38, 12), this.stoneWallMat, [0, 0.19, 0]);
        part(new THREE.CylinderGeometry(1.85, 2.0, 2.8, 12), this.plasterMat, [0, 1.78, 0]);
        part(new THREE.SphereGeometry(1.9, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.roofCopperMat, [0, 3.15, 0]);
        part(new THREE.CylinderGeometry(0.22, 0.28, 1.9, 10), this.brassMat, [0.95, 3.9, 0.95], [0.85, 0, -0.6]);
        part(new THREE.BoxGeometry(0.78, 1.35, 0.16), this.darkTimberMat, [0, 1.05, 1.95]);
        break;
      }
      case 'greenhouse': {
        part(new THREE.BoxGeometry(4.0, 0.34, 3.4), this.stoneWallMat, [0, 0.17, 0]);
        part(new THREE.BoxGeometry(3.6, 2.1, 3.0), this.glassMat, [0, 1.38, 0]);
        part(new THREE.ConeGeometry(2.75, 1.35, 4), this.glassMat, [0, 3.1, 0], [0, Math.PI / 4, 0]);
        for (const sx of [-1.78, 1.78]) {
          for (const sz of [-1.48, 1.48]) {
            part(new THREE.BoxGeometry(0.16, 2.2, 0.16), this.timberMat, [sx, 1.4, sz]);
          }
        }
        part(new THREE.DodecahedronGeometry(0.55, 0), this.foliageLightMat, [-0.8, 0.85, 0]);
        part(new THREE.DodecahedronGeometry(0.55, 0), this.foliageMat, [0.8, 0.85, 0]);
        break;
      }
      case 'oak-tree': {
        part(new THREE.CylinderGeometry(0.28, 0.44, 2.6, 7), this.darkTimberMat, [0, 1.3, 0]);
        part(new THREE.DodecahedronGeometry(1.35, 1), this.foliageMat, [0, 2.95, 0], undefined, [1.15, 0.9, 1.15]);
        part(new THREE.DodecahedronGeometry(0.95, 1), this.foliageLightMat, [0.55, 3.55, 0.35]);
        part(new THREE.DodecahedronGeometry(0.85, 1), this.foliageLightMat, [-0.55, 3.35, -0.3]);
        break;
      }
      case 'flower-pot': {
        part(new THREE.BoxGeometry(1.15, 0.48, 0.85), this.timberMat, [0, 0.24, 0]);
        part(new THREE.DodecahedronGeometry(0.36, 0), this.foliageLightMat, [-0.25, 0.62, 0]);
        part(new THREE.DodecahedronGeometry(0.36, 0), this.foliageMat, [0.25, 0.62, 0]);
        part(new THREE.OctahedronGeometry(0.14, 0), this.blossomGoldMat, [-0.25, 0.92, 0.1]);
        part(new THREE.OctahedronGeometry(0.14, 0), this.blossomCoralMat, [0.25, 0.92, -0.05]);
        break;
      }
      case 'bench': {
        part(new THREE.BoxGeometry(1.7, 0.14, 0.56), this.timberMat, [0, 0.5, 0]);
        part(new THREE.BoxGeometry(1.7, 0.42, 0.12), this.timberMat, [0, 0.84, -0.24], [-0.15, 0, 0]);
        part(new THREE.BoxGeometry(0.12, 0.5, 0.52), this.ironMat, [-0.72, 0.25, 0]);
        part(new THREE.BoxGeometry(0.12, 0.5, 0.52), this.ironMat, [0.72, 0.25, 0]);
        break;
      }
      case 'fountain': {
        part(new THREE.CylinderGeometry(1.55, 1.7, 0.42, 12), this.stoneWallMat, [0, 0.21, 0]);
        part(new THREE.CylinderGeometry(1.32, 1.32, 0.12, 12), this.waterMat, [0, 0.44, 0]);
        part(new THREE.CylinderGeometry(0.34, 0.46, 1.35, 10), this.stoneWallMat, [0, 0.95, 0]);
        part(new THREE.CylinderGeometry(0.75, 0.52, 0.26, 10), this.stoneWallMat, [0, 1.55, 0]);
        part(new THREE.SphereGeometry(0.28, 10, 8), this.waterMat, [0, 1.92, 0]);
        break;
      }
      case 'flag': {
        part(new THREE.CylinderGeometry(0.38, 0.48, 0.28, 8), this.stoneWallMat, [0, 0.14, 0]);
        part(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 7), this.brassMat, [0, 1.9, 0]);
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.72, 0.06), this.roofRedMat);
        cloth.position.set(0.64, 3.25, 0);
        g.add(cloth);
        if (!isPreview) this.animatedProps.push({ kind: 'flag', object: cloth, phase: 0.2 });
        break;
      }
      case 'statue': {
        part(new THREE.BoxGeometry(1.5, 0.75, 1.5), this.stoneWallMat, [0, 0.37, 0]);
        part(new THREE.BoxGeometry(1.1, 0.25, 1.1), this.brassMat, [0, 0.85, 0]);
        part(new THREE.CylinderGeometry(0.35, 0.42, 1.15, 8), this.stoneWallMat, [0, 1.55, 0]);
        part(new THREE.SphereGeometry(0.36, 10, 8), this.stoneWallMat, [0, 2.38, 0]);
        part(new THREE.OctahedronGeometry(0.25, 0), this.brassMat, [0.46, 1.75, 0.2]);
        break;
      }
      case 'lamp': {
        part(new THREE.CylinderGeometry(0.22, 0.28, 0.26, 6), this.stoneWallMat, [0, 0.13, 0]);
        part(new THREE.CylinderGeometry(0.08, 0.11, 1.7, 7), this.ironMat, [0, 1.1, 0]);
        part(new THREE.OctahedronGeometry(0.3, 0), this.cyanCrystalMat, [0, 2.15, 0]);
        break;
      }
      case 'crystal-formation':
      default: {
        part(new THREE.DodecahedronGeometry(0.95, 0), this.stoneWallMat, [0, 0.32, 0], undefined, [1.2, 0.48, 1.1]);
        part(new THREE.ConeGeometry(0.34, 1.75, 6), this.emeraldCrystalMat, [0, 1.15, 0]);
        part(new THREE.ConeGeometry(0.24, 1.25, 6), this.cyanCrystalMat, [0.45, 0.85, 0.2], [0.2, 0, -0.3]);
        part(new THREE.ConeGeometry(0.22, 1.1, 6), this.cyanCrystalMat, [-0.42, 0.8, -0.18], [-0.15, 0, 0.28]);
        break;
      }
    }

    // Upgrade visual accents for Lv 2 / Lv 3 structures
    if (!isPreview && level >= 2) {
      part(new THREE.CylinderGeometry(0.24, 0.28, 0.22, 8), this.brassMat, [0, 0.11, 1.65]);
      part(new THREE.SphereGeometry(0.14, 8, 6), this.warmWindowMat, [0, 0.32, 1.65]);
    }
    if (!isPreview && level >= 3) {
      part(new THREE.OctahedronGeometry(0.26, 0), this.cyanCrystalMat, [0, 4.95, 0]);
    }

    return g;
  }

  public getCatalogList(): BuildingDefinition[] {
    return BUILDING_CATALOG;
  }

  private disposeObjectTree(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!this.ownedGeos.includes(obj.geometry)) {
          obj.geometry.dispose();
        }
        const m = obj.material;
        if (Array.isArray(m)) {
          for (const mat of m) {
            if (!this.ownedMats.includes(mat)) mat.dispose();
          }
        } else if (m && !this.ownedMats.includes(m)) {
          m.dispose();
        }
      }
    });
  }

  public dispose(): void {
    for (const vis of this.placedMap.values()) {
      this.disposeObjectTree(vis.group);
    }
    this.placedMap.clear();
    for (const fv of this.farmVisuals) {
      this.disposeObjectTree(fv.cropRoot);
    }
    if (this.previewMesh) {
      this.disposeObjectTree(this.previewMesh);
      this.previewMesh = null;
    }
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
    this.group.clear();
  }
}

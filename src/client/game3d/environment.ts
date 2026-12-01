import * as THREE from 'three';
import { Interactable, InteractableData } from './interaction';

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
  public readonly cartGroup = new THREE.Group();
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

  constructor() {
    this.scene.background = new THREE.Color(0x211b31);
    this.scene.fog = new THREE.FogExp2(0x38283e, 0.0028);
    this.buildFloor();
    this.buildRailway();
    this.buildCave();
    this.buildOutpost();
    this.buildMiningStations();
    this.buildCrystalBeds();
    this.buildInteractables();
    this.buildWorldRegions();
  }

  public addBoxCollider(x: number, z: number, halfX: number, halfZ: number, minY = 0, maxY = 8, category: SolidCollider['category'] = 'structure'): void {
    this.colliders.push({ kind: 'box', x, z, halfX, halfZ, minY, maxY, category });
  }

  public addCylinderCollider(x: number, z: number, radius: number, minY = 0, maxY = 12, category: SolidCollider['category'] = 'rock'): void {
    this.colliders.push({ kind: 'cylinder', x, z, halfX: radius, halfZ: radius, radius, minY, maxY, category });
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

  public checkSolid(x: number, z: number, radius: number, y = 0): SolidCollider | undefined {
    if (Math.abs(x) > 365 || Math.abs(z) > 365) return { kind: 'box', x: 0, z: 0, halfX: 365, halfZ: 365, minY: -100, maxY: 200, category: 'boundary' };
    return this.colliders.find((collider) => {
      if (y + 1.8 < collider.minY || y > collider.maxY) return false;
      if (collider.kind === 'cylinder') return Math.hypot(x - collider.x, z - collider.z) < (collider.radius ?? collider.halfX) + radius;
      return x >= collider.x - collider.halfX - radius && x <= collider.x + collider.halfX + radius &&
        z >= collider.z - collider.halfZ - radius && z <= collider.z + collider.halfZ + radius;
    });
  }

  public setCollisionDebug(enabled: boolean): void {
    if (!this.collisionDebug && enabled) {
      this.collisionDebug = new THREE.Group();
      this.collisionDebug.name = 'development-collision-volumes';
      for (const collider of this.colliders) {
        const color = collider.category === 'tree' ? 0x5ce68b : collider.category === 'boundary' ? 0xff4d7d : collider.category === 'station' ? 0x58d9f5 : 0xffc05c;
        const geometry = collider.kind === 'cylinder'
          ? new THREE.CylinderGeometry(collider.radius ?? collider.halfX, collider.radius ?? collider.halfX, collider.maxY - collider.minY, 12, 1, true)
          : new THREE.EdgesGeometry(new THREE.BoxGeometry(collider.halfX * 2, collider.maxY - collider.minY, collider.halfZ * 2));
        const material = new THREE.MeshBasicMaterial({ color, wireframe: collider.kind === 'cylinder', transparent: true, opacity: 0.78, depthWrite: false });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(collider.x, (collider.minY + collider.maxY) / 2, collider.z);
        this.collisionDebug.add(mesh);
      }
      const bounds = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(730, 60, 730)), new THREE.LineBasicMaterial({ color: 0xef597a }));
      bounds.position.y = 30;
      this.collisionDebug.add(bounds);
      this.scene.add(this.collisionDebug);
    }
    if (this.collisionDebug) this.collisionDebug.visible = enabled;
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
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = -position.getY(i);
      position.setZ(i, this.getGroundHeight(x, z));
    }
    geometry.computeVertexNormals();
    const floor = this.addMesh(geometry, mat(0x51474a, 0.97), this.scene, [0, -0.12, 0], undefined, [-Math.PI / 2, 0, 0]);
    floor.receiveShadow = true;
    // Broken slate path around the outpost: terrain remains visibly varied beyond it.
    const stoneMat = mat(0x554451);
    for (let i = 0; i < 60; i++) {
      const x = Math.sin(i * 12.4) * 22;
      const z = 14 - i * 1.5;
      this.addMesh(new THREE.DodecahedronGeometry(0.6 + (i % 3) * 0.22, 0), stoneMat, this.scene, [x, -0.02, z], [1.4, 0.12, 0.75], [0, i * 0.7, 0]);
    }
  }

  private buildCave(): void {
    const rockMats = [mat(0x65515e), mat(0x79616c), mat(0x584857), mat(0x896675)];
    // Broken perimeter cliffs frame the 740 m traversable basin without boxing
    // in the railway. These large masses are both distant scenery and blockers.
    for (const side of [-1, 1]) for (let i = 0; i < 26; i++) {
      const along = -330 + i * 26;
      const x = side * (350 + Math.sin(i * 1.7) * 10);
      const z = along;
      const height = 22 + (i % 5) * 7;
      const rock = this.addMesh(new THREE.DodecahedronGeometry(1, 1), rockMats[i % 4]!, this.scene,
        [x, height * 0.4, z], [24 + (i % 3) * 5, height, 18 + (i % 4) * 4], [0.17 * i, i * 0.31, i * 0.13]);
      rock.userData.cameraObstacle = true;
      if (i % 2 === 0) this.addCylinderCollider(x, z, 19, 0, height * 1.4, 'boundary');
    }
    for (const side of [-1, 1]) for (let i = 0; i < 26; i++) {
      const along = -330 + i * 26;
      const z = side * (350 + Math.cos(i * 1.2) * 9);
      const height = 25 + (i % 4) * 8;
      const rock = this.addMesh(new THREE.DodecahedronGeometry(1, 1), rockMats[(i + 2) % 4]!, this.scene,
        [along, height * 0.4, z], [20 + (i % 4) * 4, height, 23 + (i % 3) * 4], [i * 0.21, i * 0.37, i * 0.15]);
      rock.userData.cameraObstacle = true;
      if (i % 2 === 0) this.addCylinderCollider(along, z, 18, 0, height * 1.4, 'boundary');
    }
    // A high fractured roof keeps the spaces underground while leaving sightlines.
    for (let i = 0; i < 30; i++) {
      const x = -330 + (i % 6) * 132;
      const z = -320 + Math.floor(i / 6) * 128;
      const rock = this.addMesh(new THREE.DodecahedronGeometry(1, 1), rockMats[i % 4]!, this.scene,
        [x, 88 + (i % 3) * 5, z], [82, 12 + (i % 4) * 5, 74], [i * 0.12, i * 0.27, i * 0.08]);
      rock.userData.cameraObstacle = true;
    }
    const ceilingRock = rockMats[0]!;
    for (let i = 0; i < 100; i++) {
      const x = Math.sin(i * 7.13) * 315;
      const z = Math.cos(i * 3.17) * 315;
      const length = 6 + (i % 7) * 2.1;
      this.addMesh(new THREE.ConeGeometry(1.2 + (i % 3) * 0.4, length, 7), ceilingRock, this.scene,
        [x, 81 - length / 2, z], [1.2, 1, 1.15], [Math.PI, 0.3 * i, 0]).userData.cameraObstacle = true;
    }
    // Monumental gateway on the outbound track.
    const timber = mat(0x704634);
    const gate = new THREE.Vector3(-31, 0, -99);
    for (const x of [-7, 7]) {
      this.addMesh(new THREE.CylinderGeometry(0.75, 1.0, 24, 9), timber, this.scene, [gate.x + x, 12, gate.z], undefined, [0, 0, -x * 0.004]);
      this.addCylinderCollider(gate.x + x, gate.z, 1.2, 0, 24, 'structure');
    }
    this.addMesh(new THREE.BoxGeometry(18, 1.5, 2), timber, this.scene, [gate.x, 23.5, gate.z]);
    this.addMesh(new THREE.TorusGeometry(8, 1.1, 8, 28, Math.PI), mat(0xa87a58), this.scene, [gate.x, 13, gate.z], undefined, [0, 0, Math.PI]);
    const archCrystal = new THREE.MeshStandardMaterial({ color: 0x68d9ef, emissive: 0x32a9da, emissiveIntensity: 1.35, roughness: 0.22 });
    for (let i = 0; i < 12; i++) this.addMesh(new THREE.CylinderGeometry(0.5 + (i % 3) * 0.25, 1, 6 + (i % 4), 6), archCrystal, this.scene,
      [gate.x + Math.sin(i * 1.13) * 10, 3 + (i % 4) * 1.1, gate.z + Math.cos(i * 1.13) * 7], undefined, [0.15 * i, i, 0.4]);
  }

  private buildRailway(): void {
    const railMat = mat(0x69717d, 0.32, 0.72);
    const darkRail = mat(0x343540, 0.55, 0.55);
    const tieMat = mat(0x704634);
    const boltMat = mat(0xc1a28a, 0.28, 0.7);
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
        railPoints.push(point.addScaledVector(lateral, railSide * 0.82));
      }
      const curve = new THREE.CatmullRomCurve3(railPoints, true, 'centripetal');
      const ballast = this.addMesh(new THREE.TubeGeometry(curve, samples, 0.16, 8, true), darkRail, this.scene, [0, 0, 0]);
      ballast.receiveShadow = true;
      const rail = this.addMesh(new THREE.TubeGeometry(curve, samples, 0.095, 8, true), railMat, this.scene, [0, 0, 0]);
      rail.receiveShadow = true;
    }

    // Repeated sleepers and fasteners follow the same spline, including its
    // bends, banked elevation changes and continuous return leg.
    const tieCount = 620;
    const xAxis = new THREE.Vector3(1, 0, 0);
    const sleeperGeometry = new THREE.BoxGeometry(2.55, 0.24, 0.52);
    const sleeperInstances = new THREE.InstancedMesh(sleeperGeometry, tieMat, tieCount);
    const fastenerGeometry = new THREE.BoxGeometry(0.32, 0.09, 0.2);
    const fastenerInstances = new THREE.InstancedMesh(fastenerGeometry, boltMat, tieCount * 2);
    sleeperInstances.castShadow = true;
    fastenerInstances.castShadow = true;
    const objectMatrix = new THREE.Matrix4();
    const objectQuaternion = new THREE.Quaternion();
    const objectScale = new THREE.Vector3(1, 1, 1);
    let fastenerIndex = 0;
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
        const fastenerPoint = point.clone().addScaledVector(lateral, railSide * 0.82);
        objectMatrix.compose(new THREE.Vector3(fastenerPoint.x, point.y + 0.04, fastenerPoint.z), objectQuaternion, objectScale);
        fastenerInstances.setMatrixAt(fastenerIndex++, objectMatrix);
      }
      // Timber trestles appear only where the route is elevated above the floor.
      if (i % 11 === 0 && point.y > 0.8) {
        const height = point.y - 0.24;
        for (const side of [-1, 1]) {
          const postPoint = point.clone().addScaledVector(lateral, side * 1.12);
          this.addMesh(new THREE.BoxGeometry(0.24, height, 0.24), darkRail, this.scene, [postPoint.x, height / 2, postPoint.z]);
        }
        const beam = this.addMesh(new THREE.BoxGeometry(2.5, 0.24, 0.28), tieMat, this.scene, [point.x, point.y - 0.32, point.z]);
        beam.quaternion.setFromUnitVectors(xAxis, lateral);
      }
    }
    sleeperInstances.instanceMatrix.needsUpdate = true;
    fastenerInstances.instanceMatrix.needsUpdate = true;
    this.scene.add(sleeperInstances, fastenerInstances);
    this.ownedGeometries.push(sleeperGeometry, fastenerGeometry);

    // Parked minecart with tapered tub, four wheels, timber seat and lantern.
    const cart = this.cartGroup;
    const iron = mat(0x454b59, 0.3, 0.72);
    const orange = mat(0xe56a2d, 0.45, 0.18);
    const wood = mat(0x825338);
    this.addMesh(new THREE.BoxGeometry(1.9, 0.18, 1.2), darkRail, cart, [0, 0.55, 0]);
    const tub = this.addMesh(new THREE.CylinderGeometry(0.95, 0.69, 0.76, 8, 1, true), iron, cart, [0, 0.99, 0], undefined, [Math.PI / 2, 0, 0]);
    tub.scale.set(1, 0.82, 1.2);
    this.addMesh(new THREE.BoxGeometry(1.56, 0.12, 0.92), orange, cart, [0, 0.7, 0]);
    this.addMesh(new THREE.BoxGeometry(0.95, 0.18, 0.42), wood, cart, [0, 1.16, -0.08]);
    for (const x of [-0.72, 0.72]) for (const z of [-0.42, 0.42]) {
      this.addMesh(new THREE.CylinderGeometry(0.25, 0.25, 0.13, 12), darkRail, cart, [x, 0.34, z], undefined, [0, 0, Math.PI / 2]);
      this.addMesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 10), boltMat, cart, [x, 0.34, z + (z > 0 ? 0.08 : -0.08)], undefined, [0, 0, Math.PI / 2]);
    }
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xff9b36, emissiveIntensity: 2.1 });
    this.addMesh(new THREE.SphereGeometry(0.13, 10, 8), lanternMat, cart, [0, 0.95, 0.73]);
    const cartLight = new THREE.PointLight(0xffa43b, 1.2, 7);
    cartLight.position.set(0, 1.05, 1.15);
    cart.add(cartLight);
    this.scene.add(cart);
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

  public placeCart(progress: number): void {
    const t = THREE.MathUtils.clamp(progress, 0, 1);
    const point = this.route.getPointAt(t);
    const tangent = this.route.getTangentAt(t).normalize();
    this.cartGroup.position.set(point.x, point.y - 0.14, point.z);
    this.cartGroup.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0);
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
      const platform = this.addMesh(new THREE.BoxGeometry(18.4, 0.42, 14.4), wood, this.scene, [platformPosition.x, platformHeight, platformPosition.z]);
      platform.rotation.y = Math.atan2(tangent.x, tangent.z);
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const support = platformPosition.clone().addScaledVector(tangent, end * 6.4).addScaledVector(lateral, side * 8.2);
        const height = Math.max(1, platformHeight - this.getGroundHeight(support.x, support.z));
        const timberSupport = this.addMesh(new THREE.BoxGeometry(0.65, height, 0.65), wood, this.scene, [support.x, platformHeight - height / 2, support.z]);
        const metalShoe = this.addMesh(new THREE.BoxGeometry(0.78, 0.28, 0.78), iron, this.scene, [support.x, platformHeight - height + 0.14, support.z]);
        timberSupport.castShadow = metalShoe.castShadow = true;
        this.addBoxCollider(support.x, support.z, 0.38, 0.38, platformHeight - height, platformHeight, 'station');
      }
      this.addMesh(new THREE.BoxGeometry(5.55, 0.1, 0.14), iron, this.scene, [platformPosition.x, platformHeight + 0.23, platformPosition.z + 2.65]);
      const rampStart = platformPosition.clone().addScaledVector(outward, 9.2);
      const rampLength = THREE.MathUtils.clamp(Math.abs(platformHeight - this.getGroundHeight(rampStart.x + outward.x * 30, rampStart.z + outward.z * 30)) * 1.55, 28, 76);
      const rampEndX = rampStart.x + outward.x * rampLength;
      const rampEndZ = rampStart.z + outward.z * rampLength;
      const lowHeight = this.getGroundHeight(rampEndX, rampEndZ) + 0.18;
      const slope = new THREE.Vector3(outward.x, (lowHeight - platformHeight) / rampLength, outward.z).normalize();
      const rampX = new THREE.Vector3(-outward.z, 0, outward.x).normalize();
      const rampY = new THREE.Vector3().crossVectors(slope, rampX).normalize();
      const rampQuaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rampX, rampY, slope));
      const rampMesh = this.addMesh(new THREE.BoxGeometry(5.4, 0.36, rampLength), wood, this.scene,
        [rampStart.x + outward.x * rampLength / 2, (platformHeight + lowHeight) / 2, rampStart.z + outward.z * rampLength / 2]);
      rampMesh.quaternion.copy(rampQuaternion);
      this.groundRamps.push({ start: rampStart, direction: outward, length: rampLength, width: 5.4, high: platformHeight, low: lowHeight });
      for (const side of [-1, 1]) {
        const railOffset = rampX.clone().multiplyScalar(side * 2.55);
        const rail = this.addMesh(new THREE.BoxGeometry(0.18, 0.68, rampLength), iron, this.scene,
          [rampStart.x + outward.x * rampLength / 2 + railOffset.x, (platformHeight + lowHeight) / 2 + 0.4, rampStart.z + outward.z * rampLength / 2 + railOffset.z]);
        rail.quaternion.copy(rampQuaternion);
      }
      // A short loading gangway joins the raised outpost to the safe cart side.
      const gangwayStart = position.clone().addScaledVector(lateral, stationSide * 0.9);
      const gangwayEnd = platformPosition.clone().addScaledVector(outward, -9.2);
      const gangwayVector = gangwayEnd.clone().sub(gangwayStart);
      const gangway = this.addMesh(new THREE.BoxGeometry(3.2, 0.3, gangwayVector.length()), wood, this.scene,
        [(gangwayStart.x + gangwayEnd.x) / 2, platformHeight, (gangwayStart.z + gangwayEnd.z) / 2]);
      gangway.rotation.y = Math.atan2(gangwayVector.x, gangwayVector.z);
      this.addBoxCollider((gangwayStart.x + gangwayEnd.x) / 2, (gangwayStart.z + gangwayEnd.z) / 2,
        Math.abs(lateral.x * 2) + 1.5, Math.abs(lateral.z * 2) + 1.5, platformHeight - 0.2, platformHeight + 0.2, 'station');

      // Roofed tool bay, ore winch and beam bracing turn each stop into a small
      // extraction outpost. The central pad remains open around deposits.
      const shelter = platformPosition.clone().addScaledVector(outward, 4.5).addScaledVector(tangent, -2.2);
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const post = shelter.clone().addScaledVector(lateral, side * 3.3).addScaledVector(tangent, end * 2.8);
        this.addMesh(new THREE.CylinderGeometry(0.16, 0.22, 4.7, 7), wood, this.scene, [post.x, platformHeight + 2.45, post.z]);
        this.addBoxCollider(post.x, post.z, 0.25, 0.25, platformHeight, platformHeight + 5, 'structure');
      }
      const roof = this.addMesh(new THREE.BoxGeometry(7.4, 0.32, 6.5), mat(0x4b3734), this.scene,
        [shelter.x, platformHeight + 4.85, shelter.z]);
      roof.rotation.y = Math.atan2(tangent.x, tangent.z);
      for (let plank = 0; plank < 5; plank++) this.addMesh(new THREE.BoxGeometry(1.45, 0.12, 6.3), wood, this.scene,
        [shelter.x - 2.9 + plank * 1.45, platformHeight + 4.66, shelter.z], undefined, [0, Math.atan2(tangent.x, tangent.z), 0]);
      const winch = shelter.clone().addScaledVector(tangent, 5.3);
      this.addMesh(new THREE.BoxGeometry(2.5, 1.2, 1.5), iron, this.scene, [winch.x, platformHeight + 0.8, winch.z]);
      this.addMesh(new THREE.TorusGeometry(0.72, 0.13, 7, 14), wood, this.scene, [winch.x, platformHeight + 1.9, winch.z], undefined, [Math.PI / 2, 0, Math.atan2(tangent.x, tangent.z)]);
      this.addBoxCollider(winch.x, winch.z, 1.35, 0.85, platformHeight, platformHeight + 1.5, 'structure');
      // Rail-side handrail and a warm station lantern mark the safe stopping area.
      for (const side of [-1, 1]) {
        const postPos = platformPosition.clone().addScaledVector(tangent, side * 6.3).addScaledVector(outward, 8.2);
        this.addMesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), mat(0x49333b), this.scene, [postPos.x, position.y + 0.5, postPos.z]);
      }
      this.addMesh(new THREE.SphereGeometry(0.2, 10, 8), lantern, this.scene, [platformPosition.x, position.y + 2.1, platformPosition.z]);
      const light = new THREE.PointLight(0xffae4e, 1.2, 8); light.position.set(platformPosition.x, position.y + 2, platformPosition.z); this.scene.add(light);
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
        this.scene.add(depositInteractable.group);
        this.addCylinderCollider(depositPos.x, depositPos.z, 0.48, position.y, position.y + 2.2, 'rock');
      }
      // Small ore bins make each mining stop read as a working station.
      for (let i = 0; i < 2; i++) this.addMesh(new THREE.BoxGeometry(0.8, 0.65, 0.7), i ? wood : iron, this.scene,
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
    for (let i = 0; i < 8; i++) this.addMesh(new THREE.BoxGeometry(1.05, 0.15, 5.3), i % 2 ? wood : darkWood, workshop, [-3.7 + i * 1.05, 4.15, 0], undefined, [0, 0, i % 2 ? 0.08 : -0.08]);
    // Workbench plus tools and a forge with warm emissive core.
    this.addMesh(new THREE.BoxGeometry(3.8, 0.28, 1.2), wood, workshop, [0, 1.2, 1.4]);
    for (const x of [-1.6, 1.6]) for (const z of [1, 1.8]) this.addMesh(new THREE.BoxGeometry(0.18, 1.15, 0.18), darkWood, workshop, [x, 0.58, z]);
    this.addMesh(new THREE.BoxGeometry(0.7, 0.8, 0.7), iron, workshop, [1.2, 0.72, 1.2]);
    this.addMesh(new THREE.BoxGeometry(0.42, 0.32, 0.12), mat(0xff6b35, 0.35), workshop, [1.2, 0.76, 0.84]);
    const forgeGlow = new THREE.MeshStandardMaterial({ color: 0xffa04a, emissive: 0xff5a20, emissiveIntensity: 2 });
    this.addMesh(new THREE.SphereGeometry(0.26, 10, 8), forgeGlow, workshop, [1.2, 0.78, 0.75]);
    const forgeLight = new THREE.PointLight(0xff792e, 1.2, 6);
    forgeLight.position.set(1.2, 1.1, 0.9); workshop.add(forgeLight);
    // Mission board on the inner wall.
    this.addMesh(new THREE.BoxGeometry(1.8, 1.4, 0.14), darkWood, workshop, [2.7, 2.35, 2.38]);
    for (let i = 0; i < 3; i++) this.addMesh(new THREE.BoxGeometry(1.15, 0.045, 0.025), mat(0xe9b66f), workshop, [2.65, 2.62 - i * 0.32, 2.28]);
    this.scene.add(workshop);

    // Workshop door interaction marker is a cart builder bench on the right.
    const station = new THREE.Group(); station.position.set(7, 0, -5);
    for (const x of [-2.8, 2.8]) for (const z of [-2.2, 2.2]) this.addMesh(new THREE.CylinderGeometry(0.15, 0.2, 3.8, 8), wood, station, [x, 1.9, z]);
    for (let i = 0; i < 6; i++) this.addMesh(new THREE.BoxGeometry(1.05, 0.14, 4.6), i % 2 ? wood : darkWood, station, [-2.55 + i * 1.02, 3.75, 0], undefined, [0, 0, (i % 2 ? 1 : -1) * 0.06]);
    this.addMesh(new THREE.BoxGeometry(3.1, 0.42, 1.5), iron, station, [0, 0.9, 0.8]);
    this.addMesh(new THREE.BoxGeometry(2.5, 0.18, 0.14), mat(0xe56a2d, 0.45, 0.18), station, [0, 1.18, 0.8]);
    this.scene.add(station);

    // Supply crates, barrels, rope-coil details and lantern posts.
    for (let i = 0; i < 5; i++) {
      const x = -9 + (i % 3) * 1.25; const z = 7 + Math.floor(i / 3) * 1.2;
      this.addMesh(new THREE.BoxGeometry(0.95, 0.9, 0.95), i % 2 ? wood : darkWood, this.scene, [x, 0.45, z]);
      this.addMesh(new THREE.BoxGeometry(1, 0.1, 0.08), iron, this.scene, [x, 0.45, z + 0.49]);
    }
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffa83e, emissiveIntensity: 2.5 });
    for (const [x, z] of [[-11, -10], [10, -13], [-11, 10], [11, 7]]) {
      this.addMesh(new THREE.CylinderGeometry(0.09, 0.14, 3.1, 7), darkWood, this.scene, [x!, 1.55, z!]);
      this.addMesh(new THREE.SphereGeometry(0.22, 10, 8), lanternMat, this.scene, [x!, 3.05, z!]);
      const light = new THREE.PointLight(0xffae4e, 1, 8); light.position.set(x!, 3, z!); this.scene.add(light);
    }
  }

  private buildCrystalBeds(): void {
    const clusters = [
      { x: -3.5, z: -2.8, c: 0xff873e }, { x: 3.5, z: -3.6, c: 0x42d7bd },
      { x: -10.2, z: -14, c: 0x50bbef }, { x: 10.5, z: -17, c: 0xff8b47 },
      { x: -7.8, z: 12, c: 0x64c8f3 }, { x: 7.8, z: 11, c: 0xffa34a },
    ];
    for (const [index, cluster] of clusters.entries()) {
      const crystalMat = new THREE.MeshStandardMaterial({ color: cluster.c, emissive: cluster.c, emissiveIntensity: 1.15, roughness: 0.24, metalness: 0.05 });
      const base = new THREE.Group(); base.position.set(cluster.x, 0, cluster.z);
      for (let i = 0; i < 7; i++) {
        const height = 0.8 + ((i * 7 + index * 3) % 5) * 0.27;
        const crystal = this.addMesh(new THREE.OctahedronGeometry(0.42 + (i % 3) * 0.08, 0), crystalMat, base,
          [Math.sin(i * 2.4) * 0.72, height * 0.48, Math.cos(i * 2.4) * 0.65], [0.72, height, 0.7], [0.1 * i, i * 0.83, 0.16 * (i % 2 ? 1 : -1)]);
        crystal.material = crystalMat;
      }
      const glow = new THREE.PointLight(cluster.c, 1.9, 11); glow.position.set(0, 1.4, 0); base.add(glow);
      this.scene.add(base);
    }
    // Smaller embedded flecks enrich the rocks without overwhelming the path.
    const fleckMat = new THREE.MeshStandardMaterial({ color: 0x65d5eb, emissive: 0x2fa9db, emissiveIntensity: 0.9 });
    for (let i = 0; i < 18; i++) {
      const side = i % 2 ? 1 : -1;
      this.addMesh(new THREE.OctahedronGeometry(0.2 + (i % 3) * 0.06, 0), fleckMat, this.scene,
        [side * (10.5 + (i % 4) * 0.45), 1.4 + (i % 4) * 0.48, 16 - i * 2.1], [0.65, 1.5, 0.7], [0, i * 0.6, 0.2]);
    }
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
      this.scene.add(interaction.group);
      this.addBoxCollider(interactableData[i]!.position.x, interactableData[i]!.position.z, i === 0 ? 0.85 : 0.8, i === 0 ? 0.16 : 0.55, 0, 3.2, 'structure');
    }
    // Chest lid rim and readable brass clasps.
    const chest = this.interactables[2]!.group;
    const brass = mat(0xd8a84c, 0.3, 0.68);
    this.addMesh(new THREE.BoxGeometry(0.18, 0.28, 0.08), brass, chest, [0, 0.47, 0.51]);
    this.addMesh(new THREE.BoxGeometry(1.42, 0.12, 1.0), brass, chest, [0, 0.95, 0]);
  }

  private buildWorldRegions(): void {
    const trunkMaterial = mat(0x684735, 0.94);
    const branchMaterial = mat(0x78513a, 0.93);
    const canopyMaterials = [mat(0x305847), mat(0x3d6b4e), mat(0x507853), mat(0x66845a)];
    const trunkGeometry = new THREE.CylinderGeometry(0.42, 0.66, 8, 7);
    const branchGeometry = new THREE.CylinderGeometry(0.16, 0.25, 4.6, 6);
    const canopyGeometry = new THREE.DodecahedronGeometry(2.2, 1);
    const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, 220);
    const branches = new THREE.InstancedMesh(branchGeometry, branchMaterial, 440);
    const canopies = canopyMaterials.map((material) => new THREE.InstancedMesh(canopyGeometry, material, 300));
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let treeCount = 0;
    let branchCount = 0;
    const canopyCounts = [0, 0, 0, 0];
    const fernGeometry = new THREE.ConeGeometry(0.1, 1.4, 5);
    const fernMaterials = [mat(0x467955, 0.9), mat(0x79a66a, 0.9)];
    const fernInstances = fernMaterials.map((material) => new THREE.InstancedMesh(fernGeometry, material, 1500));
    const fernCounts = [0, 0];
    const forest = { x: -155, z: 112 };
    // Forest clearings alternate with dense groves. Instanced trunks, forked
    // limbs and clustered foliage preserve distinct silhouettes at low draw cost.
    for (let row = 0; row < 15; row++) for (let col = 0; col < 17; col++) {
      const seed = row * 71 + col * 37;
      const x = forest.x - 95 + col * 12.1 + Math.sin(seed) * 4;
      const z = forest.z - 82 + row * 11.4 + Math.cos(seed * 0.7) * 4;
      if (Math.sin(seed * 0.17) > 0.72 || this.nearTrack(x, z, 15)) continue;
      const ground = this.getGroundHeight(x, z);
      const height = 7 + (seed % 9) * 0.72;
      const yaw = (seed % 31) * 0.19;
      position.set(x, ground + height / 2, z);
      quaternion.setFromAxisAngle(up, yaw);
      scale.set(0.78 + (seed % 5) * 0.11, height / 8, 0.78 + (seed % 4) * 0.12);
      matrix.compose(position, quaternion, scale);
      if (treeCount < trunks.count) trunks.setMatrixAt(treeCount++, matrix);
      for (let limb = 0; limb < 2; limb++) {
        position.set(x + Math.sin(yaw + limb * Math.PI) * 1.45, ground + height * (0.67 + 0.09 * limb), z + Math.cos(yaw + limb * Math.PI) * 1.45);
        const direction = new THREE.Vector3(Math.sin(yaw + limb * Math.PI) * 0.76, 0.58, Math.cos(yaw + limb * Math.PI) * 0.76).normalize();
        quaternion.setFromUnitVectors(up, direction);
        scale.set(0.75 + (seed % 3) * 0.12, 0.82 + (seed % 4) * 0.1, 0.75 + (seed % 3) * 0.12);
        matrix.compose(position, quaternion, scale);
        if (branchCount < branches.count) branches.setMatrixAt(branchCount++, matrix);
      }
      const clumps = 3 + (seed % 3);
      for (let leaf = 0; leaf < clumps; leaf++) {
        const canopyIndex = (seed + leaf) % canopies.length;
        const canopy = canopies[canopyIndex]!;
        const angle = (leaf / clumps) * Math.PI * 2 + yaw;
        position.set(x + Math.cos(angle) * 2.5, ground + height + (leaf % 2) * 1.25, z + Math.sin(angle) * 2.2);
        quaternion.setFromAxisAngle(up, angle);
        const puff = 0.78 + ((seed + leaf * 3) % 6) * 0.12;
        scale.set(puff * 1.25, puff * 0.8, puff);
        matrix.compose(position, quaternion, scale);
        canopy.setMatrixAt(canopyCounts[canopyIndex]!, matrix);
        canopyCounts[canopyIndex] = canopyCounts[canopyIndex]! + 1;
      }
      this.addCylinderCollider(x, z, 0.75, ground, ground + height, 'tree');
      for (let plant = 0; plant < 2; plant++) {
        const px = x + Math.sin(seed + plant * 4) * 2.6;
        const pz = z + Math.cos(seed + plant * 4) * 2.6;
        for (let frond = 0; frond < 5; frond++) {
          position.set(px + Math.cos(frond * 1.25) * 0.38, ground + 0.48, pz + Math.sin(frond * 1.25) * 0.38);
          quaternion.setFromEuler(new THREE.Euler(0.18, frond * 1.25, -0.28));
          scale.set(1, 1 + frond * 0.06, 0.5);
          matrix.compose(position, quaternion, scale);
          const fernIndex = plant;
          fernInstances[fernIndex]!.setMatrixAt(fernCounts[fernIndex]!, matrix);
          fernCounts[fernIndex] = fernCounts[fernIndex]! + 1;
        }
      }
    }
    trunks.count = treeCount;
    branches.count = branchCount;
    trunks.instanceMatrix.needsUpdate = true;
    branches.instanceMatrix.needsUpdate = true;
    trunks.castShadow = true; branches.castShadow = true;
    this.scene.add(trunks, branches);
    this.ownedGeometries.push(trunkGeometry, branchGeometry, canopyGeometry);
    this.ownedMaterials.push(trunkMaterial, branchMaterial, ...canopyMaterials, ...fernMaterials);
    this.ownedGeometries.push(fernGeometry);
    for (let i = 0; i < fernInstances.length; i++) {
      fernInstances[i]!.count = fernCounts[i]!;
      fernInstances[i]!.instanceMatrix.needsUpdate = true;
      this.scene.add(fernInstances[i]!);
    }
    for (let i = 0; i < canopies.length; i++) {
      canopies[i]!.count = canopyCounts[i]!;
      canopies[i]!.instanceMatrix.needsUpdate = true;
      canopies[i]!.castShadow = true;
      this.scene.add(canopies[i]!);
    }

    // Region D: faceted orange, emerald and blue growths in a broad mineral basin.
    this.addCrystalLandmark(206, -38, 0xff8a3d, 18, 1.35);
    this.addCrystalLandmark(178, -94, 0x54d9a2, 12, 0.9);
    this.addCrystalLandmark(45, -164, 0x54c9f1, 15, 1.15);
    // Region E: giant crystal chamber visible above and beyond the forest.
    this.addCrystalLandmark(43, 178, 0xff963f, 24, 1.8);
    this.addCrystalLandmark(-78, 220, 0x5bd8f0, 18, 1.5);
    this.addCrystalLandmark(118, 205, 0x57d6ac, 16, 1.2);

    const stoneMaterials = [mat(0x56464d), mat(0x71606a), mat(0x4c4856), mat(0x81706f)];
    for (let i = 0; i < 84; i++) {
      const angle = i * 2.399;
      const radius = 250 + (i % 9) * 8;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (this.nearTrack(x, z, 12)) continue;
      const size = 4 + (i % 7) * 1.15;
      const ground = this.getGroundHeight(x, z);
      const rock = this.addMesh(new THREE.DodecahedronGeometry(1, 1), stoneMaterials[i % stoneMaterials.length]!, this.scene,
        [x, ground + size * 0.48, z], [size * 1.5, size * (1.1 + (i % 3) * 0.3), size], [angle, angle * 0.73, angle * 0.27]);
      rock.userData.cameraObstacle = true;
      this.addCylinderCollider(x, z, size * 0.78, ground, ground + size * 1.8, 'rock');
      if (i % 2 === 0) this.addCrystalLandmark(x + 3, z - 2, i % 4 === 0 ? 0x56cdef : 0xff8b3d, 3 + (i % 4), 0.55);
    }

    this.buildBridgeSpans();
    this.buildTunnelPortals();
    this.buildOutpostColliderSet();
    this.buildGrassPatches();
  }

  private nearTrack(x: number, z: number, clearance: number): boolean {
    for (let i = 0; i <= 160; i++) {
      const point = this.route.getPointAt(i / 160);
      if ((point.x - x) ** 2 + (point.z - z) ** 2 < clearance ** 2) return true;
    }
    return false;
  }

  private addCrystalLandmark(x: number, z: number, color: number, count: number, scale: number): void {
    const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.25, roughness: 0.25, metalness: 0.08, transparent: true, opacity: 0.94 });
    const dark = mat(0x39343c, 0.95);
    const group = new THREE.Group();
    group.position.set(x, this.getGroundHeight(x, z), z);
    this.addMesh(new THREE.DodecahedronGeometry(scale * 1.5, 0), dark, group, [0, scale * 0.22, 0], [1.9, 0.36, 1.6], [0, 0.3, 0]);
    for (let i = 0; i < count; i++) {
      const angle = i * 2.399;
      const height = scale * (1.4 + (i % 6) * 0.58);
      const radius = scale * (0.18 + (i % 4) * 0.25);
      const crystal = this.addMesh(new THREE.CylinderGeometry(radius * 0.62, radius, height, 6, 1), material, group,
        [Math.cos(angle) * scale * (i % 3) * 0.43, scale * 0.35 + height / 2, Math.sin(angle) * scale * (i % 3) * 0.43],
        [1, 1, 1], [Math.sin(angle) * 0.16, angle, Math.cos(angle) * 0.16]);
      crystal.userData.cameraObstacle = true;
      this.addMesh(new THREE.ConeGeometry(radius * 0.62, height * 0.24, 6), material, group,
        [crystal.position.x, crystal.position.y + height * 0.52, crystal.position.z], [1, 1, 1], [Math.PI, angle, 0]);
    }
    this.scene.add(group);
    if (scale > 0.8) this.addCylinderCollider(x, z, scale * 1.4, group.position.y, group.position.y + scale * 5, 'rock');
  }

  private buildBridgeSpans(): void {
    const timber = mat(0x624332, 0.9);
    const iron = mat(0x707985, 0.35, 0.66);
    const xAxis = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i <= 120; i++) {
      const point = this.route.getPointAt(i / 120);
      if (point.y < this.getGroundHeight(point.x, point.z) + 9) continue;
      const tangent = this.route.getTangentAt(i / 120).normalize();
      const lateral = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
      if (lateral.lengthSq() < 0.5) lateral.set(1, 0, 0);
      const tie = this.addMesh(new THREE.BoxGeometry(3.4, 0.32, 0.42), timber, this.scene, [point.x, point.y - 0.52, point.z]);
      tie.quaternion.setFromUnitVectors(xAxis, lateral);
      for (const side of [-1, 1]) {
        const railPoint = point.clone().addScaledVector(lateral, side * 1.72);
        railPoint.y += 0.72;
        const post = this.addMesh(new THREE.BoxGeometry(0.22, 1.45, 0.22), iron, this.scene, [railPoint.x, railPoint.y - 0.72, railPoint.z]);
        post.quaternion.setFromUnitVectors(xAxis, lateral);
        if (i % 8 === 0) {
          const base = this.getGroundHeight(railPoint.x, railPoint.z);
          const height = point.y - base;
          this.addMesh(new THREE.BoxGeometry(0.5, Math.max(1, height), 0.5), timber, this.scene, [railPoint.x, base + height / 2, railPoint.z]);
          this.addBoxCollider(railPoint.x, railPoint.z, 0.35, 0.35, base, point.y, 'structure');
        }
      }
    }
  }

  private buildTunnelPortals(): void {
    const wood = mat(0x805238, 0.92);
    const iron = mat(0x656b76, 0.4, 0.6);
    for (const progress of [0.12, 0.43, 0.79, 0.91]) {
      const center = this.route.getPointAt(progress);
      const tangent = this.route.getTangentAt(progress).normalize();
      const arch = new THREE.Group();
      arch.position.copy(center);
      arch.rotation.y = Math.atan2(tangent.x, tangent.z);
      for (const side of [-1, 1]) {
        const post = this.addMesh(new THREE.BoxGeometry(0.8, 12, 1), wood, arch, [side * 5, 6, 0]);
        this.addBoxCollider(center.x + side * 5, center.z, 0.5, 0.8, center.y, center.y + 12, 'structure');
        const brace = this.addMesh(new THREE.BoxGeometry(0.75, 9, 0.75), iron, arch, [side * 3.9, 8.2, 0], undefined, [0, 0, side * -0.65]);
        post.castShadow = brace.castShadow = true;
      }
      this.addMesh(new THREE.BoxGeometry(12, 0.85, 1.1), wood, arch, [0, 12, 0]);
      this.addMesh(new THREE.BoxGeometry(10.2, 0.28, 0.72), iron, arch, [0, 11.35, 0]);
      this.scene.add(arch);
    }
  }

  private buildOutpostColliderSet(): void {
    const posts: Array<[number, number, number, number]> = [
      [-12.2, -7.5, 0.25, 0.25], [-8, -7.5, 0.25, 0.25], [-3.8, -7.5, 0.25, 0.25],
      [-12.2, -2.5, 0.25, 0.25], [-8, -2.5, 0.25, 0.25], [-3.8, -2.5, 0.25, 0.25],
      [4.2, -7.2, 0.3, 0.3], [9.8, -7.2, 0.3, 0.3], [4.2, -2.8, 0.3, 0.3], [9.8, -2.8, 0.3, 0.3],
    ];
    for (const [x, z, halfX, halfZ] of posts) this.addBoxCollider(x, z, halfX, halfZ, 0, 5, 'structure');
    for (let i = 0; i < 5; i++) this.addBoxCollider(-9 + (i % 3) * 1.25, 7 + Math.floor(i / 3) * 1.2, 0.55, 0.55, 0, 1.3, 'structure');
  }

  private buildGrassPatches(): void {
    const materials = [mat(0x71935c, 1), mat(0x8aa66a, 1), mat(0x496a4d, 1)];
    const bladeGeometry = new THREE.ConeGeometry(0.09, 0.62, 4);
    const instances = materials.map((material) => new THREE.InstancedMesh(bladeGeometry, material, 8 * 90));
    const counts = [0, 0, 0];
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (const [cx, cz] of [[-100, 20], [-155, 140], [-220, 80], [190, -95], [235, 190], [35, 255], [-290, -20], [275, -30]]) {
      if (this.nearTrack(cx!, cz!, 12)) continue;
      this.addMesh(new THREE.CircleGeometry(9 + (Math.abs(cx!) % 7), 20), mat(0x354b3b, 0.98), this.scene,
        [cx!, this.getGroundHeight(cx!, cz!) + 0.06, cz!], [1.5, 0.72, 1], [-Math.PI / 2, 0, 0]);
      for (let blade = 0; blade < 90; blade++) {
        const angle = blade * 2.399;
        const radius = Math.sqrt((blade + 0.5) / 90) * 10;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const y = this.getGroundHeight(cx! + x, cz! + z) + 0.25;
        const instanceIndex = blade % instances.length;
        position.set(cx! + x, y, cz! + z);
        quaternion.setFromEuler(new THREE.Euler(0.08 * (blade % 3), angle, -0.1));
        scale.set(0.65 + (blade % 4) * 0.18, 0.5 + (blade % 5) * 0.16, 0.7);
        matrix.compose(position, quaternion, scale);
        instances[instanceIndex]!.setMatrixAt(counts[instanceIndex]!, matrix);
        counts[instanceIndex] = counts[instanceIndex]! + 1;
      }
    }
    for (let i = 0; i < instances.length; i++) {
      instances[i]!.count = counts[i]!;
      instances[i]!.instanceMatrix.needsUpdate = true;
      this.scene.add(instances[i]!);
    }
    this.ownedGeometries.push(bladeGeometry);
    this.ownedMaterials.push(...materials);
  }

  public dispose(): void {
    this.interactables.forEach((interactable) => interactable.dispose());
    this.interactables.length = 0;
    this.colliders.length = 0;
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.ownedMaterials.forEach((material) => material.dispose());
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

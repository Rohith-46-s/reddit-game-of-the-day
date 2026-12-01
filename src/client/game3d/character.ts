import * as THREE from 'three';
import { PALETTE, WALK_SPEED } from './constants';

export type CharacterState = 'idle' | 'walk' | 'run';
export interface CharacterRig {
  group: THREE.Group; body: THREE.Mesh; head: THREE.Mesh; helmet: THREE.Mesh; headlamp: THREE.Mesh;
  leftArm: THREE.Mesh; rightArm: THREE.Mesh; leftLeg: THREE.Mesh; rightLeg: THREE.Mesh; backpack: THREE.Group; pickaxe: THREE.Group;
}

const standard = (color: number, roughness = 0.72, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

export class Character {
  public readonly rig: CharacterRig;
  public readonly group: THREE.Group;
  public state: CharacterState = 'idle';
  public speed = WALK_SPEED;
  public facing = new THREE.Vector3(0, 0, -1);
  private walkCycle = 0;
  private idleTime = 0;
  private mining = false;
  private riding = false;
  private readonly collisionVolume: THREE.Mesh;

  constructor() {
    this.group = new THREE.Group();
    this.group.position.set(0, 1, 0);
    this.rig = this.buildRig();
    this.rig.group.position.y = -1;
    this.group.add(this.rig.group);
    this.collisionVolume = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.36, 1.08, 4, 8),
      new THREE.MeshBasicMaterial({ color: 0x62f5c8, wireframe: true, depthTest: false, transparent: true, opacity: 0.8 }),
    );
    this.collisionVolume.position.y = 0.98;
    this.collisionVolume.visible = false;
    this.collisionVolume.renderOrder = 20;
    this.group.add(this.collisionVolume);
  }

  public setCollisionDebug(enabled: boolean): void { this.collisionVolume.visible = enabled; }

  private buildRig(): CharacterRig {
    const rig = new THREE.Group();
    const charcoal = standard(0x2b3040, 0.48);
    const orange = standard(0xe85b2a, 0.48);
    const orangeLight = standard(0xff9251, 0.42);
    const brass = standard(0xe9b85d, 0.32, 0.45);
    const skin = standard(PALETTE.skin, 0.62);
    const dark = standard(0x35262c, 0.4);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, pos: [number, number, number], scale?: [number, number, number]) => {
      const mesh = new THREE.Mesh(geometry, material); mesh.position.set(...pos); if (scale) mesh.scale.set(...scale);
      mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
    };

    // Rounded orange field jacket with cream piping and a sturdy belt.
    const body = add(new THREE.CapsuleGeometry(0.37, 0.52, 5, 10), orange, rig, [0, 1.02, 0]);
    body.scale.set(1.05, 1, 0.82);
    add(new THREE.BoxGeometry(0.08, 0.72, 0.025), brass, rig, [0, 1.02, -0.335]);
    add(new THREE.BoxGeometry(0.7, 0.12, 0.54), charcoal, rig, [0, 0.63, 0]);
    add(new THREE.BoxGeometry(0.16, 0.15, 0.06), brass, rig, [0, 0.63, 0.3]);
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.16, 0.32, 0.16), orangeLight, rig, [side * 0.29, 0.9, -0.18]);
      add(new THREE.BoxGeometry(0.17, 0.22, 0.22), charcoal, rig, [side * 0.38, 0.7, 0.02]);
    }

    // Oversized friendly miner head, with visible face under an open-front helmet.
    const head = add(new THREE.SphereGeometry(0.39, 18, 14), skin, rig, [0, 1.79, 0.015], [1, 0.96, 0.86]);
    const eyeWhite = standard(0xfff7e7, 0.24);
    const pupil = standard(0x262330, 0.2);
    for (const x of [-0.145, 0.145]) {
      add(new THREE.SphereGeometry(0.09, 12, 10), eyeWhite, rig, [x, 1.83, -0.33], [0.78, 1, 0.55]);
      add(new THREE.SphereGeometry(0.043, 10, 8), pupil, rig, [x + 0.012, 1.82, -0.374]);
      add(new THREE.SphereGeometry(0.014, 8, 8), standard(0xffffff, 0.12), rig, [x - 0.004, 1.84, -0.395]);
    }
    add(new THREE.SphereGeometry(0.075, 10, 8), orangeLight, rig, [0, 1.69, -0.36], [1, 0.72, 0.6]);
    // Smiling arc and cheek freckles add personality at gameplay distance.
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.018, 5, 14, Math.PI), dark);
    smile.position.set(0, 1.62, -0.334); smile.rotation.z = Math.PI; smile.castShadow = true; rig.add(smile);
    for (const x of [-0.24, 0.24]) for (let i = 0; i < 2; i++) add(new THREE.SphereGeometry(0.018, 6, 5), orange, rig, [x, 1.68 + i * 0.05, -0.3]);

    // Distinctive soft-sided orange helmet, raised crown, brim, side clips and bright lamp.
    const helmet = add(new THREE.SphereGeometry(0.44, 16, 10), orange, rig, [0, 2.09, 0], [1.1, 0.61, 0.94]);
    add(new THREE.BoxGeometry(0.94, 0.11, 0.72), orangeLight, rig, [0, 1.91, -0.04]);
    add(new THREE.BoxGeometry(0.34, 0.12, 0.08), brass, rig, [0, 2.04, -0.42]);
    for (const x of [-0.37, 0.37]) add(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 10), brass, rig, [x, 1.98, 0.02], [1, 1, 1]);
    const headlamp = add(new THREE.SphereGeometry(0.13, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfff2b0, emissive: 0xffa83e, emissiveIntensity: 1.7 }), rig, [0, 2.04, -0.5], [1, 0.85, 0.58]);
    const lampLight = new THREE.PointLight(0xffbe5a, 0.3, 4); lampLight.position.set(0, 2.04, -0.64); rig.add(lampLight);

    // Limbs have chunky sleeves, gloves, reinforced trousers and broad boots.
    const leftArm = add(new THREE.CapsuleGeometry(0.13, 0.48, 4, 8), orange, rig, [-0.47, 1.02, 0]);
    const rightArm = add(new THREE.CapsuleGeometry(0.13, 0.48, 4, 8), orange, rig, [0.47, 1.02, 0]);
    for (const x of [-0.47, 0.47]) {
      add(new THREE.SphereGeometry(0.16, 10, 8), charcoal, rig, [x, 0.68, 0.03]);
      add(new THREE.CapsuleGeometry(0.14, 0.35, 4, 8), charcoal, rig, [x < 0 ? -0.19 : 0.19, 0.35, 0]);
      add(new THREE.BoxGeometry(0.34, 0.19, 0.46), dark, rig, [x < 0 ? -0.19 : 0.19, 0.12, 0.075]);
      add(new THREE.BoxGeometry(0.34, 0.045, 0.48), brass, rig, [x < 0 ? -0.19 : 0.19, 0.055, 0.075]);
    }
    const leftLeg = add(new THREE.CapsuleGeometry(0.14, 0.32, 4, 8), charcoal, rig, [-0.19, 0.36, 0]);
    const rightLeg = add(new THREE.CapsuleGeometry(0.14, 0.32, 4, 8), charcoal, rig, [0.19, 0.36, 0]);

    // Compact gear pack with bedroll, canister, pick handle and a glowing status badge.
    const backpack = new THREE.Group(); backpack.position.set(0, 0.98, -0.33); rig.add(backpack);
    add(new THREE.BoxGeometry(0.53, 0.68, 0.32), charcoal, backpack, [0, 0, 0]);
    add(new THREE.BoxGeometry(0.4, 0.34, 0.35), orange, backpack, [0, -0.22, -0.015]);
    add(new THREE.CylinderGeometry(0.105, 0.105, 0.52, 10), brass, backpack, [-0.34, 0.02, 0]);
    add(new THREE.CylinderGeometry(0.095, 0.095, 0.6, 10), orangeLight, backpack, [0.37, 0.04, -0.02]);
    add(new THREE.BoxGeometry(0.15, 0.11, 0.05), new THREE.MeshStandardMaterial({ color: 0x75e3d1, emissive: 0x31c7aa, emissiveIntensity: 1.4 }), backpack, [0, 0.12, 0.18]);
    for (const x of [-0.26, 0.26]) add(new THREE.BoxGeometry(0.07, 0.65, 0.08), orangeLight, rig, [x, 1.06, -0.2]);

    // A small pickaxe remains in hand and swings during mining interactions.
    const pickaxe = new THREE.Group();
    pickaxe.position.set(0.58, 0.66, -0.06);
    add(new THREE.CylinderGeometry(0.035, 0.045, 0.82, 8), woodMat(), pickaxe, [0, 0.28, 0]);
    add(new THREE.BoxGeometry(0.43, 0.1, 0.12), brass, pickaxe, [0, 0.68, 0]);
    pickaxe.rotation.z = -0.18;
    rig.add(pickaxe);

    return { group: rig, body, head, helmet, headlamp, leftArm, rightArm, leftLeg, rightLeg, backpack, pickaxe };
  }

  public setState(state: CharacterState): void { if (this.state !== state) { this.state = state; this.walkCycle = 0; } }
  public setMining(mining: boolean): void { this.mining = mining; }
  public setRiding(riding: boolean): void {
    this.riding = riding;
    this.rig.group.scale.y = riding ? 0.82 : 1;
    this.rig.group.position.y = -1;
    this.rig.leftLeg.rotation.x = riding ? Math.PI / 2 : 0;
    this.rig.rightLeg.rotation.x = riding ? Math.PI / 2 : 0;
    this.rig.leftLeg.position.set(-0.19, riding ? 0.53 : 0.36, riding ? -0.1 : 0);
    this.rig.rightLeg.position.set(0.19, riding ? 0.53 : 0.36, riding ? -0.1 : 0);
    this.rig.body.rotation.x = riding ? -0.08 : 0;
  }

  public update(dt: number, moving: boolean): void {
    if (moving) this.walkCycle += dt * (this.speed / WALK_SPEED) * 8;
    else this.idleTime += dt;
    const bob = moving ? Math.abs(Math.sin(this.walkCycle)) * 0.045 : Math.sin(this.idleTime * 2) * 0.012;
    this.rig.body.position.y = (this.riding ? 0.87 : 1.02) + bob;
    this.rig.head.position.y = 1.79 + bob;
    this.rig.helmet.position.y = 2.09 + bob;
    this.rig.headlamp.position.y = 2.04 + bob;
    this.rig.backpack.position.y = 0.98 + bob;
    const swing = moving ? Math.sin(this.walkCycle) : Math.sin(this.idleTime * 1.4) * 0.025;
    this.rig.leftArm.rotation.z = swing * 0.35;
    this.rig.rightArm.rotation.z = this.mining ? -0.85 + Math.sin(this.idleTime * 24) * 0.6 : -swing * 0.35;
    if (!this.riding) {
      this.rig.leftLeg.rotation.x = moving ? Math.sin(this.walkCycle) * 0.32 : 0;
      this.rig.rightLeg.rotation.x = moving ? -Math.sin(this.walkCycle) * 0.32 : 0;
    }
    this.rig.pickaxe.rotation.x = this.mining ? Math.sin(this.idleTime * 24) * 0.85 : 0;
    this.rig.head.rotation.x = moving ? Math.sin(this.walkCycle * 0.5) * 0.035 : Math.sin(this.idleTime) * 0.025;
  }

  public setFacing(direction: THREE.Vector3): void { this.facing.copy(direction); this.facing.y = 0; if (this.facing.lengthSq() > 0.0001) this.facing.normalize(); }

  public dispose(): void {
    this.group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
        else child.material.dispose();
      }
      if (child instanceof THREE.PointLight) child.dispose();
    });
    this.group.clear();
  }
}

function woodMat(): THREE.MeshStandardMaterial { return standard(0x805333, 0.8); }

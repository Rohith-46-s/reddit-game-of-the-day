import * as THREE from 'three';
import { Character } from './character';

export class ThirdPersonCamera {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly pivot: THREE.Group;
  private readonly character: Character;

  // Camera settings
  private distance = 5.5;
  private height = 2.6;
  private lookHeight = 1.0;

  // Rotation angles
  private yaw = 0;
  private pitch = 0.35;
  private pitchMin = -0.4;
  private pitchMax = 1.1;

  // Input state
  private pointerActive = false;
  private sensitivity = 0.003;

  // Smoothing
  private lerpFactor = 10;

  // Obstruction
  private readonly raycaster = new THREE.Raycaster();
  private readonly obstacles: THREE.Object3D[] = [];

  constructor(character: Character, camera: THREE.PerspectiveCamera) {
    this.character = character;
    this.camera = camera;

    this.pivot = new THREE.Group();
    this.pivot.position.copy(character.group.position);
    this.pivot.position.y += this.height;
  }

  public addToScene(scene: THREE.Scene): void {
    scene.add(this.pivot);
    scene.traverse((object) => { if (object.userData.cameraObstacle === true) this.obstacles.push(object); });
  }

  public handlePointerMove(deltaX: number, deltaY: number): void {
    if (!this.pointerActive) return;
    this.yaw -= deltaX * this.sensitivity;
    this.pitch -= deltaY * this.sensitivity;
    this.pitch = Math.max(this.pitchMin, Math.min(this.pitchMax, this.pitch));
  }

  public setPointerActive(active: boolean): void {
    this.pointerActive = active;
  }

  public setRiding(riding: boolean): void {
    this.distance = riding ? 7 : 5.5;
    this.height = riding ? 3.1 : 2.6;
    this.lookHeight = riding ? 1.35 : 1.0;
  }

  public update(dt: number): void {
    // Base position behind character (relative to character facing)
    const charPos = this.character.group.getWorldPosition(new THREE.Vector3());
    const facing = this.character.facing;

    // Ideal camera position based on yaw/pitch around character
    const idealOffset = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch) * this.distance,
      Math.sin(this.pitch) * this.distance + this.height,
      Math.cos(this.yaw) * Math.cos(this.pitch) * this.distance,
    );

    // Align offset with character facing direction
    // Rotate offset by character's facing angle
    const charAngle = Math.atan2(-facing.x, -facing.z);
    const ca = Math.cos(charAngle);
    const sa = Math.sin(charAngle);
    const rotatedOffset = new THREE.Vector3(
      idealOffset.x * ca + idealOffset.z * sa,
      idealOffset.y,
      -idealOffset.x * sa + idealOffset.z * ca,
    );

    let idealPos = charPos.clone().add(rotatedOffset);
    const idealLook = charPos.clone().add(new THREE.Vector3(0, this.lookHeight, 0));

    // Pull the camera forward when a cave wall or prop crosses the follow line.
    if (this.obstacles.length > 0) {
      const origin = charPos.clone().add(new THREE.Vector3(0, 1.35, 0));
      const offset = idealPos.clone().sub(origin);
      const distance = offset.length();
      this.raycaster.set(origin, offset.normalize());
      this.raycaster.far = distance;
      const hit = this.raycaster.intersectObjects(this.obstacles, false).find((entry) => entry.distance > 0.55);
      if (hit) {
        idealPos = origin.addScaledVector(this.raycaster.ray.direction, Math.max(0.8, hit.distance - 0.38));
      }
    }
    // Smoothly move pivot
    this.pivot.position.lerp(idealPos, Math.min(1, dt * this.lerpFactor));
    this.pivot.lookAt(idealLook);

    // Position camera relative to pivot
    this.camera.position.copy(this.pivot.position);
    this.camera.lookAt(idealLook);
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}

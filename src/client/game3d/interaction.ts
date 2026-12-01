import * as THREE from 'three';
import { INTERACT_RANGE } from './constants';

export type InteractableType = 'mission-board' | 'workshop' | 'storage' | 'crystal' | 'cart';
export type InteractableResource = 'orange' | 'emerald' | 'blue';

export interface InteractableData {
  id: string;
  type: InteractableType;
  title: string;
  prompt: string;
  position: THREE.Vector3;
  resource?: InteractableResource;
}

export class Interactable {
  public readonly data: InteractableData;
  public readonly mesh: THREE.Mesh;
  public readonly group: THREE.Group;
  public hovered = false;

  constructor(data: InteractableData, mesh: THREE.Mesh) {
    this.data = data;
    this.mesh = mesh;
    this.group = new THREE.Group();
    this.group.position.copy(data.position);
    this.group.add(mesh);
  }

  public getWorldPosition(): THREE.Vector3 {
    return new THREE.Vector3().setFromMatrixPosition(this.group.matrixWorld);
  }

  public distanceTo(characterPos: THREE.Vector3): number {
    return characterPos.distanceTo(this.getWorldPosition());
  }

  public setHovered(hovered: boolean): void {
    this.hovered = hovered;
    const emissive = this.mesh.material as THREE.MeshStandardMaterial;
    if (hovered) {
      emissive.emissiveIntensity = 1.0;
    } else {
      emissive.emissiveIntensity = 0.0;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.group.clear();
  }
}

export class InteractionSystem {
  private interactables: Map<string, Interactable> = new Map();
  private hoveredId: string | null = null;
  private onInteract: ((data: InteractableData) => void) | null = null;

  public add(interactable: Interactable): void {
    this.interactables.set(interactable.data.id, interactable);
  }

  public setOnInteract(callback: (data: InteractableData) => void): void {
    this.onInteract = callback;
  }

  public triggerInteract(): void {
    if (this.hoveredId && this.onInteract) {
      const interactable = this.interactables.get(this.hoveredId)!;
      this.onInteract(interactable.data);
    }
  }

  public update(characterPos: THREE.Vector3): void {
    let closestId: string | null = null;
    let closestDist = INTERACT_RANGE;

    for (const [id, interactable] of this.interactables) {
      if (!interactable.mesh.visible) continue;
      const dist = interactable.distanceTo(characterPos);
      if (dist < closestDist) {
        closestDist = dist;
        closestId = id;
      }
    }

    if (closestId !== this.hoveredId) {
      if (this.hoveredId) {
        this.interactables.get(this.hoveredId)!.setHovered(false);
      }
      this.hoveredId = closestId;
      if (closestId) {
        this.interactables.get(closestId)!.setHovered(true);
      }
    }
  }

  public getHoveredId(): string | null {
    return this.hoveredId;
  }

  public getInteractable(id: string): Interactable | undefined {
    return this.interactables.get(id);
  }

  public dispose(): void {
    for (const interactable of this.interactables.values()) {
      interactable.dispose();
    }
    this.interactables.clear();
  }
}

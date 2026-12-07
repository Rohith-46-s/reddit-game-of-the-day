import * as THREE from 'three';
import { STORY_SCRIPT, getGateCutsceneCopy, type CutsceneSpeaker } from './storyText';
import type { AnimalPose, FernFoxRig, PrisonCageRig, RailBaronRig } from './characters';

export type CutsceneKind = 'intro' | 'gate';
export type BoyCutsceneMood = 'none' | 'wave' | 'worried' | 'hug' | 'cheer';
export type CutsceneSoundCue = 'fernGiggle' | 'baronGrumble' | 'cageDrop' | 'cageUnlock' | 'keySlot';

export interface CutsceneActorPose {
  /** Local offset relative to anchor (along right, up, forward axes). */
  offsetRight: number;
  offsetUp: number;
  offsetForward: number;
  yawOffset: number;
  pose: AnimalPose;
  visible?: boolean;
}

export interface CutsceneBeat {
  id: string;
  durationSec: number;
  speaker: CutsceneSpeaker;
  caption: string;
  camOffset: [number, number, number]; // [right, up, forward] relative to anchor
  lookOffset: [number, number, number];
  boyOffset: [number, number, number];
  boyYawOffset: number;
  boyMood: BoyCutsceneMood;
  boyMoveSpeed?: number;
  fern: CutsceneActorPose;
  baron: CutsceneActorPose;
  cageVisible: boolean;
  cageOpenTarget: number; // 0 = closed, 1 = open
  cageDropAnim?: boolean;
  flyingKeysMode?: 'hidden' | 'baronHand' | 'flyToLocks' | 'locked';
  soundCue?: CutsceneSoundCue;
}

export interface CutsceneCallbacks {
  onBeatStart?: (beat: CutsceneBeat, beatIndex: number, totalBeats: number) => void;
  onSoundCue?: (cue: CutsceneSoundCue) => void;
  onCameraUpdate?: (pos: THREE.Vector3, lookAt: THREE.Vector3, isFirstFrame: boolean) => void;
  onBoyUpdate?: (worldPos: THREE.Vector3, facing: THREE.Vector3, mood: BoyCutsceneMood, moveSpeed: number) => void;
  onComplete: (result: { kind: CutsceneKind; skipped: boolean; level: number }) => void;
}

export interface CutsceneSceneActors {
  scene: THREE.Scene;
  fern: FernFoxRig;
  baron: RailBaronRig;
  cage: PrisonCageRig;
}

const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _smoothedCamPos = new THREE.Vector3();
const _smoothedLookAt = new THREE.Vector3();
const _workPos = new THREE.Vector3();
const _workDir = new THREE.Vector3();
const _keyStart = new THREE.Vector3();
const _keyEnd = new THREE.Vector3();

function setFromAnchor(
  anchor: THREE.Vector3,
  right: THREE.Vector3,
  forward: THREE.Vector3,
  rOff: number,
  uOff: number,
  fOff: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.copy(anchor);
  out.x += right.x * rOff + forward.x * fOff;
  out.y += right.y * rOff + forward.y * fOff + uOff;
  out.z += right.z * rOff + forward.z * fOff;
  return out;
}

/**
 * Pure deterministic builder for the 5-beat Story Intro Cutscene (~22 seconds total).
 * Exported directly so unit tests can verify beat count, timing, captions, and poses.
 */
export function buildIntroCutsceneBeats(): CutsceneBeat[] {
  const b0 = STORY_SCRIPT.introBeats[0]!;
  const b1 = STORY_SCRIPT.introBeats[1]!;
  const b2 = STORY_SCRIPT.introBeats[2]!;
  const b3 = STORY_SCRIPT.introBeats[3]!;
  const b4 = STORY_SCRIPT.introBeats[4]!;

  return [
    {
      id: b0.id,
      durationSec: b0.durationSec,
      speaker: b0.speaker,
      caption: b0.caption,
      camOffset: [2.8, 2.2, 4.8],
      lookOffset: [0, 1.0, 0.5],
      boyOffset: [-0.8, 0, 0.4],
      boyYawOffset: 0.45,
      boyMood: 'wave',
      fern: { offsetRight: 0.75, offsetUp: 0, offsetForward: 0.55, yawOffset: -0.55, pose: 'happy', visible: true },
      baron: { offsetRight: 7.5, offsetUp: 0, offsetForward: 14, yawOffset: Math.PI, pose: 'idle', visible: false },
      cageVisible: false,
      cageOpenTarget: 1,
      flyingKeysMode: 'hidden',
      soundCue: 'fernGiggle',
    },
    {
      id: b1.id,
      durationSec: b1.durationSec,
      speaker: b1.speaker,
      caption: b1.caption,
      camOffset: [-3.4, 3.2, -3.5],
      lookOffset: [0, 1.2, 11.0],
      boyOffset: [-1.4, 0, 1.5],
      boyYawOffset: 0.1,
      boyMood: 'cheer',
      fern: { offsetRight: 0.9, offsetUp: 0, offsetForward: 2.2, yawOffset: 0.05, pose: 'happy', visible: true },
      baron: { offsetRight: 3.6, offsetUp: 0, offsetForward: 9.0, yawOffset: Math.PI, pose: 'walk', visible: true },
      cageVisible: false,
      cageOpenTarget: 1,
      flyingKeysMode: 'hidden',
    },
    {
      id: b2.id,
      durationSec: b2.durationSec,
      speaker: b2.speaker,
      caption: b2.caption,
      camOffset: [3.6, 2.4, 0.8],
      lookOffset: [0.4, 1.1, 4.8],
      boyOffset: [-1.7, 0, 1.6],
      boyYawOffset: -0.25,
      boyMood: 'worried',
      fern: { offsetRight: 0.85, offsetUp: 0, offsetForward: 4.8, yawOffset: Math.PI + 0.15, pose: 'scared', visible: true },
      baron: { offsetRight: 2.55, offsetUp: 0, offsetForward: 5.2, yawOffset: -Math.PI * 0.68, pose: 'happy', visible: true },
      cageVisible: true,
      cageOpenTarget: 0,
      cageDropAnim: true,
      flyingKeysMode: 'hidden',
      soundCue: 'cageDrop',
    },
    {
      id: b3.id,
      durationSec: b3.durationSec,
      speaker: b3.speaker,
      caption: b3.caption,
      camOffset: [-2.8, 2.5, 1.8],
      lookOffset: [0.85, 1.2, 5.4],
      boyOffset: [-1.7, 0, 1.6],
      boyYawOffset: -0.2,
      boyMood: 'worried',
      fern: { offsetRight: 0.85, offsetUp: 0, offsetForward: 4.8, yawOffset: Math.PI, pose: 'sad', visible: true },
      baron: { offsetRight: 2.6, offsetUp: 0, offsetForward: 6.2, yawOffset: Math.PI * 0.9, pose: 'happy', visible: true },
      cageVisible: true,
      cageOpenTarget: 0,
      flyingKeysMode: 'baronHand',
      soundCue: 'baronGrumble',
    },
    {
      id: b4.id,
      durationSec: b4.durationSec,
      speaker: b4.speaker,
      caption: b4.caption,
      camOffset: [-2.2, 1.75, -1.7],
      lookOffset: [-0.9, 1.2, 1.1],
      boyOffset: [-1.15, 0, 0.9],
      boyYawOffset: 0.08,
      boyMood: 'cheer',
      boyMoveSpeed: 3.2,
      fern: { offsetRight: 0.85, offsetUp: 0, offsetForward: 9.5, yawOffset: Math.PI, pose: 'sad', visible: true },
      baron: { offsetRight: 2.8, offsetUp: 0, offsetForward: 11.5, yawOffset: Math.PI, pose: 'walk', visible: true },
      cageVisible: true,
      cageOpenTarget: 0,
      flyingKeysMode: 'hidden',
    },
  ];
}

/**
 * Pure deterministic builder for the Prison Gate Rescue Cutscene (~8.0 seconds total).
 * Plays at the gate when all keys are collected before showing Level Complete.
 */
export function buildGateCutsceneBeats(level: number, nextLevel: number | null): CutsceneBeat[] {
  const copy = getGateCutsceneCopy(level, nextLevel);
  return [
    {
      id: 'gate-keys-fly',
      durationSec: 2.2,
      speaker: 'Narrator',
      caption: STORY_SCRIPT.gateScene.unlockCaption,
      camOffset: [3.2, 2.4, -3.6],
      lookOffset: [0, 1.45, 2.2],
      boyOffset: [-1.45, 0, -1.3],
      boyYawOffset: -0.25,
      boyMood: 'cheer',
      fern: { offsetRight: 0.2, offsetUp: 0, offsetForward: 2.2, yawOffset: Math.PI, pose: 'scared', visible: true },
      baron: { offsetRight: 2.35, offsetUp: 0, offsetForward: 2.4, yawOffset: Math.PI * 0.85, pose: 'idle', visible: true },
      cageVisible: true,
      cageOpenTarget: 0,
      flyingKeysMode: 'flyToLocks',
      soundCue: 'keySlot',
    },
    {
      id: 'gate-unlock-open',
      durationSec: 2.0,
      speaker: 'Fern',
      caption: STORY_SCRIPT.gateScene.openCaption,
      camOffset: [-2.6, 2.1, -2.5],
      lookOffset: [0.1, 1.25, 2.1],
      boyOffset: [-0.95, 0, 0.25],
      boyYawOffset: -0.22,
      boyMood: 'wave',
      fern: { offsetRight: 0.2, offsetUp: 0, offsetForward: 2.0, yawOffset: Math.PI, pose: 'happy', visible: true },
      baron: { offsetRight: 2.4, offsetUp: 0, offsetForward: 2.6, yawOffset: Math.PI * 0.85, pose: 'scared', visible: true },
      cageVisible: true,
      cageOpenTarget: 1,
      flyingKeysMode: 'locked',
      soundCue: 'cageUnlock',
    },
    {
      id: 'gate-hug-free',
      durationSec: 2.2,
      speaker: 'Fern',
      caption: copy.freeLine,
      camOffset: [2.4, 1.7, -1.8],
      lookOffset: [-0.15, 1.0, 0.7],
      boyOffset: [-0.55, 0, 0.75],
      boyYawOffset: -0.55,
      boyMood: 'hug',
      fern: { offsetRight: 0.22, offsetUp: 0, offsetForward: 0.9, yawOffset: -Math.PI * 0.55, pose: 'happy', visible: true },
      baron: { offsetRight: 3.4, offsetUp: 0, offsetForward: 4.8, yawOffset: 0.35, pose: 'sad', visible: true },
      cageVisible: true,
      cageOpenTarget: 1,
      flyingKeysMode: 'locked',
      soundCue: 'fernGiggle',
    },
    {
      id: 'gate-epilogue',
      durationSec: 1.8,
      speaker: copy.isFinale ? 'Narrator' : 'Rail Baron',
      caption: copy.epilogueLine,
      camOffset: [-2.9, 2.3, -2.4],
      lookOffset: [1.1, 1.2, 4.2],
      boyOffset: [-0.55, 0, 0.75],
      boyYawOffset: -0.15,
      boyMood: 'cheer',
      fern: { offsetRight: 0.28, offsetUp: 0, offsetForward: 0.95, yawOffset: 0.1, pose: 'happy', visible: true },
      baron: { offsetRight: 4.5, offsetUp: 0, offsetForward: 8.2, yawOffset: 0.12, pose: 'sad', visible: true },
      cageVisible: true,
      cageOpenTarget: 1,
      flyingKeysMode: 'locked',
      soundCue: 'baronGrumble',
    },
  ];
}

export class StoryCutsceneRunner {
  private readonly actors: CutsceneSceneActors;
  private active = false;
  private kind: CutsceneKind = 'intro';
  private level = 0;
  private beats: CutsceneBeat[] = [];
  private beatIndex = 0;
  private beatElapsed = 0;
  private totalElapsed = 0;
  private cageOpenFraction = 0;

  private readonly anchor = new THREE.Vector3();
  private readonly forward = new THREE.Vector3(0, 0, -1);
  private readonly right = new THREE.Vector3(1, 0, 0);
  private anchorYaw = 0;

  private callbacks: CutsceneCallbacks | null = null;
  private attachedToScene = false;

  constructor(actors: CutsceneSceneActors) {
    this.actors = actors;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getKind(): CutsceneKind {
    return this.kind;
  }

  public getBeatIndex(): number {
    return this.beatIndex;
  }

  public getTotalBeats(): number {
    return this.beats.length;
  }

  public getElapsedSec(): number {
    return this.totalElapsed;
  }

  public start(
    params: {
      kind: CutsceneKind;
      level: number;
      nextLevel?: number | null;
      anchor: THREE.Vector3;
      forward: THREE.Vector3;
      right: THREE.Vector3;
      keyCount?: number;
    },
    callbacks: CutsceneCallbacks,
  ): void {
    this.kind = params.kind;
    this.level = params.level;
    this.callbacks = callbacks;

    this.anchor.copy(params.anchor);
    this.forward.copy(params.forward).setY(0);
    if (this.forward.lengthSq() < 1e-5) this.forward.set(0, 0, -1);
    this.forward.normalize();
    this.right.copy(params.right).setY(0);
    if (this.right.lengthSq() < 1e-5) this.right.set(-this.forward.z, 0, this.forward.x);
    this.right.normalize();
    this.anchorYaw = Math.atan2(this.forward.x, this.forward.z);

    this.beats =
      params.kind === 'intro'
        ? buildIntroCutsceneBeats()
        : buildGateCutsceneBeats(params.level, params.nextLevel ?? null);

    this.beatIndex = 0;
    this.beatElapsed = 0;
    this.totalElapsed = 0;
    this.active = true;

    this.ensureActorsInScene();
    const first = this.beats[0]!;
    this.cageOpenFraction = first.cageOpenTarget;
    this.applyBeatInstant(first);
    this.callbacks.onBeatStart?.(first, 0, this.beats.length);
    if (first.soundCue) {
      this.callbacks.onSoundCue?.(first.soundCue);
    }

    // Snap smoothed camera to first beat framing immediately
    setFromAnchor(this.anchor, this.right, this.forward, ...first.camOffset, _smoothedCamPos);
    setFromAnchor(this.anchor, this.right, this.forward, ...first.lookOffset, _smoothedLookAt);
    this.callbacks.onCameraUpdate?.(_smoothedCamPos, _smoothedLookAt, true);
  }

  public skip(): void {
    if (!this.active) return;
    this.finish(true);
  }

  public update(dt: number): void {
    if (!this.active || this.beats.length === 0) return;
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.beatElapsed += safeDt;
    this.totalElapsed += safeDt;

    while (this.active && this.beatIndex < this.beats.length) {
      const current = this.beats[this.beatIndex]!;
      if (this.beatElapsed < current.durationSec) break;

      this.beatElapsed -= current.durationSec;
      this.beatIndex += 1;
      if (this.beatIndex >= this.beats.length) {
        this.finish(false);
        return;
      }
      const nextBeat = this.beats[this.beatIndex]!;
      this.callbacks?.onBeatStart?.(nextBeat, this.beatIndex, this.beats.length);
      if (nextBeat.soundCue) {
        this.callbacks?.onSoundCue?.(nextBeat.soundCue);
      }
    }

    if (!this.active) return;
    const beat = this.beats[this.beatIndex]!;
    const localProgress = THREE.MathUtils.clamp(this.beatElapsed / Math.max(0.05, beat.durationSec), 0, 1);

    // Smoothly move camera toward active beat offset
    setFromAnchor(this.anchor, this.right, this.forward, ...beat.camOffset, _camTarget);
    setFromAnchor(this.anchor, this.right, this.forward, ...beat.lookOffset, _lookTarget);
    _smoothedCamPos.x = THREE.MathUtils.damp(_smoothedCamPos.x, _camTarget.x, 3.8, safeDt);
    _smoothedCamPos.y = THREE.MathUtils.damp(_smoothedCamPos.y, _camTarget.y, 3.8, safeDt);
    _smoothedCamPos.z = THREE.MathUtils.damp(_smoothedCamPos.z, _camTarget.z, 3.8, safeDt);
    _smoothedLookAt.x = THREE.MathUtils.damp(_smoothedLookAt.x, _lookTarget.x, 4.4, safeDt);
    _smoothedLookAt.y = THREE.MathUtils.damp(_smoothedLookAt.y, _lookTarget.y, 4.4, safeDt);
    _smoothedLookAt.z = THREE.MathUtils.damp(_smoothedLookAt.z, _lookTarget.z, 4.4, safeDt);
    this.callbacks?.onCameraUpdate?.(_smoothedCamPos, _smoothedLookAt, false);

    // Boy update
    setFromAnchor(this.anchor, this.right, this.forward, ...beat.boyOffset, _workPos);
    const boyYaw = this.anchorYaw + beat.boyYawOffset;
    _workDir.set(Math.sin(boyYaw), 0, Math.cos(boyYaw)).normalize();
    this.callbacks?.onBoyUpdate?.(_workPos, _workDir, beat.boyMood, beat.boyMoveSpeed ?? 0);

    // Fern update
    const { fern, baron, cage } = this.actors;
    fern.group.visible = beat.fern.visible ?? true;
    fern.setPose(beat.fern.pose);
    setFromAnchor(
      this.anchor,
      this.right,
      this.forward,
      beat.fern.offsetRight,
      beat.fern.offsetUp,
      beat.fern.offsetForward,
      _workPos,
    );
    fern.group.position.x = THREE.MathUtils.damp(fern.group.position.x, _workPos.x, 7, safeDt);
    fern.group.position.y = THREE.MathUtils.damp(fern.group.position.y, _workPos.y, 9, safeDt);
    fern.group.position.z = THREE.MathUtils.damp(fern.group.position.z, _workPos.z, 7, safeDt);
    fern.group.rotation.y = this.anchorYaw + beat.fern.yawOffset;
    fern.update(safeDt);

    // Rail Baron update
    baron.group.visible = beat.baron.visible ?? true;
    baron.setPose(beat.baron.pose);
    setFromAnchor(
      this.anchor,
      this.right,
      this.forward,
      beat.baron.offsetRight,
      beat.baron.offsetUp,
      beat.baron.offsetForward,
      _workPos,
    );
    baron.group.position.x = THREE.MathUtils.damp(baron.group.position.x, _workPos.x, 5.5, safeDt);
    baron.group.position.y = THREE.MathUtils.damp(baron.group.position.y, _workPos.y, 7, safeDt);
    baron.group.position.z = THREE.MathUtils.damp(baron.group.position.z, _workPos.z, 5.5, safeDt);
    baron.group.rotation.y = this.anchorYaw + beat.baron.yawOffset;
    baron.update(safeDt);

    // Prison Cage update (anchored where Fern was trapped)
    cage.group.visible = beat.cageVisible;
    if (beat.cageVisible) {
      const dropY = beat.cageDropAnim ? Math.max(0, 1 - THREE.MathUtils.smoothstep(localProgress, 0.08, 0.42)) * 4.2 : 0;
      const cageRight = this.kind === 'intro' ? 0.85 : 0.2;
      const cageForward = this.kind === 'intro' ? 4.8 : 2.15;
      setFromAnchor(this.anchor, this.right, this.forward, cageRight, dropY, cageForward, _workPos);
      cage.group.position.copy(_workPos);
      cage.group.rotation.y = this.anchorYaw + Math.PI;
      this.cageOpenFraction = THREE.MathUtils.damp(this.cageOpenFraction, beat.cageOpenTarget, 6.5, safeDt);
      cage.setOpenFraction(this.cageOpenFraction);

      this.updateFlyingKeys(beat.flyingKeysMode ?? 'hidden', localProgress);
    }
  }

  private updateFlyingKeys(mode: NonNullable<CutsceneBeat['flyingKeysMode']>, t: number): void {
    const { cage } = this.actors;
    const count = cage.flyingKeys.length;
    if (mode === 'hidden') {
      cage.setSocketsUnlockedCount(0);
      for (const k of cage.flyingKeys) k.visible = false;
      return;
    }

    if (mode === 'baronHand') {
      cage.setSocketsUnlockedCount(0);
      for (let i = 0; i < count; i++) {
        const key = cage.flyingKeys[i]!;
        key.visible = true;
        const orbit = this.totalElapsed * 2.4 + (i / Math.max(1, count)) * Math.PI * 2;
        key.position.set(Math.cos(orbit) * 0.9 - 1.5, 1.65 + Math.sin(orbit * 2) * 0.14, Math.sin(orbit) * 0.9 - 1.0);
        key.rotation.y = orbit;
      }
      return;
    }

    if (mode === 'flyToLocks') {
      const unlocked = Math.floor(THREE.MathUtils.clamp(t * 1.15, 0, 1) * count);
      cage.setSocketsUnlockedCount(unlocked);
      for (let i = 0; i < count; i++) {
        const key = cage.flyingKeys[i]!;
        const socket = cage.lockSockets[i]!;
        const startDelay = i * 0.1;
        const kProgress = THREE.MathUtils.clamp((t - startDelay) / 0.65, 0, 1);
        key.visible = kProgress < 0.98;
        _keyStart.set((i - (count - 1) * 0.5) * 0.45, 0.7, -2.5);
        _keyEnd.copy(socket.position);
        key.position.lerpVectors(_keyStart, _keyEnd, THREE.MathUtils.smoothstep(kProgress, 0, 1));
        key.position.y += Math.sin(kProgress * Math.PI) * 0.85;
        key.rotation.y = this.totalElapsed * 5 + i;
      }
      return;
    }

    // locked -> all sockets glowing green, flying keys seated/consumed
    cage.setSocketsUnlockedCount(count);
    for (const k of cage.flyingKeys) k.visible = false;
  }

  private applyBeatInstant(beat: CutsceneBeat): void {
    const { fern, baron, cage } = this.actors;
    fern.group.visible = beat.fern.visible ?? true;
    fern.setPose(beat.fern.pose);
    setFromAnchor(
      this.anchor,
      this.right,
      this.forward,
      beat.fern.offsetRight,
      beat.fern.offsetUp,
      beat.fern.offsetForward,
      fern.group.position,
    );
    fern.group.rotation.y = this.anchorYaw + beat.fern.yawOffset;

    baron.group.visible = beat.baron.visible ?? true;
    baron.setPose(beat.baron.pose);
    setFromAnchor(
      this.anchor,
      this.right,
      this.forward,
      beat.baron.offsetRight,
      beat.baron.offsetUp,
      beat.baron.offsetForward,
      baron.group.position,
    );
    baron.group.rotation.y = this.anchorYaw + beat.baron.yawOffset;

    cage.group.visible = beat.cageVisible;
    cage.setOpenFraction(beat.cageOpenTarget);
    this.updateFlyingKeys(beat.flyingKeysMode ?? 'hidden', 0);
  }

  private ensureActorsInScene(): void {
    if (this.attachedToScene) return;
    const { scene, fern, baron, cage } = this.actors;
    scene.add(fern.group, baron.group, cage.group);
    this.attachedToScene = true;
  }

  private detachActorsFromScene(): void {
    if (!this.attachedToScene) return;
    const { fern, baron, cage } = this.actors;
    fern.group.removeFromParent();
    baron.group.removeFromParent();
    cage.group.removeFromParent();
    this.attachedToScene = false;
  }

  private finish(skipped: boolean): void {
    const cb = this.callbacks;
    const kind = this.kind;
    const level = this.level;
    this.active = false;
    this.beats = [];
    this.callbacks = null;
    this.detachActorsFromScene();
    cb?.onComplete({ kind, skipped, level });
  }

  public dispose(): void {
    this.active = false;
    this.beats = [];
    this.callbacks = null;
    this.detachActorsFromScene();
  }
}

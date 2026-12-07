/**
 * Procedural Web Audio synthesizer for MINE-COASTER: REDSTONE RAILS.
 * Zero external audio assets; safe in headless/SSR environments.
 *
 * R5 upgrades:
 * - Distance-locked double-axle steel rail-joint clacks ("ka-chunk" every 10.5 m)
 * - Distance-locked 4-beat locomotive steam chuff cadence (synced to crank stroke)
 * - Continuous curve wheel-flange squeal whisper
 * - Continuous biome-adaptive ambient sound bed (Meadow, Forest, Canyon,
 *   Crystal Cavern, Frozen, Foundry, plus Water Flume rapids & Tunnel resonance)
 */

export interface RollAudioContext {
  active?: boolean;
  distanceDelta?: number;
  turnRate?: number;
  biome?: string;
  boosting?: boolean;
  slopeY?: number;
}

export interface AudioDiagnostics {
  unlocked: boolean;
  muted: boolean;
  ambientBiome: string;
  jointCount: number;
  chuffCount: number;
}

const RAIL_JOINT_METERS = 10.5;
const CHUFF_STROKE_METERS = 1.55;

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous wheel-on-rail / hydro-glide bed
  private rollSource: AudioBufferSourceNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private rollGain: GainNode | null = null;

  // Continuous curve wheel-flange whisper
  private flangeSource: AudioBufferSourceNode | null = null;
  private flangeFilter: BiquadFilterNode | null = null;
  private flangeGain: GainNode | null = null;

  // Continuous biome-adaptive ambient bed (filtered noise + subtle harmonic drone)
  private ambientNoiseSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientNoiseGain: GainNode | null = null;
  private ambientOsc: OscillatorNode | null = null;
  private ambientOscGain: GainNode | null = null;

  // Distance-locked mechanical & steam accumulators
  private jointDistAccum = 0;
  private chuffDistAccum = 0;
  private chuffBeat = 0;
  private jointCount = 0;
  private chuffCount = 0;
  private ambientBiomeKey = 'home';

  // Legacy fallback timer if distanceDelta is omitted
  private clackTimer = 0;
  private muted = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.45;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
        this.initRollLoop();
        this.initFlangeLoop();
        this.initAmbientLoop();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.03);
    }
    if (muted) {
      this.silenceContinuousBeds();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public getDiagnostics(): AudioDiagnostics {
    return {
      unlocked: Boolean(this.ctx),
      muted: this.muted,
      ambientBiome: this.ambientBiomeKey,
      jointCount: this.jointCount,
      chuffCount: this.chuffCount,
    };
  }

  public resetRideAccumulators(): void {
    this.jointDistAccum = 0;
    this.chuffDistAccum = 0;
    this.chuffBeat = 0;
    this.clackTimer = 0;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Warm pink-tinted noise so ambient wind & steam chuffs feel organic rather than harsh
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.36) * 0.8));
    }
    return buffer;
  }

  private initRollLoop(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.rollSource) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 180;
      filter.Q.value = 1.1;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start();

      this.rollSource = src;
      this.rollFilter = filter;
      this.rollGain = gain;
    } catch {
      // Ignore audio initialization failures
    }
  }

  private initFlangeLoop(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.flangeSource) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2550;
      filter.Q.value = 5.4;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start();

      this.flangeSource = src;
      this.flangeFilter = filter;
      this.flangeGain = gain;
    } catch {
      // Ignore audio initialization failures
    }
  }

  private initAmbientLoop(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.ambientNoiseSource) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 0.7;

      const nGain = this.ctx.createGain();
      nGain.gain.value = 0;

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      src.start();

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 110;

      const oGain = this.ctx.createGain();
      oGain.gain.value = 0;

      osc.connect(oGain);
      oGain.connect(this.masterGain);
      osc.start();

      this.ambientNoiseSource = src;
      this.ambientFilter = filter;
      this.ambientNoiseGain = nGain;
      this.ambientOsc = osc;
      this.ambientOscGain = oGain;
    } catch {
      // Ignore audio initialization failures
    }
  }

  private silenceContinuousBeds(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      this.rollGain?.gain.setTargetAtTime(0, now, 0.04);
      this.flangeGain?.gain.setTargetAtTime(0, now, 0.04);
      this.ambientNoiseGain?.gain.setTargetAtTime(0, now, 0.06);
      this.ambientOscGain?.gain.setTargetAtTime(0, now, 0.06);
    } catch {
      // ignore
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // ignore
    }
  }

  private playNoise(duration: number, filterFreq: number, q: number, volume: number, delay = 0): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterFreq, now);
      filter.Q.value = q;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now);
      src.stop(now + duration + 0.02);
    } catch {
      // ignore
    }
  }

  private playRailJointClack(speedNorm: number, inTunnel: boolean): void {
    const vol = (0.042 + speedNorm * 0.046) * (inTunnel ? 1.2 : 1);
    const f1 = inTunnel ? 152 : 134;
    const f2 = inTunnel ? 128 : 112;
    // Double-axle "ka-chunk" spacing scales subtly with speed
    const axleGap = 0.045 + (1 - speedNorm) * 0.028;
    this.playTone(f1, 74, 0.038, 'triangle', vol, 0);
    this.playNoise(0.032, inTunnel ? 360 : 280, 1.35, vol * 0.72, 0);
    this.playTone(f2, 60, 0.044, 'triangle', vol * 0.88, axleGap);
    this.playNoise(0.036, inTunnel ? 310 : 240, 1.25, vol * 0.65, axleGap);
  }

  private playSteamChuff(
    speedNorm: number,
    isAccentBeat: boolean,
    boosting: boolean,
    uphill: boolean,
    inTunnel: boolean,
  ): void {
    const loadScale = (isAccentBeat ? 1.24 : 0.88) * (boosting ? 1.22 : 1) * (uphill ? 1.15 : 1);
    const baseVol = Math.min(0.085, (0.028 + speedNorm * 0.024) * loadScale * (inTunnel ? 1.12 : 1));
    const centerFreq = (isAccentBeat ? 360 : 440) + (boosting ? 110 : 0);
    this.playNoise(0.068, centerFreq, 0.92, baseVol, 0);
    this.playTone(isAccentBeat ? 92 : 104, 48, 0.055, 'sine', baseVol * 0.52, 0);
  }

  private updateAmbientBed(
    biome: string,
    inTunnel: boolean,
    inWater: boolean,
    active: boolean,
  ): void {
    const key =
      !active && biome === 'paused'
        ? 'paused'
        : inWater
          ? 'water'
          : inTunnel
            ? 'tunnel'
            : biome || 'meadow';
    this.ambientBiomeKey = key;

    if (
      !this.ctx ||
      !this.ambientFilter ||
      !this.ambientNoiseGain ||
      !this.ambientOsc ||
      !this.ambientOscGain ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (this.muted || key === 'paused') {
      this.ambientNoiseGain.gain.setTargetAtTime(0, now, 0.12);
      this.ambientOscGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    let filterFreq: number;
    let filterQ: number;
    let noiseGain: number;
    let oscFreq = 110;
    let oscGain: number;

    switch (key) {
      case 'home':
        filterFreq = 390;
        filterQ = 0.65;
        noiseGain = 0.011;
        oscGain = 0;
        break;
      case 'water':
        filterFreq = 880;
        filterQ = 0.72;
        noiseGain = 0.044;
        oscGain = 0;
        break;
      case 'tunnel':
        filterFreq = 165;
        filterQ = 2.6;
        noiseGain = 0.036;
        oscFreq = 68;
        oscGain = 0.011;
        break;
      case 'forest':
        filterFreq = 360;
        filterQ = 0.75;
        noiseGain = 0.020;
        oscGain = 0;
        break;
      case 'canyon':
        filterFreq = 560;
        filterQ = 1.2;
        noiseGain = 0.026;
        oscFreq = 110;
        oscGain = 0.006;
        break;
      case 'crystal-cavern':
        filterFreq = 1150;
        filterQ = 2.1;
        noiseGain = 0.022;
        oscFreq = 293.66;
        oscGain = 0.008;
        break;
      case 'frozen':
        filterFreq = 1480;
        filterQ = 3.0;
        noiseGain = 0.025;
        oscFreq = 392;
        oscGain = 0.005;
        break;
      case 'foundry':
        filterFreq = 115;
        filterQ = 1.4;
        noiseGain = 0.038;
        oscFreq = 58;
        oscGain = 0.014;
        break;
      default: // meadow / launch
        filterFreq = 430;
        filterQ = 0.65;
        noiseGain = 0.019;
        oscGain = 0;
        break;
    }

    try {
      this.ambientFilter.frequency.setTargetAtTime(filterFreq, now, 0.35);
      this.ambientFilter.Q.setTargetAtTime(filterQ, now, 0.35);
      this.ambientNoiseGain.gain.setTargetAtTime(noiseGain, now, 0.35);
      this.ambientOsc.frequency.setTargetAtTime(oscFreq, now, 0.45);
      this.ambientOscGain.gain.setTargetAtTime(oscGain, now, 0.45);
    } catch {
      // ignore
    }
  }

  public playGoldPickup(combo: number): void {
    const semitoneBoost = Math.min(12, Math.floor(combo / 2));
    const base = 784 * Math.pow(2, semitoneBoost / 12);
    this.playTone(base, base * 1.25, 0.11, 'triangle', 0.22);
    this.playTone(base * 1.5, base * 1.5, 0.09, 'sine', 0.12, 0.03);
  }

  public playDiamondPickup(): void {
    const notes = [880, 1108.73, 1318.51, 1760];
    for (let i = 0; i < notes.length; i++) {
      this.playTone(notes[i]!, notes[i]! * 1.03, 0.18, 'sine', 0.18, i * 0.038);
    }
  }

  public playShardPickup(): void {
    this.playTone(659.25, 987.77, 0.2, 'triangle', 0.22);
    this.playTone(987.77, 1318.51, 0.22, 'sine', 0.16, 0.05);
  }

  public playTreasurePickup(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    for (let i = 0; i < chord.length; i++) {
      this.playTone(chord[i]!, chord[i]!, 0.26, 'triangle', 0.2, i * 0.045);
    }
  }

  public playComboMilestone(): void {
    this.playTone(587.33, 880, 0.16, 'sine', 0.16);
    this.playTone(880, 1174.66, 0.2, 'triangle', 0.15, 0.06);
  }

  public playBoost(): void {
    this.playTone(180, 520, 0.32, 'sawtooth', 0.14);
    this.playNoise(0.34, 900, 1.4, 0.18);
  }

  public playJump(): void {
    this.playTone(230, 520, 0.14, 'sine', 0.2);
  }

  public playLand(): void {
    this.playTone(135, 62, 0.12, 'triangle', 0.22);
    this.playNoise(0.08, 300, 1.0, 0.12);
  }

  public playDuck(): void {
    this.playNoise(0.16, 620, 1.6, 0.14);
    this.playTone(320, 170, 0.12, 'sine', 0.1);
  }

  public playObstacleHit(): void {
    this.playTone(140, 46, 0.24, 'sawtooth', 0.28);
    this.playNoise(0.24, 280, 0.9, 0.26);
  }

  public playNearMiss(): void {
    this.playNoise(0.14, 1250, 2.2, 0.14);
    this.playTone(720, 480, 0.11, 'sine', 0.09);
  }

  public playTunnelTransition(entering: boolean): void {
    if (entering) {
      this.playTone(260, 160, 0.28, 'sine', 0.11);
    } else {
      this.playTone(220, 390, 0.25, 'sine', 0.1);
    }
  }

  public playWaterSplash(heavy = false): void {
    this.playNoise(heavy ? 0.42 : 0.22, heavy ? 860 : 1240, 1.1, heavy ? 0.28 : 0.14);
    this.playTone(heavy ? 180 : 280, heavy ? 95 : 150, heavy ? 0.22 : 0.12, 'sine', heavy ? 0.18 : 0.09);
  }

  public playBuildConfirm(): void {
    this.playTone(440, 660, 0.12, 'triangle', 0.2);
    this.playTone(660, 880, 0.16, 'sine', 0.16, 0.05);
  }

  public playFarmHarvest(): void {
    const notes = [523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) {
      this.playTone(notes[i]!, notes[i]! * 1.04, 0.14, 'triangle', 0.16, i * 0.04);
    }
  }

  public playPauseToggle(): void {
    this.playTone(420, 560, 0.09, 'sine', 0.12);
  }

  public playError(): void {
    this.playTone(220, 150, 0.14, 'sawtooth', 0.14);
  }

  public playTelegraphTick(action: 'JUMP' | 'DUCK' | 'STEER'): void {
    if (action === 'JUMP') {
      this.playTone(880, 1140, 0.075, 'triangle', 0.11);
    } else if (action === 'DUCK') {
      this.playTone(330, 220, 0.085, 'sine', 0.12);
    } else {
      this.playTone(523.25, 622.25, 0.08, 'triangle', 0.11);
    }
  }

  public playHazardClear(action: 'JUMP' | 'DUCK' | 'STEER'): void {
    const base = action === 'JUMP' ? 740 : action === 'DUCK' ? 493.88 : 587.33;
    this.playTone(base, base * 1.18, 0.09, 'sine', 0.095);
    this.playTone(base * 1.25, base * 1.45, 0.1, 'triangle', 0.07, 0.035);
  }

  public playStoryKeyPickup(): void {
    const notes = [659.25, 880, 1174.66, 1567.98];
    for (let i = 0; i < notes.length; i++) {
      this.playTone(notes[i]!, notes[i]! * 1.02, 0.2, 'triangle', 0.22, i * 0.045);
    }
  }

  public playLevelComplete(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    for (let i = 0; i < chord.length; i++) {
      this.playTone(chord[i]!, chord[i]!, 0.34, 'triangle', 0.22, i * 0.06);
    }
  }

  public playCountdownBeep(isGo: boolean): void {
    if (isGo) {
      this.playTone(880, 1174.66, 0.22, 'triangle', 0.22);
    } else {
      this.playTone(440, 440, 0.11, 'sine', 0.16);
    }
  }

  public playFernGiggle(): void {
    const notes = [784, 987.77, 1174.66];
    for (let i = 0; i < notes.length; i++) {
      this.playTone(notes[i]!, notes[i]! * 1.06, 0.11, 'sine', 0.15, i * 0.065);
    }
  }

  public playBaronGrumble(): void {
    this.playTone(135, 88, 0.24, 'sawtooth', 0.14);
    this.playTone(108, 76, 0.28, 'triangle', 0.16, 0.16);
  }

  public playCageDrop(): void {
    this.playTone(190, 58, 0.22, 'triangle', 0.24);
    this.playNoise(0.24, 380, 1.1, 0.2);
  }

  public playCageUnlock(): void {
    const chord = [587.33, 739.99, 880, 1174.66];
    for (let i = 0; i < chord.length; i++) {
      this.playTone(chord[i]!, chord[i]! * 1.02, 0.18, 'triangle', 0.18, i * 0.05);
    }
  }

  public updateRoll(
    dt: number,
    speedNorm: number,
    inTunnel: boolean,
    airborne: boolean,
    inWater = false,
    context?: RollAudioContext,
  ): void {
    const rideActive = (context?.active ?? true) && speedNorm > 0.05 && !this.muted;
    const biome = context?.biome ?? (rideActive ? 'meadow' : 'paused');
    this.updateAmbientBed(biome, inTunnel, inWater, context?.active ?? speedNorm > 0.05);

    const distDelta = context?.distanceDelta;
    if (rideActive && distDelta !== undefined && distDelta > 0) {
      // Guard against large warp jumps spamming cues
      if (!airborne && !inWater) {
        const clampedJointDelta = distDelta > 12 ? distDelta % RAIL_JOINT_METERS : distDelta;
        this.jointDistAccum += clampedJointDelta;
        if (this.jointDistAccum >= RAIL_JOINT_METERS) {
          this.jointDistAccum -= RAIL_JOINT_METERS;
          this.jointCount++;
          this.playRailJointClack(speedNorm, inTunnel);
        }
      }

      if (!inWater) {
        const clampedChuffDelta = distDelta > 6 ? distDelta % CHUFF_STROKE_METERS : distDelta;
        this.chuffDistAccum += clampedChuffDelta;
        if (this.chuffDistAccum >= CHUFF_STROKE_METERS) {
          this.chuffDistAccum -= CHUFF_STROKE_METERS;
          const isAccent = this.chuffBeat === 0;
          this.chuffBeat = (this.chuffBeat + 1) % 4;
          this.chuffCount++;
          this.playSteamChuff(
            speedNorm,
            isAccent,
            Boolean(context?.boosting),
            (context?.slopeY ?? 0) > 0.08,
            inTunnel,
          );
        }
      }
    }

    if (!this.ctx || !this.rollGain || !this.rollFilter || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const active = rideActive && !airborne;
    const targetGain = active
      ? (0.042 + speedNorm * 0.082) * (inTunnel ? 1.25 : 1) * (inWater ? 1.38 : 1)
      : 0;
    const targetFreq = (inWater ? 620 : inTunnel ? 240 : 175) + speedNorm * (inWater ? 480 : 290);
    this.rollGain.gain.setTargetAtTime(targetGain, now, 0.06);
    this.rollFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);

    // Curve flange squeal whisper
    if (this.flangeGain && this.flangeFilter) {
      const turnAbs = Math.abs(context?.turnRate ?? 0);
      const squealOn = active && !inWater && turnAbs > 0.32 && speedNorm > 0.25;
      const flangeVol = squealOn ? Math.min(0.032, (turnAbs - 0.32) * 0.036 * speedNorm) : 0;
      const flangeFreq = 2350 + speedNorm * 650;
      this.flangeGain.gain.setTargetAtTime(flangeVol, now, 0.08);
      this.flangeFilter.frequency.setTargetAtTime(flangeFreq, now, 0.1);
    }

    // Legacy fallback if distanceDelta wasn't supplied
    if (distDelta === undefined) {
      if (active && !inWater) {
        this.clackTimer -= dt * (0.6 + speedNorm * 1.6);
        if (this.clackTimer <= 0) {
          this.clackTimer = 0.28;
          this.playTone(inTunnel ? 125 : 108, 72, 0.035, 'triangle', 0.045 * speedNorm);
        }
      } else if (active && inWater) {
        this.clackTimer -= dt * (0.8 + speedNorm * 1.2);
        if (this.clackTimer <= 0) {
          this.clackTimer = 0.36;
          this.playNoise(0.12, 1150, 1.3, 0.055 * speedNorm);
        }
      } else {
        this.clackTimer = 0.1;
      }
    } else if (active && inWater) {
      this.clackTimer -= dt * (0.8 + speedNorm * 1.2);
      if (this.clackTimer <= 0) {
        this.clackTimer = 0.34;
        this.playNoise(0.12, 1150, 1.3, 0.052 * speedNorm);
      }
    }
  }

  public dispose(): void {
    const stopNode = (node: AudioBufferSourceNode | OscillatorNode | null) => {
      try {
        node?.stop();
      } catch {
        // ignore
      }
    };
    stopNode(this.rollSource);
    stopNode(this.flangeSource);
    stopNode(this.ambientNoiseSource);
    stopNode(this.ambientOsc);
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.rollSource = null;
    this.rollFilter = null;
    this.rollGain = null;
    this.flangeSource = null;
    this.flangeFilter = null;
    this.flangeGain = null;
    this.ambientNoiseSource = null;
    this.ambientFilter = null;
    this.ambientNoiseGain = null;
    this.ambientOsc = null;
    this.ambientOscGain = null;
  }
}

import * as Phaser from 'phaser';
import {
  calculateScore,
  createRun,
  HAZARDS,
  TRACK_LENGTH,
  type RunInput,
  type RunState,
  stepRun,
} from '../../shared/simulation';
import { PALETTE, colorToHex } from '../rendering/Palette';
import { Particles } from '../rendering/Particles';
import { CharacterRenderer, type MinerState } from '../rendering/Character';
import { CartRenderer } from '../rendering/Cart';
import { TrackRenderer } from '../rendering/Track';
import { EnvironmentRenderer } from '../rendering/Environment';

const FIXED_STEP = 1 / 60;

export class CanyonRun extends Phaser.Scene {
  private world!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Text;
  private message!: Phaser.GameObjects.Text;
  private controls!: Phaser.GameObjects.Text;
  private state: RunState = createRun();
  private accumulator = 0;
  private jumpQueued = false;
  private mineQueued = false;
  private mineUntil = 0;
  private touchSteer = 0;
  private keys: Record<string, Phaser.Input.Keyboard.Key> | undefined;
  private touchLabels: Phaser.GameObjects.Text[] = [];

  // Renderers
  private environment!: EnvironmentRenderer;
  private track!: TrackRenderer;
  private cart!: CartRenderer;
  private character!: CharacterRenderer;
  private particles!: Particles;

  // Visual state
  private shakeDecay = 0;
  private shakeX = 0;
  private shakeY = 0;
  private distanceTravelled = 0;
  private hudDistance = 0;
  private previousLane = 0;
  private crashFlash = 0;
  private boostGlow = 0;

  constructor(config?: Phaser.Types.Scenes.SettingsConfig | string) {
    super(config ?? 'Game');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(PALETTE.deepNavy);

    this.world = this.add.graphics();
    this.world.setDepth(0);

    this.overlay = this.add.graphics();
    this.overlay.setDepth(100);

    this.environment = new EnvironmentRenderer(this);
    this.track = new TrackRenderer(this);
    this.cart = new CartRenderer(this);
    this.character = new CharacterRenderer(this);
    this.particles = new Particles(this);

    this.hud = this.add
      .text(22, 18, '', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '18px',
        color: colorToHex(PALETTE.text),
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 4,
        align: 'left',
      })
      .setScrollFactor(0)
      .setDepth(110);

    this.message = this.add
      .text(0, 0, '', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '34px',
        color: '#fff0bd',
        align: 'center',
        stroke: '#18242d',
        strokeThickness: 7,
        wordWrap: { width: 680 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(115);

    this.controls = this.add
      .text(0, 0, '', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '14px',
        color: colorToHex(PALETTE.textMuted),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(110);

    this.touchLabels = ['◀', '▶', 'JUMP', 'MINE'].map((label) =>
      this.add
        .text(0, 0, label, {
          fontFamily: 'Arial Black, Arial, sans-serif',
          fontSize: '13px',
          color: colorToHex(PALETTE.text),
          align: 'center',
          stroke: colorToHex(PALETTE.deepNavy),
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(105)
        .setVisible(false),
    );

    this.keys = this.input.keyboard?.addKeys('LEFT,RIGHT,A,D,DOWN,S,E') as Record<string, Phaser.Input.Keyboard.Key> | undefined;
    this.installControls();
    this.scale.on('resize', this.layout, this);
    this.layout();

    // Start playing immediately; MainMenu is the entry point.
    this.startRun();
  }

  private installControls(): void {
    this.input.keyboard?.on('keydown-SPACE', () => this.jumpQueued = true);
    this.input.keyboard?.on('keydown-ENTER', () => this.startRun());
    this.input.keyboard?.on('keydown-R', () => this.startRun());
    this.input.keyboard?.on('keydown-E', () => {
      this.mineQueued = true;
      this.mineUntil = performance.now() + 450;
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.y > this.scale.height * 0.69) {
        this.applyTouchControl(pointer.x);
      } else if (pointer.x > this.scale.width * 0.78) {
        this.mineQueued = true;
      } else {
        this.jumpQueued = true;
      }
    });
    this.input.on('pointerup', () => {
      this.touchSteer = 0;
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown || pointer.y <= this.scale.height * 0.69) return;
      this.applyTouchControl(pointer.x);
    });
  }

  private applyTouchControl(x: number): void {
    const quarter = Math.min(3, Math.floor((x / this.scale.width) * 4));
    this.touchSteer = quarter === 0 ? -1 : quarter === 1 ? 1 : 0;
    if (quarter === 2) this.jumpQueued = true;
    if (quarter === 3) {
      this.mineQueued = true;
      this.mineUntil = performance.now() + 450;
    }
  }

  private startRun(): void {
    this.state = createRun();
    this.accumulator = 0;
    this.distanceTravelled = 0;
    this.hudDistance = 0;
    this.message.setText('');
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakeDecay = 0;
    this.crashFlash = 0;
    this.boostGlow = 0;
    this.character.setState('riding');
  }

  private crash(): void {
    this.crashFlash = 1;
    this.shakeX = 12;
    this.shakeY = 8;
    this.shakeDecay = 0.92;
    this.character.setState('damage');
    this.particles.spawn(
      this.scale.width / 2 + this.state.lane * this.scale.width * 0.105,
      this.scale.height * 0.84,
      'impact',
      14,
    );
    this.time.delayedCall(700, () => {
      this.scene.start('GameOver', {
        status: 'crashed',
        distance: Math.floor(this.state.distance),
        emeralds: this.state.emeralds,
        score: 0,
      });
    });
  }

  private finish(): void {
    this.character.setState('victory');
    this.particles.spawn(
      this.scale.width / 2 + this.state.lane * this.scale.width * 0.105,
      this.scale.height * 0.84 - 20,
      'emerald',
      20,
    );
    const score = calculateScore(this.state);
    this.time.delayedCall(700, () => {
      this.scene.start('Victory', {
        status: 'finished',
        distance: Math.floor(this.state.distance),
        emeralds: this.state.emeralds,
        score,
      });
    });
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.1);

    this.environment.update(dt, this.state.speed);
    this.cart.setSpeed(this.state.speed, dt);
    this.character.update(dt);
    this.particles.update(dt);

    if (this.shakeDecay > 0) {
      this.shakeX = (Math.random() - 0.5) * this.shakeDecay * this.shakeX;
      this.shakeY = (Math.random() - 0.5) * this.shakeDecay * this.shakeY;
      this.shakeDecay *= 0.88;
      if (this.shakeDecay < 0.02) {
        this.shakeDecay = 0;
        this.shakeX = 0;
        this.shakeY = 0;
      }
    }

    if (this.crashFlash > 0) {
      this.crashFlash = Math.max(0, this.crashFlash - dt * 3);
    }

    if (this.state.speed > 180) {
      this.boostGlow = Math.min(1, this.boostGlow + dt * 2);
    } else {
      this.boostGlow = Math.max(0, this.boostGlow - dt);
    }

    if (this.state.status === 'running') {
      this.accumulator += dt;
      const keys = this.keys;
      while (this.accumulator >= FIXED_STEP) {
        const input: RunInput = {
          steer:
            this.touchSteer < 0 || keys?.LEFT?.isDown || keys?.A?.isDown
              ? -1
              : this.touchSteer > 0 || keys?.RIGHT?.isDown || keys?.D?.isDown
                ? 1
                : 0,
          brake: Boolean(keys?.DOWN?.isDown || keys?.S?.isDown),
          jump: this.jumpQueued,
          mine: this.mineQueued || performance.now() < this.mineUntil || Boolean(keys?.E?.isDown),
        };
        const prevState = this.state;
        this.state = stepRun(this.state, input, FIXED_STEP);
        this.jumpQueued = false;
        this.mineQueued = false;
        this.accumulator -= FIXED_STEP;

        if (this.state.status === 'running') {
          if (input.mine) this.character.setState('mining');
          else if (input.jump || this.state.jumpHeight > 0) this.character.setState('jumping');
          else if (Math.abs(input.steer) > 0.1) this.character.setState('riding');
          else this.character.setState('riding');

          if (Math.random() < 0.3) {
            this.particles.spawn(
              this.scale.width / 2 + this.state.lane * this.scale.width * 0.105 + (Math.random() - 0.5) * 20,
              this.scale.height * 0.84,
              'dust',
              1,
            );
          }

          for (let i = 0; i < HAZARDS.length; i += 1) {
            const h = HAZARDS[i];
            if (!h || prevState.cleared.includes(i) || this.state.cleared.includes(i)) continue;
            if (hazardAhead(prevState.distance, this.state.distance, h.at)) {
              this.particles.spawn(
                this.scale.width / 2 + h.lane * this.scale.width * 0.095,
                this.scale.height * 0.39 + ((1 - (h.at - this.state.distance) / 210) * (this.scale.height * 0.84 - this.scale.height * 0.39)),
                'emerald',
                2,
              );
            }
          }
        }

        if (this.state.status !== 'running') {
          if (this.state.status === 'crashed') this.crash();
          else if (this.state.status === 'finished') this.finish();
          break;
        }
      }

      this.distanceTravelled += this.state.speed * dt;
    }

    this.drawWorld();
    this.updateHud();
  }

  private drawWorld(): void {
    const g = this.world;
    const width = this.scale.width;
    const height = this.scale.height;
    const center = width / 2;
    const horizon = height * 0.39;
    const bottom = height * 0.84;
    const progress = this.state.distance % 90;

    g.clear();

    if (this.crashFlash > 0) {
      g.fillStyle(0xdc2626, this.crashFlash * 0.5);
      g.fillRect(0, 0, width, height);
    }

    g.fillGradientStyle(0x243b4a, 0x243b4a, 0x101b26, 0x101b26, 1);
    g.fillRect(0, horizon, width, height - horizon);

    const powered = Math.floor(this.state.distance / 300) % 2 === 0;
    this.track.draw(width, center, horizon, bottom, progress, powered);

    for (let i = 0; i < HAZARDS.length; i += 1) {
      const hazard = HAZARDS[i];
      if (!hazard) continue;
      const ahead = hazard.at - this.state.distance;
      if (ahead < -4 || ahead > 210) continue;
      const t = 1 - ahead / 210;
      const y = horizon + t * (bottom - horizon);
      const x = center + hazard.lane * width * 0.095 * (0.22 + t * 0.96);
      const size = 10 + t * 39;
      this.drawHazard(g, hazard, x, y, size);
    }

    const cartX = center + this.state.lane * width * 0.105;
    const cartY = bottom - this.state.jumpHeight * 0.14;
    const lean = (this.state.lane - this.previousLane) * 0.15;
    this.previousLane = this.state.lane;

    this.cart.draw(cartX, cartY, Math.min(width, height) / 600, this.state.jumpHeight, lean);
    const minerState = this.characterState();
    this.character.setState(minerState);
    this.character.draw(cartX, cartY - 28 * (Math.min(width, height) / 600), Math.min(width, height) / 700, lean);

    this.particles.draw();

    const og = this.overlay;
    og.clear();
    this.drawTouchButtons(og, width, height);
  }

  private characterState(): MinerState {
    if (this.state.jumpHeight > 0 || this.state.verticalSpeed !== 0) return 'jumping';
    if (this.mineQueued || performance.now() < this.mineUntil) return 'mining';
    return 'riding';
  }

  private drawHazard(
    g: Phaser.GameObjects.Graphics,
    hazard: (typeof HAZARDS)[number],
    x: number,
    y: number,
    size: number,
  ): void {
    if (hazard.kind === 'gap') {
      g.fillStyle(0x171823, 0.96);
      g.fillEllipse(x, y, size * 1.6, size * 0.55);
      g.lineStyle(2, 0xf38c4a, 0.8);
      g.strokeEllipse(x, y, size * 1.6, size * 0.55);
      g.fillStyle(0x0a0b0f, 0.6);
      g.fillEllipse(x, y + size * 0.25, size * 1.4, size * 0.35);
    } else if (hazard.kind === 'barrier') {
      g.fillStyle(PALETTE.crimson, 1);
      g.fillRect(x - size * 0.55, y - size * 0.55, size * 1.1, size * 0.7);
      g.fillStyle(PALETTE.crimsonGlow, 1);
      g.fillRect(x - size * 0.55, y - size * 0.55, size * 1.1, size * 0.12);
      g.lineStyle(2, 0xffffff, 0.6);
      g.strokeRect(x - size * 0.55, y - size * 0.55, size * 1.1, size * 0.7);
    } else {
      g.fillStyle(PALETTE.sandstoneDark, 1);
      g.fillTriangle(x - size * 0.65, y, x + size * 0.65, y, x, y - size * 1.1);
      g.fillStyle(PALETTE.sandstone, 0.8);
      g.fillTriangle(x - size * 0.4, y - size * 0.1, x + size * 0.25, y - size * 0.1, x, y - size * 0.8);
    }
  }

  private drawTouchButtons(g: Phaser.GameObjects.Graphics, width: number, height: number): void {
    const y = height - 43;
    if (width >= 760) {
      this.touchLabels.forEach((label) => label.setVisible(false));
      return;
    }
    for (let i = 0; i < 4; i += 1) {
      const x = (i + 0.5) * (width / 4);
      g.fillStyle(0x0c151b, 0.72);
      g.fillRoundedRect(x - width / 8 + 4, y - 25, width / 4 - 8, 50, 10);
      g.lineStyle(1, PALETTE.cyan, 0.3);
      g.strokeRoundedRect(x - width / 8 + 4, y - 25, width / 4 - 8, 50, 10);
      const label = this.touchLabels[i];
      label?.setPosition(x, y).setVisible(true);
    }
  }

  private updateHud(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const speed = Math.round(this.state.speed);
    const dist = Math.floor(this.state.distance);

    this.hudDistance += (dist - this.hudDistance) * 0.1;

    this.hud.setText(
      `DISTANCE  ${Math.floor(this.hudDistance)} / ${TRACK_LENGTH} m   ${speed} km/h   ◆ ${this.state.emeralds}`,
    );
    this.hud.setFontSize(w < 520 ? 13 : w < 760 ? 15 : 18);
    if (w < 520) {
      this.hud.setText(`◆ ${this.state.emeralds}   ${speed} km/h\n${Math.floor(this.hudDistance)} / ${TRACK_LENGTH} m`);
    }

    this.drawProgressBar(w, h, dist / TRACK_LENGTH);

    this.message.setText('');
    this.controls.setVisible(false);
    this.touchLabels.forEach((label) => label.setVisible(false));
  }

  private drawProgressBar(w: number, h: number, progress: number): void {
    const g = this.world;
    const bx = 22;
    const by = h - 26;
    const bw = w - 44;
    const bh = 6;
    g.fillStyle(0x1e2a38, 0.8);
    g.fillRoundedRect(bx, by, bw, bh, 3);
    const fill = Math.max(0, Math.min(1, progress));
    g.fillStyle(PALETTE.emerald, 1);
    g.fillRoundedRect(bx, by, bw * fill, bh, 3);
    g.fillStyle(PALETTE.emeraldGlow, 0.5);
    g.fillRoundedRect(bx + bw * fill - 3, by, 6, bh, 3);
  }

  private layout(): void {
    this.cameras.resize(this.scale.width, this.scale.height);
    this.drawWorld();
    this.updateHud();
  }
}

function hazardAhead(previous: number, current: number, hazardAt: number): boolean {
  return hazardAt > previous && hazardAt <= current;
}

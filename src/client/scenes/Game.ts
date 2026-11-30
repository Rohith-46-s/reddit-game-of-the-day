import * as Phaser from 'phaser';
import { Scene } from 'phaser';
import {
  calculateScore,
  createRun,
  HAZARDS,
  TRACK_LENGTH,
  type RunInput,
  type RunState,
  stepRun,
} from '../../shared/simulation';

const FIXED_STEP = 1 / 60;

export class Game extends Scene {
  private world!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Text;
  private message!: Phaser.GameObjects.Text;
  private controls!: Phaser.GameObjects.Text;
  private state: RunState = createRun();
  private screen: 'title' | 'playing' | 'result' = 'title';
  private accumulator = 0;
  private jumpQueued = false;
  private mineQueued = false;
  private mineUntil = 0;
  private touchSteer = 0;
  private keys: Record<string, Phaser.Input.Keyboard.Key> | undefined;
  private touchLabels: Phaser.GameObjects.Text[] = [];

  constructor() {
    super('Game');
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#101b26');
    this.world = this.add.graphics();
    this.hud = this.add.text(22, 18, '', { fontFamily: 'Arial, sans-serif', fontSize: '18px', color: '#f6f1d5', stroke: '#18242d', strokeThickness: 4 }).setScrollFactor(0).setDepth(10);
    this.message = this.add.text(0, 0, '', { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '34px', color: '#fff0bd', align: 'center', stroke: '#18242d', strokeThickness: 7, wordWrap: { width: 680 } }).setOrigin(0.5).setScrollFactor(0).setDepth(12);
    this.controls = this.add.text(0, 0, '', { fontFamily: 'Arial, sans-serif', fontSize: '14px', color: '#d2e1d7', align: 'center', stroke: '#18242d', strokeThickness: 3 }).setOrigin(0.5).setScrollFactor(0).setDepth(10);
    this.touchLabels = ['◀', '▶', 'JUMP', 'MINE'].map((label) =>
      this.add.text(0, 0, label, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '13px', color: '#f6e7c5', align: 'center', stroke: '#18242d', strokeThickness: 3 }).setOrigin(0.5).setScrollFactor(0).setDepth(11).setVisible(false),
    );
    this.keys = this.input.keyboard?.addKeys('LEFT,RIGHT,A,D,DOWN,S,E') as Record<string, Phaser.Input.Keyboard.Key> | undefined;
    this.installControls();
    this.scale.on('resize', this.layout, this);
    this.layout();
    this.drawWorld();
  }

  private installControls(): void {
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (this.screen === 'title') this.startRun();
      else if (this.screen === 'playing') this.jumpQueued = true;
      else this.startRun();
    });
    this.input.keyboard?.on('keydown-ENTER', () => this.screen === 'title' || this.screen === 'result' ? this.startRun() : undefined);
    this.input.keyboard?.on('keydown-R', () => this.startRun());
    this.input.keyboard?.on('keydown-E', () => { this.mineQueued = true; this.mineUntil = performance.now() + 450; });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.screen !== 'playing') {
        this.startRun();
        return;
      }
      if (pointer.y > this.scale.height * 0.69) {
        this.applyTouchControl(pointer.x);
      } else if (pointer.x > this.scale.width * 0.78) this.mineQueued = true;
      else this.jumpQueued = true;
    });
    this.input.on('pointerup', () => { this.touchSteer = 0; });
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
    this.screen = 'playing';
    this.message.setText('');
  }

  override update(_time: number, deltaMs: number): void {
    if (this.screen === 'playing') {
      this.accumulator += Math.min(deltaMs / 1000, 0.1);
      const keys = this.keys;
      while (this.accumulator >= FIXED_STEP) {
        const input: RunInput = {
          steer: this.touchSteer < 0 || keys?.LEFT?.isDown || keys?.A?.isDown ? -1 : this.touchSteer > 0 || keys?.RIGHT?.isDown || keys?.D?.isDown ? 1 : 0,
          brake: Boolean(keys?.DOWN?.isDown || keys?.S?.isDown),
          jump: this.jumpQueued,
          mine: this.mineQueued || performance.now() < this.mineUntil || Boolean(keys?.E?.isDown),
        };
        this.state = stepRun(this.state, input, FIXED_STEP);
        this.jumpQueued = false;
        this.mineQueued = false;
        this.accumulator -= FIXED_STEP;
        if (this.state.status !== 'running') {
          this.screen = 'result';
          break;
        }
      }
    }
    this.drawWorld();
    this.updateHud();
  }

  private drawWorld(): void {
    const graphics = this.world;
    const width = this.scale.width;
    const height = this.scale.height;
    graphics.clear();
    graphics.fillGradientStyle(0x243b4a, 0x243b4a, 0x101b26, 0x101b26, 1);
    graphics.fillRect(0, 0, width, height);
    graphics.fillStyle(0x35524d, 1);
    graphics.fillTriangle(0, height * 0.46, width * 0.32, height * 0.27, width * 0.45, height * 0.68);
    graphics.fillTriangle(width, height * 0.44, width * 0.69, height * 0.25, width * 0.56, height * 0.68);
    graphics.fillStyle(0x526b52, 1);
    graphics.fillTriangle(0, height * 0.48, width * 0.24, height * 0.35, width * 0.38, height * 0.69);
    graphics.fillTriangle(width, height * 0.5, width * 0.78, height * 0.33, width * 0.62, height * 0.69);

    const horizon = height * 0.39;
    const bottom = height * 0.84;
    const center = width / 2;
    const progress = this.state.distance % 90;
    for (let i = 0; i < 9; i += 1) {
      const t = i / 8;
      const y = horizon + t * (bottom - horizon);
      const perspective = 0.22 + t * 0.96;
      const trackWidth = width * 0.18 * perspective;
      const tieT = ((i * 12 + 12 - progress / 7.5) % 12) / 12;
      const tieY = horizon + tieT * (bottom - horizon);
      const tieScale = 0.22 + tieT * 0.96;
      graphics.fillStyle(0x87613f, 1);
      graphics.fillRoundedRect(center - width * 0.11 * tieScale, tieY, width * 0.22 * tieScale, 5 + tieScale * 4, 3);
      graphics.lineStyle(4 + perspective * 5, 0x657782, 1);
      graphics.lineBetween(center - trackWidth / 2, y, center - trackWidth / 2, y + 1);
      graphics.lineBetween(center + trackWidth / 2, y, center + trackWidth / 2, y + 1);
    }
    graphics.lineStyle(2, 0xc7b681, 0.8);
    graphics.lineBetween(center - width * 0.09, horizon, center - width * 0.24, bottom);
    graphics.lineBetween(center + width * 0.09, horizon, center + width * 0.24, bottom);

    for (let i = 0; i < HAZARDS.length; i += 1) {
      const hazard = HAZARDS[i];
      if (!hazard) continue;
      const ahead = hazard.at - this.state.distance;
      if (ahead < -4 || ahead > 210) continue;
      const t = 1 - ahead / 210;
      const y = horizon + t * (bottom - horizon);
      const x = center + hazard.lane * width * 0.095 * (0.22 + t * 0.96);
      const size = 10 + t * 39;
      if (hazard.kind === 'gap') {
        graphics.fillStyle(0x171823, 0.96);
        graphics.fillEllipse(x, y, size * 1.6, size * 0.55);
        graphics.lineStyle(2, 0xf38c4a, 0.8);
        graphics.strokeEllipse(x, y, size * 1.6, size * 0.55);
      } else if (hazard.kind === 'barrier') {
        graphics.fillStyle(0xc86045, 1);
        graphics.fillRect(x - size * 0.55, y - size * 0.55, size * 1.1, size * 0.7);
        graphics.fillStyle(0xf5c66b, 1);
        graphics.fillRect(x - size * 0.55, y - size * 0.55, size * 1.1, size * 0.12);
      } else {
        graphics.fillStyle(0x938679, 1);
        graphics.fillTriangle(x - size * 0.65, y, x + size * 0.65, y, x, y - size * 1.1);
        graphics.fillStyle(0xc2b6a0, 1);
        graphics.fillTriangle(x - size * 0.4, y - size * 0.1, x + size * 0.25, y - size * 0.1, x, y - size * 0.8);
      }
    }
    this.drawCart(center + this.state.lane * width * 0.105, bottom - this.state.jumpHeight * 0.14);
    this.drawTouchButtons();
  }

  private drawCart(x: number, y: number): void {
    const g = this.world;
    const s = Math.min(this.scale.width, this.scale.height) / 600;
    g.fillStyle(0x101216, 1);
    g.fillCircle(x - 25 * s, y + 9 * s, 8 * s);
    g.fillCircle(x + 25 * s, y + 9 * s, 8 * s);
    g.fillStyle(0xd26b43, 1);
    g.fillTriangle(x - 44 * s, y, x + 44 * s, y, x + 34 * s, y + 33 * s);
    g.fillTriangle(x - 44 * s, y, x + 34 * s, y + 33 * s, x - 34 * s, y + 33 * s);
    g.lineStyle(4 * s, 0xf1b65b, 1);
    g.lineBetween(x - 44 * s, y, x + 44 * s, y);
    g.lineBetween(x + 44 * s, y, x + 34 * s, y + 33 * s);
    g.lineBetween(x + 34 * s, y + 33 * s, x - 34 * s, y + 33 * s);
    g.lineBetween(x - 34 * s, y + 33 * s, x - 44 * s, y);
    g.fillStyle(0x416d66, 1);
    g.fillRoundedRect(x - 22 * s, y - 50 * s, 44 * s, 40 * s, 7 * s);
    g.fillStyle(0xe0b283, 1);
    g.fillCircle(x, y - 62 * s, 17 * s);
    g.fillStyle(0xf0c44f, 1);
    g.fillRoundedRect(x - 18 * s, y - 79 * s, 36 * s, 9 * s, 3 * s);
    g.fillStyle(0xffedaa, 0.85);
    g.fillCircle(x + 15 * s, y - 65 * s, 4 * s);
    if (this.state.jumpHeight > 0) {
      g.fillStyle(0xf6d875, 0.4);
      g.fillEllipse(x, y + 24 * s, 94 * s, 14 * s);
    }
  }

  private drawTouchButtons(): void {
    const g = this.world;
    const w = this.scale.width;
    const h = this.scale.height;
    if (this.screen !== 'playing') return;
    const y = h - 43;
    if (w >= 760) {
      this.touchLabels.forEach((label) => label.setVisible(false));
      return;
    }
    for (let i = 0; i < 4; i += 1) {
      const x = (i + 0.5) * w / 4;
      g.fillStyle(0x0c151b, 0.72);
      g.fillRoundedRect(x - w / 8 + 4, y - 25, w / 4 - 8, 50, 10);
      const label = this.touchLabels[i];
      label?.setPosition(x, y).setVisible(true);
    }
  }

  private updateHud(): void {
    this.hud.setText(`CANYON RUN     ${Math.floor(this.state.distance)} / ${TRACK_LENGTH} m     ${Math.round(this.state.speed)} km/h     ◆ ${this.state.emeralds}`);
    const w = this.scale.width;
    const h = this.scale.height;
    this.hud.setFontSize(w < 520 ? 13 : w < 760 ? 15 : 18);
    if (w < 520) this.hud.setText(`CANYON RUN • ${Math.floor(this.state.distance)} / ${TRACK_LENGTH} m\n${Math.round(this.state.speed)} km/h • ◆ ${this.state.emeralds}`);
    if (this.screen === 'title') {
      this.message.setText('MINE-COASTER\nREDSTONE RAILS\n\nCANYON RUN\n\nTap or press SPACE to ride');
      this.message.setPosition(w / 2, h * 0.48);
      this.controls.setText('LEFT / RIGHT steer     SPACE jump     E mine     DOWN brake');
      this.controls.setPosition(w / 2, h - 22);
      this.controls.setVisible(true);
    } else if (this.screen === 'result') {
      const won = this.state.status === 'finished';
      this.message.setText(won ? `CANYON CLEARED!\nScore ${calculateScore(this.state)}   ◆ ${this.state.emeralds}\n\nTap or press SPACE to ride again` : 'DERAILED!\n\nTap or press SPACE to retry');
      this.message.setPosition(w / 2, h * 0.48);
      this.controls.setVisible(false);
      this.touchLabels.forEach((label) => label.setVisible(false));
    } else {
      this.message.setText('');
    }
  }

  private layout(): void {
    this.cameras.resize(this.scale.width, this.scale.height);
    this.drawWorld();
    this.updateHud();
  }
}

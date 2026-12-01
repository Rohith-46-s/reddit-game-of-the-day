import * as Phaser from 'phaser';
import { Scene, GameObjects } from 'phaser';
import { PALETTE, colorToHex } from '../rendering/Palette';
import { Particles } from '../rendering/Particles';

export class MainMenu extends Scene {
  private titleText!: GameObjects.Text;
  private subtitleText!: GameObjects.Text;
  private playButton!: GameObjects.Container;
  private playLabel!: GameObjects.Text;
  private emeraldDisplay!: GameObjects.Text;
  private particles!: Particles;
  private elapsed = 0;
  private backgroundGraphics!: GameObjects.Graphics;
  private cartGraphics!: GameObjects.Graphics;

  constructor() {
    super('MainMenu');
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(PALETTE.deepNavy);
    this.cameras.resize(width, height);

    this.backgroundGraphics = this.add.graphics();
    this.backgroundGraphics.setDepth(0);

    this.cartGraphics = this.add.graphics();
    this.cartGraphics.setDepth(10);

    this.particles = new Particles(this, 120);

    this.titleText = this.add
      .text(width / 2, height * 0.28, 'MINE-COASTER', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: Math.min(width, height) / 12 + 'px',
        color: colorToHex(PALETTE.sandstone),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.subtitleText = this.add
      .text(width / 2, height * 0.40, 'REDSTONE RAILS', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: Math.min(width, height) / 16 + 'px',
        color: colorToHex(PALETTE.crimson),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.emeraldDisplay = this.add
      .text(width / 2, height * 0.50, '◆ 0 Emeralds', {
        fontFamily: 'Arial, sans-serif',
        fontSize: Math.min(width, height) / 28 + 'px',
        color: colorToHex(PALETTE.emerald),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.buildPlayButton(width, height);

    const controls = this.add
      .text(width / 2, height * 0.82, 'Steer • Jump • Mine • Brake', {
        fontFamily: 'Arial, sans-serif',
        fontSize: Math.min(width, height) / 40 + 'px',
        color: colorToHex(PALETTE.textMuted),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      const { width: w, height: h } = gameSize;
      this.cameras.resize(w, h);
      this.titleText.setPosition(w / 2, h * 0.28);
      this.titleText.setFontSize(Math.min(w, h) / 12 + 'px');
      this.subtitleText.setPosition(w / 2, h * 0.40);
      this.subtitleText.setFontSize(Math.min(w, h) / 16 + 'px');
      this.emeraldDisplay.setPosition(w / 2, h * 0.50);
      this.emeraldDisplay.setFontSize(Math.min(w, h) / 28 + 'px');
      this.buildPlayButton(w, h);
      controls.setPosition(w / 2, h * 0.82);
      controls.setFontSize(Math.min(w, h) / 40 + 'px');
    });

    this.playButton.on('pointerdown', () => {
      this.scene.start('Game');
    });
  }

  private buildPlayButton(width: number, height: number): void {
    if (this.playButton) this.playButton.destroy(true);

    const btnW = Math.min(width * 0.6, 340);
    const btnH = Math.min(height * 0.11, 70);

    this.playButton = this.add.container(width / 2, height * 0.66);
    this.playButton.setDepth(25);
    this.playButton.setSize(btnW, btnH);

    const bg = this.add
      .rectangle(0, 0, btnW, btnH, PALETTE.crimson, 1)
      .setStrokeStyle(3, PALETTE.crimsonGlow)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    bg.setDepth(24);

    const shine = this.add
      .rectangle(-btnW * 0.3, 0, btnW * 0.4, btnH, 0xffffff, 0.25)
      .setOrigin(0.5);
    shine.setDepth(24);

    this.playLabel = this.add
      .text(0, 0, 'START CANYON RUN', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: Math.min(width, height) / 24 + 'px',
        color: '#fffde7',
        align: 'center',
        stroke: colorToHex(PALETTE.crimsonDark),
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(26);

    this.playButton.add(bg);
    this.playButton.add(shine);
    this.playButton.add(this.playLabel);

    bg.on('pointerover', () => {
      bg.setFillStyle(PALETTE.crimsonDark, 1);
      bg.setStrokeStyle(4, PALETTE.crimsonGlow);
      this.tweens.add({ targets: shine, x: btnW * 0.5, duration: 600, ease: 'Sine.easeInOut' });
    });
    bg.on('pointerout', () => {
      bg.setFillStyle(PALETTE.crimson, 1);
      bg.setStrokeStyle(3, PALETTE.crimsonGlow);
      this.tweens.killTweensOf(shine);
      shine.setX(-btnW * 0.3);
    });
    bg.on('pointerdown', () => {
      bg.setScale(0.95);
    });
    bg.on('pointerup', () => {
      bg.setScale(1);
      this.scene.start('Game');
    });
  }

  override update(_time: number, delta: number): void {
    const dt = delta / 1000;
    this.elapsed += dt;
    const { width, height } = this.scale;

    this.drawBackground(width, height);
    this.drawCart(width, height);

    this.particles.update(dt);
    this.particles.draw();

    const pulse = Math.sin(this.elapsed * 3) * 0.2 + 0.8;
    this.emeraldDisplay.setAlpha(pulse);

    const glow = Math.sin(this.elapsed * 2) * 0.15 + 0.85;
    this.subtitleText.setAlpha(glow);
  }

  private drawBackground(w: number, h: number): void {
    const g = this.backgroundGraphics;
    g.clear();

    const hz = h * 0.45;
    for (let y = 0; y < hz; y += 4) {
      const t = y / hz;
      const r = Math.round(10 + t * 25);
      const gv = Math.round(17 + t * 35);
      const b = Math.round(38 + t * 60);
      g.fillStyle((r << 16) | (gv << 8) | b, 1);
      g.fillRect(0, y, w, 4);
    }
    for (let y = 0; y < 50; y += 2) {
      const t = 1 - y / 50;
      g.fillStyle(PALETTE.deepNavy, t * 0.3);
      g.fillRect(0, hz + y, w, 2);
    }

    g.fillStyle(PALETTE.canyonDark, 1);
    g.fillTriangle(0, hz, w * 0.35, hz * 0.75, w * 0.5, h * 0.72);
    g.fillTriangle(w, hz, w * 0.65, hz * 0.75, w * 0.5, h * 0.72);
    g.fillStyle(PALETTE.sandstoneDark, 1);
    g.fillTriangle(0, hz * 0.9, w * 0.25, hz * 0.85, w * 0.4, h * 0.72);
    g.fillTriangle(w, hz * 0.9, w * 0.75, hz * 0.85, w * 0.6, h * 0.72);
  }

  private drawCart(w: number, h: number): void {
    const g = this.cartGraphics;
    g.clear();
    const cx = w / 2;
    const cy = h * 0.74;
    const s = Math.min(w, h) / 900;

    g.fillStyle(PALETTE.helmetDark, 1);
    g.fillCircle(cx - 34 * s, cy + 10 * s, 10 * s);
    g.fillCircle(cx + 34 * s, cy + 10 * s, 10 * s);
    g.fillStyle(PALETTE.metallicGlow, 1);
    g.fillCircle(cx - 34 * s, cy + 10 * s, 4 * s);
    g.fillCircle(cx + 34 * s, cy + 10 * s, 4 * s);

    g.fillStyle(PALETTE.metallicDark, 1);
    g.fillRoundedRect(cx - 40 * s, cy - 8 * s, 80 * s, 18 * s, 3 * s);
    g.fillStyle(PALETTE.metallic, 1);
    g.fillRoundedRect(cx - 36 * s, cy - 4 * s, 72 * s, 12 * s, 2 * s);
    g.fillStyle(PALETTE.crimson, 1);
    g.fillRect(cx - 32 * s, cy + 1 * s, 64 * s, 2 * s);

    g.fillStyle(PALETTE.helmet, 1);
    g.fillEllipse(cx, cy - 20 * s, 10 * s, 8 * s);
    g.fillStyle(0xfffde7, 0.9);
    g.fillCircle(cx, cy - 23 * s, 3 * s);
  }
}

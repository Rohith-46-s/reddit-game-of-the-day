import * as Phaser from 'phaser';
import { Scene, GameObjects } from 'phaser';
import { PALETTE, colorToHex } from '../rendering/Palette';
import { Particles } from '../rendering/Particles';

type GameOverData = {
  status: 'crashed' | 'finished';
  distance: number;
  emeralds: number;
  score: number;
};

export class GameOver extends Scene {
  private backgroundGraphics!: GameObjects.Graphics;
  private particles!: Particles;
  private elapsed = 0;
  private sceneData!: GameOverData;
  private distanceText!: GameObjects.Text;
  private emeraldsText!: GameObjects.Text;
  private scoreText!: GameObjects.Text;
  private resultText!: GameObjects.Text;
  private retryButton!: GameObjects.Container;
  private retryLabel!: GameObjects.Text;
  private menuButton!: GameObjects.Container;
  private menuLabel!: GameObjects.Text;

  constructor() {
    super('GameOver');
  }

  init(data: GameOverData): void {
    this.sceneData = data;
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(PALETTE.deepNavy);
    this.cameras.resize(width, height);

    this.backgroundGraphics = this.add.graphics();
    this.backgroundGraphics.setDepth(0);

    this.particles = new Particles(this, 100);

    this.cameras.main.flash(500, 0xdc2626, 0.6);

    const won = this.sceneData.status === 'finished';
    this.resultText = this.add
      .text(width / 2, height * 0.26, won ? 'CANYON CLEARED!' : 'DERAILED!', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: Math.min(width, height) / 14 + 'px',
        color: won ? colorToHex(PALETTE.emerald) : colorToHex(PALETTE.crimson),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setAlpha(0);

    this.tweens.add({
      targets: this.resultText,
      alpha: 1,
      y: height * 0.22,
      duration: 600,
      ease: 'Back.easeOut',
    });

    const startY = height * 0.42;
    this.distanceText = this.add
      .text(width / 2, startY, `Distance: ${this.sceneData.distance} m`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: Math.min(width, height) / 30 + 'px',
        color: colorToHex(PALETTE.text),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setAlpha(0);

    this.emeraldsText = this.add
      .text(width / 2, startY + 40, `Emeralds: ◆ ${this.sceneData.emeralds}`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: Math.min(width, height) / 30 + 'px',
        color: colorToHex(PALETTE.emerald),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setAlpha(0);

    this.scoreText = this.add
      .text(width / 2, startY + 80, `Score: ${this.sceneData.score}`, {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: Math.min(width, height) / 24 + 'px',
        color: colorToHex(PALETTE.gold),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setAlpha(0);

    this.tweens.add({
      targets: [this.distanceText, this.emeraldsText, this.scoreText],
      alpha: 1,
      duration: 400,
      stagger: 120,
      ease: 'Sine.easeOut',
    });

    this.buildButtons(width, height);

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      const { width: w, height: h } = gameSize;
      this.cameras.resize(w, h);
      this.resultText.setPosition(w / 2, h * 0.22);
      this.distanceText.setPosition(w / 2, h * 0.42);
      this.emeraldsText.setPosition(w / 2, h * 0.42 + 40);
      this.scoreText.setPosition(w / 2, h * 0.42 + 80);
      this.buildButtons(w, h);
    });
  }

  private buildButtons(width: number, height: number): void {
    if (this.retryButton) this.retryButton.destroy(true);
    if (this.menuButton) this.menuButton.destroy(true);

    const btnW = Math.min(width * 0.55, 300);
    const btnH = Math.min(height * 0.1, 60);
    const gap = 20;

    this.retryButton = this.add.container(width / 2 - btnW / 2 - gap / 2, height * 0.72);
    this.retryButton.setDepth(25);

    const retryBg = this.add
      .rectangle(0, 0, btnW, btnH, PALETTE.emerald, 1)
      .setStrokeStyle(3, PALETTE.emeraldGlow)
      .setOrigin(0.5);
    retryBg.setDepth(24);

    this.retryLabel = this.add
      .text(0, 0, 'RETRY', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: Math.min(width, height) / 28 + 'px',
        color: '#fffde7',
        align: 'center',
        stroke: colorToHex(PALETTE.emeraldDark),
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(26);

    this.retryButton.add(retryBg);
    this.retryButton.add(this.retryLabel);
    this.retryButton.setInteractive(
      { hitArea: new Phaser.Geom.Rectangle(-btnW / 2, -btnH / 2, btnW, btnH), hitAreaCallback: Phaser.Geom.Rectangle.Contains },
    );
    this.retryButton.on('pointerdown', () => retryBg.setScale(0.95));
    this.retryButton.on('pointerup', () => {
      retryBg.setScale(1);
      this.scene.start('Game');
    });
    this.retryButton.on('pointerover', () => {
      retryBg.setFillStyle(PALETTE.emeraldGlow, 1);
      retryBg.setStrokeStyle(4, 0x6ee7b7);
    });
    this.retryButton.on('pointerout', () => {
      retryBg.setFillStyle(PALETTE.emerald, 1);
      retryBg.setStrokeStyle(3, PALETTE.emeraldGlow);
    });

    this.menuButton = this.add.container(width / 2 + btnW / 2 + gap / 2, height * 0.72);
    this.menuButton.setDepth(25);

    const menuBg = this.add
      .rectangle(0, 0, btnW, btnH, PALETTE.darkSlate, 1)
      .setStrokeStyle(3, PALETTE.slate)
      .setOrigin(0.5);
    menuBg.setDepth(24);

    this.menuLabel = this.add
      .text(0, 0, 'MAIN MENU', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: Math.min(width, height) / 28 + 'px',
        color: colorToHex(PALETTE.textMuted),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(26);

    this.menuButton.add(menuBg);
    this.menuButton.add(this.menuLabel);
    this.menuButton.setInteractive(
      { hitArea: new Phaser.Geom.Rectangle(-btnW / 2, -btnH / 2, btnW, btnH), hitAreaCallback: Phaser.Geom.Rectangle.Contains },
    );
    this.menuButton.on('pointerdown', () => menuBg.setScale(0.95));
    this.menuButton.on('pointerup', () => {
      menuBg.setScale(1);
      this.scene.start('MainMenu');
    });
    this.menuButton.on('pointerover', () => {
      menuBg.setFillStyle(PALETTE.slate, 1);
      menuBg.setStrokeStyle(4, PALETTE.metallicGlow);
    });
    this.menuButton.on('pointerout', () => {
      menuBg.setFillStyle(PALETTE.darkSlate, 1);
      menuBg.setStrokeStyle(3, PALETTE.slate);
    });
  }

  override update(_time: number, delta: number): void {
    const dt = delta / 1000;
    this.elapsed += dt;
    const { width, height } = this.scale;

    this.drawBackground(width, height);
    this.particles.update(dt);
    this.particles.draw();

    if (this.sceneData.status === 'finished' && Math.random() < 0.15) {
      this.particles.spawn(width / 2, height * 0.3, 'emerald', 1);
    }

    const float = Math.sin(this.elapsed * 3) * 4;
    this.resultText.setY(height * 0.22 + float);
  }

  private drawBackground(w: number, h: number): void {
    const g = this.backgroundGraphics;
    g.clear();

    for (let y = 0; y < h * 0.5; y += 4) {
      const t = y / (h * 0.5);
      const r = Math.round(10 + t * 15);
      const gv = Math.round(12 + t * 20);
      const b = Math.round(30 + t * 40);
      g.fillStyle((r << 16) | (gv << 8) | b, 1);
      g.fillRect(0, y, w, 4);
    }

    g.fillStyle(PALETTE.canyonDark, 0.9);
    g.fillTriangle(0, h * 0.5, w * 0.3, h * 0.75, w * 0.45, h * 0.8);
    g.fillTriangle(w, h * 0.5, w * 0.7, h * 0.75, w * 0.55, h * 0.8);
  }
}

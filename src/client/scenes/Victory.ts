import * as Phaser from 'phaser';
import { Scene, GameObjects } from 'phaser';
import { PALETTE, colorToHex } from '../rendering/Palette';
import { Particles } from '../rendering/Particles';

type VictoryData = {
  status: 'finished';
  distance: number;
  emeralds: number;
  score: number;
};

export class Victory extends Scene {
  private backgroundGraphics!: GameObjects.Graphics;
  private particles!: Particles;
  private elapsed = 0;
  private sceneData!: VictoryData;
  private titleText!: GameObjects.Text;
  private distanceText!: GameObjects.Text;
  private emeraldsText!: GameObjects.Text;
  private scoreText!: GameObjects.Text;
  private starText!: GameObjects.Text;
  private replayButton!: GameObjects.Container;
  private replayLabel!: GameObjects.Text;
  private menuButton!: GameObjects.Container;
  private menuLabel!: GameObjects.Text;

  constructor() {
    super('Victory');
  }

  init(data: VictoryData): void {
    this.sceneData = data;
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(PALETTE.deepNavy);
    this.cameras.resize(width, height);

    this.backgroundGraphics = this.add.graphics();
    this.backgroundGraphics.setDepth(0);

    this.particles = new Particles(this, 120);

    this.cameras.main.flash(600, 0x10b981, 0.5);

    this.titleText = this.add
      .text(width / 2, height * 0.22, 'CANYON CLEARED!', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: Math.min(width, height) / 14 + 'px',
        color: colorToHex(PALETTE.emerald),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setAlpha(0);

    this.tweens.add({
      targets: this.titleText,
      alpha: 1,
      y: height * 0.18,
      duration: 700,
      ease: 'Back.easeOut',
    });

    const stars = this.calculateStars(this.sceneData.score);
    this.starText = this.add
      .text(width / 2, height * 0.30, stars, {
        fontFamily: 'Arial, sans-serif',
        fontSize: Math.min(width, height) / 16 + 'px',
        color: colorToHex(PALETTE.gold),
        align: 'center',
        stroke: colorToHex(PALETTE.deepNavy),
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setAlpha(0);

    this.tweens.add({
      targets: this.starText,
      alpha: 1,
      duration: 500,
      delay: 300,
      ease: 'Sine.easeOut',
    });

    const startY = height * 0.44;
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
      delay: 200,
      ease: 'Sine.easeOut',
    });

    this.buildButtons(width, height);

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      const { width: w, height: h } = gameSize;
      this.cameras.resize(w, h);
      this.titleText.setPosition(w / 2, h * 0.18);
      this.starText.setPosition(w / 2, h * 0.30);
      this.distanceText.setPosition(w / 2, h * 0.44);
      this.emeraldsText.setPosition(w / 2, h * 0.44 + 40);
      this.scoreText.setPosition(w / 2, h * 0.44 + 80);
      this.buildButtons(w, h);
    });
  }

  private calculateStars(score: number): string {
    if (score >= 7000) return '★★★';
    if (score >= 4000) return '★★☆';
    if (score >= 1500) return '★☆☆';
    return '☆☆☆';
  }

  private buildButtons(width: number, height: number): void {
    if (this.replayButton) this.replayButton.destroy(true);
    if (this.menuButton) this.menuButton.destroy(true);

    const btnW = Math.min(width * 0.55, 300);
    const btnH = Math.min(height * 0.1, 60);
    const gap = 20;

    this.replayButton = this.add.container(width / 2 - btnW / 2 - gap / 2, height * 0.72);
    this.replayButton.setDepth(25);

    const replayBg = this.add
      .rectangle(0, 0, btnW, btnH, PALETTE.cyan, 1)
      .setStrokeStyle(3, PALETTE.cyanGlow)
      .setOrigin(0.5);
    replayBg.setDepth(24);

    this.replayLabel = this.add
      .text(0, 0, 'RIDE AGAIN', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: Math.min(width, height) / 28 + 'px',
        color: '#fffde7',
        align: 'center',
        stroke: colorToHex(PALETTE.cyanDark),
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(26);

    this.replayButton.add(replayBg);
    this.replayButton.add(this.replayLabel);
    this.replayButton.setInteractive(
      { hitArea: new Phaser.Geom.Rectangle(-btnW / 2, -btnH / 2, btnW, btnH), hitAreaCallback: Phaser.Geom.Rectangle.Contains },
    );
    this.replayButton.on('pointerdown', () => replayBg.setScale(0.95));
    this.replayButton.on('pointerup', () => {
      replayBg.setScale(1);
      this.scene.start('Game');
    });
    this.replayButton.on('pointerover', () => {
      replayBg.setFillStyle(PALETTE.cyanGlow, 1);
      replayBg.setStrokeStyle(4, 0xa5f3fc);
    });
    this.replayButton.on('pointerout', () => {
      replayBg.setFillStyle(PALETTE.cyan, 1);
      replayBg.setStrokeStyle(3, PALETTE.cyanGlow);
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

    if (Math.random() < 0.12) {
      this.particles.spawn(width / 2 + (Math.random() - 0.5) * 100, height * 0.25, 'emerald', 1);
    }

    const float = Math.sin(this.elapsed * 3) * 5;
    this.titleText.setY(height * 0.18 + float);
  }

  private drawBackground(w: number, h: number): void {
    const g = this.backgroundGraphics;
    g.clear();

    for (let y = 0; y < h * 0.5; y += 4) {
      const t = y / (h * 0.5);
      const r = Math.round(8 + t * 20);
      const gv = Math.round(20 + t * 40);
      const b = Math.round(35 + t * 55);
      g.fillStyle((r << 16) | (gv << 8) | b, 1);
      g.fillRect(0, y, w, 4);
    }

    g.fillStyle(PALETTE.canyonDark, 0.9);
    g.fillTriangle(0, h * 0.55, w * 0.28, h * 0.78, w * 0.42, h * 0.82);
    g.fillTriangle(w, h * 0.55, w * 0.72, h * 0.78, w * 0.58, h * 0.82);
  }
}

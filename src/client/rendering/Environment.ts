// MINE-COASTER: REDSTONE RAILS — Environment renderer
// Layered canyon background, parallax, rock formations, emerald crystals.

import * as Phaser from 'phaser';
import { PALETTE } from './Palette';

export class EnvironmentRenderer {
  private scene: Phaser.Scene;
  private skyGraphics: Phaser.GameObjects.Graphics;
  private mountains: Phaser.GameObjects.Graphics;
  private mid: Phaser.GameObjects.Graphics;
  private near: Phaser.GameObjects.Graphics;
  private offsetX = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.skyGraphics = scene.add.graphics();
    this.skyGraphics.setDepth(-1);

    this.mountains = scene.add.graphics();
    this.mountains.setDepth(1);

    this.mid = scene.add.graphics();
    this.mid.setDepth(2);

    this.near = scene.add.graphics();
    this.near.setDepth(3);
  }

  update(dt: number, distance: number): void {
    this.offsetX += distance * dt * 0.5;
    this.drawSky();
    this.drawMountains();
    this.drawMidCanyon();
    this.drawNearRocks();
  }

  private size(): { width: number; height: number } {
    return { width: this.scene.scale.width, height: this.scene.scale.height };
  }

  private drawSky(): void {
    const g = this.skyGraphics;
    g.clear();
    const { width, height } = this.size();
    const hz = height * 0.42;
    for (let y = 0; y < hz; y += 4) {
      const t = y / hz;
      const r = Math.round(10 + t * 25);
      const gv = Math.round(17 + t * 35);
      const b = Math.round(38 + t * 60);
      g.fillStyle((r << 16) | (gv << 8) | b, 1);
      g.fillRect(0, y, width, 4);
    }
    for (let y = 0; y < 60; y += 2) {
      const t = 1 - y / 60;
      g.fillStyle(PALETTE.deepNavy, t * 0.35);
      g.fillRect(0, hz + y, width, 2);
    }
  }

  private drawMountains(): void {
    const g = this.mountains;
    g.clear();
    const { width, height } = this.size();
    const hz = height * 0.42;
    const camX = (this.offsetX * 0.15) % width;

    const peaks = [
      { x: -120, y: hz - 60 },
      { x: 60, y: hz - 110 },
      { x: 260, y: hz - 80 },
      { x: 470, y: hz - 140 },
      { x: 700, y: hz - 90 },
      { x: 940, y: hz - 120 },
    ];
    g.fillStyle(PALETTE.deepNavy, 1);
    g.beginPath();
    g.moveTo(-200, height);
    for (const p of peaks) {
      g.lineTo(p.x - camX * 0.5, p.y);
    }
    g.lineTo(width + 200, height);
    g.closePath();
    g.fillPath();

    g.lineStyle(2, PALETTE.slate, 0.5);
    g.beginPath();
    g.moveTo(-200, height);
    for (const p of peaks) {
      g.lineTo(p.x - camX * 0.5, p.y);
    }
    g.lineTo(width + 200, height);
    g.strokePath();
  }

  private drawMidCanyon(): void {
    const g = this.mid;
    g.clear();
    const { width, height } = this.size();
    const hz = height * 0.42;
    const camX = (this.offsetX * 0.45) % width;

    const wallColors = [PALETTE.canyonDark, PALETTE.canyon, PALETTE.sandstone, PALETTE.sandstoneDark];
    for (let layer = 0; layer < 4; layer += 1) {
      const yy = hz + layer * 30;
      g.fillStyle(wallColors[layer]!, 1);
      g.beginPath();
      g.moveTo(-200 - camX * 0.3, height);
      g.lineTo(-200 - camX * 0.3, yy + 10);
      for (let x = -100; x < width + 100; x += 60) {
        g.lineTo(x - camX * 0.3, yy + (x % 40 < 20 ? 8 : -8));
      }
      g.lineTo(width + 200 - camX * 0.3, yy + 10);
      g.lineTo(width + 200 - camX * 0.3, height);
      g.closePath();
      g.fillPath();
    }

    const floatTime = Date.now() / 1000;
    const rocks = [
      { x: 180, y: hz - 40, w: 30, h: 20, float: 12 },
      { x: 560, y: hz - 70, w: 40, h: 25, float: 16 },
      { x: 880, y: hz - 55, w: 35, h: 22, float: 14 },
    ];
    g.fillStyle(PALETTE.darkSlate, 1);
    for (const r of rocks) {
      const yy = r.y + Math.sin(floatTime * r.float * 0.5) * 3;
      g.fillRoundedRect(r.x - camX * 0.3, yy, r.w, r.h, 4);
      g.fillStyle(PALETTE.slate, 1);
      g.fillRect(r.x - camX * 0.3, yy, r.w, 4);
      g.fillStyle(PALETTE.darkSlate, 1);
    }

    g.fillStyle(PALETTE.emerald, 0.7);
    const crystalTime = Date.now() / 800;
    const crystals = [
      { x: 240, y: hz + 90, pulse: 1.0 },
      { x: 720, y: hz + 110, pulse: 1.3 },
    ];
    for (const c of crystals) {
      const alpha = 0.6 + Math.sin(crystalTime * c.pulse) * 0.4;
      g.fillStyle(PALETTE.emerald, alpha);
      g.beginPath();
      g.moveTo(c.x - camX * 0.8, c.y - 18);
      g.lineTo(c.x - 10 - camX * 0.8, c.y);
      g.lineTo(c.x - camX * 0.8, c.y + 18);
      g.lineTo(c.x + 10 - camX * 0.8, c.y);
      g.closePath();
      g.fillPath();
      g.fillStyle(PALETTE.emeraldGlow, alpha * 0.7);
      g.fillRect(c.x - 2 - camX * 0.8, c.y - 6, 4, 12);
    }

    g.fillStyle(PALETTE.helmetDark, 1);
    g.fillRect(420 - camX * 0.8, hz + 60, 14, 34);
    g.fillRect(434 - camX * 0.8, hz + 55, 14, 6);
    g.fillRect(680 - camX * 0.8, hz + 70, 12, 28);
    g.fillStyle(PALETTE.crimson, 0.5);
    g.fillRect(692 - camX * 0.8, hz + 66, 10, 4);
  }

  private drawNearRocks(): void {
    const g = this.near;
    g.clear();
    const { width, height } = this.size();
    const hz = height * 0.42;
    const camX = (this.offsetX * 0.75) % width;

    const wallColors = [PALETTE.sandstone, PALETTE.sandstoneDark, PALETTE.canyonDark];
    for (let layer = 0; layer < 3; layer += 1) {
      const yy = hz + layer * 22 + 100;
      g.fillStyle(wallColors[layer]!, 1);
      g.beginPath();
      g.moveTo(-200 - camX * 0.6, height);
      g.lineTo(-200 - camX * 0.6, yy + 12);
      for (let x = -100; x < width + 100; x += 45) {
        g.lineTo(x - camX * 0.6, yy + (x % 30 < 15 ? 10 : -10));
      }
      g.lineTo(width + 200 - camX * 0.6, yy + 12);
      g.lineTo(width + 200 - camX * 0.6, height);
      g.closePath();
      g.fillPath();
    }
  }

  destroy(): void {
    this.skyGraphics.destroy();
    this.mountains.destroy();
    this.mid.destroy();
    this.near.destroy();
  }
}

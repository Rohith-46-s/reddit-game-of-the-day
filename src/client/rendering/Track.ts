// MINE-COASTER: REDSTONE RAILS — Track / railway renderer
// Procedural rails, ties, redstone-powered appearance.

import * as Phaser from 'phaser';
import { PALETTE } from './Palette';

export class TrackRenderer {
  private graphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(10);
  }

  draw(
    width: number,
    center: number,
    horizon: number,
    bottom: number,
    progress: number,
    powered = false,
  ): void {
    const g = this.graphics;
    g.clear();

    const railTieCount = 10;
    const railColor = powered ? PALETTE.crimson : PALETTE.metallic;
    const railGlow = powered ? PALETTE.crimsonGlow : PALETTE.metallicGlow;
    const tieColor = powered ? PALETTE.crimsonDark : PALETTE.slate;

    // Rail ties receding into distance
    for (let i = 0; i < railTieCount; i += 1) {
      const t = i / (railTieCount - 1);
      const perspective = 0.18 + t * 0.9;
      const tieWidth = width * 0.28 * perspective;
      const tieT = ((i * 14 + 14 - progress / 9) % 14) / 14;
      const tieY = horizon + tieT * (bottom - horizon);
      const tieScale = 0.18 + tieT * 0.9;

      g.fillStyle(tieColor, 1);
      g.fillRoundedRect(
        center - tieWidth / 2,
        tieY,
        tieWidth,
        4 + tieScale * 3,
        2,
      );
      g.lineStyle(1, railGlow, 0.5);
      g.strokeRoundedRect(
        center - tieWidth / 2,
        tieY,
        tieWidth,
        4 + tieScale * 3,
        2,
      );
    }

    // Rails
    const railWidth = width * 0.16;
    g.lineStyle(3, railColor, 1);
    g.beginPath();
    g.moveTo(center - railWidth / 2, horizon);
    g.lineTo(center - railWidth / 2, bottom);
    g.strokePath();

    g.beginPath();
    g.moveTo(center + railWidth / 2, horizon);
    g.lineTo(center + railWidth / 2, bottom);
    g.strokePath();

    // Rail edge highlights
    g.lineStyle(1.5, railGlow, 0.7);
    g.beginPath();
    g.moveTo(center - railWidth / 2 - 1, horizon);
    g.lineTo(center - railWidth / 2 - 1, bottom);
    g.strokePath();
    g.beginPath();
    g.moveTo(center + railWidth / 2 + 1, horizon);
    g.lineTo(center + railWidth / 2 + 1, bottom);
    g.strokePath();

    // Center redstone line (powered rail)
    if (powered) {
      g.lineStyle(2, PALETTE.crimsonGlow, 0.9);
      g.beginPath();
      g.moveTo(center, horizon);
      g.lineTo(center, bottom);
      g.strokePath();
      const pulse = Math.sin(Date.now() / 200) * 0.5 + 0.5;
      for (let i = 0; i < railTieCount; i += 1) {
        const t = i / (railTieCount - 1);
        const y = horizon + t * (bottom - horizon);
        const alpha = 0.4 + pulse * 0.6;
        g.fillStyle(0xfffde7, alpha);
        g.fillRect(center - 2, y - 2, 4, 4);
      }
    }

    // Side embankment lines
    g.lineStyle(2, PALETTE.darkSlate, 0.8);
    g.beginPath();
    g.moveTo(center - width * 0.1, horizon);
    g.lineTo(center - width * 0.26, bottom);
    g.strokePath();
    g.beginPath();
    g.moveTo(center + width * 0.1, horizon);
    g.lineTo(center + width * 0.26, bottom);
    g.strokePath();
  }

  destroy(): void {
    this.graphics.destroy();
  }
}

// MINE-COASTER: REDSTONE RAILS — Minecart renderer
// Original procedural mining cart with metallic details and rotating wheels.

import * as Phaser from 'phaser';
import { PALETTE } from './Palette';

export class CartRenderer {
  private graphics: Phaser.GameObjects.Graphics;
  private wheelAngle = 0;

  constructor(scene: Phaser.Scene) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(85);
  }

  setSpeed(speedKmh: number, dt: number): void {
    this.wheelAngle += (speedKmh / 210) * dt * 12;
  }

  draw(cx: number, cy: number, scale: number, jumpHeight: number, lean = 0): void {
    const g = this.graphics;
    g.clear();

    const s = scale;
    const rx = lean * 0.3;
    const cyy = cy - jumpHeight * 0.14;

    // Cart shadow
    g.fillStyle(0x000000, 0.2);
    g.fillEllipse(cx, cyy + 30 * s, 44 * s, 8 * s);

    // Apply lean as rotation around cart center
    const cos = Math.cos(rx);
    const sin = Math.sin(rx);
    const rotX = (dx: number, dy: number) => ({ x: cx + dx * cos - dy * sin, y: cyy + dx * sin + dy * cos });

    // --- Wheels ---
    const wheelR = 9 * s;
    const wheelY = 20 * s;
    const wheelLx = -24 * s;
    const wheelRx = 24 * s;

    const wl = rotX(wheelLx, wheelY);
    const wr = rotX(wheelRx, wheelY);

    g.fillStyle(PALETTE.helmetDark, 1);
    g.fillCircle(wl.x, wl.y, wheelR);
    g.fillCircle(wr.x, wr.y, wheelR);

    g.fillStyle(PALETTE.metallicGlow, 1);
    g.fillCircle(wl.x, wl.y, 4 * s);
    g.fillCircle(wr.x, wr.y, 4 * s);

    // Wheel spokes
    g.lineStyle(2 * s, PALETTE.metallicDark, 1);
    const a = this.wheelAngle;
    const r1 = rotX(wheelLx + Math.cos(a) * wheelR, wheelY + Math.sin(a) * wheelR);
    g.beginPath();
    g.moveTo(wl.x, wl.y);
    g.lineTo(r1.x, r1.y);
    g.strokePath();
    const r2 = rotX(wheelLx + Math.cos(a + Math.PI / 2) * wheelR, wheelY + Math.sin(a + Math.PI / 2) * wheelR);
    g.beginPath();
    g.moveTo(wl.x, wl.y);
    g.lineTo(r2.x, r2.y);
    g.strokePath();
    const r3 = rotX(wheelRx + Math.cos(a) * wheelR, wheelY + Math.sin(a) * wheelR);
    g.beginPath();
    g.moveTo(wr.x, wr.y);
    g.lineTo(r3.x, r3.y);
    g.strokePath();
    const r4 = rotX(wheelRx + Math.cos(a + Math.PI / 2) * wheelR, wheelY + Math.sin(a + Math.PI / 2) * wheelR);
    g.beginPath();
    g.moveTo(wr.x, wr.y);
    g.lineTo(r4.x, r4.y);
    g.strokePath();

    // --- Cart body ---
    const chassis = rotX(-38 * s, 6 * s);
    g.fillStyle(PALETTE.metallicDark, 1);
    g.fillRoundedRect(chassis.x, chassis.y, 76 * s, 14 * s, 3 * s);
    g.lineStyle(2 * s, PALETTE.metallic, 1);
    g.strokeRoundedRect(chassis.x, chassis.y, 76 * s, 14 * s, 3 * s);

    const bed = rotX(-34 * s, 2 * s);
    g.fillStyle(PALETTE.metallic, 1);
    g.fillRoundedRect(bed.x, bed.y, 68 * s, 12 * s, 2 * s);
    g.lineStyle(1.5 * s, PALETTE.metallicDark, 1);
    g.strokeRoundedRect(bed.x, bed.y, 68 * s, 12 * s, 2 * s);

    const stripe = rotX(-30 * s, 6 * s);
    g.fillStyle(PALETTE.crimson, 1);
    g.fillRect(stripe.x, stripe.y, 60 * s, 2 * s);
    g.fillStyle(PALETTE.crimsonGlow, 0.6);
    g.fillRect(stripe.x, stripe.y, 60 * s, 1 * s);

    const plateL = rotX(-38 * s, 2 * s);
    const plateR = rotX(32 * s, 2 * s);
    g.fillStyle(PALETTE.metallicDark, 1);
    g.fillRoundedRect(plateL.x, plateL.y, 6 * s, 16 * s, 2 * s);
    g.fillRoundedRect(plateR.x, plateR.y, 6 * s, 16 * s, 2 * s);

    const coupL = rotX(-35 * s, 8 * s);
    const coupR = rotX(31 * s, 8 * s);
    g.fillStyle(PALETTE.gold, 1);
    g.fillRect(coupL.x, coupL.y, 4 * s, 3 * s);
    g.fillRect(coupR.x, coupR.y, 4 * s, 3 * s);

    // --- Cargo mound ---
    const pts = [
      rotX(-26 * s, 2 * s),
      rotX(-14 * s, -8 * s),
      rotX(-2 * s, 2 * s),
      rotX(10 * s, -6 * s),
      rotX(22 * s, 2 * s),
    ];
    g.fillStyle(PALETTE.sandstone, 1);
    g.beginPath();
    const p0 = pts[0]!;
    g.moveTo(p0.x, p0.y);
    for (let i = 1; i < pts.length; i += 1) {
      const pi = pts[i]!;
      g.lineTo(pi.x, pi.y);
    }
    g.closePath();
    g.fillPath();
    g.lineStyle(1.5 * s, PALETTE.sandstoneDark, 1);
    g.strokePath();

    // Redstone glow under cart
    const glow = Math.sin(Date.now() / 150) * 0.2 + 0.8;
    g.fillStyle(PALETTE.crimson, glow * 0.15);
    g.fillEllipse(cx, cyy + 26 * s, 40 * s, 5 * s);
  }

  destroy(): void {
    this.graphics.destroy();
  }
}

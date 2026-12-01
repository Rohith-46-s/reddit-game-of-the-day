// MINE-COASTER: REDSTONE RAILS — Snu-Miner character renderer
// Original procedural mining adventurer.

import * as Phaser from 'phaser';
import { PALETTE } from './Palette';

export type MinerState = 'idle' | 'riding' | 'jumping' | 'mining' | 'damage' | 'victory';

export class CharacterRenderer {
  private graphics: Phaser.GameObjects.Graphics;
  private time = 0;
  private state: MinerState = 'idle';
  private stateTimer = 0;

  constructor(scene: Phaser.Scene) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(90);
  }

  setState(state: MinerState): void {
    if (this.state !== state) {
      this.state = state;
      this.stateTimer = 0;
    }
  }

  update(dt: number): void {
    this.time += dt;
    this.stateTimer += dt;
  }

  draw(cx: number, cy: number, scale: number, lean = 0): void {
    const g = this.graphics;
    g.clear();

    const s = scale;

    // Apply lean rotation
    const rx = lean * 0.35;
    const cos = Math.cos(rx);
    const sin = Math.sin(rx);
    const rot = (dx: number, dy: number) => ({
      x: cx + dx * cos - dy * sin,
      y: cy + dx * sin + dy * cos,
    });

    // Shadow
    const sh = rot(0, 40 * s);
    g.fillStyle(0x000000, 0.18);
    g.fillEllipse(sh.x, sh.y, 26 * s, 7 * s);

    switch (this.state) {
      case 'idle':
        this.drawMiner(g, s, 0, 0, rot);
        break;
      case 'riding':
        this.drawMiner(g, s, lean * 0.12 * 8 * s, lean * 0.06 * 6 * s, rot);
        break;
      case 'jumping':
        this.drawMiner(g, s, -Math.abs(Math.cos(this.time * 10)) * 6 * s, 0, rot);
        break;
      case 'mining':
        this.drawMiner(g, s, 0, Math.sin(this.stateTimer * 14) * 0.15 * 0, rot);
        break;
      case 'damage':
        this.drawMiner(g, s, Math.sin(this.time * 30) * 3 * s, 0, rot);
        break;
      case 'victory':
        this.drawMiner(g, s, 0, -0.1 * 0, rot);
        break;
    }
  }

  private drawMiner(
    g: Phaser.GameObjects.Graphics,
    s: number,
    ox: number,
    oy: number,
    rot: (dx: number, dy: number) => { x: number; y: number },
  ): void {
    // Legs / boots
    const l1 = rot(-7 * s + ox, 24 * s + oy);
    const l2 = rot(2 * s + ox, 24 * s + oy);
    g.fillStyle(PALETTE.helmetDark, 1);
    g.fillRect(l1.x, l1.y, 5 * s, 10 * s);
    g.fillRect(l2.x, l2.y, 5 * s, 10 * s);
    const b1 = rot(-7 * s + ox, 33 * s + oy);
    const b2 = rot(2 * s + ox, 33 * s + oy);
    g.fillStyle(PALETTE.helmet, 1);
    g.fillRect(b1.x, b1.y, 5 * s, 5 * s);
    g.fillRect(b2.x, b2.y, 5 * s, 5 * s);
    const bs1 = rot(-7 * s + ox, 37 * s + oy);
    const bs2 = rot(2 * s + ox, 37 * s + oy);
    g.fillStyle(PALETTE.gold, 1);
    g.fillRect(bs1.x, bs1.y, 5 * s, 2 * s);
    g.fillRect(bs2.x, bs2.y, 5 * s, 2 * s);

    // Torso / jumpsuit
    const torso = rot(-9 * s + ox, 10 * s + oy);
    g.fillStyle(PALETTE.outfit, 1);
    g.fillRoundedRect(torso.x, torso.y, 18 * s, 16 * s, 3 * s);
    g.fillStyle(PALETTE.outfitDark, 1);
    g.fillRect(torso.x, torso.y, 18 * s, 4 * s);

    // Utility belt
    const belt = rot(-10 * s + ox, 25 * s + oy);
    g.fillStyle(PALETTE.helmetDark, 1);
    g.fillRect(belt.x, belt.y, 20 * s, 3 * s);
    const buckle = rot(-1 * s + ox, 24.5 * s + oy);
    g.fillStyle(PALETTE.gold, 1);
    g.fillRect(buckle.x, buckle.y, 2 * s, 4 * s);
    const p1 = rot(-7 * s + ox, 25 * s + oy);
    const p2 = rot(4 * s + ox, 25 * s + oy);
    g.fillStyle(PALETTE.crimson, 1);
    g.fillRect(p1.x, p1.y, 3 * s, 3 * s);
    g.fillRect(p2.x, p2.y, 3 * s, 3 * s);

    // Arms

    // Left arm
    const laBase = rot(-10 * s + ox, 13 * s + oy);
    // Simplified: just draw arm rect at offset
    g.fillStyle(PALETTE.skin, 1);
    g.fillRect(laBase.x, laBase.y, 4 * s, 11 * s);
    const laGlove = rot(-10 * s + ox, 23 * s + oy);
    g.fillStyle(PALETTE.helmetDark, 1);
    g.fillRect(laGlove.x, laGlove.y, 5 * s, 4 * s);

    // Right arm
    const raBase = rot(10 * s + ox, 13 * s + oy);
    g.fillStyle(PALETTE.skin, 1);
    g.fillRect(raBase.x, raBase.y, 4 * s, 11 * s);
    const raGlove = rot(10 * s + ox, 23 * s + oy);
    g.fillStyle(PALETTE.helmetDark, 1);
    g.fillRect(raGlove.x, raGlove.y, 5 * s, 4 * s);

    // Pickaxe (mining)
    if (this.state === 'mining') {
      const swing = Math.sin(this.stateTimer * 16) * 1.2;
      const pa = rot(-10 * s + ox + Math.cos(swing) * 0, 23 * s + ox + Math.sin(swing) * 0);
      g.fillStyle(PALETTE.metallicDark, 1);
      g.fillRect(pa.x - 1 * s, pa.y, 3 * s, 14 * s);
      g.fillStyle(PALETTE.metallic, 1);
      g.beginPath();
      g.moveTo(pa.x - 4 * s, pa.y - 2 * s);
      g.lineTo(pa.x + 4 * s, pa.y - 2 * s);
      g.lineTo(pa.x, pa.y - 8 * s);
      g.closePath();
      g.fillPath();
    }

    // Head / helmet
    const headBase = rot(0 + ox, 4 * s + oy);

    // Helmet dome
    g.fillStyle(PALETTE.helmet, 1);
    g.fillEllipse(headBase.x, headBase.y + 2 * s, 9 * s, 7 * s);
    g.fillStyle(PALETTE.helmetDark, 1);
    g.fillEllipse(headBase.x, headBase.y + 1 * s, 9 * s, 4 * s);
    g.fillRect(headBase.x - 9 * s, headBase.y + 4 * s, 18 * s, 3 * s);

    // Headlamp
    const lampGlow = Math.sin(this.time * 8) * 0.3 + 0.7;
    g.fillStyle(0xfffde7, lampGlow * 0.8);
    g.fillCircle(headBase.x, headBase.y, 3.5 * s);
    g.fillStyle(0xffff00, lampGlow * 0.5);
    g.fillCircle(headBase.x, headBase.y, 1.8 * s);

    // Face
    g.fillStyle(PALETTE.skin, 1);
    g.fillEllipse(headBase.x, headBase.y + 3 * s, 7 * s, 6 * s);
    g.fillStyle(0x000000, 1);
    g.fillRect(headBase.x - 2.5 * s, headBase.y + 1 * s, 2 * s, 2 * s);
    g.fillRect(headBase.x + 0.5 * s, headBase.y + 1 * s, 2 * s, 2 * s);
    g.fillStyle(0xffffff, 1);
    g.fillRect(headBase.x - 2 * s, headBase.y + 1.5 * s, 1 * s, 1 * s);
    g.fillRect(headBase.x + 1 * s, headBase.y + 1.5 * s, 1 * s, 1 * s);

    // Smile
    const smileY = this.state === 'victory' ? -1 * s : 1 * s;
    const smilePos = rot(0, smileY + oy);
    g.lineStyle(1.5 * s, 0xffffff, 1);
    g.beginPath();
    g.arc(smilePos.x, smilePos.y, 2 * s, 0, Math.PI, false);
    g.strokePath();

    // Victory arms raised
    if (this.state === 'victory') {
      const va1 = rot(-11 * s + ox, 10 * s + oy);
      g.fillStyle(PALETTE.skin, 1);
      g.fillRect(va1.x, va1.y, 4 * s, 14 * s);
      const vaGlove1 = rot(-11 * s + ox, 23 * s + oy);
      g.fillStyle(PALETTE.helmetDark, 1);
      g.fillRect(vaGlove1.x, vaGlove1.y, 5 * s, 4 * s);
      const va2 = rot(11 * s + ox, 10 * s + oy);
      g.fillStyle(PALETTE.skin, 1);
      g.fillRect(va2.x - 4 * s, va2.y, 4 * s, 14 * s);
      const vaGlove2 = rot(11 * s + ox - 5 * s, 23 * s + oy);
      g.fillStyle(PALETTE.helmetDark, 1);
      g.fillRect(vaGlove2.x, vaGlove2.y, 5 * s, 4 * s);
    }
  }

  destroy(): void {
    this.graphics.destroy();
  }
}

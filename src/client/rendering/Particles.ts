// MINE-COASTER: REDSTONE RAILS — Procedural particle system
// Lightweight, reusable particle effects for dust, sparks, emeralds, boost.

import * as Phaser from 'phaser';
import { PALETTE } from './Palette';

export type ParticleType =
  | 'dust'
  | 'spark'
  | 'emerald'
  | 'boost'
  | 'impact'
  | 'lava';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  type: ParticleType;
  size: number;
  color: number;
  alpha: number;
  rotation: number;
  rotationSpeed: number;
  gravity: number;
  fade: boolean;
}

export class Particles {
  private graphics: Phaser.GameObjects.Graphics;
  private particles: Particle[] = [];
  private readonly maxParticles: number;

  constructor(scene: Phaser.Scene, maxParticles = 200) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(50);
    this.maxParticles = maxParticles;
  }

  spawn(x: number, y: number, type: ParticleType, count = 1): void {
    for (let i = 0; i < count; i += 1) {
      if (this.particles.length >= this.maxParticles) break;
      this.particles.push(this.makeParticle(x, y, type));
    }
  }

  private makeParticle(x: number, y: number, type: ParticleType): Particle {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 60 + 20;
    const life = Math.random() * 0.4 + 0.2;
    const baseColors: Record<ParticleType, number> = {
      dust: PALETTE.metallic,
      spark: PALETTE.gold,
      emerald: PALETTE.emerald,
      boost: PALETTE.cyan,
      impact: PALETTE.crimson,
      lava: PALETTE.canyonDark,
    };
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 20,
      life,
      maxLife: life,
      type,
      size: Math.random() * 3 + 1,
      color: baseColors[type],
      alpha: 1,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 4,
      gravity: type === 'dust' || type === 'impact' ? 400 : 200,
      fade: true,
    };
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      if (!p) continue;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 1 - dt * 3;
      p.rotation += p.rotationSpeed * dt;
      p.alpha = p.fade ? 1 - t : 1;
      p.size = Math.max(0, p.size * (1 - t * 0.7));
    }
  }

  draw(): void {
    this.graphics.clear();
    for (const p of this.particles) {
      this.graphics.fillStyle(p.color, p.alpha);
      if (p.type === 'spark') {
        this.graphics.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else if (p.type === 'emerald') {
        this.graphics.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 1.6);
      } else {
        this.graphics.fillCircle(p.x, p.y, p.size);
      }
    }
  }

  destroy(): void {
    this.graphics.destroy();
    this.particles = [];
  }
}

import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  metalnessMap?: THREE.DataTexture | null;
}

const TEX_SIZE = 512;

function hash2D(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = ((n ^ (n >>> 13)) * 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function periodicValueField(size: number, period: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  const invSize = period / size;
  for (let y = 0; y < size; y++) {
    const fy = y * invSize;
    const iy0 = Math.floor(fy) % period;
    const iy1 = (iy0 + 1) % period;
    const ty = fy - Math.floor(fy);
    const sy = ty * ty * (3 - 2 * ty);

    for (let x = 0; x < size; x++) {
      const fx = x * invSize;
      const ix0 = Math.floor(fx) % period;
      const ix1 = (ix0 + 1) % period;
      const tx = fx - Math.floor(fx);
      const sx = tx * tx * (3 - 2 * tx);

      const n00 = hash2D(ix0, iy0, seed);
      const n10 = hash2D(ix1, iy0, seed);
      const n01 = hash2D(ix0, iy1, seed);
      const n11 = hash2D(ix1, iy1, seed);

      const nx0 = n00 + (n10 - n00) * sx;
      const nx1 = n01 + (n11 - n01) * sx;
      out[y * size + x] = nx0 + (nx1 - nx0) * sy;
    }
  }
  return out;
}

function periodicFbmField(
  size: number,
  periods: number[],
  weights: number[],
  seed: number,
): Float32Array {
  const accum = new Float32Array(size * size);
  let totalW = 0;
  for (let o = 0; o < periods.length; o++) {
    const p = periods[o]!;
    const w = weights[o]!;
    totalW += w;
    const layer = periodicValueField(size, p, seed + o * 131);
    for (let i = 0; i < accum.length; i++) {
      accum[i] = accum[i]! + layer[i]! * w;
    }
  }
  const inv = totalW > 0 ? 1 / totalW : 1;
  for (let i = 0; i < accum.length; i++) {
    accum[i] = accum[i]! * inv;
  }
  return accum;
}

function makeDataTexture(
  data: Uint8Array,
  size: number,
  colorSpace: THREE.ColorSpace,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function sobelNormalBuffer(height: Float32Array, size: number, strength: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const mask = size - 1;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;

      const tl = height[ym * size + xm]!;
      const t = height[ym * size + x]!;
      const tr = height[ym * size + xp]!;
      const l = height[y * size + xm]!;
      const r = height[y * size + xp]!;
      const bl = height[yp * size + xm]!;
      const b = height[yp * size + x]!;
      const br = height[yp * size + xp]!;

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * size + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

export class PbrTextureBank {
  public readonly grass: PbrTextureSet;
  public readonly rock: PbrTextureSet;
  public readonly ballast: PbrTextureSet;
  public readonly steel: PbrTextureSet;
  public readonly wood: PbrTextureSet;
  public readonly bark: PbrTextureSet;
  public readonly fabric: PbrTextureSet;
  public readonly water: PbrTextureSet;
  public readonly waterfall: PbrTextureSet;
  public readonly foliageCardMap: THREE.CanvasTexture | null;
  public readonly grassTuftCardMap: THREE.CanvasTexture | null;

  private readonly allTextures: THREE.Texture[] = [];
  private anisotropy: number;

  constructor(anisotropy = 8) {
    this.anisotropy = anisotropy;

    this.grass = this.buildGrassSet();
    this.rock = this.buildRockSet();
    this.ballast = this.buildBallastSet();
    this.steel = this.buildSteelSet();
    this.wood = this.buildWoodSet();
    this.bark = this.buildBarkSet();
    this.fabric = this.buildFabricSet();
    this.water = this.buildWaterSet(false);
    this.waterfall = this.buildWaterSet(true);
    this.foliageCardMap = this.buildFoliageLeafCard();
    this.grassTuftCardMap = this.buildGrassTuftCard();
  }

  public setAnisotropy(anisotropy: number): void {
    this.anisotropy = anisotropy;
    for (const tex of this.allTextures) {
      tex.anisotropy = anisotropy;
      tex.needsUpdate = true;
    }
  }

  private track<T extends THREE.Texture>(tex: T): T {
    this.allTextures.push(tex);
    return tex;
  }

  private createGrayRoughnessTex(field: Float32Array, minR: number, maxR: number, repeatX = 1, repeatY = 1): THREE.DataTexture {
    const buf = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
    for (let i = 0; i < field.length; i++) {
      const val = clampByte((minR + field[i]! * (maxR - minR)) * 255);
      const idx = i * 4;
      buf[idx] = val;
      buf[idx + 1] = val;
      buf[idx + 2] = val;
      buf[idx + 3] = 255;
    }
    return this.track(makeDataTexture(buf, TEX_SIZE, THREE.NoColorSpace, this.anisotropy, repeatX, repeatY));
  }

  private buildGrassSet(): PbrTextureSet {
    const macro = periodicFbmField(TEX_SIZE, [4, 8, 16, 32], [0.45, 0.3, 0.15, 0.1], 11);
    const blades = periodicFbmField(TEX_SIZE, [32, 64, 128], [0.5, 0.3, 0.2], 29);
    const height = new Float32Array(TEX_SIZE * TEX_SIZE);
    const albedo = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
    const rough = new Float32Array(TEX_SIZE * TEX_SIZE);

    for (let i = 0; i < height.length; i++) {
      const m = macro[i]!;
      const b = blades[i]!;
      const h = m * 0.45 + b * 0.55;
      height[i] = h;
      rough[i] = 1 - b * 0.55;

      // Rich organic meadow greens + subtle warm clover speckles
      const r = 68 + m * 36 + b * 24;
      const g = 128 + m * 46 + b * 36;
      const bl = 58 + m * 18 + b * 16;
      const idx = i * 4;
      albedo[idx] = clampByte(r);
      albedo[idx + 1] = clampByte(g);
      albedo[idx + 2] = clampByte(bl);
      albedo[idx + 3] = 255;
    }

    return {
      map: this.track(makeDataTexture(albedo, TEX_SIZE, THREE.SRGBColorSpace, this.anisotropy)),
      normalMap: this.track(makeDataTexture(sobelNormalBuffer(height, TEX_SIZE, 2.2), TEX_SIZE, THREE.NoColorSpace, this.anisotropy)),
      roughnessMap: this.createGrayRoughnessTex(rough, 0.72, 0.94),
    };
  }

  private buildRockSet(): PbrTextureSet {
    const strata = periodicFbmField(TEX_SIZE, [4, 8, 24, 64], [0.4, 0.3, 0.2, 0.1], 47);
    const cracks = periodicFbmField(TEX_SIZE, [12, 32, 96], [0.4, 0.35, 0.25], 63);
    const height = new Float32Array(TEX_SIZE * TEX_SIZE);
    const albedo = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
    const rough = new Float32Array(TEX_SIZE * TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      const band = Math.sin((y / TEX_SIZE) * Math.PI * 12) * 0.5 + 0.5;
      for (let x = 0; x < TEX_SIZE; x++) {
        const i = y * TEX_SIZE + x;
        const s = strata[i]!;
        const c = cracks[i]!;
        const ridge = Math.abs(c - 0.5) * 2;
        const h = s * 0.55 + band * 0.2 + ridge * 0.25;
        height[i] = h;
        rough[i] = 1 - ridge * 0.45;

        const base = 76 + h * 58;
        const mossTint = s > 0.68 ? (s - 0.68) * 60 : 0;
        const idx = i * 4;
        albedo[idx] = clampByte(base * 0.92 - mossTint * 0.3);
        albedo[idx + 1] = clampByte(base * 0.96 + mossTint);
        albedo[idx + 2] = clampByte(base * 0.91);
        albedo[idx + 3] = 255;
      }
    }

    return {
      map: this.track(makeDataTexture(albedo, TEX_SIZE, THREE.SRGBColorSpace, this.anisotropy)),
      normalMap: this.track(makeDataTexture(sobelNormalBuffer(height, TEX_SIZE, 3.4), TEX_SIZE, THREE.NoColorSpace, this.anisotropy)),
      roughnessMap: this.createGrayRoughnessTex(rough, 0.76, 0.96),
    };
  }

  private buildBallastSet(): PbrTextureSet {
    const gravel = periodicFbmField(TEX_SIZE, [16, 48, 96, 128], [0.2, 0.32, 0.28, 0.2], 89);
    const height = new Float32Array(TEX_SIZE * TEX_SIZE);
    const albedo = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
    const rough = new Float32Array(TEX_SIZE * TEX_SIZE);

    for (let i = 0; i < gravel.length; i++) {
      const g = gravel[i]!;
      const pebble = Math.min(1, Math.max(0, (g - 0.25) * 1.55));
      height[i] = pebble;
      rough[i] = 1 - pebble * 0.35;

      const idx = i * 4;
      albedo[idx] = clampByte(66 + pebble * 64);
      albedo[idx + 1] = clampByte(65 + pebble * 60);
      albedo[idx + 2] = clampByte(69 + pebble * 58);
      albedo[idx + 3] = 255;
    }

    return {
      map: this.track(makeDataTexture(albedo, TEX_SIZE, THREE.SRGBColorSpace, this.anisotropy)),
      normalMap: this.track(makeDataTexture(sobelNormalBuffer(height, TEX_SIZE, 4.2), TEX_SIZE, THREE.NoColorSpace, this.anisotropy)),
      roughnessMap: this.createGrayRoughnessTex(rough, 0.84, 0.97),
    };
  }

  private buildSteelSet(): PbrTextureSet {
    const brush = periodicFbmField(TEX_SIZE, [8, 32, 64], [0.35, 0.4, 0.25], 103);
    const height = new Float32Array(TEX_SIZE * TEX_SIZE);
    const albedo = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
    const rough = new Float32Array(TEX_SIZE * TEX_SIZE);
    const metal = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);

    for (let y = 0; y < TEX_SIZE; y++) {
      const streak = Math.sin((y / TEX_SIZE) * Math.PI * 64) * 0.5 + 0.5;
      for (let x = 0; x < TEX_SIZE; x++) {
        const i = y * TEX_SIZE + x;
        const b = brush[i]!;
        const h = b * 0.65 + streak * 0.35;
        height[i] = h;
        rough[i] = 0.25 + (1 - h) * 0.75;

        const val = 152 + h * 58;
        const idx = i * 4;
        albedo[idx] = clampByte(val * 0.95);
        albedo[idx + 1] = clampByte(val * 0.98);
        albedo[idx + 2] = clampByte(val * 1.03);
        albedo[idx + 3] = 255;

        const mByte = clampByte((0.78 + h * 0.16) * 255);
        metal[idx] = mByte;
        metal[idx + 1] = mByte;
        metal[idx + 2] = mByte;
        metal[idx + 3] = 255;
      }
    }

    return {
      map: this.track(makeDataTexture(albedo, TEX_SIZE, THREE.SRGBColorSpace, this.anisotropy)),
      normalMap: this.track(makeDataTexture(sobelNormalBuffer(height, TEX_SIZE, 1.5), TEX_SIZE, THREE.NoColorSpace, this.anisotropy)),
      roughnessMap: this.createGrayRoughnessTex(rough, 0.22, 0.44),
      metalnessMap: this.track(makeDataTexture(metal, TEX_SIZE, THREE.NoColorSpace, this.anisotropy)),
    };
  }

  private buildWoodSet(): PbrTextureSet {
    const grain = periodicFbmField(TEX_SIZE, [4, 16, 48], [0.45, 0.35, 0.2], 137);
    const height = new Float32Array(TEX_SIZE * TEX_SIZE);
    const albedo = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
    const rough = new Float32Array(TEX_SIZE * TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      const plankSeam = y % 128 < 5 ? 0.15 : 1.0;
      const plankShift = Math.floor(y / 128) % 2 === 0 ? 1.0 : 0.88;
      for (let x = 0; x < TEX_SIZE; x++) {
        const i = y * TEX_SIZE + x;
        const g = grain[i]!;
        const fiber = Math.sin((y / TEX_SIZE) * Math.PI * 36 + g * 5.2) * 0.5 + 0.5;
        const h = (fiber * 0.65 + g * 0.35) * plankSeam;
        height[i] = h;
        rough[i] = plankSeam < 0.5 ? 0.96 : 0.55 + (1 - fiber) * 0.45;

        const shade = (0.7 + h * 0.34) * plankShift;
        const idx = i * 4;
        albedo[idx] = clampByte(150 * shade);
        albedo[idx + 1] = clampByte(98 * shade);
        albedo[idx + 2] = clampByte(62 * shade);
        albedo[idx + 3] = 255;
      }
    }

    return {
      map: this.track(makeDataTexture(albedo, TEX_SIZE, THREE.SRGBColorSpace, this.anisotropy)),
      normalMap: this.track(makeDataTexture(sobelNormalBuffer(height, TEX_SIZE, 2.8), TEX_SIZE, THREE.NoColorSpace, this.anisotropy)),
      roughnessMap: this.createGrayRoughnessTex(rough, 0.72, 0.94),
    };
  }

  private buildBarkSet(): PbrTextureSet {
    const noise = periodicFbmField(TEX_SIZE, [8, 24, 64], [0.45, 0.35, 0.2], 163);
    const height = new Float32Array(TEX_SIZE * TEX_SIZE);
    const albedo = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
    const rough = new Float32Array(TEX_SIZE * TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      for (let x = 0; x < TEX_SIZE; x++) {
        const i = y * TEX_SIZE + x;
        const n = noise[i]!;
        const furrow = Math.sin((x / TEX_SIZE) * Math.PI * 28 + n * 3.8) * 0.5 + 0.5;
        const h = furrow * 0.7 + n * 0.3;
        height[i] = h;
        rough[i] = 1 - furrow * 0.25;

        const moss = n > 0.72 ? (n - 0.72) * 85 : 0;
        const idx = i * 4;
        albedo[idx] = clampByte(72 + h * 54 - moss * 0.4);
        albedo[idx + 1] = clampByte(48 + h * 36 + moss);
        albedo[idx + 2] = clampByte(35 + h * 26);
        albedo[idx + 3] = 255;
      }
    }

    return {
      map: this.track(makeDataTexture(albedo, TEX_SIZE, THREE.SRGBColorSpace, this.anisotropy)),
      normalMap: this.track(makeDataTexture(sobelNormalBuffer(height, TEX_SIZE, 3.6), TEX_SIZE, THREE.NoColorSpace, this.anisotropy)),
      roughnessMap: this.createGrayRoughnessTex(rough, 0.82, 0.96),
    };
  }

  private buildFabricSet(): PbrTextureSet {
    const wear = periodicFbmField(TEX_SIZE, [8, 24], [0.6, 0.4], 197);
    const height = new Float32Array(TEX_SIZE * TEX_SIZE);
    const albedo = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
    const rough = new Float32Array(TEX_SIZE * TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      const wy = Math.sin((y / TEX_SIZE) * Math.PI * 96) * 0.5 + 0.5;
      for (let x = 0; x < TEX_SIZE; x++) {
        const wx = Math.sin((x / TEX_SIZE) * Math.PI * 96) * 0.5 + 0.5;
        const i = y * TEX_SIZE + x;
        const weave = (wx + wy) * 0.5;
        const h = weave * 0.75 + wear[i]! * 0.25;
        height[i] = h;
        rough[i] = 0.5 + (1 - weave) * 0.5;

        const shade = 216 + h * 34;
        const idx = i * 4;
        albedo[idx] = clampByte(shade);
        albedo[idx + 1] = clampByte(shade);
        albedo[idx + 2] = clampByte(shade);
        albedo[idx + 3] = 255;
      }
    }

    return {
      map: this.track(makeDataTexture(albedo, TEX_SIZE, THREE.SRGBColorSpace, this.anisotropy, 4, 4)),
      normalMap: this.track(makeDataTexture(sobelNormalBuffer(height, TEX_SIZE, 1.35), TEX_SIZE, THREE.NoColorSpace, this.anisotropy, 4, 4)),
      roughnessMap: this.createGrayRoughnessTex(rough, 0.58, 0.84, 4, 4),
    };
  }

  private buildWaterSet(isWaterfall: boolean): PbrTextureSet {
    const waveA = periodicFbmField(TEX_SIZE, [6, 12, 24, 48], [0.4, 0.3, 0.2, 0.1], isWaterfall ? 241 : 223);
    const height = new Float32Array(TEX_SIZE * TEX_SIZE);
    const albedo = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
    const rough = new Float32Array(TEX_SIZE * TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      for (let x = 0; x < TEX_SIZE; x++) {
        const i = y * TEX_SIZE + x;
        const w = waveA[i]!;
        const ripple = isWaterfall
          ? Math.sin((x / TEX_SIZE) * Math.PI * 20 + w * 4) * 0.5 + 0.5
          : Math.sin((x / TEX_SIZE) * Math.PI * 10 + (y / TEX_SIZE) * Math.PI * 14 + w * 5) * 0.5 + 0.5;
        const h = w * 0.55 + ripple * 0.45;
        height[i] = h;
        const crest = Math.max(0, (h - 0.66) * 2.9);
        rough[i] = crest * 0.85;

        const idx = i * 4;
        if (isWaterfall) {
          albedo[idx] = clampByte(48 + crest * 195 + h * 35);
          albedo[idx + 1] = clampByte(186 + crest * 65 + h * 35);
          albedo[idx + 2] = clampByte(226 + crest * 29);
        } else {
          albedo[idx] = clampByte(22 + crest * 180 + h * 26);
          albedo[idx + 1] = clampByte(142 + crest * 98 + h * 42);
          albedo[idx + 2] = clampByte(174 + crest * 76 + h * 38);
        }
        albedo[idx + 3] = 255;
      }
    }

    return {
      map: this.track(makeDataTexture(albedo, TEX_SIZE, THREE.SRGBColorSpace, this.anisotropy, isWaterfall ? 2 : 3, isWaterfall ? 4 : 5)),
      normalMap: this.track(makeDataTexture(sobelNormalBuffer(height, TEX_SIZE, isWaterfall ? 2.4 : 2.1), TEX_SIZE, THREE.NoColorSpace, this.anisotropy, isWaterfall ? 2 : 3, isWaterfall ? 4 : 5)),
      roughnessMap: this.createGrayRoughnessTex(rough, 0.05, 0.28, isWaterfall ? 2 : 3, isWaterfall ? 4 : 5),
    };
  }

  private buildFoliageLeafCard(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = TEX_SIZE;
    canvas.height = TEX_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Draw crisp overlapping botanical leaf cluster inside circular canopy silhouette
    const leaves = 68;
    for (let i = 0; i < leaves; i++) {
      const ang = i * 2.39996;
      const rad = Math.sqrt((i + 0.5) / leaves) * 182;
      const cx = 256 + Math.cos(ang) * rad;
      const cy = 256 + Math.sin(ang) * rad;
      const rx = 44 + (i % 5) * 8;
      const ry = 22 + (i % 4) * 5;
      const shade = 0.72 + (i % 7) * 0.06;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang + ((i % 3) - 1) * 0.35);
      const grad = ctx.createLinearGradient(-rx, 0, rx, 0);
      grad.addColorStop(0, `rgb(${Math.round(178 * shade)}, ${Math.round(216 * shade)}, ${Math.round(172 * shade)})`);
      grad.addColorStop(0.55, `rgb(${Math.round(218 * shade)}, ${Math.round(244 * shade)}, ${Math.round(206 * shade)})`);
      grad.addColorStop(1, `rgb(${Math.round(240 * shade)}, ${Math.round(255 * shade)}, ${Math.round(226 * shade)})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle central leaf midrib
      ctx.strokeStyle = 'rgba(248, 255, 232, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.75, 0);
      ctx.lineTo(rx * 0.75, 0);
      ctx.stroke();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.anisotropy;
    return this.track(tex);
  }

  private buildGrassTuftCard(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = TEX_SIZE;
    canvas.height = TEX_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
    const bladeCount = 19;
    for (let i = 0; i < bladeCount; i++) {
      const t = i / (bladeCount - 1);
      const baseX = 76 + t * 360;
      const lean = (t - 0.5) * 170 + Math.sin(i * 1.9) * 28;
      const topY = 48 + Math.abs(t - 0.5) * 140 + (i % 3) * 26;
      const w = 18 + (i % 3) * 4;

      const grad = ctx.createLinearGradient(baseX, 512, baseX + lean, topY);
      grad.addColorStop(0, '#c6e5b8');
      grad.addColorStop(0.55, '#e2f5d3');
      grad.addColorStop(1, '#f7ffea');
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(baseX - w * 0.5, 512);
      ctx.quadraticCurveTo(baseX + lean * 0.35 - w * 0.3, (512 + topY) * 0.5, baseX + lean, topY);
      ctx.quadraticCurveTo(baseX + lean * 0.35 + w * 0.3, (512 + topY) * 0.5, baseX + w * 0.5, 512);
      ctx.closePath();
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.anisotropy = this.anisotropy;
    return this.track(tex);
  }

  public dispose(): void {
    for (const tex of this.allTextures) {
      tex.dispose();
    }
    this.allTextures.length = 0;
  }
}

export function enhanceTerrainMaterial(
  material: THREE.MeshStandardMaterial,
  rockSet: PbrTextureSet,
  uTime: { value: number },
): void {
  material.customProgramCacheKey = () => 'redstone_terrain_triplanar_v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRockAlbedo = { value: rockSet.map };
    shader.uniforms.uRockNormal = { value: rockSet.normalMap };
    shader.uniforms.uMacroTime = uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNorm;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 terrainWp = modelMatrix * vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  terrainWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
#endif
vTerrainWorldPos = terrainWp.xyz;
vec3 localN = normalize(objectNormal);
#ifdef USE_INSTANCING
  localN = normalize(mat3(instanceMatrix) * localN);
#endif
vTerrainWorldNorm = normalize(mat3(modelMatrix) * localN);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uRockAlbedo;
uniform sampler2D uRockNormal;
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNorm;

float terrainHash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float terrainNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = terrainHash2(i);
  float b = terrainHash2(i + vec2(1.0, 0.0));
  float c = terrainHash2(i + vec2(0.0, 1.0));
  float d = terrainHash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float macroA = terrainNoise2(vTerrainWorldPos.xz * 0.045);
float macroB = terrainNoise2(vTerrainWorldPos.xz * 0.14 + vec2(17.3, 9.1));
float macroMix = macroA * 0.65 + macroB * 0.35;
diffuseColor.rgb *= mix(vec3(0.84, 0.89, 0.82), vec3(1.13, 1.09, 0.96), macroMix);

// Triplanar cliff rock projection on steep slopes
float slopeMask = smoothstep(0.82, 0.56, abs(vTerrainWorldNorm.y));
if (slopeMask > 0.01) {
  vec3 blendW = abs(vTerrainWorldNorm);
  blendW = pow(blendW, vec3(3.0));
  blendW /= max(blendW.x + blendW.y + blendW.z, 0.0001);
  vec2 uvX = vTerrainWorldPos.zy * 0.14;
  vec2 uvY = vTerrainWorldPos.xz * 0.14;
  vec2 uvZ = vTerrainWorldPos.xy * 0.14;
  vec3 rockCol =
    texture2D(uRockAlbedo, uvX).rgb * blendW.x +
    texture2D(uRockAlbedo, uvY).rgb * blendW.y +
    texture2D(uRockAlbedo, uvZ).rgb * blendW.z;
  diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, slopeMask);
}`,
      );
  };
  material.needsUpdate = true;
}

export function enhanceWindSwayMaterial(
  material: THREE.MeshStandardMaterial,
  uTime: { value: number },
  swayAmplitude = 0.08,
): void {
  material.customProgramCacheKey = () => `redstone_wind_${swayAmplitude.toFixed(2)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uTime;
    shader.uniforms.uWindAmp = { value: swayAmplitude };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWindTime;
uniform float uWindAmp;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 windBasePos = modelMatrix * vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  windBasePos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
#endif
float windWeight = smoothstep(0.05, 0.9, uv.y);
float gust = sin(uWindTime * 2.1 + windBasePos.x * 0.28 + windBasePos.z * 0.22)
           + 0.45 * cos(uWindTime * 3.7 - windBasePos.z * 0.41);
transformed.x += gust * uWindAmp * windWeight;
transformed.z += gust * uWindAmp * 0.55 * windWeight;`,
      );
  };
  material.needsUpdate = true;
}

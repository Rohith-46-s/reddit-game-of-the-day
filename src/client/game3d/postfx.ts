import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BlendedAtmosphereState, PostFxMode } from './quality';

const BiomeGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTint: { value: new THREE.Vector3(1.02, 1.01, 0.98) },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.06 },
    uVignette: { value: 0.16 },
    uBoostBlur: { value: 0.0 },
    uGrain: { value: 0.013 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 uTint;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uBoostBlur;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;

    float gradeHash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 17.3) * 43758.5453);
    }

    void main() {
      vec2 center = vUv - vec2(0.5);
      float dist = length(center);

      vec4 sample0 = texture2D(tDiffuse, vUv);
      vec3 col = sample0.rgb;

      // Subtle radial speed blur during turbo boost (concentrated toward screen rim)
      if (uBoostBlur > 0.005) {
        float rim = smoothstep(0.18, 0.68, dist) * uBoostBlur;
        vec2 stepVec = center * rim * 0.022;
        vec3 accum = col;
        accum += texture2D(tDiffuse, clamp(vUv - stepVec * 0.5, 0.0, 1.0)).rgb;
        accum += texture2D(tDiffuse, clamp(vUv - stepVec * 1.0, 0.0, 1.0)).rgb;
        accum += texture2D(tDiffuse, clamp(vUv - stepVec * 1.5, 0.0, 1.0)).rgb;
        col = mix(col, accum * 0.25, 0.68);
      }

      // Shadow-preserving contrast & saturation around mid-grey luminance
      float lumaIn = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = smoothstep(0.01, 0.18, lumaIn);
      vec3 contrasted = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);
      col = mix(col, contrasted, shadowMask);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col *= uTint;

      // Subtle atmospheric vignette
      float vig = smoothstep(0.32, 0.85, dist);
      col *= 1.0 - vig * uVignette;

      // Very light film grain to prevent sky/fog banding
      float noise = (gradeHash(vUv * 512.0) - 0.5) * uGrain;
      col = max(vec3(0.0), col + noise);

      gl_FragColor = vec4(col, sample0.a);
    }
  `,
};

export class PostFXManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private gtaoPass: GTAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;

  private mode: PostFxMode = 'off';
  private width = 1280;
  private height = 720;
  private pixelRatio = 1;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    initialMode: PostFxMode,
    width: number,
    height: number,
    pixelRatio: number,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = pixelRatio;
    this.setMode(initialMode);
  }

  public getMode(): PostFxMode {
    return this.mode;
  }

  public setMode(mode: PostFxMode): void {
    if (this.mode === mode && (mode === 'off' || this.composer !== null)) {
      return;
    }
    this.mode = mode;
    this.disposeComposer();
    if (mode === 'off') return;

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    if (mode === 'high') {
      const halfW = Math.max(2, Math.floor(this.width * this.pixelRatio * 0.5));
      const halfH = Math.max(2, Math.floor(this.height * this.pixelRatio * 0.5));
      this.gtaoPass = new GTAOPass(this.scene, this.camera, halfW, halfH);
      this.gtaoPass.output = GTAOPass.OUTPUT.Default;
      this.gtaoPass.blendIntensity = 0.58;
      this.gtaoPass.updateGtaoMaterial({
        radius: 0.72,
        distanceExponent: 1.55,
        thickness: 0.9,
        scale: 1.0,
        samples: 8,
      });
      this.gtaoPass.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3,
        radius: 3,
        rings: 2,
        samples: 8,
      });
      this.composer.addPass(this.gtaoPass);
    }

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(2, Math.floor(this.width * 0.5)), Math.max(2, Math.floor(this.height * 0.5))),
      0.28, // restrained strength
      0.38, // tight halo radius
      1.06, // threshold > 1.0: only HDR emissive crystals, lamps & sun rim bloom
    );
    this.composer.addPass(this.bloomPass);

    this.gradePass = new ShaderPass(BiomeGradeShader);
    this.composer.addPass(this.gradePass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.syncHalfResPasses();
  }

  private syncHalfResPasses(): void {
    if (this.gtaoPass) {
      const halfW = Math.max(2, Math.floor(this.width * this.pixelRatio * 0.5));
      const halfH = Math.max(2, Math.floor(this.height * this.pixelRatio * 0.5));
      this.gtaoPass.setSize(halfW, halfH);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(
        Math.max(2, Math.floor(this.width * 0.5)),
        Math.max(2, Math.floor(this.height * 0.5)),
      );
    }
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = pixelRatio;
    if (!this.composer) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(this.width, this.height);
    this.syncHalfResPasses();
  }

  public update(elapsed: number, atmosphere: BlendedAtmosphereState, boostBlur: number): void {
    if (!this.gradePass) return;
    const u = this.gradePass.uniforms;
    (u.uTint!.value as THREE.Vector3).copy(atmosphere.gradeTint);
    u.uContrast!.value = atmosphere.gradeContrast;
    u.uSaturation!.value = atmosphere.gradeSaturation;
    u.uVignette!.value = atmosphere.vignetteStrength;
    u.uBoostBlur!.value = boostBlur;
    u.uTime!.value = elapsed;
  }

  public render(): void {
    if (this.mode === 'off' || !this.composer) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.composer.render();
  }

  private disposeComposer(): void {
    this.renderPass?.dispose?.();
    this.gtaoPass?.dispose?.();
    this.bloomPass?.dispose?.();
    this.gradePass?.dispose?.();
    this.outputPass?.dispose?.();
    this.composer?.dispose();
    this.renderPass = null;
    this.gtaoPass = null;
    this.bloomPass = null;
    this.gradePass = null;
    this.outputPass = null;
    this.composer = null;
  }

  public dispose(): void {
    this.disposeComposer();
  }
}

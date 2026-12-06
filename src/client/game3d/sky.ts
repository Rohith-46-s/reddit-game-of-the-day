import * as THREE from 'three';
import { BIOME_ATMOSPHERE, BlendedAtmosphereState, IblProfileKey } from './quality';

const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTime;
uniform float uCavernFade;

varying vec3 vWorldDir;

float skyHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = skyHash(i);
  float b = skyHash(i + vec2(1.0, 0.0));
  float c = skyHash(i + vec2(0.0, 1.0));
  float d = skyHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float skyFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * skyNoise(p);
    p = p * 2.03 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float h = dir.y;

  // Vertical sky-to-horizon-to-ground gradient
  vec3 col;
  if (h >= 0.0) {
    float t = pow(clamp(h, 0.0, 1.0), 0.52);
    col = mix(uHorizon, uZenith, t);
  } else {
    float g = pow(clamp(-h, 0.0, 1.0), 0.48);
    col = mix(uHorizon, uGround, g);
  }

  // Sun halo & crisp solar disc above horizon (fades inside caverns/tunnels)
  float openMask = 1.0 - clamp(uCavernFade, 0.0, 1.0);
  float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
  float corona = pow(sunCos, 10.0) * 0.28 + pow(sunCos, 64.0) * 0.42;
  float disc = smoothstep(0.9987, 0.99945, sunCos);
  col += uSunColor * (corona + disc * 2.6) * openMask * smoothstep(-0.08, 0.08, h);

  // Soft sunlit procedural cloud wisps in upper hemisphere
  if (h > 0.02 && openMask > 0.02) {
    vec2 cloudUv = dir.xz / (h + 0.22) * 1.45 + vec2(uTime * 0.0085, uTime * 0.004);
    float cDensity = skyFbm(cloudUv);
    float cMask = smoothstep(0.50, 0.78, cDensity) * smoothstep(0.02, 0.22, h) * (1.0 - smoothstep(0.75, 0.98, h));
    vec3 cloudColor = mix(uHorizon * 1.06, vec3(1.0, 0.98, 0.93) * max(uSunColor, vec3(0.75)), 0.55 + pow(sunCos, 6.0) * 0.45);
    col = mix(col, cloudColor, cMask * 0.55 * openMask);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

export class SkyAtmosphere {
  public readonly domeMesh: THREE.Mesh;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly domeGeo: THREE.SphereGeometry;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly iblCache = new Map<IblProfileKey, THREE.Texture>();
  private activeIblKey: IblProfileKey | null = null;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.domeGeo = new THREE.SphereGeometry(920, 32, 18);
    this.domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(BIOME_ATMOSPHERE.meadow.skyZenith) },
        uHorizon: { value: new THREE.Color(BIOME_ATMOSPHERE.meadow.skyHorizon) },
        uGround: { value: new THREE.Color(BIOME_ATMOSPHERE.meadow.skyGround) },
        uSunDir: { value: new THREE.Vector3(0.55, 0.56, 0.62).normalize() },
        uSunColor: { value: new THREE.Color(BIOME_ATMOSPHERE.meadow.sunColor) },
        uTime: { value: 0 },
        uCavernFade: { value: 0 },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.domeMesh = new THREE.Mesh(this.domeGeo, this.domeMat);
    this.domeMesh.frustumCulled = false;
    this.domeMesh.renderOrder = -10;
    scene.add(this.domeMesh);

    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileCubemapShader();

    // Warm default meadow & cavern IBL textures immediately without RoomEnvironment
    this.ensureIblProfile('meadow');
    this.ensureIblProfile('cavern');
    this.applyIblToScene(scene, 'meadow');
  }

  private ensureIblProfile(key: IblProfileKey): THREE.Texture {
    const cached = this.iblCache.get(key);
    if (cached) return cached;

    const specKey = key === 'cavern' ? 'crystal-cave' : key;
    const spec = BIOME_ATMOSPHERE[specKey] ?? BIOME_ATMOSPHERE.meadow;

    const envScene = new THREE.Scene();
    const envSphereGeo = new THREE.SphereGeometry(20, 24, 14);
    const envMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(spec.skyZenith) },
        uHorizon: { value: new THREE.Color(spec.skyHorizon) },
        uGround: { value: new THREE.Color(spec.skyGround) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.62, 0.6).normalize() },
        uSunColor: { value: new THREE.Color(spec.sunColor).multiplyScalar(key === 'cavern' ? 0.55 : 1.35) },
        uTime: { value: 0 },
        uCavernFade: { value: spec.cavernFactor },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
    });
    const skySphere = new THREE.Mesh(envSphereGeo, envMat);
    envScene.add(skySphere);

    // Subtle warm ground bounce card + cool top bounce inside PMREM
    const sunOrbGeo = new THREE.SphereGeometry(1.5, 10, 8);
    const sunOrbMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(spec.sunColor).multiplyScalar(key === 'cavern' ? 0.8 : 3.2),
    });
    const sunOrb = new THREE.Mesh(sunOrbGeo, sunOrbMat);
    sunOrb.position.set(8, 10, 8);
    envScene.add(sunOrb);

    const rt = this.pmremGenerator.fromScene(envScene, 0.04);
    envSphereGeo.dispose();
    envMat.dispose();
    sunOrbGeo.dispose();
    sunOrbMat.dispose();

    this.iblCache.set(key, rt.texture);
    return rt.texture;
  }

  public applyIblToScene(scene: THREE.Scene, key: IblProfileKey): void {
    if (this.activeIblKey === key) return;
    this.activeIblKey = key;
    scene.environment = this.ensureIblProfile(key);
    scene.environmentIntensity = key === 'cavern' ? 0.62 : 0.82;
  }

  public update(
    elapsed: number,
    cameraPos: THREE.Vector3,
    atmosphere: BlendedAtmosphereState,
    scene: THREE.Scene,
  ): void {
    this.domeMesh.position.copy(cameraPos);
    const u = this.domeMat.uniforms;
    (u.uZenith!.value as THREE.Color).copy(atmosphere.skyZenith);
    (u.uHorizon!.value as THREE.Color).copy(atmosphere.skyHorizon);
    (u.uGround!.value as THREE.Color).copy(atmosphere.skyGround);
    (u.uSunDir!.value as THREE.Vector3).copy(atmosphere.sunDir);
    (u.uSunColor!.value as THREE.Color).copy(atmosphere.sunColor);
    u.uTime!.value = elapsed;
    u.uCavernFade!.value = atmosphere.cavernFactor;

    this.applyIblToScene(scene, atmosphere.iblProfile);
  }

  public dispose(): void {
    this.domeGeo.dispose();
    this.domeMat.dispose();
    for (const tex of this.iblCache.values()) {
      tex.dispose();
    }
    this.iblCache.clear();
    this.pmremGenerator.dispose();
  }
}

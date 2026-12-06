import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EndlessObstacleKind } from './endlessTrack';

export interface MergePart {
  geo: THREE.BufferGeometry;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  keepSource?: boolean;
}

export type HurdleMaterialKey =
  | 'wood'
  | 'darkWood'
  | 'stone'
  | 'trunk'
  | 'moss'
  | 'iron'
  | 'rail'
  | 'hazardRed'
  | 'hazardAmber'
  | 'crystalAmber'
  | 'flumeWall'
  | 'foam'
  | 'waterfall';

export interface HurdleKitPart {
  geo: THREE.BufferGeometry;
  matKey: HurdleMaterialKey;
  castShadow: boolean;
}

export type HurdleKitMap = Record<EndlessObstacleKind, HurdleKitPart[]>;

const UP = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
const _t = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _mtx = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _eul = new THREE.Euler();
const _scl = new THREE.Vector3();

export function normalizeAndMergeParts(parts: MergePart[], track?: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    const src = part.geo;
    const nonIdx = src.index ? src.toNonIndexed() : src.clone();

    if (!nonIdx.getAttribute('normal')) {
      nonIdx.computeVertexNormals();
    }
    const posAttr = nonIdx.getAttribute('position');
    if (posAttr && !nonIdx.getAttribute('uv')) {
      nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
    }

    for (const key of Object.keys(nonIdx.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        nonIdx.deleteAttribute(key);
      }
    }

    _pos.set(...(part.pos ?? [0, 0, 0]));
    _eul.set(...(part.rot ?? [0, 0, 0]));
    _quat.setFromEuler(_eul);
    _scl.set(...(part.scale ?? [1, 1, 1]));
    _mtx.compose(_pos, _quat, _scl);
    nonIdx.applyMatrix4(_mtx);
    prepared.push(nonIdx);

    if (!part.keepSource) {
      src.dispose();
    }
  }

  const merged = mergeGeometries(prepared, false) ?? new THREE.BoxGeometry(0.1, 0.1, 0.1);
  for (const g of prepared) g.dispose();
  merged.computeBoundingSphere();
  if (track) track.push(merged);
  return merged;
}

export interface SweptProfileOptions {
  samples: number;
  profile: ReadonlyArray<readonly [number, number]>; // ordered clockwise in (right, up) for outward FrontSide normals
  closed: boolean;
  uRepeat?: number;
  vRepeat?: number;
  getLateralOffset?: (u: number) => number;
  getScaleX?: (u: number) => number;
}

/**
 * Sweeps a 2D cross-section along a CatmullRomCurve3 using upright track framing (no Frenet twist flips).
 * Each profile edge uses dedicated vertex pairs so bevels, flanges, and rail crowns retain crisp hard normals.
 */
export function buildSweptProfileGeometry(
  curve: THREE.CatmullRomCurve3,
  opts: SweptProfileOptions,
): THREE.BufferGeometry {
  const { samples, profile, closed, uRepeat = 1, vRepeat = 10, getLateralOffset, getScaleX } = opts;
  const edgeCount = closed ? profile.length : profile.length - 1;
  const stride = edgeCount * 2;
  const ringVerts = (samples + 1) * stride;

  const positions = new Float32Array(ringVerts * 3);
  const uvs = new Float32Array(ringVerts * 2);
  const indices: number[] = [];

  // Compute normalized profile perimeter distance for clean transverse UVs
  const edgeStarts: number[] = [];
  const edgeEnds: number[] = [];
  let perim = 0;
  for (let e = 0; e < edgeCount; e++) {
    const a = profile[e]!;
    const b = profile[(e + 1) % profile.length]!;
    edgeStarts.push(perim);
    perim += Math.hypot(b[0] - a[0], b[1] - a[1]);
    edgeEnds.push(perim);
  }
  const invPerim = perim > 0.0001 ? uRepeat / perim : 1;

  let ptrPos = 0;
  let ptrUv = 0;
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    curve.getPointAt(u, _p);
    curve.getTangentAt(u, _t).normalize();
    _r.crossVectors(_t, UP);
    if (_r.lengthSq() < 0.0001) _r.set(1, 0, 0);
    else _r.normalize();
    _u.crossVectors(_r, _t).normalize();

    const latOff = getLateralOffset ? getLateralOffset(u) : 0;
    const scaleX = getScaleX ? getScaleX(u) : 1;
    const cx = _p.x + _r.x * latOff;
    const cy = _p.y + _r.y * latOff;
    const cz = _p.z + _r.z * latOff;

    for (let e = 0; e < edgeCount; e++) {
      const a = profile[e]!;
      const b = profile[(e + 1) % profile.length]!;

      const ax = a[0] * scaleX;
      const ay = a[1];
      positions[ptrPos++] = cx + _r.x * ax + _u.x * ay;
      positions[ptrPos++] = cy + _r.y * ax + _u.y * ay;
      positions[ptrPos++] = cz + _r.z * ax + _u.z * ay;
      uvs[ptrUv++] = edgeStarts[e]! * invPerim;
      uvs[ptrUv++] = u * vRepeat;

      const bx = b[0] * scaleX;
      const by = b[1];
      positions[ptrPos++] = cx + _r.x * bx + _u.x * by;
      positions[ptrPos++] = cy + _r.y * bx + _u.y * by;
      positions[ptrPos++] = cz + _r.z * bx + _u.z * by;
      uvs[ptrUv++] = edgeEnds[e]! * invPerim;
      uvs[ptrUv++] = u * vRepeat;
    }

    if (i < samples) {
      const row0 = i * stride;
      const row1 = (i + 1) * stride;
      for (let e = 0; e < edgeCount; e++) {
        const a0 = row0 + e * 2;
        const b0 = a0 + 1;
        const a1 = row1 + e * 2;
        const b1 = a1 + 1;
        indices.push(a0, b0, a1, b0, b1, a1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Vignoles / flat-bottom I-beam steel rail cross-section (in meters relative to rail center).
 * Top running crown sits at y = -0.085 (flush with wheel tread bottom), foot base at y = -0.250.
 */
export const I_BEAM_RAIL_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [-0.064, -0.085],
  [0.064, -0.085],
  [0.082, -0.102],
  [0.082, -0.132],
  [0.030, -0.148],
  [0.030, -0.214],
  [0.108, -0.228],
  [0.108, -0.250],
  [-0.108, -0.250],
  [-0.108, -0.228],
  [-0.030, -0.214],
  [-0.030, -0.148],
  [-0.082, -0.132],
  [-0.082, -0.102],
];

/** Sloped trapezoidal crushed-gravel ballast bed embedding lower half of timber sleepers. */
export const BALLAST_PRISM_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [-2.52, -0.76],
  [-1.58, -0.268],
  [1.58, -0.268],
  [2.52, -0.76],
];

/** Sculpted Wonderla flume channel cross-section (flat concrete apron, flared curved trough & splash lips). */
export const WATER_FLUME_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [-2.82, -0.72],
  [-2.62, 0.94],
  [-2.20, 1.00],
  [-2.10, 0.68],
  [-1.78, -0.08],
  [1.78, -0.08],
  [2.10, 0.68],
  [2.20, 1.00],
  [2.62, 0.94],
  [2.82, -0.72],
];

/** Flume foam crest lip ribbons on left and right upper rim walls. */
export const WATER_FLUME_FOAM_LEFT: ReadonlyArray<readonly [number, number]> = [
  [-2.22, 0.96],
  [-2.12, 1.04],
  [-1.96, 1.02],
  [-1.94, 0.88],
];

export const WATER_FLUME_FOAM_RIGHT: ReadonlyArray<readonly [number, number]> = [
  [1.94, 0.88],
  [1.96, 1.02],
  [2.12, 1.04],
  [2.22, 0.96],
];

/** Heavy timber bridge deck + twin longitudinal track stringer box profile. */
export const BRIDGE_DECK_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [-2.36, -0.66],
  [-2.36, -0.34],
  [2.36, -0.34],
  [2.36, -0.66],
];

/** Swept continuous iron bridge guardrail beams (top rail). */
export const BRIDGE_GUARD_PROFILE_LEFT: ReadonlyArray<readonly [number, number]> = [
  [-2.24, 0.62],
  [-2.12, 0.62],
  [-2.12, 0.48],
  [-2.24, 0.48],
];

export const BRIDGE_GUARD_PROFILE_RIGHT: ReadonlyArray<readonly [number, number]> = [
  [2.12, 0.62],
  [2.24, 0.62],
  [2.24, 0.48],
  [2.12, 0.48],
];

export interface SharedTrackGeos {
  sleeperGeo: THREE.BufferGeometry;
  tiePlateSpikeGeo: THREE.BufferGeometry;
  fishplateGeo: THREE.BufferGeometry;
  bridgePostGeo: THREE.BufferGeometry;
  bridgeCapGeo: THREE.BufferGeometry;
  bridgeXBraceGeo: THREE.BufferGeometry;
  bridgePierGeo: THREE.BufferGeometry;
  bridgeStanchionGeo: THREE.BufferGeometry;
  milepostFrameGeo: THREE.BufferGeometry;
  milepostSignGeo: THREE.BufferGeometry;
  medalArchFrameGeo: THREE.BufferGeometry;
  medalArchBannerGeo: THREE.BufferGeometry;
  debrisGeo: THREE.BufferGeometry;
}

export function createSharedTrackGeos(track: THREE.BufferGeometry[]): SharedTrackGeos {
  // Beveled weathered timber sleeper (top at local y = +0.10, bottom at -0.10)
  const sleeperGeo = normalizeAndMergeParts(
    [
      { geo: new THREE.BoxGeometry(2.96, 0.17, 0.44), pos: [0, -0.015, 0] },
      { geo: new THREE.BoxGeometry(2.86, 0.035, 0.34), pos: [0, 0.082, 0] },
    ],
    track,
  );

  // Twin iron tie plates + 4 domed rail spike heads per sleeper (top at y = 0 => -0.25 world relative)
  const plateSpikeParts: MergePart[] = [];
  for (const side of [-1, 1]) {
    const cx = side * 0.94;
    plateSpikeParts.push({ geo: new THREE.BoxGeometry(0.35, 0.026, 0.36), pos: [cx, 0.013, 0] });
    for (const sx of [-0.12, 0.12]) {
      for (const sz of [-0.1, 0.1]) {
        plateSpikeParts.push({
          geo: new THREE.CylinderGeometry(0.024, 0.03, 0.044, 6),
          pos: [cx + sx, 0.036, sz],
        });
      }
    }
  }
  const tiePlateSpikeGeo = normalizeAndMergeParts(plateSpikeParts, track);

  // Twin bolted rail-joint fishplates straddling inner/outer web on both rails at rail joints
  const fishplateParts: MergePart[] = [];
  for (const side of [-1, 1]) {
    const cx = side * 0.94;
    for (const webSide of [-1, 1]) {
      fishplateParts.push({
        geo: new THREE.BoxGeometry(0.046, 0.084, 0.56),
        pos: [cx + webSide * 0.052, 0.075, 0],
      });
      for (const bz of [-0.18, -0.06, 0.06, 0.18]) {
        fishplateParts.push({
          geo: new THREE.CylinderGeometry(0.019, 0.019, 0.04, 6),
          pos: [cx + webSide * 0.078, 0.075, bz],
          rot: [0, 0, Math.PI / 2],
        });
      }
    }
  }
  const fishplateGeo = normalizeAndMergeParts(fishplateParts, track);

  // Bridge trestle bent unit geometries (vertical/battered post scaled by gorge height)
  const bridgePostGeo = normalizeAndMergeParts(
    [
      { geo: new THREE.BoxGeometry(0.38, 1.0, 0.38), pos: [-1.88, 0, 0], rot: [0, 0, -0.06] },
      { geo: new THREE.BoxGeometry(0.38, 1.0, 0.38), pos: [1.88, 0, 0], rot: [0, 0, 0.06] },
      { geo: new THREE.BoxGeometry(0.3, 1.0, 0.3), pos: [-0.88, 0, 0] },
      { geo: new THREE.BoxGeometry(0.3, 1.0, 0.3), pos: [0.88, 0, 0] },
    ],
    track,
  );

  const bridgeCapGeo = normalizeAndMergeParts(
    [
      { geo: new THREE.BoxGeometry(4.76, 0.34, 0.54), pos: [0, 0, 0] },
      { geo: new THREE.BoxGeometry(4.36, 0.24, 0.32), pos: [0, -2.6, 0] },
    ],
    track,
  );

  const bridgeXBraceGeo = normalizeAndMergeParts(
    [
      { geo: new THREE.BoxGeometry(0.2, 4.9, 0.18), pos: [0, 0, 0], rot: [0, 0, 0.72] },
      { geo: new THREE.BoxGeometry(0.2, 4.9, 0.18), pos: [0, 0, 0], rot: [0, 0, -0.72] },
    ],
    track,
  );

  const bridgePierGeo = normalizeAndMergeParts(
    [
      { geo: new THREE.CylinderGeometry(0.72, 0.96, 1.35, 8), pos: [-1.98, 0, 0] },
      { geo: new THREE.CylinderGeometry(0.72, 0.96, 1.35, 8), pos: [1.98, 0, 0] },
    ],
    track,
  );

  const bridgeStanchionGeo = normalizeAndMergeParts(
    [
      { geo: new THREE.BoxGeometry(0.14, 1.05, 0.14), pos: [-2.18, 0.16, 0] },
      { geo: new THREE.BoxGeometry(0.14, 1.05, 0.14), pos: [2.18, 0.16, 0] },
    ],
    track,
  );

  // Trackside 100 m Milepost frame + angled sign plane
  const milepostFrameGeo = normalizeAndMergeParts(
    [
      { geo: new THREE.BoxGeometry(0.22, 2.35, 0.22), pos: [0, 0.9, 0] },
      { geo: new THREE.BoxGeometry(1.18, 0.72, 0.14), pos: [0, 1.88, 0.04] },
      { geo: new THREE.BoxGeometry(0.42, 0.26, 0.42), pos: [0, -0.18, 0] },
    ],
    track,
  );
  const milepostSignGeo = new THREE.PlaneGeometry(1.06, 0.6);
  milepostSignGeo.translate(0, 1.88, 0.12);
  track.push(milepostSignGeo);

  // Medal Gantry Archway frame (clearance 3.95 m so max jump 3.89 m always passes cleanly underneath!)
  const medalArchFrameGeo = normalizeAndMergeParts(
    [
      { geo: new THREE.BoxGeometry(0.36, 4.75, 0.36), pos: [-3.05, 2.15, 0] },
      { geo: new THREE.BoxGeometry(0.36, 4.75, 0.36), pos: [3.05, 2.15, 0] },
      { geo: new THREE.BoxGeometry(6.75, 0.42, 0.42), pos: [0, 4.46, 0] },
      { geo: new THREE.BoxGeometry(0.24, 1.15, 0.24), pos: [-2.45, 3.92, 0], rot: [0, 0, -0.68] },
      { geo: new THREE.BoxGeometry(0.24, 1.15, 0.24), pos: [2.45, 3.92, 0], rot: [0, 0, 0.68] },
      { geo: new THREE.BoxGeometry(3.5, 1.06, 0.26), pos: [0, 4.55, 0.06] },
    ],
    track,
  );
  const medalArchBannerGeo = new THREE.PlaneGeometry(3.3, 0.92);
  medalArchBannerGeo.translate(0, 4.55, 0.21);
  track.push(medalArchBannerGeo);

  // Ballistic fracture chunk (chamfered plank/stone shard for crash & collapsing-arch bursts)
  const debrisGeo = new THREE.BoxGeometry(0.32, 0.11, 0.18);
  track.push(debrisGeo);

  return {
    sleeperGeo,
    tiePlateSpikeGeo,
    fishplateGeo,
    bridgePostGeo,
    bridgeCapGeo,
    bridgeXBraceGeo,
    bridgePierGeo,
    bridgeStanchionGeo,
    milepostFrameGeo,
    milepostSignGeo,
    medalArchFrameGeo,
    medalArchBannerGeo,
    debrisGeo,
  };
}

export function buildSharedHurdleKits(
  track: THREE.BufferGeometry[],
  foliageCanopyGeo: THREE.BufferGeometry,
): HurdleKitMap {
  // 1. Low Wooden Saw-Horse Barrier (Jump! minY=0, maxY=1.05)
  const lowBarrier: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(3.26, 0.38, 0.28), pos: [0, 0.56, 0] },
          { geo: new THREE.BoxGeometry(3.18, 0.2, 0.24), pos: [0, 0.16, 0] },
          { geo: new THREE.BoxGeometry(0.22, 1.25, 0.24), pos: [-1.42, 0.34, 0.12], rot: [0.16, 0, 0] },
          { geo: new THREE.BoxGeometry(0.22, 1.25, 0.24), pos: [-1.42, 0.34, -0.12], rot: [-0.16, 0, 0] },
          { geo: new THREE.BoxGeometry(0.22, 1.25, 0.24), pos: [1.42, 0.34, 0.12], rot: [0.16, 0, 0] },
          { geo: new THREE.BoxGeometry(0.22, 1.25, 0.24), pos: [1.42, 0.34, -0.12], rot: [-0.16, 0, 0] },
        ],
        track,
      ),
      matKey: 'wood',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.28, 0.24, 0.34), pos: [-1.42, 0.92, 0] },
          { geo: new THREE.BoxGeometry(0.28, 0.24, 0.34), pos: [1.42, 0.92, 0] },
          { geo: new THREE.BoxGeometry(0.26, 0.16, 0.36), pos: [-0.55, 0.56, 0] },
          { geo: new THREE.BoxGeometry(0.26, 0.16, 0.36), pos: [0.55, 0.56, 0] },
        ],
        track,
      ),
      matKey: 'iron',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(3.34, 0.16, 0.34), pos: [0, 0.92, 0] },
          { geo: new THREE.OctahedronGeometry(0.14, 0), pos: [-1.42, 1.08, 0] },
          { geo: new THREE.OctahedronGeometry(0.14, 0), pos: [1.42, 1.08, 0] },
        ],
        track,
      ),
      matKey: 'hazardAmber',
      castShadow: false,
    },
  ];

  // 2. Broken Railway Gap (Jump! minY=0, maxY=0.96)
  const brokenRail: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(1.15, 0.2, 0.42), pos: [-0.85, -0.22, -0.55], rot: [0.1, 0.24, -0.22] },
          { geo: new THREE.BoxGeometry(1.15, 0.2, 0.42), pos: [0.9, -0.2, 0.5], rot: [-0.12, -0.22, 0.24] },
        ],
        track,
      ),
      matKey: 'darkWood',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.16, 0.16, 1.25), pos: [-0.94, 0.22, 0.55], rot: [0.42, -0.14, 0] },
          { geo: new THREE.BoxGeometry(0.16, 0.16, 1.25), pos: [0.94, 0.25, 0.55], rot: [0.46, 0.16, 0] },
          { geo: new THREE.BoxGeometry(0.16, 0.16, 1.15), pos: [-0.94, 0.16, -0.62], rot: [-0.36, 0.12, 0] },
          { geo: new THREE.BoxGeometry(0.16, 0.16, 1.15), pos: [0.94, 0.18, -0.62], rot: [-0.38, -0.14, 0] },
        ],
        track,
      ),
      matKey: 'rail',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.09, 0.11, 1.12, 8), pos: [-1.35, 0.44, -0.82] },
          { geo: new THREE.CylinderGeometry(0.09, 0.11, 1.12, 8), pos: [1.35, 0.44, -0.82] },
          { geo: new THREE.BoxGeometry(3.05, 0.08, 0.24), pos: [0, 0.06, -0.92] },
        ],
        track,
      ),
      matKey: 'hazardAmber',
      castShadow: false,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(2.96, 0.1, 1.8), pos: [0, -0.06, 0] },
          { geo: new THREE.OctahedronGeometry(0.2, 0), pos: [-1.35, 1.06, -0.82] },
          { geo: new THREE.OctahedronGeometry(0.2, 0), pos: [1.35, 1.06, -0.82] },
        ],
        track,
      ),
      matKey: 'hazardRed',
      castShadow: false,
    },
  ];

  // 3. Low Stone & Timber Overhead Gantry (Duck! minY=1.18, maxY=3.2)
  const overheadBeam: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.56, 2.55, 0.56), pos: [-1.76, 0.92, 0] },
          { geo: new THREE.BoxGeometry(0.56, 2.55, 0.56), pos: [1.76, 0.92, 0] },
          { geo: new THREE.BoxGeometry(0.76, 0.42, 0.76), pos: [-1.76, -0.2, 0] },
          { geo: new THREE.BoxGeometry(0.76, 0.42, 0.76), pos: [1.76, -0.2, 0] },
        ],
        track,
      ),
      matKey: 'stone',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(3.86, 0.52, 0.58), pos: [0, 1.68, 0] },
          { geo: new THREE.BoxGeometry(0.24, 0.72, 0.24), pos: [-1.32, 1.38, 0], rot: [0, 0, -0.75] },
          { geo: new THREE.BoxGeometry(0.24, 0.72, 0.24), pos: [1.32, 1.38, 0], rot: [0, 0, 0.75] },
        ],
        track,
      ),
      matKey: 'wood',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(3.62, 0.16, 0.64), pos: [0, 1.32, 0] },
          { geo: new THREE.OctahedronGeometry(0.14, 0), pos: [-0.95, 1.24, 0.34] },
          { geo: new THREE.OctahedronGeometry(0.14, 0), pos: [0.95, 1.24, 0.34] },
        ],
        track,
      ),
      matKey: 'hazardRed',
      castShadow: false,
    },
  ];

  // 4. Hanging Stalactites (Duck! minY=1.18, maxY=3.4)
  const hangingStalactite: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(3.8, 0.58, 0.92), pos: [0, 2.74, 0] },
          { geo: new THREE.ConeGeometry(0.38, 0.95, 6), pos: [-1.18, 2.1, 0.08], rot: [Math.PI, 0.2, 0] },
          { geo: new THREE.ConeGeometry(0.42, 1.05, 6), pos: [0.0, 2.08, -0.06], rot: [Math.PI, 0.5, 0] },
          { geo: new THREE.ConeGeometry(0.38, 0.95, 6), pos: [1.18, 2.1, 0.08], rot: [Math.PI, -0.2, 0] },
        ],
        track,
      ),
      matKey: 'stone',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.ConeGeometry(0.26, 1.22, 6), pos: [-1.05, 1.84, 0], rot: [Math.PI, 0, 0] },
          { geo: new THREE.ConeGeometry(0.3, 1.32, 6), pos: [-0.35, 1.88, 0.05], rot: [Math.PI, 0.4, 0] },
          { geo: new THREE.ConeGeometry(0.3, 1.32, 6), pos: [0.35, 1.88, -0.05], rot: [Math.PI, 0.8, 0] },
          { geo: new THREE.ConeGeometry(0.26, 1.22, 6), pos: [1.05, 1.84, 0], rot: [Math.PI, 0.2, 0] },
        ],
        track,
      ),
      matKey: 'crystalAmber',
      castShadow: false,
    },
  ];

  // 5. Fallen Forest Trunk (Steer! halfWidth=0.42, minY=0, maxY=2.85)
  const fallenTree: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.3, 0.44, 2.75, 8), pos: [0, 1.15, 0], rot: [0.06, 0, 0.16] },
          { geo: new THREE.CylinderGeometry(0.14, 0.22, 0.85, 6), pos: [-0.24, 1.85, 0.18], rot: [0.45, 0.2, 0.65] },
          { geo: new THREE.CylinderGeometry(0.16, 0.24, 0.65, 6), pos: [0.16, 0.02, -0.22], rot: [-0.8, 0, -0.5] },
        ],
        track,
      ),
      matKey: 'trunk',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: foliageCanopyGeo, pos: [-0.14, 2.38, 0.05], scale: [0.32, 0.34, 0.32], keepSource: true },
          { geo: foliageCanopyGeo, pos: [-0.38, 2.15, 0.34], rot: [0, 0.8, 0], scale: [0.22, 0.22, 0.22], keepSource: true },
        ],
        track,
      ),
      matKey: 'moss',
      castShadow: false,
    },
  ];

  // 6. Rock Spire Formation (Steer! halfWidth=0.42, minY=0, maxY=2.95)
  const rockFormation: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.DodecahedronGeometry(0.68, 0), pos: [0, 0.38, 0], scale: [1.0, 0.9, 1.05] },
          { geo: new THREE.DodecahedronGeometry(0.52, 0), pos: [0.04, 1.24, -0.05], rot: [0.2, 0.6, 0.1] },
          { geo: new THREE.ConeGeometry(0.42, 1.28, 6), pos: [0, 2.15, 0], rot: [0, 0.3, -0.08] },
        ],
        track,
      ),
      matKey: 'stone',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.OctahedronGeometry(0.24, 0), pos: [0, 2.86, 0] },
          { geo: new THREE.ConeGeometry(0.14, 0.48, 5), pos: [0.28, 1.56, 0.22], rot: [0.35, 0, -0.45] },
        ],
        track,
      ),
      matKey: 'hazardRed',
      castShadow: false,
    },
  ];

  // 7. Stalled Mine Equipment Ore Cart (Steer! halfWidth=0.42, minY=0, maxY=2.75)
  const mineEquipment: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.9, 0.92, 1.42), pos: [0, 0.72, 0] },
          { geo: new THREE.CylinderGeometry(0.2, 0.2, 0.96, 10), pos: [0, 0.14, -0.46], rot: [0, 0, Math.PI / 2] },
          { geo: new THREE.CylinderGeometry(0.2, 0.2, 0.96, 10), pos: [0, 0.14, 0.46], rot: [0, 0, Math.PI / 2] },
          { geo: new THREE.BoxGeometry(0.98, 0.14, 1.5), pos: [0, 0.3, 0] },
        ],
        track,
      ),
      matKey: 'iron',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.96, 0.16, 1.48), pos: [0, 1.24, 0] },
          { geo: new THREE.OctahedronGeometry(0.18, 0), pos: [0, 2.28, 0.44] },
        ],
        track,
      ),
      matKey: 'hazardAmber',
      castShadow: false,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.ConeGeometry(0.32, 0.78, 6), pos: [0, 1.72, -0.08] },
          { geo: new THREE.ConeGeometry(0.24, 0.56, 6), pos: [0.22, 1.54, 0.28], rot: [0.2, 0.5, -0.24] },
          { geo: new THREE.ConeGeometry(0.22, 0.52, 6), pos: [-0.22, 1.52, 0.2], rot: [-0.2, 0.2, 0.28] },
        ],
        track,
      ),
      matKey: 'crystalAmber',
      castShadow: false,
    },
  ];

  // 8. Swinging Ore Pendulum (Time Steer! halfWidth=0.40, minY=0, maxY=2.8)
  const movingCart: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.06, 0.06, 1.65, 8), pos: [0, 2.55, 0] },
          { geo: new THREE.BoxGeometry(0.46, 0.28, 0.46), pos: [0, 1.98, 0] },
        ],
        track,
      ),
      matKey: 'iron',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.42, 0.42, 1.45, 12), pos: [0, 1.05, 0] },
          { geo: new THREE.SphereGeometry(0.42, 10, 8), pos: [0, 0.34, 0] },
        ],
        track,
      ),
      matKey: 'hazardRed',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.TorusGeometry(0.45, 0.085, 6, 14), pos: [0, 1.45, 0], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.TorusGeometry(0.45, 0.085, 6, 14), pos: [0, 0.65, 0], rot: [Math.PI / 2, 0, 0] },
        ],
        track,
      ),
      matKey: 'hazardAmber',
      castShadow: false,
    },
  ];

  // 9. Collapsing Timber Brace (Steer! halfWidth=0.42, minY=0, maxY=2.85)
  const collapsingArch: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.46, 2.65, 0.46), pos: [0, 1.08, 0], rot: [0.12, 0, 0.14] },
          { geo: new THREE.BoxGeometry(0.24, 1.45, 0.24), pos: [-0.26, 0.55, 0.18], rot: [-0.22, 0, -0.45] },
        ],
        track,
      ),
      matKey: 'wood',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.56, 0.16, 0.56), pos: [0.06, 1.45, 0.08], rot: [0.12, 0, 0.14] },
          { geo: new THREE.BoxGeometry(0.54, 0.16, 0.54), pos: [-0.04, 0.65, -0.02], rot: [0.12, 0, 0.14] },
        ],
        track,
      ),
      matKey: 'iron',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.DodecahedronGeometry(0.58, 0), pos: [0.14, 2.38, 0.12], scale: [1.1, 0.72, 1.1] },
        ],
        track,
      ),
      matKey: 'stone',
      castShadow: true,
    },
  ];

  // 10. Whirlpool Buoy (Steer! halfWidth=0.42, minY=0, maxY=2.75)
  const waterBuoy: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.4, 0.48, 1.55, 10), pos: [0, 0.88, 0] },
          { geo: new THREE.CylinderGeometry(0.18, 0.36, 0.55, 8), pos: [0, 1.88, 0] },
        ],
        track,
      ),
      matKey: 'hazardRed',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.TorusGeometry(0.52, 0.11, 8, 16), pos: [0, 0.22, 0], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.CylinderGeometry(0.44, 0.44, 0.22, 10), pos: [0, 1.12, 0] },
        ],
        track,
      ),
      matKey: 'foam',
      castShadow: false,
    },
    {
      geo: normalizeAndMergeParts(
        [{ geo: new THREE.SphereGeometry(0.22, 10, 8), pos: [0, 2.25, 0] }],
        track,
      ),
      matKey: 'hazardAmber',
      castShadow: false,
    },
  ];

  // 11. Low Hydro Splash Gate (Duck! minY=1.18, maxY=3.2)
  const waterGate: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.2, 0.24, 2.65, 8), pos: [-1.82, 1.05, 0] },
          { geo: new THREE.CylinderGeometry(0.2, 0.24, 2.65, 8), pos: [1.82, 1.05, 0] },
          { geo: new THREE.BoxGeometry(3.86, 0.56, 0.52), pos: [0, 1.68, 0] },
          { geo: new THREE.BoxGeometry(3.86, 0.3, 0.44), pos: [0, 2.86, 0] },
        ],
        track,
      ),
      matKey: 'flumeWall',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(3.66, 0.16, 0.56), pos: [0, 1.32, 0] },
          { geo: new THREE.OctahedronGeometry(0.14, 0), pos: [-1.45, 1.24, 0.3] },
          { geo: new THREE.OctahedronGeometry(0.14, 0), pos: [1.45, 1.24, 0.3] },
        ],
        track,
      ),
      matKey: 'hazardRed',
      castShadow: false,
    },
    {
      geo: normalizeAndMergeParts(
        [{ geo: new THREE.PlaneGeometry(3.4, 0.96), pos: [0, 2.34, 0] }],
        track,
      ),
      matKey: 'waterfall',
      castShadow: false,
    },
  ];

  return {
    'low-barrier': lowBarrier,
    'broken-rail': brokenRail,
    'overhead-beam': overheadBeam,
    'hanging-stalactite': hangingStalactite,
    'fallen-tree': fallenTree,
    'rock-formation': rockFormation,
    'mine-equipment': mineEquipment,
    'moving-cart': movingCart,
    'collapsing-arch': collapsingArch,
    'water-buoy': waterBuoy,
    'water-gate': waterGate,
  };
}

export function createMilepostLabelTexture(
  title: string,
  accent: 'standard' | 'bronze' | 'silver' | 'gold',
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const palettes = {
    standard: { bg: '#201814', border: '#e2a854', text: '#fff7e6', tag: 'DISTANCE' },
    bronze: { bg: '#2f1a10', border: '#e38d53', text: '#ffdfbf', tag: 'BRONZE MEDAL' },
    silver: { bg: '#1c2430', border: '#dce7f5', text: '#f1f7ff', tag: 'SILVER MEDAL' },
    gold: { bg: '#2f2108', border: '#ffd54f', text: '#fff5bf', tag: 'GOLD MEDAL' },
  } as const;
  const p = palettes[accent];

  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = p.border;
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, 488, 232);

  ctx.fillStyle = p.border;
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(p.tag, 256, 72);

  ctx.fillStyle = p.text;
  ctx.font = '900 84px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, 256, 166);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

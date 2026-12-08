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
  | 'hazardJump'
  | 'hazardDuck'
  | 'hazardSteer'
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

export interface SharedHazardCueGeos {
  upChevronGeo: THREE.BufferGeometry;
  downChevronGeo: THREE.BufferGeometry;
  sideArrowGeo: THREE.BufferGeometry;
  floorRingGeo: THREE.BufferGeometry;
  labelPlaneGeo: THREE.BufferGeometry;
}

function buildExtrudedShapeGeo(
  points: ReadonlyArray<readonly [number, number]>,
  depth: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i]![0], points[i]![1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  geo.center();
  return geo;
}

export function createHazardCueGeos(track: THREE.BufferGeometry[]): SharedHazardCueGeos {
  // Bold upward chevron (▲)
  const upChevronGeo = buildExtrudedShapeGeo(
    [
      [0, 0.42],
      [0.52, -0.14],
      [0.34, -0.34],
      [0, 0.06],
      [-0.34, -0.34],
      [-0.52, -0.14],
    ],
    0.12,
  );
  track.push(upChevronGeo);

  // Bold downward chevron (▼)
  const downChevronGeo = buildExtrudedShapeGeo(
    [
      [0, -0.42],
      [-0.52, 0.14],
      [-0.34, 0.34],
      [0, -0.06],
      [0.34, 0.34],
      [0.52, 0.14],
    ],
    0.12,
  );
  track.push(downChevronGeo);

  // Bold sideways track-floor arrow pointing +X (rotate Y by Math.PI for -X left)
  const sideArrowGeo = buildExtrudedShapeGeo(
    [
      [0.64, 0],
      [0.12, 0.44],
      [0.12, 0.18],
      [-0.64, 0.18],
      [-0.64, -0.18],
      [0.12, -0.18],
      [0.12, -0.44],
    ],
    0.12,
  );
  sideArrowGeo.rotateX(-Math.PI / 2);
  track.push(sideArrowGeo);

  // Flat track-pad strip for ground telegraph markers
  const floorRingGeo = new THREE.BoxGeometry(2.36, 0.06, 0.46);
  track.push(floorRingGeo);

  // High-contrast label plaque facing +Z
  const labelPlaneGeo = new THREE.PlaneGeometry(1.68, 0.56);
  track.push(labelPlaneGeo);

  return {
    upChevronGeo,
    downChevronGeo,
    sideArrowGeo,
    floorRingGeo,
    labelPlaneGeo,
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
          { geo: new THREE.BoxGeometry(3.38, 0.22, 0.38), pos: [0, 0.92, 0] },
          { geo: new THREE.OctahedronGeometry(0.16, 0), pos: [-1.42, 1.12, 0] },
          { geo: new THREE.OctahedronGeometry(0.16, 0), pos: [1.42, 1.12, 0] },
        ],
        track,
      ),
      matKey: 'hazardJump',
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
          { geo: new THREE.CylinderGeometry(0.1, 0.12, 1.16, 8), pos: [-1.35, 0.44, -0.82] },
          { geo: new THREE.CylinderGeometry(0.1, 0.12, 1.16, 8), pos: [1.35, 0.44, -0.82] },
          { geo: new THREE.BoxGeometry(3.15, 0.16, 0.3), pos: [0, 0.1, -0.92] },
          { geo: new THREE.OctahedronGeometry(0.22, 0), pos: [-1.35, 1.08, -0.82] },
          { geo: new THREE.OctahedronGeometry(0.22, 0), pos: [1.35, 1.08, -0.82] },
        ],
        track,
      ),
      matKey: 'hazardJump',
      castShadow: false,
    },
  ];

  // 3. Low Stone & Timber Overhead Gantry (Duck! minY=1.18, maxY=4.2 - jump blocked!)
  const overheadBeam: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.56, 4.1, 0.58), pos: [-1.76, 1.82, 0] },
          { geo: new THREE.BoxGeometry(0.56, 4.1, 0.58), pos: [1.76, 1.82, 0] },
          { geo: new THREE.BoxGeometry(0.76, 0.42, 0.76), pos: [-1.76, -0.2, 0] },
          { geo: new THREE.BoxGeometry(0.76, 0.42, 0.76), pos: [1.76, -0.2, 0] },
          { geo: new THREE.BoxGeometry(3.96, 1.35, 0.52), pos: [0, 3.22, 0] },
        ],
        track,
      ),
      matKey: 'stone',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(3.86, 0.62, 0.6), pos: [0, 1.72, 0] },
          { geo: new THREE.BoxGeometry(3.86, 0.55, 0.56), pos: [0, 2.34, 0] },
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
          { geo: new THREE.BoxGeometry(3.74, 0.22, 0.66), pos: [0, 1.28, 0] },
          { geo: new THREE.OctahedronGeometry(0.16, 0), pos: [-0.95, 1.18, 0.34] },
          { geo: new THREE.OctahedronGeometry(0.16, 0), pos: [0.95, 1.18, 0.34] },
        ],
        track,
      ),
      matKey: 'hazardDuck',
      castShadow: false,
    },
  ];

  // 4. Hanging Stalactites (Duck! minY=1.18, maxY=4.2 - solid stone lintel blocks jumping)
  const hangingStalactite: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(3.92, 1.78, 0.94), pos: [0, 3.2, 0] },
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
          { geo: new THREE.ConeGeometry(0.28, 1.26, 6), pos: [-1.05, 1.82, 0], rot: [Math.PI, 0, 0] },
          { geo: new THREE.ConeGeometry(0.32, 1.36, 6), pos: [-0.35, 1.86, 0.05], rot: [Math.PI, 0.4, 0] },
          { geo: new THREE.ConeGeometry(0.32, 1.36, 6), pos: [0.35, 1.86, -0.05], rot: [Math.PI, 0.8, 0] },
          { geo: new THREE.ConeGeometry(0.28, 1.26, 6), pos: [1.05, 1.82, 0], rot: [Math.PI, 0.2, 0] },
          { geo: new THREE.BoxGeometry(3.64, 0.16, 0.68), pos: [0, 2.26, 0] },
        ],
        track,
      ),
      matKey: 'hazardDuck',
      castShadow: false,
    },
  ];

  // 5. Fallen Forest Trunk (Steer! halfWidth=0.42, minY=0, maxY=4.2)
  const fallenTree: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.3, 0.46, 3.75, 8), pos: [0, 1.65, 0], rot: [0.05, 0, 0.1] },
          { geo: new THREE.CylinderGeometry(0.14, 0.22, 0.85, 6), pos: [-0.24, 2.25, 0.18], rot: [0.45, 0.2, 0.65] },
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
          { geo: foliageCanopyGeo, pos: [-0.14, 3.35, 0.05], scale: [0.34, 0.36, 0.34], keepSource: true },
          { geo: foliageCanopyGeo, pos: [-0.38, 2.75, 0.34], rot: [0, 0.8, 0], scale: [0.24, 0.24, 0.24], keepSource: true },
        ],
        track,
      ),
      matKey: 'moss',
      castShadow: false,
    },
    {
      geo: normalizeAndMergeParts(
        [{ geo: new THREE.CylinderGeometry(0.45, 0.47, 0.26, 10), pos: [-0.08, 1.32, 0.04], rot: [0.05, 0, 0.1] }],
        track,
      ),
      matKey: 'hazardSteer',
      castShadow: false,
    },
  ];

  // 6. Rock Spire Formation (Steer! halfWidth=0.42, minY=0, maxY=4.2)
  const rockFormation: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.DodecahedronGeometry(0.68, 0), pos: [0, 0.38, 0], scale: [1.0, 0.9, 1.05] },
          { geo: new THREE.DodecahedronGeometry(0.56, 0), pos: [0.04, 1.45, -0.05], rot: [0.2, 0.6, 0.1] },
          { geo: new THREE.ConeGeometry(0.46, 2.15, 6), pos: [0, 2.85, 0], rot: [0, 0.3, -0.06] },
        ],
        track,
      ),
      matKey: 'stone',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.OctahedronGeometry(0.28, 0), pos: [0, 3.88, 0] },
          { geo: new THREE.TorusGeometry(0.5, 0.08, 6, 12), pos: [0, 1.38, 0], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.ConeGeometry(0.14, 0.48, 5), pos: [0.28, 1.76, 0.22], rot: [0.35, 0, -0.45] },
        ],
        track,
      ),
      matKey: 'hazardSteer',
      castShadow: false,
    },
  ];

  // 7. Stalled Mine Equipment Ore Cart + Tall Ore Stack (Steer! halfWidth=0.42, minY=0, maxY=4.2)
  const mineEquipment: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.9, 1.05, 1.42), pos: [0, 0.78, 0] },
          { geo: new THREE.BoxGeometry(0.76, 1.25, 1.12), pos: [0, 1.92, 0] },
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
          { geo: new THREE.BoxGeometry(0.96, 0.2, 1.48), pos: [0, 1.32, 0] },
          { geo: new THREE.BoxGeometry(0.82, 0.18, 1.16), pos: [0, 2.52, 0] },
        ],
        track,
      ),
      matKey: 'hazardSteer',
      castShadow: false,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.ConeGeometry(0.32, 1.12, 6), pos: [0, 3.18, -0.08] },
          { geo: new THREE.ConeGeometry(0.24, 0.72, 6), pos: [0.22, 2.92, 0.28], rot: [0.2, 0.5, -0.24] },
          { geo: new THREE.ConeGeometry(0.22, 0.66, 6), pos: [-0.22, 2.88, 0.2], rot: [-0.2, 0.2, 0.28] },
        ],
        track,
      ),
      matKey: 'crystalAmber',
      castShadow: false,
    },
  ];

  // 8. Swinging Ore Pendulum (Time Steer! halfWidth=0.40, minY=0, maxY=4.2)
  const movingCart: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.08, 0.08, 2.45, 8), pos: [0, 2.95, 0] },
          { geo: new THREE.BoxGeometry(0.5, 0.34, 0.5), pos: [0, 2.25, 0] },
        ],
        track,
      ),
      matKey: 'iron',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.42, 0.42, 1.75, 12), pos: [0, 1.22, 0] },
          { geo: new THREE.SphereGeometry(0.42, 10, 8), pos: [0, 0.34, 0] },
        ],
        track,
      ),
      matKey: 'hazardSteer',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.TorusGeometry(0.46, 0.09, 6, 14), pos: [0, 1.65, 0], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.TorusGeometry(0.46, 0.09, 6, 14), pos: [0, 0.75, 0], rot: [Math.PI / 2, 0, 0] },
        ],
        track,
      ),
      matKey: 'hazardRed',
      castShadow: false,
    },
  ];

  // 9. Collapsing Timber Brace (Steer! halfWidth=0.42, minY=0, maxY=4.2)
  const collapsingArch: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.48, 3.65, 0.48), pos: [0, 1.58, 0], rot: [0.08, 0, 0.1] },
          { geo: new THREE.BoxGeometry(0.24, 1.65, 0.24), pos: [-0.26, 0.62, 0.18], rot: [-0.22, 0, -0.45] },
        ],
        track,
      ),
      matKey: 'wood',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(0.6, 0.22, 0.6), pos: [0.06, 1.55, 0.08], rot: [0.08, 0, 0.1] },
          { geo: new THREE.BoxGeometry(0.58, 0.22, 0.58), pos: [-0.04, 0.65, -0.02], rot: [0.08, 0, 0.1] },
        ],
        track,
      ),
      matKey: 'hazardSteer',
      castShadow: false,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.DodecahedronGeometry(0.62, 0), pos: [0.12, 3.38, 0.12], scale: [1.1, 0.85, 1.1] },
        ],
        track,
      ),
      matKey: 'stone',
      castShadow: true,
    },
  ];

  // 10. Whirlpool Buoy Beacon (Steer! halfWidth=0.42, minY=0, maxY=4.2)
  const waterBuoy: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.4, 0.48, 2.25, 10), pos: [0, 1.18, 0] },
          { geo: new THREE.CylinderGeometry(0.2, 0.36, 1.15, 8), pos: [0, 2.75, 0] },
        ],
        track,
      ),
      matKey: 'hazardSteer',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.TorusGeometry(0.54, 0.12, 8, 16), pos: [0, 0.24, 0], rot: [Math.PI / 2, 0, 0] },
          { geo: new THREE.CylinderGeometry(0.46, 0.46, 0.24, 10), pos: [0, 1.32, 0] },
        ],
        track,
      ),
      matKey: 'foam',
      castShadow: false,
    },
    {
      geo: normalizeAndMergeParts(
        [{ geo: new THREE.SphereGeometry(0.26, 10, 8), pos: [0, 3.48, 0] }],
        track,
      ),
      matKey: 'hazardRed',
      castShadow: false,
    },
  ];

  // 11. Low Hydro Splash Gate (Duck! minY=1.18, maxY=4.2 - tall top baffle blocks jumping)
  const waterGate: HurdleKitPart[] = [
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.CylinderGeometry(0.22, 0.26, 4.1, 8), pos: [-1.82, 1.82, 0] },
          { geo: new THREE.CylinderGeometry(0.22, 0.26, 4.1, 8), pos: [1.82, 1.82, 0] },
          { geo: new THREE.BoxGeometry(3.86, 0.64, 0.54), pos: [0, 1.72, 0] },
          { geo: new THREE.BoxGeometry(3.86, 1.15, 0.48), pos: [0, 3.25, 0] },
        ],
        track,
      ),
      matKey: 'flumeWall',
      castShadow: true,
    },
    {
      geo: normalizeAndMergeParts(
        [
          { geo: new THREE.BoxGeometry(3.72, 0.22, 0.6), pos: [0, 1.28, 0] },
          { geo: new THREE.OctahedronGeometry(0.16, 0), pos: [-1.45, 1.18, 0.32] },
          { geo: new THREE.OctahedronGeometry(0.16, 0), pos: [1.45, 1.18, 0.32] },
        ],
        track,
      ),
      matKey: 'hazardDuck',
      castShadow: false,
    },
    {
      geo: normalizeAndMergeParts(
        [{ geo: new THREE.PlaneGeometry(3.4, 1.15), pos: [0, 2.38, 0] }],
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

export function createHazardLabelTexture(
  actionText: 'JUMP' | 'DUCK' | 'STEER',
  accentCss: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0c1220';
  ctx.fillRect(0, 0, 256, 96);

  ctx.strokeStyle = accentCss;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 84);

  ctx.fillStyle = accentCss;
  ctx.font = '900 48px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(actionText, 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface SharedStoryGeos {
  keyBodyGeo: THREE.BufferGeometry;
  keyHaloGeo: THREE.TorusGeometry;
  keyBeamGeo: THREE.CylinderGeometry;
  gatePillarGeo: THREE.CylinderGeometry;
  gateArchGeo: THREE.BoxGeometry;
  gateLockOrbGeo: THREE.OctahedronGeometry;
  gateLockRingGeo: THREE.TorusGeometry;
  gateBannerGeo: THREE.PlaneGeometry;
}

export function createStoryGeos(track: THREE.BufferGeometry[]): SharedStoryGeos {
  const bow = new THREE.TorusGeometry(0.34, 0.09, 10, 18);
  bow.translate(0, 0.44, 0);
  const collar = new THREE.CylinderGeometry(0.11, 0.11, 0.14, 10);
  collar.translate(0, 0.08, 0);
  const shaft = new THREE.CylinderGeometry(0.075, 0.075, 0.72, 10);
  shaft.translate(0, -0.3, 0);
  const bitTop = new THREE.BoxGeometry(0.24, 0.1, 0.09);
  bitTop.translate(0.14, -0.44, 0);
  const bitBottom = new THREE.BoxGeometry(0.28, 0.12, 0.09);
  bitBottom.translate(0.16, -0.6, 0);

  const keyBodyGeo = normalizeAndMergeParts(
    [
      { geo: bow },
      { geo: collar },
      { geo: shaft },
      { geo: bitTop },
      { geo: bitBottom },
    ],
    track,
  );

  const keyHaloGeo = new THREE.TorusGeometry(1.05, 0.085, 8, 24);
  const keyBeamGeo = new THREE.CylinderGeometry(0.18, 0.56, 7.5, 10, 1, true);
  const gatePillarGeo = new THREE.CylinderGeometry(0.36, 0.48, 6.2, 10);
  const gateArchGeo = new THREE.BoxGeometry(6.8, 0.9, 0.85);
  const gateLockOrbGeo = new THREE.OctahedronGeometry(0.26, 0);
  const gateLockRingGeo = new THREE.TorusGeometry(0.6, 0.09, 6, 20);
  const gateBannerGeo = new THREE.PlaneGeometry(5.6, 1.5);

  track.push(
    keyHaloGeo,
    keyBeamGeo,
    gatePillarGeo,
    gateArchGeo,
    gateLockOrbGeo,
    gateLockRingGeo,
    gateBannerGeo,
  );

  return {
    keyBodyGeo,
    keyHaloGeo,
    keyBeamGeo,
    gatePillarGeo,
    gateArchGeo,
    gateLockOrbGeo,
    gateLockRingGeo,
    gateBannerGeo,
  };
}

export function createStoryGateSignTexture(
  title: string,
  subtitle: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#141925';
  ctx.fillRect(0, 0, 640, 192);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 624, 176);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(subtitle.toUpperCase(), 320, 56);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 48px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, 320, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}


import type { EndlessObstacleKind } from './endlessTrack';

export type HazardAction = 'JUMP' | 'DUCK' | 'STEER';
export type HazardShapeCue = 'chevron-up' | 'chevron-down' | 'arrow-side';

export interface HazardVisualSpec {
  kind: EndlessObstacleKind;
  action: HazardAction;
  colorHex: number;
  cssColor: string;
  emissiveHex: number;
  shapeCue: HazardShapeCue;
  icon: string;
  actionWord: string;
  shortTag: string;
  objectNoun: string;
  audioPitchHz: number;
  audioPitchEndHz: number;
}

export const ALL_OBSTACLE_KINDS: ReadonlyArray<EndlessObstacleKind> = [
  'low-barrier',
  'broken-rail',
  'overhead-beam',
  'hanging-stalactite',
  'fallen-tree',
  'rock-formation',
  'mine-equipment',
  'moving-cart',
  'collapsing-arch',
  'water-buoy',
  'water-gate',
];

export const HAZARD_ACTION_STYLES: Record<
  HazardAction,
  {
    colorHex: number;
    cssColor: string;
    emissiveHex: number;
    shapeCue: HazardShapeCue;
    icon: string;
    actionWord: string;
    audioPitchHz: number;
    audioPitchEndHz: number;
  }
> = {
  JUMP: {
    colorHex: 0xfacc15,
    cssColor: '#facc15',
    emissiveHex: 0xca8a04,
    shapeCue: 'chevron-up',
    icon: '▲',
    actionWord: 'JUMP',
    audioPitchHz: 880,
    audioPitchEndHz: 1120,
  },
  DUCK: {
    colorHex: 0x22d3ee,
    cssColor: '#22d3ee',
    emissiveHex: 0x0891b2,
    shapeCue: 'chevron-down',
    icon: '▼',
    actionWord: 'DUCK',
    audioPitchHz: 330,
    audioPitchEndHz: 220,
  },
  STEER: {
    colorHex: 0xf97316,
    cssColor: '#f97316',
    emissiveHex: 0xc2410c,
    shapeCue: 'arrow-side',
    icon: '⇄',
    actionWord: 'STEER',
    audioPitchHz: 523.25,
    audioPitchEndHz: 622.25,
  },
};

const HAZARD_CONTRAST_COLORS: Record<HazardAction, readonly [dark: number, light: number]> = {
  JUMP: [0x6d5300, 0xffe36b],
  DUCK: [0x005568, 0x76efff],
  STEER: [0x783100, 0xffac72],
};

export function relativeLuminance(hex: number): number {
  const channels = [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
}

export function contrastRatio(firstHex: number, secondHex: number): number {
  const first = relativeLuminance(firstHex);
  const second = relativeLuminance(secondHex);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function getContrastingHazardColor(action: HazardAction, fogHex: number): number {
  const [dark, light] = HAZARD_CONTRAST_COLORS[action];
  return contrastRatio(dark, fogHex) >= contrastRatio(light, fogHex) ? dark : light;
}

export const HAZARD_LANGUAGE_TABLE: Record<EndlessObstacleKind, HazardVisualSpec> = {
  'low-barrier': {
    kind: 'low-barrier',
    action: 'JUMP',
    ...HAZARD_ACTION_STYLES.JUMP,
    shortTag: 'JUMP',
    objectNoun: 'a low barrier',
  },
  'broken-rail': {
    kind: 'broken-rail',
    action: 'JUMP',
    ...HAZARD_ACTION_STYLES.JUMP,
    shortTag: 'JUMP',
    objectNoun: 'a broken rail gap',
  },
  'overhead-beam': {
    kind: 'overhead-beam',
    action: 'DUCK',
    ...HAZARD_ACTION_STYLES.DUCK,
    shortTag: 'DUCK',
    objectNoun: 'a low beam',
  },
  'hanging-stalactite': {
    kind: 'hanging-stalactite',
    action: 'DUCK',
    ...HAZARD_ACTION_STYLES.DUCK,
    shortTag: 'DUCK',
    objectNoun: 'hanging stalactites',
  },
  'water-gate': {
    kind: 'water-gate',
    action: 'DUCK',
    ...HAZARD_ACTION_STYLES.DUCK,
    shortTag: 'DUCK',
    objectNoun: 'a low splash gate',
  },
  'fallen-tree': {
    kind: 'fallen-tree',
    action: 'STEER',
    ...HAZARD_ACTION_STYLES.STEER,
    shortTag: 'STEER',
    objectNoun: 'a fallen tree',
  },
  'rock-formation': {
    kind: 'rock-formation',
    action: 'STEER',
    ...HAZARD_ACTION_STYLES.STEER,
    shortTag: 'STEER',
    objectNoun: 'a boulder spire',
  },
  'mine-equipment': {
    kind: 'mine-equipment',
    action: 'STEER',
    ...HAZARD_ACTION_STYLES.STEER,
    shortTag: 'STEER',
    objectNoun: 'a stalled ore cart',
  },
  'moving-cart': {
    kind: 'moving-cart',
    action: 'STEER',
    ...HAZARD_ACTION_STYLES.STEER,
    shortTag: 'STEER',
    objectNoun: 'a swinging pendulum',
  },
  'collapsing-arch': {
    kind: 'collapsing-arch',
    action: 'STEER',
    ...HAZARD_ACTION_STYLES.STEER,
    shortTag: 'STEER',
    objectNoun: 'a collapsing brace',
  },
  'water-buoy': {
    kind: 'water-buoy',
    action: 'STEER',
    ...HAZARD_ACTION_STYLES.STEER,
    shortTag: 'STEER',
    objectNoun: 'a whirlpool buoy',
  },
};

export function getHazardSpec(kind: EndlessObstacleKind): HazardVisualSpec {
  return HAZARD_LANGUAGE_TABLE[kind];
}

export type SteerDirection = -1 | 1;

/**
 * Picks which way the safe open lane lies relative to a STEER hazard's current lane offset.
 */
export function resolveSteerSafeDirection(obstacleLaneOffset: number, branchSide: -1 | 0 | 1 = 0): SteerDirection {
  const localLane = obstacleLaneOffset - branchSide * 1.75;
  return localLane >= 0 ? -1 : 1;
}

export function formatHazardPrompt(
  kind: EndlessObstacleKind,
  obstacleLaneOffset = 0,
  branchSide: -1 | 0 | 1 = 0,
): { action: HazardAction; icon: string; word: string; color: string; steerDir: SteerDirection | 0 } {
  const spec = getHazardSpec(kind);
  if (spec.action === 'STEER') {
    const dir = resolveSteerSafeDirection(obstacleLaneOffset, branchSide);
    return {
      action: 'STEER',
      icon: dir < 0 ? '◀' : '▶',
      word: dir < 0 ? 'STEER LEFT' : 'STEER RIGHT',
      color: spec.cssColor,
      steerDir: dir,
    };
  }
  return {
    action: spec.action,
    icon: spec.icon,
    word: spec.actionWord,
    color: spec.cssColor,
    steerDir: 0,
  };
}

export function formatHazardCrashReason(
  kind: EndlessObstacleKind,
  obstacleLaneOffset = 0,
  branchSide: -1 | 0 | 1 = 0,
): string {
  const spec = getHazardSpec(kind);
  if (spec.action === 'STEER') {
    const dir = resolveSteerSafeDirection(obstacleLaneOffset, branchSide);
    const dirLabel = dir < 0 ? 'STEER LEFT' : 'STEER RIGHT';
    return `You hit ${spec.objectNoun}. Press ${dirLabel}.`;
  }
  return `You hit ${spec.objectNoun}. Press ${spec.action}.`;
}

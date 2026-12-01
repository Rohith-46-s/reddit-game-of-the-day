// MINE-COASTER: REDSTONE RAILS — Visual palette
// Numeric hex colours for Phaser Graphics (0xRRGGBB).

export const PALETTE = {
  space: 0x0a1120,
  deepNavy: 0x101b26,
  darkSlate: 0x233042,
  slate: 0x3d4a5e,

  sandstone: 0xe8a15d,
  sandstoneDark: 0xc47f42,
  canyon: 0xd9823c,
  canyonDark: 0xb05a20,

  crimson: 0xdc2626,
  crimsonDark: 0xb91c1c,
  crimsonGlow: 0xf97373,

  emerald: 0x10b981,
  emeraldDark: 0x047857,
  emeraldGlow: 0x34d399,

  cyan: 0x22d3ee,
  cyanDark: 0x0891b2,
  cyanGlow: 0x67e8f9,

  gold: 0xf59e0b,
  goldDark: 0xb45309,
  goldGlow: 0xfcd34d,

  skin: 0xe3b98c,
  skinDark: 0xc4956b,
  helmet: 0x374151,
  helmetDark: 0x1f2937,
  outfit: 0x7c3aed,
  outfitDark: 0x5b21b6,
  metallic: 0x94a3b8,
  metallicDark: 0x475569,
  metallicGlow: 0xcbd5e1,

  panel: 0x0f172a,
  panelBorder: 0x334155,
  text: 0xf1f5f9,
  textMuted: 0x94a3b8,
  textDim: 0x475569,
} as const;

export type Palette = typeof PALETTE;

export function colorToHex(c: number): string {
  return '#' + c.toString(16).padStart(6, '0');
}

export type CropId = 'wheat' | 'carrots' | 'potatoes' | 'pumpkins' | 'corn';

export interface CropDefinition {
  id: CropId;
  name: string;
  seedGoldCost: number;
  growDurationSec: number;
  harvestGold: number;
  diamondChance: number;
  accentHex: string;
  description: string;
}

export const CROP_CATALOG: CropDefinition[] = [
  {
    id: 'wheat',
    name: 'Golden Wheat',
    seedGoldCost: 0, // Always free per rule 5.1
    growDurationSec: 35,
    harvestGold: 26,
    diamondChance: 0.08,
    accentHex: '#fbbf24',
    description: 'Fast-growing golden grain (Free seeds).',
  },
  {
    id: 'carrots',
    name: 'Canyon Carrots',
    seedGoldCost: 12,
    growDurationSec: 55,
    harvestGold: 46,
    diamondChance: 0.14,
    accentHex: '#fb923c',
    description: 'Crisp orange roots prized by miners.',
  },
  {
    id: 'potatoes',
    name: 'Hearty Potatoes',
    seedGoldCost: 20,
    growDurationSec: 80,
    harvestGold: 74,
    diamondChance: 0.2,
    accentHex: '#eab308',
    description: 'Reliable high-yield tubers.',
  },
  {
    id: 'corn',
    name: 'Sunlit Corn',
    seedGoldCost: 30,
    growDurationSec: 110,
    harvestGold: 112,
    diamondChance: 0.3,
    accentHex: '#fde047',
    description: 'Tall stalks with rich gold payouts.',
  },
  {
    id: 'pumpkins',
    name: 'Crystal Pumpkins',
    seedGoldCost: 45,
    growDurationSec: 145,
    harvestGold: 175,
    diamondChance: 0.45,
    accentHex: '#f97316',
    description: 'Prized giant gourds with high diamond chance.',
  },
];

export function getCropDefinition(id: CropId): CropDefinition {
  return CROP_CATALOG.find((c) => c.id === id) ?? CROP_CATALOG[0]!;
}

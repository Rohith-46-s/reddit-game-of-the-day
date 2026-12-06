export type BuildingCategory = 'basic' | 'advanced' | 'decoration';

export interface BuildingDefinition {
  id: string;
  name: string;
  category: BuildingCategory;
  goldCost: number;
  diamondCost: number;
  footprint: number; // grid footprint radius in metres
  description: string;
  incomeBonus: string;
}

export type CropId = 'wheat' | 'carrots' | 'potatoes' | 'pumpkins' | 'corn';

export interface CropDefinition {
  id: CropId;
  name: string;
  seedGoldCost: number;
  growDurationSec: number;
  harvestGold: number;
  diamondChance: number; // 0..1 chance for +1 bonus diamond
  accentHex: string;
  description: string;
}

export type UpgradeKey = 'cartLevel' | 'magnetLevel' | 'boostLevel' | 'waterBoatLevel';

export interface UpgradeDefinition {
  key: UpgradeKey;
  name: string;
  maxLevel: number;
  baseGold: number;
  baseDiamonds: number;
  description: string;
}

export const BUILDING_CATALOG: BuildingDefinition[] = [
  // Basic structures
  {
    id: 'wooden-house',
    name: 'Wooden House',
    category: 'basic',
    goldCost: 60,
    diamondCost: 0,
    footprint: 4.5,
    description: 'Cozy timber cottage with pitched shingle roof, porch, and warm lit windows.',
    incomeBonus: '+5% expedition gold bonus',
  },
  {
    id: 'stone-house',
    name: 'Small Stone House',
    category: 'basic',
    goldCost: 90,
    diamondCost: 1,
    footprint: 4.5,
    description: 'Sturdy quarry-stone cottage with slate roof and smoking chimney.',
    incomeBonus: '+6% expedition gold bonus',
  },
  {
    id: 'miner-cabin',
    name: 'Miner Cabin',
    category: 'basic',
    goldCost: 75,
    diamondCost: 0,
    footprint: 4.0,
    description: 'Log cabin with tool rack, lantern porch, and ore crate.',
    incomeBonus: '+5% crystal shard score',
  },
  {
    id: 'workshop',
    name: 'Village Workshop',
    category: 'basic',
    goldCost: 110,
    diamondCost: 1,
    footprint: 4.8,
    description: 'Open-bay timber smithy with workbench, anvil, and supply awning.',
    incomeBonus: '+8% upgrade efficiency',
  },
  {
    id: 'storage-shed',
    name: 'Storage Shed',
    category: 'basic',
    goldCost: 50,
    diamondCost: 0,
    footprint: 3.4,
    description: 'Reinforced timber shed with double doors and ore barrels.',
    incomeBonus: 'Keeps village supplies tidy',
  },
  {
    id: 'fence',
    name: 'Decorative Fence',
    category: 'basic',
    goldCost: 15,
    diamondCost: 0,
    footprint: 2.0,
    description: 'Split-rail timber fence segment for framing yards and paths.',
    incomeBonus: 'Village boundary charm',
  },
  {
    id: 'wooden-gate',
    name: 'Wooden Gate',
    category: 'basic',
    goldCost: 25,
    diamondCost: 0,
    footprint: 2.4,
    description: 'Arched timber village gate topped with hanging lanterns.',
    incomeBonus: 'Welcoming village entry',
  },
  {
    id: 'stone-pathway',
    name: 'Stone Pathway',
    category: 'basic',
    goldCost: 12,
    diamondCost: 0,
    footprint: 2.2,
    description: 'Cobblestone and moss-rimmed garden walkway.',
    incomeBonus: 'Connects village buildings',
  },
  {
    id: 'lantern-post',
    name: 'Lantern Post',
    category: 'basic',
    goldCost: 20,
    diamondCost: 0,
    footprint: 1.5,
    description: 'Tall timber post with hanging amber crystal lantern.',
    incomeBonus: 'Lights up night & dusk paths',
  },

  // Advanced structures
  {
    id: 'mining-mansion',
    name: 'Large Mining Mansion',
    category: 'advanced',
    goldCost: 280,
    diamondCost: 4,
    footprint: 6.5,
    description: 'Two-story stone & timber manor with balcony, gable roof, and dual chimneys.',
    incomeBonus: '+15% expedition gold bonus',
  },
  {
    id: 'crystal-workshop',
    name: 'Crystal Workshop',
    category: 'advanced',
    goldCost: 220,
    diamondCost: 3,
    footprint: 5.2,
    description: 'Arcane stone lab crowned with glowing cyan crystal spires.',
    incomeBonus: '+12% diamond & shard score',
  },
  {
    id: 'smelting-forge',
    name: 'Smelting Forge',
    category: 'advanced',
    goldCost: 180,
    diamondCost: 2,
    footprint: 4.8,
    description: 'Brick blast furnace with glowing magma hearth and tall iron chimney.',
    incomeBonus: '+10% gold nugget value',
  },
  {
    id: 'mining-tower',
    name: 'Mining Tower',
    category: 'advanced',
    goldCost: 240,
    diamondCost: 3,
    footprint: 4.4,
    description: 'Tall lookout watchtower with timber scaffold, crane arm, and beacon.',
    incomeBonus: 'Reveals distant canyon vistas',
  },
  {
    id: 'watermill',
    name: 'Watermill',
    category: 'advanced',
    goldCost: 210,
    diamondCost: 2,
    footprint: 5.2,
    description: 'Stone millhouse featuring a continuously turning timber paddle wheel.',
    incomeBonus: '+12% farm harvest speed',
  },
  {
    id: 'crystal-generator',
    name: 'Crystal Generator',
    category: 'advanced',
    goldCost: 260,
    diamondCost: 4,
    footprint: 4.2,
    description: 'Spinning levitated emerald core inside brass induction rings.',
    incomeBonus: '+10% turbo boost recharge',
  },
  {
    id: 'observatory',
    name: 'Observatory',
    category: 'advanced',
    goldCost: 300,
    diamondCost: 5,
    footprint: 5.0,
    description: 'Copper-domed tower with brass telescope aimed at the canyon sky.',
    incomeBonus: '+15% expedition score bonus',
  },
  {
    id: 'greenhouse',
    name: 'Greenhouse',
    category: 'advanced',
    goldCost: 170,
    diamondCost: 2,
    footprint: 5.0,
    description: 'Glass-and-timber botanical house packed with thriving emerald planters.',
    incomeBonus: '+15% farm crop yield',
  },

  // Decorations
  {
    id: 'oak-tree',
    name: 'Village Oak Tree',
    category: 'decoration',
    goldCost: 18,
    diamondCost: 0,
    footprint: 2.2,
    description: 'Full-canopy leafy oak tree for shady village lawns.',
    incomeBonus: 'Natural greenery',
  },
  {
    id: 'flower-pot',
    name: 'Flower Planter',
    category: 'decoration',
    goldCost: 10,
    diamondCost: 0,
    footprint: 1.4,
    description: 'Timber planter overflowing with golden and coral valley blossoms.',
    incomeBonus: 'Garden color',
  },
  {
    id: 'bench',
    name: 'Park Bench',
    category: 'decoration',
    goldCost: 14,
    diamondCost: 0,
    footprint: 1.8,
    description: 'Crafted iron-and-oak bench overlooking the valley.',
    incomeBonus: 'Cozy seating',
  },
  {
    id: 'fountain',
    name: 'Stone Fountain',
    category: 'decoration',
    goldCost: 95,
    diamondCost: 1,
    footprint: 3.4,
    description: 'Tiered stone fountain with shimmering turquoise water.',
    incomeBonus: 'Village centerpiece',
  },
  {
    id: 'flag',
    name: 'Expedition Banner',
    category: 'decoration',
    goldCost: 22,
    diamondCost: 0,
    footprint: 1.4,
    description: 'Tall flagpole flying the Redstone Rails expedition crest.',
    incomeBonus: 'Explorer pride',
  },
  {
    id: 'statue',
    name: 'Miner Statue',
    category: 'decoration',
    goldCost: 120,
    diamondCost: 2,
    footprint: 2.6,
    description: 'Carved stone & gold-trimmed monument honoring canyon pioneers.',
    incomeBonus: '+5% combo score',
  },
  {
    id: 'lamp',
    name: 'Crystal Lamp',
    category: 'decoration',
    goldCost: 28,
    diamondCost: 0,
    footprint: 1.4,
    description: 'Ornamental cyan crystal lamp glowing softly day and night.',
    incomeBonus: 'Crystal illumination',
  },
  {
    id: 'crystal-formation',
    name: 'Crystal Cluster',
    category: 'decoration',
    goldCost: 65,
    diamondCost: 1,
    footprint: 2.4,
    description: 'Ornamental cluster of luminescent emerald & azure mineral spires.',
    incomeBonus: 'Canyon showcase',
  },
];

export const CROP_CATALOG: CropDefinition[] = [
  {
    id: 'wheat',
    name: 'Golden Wheat',
    seedGoldCost: 10,
    growDurationSec: 35,
    harvestGold: 26,
    diamondChance: 0.08,
    accentHex: '#fbbf24',
    description: 'Fast-growing golden grain.',
  },
  {
    id: 'carrots',
    name: 'Canyon Carrots',
    seedGoldCost: 18,
    growDurationSec: 55,
    harvestGold: 46,
    diamondChance: 0.14,
    accentHex: '#fb923c',
    description: 'Crisp orange roots prized by miners.',
  },
  {
    id: 'potatoes',
    name: 'Hearty Potatoes',
    seedGoldCost: 28,
    growDurationSec: 80,
    harvestGold: 74,
    diamondChance: 0.2,
    accentHex: '#eab308',
    description: 'Reliable high-yield tubers.',
  },
  {
    id: 'corn',
    name: 'Sunlit Corn',
    seedGoldCost: 40,
    growDurationSec: 110,
    harvestGold: 112,
    diamondChance: 0.3,
    accentHex: '#fde047',
    description: 'Tall stalks with rich gold payouts.',
  },
  {
    id: 'pumpkins',
    name: 'Crystal Pumpkins',
    seedGoldCost: 60,
    growDurationSec: 145,
    harvestGold: 175,
    diamondChance: 0.45,
    accentHex: '#f97316',
    description: 'Prized giant gourds with high diamond chance.',
  },
];

export const UPGRADE_CATALOG: UpgradeDefinition[] = [
  {
    key: 'cartLevel',
    name: 'Reinforced Minecart',
    maxLevel: 5,
    baseGold: 75,
    baseDiamonds: 1,
    description: 'Widens gold/diamond haul bonus (+12% per level) and tightens rail steering.',
  },
  {
    key: 'magnetLevel',
    name: 'Crystal Magnet Coil',
    maxLevel: 5,
    baseGold: 65,
    baseDiamonds: 1,
    description: 'Pulls gold and diamonds from wider lanes and higher arcs.',
  },
  {
    key: 'boostLevel',
    name: 'Redstone Turbo Boiler',
    maxLevel: 5,
    baseGold: 85,
    baseDiamonds: 1,
    description: 'Increases top turbo speed, charge capacity, and passive recharge rate.',
  },
  {
    key: 'waterBoatLevel',
    name: 'Hydro-Flume Pontoons',
    maxLevel: 5,
    baseGold: 80,
    baseDiamonds: 1,
    description: 'Boosts stability and bonus score inside Wonderla water-ride sections.',
  },
];

export function getBuildingDefinition(id: string): BuildingDefinition | undefined {
  return BUILDING_CATALOG.find((b) => b.id === id);
}

export function getCropDefinition(id: CropId): CropDefinition {
  return CROP_CATALOG.find((c) => c.id === id) ?? CROP_CATALOG[0]!;
}

export function getUpgradeCost(def: UpgradeDefinition, currentLevel: number): { gold: number; diamonds: number } {
  const mult = Math.pow(1.65, Math.max(0, currentLevel - 1));
  return {
    gold: Math.round(def.baseGold * mult),
    diamonds: currentLevel >= 2 ? Math.round(def.baseDiamonds * currentLevel) : def.baseDiamonds,
  };
}

export function getBuildingUpgradeCost(def: BuildingDefinition, currentLevel: number): { gold: number; diamonds: number } {
  const factor = currentLevel === 1 ? 0.85 : 1.35;
  return {
    gold: Math.max(15, Math.round(def.goldCost * factor)),
    diamonds: Math.max(currentLevel >= 2 ? 1 : 0, Math.round(def.diamondCost * factor)),
  };
}

export function computeCropProgress(
  cropId: CropId | null,
  plantedAt: number | null,
  wateredAt: number | null,
  nowMs: number,
  fertilizerLevel: number,
  watermillCount: number,
): { progress: number; stage: 0 | 1 | 2 | 3; ready: boolean; remainingSec: number } {
  if (!cropId || plantedAt === null) {
    return { progress: 0, stage: 0, ready: false, remainingSec: 0 };
  }
  const def = getCropDefinition(cropId);
  const elapsedSec = Math.max(0, (nowMs - plantedAt) / 1000);
  const waterMult = wateredAt !== null && wateredAt >= plantedAt ? 1.55 : 1.0;
  const fertMult = 1 + Math.max(0, fertilizerLevel - 1) * 0.18;
  const millMult = 1 + Math.min(3, watermillCount) * 0.12;
  const effectiveElapsed = elapsedSec * waterMult * fertMult * millMult;
  const progress = Math.min(1, effectiveElapsed / def.growDurationSec);
  const stage: 0 | 1 | 2 | 3 = progress >= 1 ? 3 : progress >= 0.62 ? 2 : progress >= 0.28 ? 1 : 0;
  const remainingSec = progress >= 1 ? 0 : Math.ceil((def.growDurationSec - effectiveElapsed) / (waterMult * fertMult * millMult));
  return { progress, stage, ready: progress >= 1, remainingSec };
}

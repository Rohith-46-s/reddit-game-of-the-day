import { getStoryLevelSpec } from '../../../shared/story/levels';

export type CutsceneSpeaker = 'Narrator' | 'Fern' | 'Rail Baron' | 'Scout';

export interface IntroBeatCopy {
  id: string;
  speaker: CutsceneSpeaker;
  caption: string;
  durationSec: number;
}

export interface GateBeatCopy {
  id: string;
  speaker: CutsceneSpeaker;
  caption: string;
  durationSec: number;
}

export interface FernMenuSpeechInput {
  highestUnlockedLevel: number;
  currentLevel: number;
  collectedKeysCount: number;
  freeRideUnlocked: boolean;
  isHungry?: boolean;
}

export const STORY_SCRIPT = {
  introBeats: [
    {
      id: 'intro-friends',
      speaker: 'Narrator',
      caption: 'Every miner needs a friend.',
      durationSec: 4.2,
    },
    {
      id: 'intro-rails',
      speaker: 'Fern',
      caption: 'The rails are calling!',
      durationSec: 3.6,
    },
    {
      id: 'intro-capture',
      speaker: 'Rail Baron',
      caption: 'The Rail Baron has taken Fern!',
      durationSec: 5.0,
    },
    {
      id: 'intro-keys',
      speaker: 'Narrator',
      caption: 'Five keys. One at every 500 metres.',
      durationSec: 5.0,
    },
    {
      id: 'intro-ride',
      speaker: 'Scout',
      caption: 'Ride to save her.',
      durationSec: 4.2,
    },
  ] as readonly IntroBeatCopy[],

  keyPickupLines: [
    'One key! Keep rolling!',
    "Two keys! You're flying!",
    'Three keys! Halfway to the gate!',
    'Four keys! Stay sharp on the rails!',
    'Five keys! Break the gate open!',
  ] as readonly string[],

  allKeysFoundLine: 'All keys found! Break the gate!',

  gateScene: {
    unlockCaption: 'The prison keys snap into place!',
    openCaption: 'The iron gate swings wide!',
    freeCaption: 'Fern is free!',
    relockByNextLevel: {
      1: 'Another locked line ahead! On to The Rusty Line!',
      2: 'The Baron fled to Crystal Cavern! Keep riding!',
      3: 'Lava Works awaits — grab those keys!',
      4: 'Frozen Tunnels is next! Stay on the rails!',
      5: "Into The Baron's Fortress! One last ride to save Fern for good!",
    } as Record<number, string>,
    finaleCaption: "The Baron's fortress shuts down — Fern is free forever!",
    creditsTitle: 'MINE-COASTER: REDSTONE RAILS',
    creditsSubtitle: 'Story Mode Complete · Free Ride & Endless Canyon Unlocked',
  },

  menuStatus: {
    hungry: 'Fern is hungry. Visit the farm!',
    victory: 'We beat the Rail Baron! Ready for another ride?',
    training: "Let's warm up on the Camp Loop first!",
    defaultPrompt: 'Hop in the cart and grab every key on the line!',
  },
} as const;

export function getIntroBeatCopy(index: number): IntroBeatCopy {
  const clamped = Math.max(0, Math.min(STORY_SCRIPT.introBeats.length - 1, Math.floor(index)));
  return STORY_SCRIPT.introBeats[clamped]!;
}

export function getKeyPickupLine(totalCollected: number, totalRequired: number): string {
  if (totalRequired > 0 && totalCollected >= totalRequired) {
    return STORY_SCRIPT.allKeysFoundLine;
  }
  const idx = Math.max(0, Math.min(STORY_SCRIPT.keyPickupLines.length - 1, Math.floor(totalCollected) - 1));
  return STORY_SCRIPT.keyPickupLines[idx] ?? 'Key collected! Keep going!';
}

export function getMenuFernLine(state: FernMenuSpeechInput): string {
  if (state.isHungry) {
    return STORY_SCRIPT.menuStatus.hungry;
  }
  if (state.freeRideUnlocked) {
    return STORY_SCRIPT.menuStatus.victory;
  }
  if (state.currentLevel === 0 && state.highestUnlockedLevel <= 1) {
    return STORY_SCRIPT.menuStatus.training;
  }
  const spec = getStoryLevelSpec(state.currentLevel || state.highestUnlockedLevel);
  if (spec.keysRequired > 0) {
    const remaining = Math.max(0, spec.keysRequired - state.collectedKeysCount);
    if (remaining === 0) {
      return `Reach the ${spec.name} gate to open it!`;
    }
    return `${remaining} key${remaining === 1 ? '' : 's'} left in ${spec.name}!`;
  }
  return STORY_SCRIPT.menuStatus.defaultPrompt;
}

export function getGateCutsceneCopy(level: number, nextLevel: number | null): {
  freeLine: string;
  epilogueLine: string;
  isFinale: boolean;
} {
  if (nextLevel === null || level >= 5) {
    return {
      freeLine: STORY_SCRIPT.gateScene.freeCaption,
      epilogueLine: STORY_SCRIPT.gateScene.finaleCaption,
      isFinale: true,
    };
  }
  const relock =
    STORY_SCRIPT.gateScene.relockByNextLevel[nextLevel] ??
    `The Baron locked Level ${nextLevel}! Chase him down the rails!`;
  return {
    freeLine: STORY_SCRIPT.gateScene.freeCaption,
    epilogueLine: relock,
    isFinale: false,
  };
}

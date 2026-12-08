import {
  BUILDING_CATALOG,
  BuildingCategory,
  BuildingDefinition,
  CROP_CATALOG,
  CropId,
  UPGRADE_CATALOG,
  UpgradeKey,
  computeCropProgress,
  getCropDefinition,
  getBuildingDefinition,
  getBuildingUpgradeCost,
  getUpgradeCost,
} from './economy';
import type { DailyCommentResponse, DailyOverviewResponse, DailySubmitResponse, SubscribeSubredditResponse, StoryFarmStateResponse, StoryPlantRequest } from '../../shared/api';
import type { QualityTier } from './quality';
import { CROP_MEAL_HOURS, GRACE_WINDOW_HOURS, HUNGRY_THRESHOLD_HOURS, MAX_FED_HOURS, MERCY_MEALS_PER_RUN } from '../../shared/story/farmRules';
import { formatMedalLabel } from '../../shared/daily';
import {
  getStoryLevelSpec,
} from '../../shared/story/levels';
import {
  STORY_SCRIPT,
} from './story/storyText';
import {
  PersistentStorage,
  RideRunStats,
  type RunMode,
  type StoryLevelCompletionSummary,
  type ExpeditionSummary,
} from './expedition';
import { PlacedBuildingSave, PlayerSettingsSave, SaveAccountData } from './storage';

export type PanelType = 'mission' | 'workshop' | 'storage' | 'shop' | 'collections' | 'farm' | 'settings' | 'story';

export const PLAY_MENU_ITEMS = [
  { id: 'resume', label: 'Resume', rideOnly: true },
  { id: 'restart', label: 'Restart from last key', rideOnly: true },
  { id: 'settings', label: 'Settings', rideOnly: false },
] as const;

export const DAILY_CHALLENGE_LABEL = 'Daily Challenge';

export const SETTINGS_ITEMS = [
  'Sound',
  'Colour-blind assist',
  'Graphics quality',
  'Auto-eat',
  'Show the house rule again',
] as const;

export interface Mission {
  id: string;
  title: string;
  description: string;
  objectives: { text: string; done: boolean }[];
  reward: string;
  completed: boolean;
}

export interface RideControlCallbacks {
  onSteer: (dir: -1 | 1, pressed: boolean) => void;
  onJump: (pressed: boolean) => void;
  onDuck: (pressed: boolean) => void;
  onBoost: (pressed: boolean) => void;
  onToggleMute: () => boolean;
}

export interface PlayMenuCallbacks {
  onOpenMenu: () => void;
  onResumeRide: () => void;
  onRestartFromLastKey: () => void;
  onOpenSettings: () => void;
}

export interface StoryCallbacks {
  onPlayLevel: (level: number, resumeCheckpoint: boolean) => void;
  onOpenDaily?: () => void;
}

export interface SettingsCallbacks {
  onUpdateSettings: (patch: Partial<PlayerSettingsSave>) => void;
  onSetQuality: (tier: QualityTier) => void;
  onShowHouseRule: () => void;
  onCloseSettings: (returnToStory: boolean) => void;
}

export interface StoryFarmCallbacks {
  onOpen: () => void;
  onPlant: (request: StoryPlantRequest) => void;
  onWater: (plotId: number) => void;
  onHarvest: (plotId: number) => void;
  onEat: (cropId: CropId) => void;
  onClose: () => void;
}

export interface BuildCallbacks {
  onSelectCatalog: (catalogId: string) => void;
  onRotate: () => void;
  onConfirmPlace: () => void;
  onCancelBuild: () => void;
  onSelectOwned: (buildingId: string) => void;
  onMoveOwned: (buildingId: string) => void;
  onUpgradeOwned: (buildingId: string) => void;
  onClearOwnedSelection: () => void;
}

export interface FarmCallbacks {
  onSelectSeed: (cropId: CropId) => void;
  onPlotAction: (plotId: number) => void;
  onPlantAllEmpty: () => void;
  onWaterAll: () => void;
  onHarvestReady: () => void;
  onExpandPlots: () => void;
  onBuySprinkler: () => void;
  onBuyFertilizer: () => void;
}

export interface ShopCallbacks {
  onBuyUpgrade: (key: UpgradeKey) => void;
}

interface FloatingRewardEntry {
  el: HTMLElement;
  active: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
}

const MISSIONS: Mission[] = [
  {
    id: 'endless-explorer',
    title: 'Endless Frontier Expedition',
    description: 'Ride the procedural railway through forests, canyon cliffs, tunnels, bridges, and Wonderla water flumes.',
    objectives: [
      { text: 'Steer (A/D), Jump (Space/W), Duck (S), Boost (Shift)', done: false },
      { text: 'Pick routes at Branch Forks & survive Wonderla water rides', done: false },
    ],
    reward: 'Permanent Gold, Diamonds & High Score',
    completed: false,
  },
  {
    id: 'homestead-builder',
    title: 'Village Architect',
    description: 'Open Build Mode from the Central Play Button to place and upgrade 25 homes, workshops, and landmarks.',
    objectives: [
      { text: 'Place your first wooden house or decoration', done: false },
    ],
    reward: '+Gold Multiplier & Watermill Boosts',
    completed: false,
  },
  {
    id: 'crystal-farmer',
    title: 'Canyon Cultivator',
    description: 'Plant Wheat, Carrots, Potatoes, Corn, or Pumpkins on the 3D Farm Terrace. Crops grow in real time!',
    objectives: [
      { text: 'Plant, water & harvest ripe crops for Gold & Diamonds', done: false },
    ],
    reward: 'Steady Farm Income',
    completed: false,
  },
];

export class UI {
  private container: HTMLElement;
  private panels: Map<PanelType, HTMLElement> = new Map();
  private activePanel: PanelType | null = null;
  private interactHint: HTMLElement;

  // HUD elements
  private hudStatus: HTMLElement;
  private hudLocation: HTMLElement;
  private goldValue!: HTMLElement;
  private goldSub!: HTMLElement;
  private goldBadge!: HTMLElement;
  private diamondValue!: HTMLElement;
  private diamondSub!: HTMLElement;
  private diamondBadge!: HTMLElement;
  private distBadge!: HTMLElement;
  private biomeBadge!: HTMLElement;
  private branchBanner!: HTMLElement;
  private branchLeftEl!: HTMLElement;
  private branchRightEl!: HTMLElement;
  private comboBadge!: HTMLElement;
  private comboMultText!: HTMLElement;
  private comboCountText!: HTMLElement;
  private comboFill!: HTMLElement;
  private speedText!: HTMLElement;
  private boostText!: HTMLElement;
  private boostFill!: HTMLElement;
  private muteBtn!: HTMLButtonElement;
  private floatingLayer!: HTMLElement;
  private speedLines!: HTMLElement;
  private rideControlsEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private toastTimer = 0;

  private lastGold = -1;
  private lastDiamonds = -1;
  private readonly floatingPool: FloatingRewardEntry[] = [];

  // Story entry, pause menu and ride hazard prompts
  private sideRideBtn!: HTMLButtonElement;
  private playMenuEl!: HTMLElement;
  private rideContextHintEl!: HTMLElement;
  private hazardPromptEl!: HTMLElement;
  private hazardPromptIconEl!: HTMLElement;
  private hazardPromptWordEl!: HTMLElement;
  private hazardClearRingEl!: HTMLElement;
  private storyKeyHudEl!: HTMLElement;
  private storyHudTitleEl!: HTMLElement;
  private storyHudSlotsEl!: HTMLElement;
  private storyHudTargetEl!: HTMLElement;
  private storyHudSlotEls: HTMLElement[] = [];
  private storyHudLastCount = -1;
  private hungerHudEl!: HTMLElement;
  private hungerHudLabelEl!: HTMLElement;
  private hungerHudFillEl!: HTMLElement;
  private hungerHudButton!: HTMLButtonElement;
  private currentFarmState: StoryFarmStateResponse | null = null;
  private storyFarmCallbacks: StoryFarmCallbacks | null = null;
  private farmAndFeedEl!: HTMLElement;
  private dailyChallengeEl!: HTMLElement;
  private graphicsQuality: QualityTier = 'medium';
  private storyCountdownEl!: HTMLElement;
  private storyCountdownBadgeEl!: HTMLElement;
  private cutsceneOverlayEl!: HTMLElement;
  private cutsceneProgressEl!: HTMLElement;
  private cutsceneSpeakerEl!: HTMLElement;
  private cutsceneCaptionEl!: HTMLElement;
  private cutsceneSkipCb: (() => void) | null = null;
  private fernBubbleEl!: HTMLElement;
  private fernBubbleTextEl!: HTMLElement;
  private fernBubbleTimer = 0;
  private completionPanel!: HTMLElement;
  private buildDockEl!: HTMLElement;
  private buildCategory: BuildingCategory | 'owned' = 'basic';
  private selectedCatalogId = 'wooden-house';
  private selectedOwnedId: string | null = null;
  private movingOwnedId: string | null = null;
  private selectedSeed: CropId = 'wheat';
  private cachedAccount: SaveAccountData | null = null;
  private cachedStorageLabel = 'Local Mirror';
  private cachedGoldMult = 1;
  private cachedGreenhouseMult = 1;
  private cachedWatermillCount = 0;
  private farmPlotRefs: Array<{
    plotId: number;
    btn: HTMLButtonElement;
    statusEl: HTMLElement;
    fillEl: HTMLElement;
  }> = [];

  private rideCallbacks: RideControlCallbacks | null = null;
  private menuCallbacks: PlayMenuCallbacks | null = null;
  private buildCallbacks: BuildCallbacks | null = null;
  private farmCallbacks: FarmCallbacks | null = null;
  private shopCallbacks: ShopCallbacks | null = null;
  private settingsCallbacks: SettingsCallbacks | null = null;
  private storyCallbacks: StoryCallbacks | null = null;
  private menuInRide = false;
  private settingsReturnToStory = false;

  constructor() {
    this.container = document.getElementById('app')!;
    this.hudStatus = document.getElementById('hud-status')!;
    this.hudLocation = document.getElementById('hud-distance')!;

    this.buildHUD();
    this.buildFloatingLayer();
    this.buildSpeedLines();
    this.buildHazardTelegraphHud();
    this.buildStoryCountdown();
    this.buildCutsceneOverlay();
    this.buildFernSpeechBubble();
    this.buildMobileRideControls();
    this.buildSideRideButton();
    this.buildPlayMenu();
    this.buildRideContextHint();
    this.buildBuildDock();
    this.buildFarmPanel();
    this.buildShopPanel();
    this.buildCollectionsPanel();
    this.buildSettingsPanel();
    this.buildStoryPanel();
    this.buildDailyChallengeCard();
    this.buildFarmAndFeed();
    this.buildMissionPanel();
    this.buildWorkshopPanel();
    this.buildStoragePanel();
    this.completionPanel = this.buildCompletionPanel();
    this.buildToast();

    this.interactHint = document.createElement('div');
    this.interactHint.id = 'interact-hint';
    this.interactHint.style.cssText = `
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      background: rgba(10, 17, 32, 0.9);
      color: #f1f5f9;
      padding: 10px 16px;
      border-radius: 10px;
      border: 1px solid #34d399;
      font-family: Arial, sans-serif;
      font-size: 14px;
      pointer-events: none;
      display: none;
      z-index: 30;
    `;
    this.container.appendChild(this.interactHint);
  }

  public setRideControlCallbacks(callbacks: RideControlCallbacks): void {
    this.rideCallbacks = callbacks;
  }

  public setPlayMenuCallbacks(callbacks: PlayMenuCallbacks): void {
    this.menuCallbacks = callbacks;
  }

  public setBuildCallbacks(callbacks: BuildCallbacks): void {
    this.buildCallbacks = callbacks;
  }

  public setFarmCallbacks(callbacks: FarmCallbacks): void {
    this.farmCallbacks = callbacks;
  }

  public setShopCallbacks(callbacks: ShopCallbacks): void {
    this.shopCallbacks = callbacks;
  }

  public setSettingsCallbacks(callbacks: SettingsCallbacks): void {
    this.settingsCallbacks = callbacks;
  }

  public setGraphicsQuality(tier: QualityTier): void {
    this.graphicsQuality = tier;
    if (this.activePanel === 'settings' && this.cachedAccount) this.renderSettingsPanel(this.cachedAccount);
  }

  public setStoryFarmCallbacks(callbacks: StoryFarmCallbacks): void {
    this.storyFarmCallbacks = callbacks;
  }

  public setStoryCallbacks(callbacks: StoryCallbacks): void {
    this.storyCallbacks = callbacks;
  }

  private buildHUD(): void {
    const hud = document.getElementById('hud');
    const overlay = document.getElementById('ui-overlay');
    if (!hud || !overlay) return;

    this.goldBadge = document.createElement('div');
    this.goldBadge.className = 'hud-item hud-gold';
    this.goldBadge.innerHTML = '<span>⬡</span>';
    this.goldValue = document.createElement('span');
    this.goldValue.textContent = '0';
    this.goldSub = document.createElement('span');
    this.goldSub.className = 'hud-sub-vault';
    this.goldBadge.append(this.goldValue, this.goldSub);

    this.diamondBadge = document.createElement('div');
    this.diamondBadge.className = 'hud-item hud-diamond';
    this.diamondBadge.innerHTML = '<span>◆</span>';
    this.diamondValue = document.createElement('span');
    this.diamondValue.textContent = '0';
    this.diamondSub = document.createElement('span');
    this.diamondSub.className = 'hud-sub-vault';
    this.diamondBadge.append(this.diamondValue, this.diamondSub);

    this.distBadge = document.createElement('div');
    this.distBadge.className = 'hud-item hud-dist-badge hud-ride-only';
    this.distBadge.textContent = '0 m';

    this.biomeBadge = document.createElement('div');
    this.biomeBadge.className = 'hud-item hud-biome-badge hud-ride-only';
    this.biomeBadge.textContent = 'MEADOW';

    this.comboBadge = document.createElement('div');
    this.comboBadge.className = 'hud-item hud-combo';
    const comboRow = document.createElement('div');
    comboRow.className = 'combo-row';
    this.comboMultText = document.createElement('span');
    this.comboMultText.textContent = 'x1';
    this.comboCountText = document.createElement('span');
    this.comboCountText.textContent = '0';
    comboRow.append(this.comboMultText, this.comboCountText);
    const comboBar = document.createElement('div');
    comboBar.className = 'combo-bar';
    this.comboFill = document.createElement('div');
    this.comboFill.className = 'combo-bar-fill';
    comboBar.appendChild(this.comboFill);
    this.comboBadge.append(comboRow, comboBar);

    const boostBadge = document.createElement('div');
    boostBadge.className = 'hud-item hud-boost hud-ride-only';
    const boostRow = document.createElement('div');
    boostRow.className = 'boost-row';
    this.speedText = document.createElement('span');
    this.speedText.textContent = '0 km/h';
    this.boostText = document.createElement('span');
    this.boostText.textContent = 'BOOST';
    boostRow.append(this.speedText, this.boostText);
    const boostTrack = document.createElement('div');
    boostTrack.className = 'boost-track';
    this.boostFill = document.createElement('div');
    this.boostFill.className = 'boost-fill';
    boostTrack.appendChild(this.boostFill);
    boostBadge.append(boostRow, boostTrack);

    this.muteBtn = document.createElement('button');
    this.muteBtn.type = 'button';
    this.muteBtn.className = 'hud-mute-btn';
    this.muteBtn.title = 'Toggle Sound (M)';
    this.muteBtn.textContent = '🔊';
    this.muteBtn.addEventListener('click', () => {
      if (!this.rideCallbacks) return;
      const muted = this.rideCallbacks.onToggleMute();
      this.muteBtn.textContent = muted ? '🔇' : '🔊';
    });

    hud.insertBefore(this.goldBadge, this.hudStatus);
    hud.insertBefore(this.diamondBadge, this.hudStatus);
    hud.insertBefore(this.distBadge, this.hudStatus);
    hud.insertBefore(this.biomeBadge, this.hudStatus);
    hud.insertBefore(this.comboBadge, this.hudStatus);
    hud.insertBefore(boostBadge, this.hudStatus);
    hud.appendChild(this.muteBtn);

    this.branchBanner = document.createElement('div');
    this.branchBanner.id = 'branch-banner';
    this.branchLeftEl = document.createElement('span');
    this.branchLeftEl.className = 'side-opt';
    const splitTitle = document.createElement('span');
    splitTitle.textContent = 'FORK AHEAD (A / D)';
    this.branchRightEl = document.createElement('span');
    this.branchRightEl.className = 'side-opt';
    this.branchBanner.append(this.branchLeftEl, splitTitle, this.branchRightEl);

    this.storyKeyHudEl = document.createElement('div');
    this.storyKeyHudEl.id = 'story-key-hud';
    this.storyHudTitleEl = document.createElement('span');
    this.storyHudTitleEl.className = 'story-hud-title';
    this.storyHudSlotsEl = document.createElement('div');
    this.storyHudSlotsEl.className = 'story-key-slots';
    this.storyHudTargetEl = document.createElement('span');
    this.storyHudTargetEl.className = 'story-hud-target';
    this.storyKeyHudEl.append(this.storyHudTitleEl, this.storyHudSlotsEl, this.storyHudTargetEl);

    this.hungerHudEl = document.createElement('div');
    this.hungerHudEl.id = 'story-hunger-hud';
    this.hungerHudLabelEl = document.createElement('span');
    this.hungerHudLabelEl.className = 'story-hunger-label';
    this.hungerHudLabelEl.textContent = 'FERN · HUNGER';
    const hungerTrack = document.createElement('div');
    hungerTrack.className = 'story-hunger-track';
    this.hungerHudFillEl = document.createElement('div');
    this.hungerHudFillEl.className = 'story-hunger-fill';
    hungerTrack.appendChild(this.hungerHudFillEl);
    this.hungerHudButton = document.createElement('button');
    this.hungerHudButton.type = 'button';
    this.hungerHudButton.className = 'story-food-bowl';
    this.hungerHudButton.textContent = '🥣';
    this.hungerHudButton.title = 'Farm and Feed Fern';
    this.hungerHudButton.setAttribute('aria-label', 'Farm and Feed Fern');
    this.hungerHudButton.addEventListener('click', () => this.openFarmAndFeed());
    this.hungerHudEl.append(this.hungerHudLabelEl, hungerTrack, this.hungerHudButton);
    this.hungerHudEl.hidden = true;

    const topContainer = document.createElement('div');
    topContainer.style.cssText = 'display:flex; flex-direction:column;';
    topContainer.append(this.hungerHudEl, hud, this.storyKeyHudEl, this.branchBanner);
    overlay.insertBefore(topContainer, overlay.firstChild);
  }

  private buildFloatingLayer(): void {
    this.floatingLayer = document.createElement('div');
    this.floatingLayer.id = 'floating-rewards';
    this.container.appendChild(this.floatingLayer);

    for (let i = 0; i < 12; i++) {
      const el = document.createElement('div');
      el.className = 'floating-reward';
      this.floatingLayer.appendChild(el);
      this.floatingPool.push({
        el,
        active: false,
        x: 0,
        y: 0,
        vy: -54,
        life: 0,
        maxLife: 0.9,
      });
    }
  }

  private buildSpeedLines(): void {
    this.speedLines = document.createElement('div');
    this.speedLines.id = 'speed-lines';
    this.container.appendChild(this.speedLines);
  }

  private buildToast(): void {
    this.toastEl = document.createElement('div');
    this.toastEl.id = 'toast-banner';
    this.container.appendChild(this.toastEl);
  }

  public showToast(message: string, tone: 'ok' | 'warn' = 'ok'): void {
    this.toastEl.textContent = message;
    this.toastEl.style.borderColor = tone === 'ok' ? '#34d399' : '#f87171';
    this.toastEl.style.color = tone === 'ok' ? '#ecfdf5' : '#fee2e2';
    this.toastEl.classList.add('visible');
    this.toastTimer = 2.6;
  }

  public showHouseRule(): void {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay open';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Fern house rule');
    const card = document.createElement('section');
    card.className = 'modal-card';
    const title = document.createElement('h2');
    title.className = 'modal-title';
    title.textContent = 'FERN’S HOUSE RULE';
    const copy = document.createElement('p');
    copy.className = 'farm-feed-status';
    copy.textContent = `Meals extend Fern’s timer up to ${MAX_FED_HOURS} hours. Hungry status begins with ${HUNGRY_THRESHOLD_HOURS} hours left. At zero, Fern enters a ${GRACE_WINDOW_HOURS}-hour grace period; after that, the server restarts the story at Level 0. Fern can use ${MERCY_MEALS_PER_RUN} mercy meal during a run.`;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'daily-primary-btn';
    close.textContent = 'Back to the story';
    const dismiss = () => overlay.remove();
    close.onclick = dismiss;
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) dismiss();
    });
    card.append(title, copy, close);
    overlay.appendChild(card);
    this.container.appendChild(overlay);
  }

  private buildMobileRideControls(): void {
    const root = document.createElement('div');
    root.id = 'ride-controls';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'ride-pad-group';

    const btnLeft = document.createElement('button');
    btnLeft.type = 'button';
    btnLeft.className = 'ride-ctrl-btn action-steer';
    btnLeft.innerHTML = '<span>◀</span><span style="font-size:10px;">STEER</span>';

    const btnRight = document.createElement('button');
    btnRight.type = 'button';
    btnRight.className = 'ride-ctrl-btn action-steer';
    btnRight.innerHTML = '<span>▶</span><span style="font-size:10px;">STEER</span>';

    leftGroup.append(btnLeft, btnRight);

    const rightStack = document.createElement('div');
    rightStack.className = 'ride-pad-stack';

    const btnBoost = document.createElement('button');
    btnBoost.type = 'button';
    btnBoost.className = 'ride-ctrl-btn boost';
    btnBoost.textContent = 'BOOST';

    const actionRow = document.createElement('div');
    actionRow.className = 'ride-pad-group';

    const btnDuck = document.createElement('button');
    btnDuck.type = 'button';
    btnDuck.className = 'ride-ctrl-btn action-duck';
    btnDuck.innerHTML = '<span>▼</span><span style="font-size:10px;">DUCK</span>';

    const btnJump = document.createElement('button');
    btnJump.type = 'button';
    btnJump.className = 'ride-ctrl-btn action-jump';
    btnJump.innerHTML = '<span>▲</span><span style="font-size:10px;">JUMP</span>';

    actionRow.append(btnDuck, btnJump);
    rightStack.append(btnBoost, actionRow);
    root.append(leftGroup, rightStack);

    const bindHold = (btn: HTMLButtonElement, fn: (pressed: boolean) => void) => {
      const press = (e: Event) => {
        e.preventDefault();
        btn.classList.add('pressed');
        fn(true);
      };
      const release = (e: Event) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        fn(false);
      };
      btn.addEventListener('touchstart', press, { passive: false });
      btn.addEventListener('touchend', release);
      btn.addEventListener('touchcancel', release);
      btn.addEventListener('mousedown', press);
      btn.addEventListener('mouseup', release);
      btn.addEventListener('mouseleave', release);
    };

    bindHold(btnLeft, (p) => this.rideCallbacks?.onSteer(-1, p));
    bindHold(btnRight, (p) => this.rideCallbacks?.onSteer(1, p));
    bindHold(btnJump, (p) => this.rideCallbacks?.onJump(p));
    bindHold(btnDuck, (p) => this.rideCallbacks?.onDuck(p));
    bindHold(btnBoost, (p) => this.rideCallbacks?.onBoost(p));

    this.rideControlsEl = root;
    this.container.appendChild(root);
  }

  private buildSideRideButton(): void {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'side-ride-btn';
    btn.className = 'mode-play';
    btn.textContent = '▶';
    btn.title = 'Central Play Menu';
    btn.setAttribute('aria-label', 'Central Play Menu');
    btn.addEventListener('click', () => {
      this.menuCallbacks?.onOpenMenu();
    });
    this.sideRideBtn = btn;
    this.container.appendChild(btn);
  }

  public syncCentralPlayButton(state: 'play' | 'pause' | 'hidden'): void {
    this.sideRideBtn.classList.remove('mode-play', 'mode-pause', 'hidden');
    if (state === 'hidden') {
      this.sideRideBtn.classList.add('hidden');
    } else if (state === 'pause') {
      this.sideRideBtn.classList.add('mode-pause');
      this.sideRideBtn.textContent = '⏸';
      this.sideRideBtn.title = 'Pause & Expedition Menu (Esc)';
      this.sideRideBtn.setAttribute('aria-label', 'Pause Expedition');
    } else {
      this.sideRideBtn.classList.add('mode-play');
      this.sideRideBtn.textContent = '▶';
      this.sideRideBtn.title = 'Open Central Play Menu';
      this.sideRideBtn.setAttribute('aria-label', 'Open Central Play Menu');
    }
  }

  private buildPlayMenu(): void {
    const el = document.createElement('div');
    el.id = 'play-menu';
    el.addEventListener('click', (e) => {
      if (e.target === el && !this.menuInRide) {
        this.closePlayMenu();
      }
    });
    this.playMenuEl = el;
    this.container.appendChild(el);
  }

  public openPlayMenu(inRide: boolean, account: SaveAccountData): void {
    this.cachedAccount = account;
    this.menuInRide = inRide;
    this.closePanel();
    this.playMenuEl.replaceChildren();

    const card = document.createElement('div');
    card.className = 'play-menu-card';

    const header = document.createElement('div');
    header.className = 'play-menu-header';
    const title = document.createElement('h2');
    title.className = 'play-menu-title';
    title.textContent = inRide ? 'RIDE PAUSED' : 'REDSTONE RAILS';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'menu-close-btn';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => {
      if (inRide) this.menuCallbacks?.onResumeRide();
      else this.closePlayMenu();
    };
    header.append(title, closeBtn);

    const list = document.createElement('div');
    list.className = 'play-menu-list';

    const addOption = (label: string, rightTag: string, cls: '' | 'primary' | 'danger', fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `play-menu-btn ${cls}`;
      const left = document.createElement('span');
      left.textContent = label;
      const right = document.createElement('span');
      right.style.cssText = 'font-size:12px; opacity:0.85;';
      right.textContent = rightTag;
      b.append(left, right);
      b.onclick = fn;
      list.appendChild(b);
    };

    for (const item of PLAY_MENU_ITEMS) {
      if (item.rideOnly && !inRide) continue;
      addOption(item.label.toUpperCase(), '', item.id === 'resume' ? 'primary' : '', () => {
        this.closePlayMenu();
        if (item.id === 'resume') this.menuCallbacks?.onResumeRide();
        else if (item.id === 'restart') this.menuCallbacks?.onRestartFromLastKey();
        else this.menuCallbacks?.onOpenSettings();
      });
    }

    card.append(header, list);
    this.playMenuEl.appendChild(card);
    this.playMenuEl.classList.add('open');
  }

  public closePlayMenu(): void {
    this.playMenuEl.classList.remove('open');
  }

  public isPlayMenuOpen(): boolean {
    return this.playMenuEl.classList.contains('open');
  }

  // ── Build Mode Dock ────────────────────────────────────────────────────────
  private buildBuildDock(): void {
    const dock = document.createElement('div');
    dock.id = 'build-dock';
    this.buildDockEl = dock;
    this.container.appendChild(dock);
  }

  public openBuildDock(account: SaveAccountData): void {
    this.cachedAccount = account;
    this.buildDockEl.classList.add('open');
    this.renderBuildDock();
  }

  public closeBuildDock(): void {
    this.buildDockEl.classList.remove('open');
    this.selectedOwnedId = null;
    this.movingOwnedId = null;
  }

  public isBuildDockOpen(): boolean {
    return this.buildDockEl.classList.contains('open');
  }

  public setSelectedOwnedBuilding(id: string | null): void {
    this.selectedOwnedId = id;
    if (!id) this.movingOwnedId = null;
    if (this.isBuildDockOpen()) this.renderBuildDock();
  }

  public setMovingOwnedBuilding(id: string | null): void {
    this.movingOwnedId = id;
    if (this.isBuildDockOpen()) this.renderBuildDock();
  }

  public setSelectedCatalogId(id: string): void {
    this.selectedCatalogId = id;
    if (this.isBuildDockOpen()) this.renderBuildDock();
  }

  public getSelectedCatalogId(): string {
    return this.selectedCatalogId;
  }

  public renderBuildDock(): void {
    const account = this.cachedAccount;
    this.buildDockEl.replaceChildren();

    const topBar = document.createElement('div');
    topBar.className = 'build-top-bar';

    const tabs = document.createElement('div');
    tabs.className = 'build-tabs';
    const categories: Array<{ id: BuildingCategory | 'owned'; label: string }> = [
      { id: 'basic', label: 'Basic' },
      { id: 'advanced', label: 'Advanced' },
      { id: 'decoration', label: 'Decorations' },
      { id: 'owned', label: `Owned (${account?.buildings.length ?? 0})` },
    ];
    for (const c of categories) {
      const t = document.createElement('button');
      t.type = 'button';
      t.className = `dock-btn ${this.buildCategory === c.id ? 'active' : ''}`;
      t.textContent = c.label;
      t.onclick = () => {
        this.buildCategory = c.id;
        this.renderBuildDock();
      };
      tabs.appendChild(t);
    }

    const actions = document.createElement('div');
    actions.className = 'build-actions';

    const btnRotate = document.createElement('button');
    btnRotate.type = 'button';
    btnRotate.className = 'dock-btn';
    btnRotate.textContent = 'Rotate (R)';
    btnRotate.onclick = () => this.buildCallbacks?.onRotate();

    const btnConfirm = document.createElement('button');
    btnConfirm.type = 'button';
    btnConfirm.className = 'dock-btn accent';
    btnConfirm.textContent = this.movingOwnedId ? 'Place Moved' : 'Confirm Place';
    btnConfirm.onclick = () => this.buildCallbacks?.onConfirmPlace();

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'dock-btn danger';
    btnCancel.textContent = 'Exit Build';
    btnCancel.onclick = () => this.buildCallbacks?.onCancelBuild();

    actions.append(btnRotate, btnConfirm, btnCancel);
    topBar.append(tabs, actions);

    // Selected owned building inspector banner
    const selectedBanner = document.createElement('div');
    const selectedOwned: PlacedBuildingSave | undefined =
      this.selectedOwnedId && account
        ? account.buildings.find((b) => b.id === this.selectedOwnedId)
        : undefined;
    selectedBanner.className = `build-selected-banner ${selectedOwned ? 'visible' : ''}`;
    if (selectedOwned) {
      const def = getBuildingDefinition(selectedOwned.catalogId);
      const info = document.createElement('span');
      info.textContent = `${def?.name ?? selectedOwned.catalogId} · Lv ${selectedOwned.level}/3${this.movingOwnedId === selectedOwned.id ? ' (Click terrain to move)' : ''}`;
      const btns = document.createElement('div');
      btns.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap;';

      const moveBtn = document.createElement('button');
      moveBtn.type = 'button';
      moveBtn.className = 'dock-btn';
      moveBtn.textContent = this.movingOwnedId === selectedOwned.id ? 'Moving...' : 'Move';
      moveBtn.onclick = () => this.buildCallbacks?.onMoveOwned(selectedOwned.id);

      const upgBtn = document.createElement('button');
      upgBtn.type = 'button';
      upgBtn.className = 'dock-btn accent';
      if (selectedOwned.level >= 3 || !def) {
        upgBtn.textContent = 'Max Lv 3';
        upgBtn.disabled = true;
      } else {
        const cost = getBuildingUpgradeCost(def, selectedOwned.level);
        upgBtn.textContent = `Upgrade Lv ${selectedOwned.level + 1} (${cost.gold}G${cost.diamonds ? ` + ${cost.diamonds}D` : ''})`;
      }
      upgBtn.onclick = () => this.buildCallbacks?.onUpgradeOwned(selectedOwned.id);

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'dock-btn';
      clearBtn.textContent = 'New Build';
      clearBtn.onclick = () => this.buildCallbacks?.onClearOwnedSelection();

      btns.append(moveBtn, upgBtn, clearBtn);
      selectedBanner.append(info, btns);
    }

    const cards = document.createElement('div');
    cards.className = 'build-cards';

    if (this.buildCategory === 'owned') {
      const owned = account?.buildings ?? [];
      if (owned.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'padding:14px; color:#94a3b8; font-size:13px;';
        empty.textContent = 'No structures placed yet. Select Basic, Advanced, or Decorations to build!';
        cards.appendChild(empty);
      } else {
        for (const b of owned) {
          const def = getBuildingDefinition(b.catalogId);
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `build-card ${this.selectedOwnedId === b.id ? 'selected' : ''}`;
          card.innerHTML = `
            <div class="build-card-name">${def?.name ?? b.catalogId}</div>
            <div class="build-card-cost">Lv ${b.level}/3</div>
            <div class="build-card-bonus">${def?.incomeBonus ?? ''}</div>
          `;
          card.onclick = () => this.buildCallbacks?.onSelectOwned(b.id);
          cards.appendChild(card);
        }
      }
    } else {
      const items: BuildingDefinition[] = BUILDING_CATALOG.filter((b) => b.category === this.buildCategory);
      for (const item of items) {
        const canBuy = !account || (account.totalGold >= item.goldCost && account.totalDiamonds >= item.diamondCost);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `build-card ${!this.movingOwnedId && this.selectedCatalogId === item.id ? 'selected' : ''}`;
        const costText = `${item.goldCost} Gold${item.diamondCost > 0 ? ` + ${item.diamondCost} ◆` : ''}`;
        card.innerHTML = `
          <div class="build-card-name">${item.name}</div>
          <div class="build-card-cost" style="color:${canBuy ? '#fde68a' : '#f87171'};">${costText}</div>
          <div class="build-card-bonus">${item.incomeBonus}</div>
        `;
        card.onclick = () => {
          this.movingOwnedId = null;
          this.selectedOwnedId = null;
          this.selectedCatalogId = item.id;
          this.buildCallbacks?.onSelectCatalog(item.id);
          this.renderBuildDock();
        };
        cards.appendChild(card);
      }
    }

    this.buildDockEl.append(topBar, selectedBanner, cards);
  }

  // ── Farm Panel ─────────────────────────────────────────────────────────────
  private buildFarmPanel(): void {
    const overlay = document.createElement('div');
    overlay.id = 'panel-farm';
    overlay.className = 'modal-overlay';
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closePanel();
    });
    this.container.appendChild(overlay);
    this.panels.set('farm', overlay);
  }

  public getSelectedSeed(): CropId {
    return this.selectedSeed;
  }

  public renderFarmPanel(account: SaveAccountData): void {
    this.cachedAccount = account;
    const panel = this.panels.get('farm');
    if (!panel) return;
    const prevCard = panel.querySelector('.modal-card') as HTMLElement | null;
    const prevScrollTop = prevCard ? prevCard.scrollTop : 0;
    this.farmPlotRefs = [];
    panel.replaceChildren();

    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.borderColor = '#34d399';

    const header = document.createElement('div');
    header.className = 'modal-header';
    const title = document.createElement('h2');
    title.className = 'modal-title';
    title.style.color = '#6ee7b7';
    title.textContent = 'HOMESTEAD FARM TERRACE';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'menu-close-btn';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => this.closePanel();
    header.append(title, closeBtn);

    const seedBar = document.createElement('div');
    seedBar.className = 'seed-bar';
    for (const crop of CROP_CATALOG) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dock-btn ${this.selectedSeed === crop.id ? 'active' : ''}`;
      btn.textContent = `${crop.name} (${crop.seedGoldCost}G → ${crop.harvestGold}G)`;
      btn.onclick = () => {
        this.selectedSeed = crop.id;
        this.farmCallbacks?.onSelectSeed(crop.id);
        this.renderFarmPanel(account);
      };
      seedBar.appendChild(btn);
    }

    const now = Date.now();
    const grid = document.createElement('div');
    grid.className = 'farm-grid';
    for (const plot of account.farmPlots) {
      const btn = document.createElement('button');
      btn.type = 'button';

      if (!plot.unlocked) {
        btn.className = 'farm-plot-btn locked';
        btn.innerHTML = `<strong>Plot #${plot.id + 1}</strong><span>Locked</span>`;
      } else if (!plot.cropId || plot.plantedAt === null) {
        btn.className = 'farm-plot-btn';
        btn.innerHTML = `<strong>Plot #${plot.id + 1}</strong><span style="color:#6ee7b7;">Empty · Tap to Plant</span>`;
      } else {
        const crop = CROP_CATALOG.find((c) => c.id === plot.cropId)!;
        const progress = computeCropProgress(
          plot.cropId,
          plot.plantedAt,
          plot.wateredAt,
          now,
          account.farmUpgrades.fertilizerLevel,
          this.cachedWatermillCount,
        );
        const watered = plot.wateredAt !== null && plot.wateredAt >= plot.plantedAt;
        btn.className = `farm-plot-btn ${progress.ready ? 'ready' : watered ? 'watered' : ''}`;
        const statusTxt = progress.ready
          ? 'READY! Harvest'
          : watered
            ? `${Math.ceil(progress.remainingSec)}s left`
            : 'Needs Water!';
        const titleEl = document.createElement('strong');
        titleEl.textContent = crop.name;
        const statusEl = document.createElement('span');
        statusEl.style.color = progress.ready ? '#fde68a' : watered ? '#7dd3fc' : '#fca5a5';
        statusEl.textContent = statusTxt;
        const barEl = document.createElement('div');
        barEl.className = 'farm-plot-bar';
        const fillEl = document.createElement('div');
        fillEl.className = 'farm-plot-fill';
        fillEl.style.width = `${Math.round(progress.progress * 100)}%`;
        barEl.appendChild(fillEl);
        btn.append(titleEl, statusEl, barEl);
        this.farmPlotRefs.push({ plotId: plot.id, btn, statusEl, fillEl });
      }
      btn.onclick = () => this.farmCallbacks?.onPlotAction(plot.id);
      grid.appendChild(btn);
    }

    const bulkRow = document.createElement('div');
    bulkRow.style.cssText = 'display:flex; flex-wrap:wrap; gap:8px;';
    const mkBtn = (text: string, cls: string, fn: () => void, disabled = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `dock-btn ${cls}`;
      b.textContent = text;
      b.disabled = disabled;
      b.onclick = fn;
      return b;
    };
    bulkRow.append(
      mkBtn('Plant Empty', 'active', () => this.farmCallbacks?.onPlantAllEmpty()),
      mkBtn('Water All', '', () => this.farmCallbacks?.onWaterAll()),
      mkBtn('Harvest Ready', 'accent', () => this.farmCallbacks?.onHarvestReady()),
    );

    const upgRow = document.createElement('div');
    upgRow.style.cssText = 'display:flex; flex-wrap:wrap; gap:8px; border-top:1px solid rgba(148,163,184,0.2); padding-top:10px;';
    const nextPlotCost = account.farmUpgrades.unlockedPlots >= 12 ? 150 : 90;
    const expandText = account.farmUpgrades.unlockedPlots >= 16 ? 'All 16 Plots Open' : `Expand +2 Plots (${nextPlotCost}G)`;
    const sprText = account.farmUpgrades.sprinklerLevel > 0 ? 'Auto-Sprinkler Active' : 'Auto-Sprinkler (140G + 1◆)';
    const fertLvl = account.farmUpgrades.fertilizerLevel;
    const fertText = fertLvl >= 4 ? 'Compost Max Lv 4' : `Rich Compost Lv ${fertLvl + 1} (${80 * fertLvl}G${fertLvl >= 2 ? ' + 1◆' : ''})`;
    upgRow.append(
      mkBtn(expandText, '', () => this.farmCallbacks?.onExpandPlots(), account.farmUpgrades.unlockedPlots >= 16),
      mkBtn(sprText, '', () => this.farmCallbacks?.onBuySprinkler(), account.farmUpgrades.sprinklerLevel > 0),
      mkBtn(fertText, '', () => this.farmCallbacks?.onBuyFertilizer(), fertLvl >= 4),
    );

    const bonusLine = document.createElement('div');
    bonusLine.style.cssText = 'font-size:12px; color:#94a3b8;';
    bonusLine.textContent = `Crops continue growing in real time while riding or offline · Greenhouse Yield x${this.cachedGreenhouseMult.toFixed(2)} · Tip: Click plots directly in 3D too!`;

    card.append(header, seedBar, grid, bulkRow, upgRow, bonusLine);
    panel.appendChild(card);
    if (prevScrollTop > 0) card.scrollTop = prevScrollTop;
  }

  public updateFarmProgress(): void {
    if (this.activePanel !== 'farm' || !this.cachedAccount || this.farmPlotRefs.length === 0) return;
    const now = Date.now();
    for (const ref of this.farmPlotRefs) {
      const plot = this.cachedAccount.farmPlots[ref.plotId];
      if (!plot || !plot.unlocked || !plot.cropId || plot.plantedAt === null) continue;
      const progress = computeCropProgress(
        plot.cropId,
        plot.plantedAt,
        plot.wateredAt,
        now,
        this.cachedAccount.farmUpgrades.fertilizerLevel,
        this.cachedWatermillCount,
      );
      const watered = plot.wateredAt !== null && plot.wateredAt >= plot.plantedAt;
      const nextClass = `farm-plot-btn ${progress.ready ? 'ready' : watered ? 'watered' : ''}`;
      if (ref.btn.className !== nextClass) ref.btn.className = nextClass;

      const statusTxt = progress.ready
        ? 'READY! Harvest'
        : watered
          ? `${Math.ceil(progress.remainingSec)}s left`
          : 'Needs Water!';
      if (ref.statusEl.textContent !== statusTxt) ref.statusEl.textContent = statusTxt;

      const nextColor = progress.ready ? 'rgb(253, 230, 138)' : watered ? 'rgb(125, 211, 252)' : 'rgb(252, 165, 165)';
      if (ref.statusEl.style.color !== nextColor) ref.statusEl.style.color = nextColor;

      const widthPct = `${Math.round(progress.progress * 100)}%`;
      if (ref.fillEl.style.width !== widthPct) ref.fillEl.style.width = widthPct;
    }
  }

  // ── Shop / Upgrades Panel ──────────────────────────────────────────────────
  private buildShopPanel(): void {
    const overlay = document.createElement('div');
    overlay.id = 'panel-shop';
    overlay.className = 'modal-overlay';
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closePanel();
    });
    this.container.appendChild(overlay);
    this.panels.set('shop', overlay);
  }

  public renderShopPanel(account: SaveAccountData): void {
    this.cachedAccount = account;
    const panel = this.panels.get('shop');
    if (!panel) return;
    const prevCard = panel.querySelector('.modal-card') as HTMLElement | null;
    const prevScrollTop = prevCard ? prevCard.scrollTop : 0;
    panel.replaceChildren();

    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.borderColor = '#38bdf8';

    const header = document.createElement('div');
    header.className = 'modal-header';
    const title = document.createElement('h2');
    title.className = 'modal-title';
    title.style.color = '#67e8f9';
    title.textContent = 'MINECART SHOP & UPGRADES';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'menu-close-btn';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => this.closePanel();
    header.append(title, closeBtn);

    const purse = document.createElement('div');
    purse.className = 'play-menu-balances';
    purse.innerHTML = `<span style="color:#fde68a;">⬡ ${account.totalGold} Gold</span><span style="color:#67e8f9;">◆ ${account.totalDiamonds} Diamonds</span><span style="color:#6ee7b7;">House Bonus x${this.cachedGoldMult.toFixed(2)}</span>`;

    const grid = document.createElement('div');
    grid.className = 'shop-grid';
    for (const def of UPGRADE_CATALOG) {
      const level = account.upgrades[def.key];
      const maxed = level >= def.maxLevel;
      const cost = getUpgradeCost(def, level);
      const canBuy = !maxed && account.totalGold >= cost.gold && account.totalDiamonds >= cost.diamonds;

      const tile = document.createElement('div');
      tile.className = 'shop-card';
      tile.innerHTML = `
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <strong style="font-size:15px;">${def.name}</strong>
            <span style="color:#38bdf8; font-size:12px; font-weight:800;">Lv ${level}/${def.maxLevel}</span>
          </div>
          <div style="color:#94a3b8; font-size:12px; line-height:1.4;">${def.description}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dock-btn ${canBuy ? 'accent' : ''}`;
      btn.disabled = maxed;
      btn.textContent = maxed
        ? 'MAX LEVEL'
        : `Upgrade (${cost.gold} Gold${cost.diamonds > 0 ? ` + ${cost.diamonds} ◆` : ''})`;
      btn.onclick = () => this.shopCallbacks?.onBuyUpgrade(def.key);
      tile.appendChild(btn);
      grid.appendChild(tile);
    }

    card.append(header, purse, grid);
    panel.appendChild(card);
    if (prevScrollTop > 0) card.scrollTop = prevScrollTop;
  }

  // ── Collections / Inventory Panel ──────────────────────────────────────────
  private buildCollectionsPanel(): void {
    const overlay = document.createElement('div');
    overlay.id = 'panel-collections';
    overlay.className = 'modal-overlay';
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closePanel();
    });
    this.container.appendChild(overlay);
    this.panels.set('collections', overlay);
  }

  public renderCollectionsPanel(account: SaveAccountData, storageLabel: string): void {
    this.cachedAccount = account;
    this.cachedStorageLabel = storageLabel;
    const panel = this.panels.get('collections');
    if (!panel) return;
    const prevCard = panel.querySelector('.modal-card') as HTMLElement | null;
    const prevScrollTop = prevCard ? prevCard.scrollTop : 0;
    panel.replaceChildren();

    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.borderColor = '#fbbf24';

    const header = document.createElement('div');
    header.className = 'modal-header';
    const title = document.createElement('h2');
    title.className = 'modal-title';
    title.style.color = '#fde68a';
    title.textContent = 'COLLECTIONS & INVENTORY';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'menu-close-btn';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => this.closePanel();
    header.append(title, closeBtn);

    const tiles: Array<[string, string]> = [
      ['Permanent Gold', `⬡ ${account.totalGold.toLocaleString()}`],
      ['Permanent Diamonds', `◆ ${account.totalDiamonds.toLocaleString()}`],
      ['Best Run Distance', `${account.bestDistanceMeters.toLocaleString()} m`],
      ['Best Run Score', `${account.bestScore.toLocaleString()}`],
      ['Best Combo Streak', `${account.bestCombo}x`],
      ['Total Expeditions', `${account.totalExpeditions}`],
      ['Lifetime Gold', `⬡ ${account.lifetimeGold.toLocaleString()}`],
      ['Lifetime Diamonds', `◆ ${account.lifetimeDiamonds.toLocaleString()}`],
      ['Crystal Shards', `${account.lifetimeShards}`],
      ['Rare Treasures', `${account.lifetimeTreasures}`],
      ['Structures Built', `${account.buildings.length} / ${BUILDING_CATALOG.length} catalog`],
      ['Farm Plots Unlocked', `${account.farmUpgrades.unlockedPlots} / 16`],
    ];

    const grid = document.createElement('div');
    grid.className = 'stats-grid';
    for (const [k, v] of tiles) {
      const t = document.createElement('div');
      t.className = 'stat-tile';
      t.innerHTML = `<div class="stat-label">${k}</div><div class="stat-val">${v}</div>`;
      grid.appendChild(t);
    }

    const footer = document.createElement('div');
    footer.style.cssText = 'font-size:12px; color:#94a3b8; display:flex; justify-content:space-between; align-items:center;';
    footer.textContent = `Persistence: ${storageLabel} (Schema v${account.version}) · All balances saved permanently.`;

    card.append(header, grid, footer);
    panel.appendChild(card);
    if (prevScrollTop > 0) card.scrollTop = prevScrollTop;
  }

  // ── Settings Panel ─────────────────────────────────────────────────────────
  private buildSettingsPanel(): void {
    const overlay = document.createElement('div');
    overlay.id = 'panel-settings';
    overlay.className = 'modal-overlay';
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closePanel();
    });
    this.container.appendChild(overlay);
    this.panels.set('settings', overlay);
  }

  public renderSettingsPanel(account: SaveAccountData): void {
    this.cachedAccount = account;
    const panel = this.panels.get('settings');
    if (!panel) return;
    panel.replaceChildren();
    const card = document.createElement('div'); card.className = 'modal-card';
    const header = document.createElement('div'); header.className = 'modal-header';
    const title = document.createElement('h2'); title.className = 'modal-title'; title.textContent = 'SETTINGS';
    const close = document.createElement('button'); close.type = 'button'; close.className = 'menu-close-btn'; close.textContent = '✕'; close.onclick = () => { const returnToStory = this.settingsReturnToStory; this.settingsReturnToStory = false; this.closePanel(); this.settingsCallbacks?.onCloseSettings(returnToStory); }; header.append(title, close);
    const list = document.createElement('div'); list.className = 'settings-list';
    const row = (label: string, description: string, button: HTMLButtonElement) => { const el = document.createElement('div'); el.className = 'settings-row'; const info = document.createElement('div'); info.className = 'settings-row-info'; const name = document.createElement('div'); name.className = 'settings-row-title'; name.textContent = label; const desc = document.createElement('div'); desc.className = 'settings-row-desc'; desc.textContent = description; info.append(name, desc); el.append(info, button); return el; };
    const toggle = (value: boolean, update: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.className = `dock-btn ${value ? 'active' : ''}`; b.textContent = value ? 'On' : 'Off'; b.onclick = update; return b; };
    list.append(row(SETTINGS_ITEMS[0], 'Music, warnings and ride effects', toggle(account.settings.soundEnabled, () => this.settingsCallbacks?.onUpdateSettings({ soundEnabled: !account.settings.soundEnabled }))));
    list.append(row(SETTINGS_ITEMS[1], 'Add action labels to track hazards', toggle(account.settings.colorBlindAssist, () => this.settingsCallbacks?.onUpdateSettings({ colorBlindAssist: !account.settings.colorBlindAssist }))));
    const quality = document.createElement('div'); quality.className = 'settings-row'; quality.style.flexDirection = 'column'; quality.style.alignItems = 'stretch';
    const qualityName = document.createElement('div'); qualityName.className = 'settings-row-title'; qualityName.textContent = SETTINGS_ITEMS[2];
    const qualityChoices = document.createElement('div'); qualityChoices.className = 'daily-profile-pills';
    for (const tier of ['low', 'medium', 'high'] as const) { const b = document.createElement('button'); b.type = 'button'; b.className = `daily-profile-pill ${this.graphicsQuality === tier ? 'active' : ''}`; b.textContent = tier.charAt(0).toUpperCase() + tier.slice(1); b.onclick = () => this.settingsCallbacks?.onSetQuality(tier); qualityChoices.appendChild(b); }
    quality.append(qualityName, qualityChoices); list.appendChild(quality);
    list.append(row(SETTINGS_ITEMS[3], 'Automatically eat available crops when Fern needs food', toggle(account.settings.autoEat, () => this.settingsCallbacks?.onUpdateSettings({ autoEat: !account.settings.autoEat }))));
    const houseRule = document.createElement('button'); houseRule.type = 'button'; houseRule.className = 'dock-btn'; houseRule.textContent = 'Show'; houseRule.onclick = () => this.settingsCallbacks?.onShowHouseRule();
    list.appendChild(row(SETTINGS_ITEMS[4], 'Review how Fern’s hunger and rescue work', houseRule));
    card.append(header, list); panel.appendChild(card);
  }

  private buildStoryPanel(): void {
    const overlay = document.createElement('div');
    overlay.id = 'panel-story';
    overlay.className = 'modal-overlay';
    this.container.appendChild(overlay);
    this.panels.set('story', overlay);
  }

  public renderStoryPanel(account: SaveAccountData): void {
    this.cachedAccount = account;
    const panel = this.panels.get('story');
    if (!panel) return;
    panel.replaceChildren();
    const card = document.createElement('div'); card.className = 'modal-card';
    const header = document.createElement('div'); header.className = 'modal-header';
    const title = document.createElement('h2'); title.className = 'modal-title'; title.textContent = 'RESCUE FERN';
    header.append(title);
    const sub = document.createElement('p'); sub.textContent = 'Collect every key on the line to unlock the prison gate. A collected key saves your checkpoint.';
    const spec = getStoryLevelSpec(account.story.currentLevel);
    const level = document.createElement('div'); level.className = 'story-level-card';
    const name = document.createElement('h3'); name.textContent = `Level ${spec.level} · ${spec.name}`;
    const keys = document.createElement('p'); keys.textContent = `${account.story.collectedKeyIndices.length} / ${spec.keysRequired} keys`;
    const hunger = document.createElement('p'); hunger.textContent = this.currentFarmState?.ok ? `Fern: ${this.currentFarmState.hungerState} · ${this.currentFarmState.remainingHours.toFixed(1)} hours fed` : 'Fern’s food status is loading';
    level.append(name, keys, hunger);
    const actions = document.createElement('div'); actions.className = 'story-level-actions';
    const daily = document.createElement('button'); daily.type = 'button'; daily.className = 'daily-primary-btn'; daily.textContent = DAILY_CHALLENGE_LABEL; daily.onclick = () => this.storyCallbacks?.onOpenDaily?.();
    const ride = document.createElement('button'); ride.type = 'button'; ride.className = 'dock-btn accent'; ride.textContent = 'Ride';
    ride.onclick = () => { this.closePanel(); this.storyCallbacks?.onPlayLevel(spec.level, account.story.checkpointDistanceMeters > 0); };
    const settings = document.createElement('button'); settings.type = 'button'; settings.className = 'dock-btn'; settings.textContent = 'Settings'; settings.onclick = () => this.openPanel('settings');
    actions.append(daily, ride, settings); card.append(header, sub, level, actions); panel.appendChild(card);
  }

  private buildDailyChallengeCard(): void {
    this.dailyChallengeEl = document.createElement('div');
    this.dailyChallengeEl.id = 'daily-launch';
    this.container.appendChild(this.dailyChallengeEl);
  }

  public showDailyChallengeCard(overview: DailyOverviewResponse, onPlay: () => void): void {
    this.dailyChallengeEl.replaceChildren();
    const card = document.createElement('section'); card.className = 'daily-launch-card';
    const meta = document.createElement('div'); meta.className = 'daily-meta-line';
    meta.textContent = `${overview.spec.dateLabel} · Daily #${overview.spec.routeNumber} · ${overview.spec.routeTitle}`;
    const title = document.createElement('h1'); title.className = 'daily-launch-title'; title.textContent = 'TODAY’S CANYON CHALLENGE';
    const desc = document.createElement('p'); desc.className = 'daily-launch-desc'; desc.textContent = 'Everyone rides the same seeded canyon today. Collect loot, dodge hazards and chase the daily distance targets.';
    const stats = document.createElement('div'); stats.className = 'daily-stats-strip';
    const stat = (label: string, value: string) => { const cell=document.createElement('div'); cell.className='daily-stat-cell'; const l=document.createElement('span'); l.className='daily-stat-label'; l.textContent=label; const v=document.createElement('strong'); v.className='daily-stat-value'; v.textContent=value; cell.append(l,v); return cell; };
    stats.append(stat('Streak', `${overview.streak}d`), stat("Today’s best", overview.dailyBestScore > 0 ? `${overview.dailyBestScore.toLocaleString()} pts` : '—'), stat('Gold target', `${overview.spec.targets.goldMeters} m`));
    const play = document.createElement('button'); play.type='button'; play.className='daily-primary-btn'; play.textContent=overview.playedToday ? 'Play today’s challenge again' : 'Play today’s challenge'; play.onclick=()=>{this.closeDailyChallengeCard();onPlay();};
    const back = document.createElement('button'); back.type='button'; back.className='daily-secondary-btn'; back.textContent='Back to Rescue Fern'; back.onclick=()=>this.closeDailyChallengeCard();
    card.append(meta,title,desc,stats,play,back); this.dailyChallengeEl.appendChild(card); this.dailyChallengeEl.classList.add('open');
  }

  public closeDailyChallengeCard(): void { this.dailyChallengeEl.classList.remove('open'); }

  public showDailyResults(summary: ExpeditionSummary, result: DailySubmitResponse | null, overview: DailyOverviewResponse, authoritative: boolean, callbacks: {
    onPlayAgain: () => void; onReturnToStory: () => void; onShareComment: () => Promise<DailyCommentResponse>; onSubscribeSubreddit: () => Promise<SubscribeSubredditResponse>;
  }): void {
    this.closePlayMenu(); this.closeDailyChallengeCard(); this.setRideContextHint(null); this.completionPanel.replaceChildren();
    const card=document.createElement('section'); card.className=`daily-result-card ${summary.endReason === 'collision' ? 'crash' : ''}`;
    const meta=document.createElement('div'); meta.className='daily-meta-line'; meta.textContent=`${overview.spec.dateLabel} · Daily #${overview.spec.routeNumber} · ${overview.spec.routeTitle}`;
    const title=document.createElement('h2'); title.textContent=!result ? 'CHECKING DAILY RUN' : authoritative ? 'DAILY RUN COMPLETE' : 'LOCAL RUN COMPLETE';
    const detail=document.createElement('p'); detail.className='daily-crash-banner'; detail.textContent=result?.ok ? `${authoritative ? 'Server-validated · ' : 'Local score · Not on the Reddit leaderboard · '}${summary.endReason === 'collision' ? 'Run ended at a hazard. ' : ''}${result.validatedDistance.toLocaleString()} m · ${result.validatedScore.toLocaleString()} pts · ${formatMedalLabel(result.medal)} · ${result.streak} day streak` : 'Your run has ended. The server is validating the result.';
    const list=document.createElement('div'); list.className='daily-lb';
    const heading=document.createElement('div'); heading.className='daily-lb-head'; heading.textContent=`Today’s top riders · ${result?.totalRidersToday ?? overview.totalRidersToday} players`; list.appendChild(heading);
    const leaderboard=result?.leaderboard ?? overview.leaderboard;
    for (const [i,entry] of leaderboard.slice(0,5).entries()) { const row=document.createElement('div'); row.className='daily-lb-row'; const who=document.createElement('span'); who.textContent=`#${i+1} ${entry.username}`; const score=document.createElement('span'); score.textContent=`${entry.score.toLocaleString()} · ${entry.distanceMeters} m`; row.append(who,score); list.appendChild(row); }
    const actions=document.createElement('div'); actions.className='daily-result-actions';
    const again=document.createElement('button'); again.type='button'; again.className='daily-primary-btn'; again.textContent='Play today’s challenge again'; again.onclick=()=>{this.hideCompletion();callbacks.onPlayAgain();};
    const story=document.createElement('button'); story.type='button'; story.className='daily-secondary-btn'; story.textContent='Back to Rescue Fern'; story.onclick=()=>{this.hideCompletion();callbacks.onReturnToStory();};
    actions.append(again,story);
    const social=document.createElement('div'); social.className='daily-result-row';
    const share=document.createElement('button'); share.type='button'; share.className='daily-secondary-btn'; share.textContent='Share in comments'; share.disabled=!result?.ok || !authoritative; share.onclick=()=>{void callbacks.onShareComment().then((res)=>this.showToast(res.message,res.ok?'ok':'warn'));};
    const subscribe=document.createElement('button'); subscribe.type='button'; subscribe.className='daily-secondary-btn'; subscribe.textContent='Join subreddit'; subscribe.onclick=()=>{void callbacks.onSubscribeSubreddit().then((res)=>this.showToast(res.message,res.ok?'ok':'warn'));};
    social.append(share,subscribe); card.append(meta,title,detail,list,actions,social); this.completionPanel.appendChild(card); this.completionPanel.style.display='flex';
  }

  public syncAccountSummaries(
    account: SaveAccountData,
    goldMult: number,
    greenhouseMult: number,
    watermillCount: number,
    storageLabel: string,
  ): void {
    this.cachedAccount = account;
    this.cachedGoldMult = goldMult;
    this.cachedGreenhouseMult = greenhouseMult;
    this.cachedWatermillCount = watermillCount;
    this.cachedStorageLabel = storageLabel;

    if (this.activePanel === 'shop') this.renderShopPanel(account);
    else if (this.activePanel === 'collections') this.renderCollectionsPanel(account, storageLabel);
    else if (this.activePanel === 'farm') this.renderFarmPanel(account);
    else if (this.activePanel === 'settings') this.renderSettingsPanel(account);
    else if (this.activePanel === 'story') this.renderStoryPanel(account);
    if (this.isBuildDockOpen()) this.renderBuildDock();
    this.setStoredResources(
      {
        orange: 0,
        emerald: 0,
        blue: 0,
        depositsMined: 0,
        gold: account.totalGold,
        diamonds: account.totalDiamonds,
        shards: account.lifetimeShards,
        treasures: account.lifetimeTreasures,
        bestScore: account.bestScore,
        bestCombo: account.bestCombo,
      },
      account.totalGold,
    );
  }

  public setMutedIcon(muted: boolean): void {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
  }

  private buildFarmAndFeed(): void {
    this.farmAndFeedEl = document.createElement('div');
    this.farmAndFeedEl.id = 'farm-and-feed';
    this.farmAndFeedEl.className = 'modal-overlay';
    this.container.appendChild(this.farmAndFeedEl);
  }

  public setStoryFarmState(state: StoryFarmStateResponse | null): void {
    this.currentFarmState = state;
    this.hungerHudEl.hidden = !state;
    if (!state?.ok) {
      this.hungerHudLabelEl.textContent = 'FERN · HUNGER STATUS UNAVAILABLE';
      this.hungerHudFillEl.style.width = '0%';
      this.hungerHudFillEl.dataset.state = 'unavailable';
      return;
    }
    const remaining = Math.max(0, state.remainingHours);
    const status = state.hungerState.toUpperCase();
    const timeLabel = state.hungerState === 'starving' ? 'GRACE PERIOD' : `${remaining.toFixed(1)} h`;
    this.hungerHudLabelEl.textContent = `FERN · ${status} · ${timeLabel}`;
    this.hungerHudFillEl.style.width = `${Math.max(0, Math.min(100, (remaining / 48) * 100))}%`;
    this.hungerHudFillEl.dataset.state = state.hungerState;
    if (this.farmAndFeedEl?.classList.contains('open')) this.renderFarmAndFeed(state);
  }

  private openFarmAndFeed(): void {
    this.storyFarmCallbacks?.onOpen();
  }

  public showFarmAndFeed(state: StoryFarmStateResponse): void {
    this.currentFarmState = state;
    this.updateHungerHudFromState(state);
    this.renderFarmAndFeed(state);
    this.farmAndFeedEl.classList.add('open');
  }

  public showStarvationDeath(onContinue: () => void): void {
    const overlay = document.createElement('div'); overlay.className = 'modal-overlay open'; overlay.style.zIndex = '100';
    const card = document.createElement('section'); card.className = 'modal-card';
    const title = document.createElement('h2'); title.className = 'modal-title'; title.textContent = 'FERN NEEDS RESCUING';
    const copy = document.createElement('p'); copy.className = 'farm-feed-status'; copy.textContent = 'Fern’s grace period ended. Your story has restarted at Level 0.';
    const button = document.createElement('button'); button.type = 'button'; button.className = 'daily-primary-btn'; button.textContent = 'Continue at Level 0';
    button.onclick = () => { overlay.remove(); onContinue(); };
    card.append(title, copy, button); overlay.appendChild(card); this.container.appendChild(overlay);
  }

  public closeFarmAndFeed(): void {
    this.farmAndFeedEl?.classList.remove('open');
    this.storyFarmCallbacks?.onClose();
  }

  private updateHungerHudFromState(state: StoryFarmStateResponse): void {
    if (!state.ok) return;
    const remaining = Math.max(0, state.remainingHours);
    const timeLabel = state.hungerState === 'starving' ? 'GRACE PERIOD' : `${remaining.toFixed(1)} h`;
    this.hungerHudLabelEl.textContent = `FERN · ${state.hungerState.toUpperCase()} · ${timeLabel}`;
    this.hungerHudFillEl.style.width = `${Math.max(0, Math.min(100, (remaining / 48) * 100))}%`;
    this.hungerHudFillEl.dataset.state = state.hungerState;
  }

  private renderFarmAndFeed(state: StoryFarmStateResponse): void {
    this.farmAndFeedEl.replaceChildren();
    const card = document.createElement('section');
    card.className = 'modal-card farm-feed-card';
    const header = document.createElement('header');
    header.className = 'modal-header';
    const title = document.createElement('h2');
    title.className = 'modal-title';
    title.textContent = 'FARM AND FEED FERN';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'menu-close-btn';
    close.textContent = '✕';
    close.setAttribute('aria-label', 'Close Farm and Feed');
    close.onclick = () => this.closeFarmAndFeed();
    header.append(title, close);

    const status = document.createElement('p');
    status.className = 'farm-feed-status';
    status.textContent =
      state.hungerState === 'starving'
        ? 'Fern is in the six-hour grace window. Feed her now.'
        : state.hungerState === 'hungry'
          ? 'Fern is getting hungry. A meal adds crop-specific hours.'
          : state.hungerState === 'dead'
            ? 'The server is restarting the story at Level 0.'
            : `Fern is fed for about ${Math.max(0, state.remainingHours).toFixed(1)} more hours.`;

    const pantry = document.createElement('div');
    pantry.className = 'farm-feed-pantry';
    const pantryTitle = document.createElement('h3');
    pantryTitle.textContent = 'Pantry';
    pantry.appendChild(pantryTitle);
    for (const crop of CROP_CATALOG) {
      const row = document.createElement('div');
      row.className = 'farm-feed-food-row';
      const name = document.createElement('span');
      name.textContent = `${crop.name} · ${state.pantry[crop.id] ?? 0} · +${CROP_MEAL_HOURS[crop.id]} h`;
      const eat = document.createElement('button');
      eat.type = 'button';
      eat.className = 'daily-primary-btn';
      eat.textContent = 'Feed Fern';
      eat.disabled = (state.pantry[crop.id] ?? 0) < 1;
      eat.onclick = () => this.storyFarmCallbacks?.onEat(crop.id);
      row.append(name, eat);
      pantry.appendChild(row);
    }

    const farm = document.createElement('div');
    farm.className = 'farm-feed-plots';
    const farmTitle = document.createElement('h3');
    farmTitle.textContent = 'Farm plots';
    farm.appendChild(farmTitle);
    for (const plot of state.plots) {
      if (!plot.unlocked) continue;
      const row = document.createElement('div');
      row.className = 'farm-feed-plot-row';
      const detail = document.createElement('span');
      if (!plot.cropId || plot.plantedAt === null) {
        detail.textContent = `Plot ${plot.id + 1} · Empty`;
        const select = document.createElement('select');
        select.setAttribute('aria-label', `Crop for plot ${plot.id + 1}`);
        for (const crop of CROP_CATALOG) {
          const option = document.createElement('option');
          option.value = crop.id;
          option.textContent = crop.name;
          select.appendChild(option);
        }
        const plant = document.createElement('button');
        plant.type = 'button';
        plant.className = 'daily-secondary-btn';
        plant.textContent = 'Plant';
        plant.onclick = () => this.storyFarmCallbacks?.onPlant({ plotId: plot.id, cropId: select.value as CropId });
        row.append(detail, select, plant);
      } else {
        const crop = getCropDefinition(plot.cropId);
        const elapsed = Math.max(0, (state.serverNow - plot.plantedAt) / 1000);
        const remaining = Math.max(0, Math.ceil(crop.growDurationSec - elapsed));
        const ready = remaining === 0;
        detail.textContent = `Plot ${plot.id + 1} · ${crop.name} · ${ready ? 'Ready' : `${remaining}s`}`;
        if (ready) {
          const harvest = document.createElement('button');
          harvest.type = 'button';
          harvest.className = 'daily-primary-btn';
          harvest.textContent = 'Harvest';
          harvest.onclick = () => this.storyFarmCallbacks?.onHarvest(plot.id);
          row.append(detail, harvest);
        } else {
          const water = document.createElement('button');
          water.type = 'button';
          water.className = 'daily-secondary-btn';
          water.textContent = 'Water';
          water.onclick = () => this.storyFarmCallbacks?.onWater(plot.id);
          row.append(detail, water);
        }
      }
      farm.appendChild(row);
    }

    card.append(header, status, pantry, farm);
    this.farmAndFeedEl.appendChild(card);
  }

  public updateRideHud(
    stats: RideRunStats,
    multiplier: number,
    biomeLabel: string,
    isWater: boolean,
    speedMps: number,
    storedGold: number,
    storedDiamonds: number,
    inRide: boolean,
    branchState: { visible: boolean; selectedSide: -1 | 1; leftLabel: string; rightLabel: string },
    dt = 0,
    runMode: RunMode = 'story',
    storyGateMeters = 0,
  ): void {
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastEl.classList.remove('visible');
    }

    const shownGold = inRide ? stats.gold : storedGold;
    const shownDiamonds = inRide ? stats.diamonds : storedDiamonds;

    if (shownGold !== this.lastGold) {
      this.goldValue.textContent = String(shownGold);
      if (this.lastGold >= 0 && shownGold > this.lastGold) this.triggerPop(this.goldBadge);
      this.lastGold = shownGold;
    }
    if (shownDiamonds !== this.lastDiamonds) {
      this.diamondValue.textContent = String(shownDiamonds);
      if (this.lastDiamonds >= 0 && shownDiamonds > this.lastDiamonds) this.triggerPop(this.diamondBadge);
      this.lastDiamonds = shownDiamonds;
    }

    this.goldSub.textContent = inRide ? `Vault ${storedGold}` : '';
    this.diamondSub.textContent = inRide ? `Vault ${storedDiamonds}` : '';

    const distMeters = Math.floor(stats.distanceMeters);
    if (runMode === 'story' && storyGateMeters > 0) {
      this.distBadge.textContent = `${distMeters} / ${storyGateMeters} m · Gate`;
    } else { this.distBadge.textContent = `${distMeters} m`; }
    this.biomeBadge.textContent = biomeLabel;
    this.biomeBadge.classList.toggle('water', isWater);

    if (inRide && stats.combo > 0) {
      this.comboBadge.classList.add('active');
      this.comboMultText.textContent = `x${multiplier}`;
      this.comboCountText.textContent = `${stats.combo} streak`;
      const pct = Math.max(0, Math.min(1, stats.comboTimer / 4.5));
      this.comboFill.style.transform = `scaleX(${pct})`;
    } else {
      this.comboBadge.classList.remove('active');
    }

    const kmh = Math.round(speedMps * 2.8);
    this.speedText.textContent = `${kmh} km/h`;
    this.boostFill.style.width = `${Math.round(stats.boostCharge)}%`;
    this.boostText.textContent = stats.boostActive ? 'TURBO!' : stats.boostCharge >= 15 ? 'SHIFT' : 'LOW';

    if (inRide && branchState.visible) {
      this.branchBanner.classList.add('visible');
      this.branchLeftEl.textContent = `◀ A: ${branchState.leftLabel}`;
      this.branchRightEl.textContent = `D: ${branchState.rightLabel} ▶`;
      this.branchLeftEl.classList.toggle('selected', branchState.selectedSide < 0);
      this.branchRightEl.classList.toggle('selected', branchState.selectedSide > 0);
    } else {
      this.branchBanner.classList.remove('visible');
    }

    if (this.activePanel === 'farm') {
      this.updateFarmProgress();
    }
  }

  private triggerPop(el: HTMLElement): void {
    el.classList.remove('hud-pop');
    void el.offsetWidth;
    el.classList.add('hud-pop');
  }

  public spawnFloatingText(screenX: number, screenY: number, text: string, color = '#fde68a'): void {
    const slot = this.floatingPool.find((f) => !f.active) ?? this.floatingPool[0];
    if (!slot) return;
    slot.active = true;
    slot.x = screenX;
    slot.y = screenY;
    slot.vy = -58;
    slot.life = 0;
    slot.maxLife = 0.85;
    slot.el.textContent = text;
    slot.el.style.color = color;
    slot.el.style.opacity = '1';
    slot.el.style.transform = `translate3d(${Math.round(slot.x)}px, ${Math.round(slot.y)}px, 0) translate(-50%, -50%) scale(1.05)`;
  }

  public updateFloatingTexts(dt: number): void {
    for (let i = 0; i < this.floatingPool.length; i++) {
      const f = this.floatingPool[i]!;
      if (!f.active) continue;
      f.life += dt;
      if (f.life >= f.maxLife) {
        f.active = false;
        f.el.style.opacity = '0';
        continue;
      }
      f.y += f.vy * dt;
      const t = f.life / f.maxLife;
      const alpha = t < 0.25 ? 1 : 1 - (t - 0.25) / 0.75;
      const scale = 1.05 - t * 0.15;
      f.el.style.opacity = alpha.toFixed(2);
      f.el.style.transform = `translate3d(${Math.round(f.x)}px, ${Math.round(f.y)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(2)})`;
    }
  }

  private buildCompletionPanel(): HTMLElement {
    const panel = document.createElement('section');
    panel.id = 'expedition-complete';
    panel.style.cssText = 'position:absolute;inset:0;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(12,9,20,.82);z-index:62;';
    this.container.appendChild(panel);
    return panel;
  }

  public setStatus(text: string): void {
    this.hudStatus.textContent = text;
  }

  public setLocation(text: string): void {
    this.hudLocation.textContent = text;
  }

  public setControlsHint(text: string): void {
    const hint = document.getElementById('controls-hint');
    if (hint) hint.textContent = text;
  }

  private buildHazardTelegraphHud(): void {
    const prompt = document.createElement('div');
    prompt.id = 'hazard-prompt';
    const icon = document.createElement('span');
    icon.className = 'hazard-icon';
    const word = document.createElement('span');
    word.className = 'hazard-word';
    prompt.append(icon, word);
    this.hazardPromptEl = prompt;
    this.hazardPromptIconEl = icon;
    this.hazardPromptWordEl = word;
    this.container.appendChild(prompt);

    const ring = document.createElement('div');
    ring.id = 'hazard-clear-ring';
    this.hazardClearRingEl = ring;
    this.container.appendChild(ring);
  }

  public setHazardPrompt(prompt: { icon: string; word: string; color: string } | null): void {
    if (!prompt) {
      this.hazardPromptEl.classList.remove('visible');
      return;
    }
    if (this.hazardPromptIconEl.textContent !== prompt.icon) {
      this.hazardPromptIconEl.textContent = prompt.icon;
    }
    if (this.hazardPromptWordEl.textContent !== prompt.word) {
      this.hazardPromptWordEl.textContent = prompt.word;
    }
    this.hazardPromptEl.style.borderColor = prompt.color;
    this.hazardPromptEl.style.color = prompt.color;
    this.hazardPromptEl.classList.add('visible');
  }

  public triggerHazardClearRing(cssColor: string): void {
    this.hazardClearRingEl.style.borderColor = cssColor;
    this.hazardClearRingEl.classList.remove('flash');
    void this.hazardClearRingEl.offsetWidth;
    this.hazardClearRingEl.classList.add('flash');
  }

  private buildStoryCountdown(): void {
    const el = document.createElement('div');
    el.id = 'story-countdown';
    const badge = document.createElement('div');
    badge.className = 'story-countdown-badge';
    el.appendChild(badge);
    this.storyCountdownEl = el;
    this.storyCountdownBadgeEl = badge;
    this.container.appendChild(el);
  }

  public setStoryCountdown(label: string | null): void {
    if (!label) {
      this.storyCountdownEl.classList.remove('visible');
      return;
    }
    if (this.storyCountdownBadgeEl.textContent !== label) {
      this.storyCountdownBadgeEl.textContent = label;
    }
    this.storyCountdownEl.classList.add('visible');
  }

  private buildCutsceneOverlay(): void {
    const overlay = document.createElement('div');
    overlay.id = 'story-cutscene-overlay';

    const topBar = document.createElement('div');
    topBar.className = 'cutscene-top-bar';

    const progress = document.createElement('div');
    progress.className = 'cutscene-progress';
    progress.textContent = 'STORY CUTSCENE';

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.id = 'btn-skip-cutscene';
    skipBtn.className = 'cutscene-skip-btn';
    skipBtn.textContent = 'Skip ▶▶';
    skipBtn.onclick = () => {
      this.cutsceneSkipCb?.();
    };
    topBar.append(progress, skipBtn);

    const bottomBar = document.createElement('div');
    bottomBar.className = 'cutscene-bottom-bar';

    const speaker = document.createElement('div');
    speaker.className = 'cutscene-speaker';

    const caption = document.createElement('div');
    caption.className = 'cutscene-caption';

    const hint = document.createElement('div');
    hint.className = 'cutscene-hint';
    hint.textContent = 'Press Space / Esc or tap Skip';

    bottomBar.append(speaker, caption, hint);
    overlay.append(topBar, bottomBar);

    this.cutsceneOverlayEl = overlay;
    this.cutsceneProgressEl = progress;
    this.cutsceneSpeakerEl = speaker;
    this.cutsceneCaptionEl = caption;
    this.container.appendChild(overlay);
  }

  public showCutsceneOverlay(
    speaker: string,
    caption: string,
    progressLabel: string,
    onSkip: () => void,
  ): void {
    this.cutsceneSkipCb = onSkip;
    this.cutsceneSpeakerEl.textContent = speaker;
    this.cutsceneCaptionEl.textContent = caption;
    this.cutsceneProgressEl.textContent = progressLabel;
    this.cutsceneOverlayEl.classList.add('visible');
    document.body.classList.add('in-cutscene');
  }

  public hideCutsceneOverlay(): void {
    this.cutsceneSkipCb = null;
    this.cutsceneOverlayEl.classList.remove('visible');
    document.body.classList.remove('in-cutscene');
  }

  public isCutsceneOverlayOpen(): boolean {
    return this.cutsceneOverlayEl.classList.contains('visible');
  }

  private buildFernSpeechBubble(): void {
    const bubble = document.createElement('div');
    bubble.id = 'fern-speech-bubble';
    const tag = document.createElement('span');
    tag.className = 'fern-bubble-tag';
    tag.textContent = 'FERN';
    const text = document.createElement('span');
    text.className = 'fern-bubble-text';
    bubble.append(tag, text);
    this.fernBubbleEl = bubble;
    this.fernBubbleTextEl = text;
    this.container.appendChild(bubble);
  }

  public showFernSpeech(text: string, durationSec = 3.0): void {
    if (!text) return;
    this.fernBubbleTextEl.textContent = text;
    this.fernBubbleTimer = Math.max(0.5, durationSec);
    this.fernBubbleEl.classList.add('visible');
  }

  public hideFernSpeech(): void {
    this.fernBubbleTimer = 0;
    this.fernBubbleEl.classList.remove('visible');
  }

  public updateFernSpeech(dt: number): void {
    if (this.fernBubbleTimer <= 0) return;
    this.fernBubbleTimer = Math.max(0, this.fernBubbleTimer - dt);
    if (this.fernBubbleTimer === 0) {
      this.fernBubbleEl.classList.remove('visible');
    }
  }

  public setStoryKeyHud(
    state: {
      visible: boolean;
      level: number;
      levelName: string;
      keysRequired: number;
      collectedKeyIndices: ReadonlyArray<number>;
      nextTargetLabel: string;
    } | null,
  ): void {
    if (!state || !state.visible) {
      this.storyKeyHudEl.classList.remove('visible');
      return;
    }
    this.storyKeyHudEl.classList.add('visible');
    const titleStr = `Lv ${state.level} · ${state.levelName}`;
    if (this.storyHudTitleEl.textContent !== titleStr) {
      this.storyHudTitleEl.textContent = titleStr;
    }

    if (this.storyHudLastCount !== state.keysRequired) {
      this.storyHudLastCount = state.keysRequired;
      this.storyHudSlotsEl.replaceChildren();
      this.storyHudSlotEls = [];
      if (state.keysRequired === 0) {
        const tag = document.createElement('span');
        tag.style.cssText = 'font-size:11px;font-weight:700;color:#6ee7b7;';
        tag.textContent = 'Training Stretch';
        this.storyHudSlotsEl.appendChild(tag);
      } else {
        for (let i = 0; i < state.keysRequired; i++) {
          const slot = document.createElement('span');
          slot.className = 'story-key-slot';
          slot.textContent = '⚷';
          this.storyHudSlotsEl.appendChild(slot);
          this.storyHudSlotEls.push(slot);
        }
      }
    }

    const collectedSet = new Set(state.collectedKeyIndices);
    for (let i = 0; i < this.storyHudSlotEls.length; i++) {
      this.storyHudSlotEls[i]!.classList.toggle('collected', collectedSet.has(i));
    }

    if (this.storyHudTargetEl.textContent !== state.nextTargetLabel) {
      this.storyHudTargetEl.textContent = state.nextTargetLabel;
    }
  }

  public flashStoryKeySlot(keyIndex: number): void {
    const slot = this.storyHudSlotEls[keyIndex];
    if (!slot) return;
    slot.classList.add('collected');
    slot.classList.remove('pop');
    void slot.offsetWidth;
    slot.classList.add('pop');
  }

  private buildRideContextHint(): void {
    const el = document.createElement('div');
    el.id = 'ride-context-hint';
    this.rideContextHintEl = el;
    this.container.appendChild(el);
  }

  public setRideContextHint(text: string | null): void {
    if (!text) {
      this.rideContextHintEl.classList.remove('visible');
      return;
    }
    if (this.rideContextHintEl.textContent !== text) {
      this.rideContextHintEl.textContent = text;
    }
    this.rideContextHintEl.classList.add('visible');
  }

  public showStoryLevelComplete(summary: StoryLevelCompletionSummary, callbacks: {
    onNextLevel: () => void; onFarmAndFeed: () => void; onStartNewStory: () => void;
  }): void {
    this.closePlayMenu(); this.setRideContextHint(null); this.completionPanel.replaceChildren();
    const card = document.createElement('div'); card.className = 'daily-result-card'; card.style.borderColor = '#34d399';
    const meta = document.createElement('div'); meta.className = 'daily-meta-line'; meta.textContent = `LEVEL ${summary.level} COMPLETE`;
    const title = document.createElement('h2'); title.textContent = `${summary.levelName} · Gate Unlocked!`; title.style.cssText = 'margin:0;color:#fffaf0;font-size:20px;font-weight:900;';
    const mins = Math.floor(summary.elapsedSec / 60); const secs = (summary.elapsedSec % 60).toFixed(1).padStart(4, '0');
    const rows: Array<[string,string]> = [
      ['Clear time', `${mins}:${secs}`],
      ['Keys', summary.keysRequired === 0 ? 'Training complete' : `${summary.keysCollected} / ${summary.keysRequired}`],
      ['Coins', `+${summary.goldCollected} gold · +${summary.diamondsCollected} ◆`],
    ];
    const list = document.createElement('div'); list.style.cssText = 'display:grid;grid-template-columns:1fr auto;gap:7px 12px;padding:12px;background:#ffffff0d;border-radius:10px;font-size:13px;';
    for (const [label,value] of rows) { const a=document.createElement('span'); a.textContent=label; const b=document.createElement('strong'); b.textContent=value; list.append(a,b); }
    const actions = document.createElement('div'); actions.className = 'daily-result-actions';
    const feed = document.createElement('button'); feed.type='button'; feed.className='daily-secondary-btn'; feed.textContent='Farm and Feed'; feed.onclick=()=>{this.hideCompletion();callbacks.onFarmAndFeed();};
    const next = document.createElement('button'); next.type='button'; next.className='daily-primary-btn';
    if (summary.nextLevel !== null) { next.textContent='Next level'; next.onclick=()=>{this.hideCompletion();callbacks.onNextLevel();}; }
    else { next.textContent='Start a new story'; next.onclick=()=>{this.hideCompletion();callbacks.onStartNewStory();}; }
    actions.append(feed,next);
    if (summary.nextLevel === null) {
      const credits=document.createElement('div'); credits.className='story-credits-box';
      const ct=document.createElement('div'); ct.className='story-credits-title'; ct.textContent=STORY_SCRIPT.gateScene.creditsTitle;
      const cs=document.createElement('div'); cs.className='story-credits-sub'; cs.textContent=STORY_SCRIPT.gateScene.creditsSubtitle; credits.append(ct,cs); card.append(meta,title,credits,list,actions);
    } else card.append(meta,title,list,actions);
    this.completionPanel.appendChild(card); this.completionPanel.style.display='flex';
  }

  public showStoryGateMissed(
    info: {
      level: number;
      levelName: string;
      keysCollected: number;
      keysRequired: number;
      checkpointMeters: number;
      goldEarned: number;
    },
    callbacks: {
      onRetryCheckpoint: () => void;
      onRestartLevel: () => void;
    },
  ): void {
    this.closePlayMenu();
    this.setRideContextHint(null);
    this.completionPanel.replaceChildren();

    const missing = Math.max(1, info.keysRequired - info.keysCollected);
    const card = document.createElement('div');
    card.className = 'daily-result-card crash';

    const meta = document.createElement('div');
    meta.className = 'daily-meta-line';
    meta.style.color = '#fca5a5';
    meta.textContent = `PRISON GATE LOCKED · LEVEL ${info.level}`;

    const title = document.createElement('h2');
    title.textContent = `Need ${missing} more key${missing === 1 ? '' : 's'}!`;
    title.style.cssText = 'margin:0;color:#fecaca;font-size:20px;font-weight:900;';

    const msg = document.createElement('div');
    msg.className = 'daily-crash-banner';
    msg.textContent = `You reached ${info.levelName}'s Prison Gate with ${info.keysCollected} of ${info.keysRequired} keys. Grab every key on the line to break the lock.`;

    const actions = document.createElement('div');
    actions.className = 'daily-result-actions';

    if (info.checkpointMeters > 0) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'daily-primary-btn';
      retryBtn.textContent = `Retry from Checkpoint (${info.checkpointMeters} m)`;
      retryBtn.onclick = () => {
        this.hideCompletion();
        callbacks.onRetryCheckpoint();
      };
      actions.appendChild(retryBtn);
    }

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = info.checkpointMeters > 0 ? 'daily-secondary-btn' : 'daily-primary-btn';
    restartBtn.textContent = 'Restart Level';
    restartBtn.onclick = () => {
      this.hideCompletion();
      callbacks.onRestartLevel();
    };

    actions.appendChild(restartBtn);
    card.append(meta, title, msg, actions);
    this.completionPanel.appendChild(card);
    this.completionPanel.style.display = 'flex';
  }

  public hideCompletion(): void {
    this.completionPanel.style.display = 'none';
  }

  public isCompletionOpen(): boolean {
    return this.completionPanel.style.display === 'flex';
  }

  public setStoredResources(storage: PersistentStorage, coins: number): void {
    const goldEl = document.getElementById('stored-gold');
    const diamondEl = document.getElementById('stored-diamonds');
    const emerald = document.getElementById('stored-emerald');
    const crystals = document.getElementById('stored-crystals');
    const storedCoins = document.getElementById('stored-coins');
    const bestScore = document.getElementById('stored-best-score');
    if (goldEl) goldEl.textContent = `⬡ ${storage.gold}`;
    if (diamondEl) diamondEl.textContent = `◆ ${storage.diamonds}`;
    if (emerald) emerald.textContent = `◆ ${storage.emerald}`;
    if (crystals) crystals.textContent = `◆ ${storage.orange + storage.blue + storage.shards}`;
    if (storedCoins) storedCoins.textContent = `${coins}`;
    if (bestScore) bestScore.textContent = `${storage.bestScore.toLocaleString()} pts (Best Streak ${storage.bestCombo})`;
  }

  public setInteractPrompt(visible: boolean, text?: string): void {
    if (visible) {
      this.interactHint.style.display = 'block';
      this.interactHint.textContent = text || 'Press E to interact';
    } else {
      this.interactHint.style.display = 'none';
    }
  }

  // ── Legacy Panels preserved for Home Base Interactables ───────────────────
  private buildMissionPanel(): void {
    const panel = document.createElement('div');
    panel.id = 'panel-mission';
    panel.style.cssText = `
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 420px;
      max-width: 90vw;
      background: rgba(10, 17, 32, 0.96);
      border: 2px solid #f59e0b;
      border-radius: 12px;
      padding: 24px;
      font-family: Arial, sans-serif;
      color: #f1f5f9;
      display: none;
      z-index: 54;
      box-shadow: 0 0 30px rgba(245, 158, 11, 0.2);
    `;

    const header = document.createElement('div');
    header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid #334155; padding-bottom:12px;';
    const title = document.createElement('h2');
    title.textContent = 'Mission Board';
    title.style.cssText = 'margin:0; color:#f59e0b; font-size:24px;';
    const close = document.createElement('button');
    close.textContent = '✕';
    close.style.cssText = 'background:none; border:none; color:#f1f5f9; font-size:20px; cursor:pointer; min-width:44px; min-height:44px;';
    close.onclick = () => this.closePanel();
    header.append(title, close);

    const list = document.createElement('div');
    list.id = 'mission-list';
    list.style.cssText = 'display:flex; flex-direction:column; gap:12px; max-height:400px; overflow-y:auto;';

    panel.append(header, list);
    this.container.appendChild(panel);
    this.panels.set('mission', panel);
  }

  private buildWorkshopPanel(): void {
    const panel = document.createElement('div');
    panel.id = 'panel-workshop';
    panel.style.cssText = `
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 420px;
      max-width: 90vw;
      background: rgba(10, 17, 32, 0.96);
      border: 2px solid #22d3ee;
      border-radius: 12px;
      padding: 24px;
      font-family: Arial, sans-serif;
      color: #f1f5f9;
      display: none;
      z-index: 54;
      box-shadow: 0 0 30px rgba(34, 211, 238, 0.2);
    `;

    const header = document.createElement('div');
    header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid #334155; padding-bottom:12px;';
    const title = document.createElement('h2');
    title.textContent = 'Minecart Workshop';
    title.style.cssText = 'margin:0; color:#22d3ee; font-size:24px;';
    const close = document.createElement('button');
    close.textContent = '✕';
    close.style.cssText = 'background:none; border:none; color:#f1f5f9; font-size:20px; cursor:pointer; min-width:44px; min-height:44px;';
    close.onclick = () => this.closePanel();
    header.append(title, close);

    const body = document.createElement('div');
    body.style.cssText = 'display:flex; flex-direction:column; gap:14px;';
    body.innerHTML = `
      <p style="margin:0; color:#cbd5e1; line-height:1.45;">Tune your rail coaster, magnet coils, turbo booster, and deployable Wonderla hydro pontoons.</p>
      <div style="padding:12px; background:rgba(255,255,255,0.05); border-radius:8px; font-size:13px; color:#94a3b8; line-height:1.5;">
        <div><strong style="color:#38bdf8;">A / D or ◀ ▶</strong> — Steer lanes & choose Branch Forks</div>
        <div><strong style="color:#fbbf24;">Space / W</strong> — Jump barriers, gaps & broken rails</div>
        <div><strong style="color:#fb923c;">S / Down</strong> — Duck under beams & stalactites</div>
        <div><strong style="color:#34d399;">Shift</strong> — Activate Turbo Boost</div>
      </div>
      <div style="display:flex; gap:10px;">
        <button id="btn-open-shop-from-workshop" style="flex:1; min-height:44px; padding:10px; background:#f59e0b; color:#1f120d; border:none; border-radius:8px; font-weight:bold; cursor:pointer;">Open Upgrades Shop</button>
        <button id="btn-build-cart" style="flex:1; min-height:44px; padding:10px; background:#22d3ee; color:#0a1120; border:none; border-radius:8px; font-weight:bold; cursor:pointer;">Close</button>
      </div>
    `;

    panel.append(header, body);
    this.container.appendChild(panel);
    this.panels.set('workshop', panel);
  }

  private buildStoragePanel(): void {
    const panel = document.createElement('div');
    panel.id = 'panel-storage';
    panel.style.cssText = `
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 440px;
      max-width: 90vw;
      background: rgba(10, 17, 32, 0.96);
      border: 2px solid #10b981;
      border-radius: 12px;
      padding: 24px;
      font-family: Arial, sans-serif;
      color: #f1f5f9;
      display: none;
      z-index: 54;
      box-shadow: 0 0 30px rgba(16, 185, 129, 0.2);
    `;

    const header = document.createElement('div');
    header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid #334155; padding-bottom:12px;';
    const title = document.createElement('h2');
    title.textContent = 'Storage Chest';
    title.style.cssText = 'margin:0; color:#10b981; font-size:24px;';
    const close = document.createElement('button');
    close.textContent = '✕';
    close.style.cssText = 'background:none; border:none; color:#f1f5f9; font-size:20px; cursor:pointer; min-width:44px; min-height:44px;';
    close.onclick = () => this.closePanel();
    header.append(title, close);

    const body = document.createElement('div');
    body.style.cssText = 'display:flex; flex-direction:column; gap:14px;';
    body.innerHTML = `
      <p style="margin:0; color:#94a3b8;">Permanent account vault:</p>
      <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:12px; padding:12px; background:rgba(255,255,255,0.04); border-radius:10px;">
        <div style="text-align:center;">
          <div id="stored-gold" style="color:#fbbf24; font-weight:bold; font-size:16px;">⬡ 0</div>
          <div style="color:#94a3b8; font-size:12px;">Gold</div>
        </div>
        <div style="text-align:center;">
          <div id="stored-diamonds" style="color:#38bdf8; font-weight:bold; font-size:16px;">◆ 0</div>
          <div style="color:#94a3b8; font-size:12px;">Diamonds</div>
        </div>
        <div style="text-align:center;">
          <div id="stored-crystals" style="color:#fb923c; font-weight:bold; font-size:16px;">◆ 0</div>
          <div style="color:#94a3b8; font-size:12px;">Shards</div>
        </div>
      </div>
      <div id="stored-best-score" style="color:#cbd5e1; font-size:12px;">0 pts (Best Streak 0)</div>
      <div style="display:flex; gap:10px;">
        <button id="btn-open-collections-from-chest" style="min-height:44px; padding:10px 16px; background:#f59e0b; color:#1f120d; border:none; border-radius:8px; font-weight:bold; cursor:pointer;">Full Collections</button>
        <button id="btn-close-storage" style="min-height:44px; padding:10px 20px; background:#10b981; color:#0a1120; border:none; border-radius:8px; font-weight:bold; cursor:pointer;">Close</button>
      </div>
    `;

    panel.append(header, body);
    this.container.appendChild(panel);
    this.panels.set('storage', panel);
  }

  public openPanel(type: PanelType): void {
    this.settingsReturnToStory = type === 'settings' && this.activePanel === 'story';
    this.closePanel();
    this.closePlayMenu();
    this.activePanel = type;
    const panel = this.panels.get(type);
    if (!panel) return;

    if (type === 'mission') {
      panel.style.display = 'block';
      this.renderMissions();
    } else if (type === 'workshop') {
      panel.style.display = 'block';
      const btn = document.getElementById('btn-build-cart');
      if (btn) btn.onclick = () => this.closePanel();
      const shopBtn = document.getElementById('btn-open-shop-from-workshop');
      if (shopBtn) shopBtn.onclick = () => this.closePanel();
    } else if (type === 'storage') {
      panel.style.display = 'block';
      const btn = document.getElementById('btn-close-storage');
      if (btn) btn.onclick = () => this.closePanel();
      const colBtn = document.getElementById('btn-open-collections-from-chest');
      if (colBtn) colBtn.onclick = () => this.closePanel();
    } else if (type === 'shop') {
      panel.classList.add('open');
      if (this.cachedAccount) this.renderShopPanel(this.cachedAccount);
    } else if (type === 'collections') {
      panel.classList.add('open');
      if (this.cachedAccount) this.renderCollectionsPanel(this.cachedAccount, this.cachedStorageLabel);
    } else if (type === 'farm') {
      panel.classList.add('open');
      if (this.cachedAccount) this.renderFarmPanel(this.cachedAccount);
    } else if (type === 'settings') {
      panel.classList.add('open');
      if (this.cachedAccount) this.renderSettingsPanel(this.cachedAccount);
    } else if (type === 'story') {
      panel.classList.add('open');
      if (this.cachedAccount) this.renderStoryPanel(this.cachedAccount);
    }
  }

  public closePanel(): void {
    if (this.activePanel) {
      const panel = this.panels.get(this.activePanel);
      if (panel) {
        panel.classList.remove('open');
        if (this.activePanel === 'mission' || this.activePanel === 'workshop' || this.activePanel === 'storage') {
          panel.style.display = 'none';
        }
      }
      if (this.activePanel === 'farm') {
        this.farmPlotRefs = [];
      }
      this.activePanel = null;
    }
  }

  public isPanelOpen(): boolean {
    return this.activePanel !== null || this.isPlayMenuOpen() || this.isCompletionOpen() || this.farmAndFeedEl.classList.contains('open') || this.dailyChallengeEl.classList.contains('open');
  }

  private renderMissions(): void {
    const list = document.getElementById('mission-list')!;
    list.innerHTML = '';

    for (const mission of MISSIONS) {
      const item = document.createElement('div');
      item.style.cssText = `
        background: rgba(255,255,255,0.05);
        border: 1px solid ${mission.completed ? '#10b981' : '#334155'};
        border-radius: 8px;
        padding: 12px 16px;
      `;

      const titleRow = document.createElement('div');
      titleRow.style.cssText = 'display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;';
      const mTitle = document.createElement('div');
      mTitle.textContent = mission.title;
      mTitle.style.cssText = 'font-weight:bold; color:#f1f5f9; font-size:16px;';
      const reward = document.createElement('div');
      reward.textContent = mission.reward;
      reward.style.cssText = 'color:#f59e0b; font-size:12px; font-weight:bold; white-space:nowrap;';
      titleRow.append(mTitle, reward);

      const desc = document.createElement('div');
      desc.textContent = mission.description;
      desc.style.cssText = 'color:#94a3b8; font-size:13px; margin-bottom:8px; line-height:1.4;';

      const objList = document.createElement('div');
      objList.style.cssText = 'display:flex; flex-direction:column; gap:6px;';
      for (const obj of mission.objectives) {
        const objRow = document.createElement('div');
        objRow.style.cssText = 'display:flex; align-items:center; gap:6px; font-size:13px;';
        const check = document.createElement('span');
        check.textContent = obj.done ? '✓' : '○';
        check.style.cssText = `color:${obj.done ? '#10b981' : '#94a3b8'}; font-weight:bold;`;
        const objText = document.createElement('span');
        objText.textContent = obj.text;
        objText.style.cssText = `color:${obj.done ? '#94a3b8' : '#f1f5f9'};`;
        objRow.append(check, objText);
        objList.appendChild(objRow);
      }

      item.append(titleRow, desc, objList);
      list.appendChild(item);
    }
  }

  public dispose(): void {
    for (const panel of this.panels.values()) {
      panel.remove();
    }
    this.panels.clear();
    this.interactHint.remove();
    this.sideRideBtn.remove();
    this.playMenuEl.remove();
    this.rideContextHintEl.remove();
    this.hazardPromptEl.remove();
    this.hazardClearRingEl.remove();
    this.storyKeyHudEl.remove();
    this.storyCountdownEl.remove();
    this.cutsceneOverlayEl.remove();
    this.fernBubbleEl.remove();
    this.buildDockEl.remove();
    this.completionPanel.remove();
    this.floatingLayer.remove();
    this.speedLines.remove();
    this.rideControlsEl.remove();
    this.toastEl.remove();
  }
}

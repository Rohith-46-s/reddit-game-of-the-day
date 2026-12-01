export type PanelType = 'mission' | 'workshop' | 'storage';

export interface Mission {
  id: string;
  title: string;
  description: string;
  objectives: { text: string; done: boolean }[];
  reward: string;
  completed: boolean;
}

const MISSIONS: Mission[] = [
  {
    id: 'first-expedition',
    title: 'First Expedition',
    description: 'Visit the mine entrance and inspect the railway.',
    objectives: [
      { text: 'Visit the mine entrance', done: false },
      { text: 'Inspect the railway', done: false },
    ],
    reward: '50 coins',
    completed: false,
  },
  {
    id: 'crystal-collector',
    title: 'Crystal Collector',
    description: 'Gather glowing crystals from the cavern walls.',
    objectives: [
      { text: 'Collect 5 orange crystals (0/5)', done: false },
    ],
    reward: '100 coins + Pickaxe',
    completed: false,
  },
  {
    id: 'cart-builder',
    title: 'Cart Builder',
    description: 'Help construct a new minecart at the workshop.',
    objectives: [
      { text: 'Gather 10 wood (0/10)', done: false },
      { text: 'Gather 5 iron (0/5)', done: false },
    ],
    reward: 'Minecart blueprint',
    completed: false,
  },
];

export class UI {
  private container: HTMLElement;
  private panels: Map<PanelType, HTMLElement> = new Map();
  private activePanel: PanelType | null = null;
  private interactHint: HTMLElement;

  // HUD
  private hudStatus: HTMLElement;
  private hudLocation: HTMLElement;
  private ridePanel: HTMLElement;
  private rideButton: HTMLButtonElement;
  private rideCaption: HTMLElement;
  private rideProgress: HTMLElement;
  private completionPanel: HTMLElement;
  private rideAction: (() => void) | null = null;
  private returnHome: (() => void) | null = null;

  constructor() {
    this.container = document.getElementById('app')!;

    // Build all panels
    this.buildHUD();
    this.buildMissionPanel();
    this.buildWorkshopPanel();
    this.buildStoragePanel();
    this.ridePanel = this.buildRidePanel();
    this.completionPanel = this.buildCompletionPanel();

    // Interact hint
    this.interactHint = document.createElement('div');
    this.interactHint.id = 'interact-hint';
    this.interactHint.style.cssText = `
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      background: rgba(10, 17, 32, 0.8);
      color: #f1f5f9;
      padding: 10px 16px;
      border-radius: 8px;
      border: 1px solid #34d399;
      font-family: Arial, sans-serif;
      font-size: 14px;
      pointer-events: none;
      display: none;
      backdrop-filter: blur(4px);
    `;
    this.container.appendChild(this.interactHint);

    this.hudStatus = document.getElementById('hud-status')!;
    this.hudLocation = document.getElementById('hud-distance')!;
  }

  private buildRidePanel(): HTMLElement {
    const panel = document.createElement('section');
    panel.id = 'ride-panel';
    panel.style.cssText = 'position:absolute;top:16%;left:50%;transform:translateX(-50%);width:min(390px,calc(100vw - 32px));padding:16px;background:rgba(20,17,29,.92);border:1px solid rgba(255,163,88,.7);border-radius:16px;color:#fff4e8;font:14px Arial,sans-serif;display:none;z-index:20;box-shadow:0 12px 36px #100c19aa;backdrop-filter:blur(8px);';
    this.rideCaption = document.createElement('div');
    this.rideCaption.style.cssText = 'margin-bottom:12px;line-height:1.45;color:#ead9cc;';
    this.rideProgress = document.createElement('div');
    this.rideProgress.style.cssText = 'height:6px;margin-bottom:12px;border-radius:8px;background:#403444;overflow:hidden;';
    const fill = document.createElement('div'); fill.id = 'ride-progress-fill'; fill.style.cssText = 'height:100%;width:0%;background:linear-gradient(90deg,#f07835,#ffd17b);transition:width .2s ease;';
    this.rideProgress.appendChild(fill);
    this.rideButton = document.createElement('button');
    this.rideButton.type = 'button';
    this.rideButton.style.cssText = 'width:100%;min-height:48px;border:0;border-radius:11px;background:linear-gradient(135deg,#ff8b43,#e95d2c);color:#24151a;font-weight:900;letter-spacing:.08em;font-size:15px;cursor:pointer;';
    this.rideButton.addEventListener('click', () => this.rideAction?.());
    panel.append(this.rideCaption, this.rideProgress, this.rideButton);
    this.container.appendChild(panel);
    return panel;
  }

  private buildCompletionPanel(): HTMLElement {
    const panel = document.createElement('section');
    panel.id = 'expedition-complete';
    panel.style.cssText = 'position:absolute;inset:0;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(12,9,20,.72);z-index:60;';
    this.container.appendChild(panel);
    return panel;
  }

  private buildHUD(): void {
    // HUD already exists in HTML; just grab references
  }

  public setStatus(text: string): void {
    this.hudStatus.textContent = text;
  }

  public setLocation(text: string): void { this.hudLocation.textContent = text; }
  public setControlsHint(text: string): void {
    const hint = document.getElementById('controls-hint');
    if (hint) hint.textContent = text;
  }

  public setRideAction(label: string | null, caption: string, progress: number, action: (() => void) | null = null): void {
    this.rideAction = action;
    this.ridePanel.style.display = label ? 'block' : 'none';
    this.rideCaption.textContent = caption;
    this.rideButton.textContent = label ?? '';
    this.rideButton.disabled = !action;
    const fill = document.getElementById('ride-progress-fill');
    if (fill) fill.style.width = `${Math.max(0, Math.min(1, progress)) * 100}%`;
  }

  public showCompletion(resources: { orange: number; emerald: number; blue: number; depositsMined: number }, distance: number, reward: number, onReturn: () => void): void {
    this.setRideAction(null, '', 1);
    this.returnHome = onReturn;
    this.completionPanel.replaceChildren();
    const card = document.createElement('div');
    card.style.cssText = 'width:min(440px,100%);max-height:85dvh;overflow:auto;padding:24px;background:linear-gradient(160deg,#302434,#171923);border:1px solid #efa367;border-radius:20px;color:#fff4e8;font:15px Arial,sans-serif;box-shadow:0 20px 70px #08060dcc;';
    const title = document.createElement('h2'); title.textContent = 'CRYSTAL CANYON COMPLETE'; title.style.cssText = 'margin:0 0 8px;color:#ffb26c;font-size:22px;';
    const subtitle = document.createElement('p'); subtitle.textContent = 'You made the full return journey to the home station.'; subtitle.style.cssText = 'margin:0 0 18px;color:#dac9c7;line-height:1.45;';
    const rows = [
      ['Orange crystals', resources.orange], ['Emeralds', resources.emerald], ['Blue crystals', resources.blue],
      ['Mining deposits', resources.depositsMined], ['Route distance', `${(distance / 1000).toFixed(2)} km`],
    ];
    const list = document.createElement('div'); list.style.cssText = 'display:grid;grid-template-columns:1fr auto;gap:10px;padding:14px;background:#ffffff0a;border-radius:12px;';
    for (const [name, value] of rows) { const a = document.createElement('span'); a.textContent = String(name); const b = document.createElement('strong'); b.textContent = String(value); list.append(a, b); }
    const rewardLine = document.createElement('p'); rewardLine.textContent = `Expedition reward: ${reward} coins`; rewardLine.style.cssText = 'color:#ffd17b;font-weight:800;margin:16px 0;';
    const button = document.createElement('button'); button.type = 'button'; button.textContent = 'RETURN TO HOME BASE'; button.style.cssText = 'width:100%;min-height:48px;border:0;border-radius:11px;background:#f07835;color:#24151a;font-weight:900;letter-spacing:.04em;cursor:pointer;';
    button.addEventListener('click', () => this.returnHome?.());
    card.append(title, subtitle, list, rewardLine, button); this.completionPanel.appendChild(card); this.completionPanel.style.display = 'flex';
  }

  public hideCompletion(): void { this.completionPanel.style.display = 'none'; this.returnHome = null; }

  public setStoredResources(storage: { orange: number; emerald: number; blue: number }, coins: number): void {
    const emerald = document.getElementById('stored-emerald');
    const crystals = document.getElementById('stored-crystals');
    const storedCoins = document.getElementById('stored-coins');
    if (emerald) emerald.textContent = `◆ ${storage.emerald}`;
    if (crystals) crystals.textContent = `◆ ${storage.orange + storage.blue}`;
    if (storedCoins) storedCoins.textContent = `◆ ${coins}`;
  }

  public setInteractPrompt(visible: boolean, text?: string): void {
    if (visible) {
      this.interactHint.style.display = 'block';
      this.interactHint.textContent = text || 'Press E to interact';
    } else {
      this.interactHint.style.display = 'none';
    }
  }

  // ── Panels ──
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
      background: rgba(10, 17, 32, 0.95);
      border: 2px solid #f59e0b;
      border-radius: 12px;
      padding: 24px;
      font-family: Arial, sans-serif;
      color: #f1f5f9;
      display: none;
      z-index: 50;
      box-shadow: 0 0 30px rgba(245, 158, 11, 0.2);
    `;

    const header = document.createElement('div');
    header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid #334155; padding-bottom:12px;';
    const title = document.createElement('h2');
    title.textContent = 'Mission Board';
    title.style.cssText = 'margin:0; color:#f59e0b; font-size:24px;';
    const close = document.createElement('button');
    close.textContent = '✕';
    close.style.cssText = 'background:none; border:none; color:#f1f5f9; font-size:20px; cursor:pointer;';
    close.onclick = () => this.closePanel();
    header.appendChild(title);
    header.appendChild(close);

    const list = document.createElement('div');
    list.id = 'mission-list';
    list.style.cssText = 'display:flex; flex-direction:column; gap:12px; max-height:400px; overflow-y:auto;';

    panel.appendChild(header);
    panel.appendChild(list);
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
      background: rgba(10, 17, 32, 0.95);
      border: 2px solid #22d3ee;
      border-radius: 12px;
      padding: 24px;
      font-family: Arial, sans-serif;
      color: #f1f5f9;
      display: none;
      z-index: 50;
      box-shadow: 0 0 30px rgba(34, 211, 238, 0.2);
    `;

    const header = document.createElement('div');
    header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid #334155; padding-bottom:12px;';
    const title = document.createElement('h2');
    title.textContent = 'Minecart Workshop';
    title.style.cssText = 'margin:0; color:#22d3ee; font-size:24px;';
    const close = document.createElement('button');
    close.textContent = '✕';
    close.style.cssText = 'background:none; border:none; color:#f1f5f9; font-size:20px; cursor:pointer;';
    close.onclick = () => this.closePanel();
    header.appendChild(title);
    header.appendChild(close);

    const body = document.createElement('div');
    body.style.cssText = 'display:flex; flex-direction:column; gap:16px;';
    body.innerHTML = `
      <p style="margin:0; color:#94a3b8;">Construct and upgrade your minecart here.</p>
      <div style="display:flex; gap:12px; flex-wrap:wrap;">
        <button id="btn-build-cart" style="flex:1; min-width:120px; padding:12px; background:#22d3ee; color:#0a1120; border:none; border-radius:8px; font-weight:bold; cursor:pointer;">Build Cart</button>
        <button id="btn-upgrade-cart" style="flex:1; min-width:120px; padding:12px; background:#334155; color:#f1f5f9; border:none; border-radius:8px; cursor:pointer;">Upgrades</button>
      </div>
      <p style="margin:0; color:#94a3b8; font-size:13px;">Minecart construction requires wood and iron.</p>
    `;

    panel.appendChild(header);
    panel.appendChild(body);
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
      width: 420px;
      max-width: 90vw;
      background: rgba(10, 17, 32, 0.95);
      border: 2px solid #10b981;
      border-radius: 12px;
      padding: 24px;
      font-family: Arial, sans-serif;
      color: #f1f5f9;
      display: none;
      z-index: 50;
      box-shadow: 0 0 30px rgba(16, 185, 129, 0.2);
    `;

    const header = document.createElement('div');
    header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid #334155; padding-bottom:12px;';
    const title = document.createElement('h2');
    title.textContent = 'Storage Chest';
    title.style.cssText = 'margin:0; color:#10b981; font-size:24px;';
    const close = document.createElement('button');
    close.textContent = '✕';
    close.style.cssText = 'background:none; border:none; color:#f1f5f9; font-size:20px; cursor:pointer;';
    close.onclick = () => this.closePanel();
    header.appendChild(title);
    header.appendChild(close);

    const body = document.createElement('div');
    body.style.cssText = 'display:flex; flex-direction:column; gap:12px;';
    body.innerHTML = `
      <p style="margin:0; color:#94a3b8;">Stored resources:</p>
      <div style="display:flex; gap:24px;">
        <div style="text-align:center;">
          <div id="stored-emerald" style="color:#f59e0b; font-weight:bold;">◆ 0</div>
          <div style="color:#94a3b8; font-size:12px;">Emeralds</div>
        </div>
        <div style="text-align:center;">
          <div id="stored-crystals" style="color:#f59e0b; font-weight:bold;">◆ 0</div>
          <div style="color:#94a3b8; font-size:12px;">Crystals</div>
        </div>
        <div style="text-align:center;">
          <div id="stored-coins" style="color:#f59e0b; font-weight:bold;">◆ 0</div>
          <div style="color:#94a3b8; font-size:12px;">Coins</div>
        </div>
      </div>
      <button id="btn-close-storage" style="padding:10px 20px; background:#10b981; color:#0a1120; border:none; border-radius:8px; font-weight:bold; cursor:pointer; align-self:flex-start;">Close</button>
    `;

    panel.appendChild(header);
    panel.appendChild(body);
    this.container.appendChild(panel);
    this.panels.set('storage', panel);
  }

  public openPanel(type: PanelType): void {
    this.closePanel();
    this.activePanel = type;
    const panel = this.panels.get(type)!;
    panel.style.display = 'block';

    if (type === 'mission') {
      this.renderMissions();
    }

    // Wire up buttons
    if (type === 'workshop') {
      const btn = document.getElementById('btn-build-cart');
      if (btn) btn.onclick = () => this.closePanel();
    }
    if (type === 'storage') {
      const btn = document.getElementById('btn-close-storage');
      if (btn) btn.onclick = () => this.closePanel();
    }
  }

  public closePanel(): void {
    if (this.activePanel) {
      const panel = this.panels.get(this.activePanel)!;
      panel.style.display = 'none';
      this.activePanel = null;
    }
  }

  public isPanelOpen(): boolean {
    return this.activePanel !== null;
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
      titleRow.appendChild(mTitle);
      titleRow.appendChild(reward);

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
        objRow.appendChild(check);
        objRow.appendChild(objText);
        objList.appendChild(objRow);
      }

      const status = document.createElement('div');
      status.style.cssText = `margin-top:8px; font-size:12px; color:${mission.completed ? '#10b981' : '#f59e0b'}; font-weight:bold;`;
      status.textContent = mission.completed ? 'COMPLETED' : 'ACTIVE';

      item.appendChild(titleRow);
      item.appendChild(desc);
      item.appendChild(objList);
      item.appendChild(status);
      list.appendChild(item);
    }
  }

  public dispose(): void {
    for (const panel of this.panels.values()) {
      panel.remove();
    }
    this.panels.clear();
    this.interactHint.remove();
    this.ridePanel.remove();
    this.completionPanel.remove();
  }
}

export type ExpeditionState = 'home' | 'boarded' | 'riding' | 'station' | 'exploring' | 'arrived' | 'completed';

export type ResourceKind = 'orange' | 'emerald' | 'blue';

export interface ExpeditionInventory {
  orange: number;
  emerald: number;
  blue: number;
  depositsMined: number;
}

/** Owns expedition transitions and progress; rendering and cart placement stay in the client. */
export class ExpeditionController {
  public state: ExpeditionState = 'home';
  public progress = 0;
  public stationIndex = 0;
  public readonly stationProgress = [0.29, 0.66];
  public readonly inventory: ExpeditionInventory = { orange: 0, emerald: 0, blue: 0, depositsMined: 0 };
  public readonly storage: ExpeditionInventory = { orange: 0, emerald: 0, blue: 0, depositsMined: 0 };
  public coins = 0;

  public board(): boolean {
    if (this.state !== 'home' && this.state !== 'exploring') return false;
    this.state = 'boarded';
    return true;
  }

  public start(): boolean {
    if (this.state !== 'boarded') return false;
    this.state = 'riding';
    return true;
  }

  public advance(distance: number): 'station' | 'arrived' | null {
    if (this.state !== 'riding') return null;
    this.progress = Math.min(1, this.progress + Math.max(0, distance));
    const nextStation = this.stationProgress[this.stationIndex];
    if (nextStation !== undefined && this.progress >= nextStation) {
      this.progress = nextStation;
      this.stationIndex += 1;
      this.state = 'station';
      return 'station';
    }
    if (this.progress >= 1) {
      this.state = 'arrived';
      return 'arrived';
    }
    return null;
  }

  public exit(): boolean {
    if (this.state !== 'station' && this.state !== 'arrived') return false;
    this.state = this.progress >= 1 ? 'completed' : 'exploring';
    return true;
  }

  public reboard(): boolean {
    if (this.state !== 'exploring') return false;
    this.state = 'boarded';
    return true;
  }

  public continueRide(): boolean {
    if (this.state !== 'boarded' || this.progress <= 0) return false;
    this.state = 'riding';
    return true;
  }

  public collect(resource: ResourceKind): void {
    if (this.state !== 'exploring') return;
    this.inventory[resource] += 1;
    this.inventory.depositsMined += 1;
  }

  public returnHome(): void {
    if (this.state !== 'completed') return;
    this.storage.orange += this.inventory.orange;
    this.storage.emerald += this.inventory.emerald;
    this.storage.blue += this.inventory.blue;
    this.storage.depositsMined += this.inventory.depositsMined;
    this.coins += this.reward;
    this.inventory.orange = 0;
    this.inventory.emerald = 0;
    this.inventory.blue = 0;
    this.inventory.depositsMined = 0;
    this.progress = 0;
    this.stationIndex = 0;
    this.state = 'home';
  }

  public get reward(): number { return this.inventory.orange * 10 + this.inventory.emerald * 25 + this.inventory.blue * 15; }
}

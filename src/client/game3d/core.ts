import * as THREE from 'three';
import { Character } from './character';
import { ThirdPersonCamera } from './camera';
import { Environment } from './environment';
import { InteractionSystem } from './interaction';
import { ExpeditionController } from './expedition';
import { UI, PanelType } from './ui';

const INTERACT_KEY_COOLDOWN = 0.3;

// Global error handler for diagnostics
window.addEventListener('error', (e) => {
  console.error('Uncaught error:', e.error?.message || e.message);
  const status = document.getElementById('hud-status');
  if (status) {
    status.textContent = 'ERROR: ' + (e.error?.message || e.message);
    status.style.color = '#ff4444';
  }
});

export class Game3D {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private clock: THREE.Clock;

  // Systems
  private character!: Character;
  private thirdPersonCamera!: ThirdPersonCamera;
  private environment!: Environment;
  private interaction!: InteractionSystem;
  private ui!: UI;
  private readonly expedition = new ExpeditionController();
  private pendingMine: { id: string; resource: 'orange' | 'emerald' | 'blue' } | null = null;
  private mineTimer = 0;
  private hudClock = 0;
  private readonly rideSpeed = 42;
  private grounded = true;
  private verticalVelocity = 0;

  // Input
  private input = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    run: false,
    jump: false,
    interact: false,
  };
  private interactCooldown = 0;
  private interactQueued = false;

  // Camera look (desktop mouse / mobile touch)
  private pointerActive = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private joystickActive = false;
  private readonly joystickDelta = new THREE.Vector2();
  private collisionDebugEnabled = false;

  constructor() {
    this.container = document.getElementById('game-container')!;

    try {
      this.init();
    } catch (err) {
      console.error('Game3D init failed:', err);
      this.showError(err instanceof Error ? err.message : String(err));
    }
  }

  private showError(message: string): void {
    const status = document.getElementById('hud-status');
    if (status) {
      status.textContent = 'ERROR: ' + message;
      status.style.color = '#ff4444';
    }
  }

  private init(): void {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x211b31);
    this.scene.fog = new THREE.FogExp2(0x38283e, 0.018);

    // Camera
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1100);
    this.camera.position.set(0, 3, 6);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    if (this.renderer.domElement.width === 0 || this.renderer.domElement.height === 0) {
      throw new Error('WebGL canvas has zero size');
    }

    this.clock = new THREE.Clock();

    // Initialize systems
    this.character = new Character();
    this.scene.add(this.character.group);

    this.thirdPersonCamera = new ThirdPersonCamera(this.character, this.camera);

    this.environment = new Environment();
    this.character.group.position.y = 1 + this.environment.getGroundHeight(this.character.group.position.x, this.character.group.position.z);
    // Merge environment scene into main scene
    for (const child of [...this.environment.scene.children]) this.scene.add(child);
    this.thirdPersonCamera.addToScene(this.scene);
    // Note: environment colliders and interactables are on the Environment instance

    this.interaction = new InteractionSystem();
    for (const interactable of this.environment.interactables) {
      this.interaction.add(interactable);
    }

    this.ui = new UI();
    this.ui.setLocation('Crystal Canyon · Home Base');

    // Lights
    this.setupLights();

    // Input
    this.setupInput();
    this.setupResize();

    this.animate();
  }

  private setupLights(): void {
    const ambient = new THREE.HemisphereLight(0xc3d5ff, 0x624354, 1.15);
    this.scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffdfc1, 1.35);
    dirLight.position.set(120, 150, 90);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.left = -240;
    dirLight.shadow.camera.right = 240;
    dirLight.shadow.camera.top = 240;
    dirLight.shadow.camera.bottom = -240;
    this.scene.add(dirLight);

    // Warm fill
    const fill = new THREE.PointLight(0xff8c45, 2.2, 110);
    fill.position.set(-8, 5, -9);
    this.scene.add(fill);

    // Cool fill
    const fill2 = new THREE.PointLight(0x668fff, 1.4, 130);
    fill2.position.set(8, 6, 8);
    this.scene.add(fill2);
  }

  private setupInput(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (this.ui.isPanelOpen()) return;
      switch (e.code) {
        case 'KeyW': this.input.forward = true; break;
        case 'KeyS': this.input.backward = true; break;
        case 'KeyA': this.input.left = true; break;
        case 'KeyD': this.input.right = true; break;
        case 'ShiftLeft': this.input.run = true; break;
        case 'Space': this.input.jump = true; break;
        case 'KeyE': this.input.interact = true; this.interactQueued = true; break;
        case 'F3':
          if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            e.preventDefault();
            this.collisionDebugEnabled = !this.collisionDebugEnabled;
            this.environment.setCollisionDebug(this.collisionDebugEnabled);
            this.character.setCollisionDebug(this.collisionDebugEnabled);
          }
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyW': this.input.forward = false; break;
        case 'KeyS': this.input.backward = false; break;
        case 'KeyA': this.input.left = false; break;
        case 'KeyD': this.input.right = false; break;
        case 'ShiftLeft': this.input.run = false; break;
        case 'Space': this.input.jump = false; break;
        case 'KeyE': this.input.interact = false; break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Mouse look
    const onPointerDown = (e: PointerEvent) => {
      if (this.ui.isPanelOpen()) return;
      if ((e.target as HTMLElement).closest('#joystick, #action-buttons, button')) return;
      this.pointerActive = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.thirdPersonCamera.setPointerActive(true);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!this.pointerActive || this.ui.isPanelOpen()) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.thirdPersonCamera.handlePointerMove(dx, dy);
    };
    const onPointerUp = () => {
      this.pointerActive = false;
      this.thirdPersonCamera.setPointerActive(false);
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    // Disable context menu on right-click
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    // Mobile interact button
    const btnInteract = document.getElementById('btn-interact');
    if (btnInteract) {
      btnInteract.addEventListener('touchstart', (e) => { e.preventDefault(); this.input.interact = true; this.interactQueued = true; });
      btnInteract.addEventListener('touchend', () => { this.input.interact = false; });
      btnInteract.addEventListener('mousedown', (e) => { e.preventDefault(); this.input.interact = true; this.interactQueued = true; });
      btnInteract.addEventListener('mouseup', () => { this.input.interact = false; });
    }

    const joystick = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    if (joystick && knob) {
      const update = (x: number, y: number) => {
        const rect = joystick.getBoundingClientRect();
        let dx = (x - (rect.left + rect.width / 2)) / (rect.width / 2);
        let dy = (y - (rect.top + rect.height / 2)) / (rect.height / 2);
        const length = Math.hypot(dx, dy);
        if (length > 1) { dx /= length; dy /= length; }
        this.joystickDelta.set(dx, -dy);
        knob.style.transform = `translate(calc(-50% + ${dx * 38}px), calc(-50% + ${dy * 38}px))`;
      };
      const point = (event: TouchEvent | MouseEvent) => {
        const touch = (event as TouchEvent).touches?.[0];
        const mouse = event as MouseEvent;
        return touch ? { x: touch.clientX, y: touch.clientY } : { x: mouse.clientX, y: mouse.clientY };
      };
      const start = (event: TouchEvent | MouseEvent) => { event.preventDefault(); this.joystickActive = true; const p = point(event); update(p.x, p.y); };
      const move = (event: TouchEvent | MouseEvent) => { if (!this.joystickActive) return; event.preventDefault(); const p = point(event); update(p.x, p.y); };
      const end = () => { this.joystickActive = false; this.joystickDelta.set(0, 0); knob.style.transform = 'translate(-50%, -50%)'; };
      joystick.addEventListener('touchstart', start, { passive: false });
      joystick.addEventListener('touchmove', move, { passive: false });
      joystick.addEventListener('touchend', end);
      joystick.addEventListener('touchcancel', end);
      joystick.addEventListener('mousedown', start);
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', end);
    }
  }

  private setupResize(): void {
    window.addEventListener('resize', () => {
      const width = this.container.clientWidth || window.innerWidth;
      const height = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      this.thirdPersonCamera.resize(width / height);
    });
  }

  private update(dt: number): void {
    this.updateExpedition(dt);
    // Movement input (only when no panel open)
    const canWalk = this.expedition.state === 'home' || this.expedition.state === 'exploring';
    const moving = canWalk && !this.ui.isPanelOpen();
    let moveX = 0;
    let moveZ = 0;
    if (moving) {
      moveX = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
      moveZ = (this.input.forward ? 1 : 0) - (this.input.backward ? 1 : 0);
    }

    if (moving) {
      moveX += this.joystickDelta.x;
      moveZ += this.joystickDelta.y;
    }
    const hasInput = Math.abs(moveX) > 0.05 || Math.abs(moveZ) > 0.05;
    const speed = this.input.run ? 9.0 : 5.0;
    this.character.speed = speed;
    this.character.setState(hasInput ? (this.input.run ? 'run' : 'walk') : 'idle');

    // Determine facing from movement OR camera-relative
    if (hasInput) {
      const len = Math.sqrt(moveX * moveX + moveZ * moveZ);
      const nx = moveX / len;
      const nz = moveZ / len;

      // Character rotation toward movement
      const targetRot = Math.atan2(-nx, nz);
      let diff = targetRot - this.character.group.rotation.y;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      this.character.group.rotation.y += diff * Math.min(1, dt * 10);

      const facing = new THREE.Vector3(0, 0, -1).applyQuaternion(this.character.group.quaternion);
      facing.y = 0;
      if (facing.lengthSq() > 0.0001) facing.normalize();
      this.character.setFacing(facing);

      const dir = new THREE.Vector3(nx, 0, -nz).multiplyScalar(speed * dt);
      this.moveWithCollision(dir.x, dir.z, 0.36);
    }

    if (moving && this.input.jump && this.grounded) {
      this.verticalVelocity = 7;
      this.grounded = false;
    }
    if (!this.grounded && moving) {
      this.verticalVelocity -= 20 * dt;
      this.character.group.position.y += this.verticalVelocity * dt;
      const floorY = 1 + this.environment.getGroundHeight(this.character.group.position.x, this.character.group.position.z);
      if (this.character.group.position.y <= floorY) {
        this.character.group.position.y = floorY;
        this.verticalVelocity = 0;
        this.grounded = true;
      }
    } else if (this.grounded && canWalk) {
      const terrainY = this.environment.getGroundHeight(this.character.group.position.x, this.character.group.position.z);
      const targetY = terrainY + 1;
      const deltaY = targetY - this.character.group.position.y;
      if (Math.abs(deltaY) <= 1.1) this.character.group.position.y = THREE.MathUtils.damp(this.character.group.position.y, targetY, 18, dt);
    }

    this.character.update(dt, hasInput && moving);

    // Interaction cooldown
    if (this.interactCooldown > 0) this.interactCooldown -= dt;

    // Interaction
    if (this.mineTimer > 0) {
      this.mineTimer -= dt;
      this.character.setMining(true);
      if (this.mineTimer <= 0 && this.pendingMine) {
        const deposit = this.interaction.getInteractable(this.pendingMine.id);
        if (deposit) deposit.mesh.visible = false;
        this.expedition.collect(this.pendingMine.resource);
        this.ui.setStatus(this.inventoryLabel(`${this.pendingMine.resource === 'orange' ? 'Orange crystal' : this.pendingMine.resource === 'emerald' ? 'Emerald' : 'Blue crystal'} collected`));
        this.pendingMine = null;
        this.character.setMining(false);
      }
    }

    const interactRequested = this.interactQueued;
    this.interactQueued = false;
    if (interactRequested && this.interactCooldown <= 0 && !this.ui.isPanelOpen() && canWalk && this.mineTimer <= 0) {
      const hovered = this.interaction.getHoveredId();
      if (hovered) {
        this.interactCooldown = INTERACT_KEY_COOLDOWN;
        const interactable = this.interaction.getInteractable(hovered)!;
        if (interactable.data.type === 'cart') {
          if (this.expedition.board()) this.boardCart();
        } else if (interactable.data.type === 'crystal') {
          if (this.expedition.state === 'exploring' && interactable.data.resource) {
            this.pendingMine = { id: hovered, resource: interactable.data.resource };
            this.mineTimer = 0.72;
            this.character.setMining(true);
            this.ui.setStatus('Mining deposit…');
          } else if (this.expedition.state !== 'exploring') {
            this.ui.setStatus('Crystal deposits can be mined at a station.');
          }
        } else {
          const panelType = this.mapInteractableToPanel(interactable.data.type);
          if (panelType) {
          this.ui.openPanel(panelType);
          }
        }
      }
    }

    // Update interaction hover
    this.scene.updateMatrixWorld(true);
    if (canWalk) this.interaction.update(this.character.group.position);
    else this.interaction.update(new THREE.Vector3(1e5, 1e5, 1e5));
    const hovered = this.interaction.getHoveredId();
    if (hovered && !this.ui.isPanelOpen()) {
      const interactable = this.interaction.getInteractable(hovered)!;
      this.ui.setInteractPrompt(true, interactable.data.prompt);
    } else {
      this.ui.setInteractPrompt(false);
    }

    // Camera
    this.thirdPersonCamera.update(dt);
  }

  private boardCart(): void {
    this.environment.cartGroup.attach(this.character.group);
    this.character.group.position.set(0, 1.7, -0.05);
    this.character.group.rotation.set(0, Math.PI, 0);
    this.character.setRiding(true);
    this.thirdPersonCamera.setRiding(true);
    this.character.setFacing(this.environment.route.getTangentAt(this.expedition.progress));
    this.ui.setInteractPrompt(false);
    const isContinue = this.expedition.progress > 0;
    this.ui.setLocation(isContinue ? 'Crystal Canyon · Mining Stop' : 'Crystal Canyon · Departure');
    this.ui.setControlsHint('Ride the connected rails through Crystal Canyon');
    this.ui.setRideAction(isContinue ? 'CONTINUE RIDE' : 'START RIDE', isContinue ? 'Your cart is stopped safely beside the mining platform.' : 'Boarded at the home station. Start when you are ready to depart.', this.expedition.progress, () => {
      if (isContinue) this.expedition.continueRide(); else this.expedition.start();
      this.ui.setRideAction('IN MOTION', 'The cart is following the continuous Crystal Canyon railway.', this.expedition.progress);
      this.ui.setLocation('Crystal Canyon · Expedition');
      document.body.classList.add('on-cart');
    });
    document.body.classList.add('on-cart');
  }

  private exitCart(): void {
    const wasHome = this.expedition.progress >= 1;
    const station = this.environment.stations[Math.max(0, this.expedition.stationIndex - 1)];
    this.scene.attach(this.character.group);
    if (wasHome) {
      const homeGround = this.environment.getGroundHeight(0, 1.8);
      this.character.group.position.set(0, 1 + homeGround, 1.8);
      this.grounded = true;
      this.character.group.rotation.set(0, Math.PI, 0);
      this.character.setFacing(new THREE.Vector3(0, 0, 1));
    } else if (station) {
      this.character.group.position.set(station.platformPosition.x, 1 + station.position.y - 0.12, station.platformPosition.z);
      this.grounded = true;
      const tangent = this.environment.route.getTangentAt(station.progress);
      this.character.group.rotation.set(0, Math.atan2(-tangent.x, -tangent.z), 0);
      this.character.setFacing(tangent);
    }
    this.character.setRiding(false);
    this.thirdPersonCamera.setRiding(false);
    this.expedition.exit();
    document.body.classList.remove('on-cart');
    this.ui.setRideAction(null, '', this.expedition.progress);
    this.ui.setControlsHint('WASD to move • Shift to run • Space to jump • E to interact • Mouse to look');
    this.interactCooldown = 0.4;
    if (wasHome) {
      this.ui.setLocation('Crystal Canyon · Home Arrival');
      this.ui.showCompletion(this.expedition.inventory, this.environment.route.getLength(), this.expedition.reward, () => {
        this.expedition.returnHome();
        this.environment.resetDeposits();
        this.environment.placeCart(0);
        this.ui.hideCompletion();
        this.ui.setStoredResources(this.expedition.storage, this.expedition.coins);
        this.ui.setStatus(`Stored rewards · ${this.expedition.storage.orange} orange · ${this.expedition.storage.emerald} emerald · ${this.expedition.storage.blue} blue · ${this.expedition.coins} coins`);
        this.ui.setLocation('Crystal Canyon · Home Base');
      });
    } else {
      this.ui.setLocation(`Crystal Canyon · ${station?.name ?? 'Mining Stop'}`);
      this.ui.setStatus(this.inventoryLabel('Explore the platform, then return to the cart'));
    }
  }

  private updateExpedition(dt: number): void {
    if (this.expedition.state === 'riding') {
      const event = this.expedition.advance(this.rideSpeed * dt / this.environment.route.getLength());
      this.environment.placeCart(this.expedition.progress);
      this.character.setFacing(this.environment.route.getTangentAt(this.expedition.progress));
      if (event === 'station') {
        const station = this.environment.stations[this.expedition.stationIndex - 1];
        this.ui.setRideAction('EXIT CART', `Stopped at ${station?.name ?? 'mining stop'}. Exit when you are ready to explore.`, this.expedition.progress, () => this.exitCart());
        this.ui.setLocation(`Crystal Canyon · ${station?.name ?? 'Mining Stop'}`);
        document.body.classList.add('on-cart');
      } else if (event === 'arrived') {
        this.ui.setRideAction('EXIT CART', 'Home station reached. Exit the cart to collect your expedition summary.', 1, () => this.exitCart());
        this.ui.setLocation('Crystal Canyon · Home Arrival');
      } else {
        this.hudClock += dt;
        if (this.hudClock >= 0.2) {
          this.hudClock = 0;
          const routeName = this.expedition.progress < 0.29 ? 'Crystal Gateway' : this.expedition.progress < 0.66 ? 'Ember Shelf' : 'Deep Crystal Chamber';
          this.ui.setRideAction('IN MOTION', `${routeName} · ${Math.round(this.expedition.progress * 100)}% complete`, this.expedition.progress);
        }
      }
    }
  }

  private inventoryLabel(prefix: string): string {
    const bag = this.expedition.inventory;
    return `${prefix}  ·  Orange ${bag.orange}  Emerald ${bag.emerald}  Blue ${bag.blue}`;
  }

  private mapInteractableToPanel(type: string): PanelType | null {
    switch (type) {
      case 'mission-board': return 'mission';
      case 'workshop': return 'workshop';
      case 'storage': return 'storage';
      default: return null;
    }
  }

  private checkCollision(x: number, z: number, radius: number): boolean {
    const feetY = this.character.group.position.y - 1;
    return this.environment.checkSolid(x, z, radius, feetY) !== undefined;
  }

  /** Swept substeps prevent tunnelling; independent axis resolution lets the miner slide along walls. */
  private moveWithCollision(dx: number, dz: number, radius: number): void {
    const distance = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(distance / 0.22));
    const stepX = dx / steps;
    const stepZ = dz / steps;
    for (let step = 0; step < steps; step++) {
      const current = this.character.group.position;
      const nextX = current.x + stepX;
      const nextZ = current.z + stepZ;
      const nextFloor = this.environment.getGroundHeight(nextX, nextZ);
      const currentFloor = this.environment.getGroundHeight(current.x, current.z);
      const canStep = !this.grounded || Math.abs(nextFloor - currentFloor) <= 0.8;
      if (canStep && !this.checkCollision(nextX, current.z, radius)) current.x = nextX;
      if (canStep && !this.checkCollision(current.x, nextZ, radius)) current.z = nextZ;
    }
  }

  private animate(): void {
    requestAnimationFrame(() => this.animate());
    try {
      const dt = Math.min(this.clock.getDelta(), 0.1);
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    } catch (err) {
      console.error('Render loop error:', err);
      this.showError(err instanceof Error ? err.message : String(err));
    }
  }

  public dispose(): void {
    this.character.dispose();
    this.environment.dispose();
    this.ui.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

new Game3D();


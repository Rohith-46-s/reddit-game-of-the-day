import * as THREE from 'three';

// ── Palette ────────────────────────────────────────────────────────────────
const PALETTE = {
  deepNavy: 0x0a1120,
  darkSlate: 0x233042,
  slate: 0x3d4a5e,
  sandstone: 0xe8a15d,
  sandstoneDark: 0xc47f42,
  canyon: 0xd9823c,
  canyonDark: 0xb05a20,
  crimson: 0xdc2626,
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
  wood: 0x8b5a2b,
  woodDark: 0x5d4037,
  stone: 0x7c7c7c,
  stoneDark: 0x4a4a4a,
} as const;

const WALK_SPEED = 3.5;
const RUN_SPEED = 7.0;
const ROTATION_SPEED = 10.0;
const GRAVITY = 20.0;
const JUMP_FORCE = 7.0;

// ── Types ──────────────────────────────────────────────────────────────────
type InputState = {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  run: boolean;
  jump: boolean;
  interact: boolean;
};

// ── Main ───────────────────────────────────────────────────────────────────
class Game3D {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private clock: THREE.Clock;

  // Character
  private character: THREE.Group;
  private characterBody: THREE.Mesh;
  private characterHead: THREE.Mesh;
  private characterHelmet: THREE.Mesh;
  private characterSpeed = WALK_SPEED;
  private direction = new THREE.Vector3();
  private targetRotation = 0;
  private isGrounded = false;
  private verticalVelocity = 0;

  // Camera
  private cameraPivot: THREE.Group;
  private cameraOffset = new THREE.Vector3(0, 2.5, 5);
  private cameraLookOffset = new THREE.Vector3(0, 1, 0);

  // Input
  private input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    run: false,
    jump: false,
    interact: false,
  };

  // World
  private ground: THREE.Mesh;
  private colliders: THREE.Mesh[] = [];
  private interactable: THREE.Mesh | null = null;

  // UI
  private hudDistance: HTMLElement;
  private hudStatus: HTMLElement;
  private controlsHint: HTMLElement;

  // Mobile joystick
  private joystickBase: HTMLElement;
  private joystickKnob: HTMLElement;
  private joystickActive = false;
  private joystickDelta = new THREE.Vector2(0, 0);

  // Animation
  private walkCycle = 0;

  constructor() {
    this.container = document.getElementById('game-container')!;

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.deepNavy);
    this.scene.fog = new THREE.Fog(PALETTE.deepNavy, 10, 60);

    // Camera
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
    this.cameraPivot = new THREE.Group();
    this.scene.add(this.cameraPivot);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.clock = new THREE.Clock();

    // UI
    this.hudDistance = document.getElementById('hud-distance')!;
    this.hudStatus = document.getElementById('hud-status')!;
    this.controlsHint = document.getElementById('controls-hint')!;
    this.joystickBase = document.getElementById('joystick')!;
    this.joystickKnob = document.getElementById('joystick-knob')!;

    this.buildWorld();
    this.buildCharacter();
    this.setupLights();
    this.setupInput();
    this.setupResize();

    this.controlsHint.innerHTML = this.isMobile()
      ? 'Use joystick to move • Tap crystal to interact'
      : 'WASD to move • Shift to run • Space to jump • E to interact';

    this.animate();
  }

  private isMobile(): boolean {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  }

  // ── World ────────────────────────────────────────────────────────────────
  private buildWorld(): void {
    // Ground
    const groundGeo = new THREE.PlaneGeometry(60, 60);
    const groundMat = new THREE.MeshStandardMaterial({ color: PALETTE.stoneDark, roughness: 0.8, metalness: 0.2 });
    this.ground = new THREE.Mesh(groundGeo, groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    // Ground detail grid
    const grid = new THREE.GridHelper(60, 30, PALETTE.slate, PALETTE.deepNavy);
    this.scene.add(grid);

    // Workshop walls
    this.buildWall(-15, 0, 30, 6);   // back
    this.buildWall(15, 0, 30, 6, true);  // right
    this.buildWall(-15, 0, 30, 6, false, true); // left

    // Workbench
    const bench = new THREE.Group();
    const benchTop = new THREE.Mesh(
      new THREE.BoxGeometry(8, 0.6, 3),
      new THREE.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.7 }),
    );
    benchTop.position.set(0, 1.3, -4);
    benchTop.castShadow = true;
    benchTop.receiveShadow = true;
    bench.add(benchTop);

    const benchLeg = (x: number, z: number) => {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 2.6, 0.4),
        new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.8 }),
      );
      leg.position.set(x, 0, z);
      leg.castShadow = true;
      leg.receiveShadow = true;
      bench.add(leg);
    };
    benchLeg(-3.5, -5.2);
    benchLeg(3.5, -5.2);
    benchLeg(-3.5, -2.8);
    benchLeg(3.5, -2.8);

    // Tools on bench
    const pickaxe = this.buildPickaxe();
    pickaxe.position.set(-2, 1.6, -4);
    pickaxe.rotation.z = Math.PI / 6;
    bench.add(pickaxe);

    bench.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        this.colliders.push(child);
      }
    });
    this.scene.add(bench);

    // Crates
    for (let i = 0; i < 4; i += 1) {
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 1.2, 1.2),
        new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.9 }),
      );
      crate.position.set(-8 + i * 2.5, 0.6, 8);
      crate.castShadow = true;
      crate.receiveShadow = true;
      this.scene.add(crate);
      this.colliders.push(crate);
    }

    // Interactable emerald crystal
    const crystalGroup = new THREE.Group();
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.7, 0),
      new THREE.MeshStandardMaterial({ color: PALETTE.emerald, emissive: PALETTE.emeraldGlow, emissiveIntensity: 1.5 }),
    );
    crystal.castShadow = true;
    crystalGroup.add(crystal);

    const crystalBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 0.4, 8),
      new THREE.MeshStandardMaterial({ color: PALETTE.metallicDark }),
    );
    crystalBase.position.y = -0.2;
    crystalGroup.add(crystalBase);

    crystalGroup.position.set(5, 0.7, -6);
    this.scene.add(crystalGroup);
    this.interactable = crystal;

    // Glowing crystals in corners
    this.addGlowingCrystal(-12, 0, 12, PALETTE.crimson);
    this.addGlowingCrystal(12, 0, 12, PALETTE.cyan);
    this.addGlowingCrystal(-12, 0, -12, PALETTE.gold);
  }

  private buildWall(x: number, y: number, size: number, height: number, rotate = false, flip = false): void {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(rotate ? height : size, height, rotate ? size : height),
      new THREE.MeshStandardMaterial({ color: PALETTE.stone, roughness: 0.9 }),
    );
    wall.position.set(x, y + height / 2, flip ? -size / 2 : size / 2);
    wall.castShadow = true;
    wall.receiveShadow = true;
    this.scene.add(wall);
    this.colliders.push(wall);
  }

  private addGlowingCrystal(x: number, y: number, z: number, color: number): void {
    const group = new THREE.Group();
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.5, 0),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1 }),
    );
    crystal.castShadow = true;
    group.add(crystal);
    group.position.set(x, y + 1, z);
    this.scene.add(group);
  }

  private buildPickaxe(): THREE.Group {
    const group = new THREE.Group();
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: PALETTE.woodDark }),
    );
    handle.rotation.z = Math.PI / 2;
    handle.castShadow = true;
    group.add(handle);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.15, 0.5),
      new THREE.MeshStandardMaterial({ color: PALETTE.metallicDark }),
    );
    head.position.set(0.6, 0, 0);
    head.castShadow = true;
    group.add(head);
    return group;
  }

  // ── Character ────────────────────────────────────────────────────────────
  private buildCharacter(): void {
    this.character = new THREE.Group();
    this.character.position.set(0, 1, 0);
    this.scene.add(this.character);

    const skinMat = new THREE.MeshStandardMaterial({ color: PALETTE.skin });
    const outfitMat = new THREE.MeshStandardMaterial({ color: PALETTE.outfit });
    const helmetMat = new THREE.MeshStandardMaterial({ color: PALETTE.helmet });

    // Torso
    this.characterBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 1.0, 0.5),
      outfitMat,
    );
    this.characterBody.position.y = 1.0;
    this.characterBody.castShadow = true;
    this.characterBody.receiveShadow = true;
    this.character.add(this.characterBody);

    // Head
    this.characterHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.5, 0.5),
      skinMat,
    );
    this.characterHead.position.y = 1.7;
    this.characterHead.castShadow = true;
    this.character.add(this.characterHead);

    // Helmet
    this.characterHelmet = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.6, 0.56),
      helmetMat,
    );
    this.characterHelmet.position.y = 1.72;
    this.characterHelmet.castShadow = true;
    this.character.add(this.characterHelmet);

    // Headlamp
    const headlamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.08, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xffff00, emissive: 0xffff00, emissiveIntensity: 2 }),
    );
    headlamp.position.set(0, 1.95, 0.3);
    this.character.add(headlamp);

    // Arms
    const armMat = skinMat;
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 0.2), armMat);
    leftArm.position.set(-0.45, 1.0, 0);
    leftArm.castShadow = true;
    this.character.add(leftArm);

    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 0.2), armMat);
    rightArm.position.set(0.45, 1.0, 0);
    rightArm.castShadow = true;
    this.character.add(rightArm);

    // Legs
    const pantsMat = new THREE.MeshStandardMaterial({ color: PALETTE.helmetDark });
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), pantsMat);
    leftLeg.position.set(-0.18, 0.55, 0);
    leftLeg.castShadow = true;
    this.character.add(leftLeg);

    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), pantsMat);
    rightLeg.position.set(0.18, 0.55, 0);
    rightLeg.castShadow = true;
    this.character.add(rightLeg);

    // Boots
    const bootMat = new THREE.MeshStandardMaterial({ color: PALETTE.helmetDark });
    const leftBoot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.3), bootMat);
    leftBoot.position.set(-0.18, 0.12, 0.05);
    leftBoot.castShadow = true;
    this.character.add(leftBoot);

    const rightBoot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.3), bootMat);
    rightBoot.position.set(0.18, 0.12, 0.05);
    rightBoot.castShadow = true;
    this.character.add(rightBoot);
  }

  // ── Lights ───────────────────────────────────────────────────────────────
  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0xffffff, 0.3);
    this.scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(10, 20, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.left = -20;
    dirLight.shadow.camera.right = 20;
    dirLight.shadow.camera.top = 20;
    dirLight.shadow.camera.bottom = -20;
    this.scene.add(dirLight);

    // Warm cave fill light
    const fill = new THREE.PointLight(PALETTE.gold, 0.5, 15);
    fill.position.set(-8, 3, -8);
    this.scene.add(fill);
  }

  // ── Input ────────────────────────────────────────────────────────────────
  private setupInput(): void {
    const onKeyDown = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyW': this.input.forward = true; break;
        case 'KeyS': this.input.backward = true; break;
        case 'KeyA': this.input.left = true; break;
        case 'KeyD': this.input.right = true; break;
        case 'ShiftLeft': this.input.run = true; break;
        case 'Space': this.input.jump = true; break;
        case 'KeyE': this.input.interact = true; break;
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

    // Mobile joystick
    const onJoystickStart = (e: TouchEvent | MouseEvent) => {
      e.preventDefault();
      this.joystickActive = true;
      const { x, y } = this.getClientXY(e);
      this.updateJoystick(x, y);
    };

    const onJoystickMove = (e: TouchEvent | MouseEvent) => {
      if (!this.joystickActive) return;
      e.preventDefault();
      const { x, y } = this.getClientXY(e);
      this.updateJoystick(x, y);
    };

    const onJoystickEnd = () => {
      this.joystickActive = false;
      this.joystickDelta.set(0, 0);
      this.joystickKnob.style.transform = 'translate(-50%, -50%)';
    };

    this.joystickBase.addEventListener('touchstart', onJoystickStart, { passive: false });
    this.joystickBase.addEventListener('touchmove', onJoystickMove, { passive: false });
    this.joystickBase.addEventListener('touchend', onJoystickEnd);
    this.joystickBase.addEventListener('touchcancel', onJoystickEnd);
    this.joystickBase.addEventListener('mousedown', onJoystickStart);
    window.addEventListener('mousemove', onJoystickMove);
    window.addEventListener('mouseup', onJoystickEnd);

    // Action buttons (mobile)
    const btnInteract = document.getElementById('btn-interact');
    if (btnInteract) {
      btnInteract.addEventListener('touchstart', (e) => { e.preventDefault(); this.input.interact = true; });
      btnInteract.addEventListener('touchend', () => { this.input.interact = false; });
      btnInteract.addEventListener('mousedown', (e) => { e.preventDefault(); this.input.interact = true; });
      btnInteract.addEventListener('mouseup', () => { this.input.interact = false; });
    }
  }

  private getClientXY(e: MouseEvent | TouchEvent): { x: number; y: number } {
    const te = e as TouchEvent;
    const touches = te.touches;
    if (touches && touches.length > 0) {
      return { x: touches[0]!.clientX, y: touches[0]!.clientY };
    }
    const me = e as MouseEvent;
    return { x: me.clientX, y: me.clientY };
  }

  private updateJoystick(clientX: number, clientY: number): void {
    const rect = this.joystickBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = (clientX - cx) / (rect.width / 2);
    let dy = (clientY - cy) / (rect.height / 2);
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    this.joystickDelta.set(dx, -dy); // invert Y for screen coords
    const move = 60 * len;
    const angle = Math.atan2(dx, -dy);
    this.joystickKnob.style.transform = `translate(calc(-50% + ${Math.sin(angle) * move}px), calc(-50% + ${-Math.cos(angle) * move}px))`;
  }

  private setupResize(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  // ── Update ───────────────────────────────────────────────────────────────
  private update(dt: number): void {
    // Movement input
    const moveX = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0) + this.joystickDelta.x;
    const moveZ = (this.input.forward ? 1 : 0) - (this.input.backward ? 1 : 0) - this.joystickDelta.y;

    const moving = Math.abs(moveX) > 0.05 || Math.abs(moveZ) > 0.05;
    this.characterSpeed = this.input.run ? RUN_SPEED : WALK_SPEED;

    // Normalize diagonal movement
    if (moving) {
      const len = Math.sqrt(moveX * moveX + moveZ * moveZ);
      const nx = moveX / len;
      const nz = moveZ / len;

      // Target rotation based on movement direction
      this.targetRotation = Math.atan2(nx, -nz);

      // Smooth rotation
      let angleDiff = this.targetRotation - this.character.rotation.y;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      this.character.rotation.y += angleDiff * Math.min(1, dt * ROTATION_SPEED);

      // Move forward in character's facing direction
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.character.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.character.quaternion);
      this.direction.set(0, 0, 0);
      this.direction.addScaledVector(forward, nz);
      this.direction.addScaledVector(right, nx);
      this.direction.normalize();
      this.direction.multiplyScalar(this.characterSpeed * dt);

      // Collision: check next position
      const nextPos = this.character.position.clone().add(this.direction);
      if (!this.checkCollision(nextPos, 0.3)) {
        this.character.position.copy(nextPos);
      }

      // Walk cycle
      this.walkCycle += dt * (this.characterSpeed / WALK_SPEED) * 8;
    } else {
      this.walkCycle = 0;
    }

    // Jump
    if (this.input.jump && this.isGrounded) {
      this.verticalVelocity = JUMP_FORCE;
      this.isGrounded = false;
    }

    // Gravity
    if (!this.isGrounded) {
      this.verticalVelocity -= GRAVITY * dt;
      this.character.position.y += this.verticalVelocity * dt;

      // Ground collision
      if (this.character.position.y <= 1.0) {
        this.character.position.y = 1.0;
        this.verticalVelocity = 0;
        this.isGrounded = true;
      }
    }

    // Character animation (bob + arm swing)
    const bob = Math.sin(this.walkCycle) * 0.03;
    this.characterBody.position.y = 1.0 + bob;
    this.characterHead.position.y = 1.7 + bob;

    const _armSwing = moving ? Math.sin(this.walkCycle * 2) * 0.3 : 0;
    void _armSwing;
    // Arms are children, rotate them via userData if needed — simplified here

    // Camera follow (third-person)
    const idealPos = this.character.position.clone().add(
      new THREE.Vector3(0, this.cameraOffset.y, this.cameraOffset.z)
        .applyQuaternion(this.character.quaternion)
    );
    const idealLook = this.character.position.clone().add(
      new THREE.Vector3(0, this.cameraLookOffset.y, this.cameraLookOffset.z)
        .applyQuaternion(this.character.quaternion)
    );

    this.cameraPivot.position.lerp(idealPos, dt * 8);
    this.cameraPivot.lookAt(idealLook);

    // Collision with camera (simple: keep above ground)
    if (this.cameraPivot.position.y < 1.5) this.cameraPivot.position.y = 1.5;

    // Interaction
    if (this.input.interact && this.interactable) {
      const dist = this.character.position.distanceTo(this.interactable.position);
      if (dist < 4) {
        this.pulseInteractable();
        this.hudStatus.textContent = 'Emerald collected!';
        setTimeout(() => { this.hudStatus.textContent = ''; }, 1500);
      }
    }

    // HUD
    this.hudDistance.textContent = `Position: ${this.character.position.x.toFixed(1)}, ${this.character.position.z.toFixed(1)}`;
  }

  private checkCollision(nextPos: THREE.Vector3, radius: number): boolean {
    for (const collider of this.colliders) {
      const box = new THREE.Box3().setFromObject(collider);
      const minX = box.min.x - radius;
      const maxX = box.max.x + radius;
      const minZ = box.min.z - radius;
      const maxZ = box.max.z + radius;
      if (nextPos.x >= minX && nextPos.x <= maxX && nextPos.z >= minZ && nextPos.z <= maxZ) {
        return true;
      }
    }
    return false;
  }

  private pulseInteractable(): void {
    if (!this.interactable) return;
    const originalScale = this.interactable.scale.clone();
    this.interactable.scale.set(1.3, 1.3, 1.3);
    setTimeout(() => {
      this.interactable!.scale.copy(originalScale);
    }, 200);
  }

  // ── Render ───────────────────────────────────────────────────────────────
  private animate(): void {
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

// ── Bootstrap ──────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  new Game3D();
});

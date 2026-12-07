import * as THREE from 'three';

export type AnimalPose = 'idle' | 'walk' | 'happy' | 'scared' | 'sad';

export const ANIMAL_POSES: readonly AnimalPose[] = ['idle', 'walk', 'happy', 'scared', 'sad'];

function makeMat(
  owned: THREE.Material[],
  params: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial(params);
  owned.push(mat);
  return mat;
}

function trackGeo<T extends THREE.BufferGeometry>(owned: THREE.BufferGeometry[], geo: T): T {
  owned.push(geo);
  return geo;
}

/**
 * Original procedural fox cub companion rig ("Fern"):
 * - Reddish-orange fur with cream chest/muzzle and white tail tip
 * - Brass explorer goggles perched on forehead with cyan glass lenses
 * - Teal knit neck scarf with animated dual tails
 * - 5 articulated animation poses: idle, walk, happy, scared, sad
 */
export class FernFoxRig {
  public readonly group = new THREE.Group();
  public readonly hipsPivot = new THREE.Group();
  public readonly torsoPivot = new THREE.Group();
  public readonly headPivot = new THREE.Group();
  public readonly tailPivot = new THREE.Group();
  public readonly scarfTailPivot = new THREE.Group();
  public readonly leftArmPivot = new THREE.Group();
  public readonly rightArmPivot = new THREE.Group();
  public readonly leftLegPivot = new THREE.Group();
  public readonly rightLegPivot = new THREE.Group();
  public readonly leftEarPivot = new THREE.Group();
  public readonly rightEarPivot = new THREE.Group();

  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  private pose: AnimalPose = 'idle';
  private phase = 0;

  constructor() {
    this.group.name = 'FernFoxRig';

    const furMat = makeMat(this.ownedMats, { color: 0xe06d2e, roughness: 0.86, metalness: 0.02 });
    const creamMat = makeMat(this.ownedMats, { color: 0xfef3c7, roughness: 0.88, metalness: 0.01 });
    const darkFurMat = makeMat(this.ownedMats, { color: 0x3b2314, roughness: 0.84, metalness: 0.04 });
    const tealScarfMat = makeMat(this.ownedMats, { color: 0x14b8a6, roughness: 0.64, metalness: 0.04 });
    const brassMat = makeMat(this.ownedMats, { color: 0xd97706, roughness: 0.28, metalness: 0.78 });
    const lensMat = makeMat(this.ownedMats, {
      color: 0x67e8f9,
      emissive: 0x0e7490,
      emissiveIntensity: 0.55,
      roughness: 0.14,
      metalness: 0.15,
    });
    const eyeMat = makeMat(this.ownedMats, { color: 0x0f172a, roughness: 0.2, metalness: 0.1 });

    // Hips & legs (pivot at ground Y = 0)
    this.hipsPivot.position.set(0, 0.34, 0);
    this.group.add(this.hipsPivot);

    const legGeo = trackGeo(this.ownedGeos, new THREE.CapsuleGeometry(0.068, 0.16, 4, 8));
    const pawGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.074, 10, 8));

    this.leftLegPivot.position.set(-0.12, -0.02, 0);
    const leftLegMesh = new THREE.Mesh(legGeo, furMat);
    leftLegMesh.position.y = -0.13;
    const leftPaw = new THREE.Mesh(pawGeo, darkFurMat);
    leftPaw.scale.set(1.0, 0.65, 1.25);
    leftPaw.position.set(0, -0.27, 0.03);
    this.leftLegPivot.add(leftLegMesh, leftPaw);

    this.rightLegPivot.position.set(0.12, -0.02, 0);
    const rightLegMesh = new THREE.Mesh(legGeo, furMat);
    rightLegMesh.position.y = -0.13;
    const rightPaw = new THREE.Mesh(pawGeo, darkFurMat);
    rightPaw.scale.set(1.0, 0.65, 1.25);
    rightPaw.position.set(0, -0.27, 0.03);
    this.rightLegPivot.add(rightLegMesh, rightPaw);

    this.hipsPivot.add(this.leftLegPivot, this.rightLegPivot);

    // Torso
    this.torsoPivot.position.set(0, 0.04, 0);
    this.hipsPivot.add(this.torsoPivot);

    const torsoGeo = trackGeo(this.ownedGeos, new THREE.CapsuleGeometry(0.2, 0.26, 6, 12));
    const torsoMesh = new THREE.Mesh(torsoGeo, furMat);
    torsoMesh.position.y = 0.21;
    torsoMesh.scale.set(1.04, 1.0, 0.92);
    torsoMesh.castShadow = true;

    const chestPatchGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.17, 10, 10));
    const chestPatch = new THREE.Mesh(chestPatchGeo, creamMat);
    chestPatch.position.set(0, 0.21, 0.11);
    chestPatch.scale.set(0.86, 1.15, 0.55);

    this.torsoPivot.add(torsoMesh, chestPatch);

    // Fluffy white-tipped tail
    this.tailPivot.position.set(0, 0.1, -0.16);
    const tailBaseGeo = trackGeo(this.ownedGeos, new THREE.ConeGeometry(0.14, 0.48, 10));
    const tailBase = new THREE.Mesh(tailBaseGeo, furMat);
    tailBase.rotation.x = -Math.PI * 0.62;
    tailBase.position.set(0, 0.11, -0.2);
    tailBase.castShadow = true;

    const tailTipGeo = trackGeo(this.ownedGeos, new THREE.ConeGeometry(0.115, 0.22, 10));
    const tailTip = new THREE.Mesh(tailTipGeo, creamMat);
    tailTip.rotation.x = -Math.PI * 0.62;
    tailTip.position.set(0, 0.21, -0.37);
    this.tailPivot.add(tailBase, tailTip);
    this.torsoPivot.add(this.tailPivot);

    // Teal scarf + trailing ends
    const scarfRingGeo = trackGeo(this.ownedGeos, new THREE.TorusGeometry(0.185, 0.06, 8, 16));
    const scarfRing = new THREE.Mesh(scarfRingGeo, tealScarfMat);
    scarfRing.rotation.x = Math.PI * 0.5;
    scarfRing.position.set(0, 0.42, 0.01);
    this.torsoPivot.add(scarfRing);

    this.scarfTailPivot.position.set(-0.14, 0.4, -0.06);
    const scarfTailGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(0.085, 0.26, 0.032));
    const scarfTailA = new THREE.Mesh(scarfTailGeo, tealScarfMat);
    scarfTailA.position.set(0, -0.12, -0.05);
    scarfTailA.rotation.set(0.24, 0, -0.14);
    const scarfTailB = new THREE.Mesh(scarfTailGeo, tealScarfMat);
    scarfTailB.position.set(0.06, -0.11, -0.08);
    scarfTailB.rotation.set(0.32, 0, 0.1);
    scarfTailB.scale.set(0.85, 0.8, 1);
    this.scarfTailPivot.add(scarfTailA, scarfTailB);
    this.torsoPivot.add(this.scarfTailPivot);

    // Arms
    const armGeo = trackGeo(this.ownedGeos, new THREE.CapsuleGeometry(0.056, 0.18, 4, 8));
    const handGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.062, 8, 8));

    this.leftArmPivot.position.set(-0.23, 0.36, 0.02);
    const lArm = new THREE.Mesh(armGeo, furMat);
    lArm.position.y = -0.11;
    const lHand = new THREE.Mesh(handGeo, darkFurMat);
    lHand.position.y = -0.22;
    this.leftArmPivot.add(lArm, lHand);

    this.rightArmPivot.position.set(0.23, 0.36, 0.02);
    const rArm = new THREE.Mesh(armGeo, furMat);
    rArm.position.y = -0.11;
    const rHand = new THREE.Mesh(handGeo, darkFurMat);
    rHand.position.y = -0.22;
    this.rightArmPivot.add(rArm, rHand);
    this.torsoPivot.add(this.leftArmPivot, this.rightArmPivot);

    // Head + muzzle + ears + eyes + forehead goggles
    this.headPivot.position.set(0, 0.46, 0.02);
    this.torsoPivot.add(this.headPivot);

    const headGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.24, 14, 12));
    const headMesh = new THREE.Mesh(headGeo, furMat);
    headMesh.position.y = 0.21;
    headMesh.scale.set(1.08, 0.96, 1.0);
    headMesh.castShadow = true;

    const muzzleGeo = trackGeo(this.ownedGeos, new THREE.ConeGeometry(0.125, 0.24, 10));
    const muzzle = new THREE.Mesh(muzzleGeo, creamMat);
    muzzle.rotation.x = Math.PI * 0.5;
    muzzle.position.set(0, 0.15, 0.22);

    const noseGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.036, 8, 8));
    const nose = new THREE.Mesh(noseGeo, darkFurMat);
    nose.position.set(0, 0.165, 0.34);

    const cheekGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.11, 10, 8));
    const cheekL = new THREE.Mesh(cheekGeo, creamMat);
    cheekL.position.set(-0.15, 0.15, 0.1);
    cheekL.scale.set(0.95, 0.72, 0.72);
    const cheekR = new THREE.Mesh(cheekGeo, creamMat);
    cheekR.position.set(0.15, 0.15, 0.1);
    cheekR.scale.set(0.95, 0.72, 0.72);

    const eyeGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.034, 8, 8));
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.1, 0.22, 0.2);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.1, 0.22, 0.2);

    // Pointed ears
    const earOuterGeo = trackGeo(this.ownedGeos, new THREE.ConeGeometry(0.105, 0.25, 4));
    const earInnerGeo = trackGeo(this.ownedGeos, new THREE.ConeGeometry(0.06, 0.16, 4));
    const earTipGeo = trackGeo(this.ownedGeos, new THREE.ConeGeometry(0.055, 0.1, 4));

    this.leftEarPivot.position.set(-0.16, 0.36, -0.02);
    this.leftEarPivot.rotation.z = 0.24;
    const lEarOuter = new THREE.Mesh(earOuterGeo, furMat);
    lEarOuter.position.y = 0.12;
    const lEarInner = new THREE.Mesh(earInnerGeo, creamMat);
    lEarInner.position.set(0, 0.11, 0.03);
    const lEarTip = new THREE.Mesh(earTipGeo, darkFurMat);
    lEarTip.position.set(0, 0.22, 0);
    this.leftEarPivot.add(lEarOuter, lEarInner, lEarTip);

    this.rightEarPivot.position.set(0.16, 0.36, -0.02);
    this.rightEarPivot.rotation.z = -0.24;
    const rEarOuter = new THREE.Mesh(earOuterGeo, furMat);
    rEarOuter.position.y = 0.12;
    const rEarInner = new THREE.Mesh(earInnerGeo, creamMat);
    rEarInner.position.set(0, 0.11, 0.03);
    const rEarTip = new THREE.Mesh(earTipGeo, darkFurMat);
    rEarTip.position.set(0, 0.22, 0);
    this.rightEarPivot.add(rEarOuter, rEarInner, rEarTip);

    // Forehead explorer goggles
    const goggleGroup = new THREE.Group();
    goggleGroup.position.set(0, 0.34, 0.15);
    goggleGroup.rotation.x = -0.32;
    const strapGeo = trackGeo(this.ownedGeos, new THREE.TorusGeometry(0.235, 0.022, 6, 18));
    const strap = new THREE.Mesh(strapGeo, darkFurMat);
    strap.rotation.x = Math.PI * 0.5;
    strap.position.set(0, -0.02, -0.14);

    const rimGeo = trackGeo(this.ownedGeos, new THREE.TorusGeometry(0.068, 0.018, 8, 16));
    const glassGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.06, 0.06, 0.022, 12));
    const rimL = new THREE.Mesh(rimGeo, brassMat);
    rimL.position.set(-0.088, 0, 0.05);
    const glassL = new THREE.Mesh(glassGeo, lensMat);
    glassL.rotation.x = Math.PI * 0.5;
    glassL.position.set(-0.088, 0, 0.05);

    const rimR = new THREE.Mesh(rimGeo, brassMat);
    rimR.position.set(0.088, 0, 0.05);
    const glassR = new THREE.Mesh(glassGeo, lensMat);
    glassR.rotation.x = Math.PI * 0.5;
    glassR.position.set(0.088, 0, 0.05);

    const bridgeGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(0.06, 0.02, 0.02));
    const bridge = new THREE.Mesh(bridgeGeo, brassMat);
    bridge.position.set(0, 0.01, 0.052);
    goggleGroup.add(strap, rimL, glassL, rimR, glassR, bridge);

    this.headPivot.add(headMesh, muzzle, nose, cheekL, cheekR, eyeL, eyeR, this.leftEarPivot, this.rightEarPivot, goggleGroup);
  }

  public setPose(pose: AnimalPose): void {
    this.pose = pose;
  }

  public getPose(): AnimalPose {
    return this.pose;
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.phase += safeDt;

    let hipsY = 0.34;
    let torsoPitch = 0;
    let torsoYaw = 0;
    let headPitch = 0;
    let headRoll = 0;
    let lArmX = 0.1;
    let lArmZ = 0.18;
    let rArmX = 0.1;
    let rArmZ = -0.18;
    let lLegX = 0;
    let rLegX = 0;
    let tailWag = Math.sin(this.phase * 4.2) * 0.25;
    let tailLift = 0.25;
    let earPitch = 0;

    switch (this.pose) {
      case 'idle': {
        const breath = Math.sin(this.phase * 2.8);
        hipsY = 0.34 + breath * 0.014;
        headPitch = Math.sin(this.phase * 1.4) * 0.04;
        headRoll = Math.sin(this.phase * 1.1) * 0.06;
        tailWag = Math.sin(this.phase * 4.5) * 0.3;
        break;
      }
      case 'walk': {
        const s = Math.sin(this.phase * 8.5);
        hipsY = 0.34 + Math.abs(Math.cos(this.phase * 8.5)) * 0.045;
        torsoPitch = 0.12;
        lLegX = s * 0.62;
        rLegX = -s * 0.62;
        lArmX = -s * 0.52;
        rArmX = s * 0.52;
        tailWag = Math.sin(this.phase * 8.5) * 0.38;
        break;
      }
      case 'happy': {
        const bounce = Math.abs(Math.sin(this.phase * 7.2));
        hipsY = 0.34 + bounce * 0.18;
        torsoPitch = -0.06;
        torsoYaw = Math.sin(this.phase * 5.0) * 0.14;
        lArmX = -1.75 + Math.sin(this.phase * 9) * 0.22;
        rArmX = -1.75 - Math.sin(this.phase * 9) * 0.22;
        lArmZ = 0.48;
        rArmZ = -0.48;
        lLegX = bounce * 0.25;
        rLegX = -bounce * 0.2;
        headPitch = -0.14;
        tailWag = Math.sin(this.phase * 13) * 0.62;
        tailLift = 0.55;
        break;
      }
      case 'scared': {
        const shiver = Math.sin(this.phase * 24) * 0.07;
        hipsY = 0.26;
        torsoPitch = -0.15;
        torsoYaw = shiver;
        lArmX = -1.15;
        rArmX = -1.15;
        lArmZ = 0.34;
        rArmZ = -0.34;
        headPitch = -0.12;
        headRoll = shiver * 1.4;
        tailLift = -0.55;
        tailWag = shiver * 2.2;
        earPitch = -0.45;
        break;
      }
      case 'sad': {
        hipsY = 0.28 + Math.sin(this.phase * 1.9) * 0.01;
        torsoPitch = 0.24;
        headPitch = 0.36;
        headRoll = Math.sin(this.phase * 1.6) * 0.05;
        lArmX = 0.22;
        rArmX = 0.22;
        lArmZ = 0.08;
        rArmZ = -0.08;
        tailLift = -0.45;
        tailWag = Math.sin(this.phase * 1.8) * 0.08;
        earPitch = -0.38;
        break;
      }
    }

    const k = 14;
    this.hipsPivot.position.y = THREE.MathUtils.damp(this.hipsPivot.position.y, hipsY, k, safeDt);
    this.torsoPivot.rotation.x = THREE.MathUtils.damp(this.torsoPivot.rotation.x, torsoPitch, k, safeDt);
    this.torsoPivot.rotation.y = THREE.MathUtils.damp(this.torsoPivot.rotation.y, torsoYaw, k, safeDt);
    this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, headPitch, k, safeDt);
    this.headPivot.rotation.z = THREE.MathUtils.damp(this.headPivot.rotation.z, headRoll, k, safeDt);
    this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, lArmX, k, safeDt);
    this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, lArmZ, k, safeDt);
    this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, rArmX, k, safeDt);
    this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, rArmZ, k, safeDt);
    this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, lLegX, k, safeDt);
    this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, rLegX, k, safeDt);
    this.tailPivot.rotation.y = THREE.MathUtils.damp(this.tailPivot.rotation.y, tailWag, 18, safeDt);
    this.tailPivot.rotation.x = THREE.MathUtils.damp(this.tailPivot.rotation.x, tailLift, 14, safeDt);
    this.leftEarPivot.rotation.x = THREE.MathUtils.damp(this.leftEarPivot.rotation.x, earPitch, 14, safeDt);
    this.rightEarPivot.rotation.x = THREE.MathUtils.damp(this.rightEarPivot.rotation.x, earPitch, 14, safeDt);
    this.scarfTailPivot.rotation.x = 0.14 + Math.sin(this.phase * 4.8) * 0.14 + Math.max(0, torsoPitch) * 0.35;
  }

  public dispose(): void {
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
    this.group.clear();
  }
}

/**
 * Original grumpy grey badger antagonist rig ("The Rail Baron"):
 * - Stout slate-grey badger body, white facial stripes, dark eye mask
 * - Tall black stovepipe hat with brass buckle band
 * - Angry furrowed brow ridges and brass-rimmed lantern hanging from hand
 * - 5 articulated poses: idle, walk, happy (smug/laugh), scared, sad (defeated stomp)
 */
export class RailBaronRig {
  public readonly group = new THREE.Group();
  public readonly hipsPivot = new THREE.Group();
  public readonly torsoPivot = new THREE.Group();
  public readonly headPivot = new THREE.Group();
  public readonly hatPivot = new THREE.Group();
  public readonly leftArmPivot = new THREE.Group();
  public readonly rightArmPivot = new THREE.Group();
  public readonly lanternPivot = new THREE.Group();
  public readonly leftLegPivot = new THREE.Group();
  public readonly rightLegPivot = new THREE.Group();

  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  private pose: AnimalPose = 'idle';
  private phase = 0;

  constructor() {
    this.group.name = 'RailBaronRig';

    const greyFurMat = makeMat(this.ownedMats, { color: 0x64748b, roughness: 0.85, metalness: 0.03 });
    const darkCoatMat = makeMat(this.ownedMats, { color: 0x1e293b, roughness: 0.62, metalness: 0.08 });
    const whiteStripeMat = makeMat(this.ownedMats, { color: 0xf8fafc, roughness: 0.86, metalness: 0.02 });
    const blackMaskMat = makeMat(this.ownedMats, { color: 0x0f172a, roughness: 0.72, metalness: 0.05 });
    const brassMat = makeMat(this.ownedMats, { color: 0xf59e0b, roughness: 0.28, metalness: 0.82 });
    const lanternGlowMat = makeMat(this.ownedMats, {
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.85,
      roughness: 0.16,
      metalness: 0.05,
    });
    const eyeGlowMat = makeMat(this.ownedMats, {
      color: 0xfef08a,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });

    // Hips & stout legs (feet rest at Y = 0)
    this.hipsPivot.position.set(0, 0.42, 0);
    this.group.add(this.hipsPivot);

    const legGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.11, 0.095, 0.34, 10));
    const bootGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(0.19, 0.11, 0.27));

    this.leftLegPivot.position.set(-0.18, -0.02, 0);
    const lLeg = new THREE.Mesh(legGeo, darkCoatMat);
    lLeg.position.y = -0.17;
    const lBoot = new THREE.Mesh(bootGeo, blackMaskMat);
    lBoot.position.set(0, -0.34, 0.04);
    this.leftLegPivot.add(lLeg, lBoot);

    this.rightLegPivot.position.set(0.18, -0.02, 0);
    const rLeg = new THREE.Mesh(legGeo, darkCoatMat);
    rLeg.position.y = -0.17;
    const rBoot = new THREE.Mesh(bootGeo, blackMaskMat);
    rBoot.position.set(0, -0.34, 0.04);
    this.rightLegPivot.add(rLeg, rBoot);
    this.hipsPivot.add(this.leftLegPivot, this.rightLegPivot);

    // Broad coat torso
    this.torsoPivot.position.set(0, 0.02, 0);
    this.hipsPivot.add(this.torsoPivot);

    const torsoGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.32, 0.4, 0.62, 12));
    const torsoMesh = new THREE.Mesh(torsoGeo, darkCoatMat);
    torsoMesh.position.y = 0.31;
    torsoMesh.castShadow = true;

    const bellyGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.28, 12, 10));
    const belly = new THREE.Mesh(bellyGeo, greyFurMat);
    belly.position.set(0, 0.28, 0.14);
    belly.scale.set(0.9, 1.08, 0.6);

    const buckleGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(0.14, 0.11, 0.06));
    const buckle = new THREE.Mesh(buckleGeo, brassMat);
    buckle.position.set(0, 0.1, 0.34);

    const lapelGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(0.14, 0.34, 0.08));
    const lapelL = new THREE.Mesh(lapelGeo, greyFurMat);
    lapelL.position.set(-0.14, 0.44, 0.25);
    lapelL.rotation.z = 0.26;
    const lapelR = new THREE.Mesh(lapelGeo, greyFurMat);
    lapelR.position.set(0.14, 0.44, 0.25);
    lapelR.rotation.z = -0.26;

    this.torsoPivot.add(torsoMesh, belly, buckle, lapelL, lapelR);

    // Arms + swinging brass lantern on right hand
    const armGeo = trackGeo(this.ownedGeos, new THREE.CapsuleGeometry(0.09, 0.3, 4, 8));
    const fistGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.095, 8, 8));

    this.leftArmPivot.position.set(-0.39, 0.52, 0.02);
    const lArm = new THREE.Mesh(armGeo, darkCoatMat);
    lArm.position.y = -0.17;
    const lFist = new THREE.Mesh(fistGeo, greyFurMat);
    lFist.position.y = -0.35;
    this.leftArmPivot.add(lArm, lFist);

    this.rightArmPivot.position.set(0.39, 0.52, 0.02);
    const rArm = new THREE.Mesh(armGeo, darkCoatMat);
    rArm.position.y = -0.17;
    const rFist = new THREE.Mesh(fistGeo, greyFurMat);
    rFist.position.y = -0.35;
    this.rightArmPivot.add(rArm, rFist);

    this.lanternPivot.position.set(0, -0.38, 0.09);
    const lanternHandleGeo = trackGeo(this.ownedGeos, new THREE.TorusGeometry(0.055, 0.012, 6, 12));
    const lanternHandle = new THREE.Mesh(lanternHandleGeo, brassMat);
    lanternHandle.position.y = -0.02;
    const lanternCapGeo = trackGeo(this.ownedGeos, new THREE.ConeGeometry(0.12, 0.09, 8));
    const lanternCap = new THREE.Mesh(lanternCapGeo, brassMat);
    lanternCap.position.y = -0.11;
    const lanternGlassGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.085, 0.075, 0.16, 8));
    const lanternGlass = new THREE.Mesh(lanternGlassGeo, lanternGlowMat);
    lanternGlass.position.y = -0.22;
    const lanternBaseGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.1, 0.11, 0.05, 8));
    const lanternBase = new THREE.Mesh(lanternBaseGeo, brassMat);
    lanternBase.position.y = -0.31;
    this.lanternPivot.add(lanternHandle, lanternCap, lanternGlass, lanternBase);
    this.rightArmPivot.add(this.lanternPivot);

    this.torsoPivot.add(this.leftArmPivot, this.rightArmPivot);

    // Badger head + white stripes + dark mask + grumpy brows + tall stovepipe hat
    this.headPivot.position.set(0, 0.64, 0.03);
    this.torsoPivot.add(this.headPivot);

    const headGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.27, 14, 12));
    const headMesh = new THREE.Mesh(headGeo, greyFurMat);
    headMesh.position.y = 0.22;
    headMesh.scale.set(1.12, 0.94, 1.04);
    headMesh.castShadow = true;

    const snoutGeo = trackGeo(this.ownedGeos, new THREE.ConeGeometry(0.14, 0.26, 10));
    const snout = new THREE.Mesh(snoutGeo, whiteStripeMat);
    snout.rotation.x = Math.PI * 0.5;
    snout.position.set(0, 0.15, 0.24);

    const noseGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.044, 8, 8));
    const nose = new THREE.Mesh(noseGeo, blackMaskMat);
    nose.position.set(0, 0.16, 0.37);

    // Badger dark eye-stripes & bright center stripe
    const stripeGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(0.09, 0.24, 0.22));
    const maskL = new THREE.Mesh(stripeGeo, blackMaskMat);
    maskL.position.set(-0.125, 0.22, 0.13);
    const maskR = new THREE.Mesh(stripeGeo, blackMaskMat);
    maskR.position.set(0.125, 0.22, 0.13);
    const centerStripeGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(0.075, 0.26, 0.25));
    const centerStripe = new THREE.Mesh(centerStripeGeo, whiteStripeMat);
    centerStripe.position.set(0, 0.26, 0.12);

    const eyeGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.034, 8, 8));
    const eyeL = new THREE.Mesh(eyeGeo, eyeGlowMat);
    eyeL.position.set(-0.11, 0.22, 0.24);
    const eyeR = new THREE.Mesh(eyeGeo, eyeGlowMat);
    eyeR.position.set(0.11, 0.22, 0.24);

    const browGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(0.12, 0.034, 0.05));
    const browL = new THREE.Mesh(browGeo, whiteStripeMat);
    browL.position.set(-0.11, 0.28, 0.25);
    browL.rotation.z = -0.34;
    const browR = new THREE.Mesh(browGeo, whiteStripeMat);
    browR.position.set(0.11, 0.28, 0.25);
    browR.rotation.z = 0.34;

    const earGeo = trackGeo(this.ownedGeos, new THREE.SphereGeometry(0.068, 8, 8));
    const earL = new THREE.Mesh(earGeo, greyFurMat);
    earL.position.set(-0.24, 0.36, -0.02);
    earL.scale.set(0.7, 0.9, 0.55);
    const earR = new THREE.Mesh(earGeo, greyFurMat);
    earR.position.set(0.24, 0.36, -0.02);
    earR.scale.set(0.7, 0.9, 0.55);

    // Tall stovepipe top hat
    this.hatPivot.position.set(0, 0.42, 0);
    const brimGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.34, 0.34, 0.04, 16));
    const brim = new THREE.Mesh(brimGeo, blackMaskMat);
    brim.castShadow = true;
    const crownGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.23, 0.2, 0.42, 16));
    const crown = new THREE.Mesh(crownGeo, blackMaskMat);
    crown.position.y = 0.22;
    crown.castShadow = true;
    const bandGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.212, 0.208, 0.07, 16));
    const band = new THREE.Mesh(bandGeo, brassMat);
    band.position.y = 0.07;
    this.hatPivot.add(brim, crown, band);

    this.headPivot.add(
      headMesh,
      snout,
      nose,
      maskL,
      maskR,
      centerStripe,
      eyeL,
      eyeR,
      browL,
      browR,
      earL,
      earR,
      this.hatPivot,
    );
  }

  public setPose(pose: AnimalPose): void {
    this.pose = pose;
  }

  public getPose(): AnimalPose {
    return this.pose;
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.phase += safeDt;

    let hipsY = 0.42;
    let torsoPitch = 0.04;
    let torsoYaw = 0;
    let headPitch = 0;
    let lArmX = 0.08;
    let lArmZ = 0.16;
    let rArmX = -0.35;
    let rArmZ = -0.14;
    let lLegX = 0;
    let rLegX = 0;
    let hatTilt = 0.04;
    let lanternSwing = Math.sin(this.phase * 3.1) * 0.12;

    switch (this.pose) {
      case 'idle': {
        hipsY = 0.42 + Math.sin(this.phase * 2.2) * 0.015;
        rArmX = -0.42 + Math.sin(this.phase * 1.8) * 0.06;
        break;
      }
      case 'walk': {
        const s = Math.sin(this.phase * 7.2);
        hipsY = 0.42 + Math.abs(Math.cos(this.phase * 7.2)) * 0.045;
        torsoPitch = 0.1;
        lLegX = s * 0.56;
        rLegX = -s * 0.56;
        lArmX = -s * 0.45;
        rArmX = -0.45 + s * 0.35;
        lanternSwing = Math.sin(this.phase * 7.2) * 0.28;
        break;
      }
      case 'happy': {
        const chuckle = Math.sin(this.phase * 11);
        hipsY = 0.42 + Math.abs(chuckle) * 0.06;
        torsoPitch = -0.14 + chuckle * 0.05;
        headPitch = -0.18;
        lArmX = -0.95 + chuckle * 0.18;
        lArmZ = 0.34;
        rArmX = -1.15;
        hatTilt = -0.06 + chuckle * 0.04;
        break;
      }
      case 'scared': {
        const jolt = Math.sin(this.phase * 20) * 0.08;
        hipsY = 0.48;
        torsoPitch = -0.22;
        torsoYaw = jolt;
        lArmX = -1.6;
        rArmX = -1.6;
        lArmZ = 0.45;
        rArmZ = -0.45;
        hatTilt = -0.26;
        lanternSwing = jolt * 4.5;
        break;
      }
      case 'sad': {
        const stomp = Math.sin(this.phase * 6.5);
        hipsY = 0.39 + Math.abs(stomp) * 0.03;
        torsoPitch = 0.28;
        headPitch = 0.25;
        lLegX = stomp * 0.48;
        rLegX = -stomp * 0.48;
        lArmX = -0.55 + stomp * 0.35;
        rArmX = -0.25 - stomp * 0.25;
        hatTilt = 0.18;
        lanternSwing = stomp * 0.35;
        break;
      }
    }

    const k = 12;
    this.hipsPivot.position.y = THREE.MathUtils.damp(this.hipsPivot.position.y, hipsY, k, safeDt);
    this.torsoPivot.rotation.x = THREE.MathUtils.damp(this.torsoPivot.rotation.x, torsoPitch, k, safeDt);
    this.torsoPivot.rotation.y = THREE.MathUtils.damp(this.torsoPivot.rotation.y, torsoYaw, k, safeDt);
    this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, headPitch, k, safeDt);
    this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, lArmX, k, safeDt);
    this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, lArmZ, k, safeDt);
    this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, rArmX, k, safeDt);
    this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, rArmZ, k, safeDt);
    this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, lLegX, k, safeDt);
    this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, rLegX, k, safeDt);
    this.hatPivot.rotation.x = THREE.MathUtils.damp(this.hatPivot.rotation.x, hatTilt, k, safeDt);
    this.lanternPivot.rotation.x = -rArmX * 0.72 + lanternSwing;
  }

  public dispose(): void {
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
    this.group.clear();
  }
}

/**
 * Procedural iron-barred prison cage + animated gate door + floating cutscene gold keys.
 * Used in both Intro beat 3/4 and Prison Gate Rescue cutscenes.
 */
export class PrisonCageRig {
  public readonly group = new THREE.Group();
  public readonly doorPivot = new THREE.Group();
  public readonly lockSockets: THREE.Mesh[] = [];
  public readonly flyingKeys: THREE.Group[] = [];

  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly lockLockedMat: THREE.MeshStandardMaterial;
  private readonly lockUnlockedMat: THREE.MeshStandardMaterial;

  constructor(keyCount = 5) {
    this.group.name = 'PrisonCageRig';

    const ironMat = makeMat(this.ownedMats, { color: 0x334155, roughness: 0.36, metalness: 0.78 });
    const basePlinthMat = makeMat(this.ownedMats, { color: 0x475569, roughness: 0.82, metalness: 0.14 });
    const goldMat = makeMat(this.ownedMats, {
      color: 0xfbbf24,
      emissive: 0x92400e,
      emissiveIntensity: 0.42,
      roughness: 0.24,
      metalness: 0.84,
    });
    this.lockLockedMat = makeMat(this.ownedMats, {
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    this.lockUnlockedMat = makeMat(this.ownedMats, {
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 1.1,
      roughness: 0.22,
    });

    const plinthGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(1.72, 0.14, 1.72));
    const plinth = new THREE.Mesh(plinthGeo, basePlinthMat);
    plinth.position.y = 0.07;
    plinth.receiveShadow = true;
    this.group.add(plinth);

    const roofGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(1.72, 0.12, 1.72));
    const roof = new THREE.Mesh(roofGeo, ironMat);
    roof.position.y = 1.98;
    roof.castShadow = true;
    this.group.add(roof);

    const postGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.06, 0.065, 1.88, 8));
    for (const [cx, cz] of [
      [-0.78, -0.78],
      [0.78, -0.78],
      [-0.78, 0.78],
      [0.78, 0.78],
    ] as const) {
      const post = new THREE.Mesh(postGeo, ironMat);
      post.position.set(cx, 1.04, cz);
      post.castShadow = true;
      this.group.add(post);
    }

    const barGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.03, 0.03, 1.82, 6));
    // Left, right & back fixed bars
    for (let i = -2; i <= 2; i++) {
      const offset = i * 0.28;
      const backBar = new THREE.Mesh(barGeo, ironMat);
      backBar.position.set(offset, 1.04, -0.78);
      this.group.add(backBar);
      if (i !== 0) {
        const leftBar = new THREE.Mesh(barGeo, ironMat);
        leftBar.position.set(-0.78, 1.04, offset);
        const rightBar = new THREE.Mesh(barGeo, ironMat);
        rightBar.position.set(0.78, 1.04, offset);
        this.group.add(leftBar, rightBar);
      }
    }

    // Hinged front door bars
    this.doorPivot.position.set(-0.76, 0.14, 0.78);
    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(barGeo, ironMat);
      bar.position.set(0.28 + i * 0.34, 0.9, 0);
      this.doorPivot.add(bar);
    }
    const crossbarGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(1.52, 0.08, 0.07));
    const crossbar = new THREE.Mesh(crossbarGeo, ironMat);
    crossbar.position.set(0.76, 0.95, 0);
    this.doorPivot.add(crossbar);
    this.group.add(this.doorPivot);

    // Top lock sockets & detachable flying gold keys
    const socketGeo = trackGeo(this.ownedGeos, new THREE.OctahedronGeometry(0.11, 0));
    const keyBowGeo = trackGeo(this.ownedGeos, new THREE.TorusGeometry(0.14, 0.04, 8, 14));
    const keyShaftGeo = trackGeo(this.ownedGeos, new THREE.CylinderGeometry(0.032, 0.032, 0.32, 8));
    const keyBitGeo = trackGeo(this.ownedGeos, new THREE.BoxGeometry(0.1, 0.045, 0.04));

    const count = Math.max(1, keyCount);
    for (let i = 0; i < count; i++) {
      const span = count === 1 ? 0 : (i / (count - 1) - 0.5) * 1.24;
      const socket = new THREE.Mesh(socketGeo, this.lockLockedMat);
      socket.position.set(span, 2.08, 0.84);
      this.group.add(socket);
      this.lockSockets.push(socket);

      const keyGroup = new THREE.Group();
      const bow = new THREE.Mesh(keyBowGeo, goldMat);
      bow.position.y = 0.16;
      const shaft = new THREE.Mesh(keyShaftGeo, goldMat);
      shaft.position.y = -0.04;
      const bit = new THREE.Mesh(keyBitGeo, goldMat);
      bit.position.set(0.06, -0.15, 0);
      keyGroup.add(bow, shaft, bit);
      keyGroup.visible = false;
      this.group.add(keyGroup);
      this.flyingKeys.push(keyGroup);
    }
  }

  public setOpenFraction(openFrac: number): void {
    const t = THREE.MathUtils.clamp(openFrac, 0, 1);
    this.doorPivot.rotation.y = -t * Math.PI * 0.62;
  }

  public setSocketsUnlockedCount(unlockedCount: number): void {
    for (let i = 0; i < this.lockSockets.length; i++) {
      this.lockSockets[i]!.material = i < unlockedCount ? this.lockUnlockedMat : this.lockLockedMat;
    }
  }

  public dispose(): void {
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
    this.lockSockets.length = 0;
    this.flyingKeys.length = 0;
    this.group.clear();
  }
}

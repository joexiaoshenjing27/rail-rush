import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import type { CharacterDef } from '../core/Config';
import { MaterialLibrary, applyToonOutline } from '../render/Materials';

export interface RigAnimState {
  dt: number;
  speed: number;
  isGrounded: boolean;
  isRolling: boolean;
  isJetpack: boolean;
  hasSneakers: boolean;
  hasHoverboard: boolean;
  stumbleTimer: number;
  caughtAnim: number;
  leanX: number;
  flipProgress: number; // 0..1 during sneakers jump flip
}

const PELVIS_BASE_Y = 0.8;

function damp(current: number, target: number, lambda: number, dt: number): number {
  const t = 1 - Math.exp(-lambda * Math.min(dt, 0.05));
  return current + (target - current) * t;
}

function dampRot(
  node: TransformNode,
  tx: number,
  ty: number,
  tz: number,
  lambda: number,
  dt: number
): void {
  const t = 1 - Math.exp(-lambda * Math.min(dt, 0.05));
  node.rotation.x += (tx - node.rotation.x) * t;
  node.rotation.y += (ty - node.rotation.y) * t;
  node.rotation.z += (tz - node.rotation.z) * t;
}

export class CharacterRig {
  public root: TransformNode;

  // 16-bone articulated hierarchy
  private pelvis: TransformNode;
  private spine: TransformNode;
  private chest: TransformNode;
  private neck: TransformNode;
  private head: TransformNode;
  private eyelidL: Mesh;
  private eyelidR: Mesh;

  private shoulderL: TransformNode;
  private upperArmL: TransformNode;
  private forearmL: TransformNode;
  private handL: TransformNode;

  private shoulderR: TransformNode;
  private upperArmR: TransformNode;
  private forearmR: TransformNode;
  private handR: TransformNode;

  private thighL: TransformNode;
  private shinL: TransformNode;
  private footL: TransformNode;

  private thighR: TransformNode;
  private shinR: TransformNode;
  private footR: TransformNode;

  // Accessories & Powerup visuals
  private backpackNode: TransformNode;
  private boardNode: TransformNode;
  private jetpackNode: TransformNode;
  private sneakerBoostL: TransformNode;
  private sneakerBoostR: TransformNode;
  private jetFlameL: ParticleSystem;
  private jetFlameR: ParticleSystem;

  // Animation state
  private runPhase = 0;
  private idleTime = 0;
  private blinkTimer = 2.2;
  private blinkDuration = 0;
  private wasGrounded = true;
  private landSquash = 0;
  private wasRolling = false;
  private rollElapsed = 0;

  constructor(
    scene: Scene,
    mats: MaterialLibrary,
    charDef: CharacterDef,
    shadowGen: ShadowGenerator | null
  ) {
    this.root = new TransformNode('playerRigRoot', scene);

    const c = charDef.colors;
    const jacketMat = mats.getToon(c.jacket, 0.14);
    const pantsMat = mats.getToon(c.pants, 0.12);
    const skinMat = mats.getToon(c.skin, 0.12);
    const capMat = mats.getToon(c.cap, 0.16);
    const shoeMat = mats.getToon(c.shoes, 0.18);
    const accentMat = mats.getToon(c.accent, 0.2);
    const whiteMat = mats.getToon('#f8fafc', 0.14);
    const darkMat = mats.getToon('#1e293b', 0.1);
    const rubberMat = mats.getToon('#ffffff', 0.18);
    const eyeWhiteMat = mats.getToon('#ffffff', 0.26);
    const pupilMat = mats.getToon('#0f172a', 0.04);
    const metalMat = mats.getToon('#cbd5e1', 0.18);
    const mouthMat = mats.getToon('#9a3412', 0.12);
    const cheekMat = mats.getToon('#fca5a5', 0.16);

    const irisHex =
      charDef.id === 'mia' ? '#a855f7' : charDef.id === 'leo' ? '#10b981' : '#0284c7';
    const irisMat = mats.getToon(irisHex, 0.24);

    const hairHex =
      charDef.id === 'mia' ? '#4c1d95' : charDef.id === 'leo' ? '#1e1b4b' : '#3b2314';
    const hairMat = mats.getToon(hairHex, 0.12);

    const cast = (m: Mesh, outline = 0): void => {
      if (outline > 0) applyToonOutline(m, outline);
      shadowGen?.addShadowCaster(m);
    };

    // =========================================
    // 1. PELVIS -> SPINE -> CHEST (Organic Sculpted Hoodie)
    // =========================================
    this.pelvis = new TransformNode('pPelvisNode', scene);
    this.pelvis.position.y = PELVIS_BASE_Y;
    this.pelvis.parent = this.root;

    const pelvisMesh = MeshBuilder.CreateSphere(
      'pPelvisMesh',
      { diameterX: 0.46, diameterY: 0.28, diameterZ: 0.35, segments: 14 },
      scene
    );
    pelvisMesh.position.y = 0.0;
    pelvisMesh.material = pantsMat;
    pelvisMesh.parent = this.pelvis;
    cast(pelvisMesh);

    const belt = MeshBuilder.CreateTorus(
      'pBelt',
      { diameter: 0.42, thickness: 0.055, tessellation: 16 },
      scene
    );
    belt.scaling.set(1.04, 1, 0.78);
    belt.position.y = 0.08;
    belt.material = darkMat;
    belt.parent = this.pelvis;

    const buckle = MeshBuilder.CreateBox(
      'pBuckle',
      { width: 0.1, height: 0.065, depth: 0.045 },
      scene
    );
    buckle.position.set(0, 0.08, 0.175);
    buckle.material = metalMat;
    buckle.parent = this.pelvis;

    this.spine = new TransformNode('pSpine', scene);
    this.spine.position.y = 0.09;
    this.spine.parent = this.pelvis;

    this.chest = new TransformNode('pChest', scene);
    this.chest.position.y = 0.15;
    this.chest.parent = this.spine;

    // Sculpted hoodie silhouette using Lathe (smooth waist -> chest -> rounded shoulder taper)
    const hoodieShape = [
      new Vector3(0.01, -0.14, 0),
      new Vector3(0.22, -0.13, 0),
      new Vector3(0.245, -0.05, 0),
      new Vector3(0.255, 0.08, 0),
      new Vector3(0.285, 0.22, 0),
      new Vector3(0.24, 0.32, 0),
      new Vector3(0.14, 0.36, 0),
      new Vector3(0.01, 0.36, 0),
    ];
    const torso = MeshBuilder.CreateLathe(
      'pTorso',
      { shape: hoodieShape, tessellation: 18 },
      scene
    );
    torso.scaling.set(1.02, 1.0, 0.76);
    torso.material = jacketMat;
    torso.parent = this.chest;
    cast(torso);

    // Ribbed white undershirt / hoodie bottom hem
    const hem = MeshBuilder.CreateTorus(
      'pHem',
      { diameter: 0.43, thickness: 0.055, tessellation: 16 },
      scene
    );
    hem.scaling.set(1.02, 1, 0.76);
    hem.position.y = -0.12;
    hem.material = whiteMat;
    hem.parent = this.chest;

    // Bold diagonal street-sport graphic stripe across chest
    const stripe = MeshBuilder.CreateCylinder(
      'pStripe',
      { diameterTop: 0.545, diameterBottom: 0.515, height: 0.1, tessellation: 18 },
      scene
    );
    stripe.scaling.set(1.01, 1, 0.77);
    stripe.position.y = 0.12;
    stripe.material = accentMat;
    stripe.parent = this.chest;

    // Front hoodie kangaroo pocket (smoothly blended)
    const pocket = MeshBuilder.CreateSphere(
      'pPocket',
      { diameterX: 0.34, diameterY: 0.16, diameterZ: 0.12, segments: 12 },
      scene
    );
    pocket.position.set(0, -0.03, 0.165);
    pocket.material = jacketMat;
    pocket.parent = this.chest;

    // Hoodie collar + draped back hood + cute hanging drawstrings
    const collar = MeshBuilder.CreateTorus(
      'pCollar',
      { diameter: 0.26, thickness: 0.075, tessellation: 16 },
      scene
    );
    collar.position.set(0, 0.34, 0.01);
    collar.rotation.x = 0.14;
    collar.material = jacketMat;
    collar.parent = this.chest;

    const hoodDrape = MeshBuilder.CreateSphere(
      'pHoodDrape',
      { diameterX: 0.34, diameterY: 0.18, diameterZ: 0.22, segments: 12 },
      scene
    );
    hoodDrape.position.set(0, 0.3, -0.17);
    hoodDrape.material = jacketMat;
    hoodDrape.parent = this.chest;

    for (const side of [-1, 1]) {
      const cord = MeshBuilder.CreateCapsule(
        `pDrawstring_${side}`,
        { height: 0.17, radius: 0.013, tessellation: 8 },
        scene
      );
      cord.position.set(side * 0.055, 0.22, 0.215);
      cord.rotation.z = side * 0.06;
      cord.material = whiteMat;
      cord.parent = this.chest;
    }

    // Sleek street headphones draped neatly around neck
    const hpBand = MeshBuilder.CreateTorus(
      'pHpBand',
      { diameter: 0.29, thickness: 0.036, tessellation: 16 },
      scene
    );
    hpBand.position.set(0, 0.33, 0.02);
    hpBand.rotation.x = 0.24;
    hpBand.material = darkMat;
    hpBand.parent = this.chest;

    for (const side of [-1, 1]) {
      const cup = MeshBuilder.CreateCylinder(
        `pHpCup_${side}`,
        { diameter: 0.11, height: 0.055, tessellation: 12 },
        scene
      );
      cup.rotation.z = Math.PI / 2;
      cup.rotation.y = side * 0.45;
      cup.position.set(side * 0.145, 0.295, 0.13);
      cup.material = accentMat;
      cup.parent = this.chest;
    }

    // --- Sculpted Street Backpack (flush straps, hidden when jetpack active) ---
    this.backpackNode = new TransformNode('pBackpack', scene);
    this.backpackNode.position.set(0, 0.08, -0.21);
    this.backpackNode.parent = this.chest;

    const packMain = MeshBuilder.CreateSphere(
      'pPackMain',
      { diameterX: 0.36, diameterY: 0.42, diameterZ: 0.22, segments: 14 },
      scene
    );
    packMain.material = capMat;
    packMain.parent = this.backpackNode;
    cast(packMain);

    const packPouch = MeshBuilder.CreateSphere(
      'pPackPouch',
      { diameterX: 0.26, diameterY: 0.18, diameterZ: 0.12, segments: 10 },
      scene
    );
    packPouch.position.set(0, -0.07, -0.085);
    packPouch.material = accentMat;
    packPouch.parent = this.backpackNode;

    // Flush over-the-shoulder straps (hugging torso cleanly without sticking out)
    for (const side of [-1, 1]) {
      const strapTop = MeshBuilder.CreateCapsule(
        `pStrapTop_${side}`,
        { height: 0.24, radius: 0.026, tessellation: 8 },
        scene
      );
      strapTop.rotation.x = Math.PI / 2;
      strapTop.position.set(side * 0.175, 0.22, 0.16);
      strapTop.material = darkMat;
      strapTop.parent = this.backpackNode;
    }

    // =========================================
    // 2. NECK -> SCULPTED CARTOON HEAD & EXPRESSIVE FACE
    // =========================================
    this.neck = new TransformNode('pNeckNode', scene);
    this.neck.position.set(0, 0.35, 0);
    this.neck.parent = this.chest;

    const neckMesh = MeshBuilder.CreateCylinder(
      'pNeck',
      { diameterTop: 0.155, diameterBottom: 0.185, height: 0.15, tessellation: 12 },
      scene
    );
    neckMesh.position.y = 0.04;
    neckMesh.material = skinMat;
    neckMesh.parent = this.neck;

    this.head = new TransformNode('pHeadNode', scene);
    this.head.position.set(0, 0.09, 0);
    this.head.parent = this.neck;

    // Sculpted cartoon head via Lathe (soft chin, rounded cheeks, fuller cranium)
    const headShape = [
      new Vector3(0.01, 0.01, 0),
      new Vector3(0.11, 0.03, 0),
      new Vector3(0.2, 0.1, 0),
      new Vector3(0.245, 0.2, 0),
      new Vector3(0.245, 0.31, 0),
      new Vector3(0.21, 0.41, 0),
      new Vector3(0.12, 0.47, 0),
      new Vector3(0.01, 0.49, 0),
    ];
    const headMesh = MeshBuilder.CreateLathe(
      'pHead',
      { shape: headShape, tessellation: 20 },
      scene
    );
    headMesh.scaling.set(0.98, 1.0, 0.94);
    headMesh.material = skinMat;
    headMesh.parent = this.head;
    cast(headMesh);

    // Rounded ears + soft cheek highlights
    for (const side of [-1, 1]) {
      const ear = MeshBuilder.CreateSphere(
        `pEar_${side}`,
        { diameterX: 0.085, diameterY: 0.115, diameterZ: 0.07, segments: 10 },
        scene
      );
      ear.position.set(side * 0.23, 0.22, -0.01);
      ear.material = skinMat;
      ear.parent = this.head;

      const cheek = MeshBuilder.CreateSphere(
        `pCheek_${side}`,
        { diameterX: 0.085, diameterY: 0.048, diameterZ: 0.03, segments: 8 },
        scene
      );
      cheek.position.set(side * 0.135, 0.175, 0.195);
      cheek.material = cheekMat;
      cheek.parent = this.head;
    }

    // Small cute sculpted cartoon nose
    const nose = MeshBuilder.CreateSphere(
      'pNose',
      { diameterX: 0.055, diameterY: 0.045, diameterZ: 0.06, segments: 10 },
      scene
    );
    nose.position.set(0, 0.205, 0.23);
    nose.material = skinMat;
    nose.parent = this.head;

    // Expressive Glossy Cartoon Eyes (Sclera + Colored Iris + Pupil + Catchlight + Blinking Eyelid)
    const buildEye = (side: -1 | 1): Mesh => {
      const tag = side < 0 ? 'L' : 'R';
      const ex = side * 0.095;
      const ey = 0.255;

      const sclera = MeshBuilder.CreateSphere(
        `pEyeW_${tag}`,
        { diameterX: 0.105, diameterY: 0.125, diameterZ: 0.055, segments: 12 },
        scene
      );
      sclera.position.set(ex, ey, 0.2);
      sclera.material = eyeWhiteMat;
      sclera.parent = this.head;

      const iris = MeshBuilder.CreateSphere(
        `pIris_${tag}`,
        { diameterX: 0.072, diameterY: 0.086, diameterZ: 0.042, segments: 10 },
        scene
      );
      iris.position.set(ex, ey - 0.002, 0.218);
      iris.material = irisMat;
      iris.parent = this.head;

      const pupil = MeshBuilder.CreateSphere(
        `pPupil_${tag}`,
        { diameterX: 0.046, diameterY: 0.056, diameterZ: 0.036, segments: 10 },
        scene
      );
      pupil.position.set(ex, ey - 0.002, 0.228);
      pupil.material = pupilMat;
      pupil.parent = this.head;

      const catchlight = MeshBuilder.CreateSphere(
        `pShine_${tag}`,
        { diameter: 0.024, segments: 8 },
        scene
      );
      catchlight.position.set(ex + 0.017, ey + 0.022, 0.244);
      catchlight.material = eyeWhiteMat;
      catchlight.parent = this.head;

      // Animated blinking upper eyelid
      const eyelid = MeshBuilder.CreateSphere(
        `pLid_${tag}`,
        { diameterX: 0.115, diameterY: 0.132, diameterZ: 0.068, segments: 10 },
        scene
      );
      eyelid.position.set(ex, ey + 0.058, 0.205);
      eyelid.scaling.set(1, 0.15, 1);
      eyelid.material = skinMat;
      eyelid.parent = this.head;

      const brow = MeshBuilder.CreateCapsule(
        `pBrow_${tag}`,
        { height: 0.105, radius: 0.017, tessellation: 8 },
        scene
      );
      brow.rotation.z = Math.PI / 2 + side * -0.14;
      brow.position.set(ex, ey + 0.09, 0.205);
      brow.material = hairMat;
      brow.parent = this.head;

      return eyelid;
    };

    this.eyelidL = buildEye(-1);
    this.eyelidR = buildEye(1);

    // Warm cheerful curved smirk (3-part curved smile arc)
    const smileCenter = MeshBuilder.CreateCapsule(
      'pSmileC',
      { height: 0.075, radius: 0.014, tessellation: 8 },
      scene
    );
    smileCenter.rotation.z = Math.PI / 2;
    smileCenter.position.set(0, 0.132, 0.214);
    smileCenter.material = mouthMat;
    smileCenter.parent = this.head;

    for (const side of [-1, 1]) {
      const corner = MeshBuilder.CreateCapsule(
        `pSmileCorner_${side}`,
        { height: 0.045, radius: 0.013, tessellation: 8 },
        scene
      );
      corner.rotation.z = Math.PI / 2 + side * 0.45;
      corner.position.set(side * 0.045, 0.143, 0.208);
      corner.material = mouthMat;
      corner.parent = this.head;
    }

    // Character-specific layered hair bangs & stylized headgear
    this._buildHeadgear(scene, mats, charDef.id, capMat, hairMat, accentMat, darkMat, whiteMat, cast);

    // =========================================
    // 3. ARTICULATED ARMS (Shoulder -> UpperArm -> Forearm -> Hand)
    // =========================================
    const buildArm = (
      side: -1 | 1
    ): {
      shoulder: TransformNode;
      upperArm: TransformNode;
      forearm: TransformNode;
      hand: TransformNode;
    } => {
      const tag = side < 0 ? 'L' : 'R';
      const shoulder = new TransformNode(`pShoulder${tag}`, scene);
      shoulder.position.set(side * 0.3, 0.26, 0);
      shoulder.parent = this.chest;

      // Smooth overlapping shoulder deltoid sphere (no gap!)
      const deltoid = MeshBuilder.CreateSphere(
        `pDeltoid${tag}`,
        { diameter: 0.19, segments: 12 },
        scene
      );
      deltoid.material = jacketMat;
      deltoid.parent = shoulder;
      cast(deltoid);

      const upperArm = new TransformNode(`pUpperArm${tag}`, scene);
      upperArm.parent = shoulder;

      const uMesh = MeshBuilder.CreateCylinder(
        `pUArmM${tag}`,
        { diameterTop: 0.175, diameterBottom: 0.15, height: 0.28, tessellation: 12 },
        scene
      );
      uMesh.position.y = -0.13;
      uMesh.material = jacketMat;
      uMesh.parent = upperArm;
      cast(uMesh);

      // Overlapping elbow sphere
      const elbowCap = MeshBuilder.CreateSphere(
        `pElbowCap${tag}`,
        { diameter: 0.152, segments: 10 },
        scene
      );
      elbowCap.position.y = -0.26;
      elbowCap.material = charDef.id === 'mia' ? skinMat : jacketMat;
      elbowCap.parent = upperArm;

      const forearm = new TransformNode(`pForearm${tag}`, scene);
      forearm.position.y = -0.26;
      forearm.parent = upperArm;

      const fMesh = MeshBuilder.CreateCylinder(
        `pFArmM${tag}`,
        { diameterTop: 0.148, diameterBottom: 0.125, height: 0.24, tessellation: 12 },
        scene
      );
      fMesh.position.y = -0.11;
      fMesh.material = charDef.id === 'mia' ? skinMat : jacketMat;
      fMesh.parent = forearm;
      cast(fMesh);

      const wrist = MeshBuilder.CreateTorus(
        `pWrist${tag}`,
        { diameter: 0.125, thickness: 0.038, tessellation: 12 },
        scene
      );
      wrist.position.y = -0.21;
      wrist.material = accentMat;
      wrist.parent = forearm;

      const hand = new TransformNode(`pHandNode${tag}`, scene);
      hand.position.y = -0.24;
      hand.parent = forearm;

      const palm = MeshBuilder.CreateSphere(
        `pHandM${tag}`,
        { diameterX: 0.135, diameterY: 0.145, diameterZ: 0.125, segments: 10 },
        scene
      );
      palm.position.y = -0.04;
      palm.material = skinMat;
      palm.parent = hand;
      cast(palm);

      // Stylized thumb for expressive silhouette
      const thumb = MeshBuilder.CreateSphere(
        `pThumb${tag}`,
        { diameter: 0.06, segments: 8 },
        scene
      );
      thumb.position.set(-side * 0.055, -0.02, 0.05);
      thumb.material = skinMat;
      thumb.parent = hand;

      return { shoulder, upperArm, forearm, hand };
    };

    const armL = buildArm(-1);
    this.shoulderL = armL.shoulder;
    this.upperArmL = armL.upperArm;
    this.forearmL = armL.forearm;
    this.handL = armL.hand;

    const armR = buildArm(1);
    this.shoulderR = armR.shoulder;
    this.upperArmR = armR.upperArm;
    this.forearmR = armR.forearm;
    this.handR = armR.hand;

    // =========================================
    // 4. ARTICULATED LEGS (Thigh -> Shin -> Chunky Oversized Sneaker)
    // =========================================
    const sneakerGlowMat = mats.createGlow('#4ade80');
    const wingMat = mats.getToon('#fef08a', 0.34);

    const buildLeg = (
      side: -1 | 1
    ): {
      thigh: TransformNode;
      shin: TransformNode;
      foot: TransformNode;
      boost: TransformNode;
    } => {
      const tag = side < 0 ? 'L' : 'R';
      const thigh = new TransformNode(`pThighNode${tag}`, scene);
      thigh.position.set(side * 0.145, -0.04, 0);
      thigh.parent = this.pelvis;

      // Smooth hip overlap sphere
      const hipBall = MeshBuilder.CreateSphere(
        `pHipBall${tag}`,
        { diameter: 0.225, segments: 12 },
        scene
      );
      hipBall.material = pantsMat;
      hipBall.parent = thigh;

      // Baggy street-jogger tapered thigh
      const tMesh = MeshBuilder.CreateCylinder(
        `pThighM${tag}`,
        { diameterTop: 0.23, diameterBottom: 0.195, height: 0.36, tessellation: 12 },
        scene
      );
      tMesh.position.y = -0.175;
      tMesh.material = pantsMat;
      tMesh.parent = thigh;
      cast(tMesh);

      // Smooth knee cap overlap sphere (prevents gap at 105° knee bend!)
      const kneeBall = MeshBuilder.CreateSphere(
        `pKneeBall${tag}`,
        { diameter: 0.195, segments: 12 },
        scene
      );
      kneeBall.position.y = -0.35;
      kneeBall.material = pantsMat;
      kneeBall.parent = thigh;

      const shin = new TransformNode(`pShinNode${tag}`, scene);
      shin.position.y = -0.35;
      shin.parent = thigh;

      const sMesh = MeshBuilder.CreateCylinder(
        `pShinM${tag}`,
        { diameterTop: 0.192, diameterBottom: 0.155, height: 0.31, tessellation: 12 },
        scene
      );
      sMesh.position.y = -0.15;
      sMesh.material = pantsMat;
      sMesh.parent = shin;
      cast(sMesh);

      // Chunky jogger ankle cuff
      const cuff = MeshBuilder.CreateTorus(
        `pCuff${tag}`,
        { diameter: 0.165, thickness: 0.05, tessellation: 12 },
        scene
      );
      cuff.position.y = -0.285;
      cuff.material = whiteMat;
      cuff.parent = shin;

      // Foot / Chunky Oversized Stylized Sneaker (ankle pivot at y = -0.34, sole bottom at -0.07 -> world y = 0)
      const foot = new TransformNode(`pFootNode${tag}`, scene);
      foot.position.y = -0.34;
      foot.parent = shin;

      // Thick chunky white rubber midsole
      const sole = MeshBuilder.CreateCapsule(
        `pSole${tag}`,
        { height: 0.48, radius: 0.135, tessellation: 14 },
        scene
      );
      sole.rotation.x = Math.PI / 2;
      sole.scaling.set(1.06, 1, 0.44);
      sole.position.set(0, -0.025, 0.085);
      sole.material = rubberMat;
      sole.parent = foot;
      cast(sole);

      // Sculpted sneaker upper body
      const upper = MeshBuilder.CreateSphere(
        `pShoeU${tag}`,
        { diameterX: 0.275, diameterY: 0.2, diameterZ: 0.44, segments: 14 },
        scene
      );
      upper.position.set(0, 0.04, 0.07);
      upper.material = shoeMat;
      upper.parent = foot;
      cast(upper);

      // Curved rounded toe cap
      const toeCap = MeshBuilder.CreateSphere(
        `pToe${tag}`,
        { diameterX: 0.255, diameterY: 0.145, diameterZ: 0.19, segments: 12 },
        scene
      );
      toeCap.position.set(0, 0.02, 0.22);
      toeCap.material = accentMat;
      toeCap.parent = foot;

      // High-top tongue + heel pull-tab + crisp laces
      const tongue = MeshBuilder.CreateSphere(
        `pTongue${tag}`,
        { diameterX: 0.165, diameterY: 0.14, diameterZ: 0.1, segments: 10 },
        scene
      );
      tongue.position.set(0, 0.125, 0.11);
      tongue.material = whiteMat;
      tongue.parent = foot;

      const heelTab = MeshBuilder.CreateBox(
        `pHeelTab${tag}`,
        { width: 0.07, height: 0.08, depth: 0.04 },
        scene
      );
      heelTab.position.set(0, 0.115, -0.11);
      heelTab.rotation.x = -0.3;
      heelTab.material = accentMat;
      heelTab.parent = foot;

      for (const lz of [0.11, 0.165]) {
        const lace = MeshBuilder.CreateCapsule(
          `pLace_${tag}_${lz}`,
          { height: 0.15, radius: 0.015, tessellation: 8 },
          scene
        );
        lace.rotation.z = Math.PI / 2;
        lace.position.set(0, 0.115 - (lz - 0.11) * 0.45, lz + 0.04);
        lace.material = whiteMat;
        lace.parent = foot;
      }

      // Super Sneakers Boost Glow + Wings
      const boost = new TransformNode(`pSneakerBoost${tag}`, scene);
      boost.parent = foot;

      const boostSole = MeshBuilder.CreateCapsule(
        `pBoostSole${tag}`,
        { height: 0.54, radius: 0.155, tessellation: 12 },
        scene
      );
      boostSole.rotation.x = Math.PI / 2;
      boostSole.scaling.set(1.1, 1, 0.3);
      boostSole.position.set(0, -0.06, 0.085);
      boostSole.material = sneakerGlowMat;
      boostSole.parent = boost;

      const wing = MeshBuilder.CreateBox(
        `pBoostWing${tag}`,
        { width: 0.04, height: 0.17, depth: 0.3 },
        scene
      );
      wing.position.set(side * 0.17, 0.08, 0.0);
      wing.rotation.set(0.35, side * 0.25, side * -0.22);
      wing.material = wingMat;
      wing.parent = boost;

      boost.setEnabled(false);

      return { thigh, shin, foot, boost };
    };

    const legL = buildLeg(-1);
    this.thighL = legL.thigh;
    this.shinL = legL.shin;
    this.footL = legL.foot;
    this.sneakerBoostL = legL.boost;

    const legR = buildLeg(1);
    this.thighR = legR.thigh;
    this.shinR = legR.shin;
    this.footR = legR.foot;
    this.sneakerBoostR = legR.boost;

    // =========================================
    // 5. SLEEK CURVED HOVERBOARD
    // =========================================
    this.boardNode = new TransformNode('pBoard', scene);
    this.boardNode.parent = this.root;

    const deck = MeshBuilder.CreateCapsule(
      'pBoardDeck',
      { height: 1.66, radius: 0.33, tessellation: 16, subdivisions: 6 },
      scene
    );
    deck.rotation.x = Math.PI / 2;
    deck.scaling.set(1, 1, 0.17);
    deck.position.y = 0.11;
    deck.material = mats.getToon('#22d3ee', 0.28);
    deck.parent = this.boardNode;
    cast(deck);

    const grip = MeshBuilder.CreateCapsule(
      'pBoardGrip',
      { height: 1.24, radius: 0.23, tessellation: 12 },
      scene
    );
    grip.rotation.x = Math.PI / 2;
    grip.scaling.set(1, 1, 0.14);
    grip.position.y = 0.145;
    grip.material = darkMat;
    grip.parent = this.boardNode;

    for (const dir of [-1, 1]) {
      const tip = MeshBuilder.CreateSphere(
        `pBoardTip_${dir}`,
        { diameterX: 0.5, diameterY: 0.085, diameterZ: 0.34, segments: 12 },
        scene
      );
      tip.position.set(0, 0.15, dir * 0.74);
      tip.rotation.x = dir * -0.28;
      tip.material = mats.getToon('#ec4899', 0.3);
      tip.parent = this.boardNode;
    }

    const thrusterMat = mats.createGlow('#fde047');
    for (const tz of [-0.42, 0.42]) {
      const ring = MeshBuilder.CreateTorus(
        `pBoardRing_${tz}`,
        { diameter: 0.35, thickness: 0.055, tessellation: 16 },
        scene
      );
      ring.position.set(0, 0.04, tz);
      ring.material = thrusterMat;
      ring.parent = this.boardNode;
    }
    this.boardNode.setEnabled(false);

    // =========================================
    // 6. DETAILED TWIN-TANK JETPACK + FLAME PARTICLES
    // =========================================
    this.jetpackNode = new TransformNode('pJetpack', scene);
    this.jetpackNode.position.set(0, 0.1, -0.24);
    this.jetpackNode.parent = this.chest;

    const tankMat = mats.getToon('#f97316', 0.22);
    const nozzleMat = mats.getToon('#334155', 0.14);
    const nozzleGlowMat = mats.createGlow('#38bdf8');

    const bridge = MeshBuilder.CreateBox(
      'pJetBridge',
      { width: 0.34, height: 0.2, depth: 0.12 },
      scene
    );
    bridge.material = metalMat;
    bridge.parent = this.jetpackNode;

    const makeTank = (side: -1 | 1): Mesh => {
      const tag = side < 0 ? 'L' : 'R';
      const tank = MeshBuilder.CreateCapsule(
        `pTank${tag}`,
        { height: 0.58, radius: 0.12, tessellation: 14 },
        scene
      );
      tank.position.x = side * 0.165;
      tank.material = tankMat;
      tank.parent = this.jetpackNode;
      cast(tank);

      const band = MeshBuilder.CreateTorus(
        `pTankBand${tag}`,
        { diameter: 0.24, thickness: 0.034, tessellation: 14 },
        scene
      );
      band.position.set(side * 0.165, 0.04, 0);
      band.material = darkMat;
      band.parent = this.jetpackNode;

      const nozzle = MeshBuilder.CreateCylinder(
        `pNozzle${tag}`,
        { diameterTop: 0.125, diameterBottom: 0.19, height: 0.15, tessellation: 12 },
        scene
      );
      nozzle.position.set(side * 0.165, -0.31, 0);
      nozzle.material = nozzleMat;
      nozzle.parent = this.jetpackNode;

      const core = MeshBuilder.CreateSphere(
        `pNozzleCore${tag}`,
        { diameter: 0.13, segments: 8 },
        scene
      );
      core.position.set(side * 0.165, -0.37, 0);
      core.material = nozzleGlowMat;
      core.parent = this.jetpackNode;

      return tank;
    };

    const tankL = makeTank(-1);
    const tankR = makeTank(1);
    this.jetpackNode.setEnabled(false);

    const flameTex = new DynamicTexture('jetFlameTex', { width: 32, height: 32 }, scene, false);
    const fCtx = flameTex.getContext();
    const grad = fCtx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(56,189,248,0.92)');
    grad.addColorStop(1, 'rgba(56,189,248,0)');
    fCtx.fillStyle = grad;
    fCtx.fillRect(0, 0, 32, 32);
    flameTex.hasAlpha = true;
    flameTex.update();

    const makeFlame = (name: string, emitterMesh: Mesh): ParticleSystem => {
      const ps = new ParticleSystem(name, 55, scene);
      ps.particleTexture = flameTex;
      ps.emitter = emitterMesh;
      ps.minEmitBox = new Vector3(-0.03, -0.36, -0.03);
      ps.maxEmitBox = new Vector3(0.03, -0.36, 0.03);
      ps.minSize = 0.16;
      ps.maxSize = 0.36;
      ps.minLifeTime = 0.12;
      ps.maxLifeTime = 0.24;
      ps.emitRate = 90;
      ps.direction1 = new Vector3(-0.35, -4.5, -1.8);
      ps.direction2 = new Vector3(0.35, -6.5, -0.6);
      ps.color1 = new Color4(0.22, 0.78, 0.99, 1);
      ps.color2 = new Color4(0.99, 0.88, 0.28, 1);
      ps.colorDead = new Color4(0.2, 0.5, 1, 0);
      return ps;
    };

    this.jetFlameL = makeFlame('jetFlameL', tankL);
    this.jetFlameR = makeFlame('jetFlameR', tankR);
  }

  private _buildHeadgear(
    scene: Scene,
    mats: MaterialLibrary,
    charId: string,
    capMat: ReturnType<MaterialLibrary['getToon']>,
    hairMat: ReturnType<MaterialLibrary['getToon']>,
    accentMat: ReturnType<MaterialLibrary['getToon']>,
    darkMat: ReturnType<MaterialLibrary['getToon']>,
    whiteMat: ReturnType<MaterialLibrary['getToon']>,
    cast: (m: Mesh) => void
  ): void {
    if (charId === 'mia') {
      // Trendy Slouched Knit Beanie + Layered Swept Bangs + Twin High Ponytails
      const cuff = MeshBuilder.CreateTorus(
        'pBeanieCuff',
        { diameter: 0.45, thickness: 0.095, tessellation: 18 },
        scene
      );
      cuff.position.set(0, 0.38, -0.02);
      cuff.rotation.set(-0.2, 0, 0.06);
      cuff.material = capMat;
      cuff.parent = this.head;
      cast(cuff);

      const dome = MeshBuilder.CreateSphere(
        'pBeanieDome',
        { diameterX: 0.48, diameterY: 0.35, diameterZ: 0.5, segments: 14 },
        scene
      );
      dome.position.set(0, 0.44, -0.05);
      dome.rotation.z = 0.06;
      dome.material = capMat;
      dome.parent = this.head;
      cast(dome);

      const pom = MeshBuilder.CreateSphere('pBeaniePom', { diameter: 0.145, segments: 10 }, scene);
      pom.position.set(-0.02, 0.59, -0.18);
      pom.material = accentMat;
      pom.parent = this.head;

      for (const side of [-1, 1]) {
        const bang = MeshBuilder.CreateCapsule(
          `pBang_${side}`,
          { height: 0.2, radius: 0.055, tessellation: 10 },
          scene
        );
        bang.position.set(side * 0.115, 0.365, 0.185);
        bang.rotation.set(0.32, side * -0.2, side * 0.72);
        bang.material = hairMat;
        bang.parent = this.head;

        const tail = MeshBuilder.CreateCapsule(
          `pTail_${side}`,
          { height: 0.32, radius: 0.075, tessellation: 10 },
          scene
        );
        tail.position.set(side * 0.27, 0.28, -0.14);
        tail.rotation.set(0.32, 0, side * 0.48);
        tail.material = hairMat;
        tail.parent = this.head;
        cast(tail);
      }
    } else if (charId === 'leo') {
      // Cyber Street Runner: Glowing Curved Front Visor Shades + Layered Spiky Hair
      const visor = MeshBuilder.CreateCapsule(
        'pCyberVisor',
        { height: 0.34, radius: 0.065, tessellation: 12 },
        scene
      );
      visor.rotation.z = Math.PI / 2;
      visor.scaling.set(1, 1, 0.65);
      visor.position.set(0, 0.265, 0.22);
      visor.material = mats.createGlow('#22d3ee', 0.85);
      visor.parent = this.head;

      const headband = MeshBuilder.CreateTorus(
        'pCyberBand',
        { diameter: 0.46, thickness: 0.065, tessellation: 16 },
        scene
      );
      headband.position.set(0, 0.38, -0.01);
      headband.material = capMat;
      headband.parent = this.head;

      const locks: Array<[number, number, number, number, number]> = [
        [0, 0.48, 0.1, 0.42, 0],
        [-0.12, 0.47, 0.06, 0.3, 0.38],
        [0.12, 0.47, 0.06, 0.3, -0.38],
        [0, 0.49, -0.07, -0.32, 0],
        [-0.15, 0.44, -0.08, -0.2, 0.52],
        [0.15, 0.44, -0.08, -0.2, -0.52],
      ];
      locks.forEach(([sx, sy, sz, rx, rz], i) => {
        const sp = MeshBuilder.CreateCapsule(
          `pSpike_${i}`,
          { height: 0.22, radius: 0.062, tessellation: 10 },
          scene
        );
        sp.position.set(sx, sy, sz);
        sp.rotation.set(rx, 0, rz);
        sp.material = i % 2 === 0 ? hairMat : capMat;
        sp.parent = this.head;
        cast(sp);
      });
    } else {
      // Kai: Iconic Slightly-Tilted Backward Street Cap + Organic Curved Layered Bangs
      const capGroup = new TransformNode('pCapGroup', scene);
      capGroup.position.set(0, 0.39, -0.015);
      capGroup.rotation.set(-0.08, 0, -0.07);
      capGroup.parent = this.head;

      const capDome = MeshBuilder.CreateSphere(
        'pCapDome',
        { diameterX: 0.5, diameterY: 0.34, diameterZ: 0.5, segments: 16 },
        scene
      );
      capDome.material = capMat;
      capDome.parent = capGroup;
      cast(capDome);

      const capCrownBand = MeshBuilder.CreateTorus(
        'pCapBand',
        { diameter: 0.46, thickness: 0.048, tessellation: 18 },
        scene
      );
      capCrownBand.position.y = -0.03;
      capCrownBand.material = whiteMat;
      capCrownBand.parent = capGroup;

      const capButton = MeshBuilder.CreateSphere(
        'pCapBtn',
        { diameter: 0.06, segments: 8 },
        scene
      );
      capButton.position.y = 0.175;
      capButton.material = accentMat;
      capButton.parent = capGroup;

      // Swept curved backward bill (-Z)
      const brim = MeshBuilder.CreateSphere(
        'pCapBrim',
        { diameterX: 0.4, diameterY: 0.055, diameterZ: 0.34, segments: 12 },
        scene
      );
      brim.position.set(0, -0.04, -0.24);
      brim.rotation.x = 0.14;
      brim.material = capMat;
      brim.parent = capGroup;
      cast(brim);

      // Curved layered hair bangs sweeping smoothly across forehead & temples
      const bangs: Array<[number, number, number, number, number, number]> = [
        [-0.04, 0.37, 0.205, 0.32, 0.18, 0.78],
        [0.09, 0.365, 0.195, 0.36, -0.25, -0.68],
        [-0.17, 0.33, 0.125, 0.18, 0.55, 0.92],
        [0.18, 0.325, 0.12, 0.18, -0.55, -0.92],
      ];
      bangs.forEach(([bx, by, bz, rx, ry, rz], i) => {
        const lock = MeshBuilder.CreateCapsule(
          `pBang_${i}`,
          { height: 0.18, radius: 0.052, tessellation: 10 },
          scene
        );
        lock.position.set(bx, by, bz);
        lock.rotation.set(rx, ry, rz);
        lock.material = hairMat;
        lock.parent = this.head;
      });

      const backHair = MeshBuilder.CreateSphere(
        'pBackHair',
        { diameterX: 0.43, diameterY: 0.24, diameterZ: 0.24, segments: 12 },
        scene
      );
      backHair.position.set(0, 0.25, -0.14);
      backHair.material = darkMat;
      backHair.parent = this.head;
    }
  }

  private _updateBlink(dt: number): void {
    if (this.blinkDuration > 0) {
      this.blinkDuration -= dt;
      const p = Math.max(0, this.blinkDuration / 0.14);
      const closed = Math.sin(p * Math.PI);
      const scaleY = 0.15 + closed * 0.95;
      const offsetY = 0.255 + 0.058 * (1 - closed);
      this.eyelidL.scaling.y = scaleY;
      this.eyelidR.scaling.y = scaleY;
      this.eyelidL.position.y = offsetY;
      this.eyelidR.position.y = offsetY;
    } else {
      this.eyelidL.scaling.y = 0.15;
      this.eyelidR.scaling.y = 0.15;
      this.eyelidL.position.y = 0.255 + 0.058;
      this.eyelidR.position.y = 0.255 + 0.058;
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkDuration = 0.14;
        this.blinkTimer = 2.6 + Math.random() * 2.2;
      }
    }
  }

  /** Lively weight-shifted idle stance with breathing, blinking & glances for the title screen */
  updateIdle(dt: number): void {
    this.idleTime += dt;
    this._updateBlink(dt);
    const t = this.idleTime;

    this.boardNode.setEnabled(false);
    this.jetpackNode.setEnabled(false);
    this.backpackNode.setEnabled(true);
    this.sneakerBoostL.setEnabled(false);
    this.sneakerBoostR.setEnabled(false);
    if (this.jetFlameL.isStarted()) {
      this.jetFlameL.stop();
      this.jetFlameR.stop();
    }

    const breath = Math.sin(t * 2.3);
    const sway = Math.sin(t * 1.1);
    const bounce = Math.sin(t * 4.6) * 0.008;

    // Weight-shifted relaxed hero hip pose
    this.pelvis.scaling.set(1, 1, 1);
    this.pelvis.position.x = damp(this.pelvis.position.x, 0.035 + sway * 0.02, 10, dt);
    this.pelvis.position.y = damp(this.pelvis.position.y, PELVIS_BASE_Y - 0.015 + breath * 0.016, 10, dt);
    this.pelvis.position.z = damp(this.pelvis.position.z, 0, 10, dt);
    dampRot(this.pelvis, 0.03, 0.18 + sway * 0.05, -0.05 + sway * -0.02, 10, dt);

    dampRot(this.spine, breath * 0.02, -0.08, 0.03, 10, dt);
    dampRot(this.chest, breath * 0.025, -0.06 + sway * 0.04, 0.02, 10, dt);
    dampRot(this.neck, 0, Math.sin(t * 0.8) * 0.08, 0, 10, dt);
    dampRot(
      this.head,
      Math.sin(t * 1.2) * 0.05,
      Math.sin(t * 0.8) * 0.24,
      Math.sin(t * 0.55) * 0.06,
      10,
      dt
    );

    // Casual athletic arms with bent elbows & subtle hand bounce
    dampRot(this.shoulderL, 0.08 + breath * 0.05, 0, -0.18 - breath * 0.03, 10, dt);
    dampRot(this.upperArmL, 0.04, 0, 0, 10, dt);
    dampRot(this.forearmL, -0.42 - breath * 0.08 + bounce * 4, 0, 0.12, 10, dt);
    dampRot(this.handL, 0, 0, 0.08, 10, dt);

    dampRot(this.shoulderR, -0.08 - breath * 0.05, 0, 0.2 + breath * 0.03, 10, dt);
    dampRot(this.upperArmR, -0.04, 0, 0, 10, dt);
    dampRot(this.forearmR, -0.52 + breath * 0.08 - bounce * 4, 0, -0.12, 10, dt);
    dampRot(this.handR, 0, 0, -0.08, 10, dt);

    // Weight-bearing right leg, slightly bent relaxed left leg
    dampRot(this.thighL, -0.14, -0.08, -0.06, 10, dt);
    dampRot(this.shinL, 0.22, 0, 0, 10, dt);
    dampRot(this.footL, -0.08, -0.06, 0, 10, dt);

    dampRot(this.thighR, 0.06, 0.08, 0.05, 10, dt);
    dampRot(this.shinR, 0.06, 0, 0, 10, dt);
    dampRot(this.footR, -0.12, 0.06, 0, 10, dt);
  }

  update(s: RigAnimState): void {
    const dt = s.dt;
    this._updateBlink(dt);

    // Trigger landing squash compression on airborne -> grounded impact
    if (s.isGrounded && !this.wasGrounded && !s.isJetpack) {
      this.landSquash = 1.0;
    }
    this.wasGrounded = s.isGrounded;
    if (this.landSquash > 0) {
      this.landSquash = Math.max(0, this.landSquash - dt * 5.8);
    }

    // Track roll elapsed for true 360° tucked forward somersault
    if (s.isRolling) {
      if (!this.wasRolling) this.rollElapsed = 0;
      this.rollElapsed += dt;
    } else {
      this.rollElapsed = 0;
    }
    this.wasRolling = s.isRolling;

    // Handle idle automatically if speed is zero and not caught
    if (s.speed <= 0.01 && s.caughtAnim <= 0 && !s.isJetpack && !s.isRolling) {
      this.updateIdle(dt);
      return;
    }

    this.runPhase += dt * (s.speed * 0.74);

    this.boardNode.setEnabled(s.hasHoverboard && !s.isJetpack);
    this.jetpackNode.setEnabled(s.isJetpack);
    this.backpackNode.setEnabled(!s.isJetpack);
    this.sneakerBoostL.setEnabled(s.hasSneakers);
    this.sneakerBoostR.setEnabled(s.hasSneakers);

    if (s.isJetpack) {
      if (!this.jetFlameL.isStarted()) {
        this.jetFlameL.start();
        this.jetFlameR.start();
      }
    } else if (this.jetFlameL.isStarted()) {
      this.jetFlameL.stop();
      this.jetFlameR.stop();
    }

    // Subtle squash-and-stretch on landing
    const sq = Math.sin(this.landSquash * Math.PI) * 0.14;
    this.pelvis.scaling.set(1 + sq * 0.65, 1 - sq, 1 + sq * 0.65);

    // =========================================
    // CAUGHT / TUMBLE SLUMP
    // =========================================
    if (s.caughtAnim > 0) {
      const fall = Math.min(1, s.caughtAnim * 2.6);
      this.pelvis.scaling.set(1, 1, 1);
      this.pelvis.position.x = damp(this.pelvis.position.x, 0, 14, dt);
      this.pelvis.position.y = damp(this.pelvis.position.y, PELVIS_BASE_Y * (1 - fall * 0.56), 14, dt);
      dampRot(this.pelvis, -fall * 1.38, Math.sin(s.caughtAnim * 8) * 0.16, 0.25 * fall, 14, dt);
      dampRot(this.spine, -0.22, 0, 0, 14, dt);
      dampRot(this.chest, -0.2, 0, 0, 14, dt);
      dampRot(this.neck, 0.15, 0, 0, 14, dt);
      dampRot(this.head, 0.25, Math.sin(s.caughtAnim * 12) * 0.2, 0.18, 14, dt);

      dampRot(this.shoulderL, -1.6, 0, -0.5, 14, dt);
      dampRot(this.forearmL, -0.6, 0, 0, 14, dt);
      dampRot(this.shoulderR, -1.35, 0, 0.5, 14, dt);
      dampRot(this.forearmR, -0.7, 0, 0, 14, dt);

      dampRot(this.thighL, -0.55, 0, -0.1, 14, dt);
      dampRot(this.shinL, 0.9, 0, 0, 14, dt);
      dampRot(this.footL, 0.3, 0, 0, 14, dt);
      dampRot(this.thighR, -0.25, 0, 0.1, 14, dt);
      dampRot(this.shinR, 0.55, 0, 0, 14, dt);
      dampRot(this.footR, 0.2, 0, 0, 14, dt);
      return;
    }

    // Dynamic lane-switch banking lean
    const leanZ = Math.max(-0.36, Math.min(0.36, -s.leanX * 0.18));

    // =========================================
    // JETPACK FLIGHT POSE
    // =========================================
    if (s.isJetpack) {
      this.pelvis.position.x = damp(this.pelvis.position.x, 0, 14, dt);
      this.pelvis.position.y = damp(
        this.pelvis.position.y,
        PELVIS_BASE_Y + Math.sin(this.runPhase * 0.45) * 0.1,
        14,
        dt
      );
      dampRot(this.pelvis, 0.52, 0, leanZ, 12, dt);
      dampRot(this.spine, 0.12, 0, 0, 12, dt);
      dampRot(this.chest, 0.1, 0, 0, 12, dt);
      dampRot(this.neck, -0.22, 0, 0, 12, dt);
      dampRot(this.head, -0.34, 0, 0, 12, dt);

      dampRot(this.shoulderL, 0.65, 0, -0.38, 12, dt);
      dampRot(this.forearmL, -0.3, 0, 0, 12, dt);
      dampRot(this.shoulderR, 0.65, 0, 0.38, 12, dt);
      dampRot(this.forearmR, -0.3, 0, 0, 12, dt);

      dampRot(this.thighL, 0.26, 0, -0.05, 12, dt);
      dampRot(this.shinL, 0.42, 0, 0, 12, dt);
      dampRot(this.footL, 0.45, 0, 0, 12, dt);
      dampRot(this.thighR, 0.08, 0, 0.05, 12, dt);
      dampRot(this.shinR, 0.24, 0, 0, 12, dt);
      dampRot(this.footR, 0.35, 0, 0, 12, dt);
      return;
    }

    // =========================================
    // TRUE 360° TUCKED FORWARD SOMERSAULT ROLL
    // =========================================
    if (s.isRolling) {
      const rollFrac = Math.min(1, this.rollElapsed / 0.58);
      this.pelvis.scaling.set(1.04, 0.92, 1.04);
      this.pelvis.position.x = damp(this.pelvis.position.x, 0, 16, dt);
      this.pelvis.position.y = damp(this.pelvis.position.y, 0.52, 18, dt);
      this.pelvis.rotation.set(rollFrac * Math.PI * 2, 0, leanZ * 0.5);

      dampRot(this.spine, 0.42, 0, 0, 20, dt);
      dampRot(this.chest, 0.45, 0, 0, 20, dt);
      dampRot(this.neck, 0.32, 0, 0, 20, dt);
      dampRot(this.head, 0.35, 0, 0, 20, dt);

      dampRot(this.shoulderL, -1.25, 0, -0.18, 20, dt);
      dampRot(this.forearmL, -1.55, 0, 0.25, 20, dt);
      dampRot(this.shoulderR, -1.25, 0, 0.18, 20, dt);
      dampRot(this.forearmR, -1.55, 0, -0.25, 20, dt);

      dampRot(this.thighL, -1.55, 0, -0.08, 20, dt);
      dampRot(this.shinL, 2.05, 0, 0, 20, dt);
      dampRot(this.footL, 0.35, 0, 0, 20, dt);
      dampRot(this.thighR, -1.55, 0, 0.08, 20, dt);
      dampRot(this.shinR, 2.05, 0, 0, 20, dt);
      dampRot(this.footR, 0.35, 0, 0, 20, dt);
      return;
    }

    // =========================================
    // HOVERBOARD STYLISH SIDEWAYS SURF STANCE
    // =========================================
    if (s.hasHoverboard) {
      const bob = Math.sin(this.runPhase * 0.65) * 0.05;
      this.boardNode.position.y = bob;
      this.boardNode.rotation.z = leanZ * 1.25;
      this.boardNode.rotation.x = Math.sin(this.runPhase * 0.45) * 0.05;

      this.pelvis.position.x = damp(this.pelvis.position.x, 0, 14, dt);
      this.pelvis.position.y = damp(this.pelvis.position.y, PELVIS_BASE_Y + 0.1 + bob, 14, dt);
      dampRot(this.pelvis, 0.08, 0.62, leanZ * 1.1, 14, dt);
      dampRot(this.spine, 0.06, -0.14, 0, 14, dt);
      dampRot(this.chest, 0.06, -0.18, 0, 14, dt);
      dampRot(this.neck, 0, -0.14, 0, 14, dt);
      dampRot(this.head, -0.04, -0.24, -leanZ * 0.3, 14, dt);

      dampRot(this.shoulderL, -0.15, 0, -0.88, 14, dt);
      dampRot(this.forearmL, -0.45, 0, 0, 14, dt);
      dampRot(this.shoulderR, 0.15, 0, 0.88, 14, dt);
      dampRot(this.forearmR, -0.45, 0, 0, 14, dt);

      dampRot(this.thighL, -0.34, 0, -0.18, 14, dt);
      dampRot(this.shinL, 0.56, 0, 0, 14, dt);
      dampRot(this.footL, -0.22, 0, 0, 14, dt);
      dampRot(this.thighR, 0.22, 0, 0.18, 14, dt);
      dampRot(this.shinR, 0.42, 0, 0, 14, dt);
      dampRot(this.footR, -0.24, 0, 0, 14, dt);
      return;
    }

    // =========================================
    // AIRBORNE JUMP & SUPER SNEAKERS 360° FRONT FLIP
    // =========================================
    if (!s.isGrounded) {
      this.pelvis.position.x = damp(this.pelvis.position.x, 0, 14, dt);
      this.pelvis.position.y = damp(this.pelvis.position.y, PELVIS_BASE_Y + 0.06, 14, dt);

      if (s.flipProgress > 0) {
        // Super Sneakers 360° tucked front flip
        this.pelvis.rotation.set(s.flipProgress * Math.PI * 2, 0, leanZ * 0.6);
        dampRot(this.spine, 0.35, 0, 0, 18, dt);
        dampRot(this.chest, 0.35, 0, 0, 18, dt);
        dampRot(this.head, 0.25, 0, 0, 18, dt);

        dampRot(this.shoulderL, -1.2, 0, -0.22, 18, dt);
        dampRot(this.forearmL, -1.5, 0, 0, 18, dt);
        dampRot(this.shoulderR, -1.2, 0, 0.22, 18, dt);
        dampRot(this.forearmR, -1.5, 0, 0, 18, dt);

        dampRot(this.thighL, -1.45, 0, -0.06, 18, dt);
        dampRot(this.shinL, 1.9, 0, 0, 18, dt);
        dampRot(this.footL, 0.3, 0, 0, 18, dt);
        dampRot(this.thighR, -1.35, 0, 0.06, 18, dt);
        dampRot(this.shinR, 1.8, 0, 0, 18, dt);
        dampRot(this.footR, 0.3, 0, 0, 18, dt);
      } else {
        // Energetic parkour jump pose (lead knee tucked high, trailing leg swept back)
        dampRot(this.pelvis, 0.16, -0.1, leanZ, 14, dt);
        dampRot(this.spine, 0.08, 0.08, 0, 14, dt);
        dampRot(this.chest, 0.08, 0.12, 0, 14, dt);
        dampRot(this.neck, -0.08, 0, 0, 14, dt);
        dampRot(this.head, -0.1, 0, 0, 14, dt);

        dampRot(this.shoulderL, -1.25, 0, -0.35, 14, dt);
        dampRot(this.forearmL, -0.85, 0, 0, 14, dt);
        dampRot(this.shoulderR, 0.65, 0, 0.35, 14, dt);
        dampRot(this.forearmR, -1.1, 0, 0, 14, dt);

        dampRot(this.thighL, -1.15, 0, -0.05, 14, dt);
        dampRot(this.shinL, 1.5, 0, 0, 14, dt);
        dampRot(this.footL, 0.25, 0, 0, 14, dt);
        dampRot(this.thighR, 0.48, 0, 0.05, 14, dt);
        dampRot(this.shinR, 0.85, 0, 0, 14, dt);
        dampRot(this.footR, 0.45, 0, 0, 14, dt);
      }
      return;
    }

    // =========================================
    // DYNAMIC SPRINT CYCLE (Full 105° knee bend, 90° elbow pump, hip roll & chest twist)
    // =========================================
    const phase = this.runPhase;
    const sSin = Math.sin(phase);
    const sCos = Math.cos(phase);
    const bounce = Math.abs(sCos) * 0.13;
    const isStumbling = s.stumbleTimer > 0;
    const stagger = isStumbling ? Math.sin(phase * 1.8) * 0.22 : 0;

    this.pelvis.position.x = damp(this.pelvis.position.x, sSin * 0.035, 18, dt);
    this.pelvis.position.y = damp(
      this.pelvis.position.y,
      PELVIS_BASE_Y - 0.04 + bounce - sq * 0.22,
      20,
      dt
    );

    // ~18° forward sprint lean (0.31 rad) + hip roll & yaw counter-rotation
    dampRot(this.pelvis, 0.22 + stagger, sSin * 0.14, leanZ + sSin * 0.06, 18, dt);
    dampRot(this.spine, 0.06, -sSin * 0.12, stagger * 0.4, 18, dt);
    dampRot(this.chest, 0.05, -sSin * 0.16, -sSin * 0.05, 18, dt);
    dampRot(this.neck, -0.1, sSin * 0.06, 0, 18, dt);
    dampRot(this.head, -0.14, sSin * 0.08, -leanZ * 0.25, 18, dt);

    // Full athletic stride: forward thigh lift + deep 105° (1.83 rad) knee flexion on recovery!
    const thighLX = -sSin * 1.02;
    const thighRX = sSin * 1.02;
    // Knee bends deeply (+1.83 rad) during swing/recovery phase, extends near ground contact
    const kneeLX = Math.max(0.12, 0.92 + sCos * 0.91);
    const kneeRX = Math.max(0.12, 0.92 - sCos * 0.91);
    // Ankle push-off plantarflexion on toe-off, dorsiflexion on swing
    const footLX = -0.15 - sCos * 0.38;
    const footRX = -0.15 + sCos * 0.38;

    dampRot(this.thighL, thighLX, 0, -0.02, 22, dt);
    dampRot(this.shinL, kneeLX, 0, 0, 22, dt);
    dampRot(this.footL, footLX, 0, 0, 22, dt);

    dampRot(this.thighR, thighRX, 0, 0.02, 22, dt);
    dampRot(this.shinR, kneeRX, 0, 0, 22, dt);
    dampRot(this.footR, footRX, 0, 0, 22, dt);

    // 90° bent elbows (-1.55 rad) pumping energetically opposite to legs (or flailing on stumble!)
    const flail = isStumbling ? 0.55 : 0;
    dampRot(this.shoulderL, sSin * 0.98 - flail * 0.6, 0, -0.16 - flail * 0.7, 22, dt);
    dampRot(this.upperArmL, 0, 0, 0, 22, dt);
    dampRot(this.forearmL, -1.38 - Math.max(0, -sSin) * 0.32 + flail * 0.5, 0, 0.08, 22, dt);
    dampRot(this.handL, 0, 0, 0, 22, dt);

    dampRot(this.shoulderR, -sSin * 0.98 - flail * 0.6, 0, 0.16 + flail * 0.7, 22, dt);
    dampRot(this.upperArmR, 0, 0, 0, 22, dt);
    dampRot(this.forearmR, -1.38 - Math.max(0, sSin) * 0.32 + flail * 0.5, 0, -0.08, 22, dt);
    dampRot(this.handR, 0, 0, 0, 22, dt);
  }

  dispose(): void {
    this.jetFlameL.dispose();
    this.jetFlameR.dispose();
    this.root.dispose(false, false);
  }
}

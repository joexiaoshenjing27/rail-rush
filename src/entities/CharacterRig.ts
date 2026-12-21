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

const HIPS_BASE_Y = 0.78;

export class CharacterRig {
  public root: TransformNode;
  private hips: TransformNode;
  private torsoNode: TransformNode;
  private headNode: TransformNode;
  private backpackNode: TransformNode;

  private leftShoulder: TransformNode;
  private leftElbow: TransformNode;
  private rightShoulder: TransformNode;
  private rightElbow: TransformNode;

  private leftHip: TransformNode;
  private leftKnee: TransformNode;
  private rightHip: TransformNode;
  private rightKnee: TransformNode;

  private boardNode: TransformNode;
  private jetpackNode: TransformNode;
  private sneakerBoostL: TransformNode;
  private sneakerBoostR: TransformNode;
  private jetFlameL: ParticleSystem;
  private jetFlameR: ParticleSystem;

  private runPhase = 0;
  private idleTime = 0;
  private rollSpin = 0;

  constructor(
    scene: Scene,
    mats: MaterialLibrary,
    charDef: CharacterDef,
    shadowGen: ShadowGenerator | null
  ) {
    this.root = new TransformNode('playerRigRoot', scene);

    this.hips = new TransformNode('playerHips', scene);
    this.hips.position.y = HIPS_BASE_Y;
    this.hips.parent = this.root;

    const c = charDef.colors;
    const jacketMat = mats.getToon(c.jacket, 0.16);
    const pantsMat = mats.getToon(c.pants, 0.12);
    const skinMat = mats.getToon(c.skin, 0.12);
    const capMat = mats.getToon(c.cap, 0.18);
    const shoeMat = mats.getToon(c.shoes, 0.2);
    const accentMat = mats.getToon(c.accent, 0.22);
    const whiteMat = mats.getToon('#f8fafc', 0.14);
    const darkMat = mats.getToon('#1e293b', 0.1);
    const eyeWhiteMat = mats.getToon('#ffffff', 0.25);
    const pupilMat = mats.getToon('#0f172a', 0.04);
    const metalMat = mats.getToon('#cbd5e1', 0.18);

    const hairHex =
      charDef.id === 'mia' ? '#3b0764' : charDef.id === 'leo' ? '#1e1b4b' : '#291b14';
    const hairMat = mats.getToon(hairHex, 0.12);

    const cast = (m: Mesh, outline = 0.02): void => {
      if (outline > 0) applyToonOutline(m, outline);
      shadowGen?.addShadowCaster(m);
    };

    // --- Pelvis / Shorts / Belt ---
    const pelvis = MeshBuilder.CreateCylinder(
      'pPelvis',
      { diameterTop: 0.44, diameterBottom: 0.42, height: 0.2, tessellation: 14 },
      scene
    );
    pelvis.scaling.set(1, 1, 0.74);
    pelvis.position.y = 0.0;
    pelvis.material = pantsMat;
    pelvis.parent = this.hips;
    cast(pelvis, 0.02);

    const belt = MeshBuilder.CreateCylinder(
      'pBelt',
      { diameter: 0.455, height: 0.06, tessellation: 14 },
      scene
    );
    belt.scaling.set(1, 1, 0.76);
    belt.position.y = 0.07;
    belt.material = darkMat;
    belt.parent = this.hips;

    const buckle = MeshBuilder.CreateBox(
      'pBuckle',
      { width: 0.11, height: 0.075, depth: 0.05 },
      scene
    );
    buckle.position.set(0, 0.07, 0.175);
    buckle.material = metalMat;
    buckle.parent = this.hips;

    // --- Torso (Layered Hoodie / Jacket) ---
    this.torsoNode = new TransformNode('pTorsoNode', scene);
    this.torsoNode.position.y = 0.08;
    this.torsoNode.parent = this.hips;

    const torso = MeshBuilder.CreateCylinder(
      'pTorso',
      { diameterTop: 0.56, diameterBottom: 0.44, height: 0.54, tessellation: 14 },
      scene
    );
    torso.scaling.set(1, 1, 0.72);
    torso.position.y = 0.27;
    torso.material = jacketMat;
    torso.parent = this.torsoNode;
    cast(torso, 0.024);

    // Rounded shoulder yoke
    const yoke = MeshBuilder.CreateCapsule(
      'pYoke',
      { height: 0.62, radius: 0.14, tessellation: 12, subdivisions: 6 },
      scene
    );
    yoke.rotation.z = Math.PI / 2;
    yoke.scaling.set(1, 1, 0.85);
    yoke.position.y = 0.48;
    yoke.material = jacketMat;
    yoke.parent = this.torsoNode;
    cast(yoke, 0.02);

    // Lower hoodie hem / tee trim
    const hem = MeshBuilder.CreateTorus(
      'pHem',
      { diameter: 0.42, thickness: 0.06, tessellation: 16 },
      scene
    );
    hem.scaling.set(1.04, 1, 0.76);
    hem.position.y = 0.03;
    hem.material = whiteMat;
    hem.parent = this.torsoNode;

    // Front graphic stripe & zipper
    const stripe = MeshBuilder.CreateCylinder(
      'pStripe',
      { diameterTop: 0.515, diameterBottom: 0.485, height: 0.11, tessellation: 14 },
      scene
    );
    stripe.scaling.set(1.01, 1, 0.74);
    stripe.position.y = 0.31;
    stripe.material = accentMat;
    stripe.parent = this.torsoNode;

    const zipper = MeshBuilder.CreateBox(
      'pZipper',
      { width: 0.035, height: 0.48, depth: 0.03 },
      scene
    );
    zipper.position.set(0, 0.27, 0.185);
    zipper.material = whiteMat;
    zipper.parent = this.torsoNode;

    // Front kangaroo pocket
    const pocket = MeshBuilder.CreateCapsule(
      'pPocket',
      { height: 0.3, radius: 0.065, tessellation: 10 },
      scene
    );
    pocket.rotation.z = Math.PI / 2;
    pocket.scaling.set(1, 1, 0.45);
    pocket.position.set(0, 0.13, 0.175);
    pocket.material = jacketMat;
    pocket.parent = this.torsoNode;

    // Hoodie collar & folded hood on back
    const collar = MeshBuilder.CreateTorus(
      'pCollar',
      { diameter: 0.28, thickness: 0.075, tessellation: 14 },
      scene
    );
    collar.position.set(0, 0.54, 0.01);
    collar.rotation.x = 0.14;
    collar.material = jacketMat;
    collar.parent = this.torsoNode;

    const hoodBack = MeshBuilder.CreateSphere(
      'pHoodBack',
      { diameterX: 0.32, diameterY: 0.16, diameterZ: 0.2, segments: 10 },
      scene
    );
    hoodBack.position.set(0, 0.5, -0.17);
    hoodBack.material = jacketMat;
    hoodBack.parent = this.torsoNode;

    // Street Headphones around neck
    const hpBand = MeshBuilder.CreateTorus(
      'pHpBand',
      { diameter: 0.32, thickness: 0.04, tessellation: 14 },
      scene
    );
    hpBand.position.set(0, 0.52, 0.04);
    hpBand.rotation.x = 0.32;
    hpBand.material = darkMat;
    hpBand.parent = this.torsoNode;

    for (const side of [-1, 1]) {
      const cup = MeshBuilder.CreateCylinder(
        `pHpCup_${side}`,
        { diameter: 0.13, height: 0.065, tessellation: 12 },
        scene
      );
      cup.rotation.z = Math.PI / 2;
      cup.rotation.y = side * 0.35;
      cup.position.set(side * 0.17, 0.48, 0.14);
      cup.material = accentMat;
      cup.parent = this.torsoNode;
    }

    // --- Backpack (hidden while Jetpack is equipped) ---
    this.backpackNode = new TransformNode('pBackpack', scene);
    this.backpackNode.position.set(0, 0.29, -0.22);
    this.backpackNode.parent = this.torsoNode;

    const packMain = MeshBuilder.CreateCapsule(
      'pPackMain',
      { height: 0.4, radius: 0.15, tessellation: 12, subdivisions: 6 },
      scene
    );
    packMain.scaling.set(1.18, 1, 0.65);
    packMain.material = capMat;
    packMain.parent = this.backpackNode;
    cast(packMain, 0.02);

    const packPouch = MeshBuilder.CreateSphere(
      'pPackPouch',
      { diameterX: 0.26, diameterY: 0.17, diameterZ: 0.12, segments: 10 },
      scene
    );
    packPouch.position.set(0, -0.07, -0.08);
    packPouch.material = accentMat;
    packPouch.parent = this.backpackNode;

    for (const side of [-1, 1]) {
      const strap = MeshBuilder.CreateTorus(
        `pStrap_${side}`,
        { diameter: 0.34, thickness: 0.036, tessellation: 12 },
        scene
      );
      strap.rotation.y = Math.PI / 2;
      strap.scaling.set(1.05, 1.35, 0.7);
      strap.position.set(side * 0.16, 0.03, 0.16);
      strap.material = darkMat;
      strap.parent = this.backpackNode;
    }

    // --- Head & Expressive Face ---
    this.headNode = new TransformNode('pHeadNode', scene);
    this.headNode.position.set(0, 0.57, 0);
    this.headNode.parent = this.torsoNode;

    const neck = MeshBuilder.CreateCylinder(
      'pNeck',
      { diameterTop: 0.16, diameterBottom: 0.18, height: 0.14, tessellation: 10 },
      scene
    );
    neck.position.y = 0.04;
    neck.material = skinMat;
    neck.parent = this.headNode;

    const head = MeshBuilder.CreateSphere(
      'pHead',
      { diameterX: 0.46, diameterY: 0.49, diameterZ: 0.44, segments: 14 },
      scene
    );
    head.position.y = 0.26;
    head.material = skinMat;
    head.parent = this.headNode;
    cast(head, 0.022);

    // Ears
    for (const side of [-1, 1]) {
      const ear = MeshBuilder.CreateSphere(
        `pEar_${side}`,
        { diameterX: 0.09, diameterY: 0.12, diameterZ: 0.08, segments: 8 },
        scene
      );
      ear.position.set(side * 0.225, 0.25, -0.01);
      ear.material = skinMat;
      ear.parent = this.headNode;
    }

    // Stylized nose
    const nose = MeshBuilder.CreateSphere(
      'pNose',
      { diameterX: 0.065, diameterY: 0.055, diameterZ: 0.065, segments: 8 },
      scene
    );
    nose.position.set(0, 0.23, 0.225);
    nose.material = skinMat;
    nose.parent = this.headNode;

    // Expressive cartoon eyes + pupils + highlights + eyebrows
    for (const side of [-1, 1]) {
      const eyeW = MeshBuilder.CreateSphere(
        `pEyeW_${side}`,
        { diameterX: 0.095, diameterY: 0.115, diameterZ: 0.05, segments: 10 },
        scene
      );
      eyeW.position.set(side * 0.098, 0.275, 0.195);
      eyeW.material = eyeWhiteMat;
      eyeW.parent = this.headNode;

      const pupil = MeshBuilder.CreateSphere(
        `pPupil_${side}`,
        { diameterX: 0.058, diameterY: 0.072, diameterZ: 0.04, segments: 8 },
        scene
      );
      pupil.position.set(side * 0.098, 0.273, 0.214);
      pupil.material = pupilMat;
      pupil.parent = this.headNode;

      const shine = MeshBuilder.CreateSphere(
        `pShine_${side}`,
        { diameter: 0.022, segments: 6 },
        scene
      );
      shine.position.set(side * 0.098 + 0.014, 0.292, 0.232);
      shine.material = eyeWhiteMat;
      shine.parent = this.headNode;

      const brow = MeshBuilder.CreateCapsule(
        `pBrow_${side}`,
        { height: 0.1, radius: 0.016, tessellation: 8 },
        scene
      );
      brow.rotation.z = Math.PI / 2 + side * -0.14;
      brow.position.set(side * 0.1, 0.355, 0.198);
      brow.material = hairMat;
      brow.parent = this.headNode;
    }

    // Confident smile
    const smile = MeshBuilder.CreateCapsule(
      'pSmile',
      { height: 0.11, radius: 0.014, tessellation: 8 },
      scene
    );
    smile.rotation.z = Math.PI / 2 - 0.1;
    smile.position.set(0.01, 0.165, 0.205);
    smile.material = darkMat;
    smile.parent = this.headNode;

    // Character-specific hair & headgear
    this._buildHeadgear(scene, mats, charDef.id, capMat, hairMat, accentMat, darkMat, cast);

    // --- Articulated Arms (Shoulder -> Elbow -> Hand) ---
    const buildArm = (side: -1 | 1): { shoulder: TransformNode; elbow: TransformNode } => {
      const tag = side < 0 ? 'L' : 'R';
      const shoulder = new TransformNode(`pShoulder${tag}`, scene);
      shoulder.position.set(side * 0.35, 0.47, 0);
      shoulder.parent = this.torsoNode;

      const upper = MeshBuilder.CreateCapsule(
        `pUArm${tag}`,
        { height: 0.3, radius: 0.082, tessellation: 10 },
        scene
      );
      upper.position.y = -0.13;
      upper.material = jacketMat;
      upper.parent = shoulder;
      cast(upper, 0.018);

      const elbow = new TransformNode(`pElbow${tag}`, scene);
      elbow.position.y = -0.26;
      elbow.parent = shoulder;

      const fore = MeshBuilder.CreateCapsule(
        `pFArm${tag}`,
        { height: 0.27, radius: 0.068, tessellation: 10 },
        scene
      );
      fore.position.y = -0.11;
      fore.material = charDef.id === 'mia' ? skinMat : jacketMat;
      fore.parent = elbow;
      cast(fore, 0.016);

      const wrist = MeshBuilder.CreateTorus(
        `pWrist${tag}`,
        { diameter: 0.135, thickness: 0.035, tessellation: 10 },
        scene
      );
      wrist.position.y = -0.21;
      wrist.material = accentMat;
      wrist.parent = elbow;

      const hand = MeshBuilder.CreateSphere(
        `pHand${tag}`,
        { diameter: 0.145, segments: 10 },
        scene
      );
      hand.position.y = -0.27;
      hand.material = skinMat;
      hand.parent = elbow;
      cast(hand, 0.014);

      return { shoulder, elbow };
    };

    const armL = buildArm(-1);
    this.leftShoulder = armL.shoulder;
    this.leftElbow = armL.elbow;
    const armR = buildArm(1);
    this.rightShoulder = armR.shoulder;
    this.rightElbow = armR.elbow;

    // --- Articulated Legs (Hip -> Knee -> Chunky Sneaker) ---
    const sneakerGlowMat = mats.createGlow('#4ade80');
    const wingMat = mats.getToon('#fef08a', 0.35);

    const buildLeg = (
      side: -1 | 1
    ): { hip: TransformNode; knee: TransformNode; boost: TransformNode } => {
      const tag = side < 0 ? 'L' : 'R';
      const hip = new TransformNode(`pHip${tag}`, scene);
      hip.position.set(side * 0.145, -0.02, 0);
      hip.parent = this.hips;

      const thigh = MeshBuilder.CreateCapsule(
        `pThigh${tag}`,
        { height: 0.36, radius: 0.102, tessellation: 10 },
        scene
      );
      thigh.position.y = -0.17;
      thigh.material = pantsMat;
      thigh.parent = hip;
      cast(thigh, 0.018);

      const knee = new TransformNode(`pKnee${tag}`, scene);
      knee.position.y = -0.34;
      knee.parent = hip;

      const shin = MeshBuilder.CreateCapsule(
        `pShin${tag}`,
        { height: 0.33, radius: 0.086, tessellation: 10 },
        scene
      );
      shin.position.y = -0.155;
      shin.material = pantsMat;
      shin.parent = knee;
      cast(shin, 0.018);

      const cuff = MeshBuilder.CreateTorus(
        `pCuff${tag}`,
        { diameter: 0.17, thickness: 0.045, tessellation: 10 },
        scene
      );
      cuff.position.y = -0.255;
      cuff.material = whiteMat;
      cuff.parent = knee;

      // Chunky Stylized Sneaker (sole bottom at y = -0.42 -> world y = 0.0)
      const sole = MeshBuilder.CreateCapsule(
        `pSole${tag}`,
        { height: 0.38, radius: 0.105, tessellation: 12 },
        scene
      );
      sole.rotation.x = Math.PI / 2;
      sole.scaling.set(1.1, 1, 0.48);
      sole.position.set(0, -0.37, 0.065);
      sole.material = whiteMat;
      sole.parent = knee;
      cast(sole, 0.018);

      const upper = MeshBuilder.CreateSphere(
        `pShoeU${tag}`,
        { diameterX: 0.22, diameterY: 0.17, diameterZ: 0.36, segments: 12 },
        scene
      );
      upper.position.set(0, -0.315, 0.055);
      upper.material = shoeMat;
      upper.parent = knee;
      cast(upper, 0.018);

      const toeCap = MeshBuilder.CreateSphere(
        `pToe${tag}`,
        { diameterX: 0.205, diameterY: 0.125, diameterZ: 0.15, segments: 10 },
        scene
      );
      toeCap.position.set(0, -0.33, 0.17);
      toeCap.material = accentMat;
      toeCap.parent = knee;

      const tongue = MeshBuilder.CreateSphere(
        `pTongue${tag}`,
        { diameterX: 0.14, diameterY: 0.12, diameterZ: 0.09, segments: 8 },
        scene
      );
      tongue.position.set(0, -0.24, 0.09);
      tongue.material = whiteMat;
      tongue.parent = knee;

      // Super Sneakers Boost Glow + Wings
      const boost = new TransformNode(`pSneakerBoost${tag}`, scene);
      boost.parent = knee;

      const boostSole = MeshBuilder.CreateCapsule(
        `pBoostSole${tag}`,
        { height: 0.44, radius: 0.125, tessellation: 10 },
        scene
      );
      boostSole.rotation.x = Math.PI / 2;
      boostSole.scaling.set(1.15, 1, 0.32);
      boostSole.position.set(0, -0.4, 0.065);
      boostSole.material = sneakerGlowMat;
      boostSole.parent = boost;

      const wing = MeshBuilder.CreateBox(
        `pBoostWing${tag}`,
        { width: 0.035, height: 0.15, depth: 0.26 },
        scene
      );
      wing.position.set(side * 0.14, -0.28, -0.02);
      wing.rotation.set(0.35, side * 0.25, side * -0.2);
      wing.material = wingMat;
      wing.parent = boost;

      boost.setEnabled(false);

      return { hip, knee, boost };
    };

    const legL = buildLeg(-1);
    this.leftHip = legL.hip;
    this.leftKnee = legL.knee;
    this.sneakerBoostL = legL.boost;

    const legR = buildLeg(1);
    this.rightHip = legR.hip;
    this.rightKnee = legR.knee;
    this.sneakerBoostR = legR.boost;

    // --- Sleek Curved Hoverboard ---
    this.boardNode = new TransformNode('pBoard', scene);
    this.boardNode.parent = this.root;

    const deck = MeshBuilder.CreateCapsule(
      'pBoardDeck',
      { height: 1.62, radius: 0.32, tessellation: 14, subdivisions: 6 },
      scene
    );
    deck.rotation.x = Math.PI / 2;
    deck.scaling.set(1, 1, 0.17);
    deck.position.y = 0.1;
    deck.material = mats.getToon('#22d3ee', 0.3);
    deck.parent = this.boardNode;
    cast(deck, 0.022);

    const grip = MeshBuilder.CreateCapsule(
      'pBoardGrip',
      { height: 1.24, radius: 0.23, tessellation: 12 },
      scene
    );
    grip.rotation.x = Math.PI / 2;
    grip.scaling.set(1, 1, 0.14);
    grip.position.y = 0.135;
    grip.material = darkMat;
    grip.parent = this.boardNode;

    // Upturned nose & tail tips
    for (const dir of [-1, 1]) {
      const tip = MeshBuilder.CreateSphere(
        `pBoardTip_${dir}`,
        { diameterX: 0.48, diameterY: 0.08, diameterZ: 0.32, segments: 10 },
        scene
      );
      tip.position.set(0, 0.14, dir * 0.72);
      tip.rotation.x = dir * -0.28;
      tip.material = mats.getToon('#ec4899', 0.32);
      tip.parent = this.boardNode;
    }

    // Twin underside thruster glow rings
    const thrusterMat = mats.createGlow('#fde047');
    for (const tz of [-0.4, 0.4]) {
      const ring = MeshBuilder.CreateTorus(
        `pBoardRing_${tz}`,
        { diameter: 0.34, thickness: 0.055, tessellation: 14 },
        scene
      );
      ring.position.set(0, 0.04, tz);
      ring.material = thrusterMat;
      ring.parent = this.boardNode;
    }
    this.boardNode.setEnabled(false);

    // --- Detailed Twin-Tank Jetpack ---
    this.jetpackNode = new TransformNode('pJetpack', scene);
    this.jetpackNode.position.set(0, 0.3, -0.25);
    this.jetpackNode.parent = this.torsoNode;

    const tankMat = mats.getToon('#f97316', 0.24);
    const nozzleMat = mats.getToon('#334155', 0.14);
    const nozzleGlowMat = mats.createGlow('#38bdf8');

    const bridge = MeshBuilder.CreateBox(
      'pJetBridge',
      { width: 0.32, height: 0.2, depth: 0.12 },
      scene
    );
    bridge.material = metalMat;
    bridge.parent = this.jetpackNode;

    const makeTank = (side: -1 | 1): Mesh => {
      const tag = side < 0 ? 'L' : 'R';
      const tank = MeshBuilder.CreateCapsule(
        `pTank${tag}`,
        { height: 0.56, radius: 0.115, tessellation: 12 },
        scene
      );
      tank.position.x = side * 0.16;
      tank.material = tankMat;
      tank.parent = this.jetpackNode;
      cast(tank, 0.018);

      const band = MeshBuilder.CreateTorus(
        `pTankBand${tag}`,
        { diameter: 0.23, thickness: 0.032, tessellation: 12 },
        scene
      );
      band.position.set(side * 0.16, 0.04, 0);
      band.material = darkMat;
      band.parent = this.jetpackNode;

      const nozzle = MeshBuilder.CreateCylinder(
        `pNozzle${tag}`,
        { diameterTop: 0.12, diameterBottom: 0.18, height: 0.14, tessellation: 10 },
        scene
      );
      nozzle.position.set(side * 0.16, -0.3, 0);
      nozzle.material = nozzleMat;
      nozzle.parent = this.jetpackNode;

      const core = MeshBuilder.CreateDisc(
        `pNozzleCore${tag}`,
        { radius: 0.075, tessellation: 10 },
        scene
      );
      core.rotation.x = Math.PI / 2;
      core.position.set(side * 0.16, -0.365, 0);
      core.material = nozzleGlowMat;
      core.parent = this.jetpackNode;

      return tank;
    };

    const tankL = makeTank(-1);
    const tankR = makeTank(1);
    this.jetpackNode.setEnabled(false);

    // Jetpack flame particles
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
      const ps = new ParticleSystem(name, 50, scene);
      ps.particleTexture = flameTex;
      ps.emitter = emitterMesh;
      ps.minEmitBox = new Vector3(-0.03, -0.34, -0.03);
      ps.maxEmitBox = new Vector3(0.03, -0.34, 0.03);
      ps.minSize = 0.16;
      ps.maxSize = 0.36;
      ps.minLifeTime = 0.12;
      ps.maxLifeTime = 0.24;
      ps.emitRate = 85;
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
    cast: (m: Mesh, outline?: number) => void
  ): void {
    if (charId === 'mia') {
      // Trendy Slouched Knit Beanie + Twin High Ponytails
      const cuff = MeshBuilder.CreateTorus(
        'pBeanieCuff',
        { diameter: 0.45, thickness: 0.09, tessellation: 16 },
        scene
      );
      cuff.position.set(0, 0.41, -0.02);
      cuff.rotation.x = -0.18;
      cuff.material = capMat;
      cuff.parent = this.headNode;
      cast(cuff, 0.018);

      const dome = MeshBuilder.CreateSphere(
        'pBeanieDome',
        { diameterX: 0.47, diameterY: 0.34, diameterZ: 0.48, segments: 12 },
        scene
      );
      dome.position.set(0, 0.47, -0.05);
      dome.material = capMat;
      dome.parent = this.headNode;
      cast(dome, 0.02);

      const pom = MeshBuilder.CreateSphere('pBeaniePom', { diameter: 0.14, segments: 10 }, scene);
      pom.position.set(0, 0.62, -0.16);
      pom.material = accentMat;
      pom.parent = this.headNode;

      // Swept bangs + twin playful ponytails
      for (const side of [-1, 1]) {
        const bang = MeshBuilder.CreateSphere(
          `pBang_${side}`,
          { diameterX: 0.16, diameterY: 0.1, diameterZ: 0.12, segments: 8 },
          scene
        );
        bang.position.set(side * 0.11, 0.39, 0.18);
        bang.rotation.z = side * -0.35;
        bang.material = hairMat;
        bang.parent = this.headNode;

        const tail = MeshBuilder.CreateCapsule(
          `pTail_${side}`,
          { height: 0.28, radius: 0.075, tessellation: 10 },
          scene
        );
        tail.position.set(side * 0.26, 0.31, -0.14);
        tail.rotation.set(0.35, 0, side * 0.45);
        tail.material = hairMat;
        tail.parent = this.headNode;
        cast(tail, 0.015);
      }
    } else if (charId === 'leo') {
      // Cyber Visor-Cap + Spiky Street Hair + Glowing Visor Shades
      const visor = MeshBuilder.CreateCylinder(
        'pCyberVisor',
        { diameter: 0.47, height: 0.11, tessellation: 14, arc: 0.46, sideOrientation: Mesh.DOUBLESIDE },
        scene
      );
      visor.rotation.y = -0.04 * Math.PI;
      visor.position.set(0, 0.29, 0.02);
      visor.material = mats.createGlow('#22d3ee', 0.88);
      visor.parent = this.headNode;

      const headband = MeshBuilder.CreateTorus(
        'pCyberBand',
        { diameter: 0.45, thickness: 0.06, tessellation: 14 },
        scene
      );
      headband.position.set(0, 0.4, -0.01);
      headband.material = capMat;
      headband.parent = this.headNode;

      // Spiky hair crown
      const spikes: Array<[number, number, number, number, number]> = [
        [0, 0.54, 0.08, 0.35, 0],
        [-0.12, 0.52, 0.04, 0.25, 0.35],
        [0.12, 0.52, 0.04, 0.25, -0.35],
        [0, 0.52, -0.08, -0.3, 0],
        [-0.14, 0.47, -0.08, -0.2, 0.5],
        [0.14, 0.47, -0.08, -0.2, -0.5],
      ];
      spikes.forEach(([sx, sy, sz, rx, rz], i) => {
        const sp = MeshBuilder.CreateCylinder(
          `pSpike_${i}`,
          { diameterTop: 0.02, diameterBottom: 0.14, height: 0.22, tessellation: 8 },
          scene
        );
        sp.position.set(sx, sy, sz);
        sp.rotation.set(rx, 0, rz);
        sp.material = i % 2 === 0 ? hairMat : capMat;
        sp.parent = this.headNode;
        cast(sp, 0.015);
      });
    } else {
      // Kai: Iconic Street Backward Baseball Cap + Spiky Forehead Hair Tufts
      const capDome = MeshBuilder.CreateSphere(
        'pCapDome',
        { diameterX: 0.49, diameterY: 0.32, diameterZ: 0.49, segments: 14 },
        scene
      );
      capDome.position.set(0, 0.42, -0.01);
      capDome.material = capMat;
      capDome.parent = this.headNode;
      cast(capDome, 0.02);

      const capButton = MeshBuilder.CreateSphere(
        'pCapBtn',
        { diameter: 0.065, segments: 8 },
        scene
      );
      capButton.position.set(0, 0.58, -0.01);
      capButton.material = accentMat;
      capButton.parent = this.headNode;

      // Swept backward brim (-Z is behind player)
      const brim = MeshBuilder.CreateCylinder(
        'pCapBrim',
        { diameter: 0.4, height: 0.05, tessellation: 14 },
        scene
      );
      brim.scaling.set(1.02, 1, 0.85);
      brim.position.set(0, 0.38, -0.24);
      brim.rotation.x = 0.12;
      brim.material = capMat;
      brim.parent = this.headNode;
      cast(brim, 0.016);

      // Front patch emblem on cap
      const patch = MeshBuilder.CreateBox(
        'pCapPatch',
        { width: 0.14, height: 0.08, depth: 0.03 },
        scene
      );
      patch.position.set(0, 0.45, 0.23);
      patch.rotation.x = -0.22;
      patch.material = accentMat;
      patch.parent = this.headNode;

      // Energetic hair tufts peeking out at forehead & sides
      const tufts: Array<[number, number, number, number, number]> = [
        [0, 0.4, 0.21, 0.55, 0.05],
        [-0.11, 0.39, 0.19, 0.45, 0.35],
        [0.11, 0.39, 0.19, 0.45, -0.35],
        [-0.2, 0.34, 0.06, 0.15, 0.65],
        [0.2, 0.34, 0.06, 0.15, -0.65],
      ];
      tufts.forEach(([tx, ty, tz, rx, rz], i) => {
        const tuft = MeshBuilder.CreateCylinder(
          `pTuft_${i}`,
          { diameterTop: 0.02, diameterBottom: 0.11, height: 0.14, tessellation: 8 },
          scene
        );
        tuft.position.set(tx, ty, tz);
        tuft.rotation.set(rx, 0, rz);
        tuft.material = hairMat;
        tuft.parent = this.headNode;
      });

      // Back hair hairline under cap
      const backHair = MeshBuilder.CreateSphere(
        'pBackHair',
        { diameterX: 0.42, diameterY: 0.22, diameterZ: 0.22, segments: 10 },
        scene
      );
      backHair.position.set(0, 0.27, -0.14);
      backHair.material = darkMat;
      backHair.parent = this.headNode;
    }
  }

  /** Lively breathing & looking-around idle animation for the live title screen */
  updateIdle(dt: number): void {
    this.idleTime += dt;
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

    const breath = Math.sin(t * 2.4);
    const sway = Math.sin(t * 1.15);

    this.hips.scaling.set(1, 1, 1);
    this.hips.position.set(sway * 0.025, HIPS_BASE_Y + breath * 0.018, 0);
    this.hips.rotation.set(0.02, 0.12 + sway * 0.05, sway * -0.025);

    this.torsoNode.position.y = 0.08 + breath * 0.01;
    this.torsoNode.rotation.set(breath * 0.02, -0.08 + sway * 0.04, 0);

    // Playful head look-around
    this.headNode.rotation.set(
      Math.sin(t * 1.3) * 0.06,
      Math.sin(t * 0.85) * 0.28,
      Math.sin(t * 0.6) * 0.06
    );

    // Relaxed athletic arms
    this.leftShoulder.rotation.set(0.08 + breath * 0.05, 0, -0.16);
    this.leftElbow.rotation.set(-0.35 - breath * 0.06, 0, 0);
    this.rightShoulder.rotation.set(-0.06 - breath * 0.05, 0, 0.16);
    this.rightElbow.rotation.set(-0.42 + breath * 0.06, 0, 0);

    // Confident standing leg stance
    this.leftHip.rotation.set(-0.08, 0, -0.04);
    this.leftKnee.rotation.set(0.12, 0, 0);
    this.rightHip.rotation.set(0.06, 0, 0.04);
    this.rightKnee.rotation.set(0.06, 0, 0);
  }

  update(s: RigAnimState): void {
    // Handle idle automatically if speed is zero and not caught
    if (s.speed <= 0.01 && s.caughtAnim <= 0 && !s.isJetpack && !s.isRolling) {
      this.updateIdle(s.dt);
      return;
    }

    this.runPhase += s.dt * (s.speed * 0.72);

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

    // Reset base transforms
    this.hips.position.x = 0;
    this.hips.position.z = 0;
    this.torsoNode.position.y = 0.08;
    this.headNode.rotation.set(0, 0, 0);

    // Caught / fallen backwards tumble animation
    if (s.caughtAnim > 0) {
      this.hips.scaling.set(1, 1, 1);
      const fall = Math.min(1, s.caughtAnim * 2.6);
      this.hips.position.y = HIPS_BASE_Y * (1 - fall * 0.55);
      this.hips.rotation.set(-fall * 1.35, Math.sin(s.caughtAnim * 8) * 0.15, 0.24 * fall);
      this.torsoNode.rotation.set(-0.2, 0, 0);
      this.leftShoulder.rotation.set(-1.55, 0, -0.45);
      this.leftElbow.rotation.set(-0.5, 0, 0);
      this.rightShoulder.rotation.set(-1.3, 0, 0.45);
      this.rightElbow.rotation.set(-0.6, 0, 0);
      this.leftHip.rotation.set(-0.45, 0, 0);
      this.leftKnee.rotation.set(0.75, 0, 0);
      this.rightHip.rotation.set(-0.2, 0, 0);
      this.rightKnee.rotation.set(0.45, 0, 0);
      return;
    }

    // Lean into lane switching
    const leanZ = Math.max(-0.34, Math.min(0.34, -s.leanX * 0.17));
    this.hips.rotation.z = leanZ;

    // Jetpack flight pose
    if (s.isJetpack) {
      this.hips.scaling.set(1, 1, 1);
      this.hips.position.y = HIPS_BASE_Y + Math.sin(this.runPhase * 0.45) * 0.09;
      this.hips.rotation.x = 0.46;
      this.hips.rotation.y = 0;
      this.torsoNode.rotation.set(0.1, 0, 0);
      this.headNode.rotation.x = -0.35; // Look forward while tilted
      this.leftShoulder.rotation.set(0.55, 0, -0.35);
      this.leftElbow.rotation.set(-0.25, 0, 0);
      this.rightShoulder.rotation.set(0.55, 0, 0.35);
      this.rightElbow.rotation.set(-0.25, 0, 0);
      this.leftHip.rotation.set(0.22, 0, -0.05);
      this.leftKnee.rotation.set(0.32, 0, 0);
      this.rightHip.rotation.set(0.08, 0, 0.05);
      this.rightKnee.rotation.set(0.18, 0, 0);
      return;
    }

    // Tucked forward roll
    if (s.isRolling) {
      this.rollSpin += s.dt * 14.5;
      this.hips.scaling.set(1.06, 0.56, 1.06);
      this.hips.position.y = 0.42;
      this.hips.rotation.x = 0.65 + Math.sin(this.rollSpin) * 0.22;
      this.hips.rotation.y = 0;
      this.torsoNode.rotation.set(0.35, 0, 0);
      this.leftShoulder.rotation.set(-1.1, 0, -0.2);
      this.leftElbow.rotation.set(-1.3, 0, 0);
      this.rightShoulder.rotation.set(-1.1, 0, 0.2);
      this.rightElbow.rotation.set(-1.3, 0, 0);
      this.leftHip.rotation.set(-1.25, 0, 0);
      this.leftKnee.rotation.set(1.65, 0, 0);
      this.rightHip.rotation.set(-1.25, 0, 0);
      this.rightKnee.rotation.set(1.65, 0, 0);
      return;
    }

    this.rollSpin = 0;
    this.hips.scaling.set(1, 1, 1);

    // Hoverboard surfing stance
    if (s.hasHoverboard) {
      const bob = Math.sin(this.runPhase * 0.65) * 0.045;
      this.boardNode.position.y = bob;
      this.boardNode.rotation.z = leanZ * 1.15;
      this.boardNode.rotation.x = Math.sin(this.runPhase * 0.4) * 0.04;

      this.hips.position.y = HIPS_BASE_Y + 0.14 + bob;
      this.hips.rotation.y = 0.52;
      this.hips.rotation.x = 0.06;
      this.torsoNode.rotation.set(0.05, -0.18, 0);
      this.headNode.rotation.y = -0.34; // Look forward down the track
      this.leftShoulder.rotation.set(-0.1, 0, -0.75);
      this.leftElbow.rotation.set(-0.35, 0, 0);
      this.rightShoulder.rotation.set(0.1, 0, 0.75);
      this.rightElbow.rotation.set(-0.35, 0, 0);
      this.leftHip.rotation.set(-0.22, 0, -0.14);
      this.leftKnee.rotation.set(0.34, 0, 0);
      this.rightHip.rotation.set(0.18, 0, 0.14);
      this.rightKnee.rotation.set(0.28, 0, 0);
      return;
    }

    this.hips.rotation.y = 0;

    // Airborne jump + Super Sneakers front flip
    if (!s.isGrounded) {
      if (s.flipProgress > 0) {
        this.hips.position.y = HIPS_BASE_Y + 0.1;
        this.hips.rotation.x = s.flipProgress * Math.PI * 2;
        this.torsoNode.rotation.set(0.25, 0, 0);
        this.leftShoulder.rotation.set(-1.1, 0, -0.2);
        this.leftElbow.rotation.set(-1.2, 0, 0);
        this.rightShoulder.rotation.set(-1.1, 0, 0.2);
        this.rightElbow.rotation.set(-1.2, 0, 0);
        this.leftHip.rotation.set(-1.2, 0, 0);
        this.leftKnee.rotation.set(1.55, 0, 0);
        this.rightHip.rotation.set(-1.1, 0, 0);
        this.rightKnee.rotation.set(1.45, 0, 0);
      } else {
        this.hips.position.y = HIPS_BASE_Y + 0.05;
        this.hips.rotation.x = 0.14;
        this.torsoNode.rotation.set(0.06, -0.12, 0);
        this.leftShoulder.rotation.set(-1.05, 0, -0.28);
        this.leftElbow.rotation.set(-0.65, 0, 0);
        this.rightShoulder.rotation.set(0.6, 0, 0.28);
        this.rightElbow.rotation.set(-0.85, 0, 0);
        this.leftHip.rotation.set(-0.92, 0, 0);
        this.leftKnee.rotation.set(1.15, 0, 0);
        this.rightHip.rotation.set(0.45, 0, 0);
        this.rightKnee.rotation.set(0.65, 0, 0);
      }
      return;
    }

    // Energetic street-runner sprint cycle
    const swing = Math.sin(this.runPhase);
    const bounce = Math.abs(Math.cos(this.runPhase));
    const stagger = s.stumbleTimer > 0 ? Math.sin(this.runPhase * 1.7) * 0.18 : 0;

    this.hips.position.y = HIPS_BASE_Y + bounce * 0.12;
    this.hips.rotation.x = 0.14 + stagger;

    // Counter-rotating torso twist & subtle head stabilization
    this.torsoNode.rotation.set(0.04, -swing * 0.18, stagger * 0.5);
    this.headNode.rotation.set(-0.08, swing * 0.1, 0);

    // Legs with realistic knee bend during swing recovery
    const lHipX = -swing * 0.92;
    const rHipX = swing * 0.92;
    this.leftHip.rotation.set(lHipX, 0, 0);
    this.rightHip.rotation.set(rHipX, 0, 0);

    // Knee bends backward (positive X) especially when leg is lifted/recovering
    this.leftKnee.rotation.set(Math.max(0.08, 0.45 + Math.cos(this.runPhase) * 0.65), 0, 0);
    this.rightKnee.rotation.set(Math.max(0.08, 0.45 - Math.cos(this.runPhase) * 0.65), 0, 0);

    // Arms pump opposite to legs with bent elbows (negative X bends forearm forward)
    this.leftShoulder.rotation.set(swing * 0.85, 0, -0.14);
    this.rightShoulder.rotation.set(-swing * 0.85, 0, 0.14);
    this.leftElbow.rotation.set(-0.85 - Math.max(0, -swing) * 0.45, 0, 0);
    this.rightElbow.rotation.set(-0.85 - Math.max(0, swing) * 0.45, 0, 0);
  }

  dispose(): void {
    this.jetFlameL.dispose();
    this.jetFlameR.dispose();
    this.root.dispose(false, true);
  }
}

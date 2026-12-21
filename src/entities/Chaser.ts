import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MaterialLibrary } from '../render/Materials';

export class ChaserEntity {
  public root: TransformNode;
  private botPelvis: TransformNode;
  private botChest: TransformNode;
  private botHead: TransformNode;

  private leftShoulder: TransformNode;
  private leftElbow: TransformNode;
  private rightShoulder: TransformNode;
  private rightElbow: TransformNode;

  private leftHip: TransformNode;
  private leftKnee: TransformNode;
  private rightHip: TransformNode;
  private rightKnee: TransformNode;

  private sirenBlue: Mesh;
  private sirenRed: Mesh;

  private drone: TransformNode;
  private rotorL: Mesh;
  private rotorR: Mesh;
  private searchlight: Mesh;

  private zOffset = -2.4; // Behind player (-Z is behind in +Z forward world)
  private targetOffset = -2.4;
  private phase = 0;

  constructor(scene: Scene, mats: MaterialLibrary) {
    this.root = new TransformNode('chaserRoot', scene);

    const armorMat = mats.getToon('#1e3a8a', 0.14);
    const darkArmorMat = mats.getToon('#0f172a', 0.1);
    const slateMat = mats.getToon('#475569', 0.14);
    const trimMat = mats.getToon('#f1f5f9', 0.16);
    const goldMat = mats.getToon('#facc15', 0.26);
    const visorGlow = mats.createGlow('#ef4444');
    const blueGlow = mats.createGlow('#38bdf8');
    const redGlow = mats.createGlow('#ef4444');

    // =========================================
    // 1. EXPRESSIVE CHUNKY PATROL SECURITY BOT
    // =========================================
    this.botPelvis = new TransformNode('chBotPelvis', scene);
    this.botPelvis.position.y = 0.74;
    this.botPelvis.parent = this.root;

    const pelvis = MeshBuilder.CreateSphere(
      'chPelvis',
      { diameterX: 0.58, diameterY: 0.3, diameterZ: 0.44, segments: 14 },
      scene
    );
    pelvis.material = darkArmorMat;
    pelvis.parent = this.botPelvis;

    // Tactical gold utility belt + pouches
    const belt = MeshBuilder.CreateTorus(
      'chBelt',
      { diameter: 0.56, thickness: 0.08, tessellation: 16 },
      scene
    );
    belt.scaling.set(1.02, 1, 0.78);
    belt.position.y = 0.08;
    belt.material = goldMat;
    belt.parent = this.botPelvis;

    for (const side of [-1, 1]) {
      const pouch = MeshBuilder.CreateBox(
        `chPouch_${side}`,
        { width: 0.13, height: 0.14, depth: 0.1 },
        scene
      );
      pouch.position.set(side * 0.27, 0.06, 0.08);
      pouch.material = darkArmorMat;
      pouch.parent = this.botPelvis;
    }

    // Sculpted heavy chest via Lathe
    this.botChest = new TransformNode('chBotChest', scene);
    this.botChest.position.y = 0.12;
    this.botChest.parent = this.botPelvis;

    const chestShape = [
      new Vector3(0.01, -0.02, 0),
      new Vector3(0.27, 0.0, 0),
      new Vector3(0.35, 0.18, 0),
      new Vector3(0.4, 0.42, 0),
      new Vector3(0.33, 0.56, 0),
      new Vector3(0.16, 0.6, 0),
      new Vector3(0.01, 0.6, 0),
    ];
    const torso = MeshBuilder.CreateLathe(
      'chTorso',
      { shape: chestShape, tessellation: 18 },
      scene
    );
    torso.scaling.set(1.04, 1.0, 0.76);
    torso.material = armorMat;
    torso.parent = this.botChest;

    // Front chest plate + high-vis stripe + Gold Security Star Badge
    const chestPlate = MeshBuilder.CreateSphere(
      'chChestPlate',
      { diameterX: 0.62, diameterY: 0.38, diameterZ: 0.22, segments: 12 },
      scene
    );
    chestPlate.position.set(0, 0.34, 0.22);
    chestPlate.material = slateMat;
    chestPlate.parent = this.botChest;

    const chestStripe = MeshBuilder.CreateBox(
      'chChestStripe',
      { width: 0.54, height: 0.06, depth: 0.04 },
      scene
    );
    chestStripe.position.set(0, 0.22, 0.32);
    chestStripe.material = goldMat;
    chestStripe.parent = this.botChest;

    const badge = MeshBuilder.CreateCylinder(
      'chBadge',
      { diameter: 0.18, height: 0.045, tessellation: 6 },
      scene
    );
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0.15, 0.39, 0.325);
    badge.material = goldMat;
    badge.parent = this.botChest;

    // Rounded Patrol Head + Peaked Security Cap + Front Glowing Visor Grille
    this.botHead = new TransformNode('chBotHead', scene);
    this.botHead.position.set(0, 0.62, 0);
    this.botHead.parent = this.botChest;

    const helmet = MeshBuilder.CreateSphere(
      'chHelmet',
      { diameterX: 0.52, diameterY: 0.48, diameterZ: 0.48, segments: 16 },
      scene
    );
    helmet.position.y = 0.22;
    helmet.material = armorMat;
    helmet.parent = this.botHead;

    // Peaked security cap crown & glossy dark brim facing +Z
    const capCrown = MeshBuilder.CreateCylinder(
      'chCapCrown',
      { diameterTop: 0.54, diameterBottom: 0.46, height: 0.14, tessellation: 16 },
      scene
    );
    capCrown.position.set(0, 0.44, -0.02);
    capCrown.material = armorMat;
    capCrown.parent = this.botHead;

    const capEmblem = MeshBuilder.CreateCylinder(
      'chCapEmblem',
      { diameter: 0.12, height: 0.04, tessellation: 6 },
      scene
    );
    capEmblem.rotation.x = Math.PI / 2;
    capEmblem.position.set(0, 0.44, 0.25);
    capEmblem.material = goldMat;
    capEmblem.parent = this.botHead;

    const capBrim = MeshBuilder.CreateSphere(
      'chCapBrim',
      { diameterX: 0.44, diameterY: 0.055, diameterZ: 0.28, segments: 12 },
      scene
    );
    capBrim.position.set(0, 0.36, 0.22);
    capBrim.rotation.x = 0.16;
    capBrim.material = darkArmorMat;
    capBrim.parent = this.botHead;

    // Front-facing (+Z) Glowing Cyber Visor + Grille Slats (guaranteed front-facing!)
    const visorFrame = MeshBuilder.CreateCapsule(
      'chVisorFrame',
      { height: 0.34, radius: 0.085, tessellation: 12 },
      scene
    );
    visorFrame.rotation.z = Math.PI / 2;
    visorFrame.scaling.set(1, 1, 0.62);
    visorFrame.position.set(0, 0.23, 0.215);
    visorFrame.material = darkArmorMat;
    visorFrame.parent = this.botHead;

    const visor = MeshBuilder.CreateCapsule(
      'chVisor',
      { height: 0.3, radius: 0.06, tessellation: 12 },
      scene
    );
    visor.rotation.z = Math.PI / 2;
    visor.scaling.set(1, 1, 0.58);
    visor.position.set(0, 0.23, 0.235);
    visor.material = visorGlow;
    visor.parent = this.botHead;

    // Mouth speaker grille
    const grille = MeshBuilder.CreateBox(
      'chGrille',
      { width: 0.16, height: 0.07, depth: 0.04 },
      scene
    );
    grille.position.set(0, 0.1, 0.225);
    grille.material = slateMat;
    grille.parent = this.botHead;

    // Police Light Bar on top of cap
    const barBase = MeshBuilder.CreateBox(
      'chSirenBar',
      { width: 0.44, height: 0.055, depth: 0.13 },
      scene
    );
    barBase.position.set(0, 0.53, -0.02);
    barBase.material = darkArmorMat;
    barBase.parent = this.botHead;

    this.sirenBlue = MeshBuilder.CreateCapsule(
      'chSirenB',
      { height: 0.15, radius: 0.062, tessellation: 10 },
      scene
    );
    this.sirenBlue.rotation.z = Math.PI / 2;
    this.sirenBlue.position.set(-0.13, 0.585, -0.02);
    this.sirenBlue.material = blueGlow;
    this.sirenBlue.parent = this.botHead;

    this.sirenRed = MeshBuilder.CreateCapsule(
      'chSirenR',
      { height: 0.15, radius: 0.062, tessellation: 10 },
      scene
    );
    this.sirenRed.rotation.z = Math.PI / 2;
    this.sirenRed.position.set(0.13, 0.585, -0.02);
    this.sirenRed.material = redGlow;
    this.sirenRed.parent = this.botHead;
    this.sirenRed.isVisible = false;

    // Articulated Armored Arms (Shoulder -> Elbow -> Glove + Glowing Baton)
    const buildArm = (side: -1 | 1): { shoulder: TransformNode; elbow: TransformNode } => {
      const shoulder = new TransformNode(`chShoulder_${side}`, scene);
      shoulder.position.set(side * 0.44, 0.47, 0);
      shoulder.parent = this.botChest;

      const pauldron = MeshBuilder.CreateSphere(
        `chPauldron_${side}`,
        { diameter: 0.28, segments: 12 },
        scene
      );
      pauldron.material = armorMat;
      pauldron.parent = shoulder;

      const upper = MeshBuilder.CreateCylinder(
        `chUArm_${side}`,
        { diameterTop: 0.2, diameterBottom: 0.175, height: 0.28, tessellation: 12 },
        scene
      );
      upper.position.y = -0.14;
      upper.material = slateMat;
      upper.parent = shoulder;

      const elbowJoint = MeshBuilder.CreateSphere(
        `chElbowJ_${side}`,
        { diameter: 0.18, segments: 10 },
        scene
      );
      elbowJoint.position.y = -0.27;
      elbowJoint.material = darkArmorMat;
      elbowJoint.parent = shoulder;

      const elbow = new TransformNode(`chElbow_${side}`, scene);
      elbow.position.y = -0.27;
      elbow.parent = shoulder;

      const fore = MeshBuilder.CreateCylinder(
        `chFArm_${side}`,
        { diameterTop: 0.17, diameterBottom: 0.15, height: 0.25, tessellation: 12 },
        scene
      );
      fore.position.y = -0.12;
      fore.material = slateMat;
      fore.parent = elbow;

      const glove = MeshBuilder.CreateSphere(`chGlove_${side}`, { diameter: 0.19, segments: 10 }, scene);
      glove.position.y = -0.26;
      glove.material = darkArmorMat;
      glove.parent = elbow;

      if (side > 0) {
        const handle = MeshBuilder.CreateCylinder(
          'chBatonHandle',
          { diameter: 0.06, height: 0.2, tessellation: 8 },
          scene
        );
        handle.rotation.x = Math.PI / 2;
        handle.position.set(0, -0.26, 0.09);
        handle.material = darkArmorMat;
        handle.parent = elbow;

        const rod = MeshBuilder.CreateCylinder(
          'chBatonRod',
          { diameter: 0.068, height: 0.44, tessellation: 10 },
          scene
        );
        rod.rotation.x = Math.PI / 2;
        rod.position.set(0, -0.26, 0.38);
        rod.material = blueGlow;
        rod.parent = elbow;
      }

      return { shoulder, elbow };
    };

    const aL = buildArm(-1);
    this.leftShoulder = aL.shoulder;
    this.leftElbow = aL.elbow;
    const aR = buildArm(1);
    this.rightShoulder = aR.shoulder;
    this.rightElbow = aR.elbow;

    // Articulated Armored Legs (Hip -> Knee -> Chunky Patrol Boot)
    const buildLeg = (side: -1 | 1): { hip: TransformNode; knee: TransformNode } => {
      const hip = new TransformNode(`chHip_${side}`, scene);
      hip.position.set(side * 0.19, -0.04, 0);
      hip.parent = this.botPelvis;

      const hipBall = MeshBuilder.CreateSphere(`chHipB_${side}`, { diameter: 0.24, segments: 10 }, scene);
      hipBall.material = darkArmorMat;
      hipBall.parent = hip;

      const thigh = MeshBuilder.CreateCylinder(
        `chThigh_${side}`,
        { diameterTop: 0.24, diameterBottom: 0.21, height: 0.34, tessellation: 12 },
        scene
      );
      thigh.position.y = -0.17;
      thigh.material = darkArmorMat;
      thigh.parent = hip;

      const kneeBall = MeshBuilder.CreateSphere(`chKneeB_${side}`, { diameter: 0.21, segments: 10 }, scene);
      kneeBall.position.y = -0.34;
      kneeBall.material = slateMat;
      kneeBall.parent = hip;

      const knee = new TransformNode(`chKnee_${side}`, scene);
      knee.position.y = -0.34;
      knee.parent = hip;

      const shin = MeshBuilder.CreateCylinder(
        `chShin_${side}`,
        { diameterTop: 0.2, diameterBottom: 0.18, height: 0.28, tessellation: 12 },
        scene
      );
      shin.position.y = -0.14;
      shin.material = darkArmorMat;
      shin.parent = knee;

      const boot = MeshBuilder.CreateCapsule(
        `chBoot_${side}`,
        { height: 0.4, radius: 0.13, tessellation: 12 },
        scene
      );
      boot.rotation.x = Math.PI / 2;
      boot.scaling.set(1.06, 1, 0.62);
      boot.position.set(0, -0.29, 0.07);
      boot.material = armorMat;
      boot.parent = knee;

      return { hip, knee };
    };

    const lL = buildLeg(-1);
    this.leftHip = lL.hip;
    this.leftKnee = lL.knee;
    const lR = buildLeg(1);
    this.rightHip = lR.hip;
    this.rightKnee = lR.knee;

    // =========================================
    // 2. SLEEK TWIN-ROTOR HOVERING SECURITY DRONE
    // =========================================
    this.drone = new TransformNode('chDrone', scene);
    this.drone.position.set(1.08, 2.12, 0.35);
    this.drone.parent = this.root;

    const fuselage = MeshBuilder.CreateSphere(
      'chDroneBody',
      { diameterX: 0.56, diameterY: 0.26, diameterZ: 0.66, segments: 14 },
      scene
    );
    fuselage.material = trimMat;
    fuselage.parent = this.drone;

    const dorsalCap = MeshBuilder.CreateSphere(
      'chDroneCap',
      { diameterX: 0.42, diameterY: 0.16, diameterZ: 0.48, segments: 12 },
      scene
    );
    dorsalCap.position.y = 0.075;
    dorsalCap.material = armorMat;
    dorsalCap.parent = this.drone;

    const statusStrip = MeshBuilder.CreateCapsule(
      'chDroneStrip',
      { height: 0.38, radius: 0.025, tessellation: 8 },
      scene
    );
    statusStrip.rotation.z = Math.PI / 2;
    statusStrip.position.set(0, 0.02, 0.3);
    statusStrip.material = blueGlow;
    statusStrip.parent = this.drone;

    const buildRotorPod = (side: -1 | 1): Mesh => {
      const arm = MeshBuilder.CreateCapsule(
        `chDroneArm_${side}`,
        { height: 0.38, radius: 0.036, tessellation: 8 },
        scene
      );
      arm.rotation.z = Math.PI / 2;
      arm.position.set(side * 0.36, 0.04, 0);
      arm.material = darkArmorMat;
      arm.parent = this.drone;

      const shroud = MeshBuilder.CreateTorus(
        `chDroneRing_${side}`,
        { diameter: 0.44, thickness: 0.048, tessellation: 16 },
        scene
      );
      shroud.position.set(side * 0.53, 0.07, 0);
      shroud.material = slateMat;
      shroud.parent = this.drone;

      const blade = MeshBuilder.CreateBox(
        `chDroneBlade_${side}`,
        { width: 0.38, height: 0.018, depth: 0.065 },
        scene
      );
      blade.position.set(side * 0.53, 0.09, 0);
      blade.material = goldMat;
      blade.parent = this.drone;
      return blade;
    };

    this.rotorL = buildRotorPod(-1);
    this.rotorR = buildRotorPod(1);

    // Underslung Gimbaled Camera Eye
    const camHousing = MeshBuilder.CreateSphere(
      'chDroneCam',
      { diameter: 0.22, segments: 12 },
      scene
    );
    camHousing.position.set(0, -0.14, 0.12);
    camHousing.material = darkArmorMat;
    camHousing.parent = this.drone;

    const camLens = MeshBuilder.CreateCylinder(
      'chDroneLens',
      { diameter: 0.135, height: 0.08, tessellation: 12 },
      scene
    );
    camLens.rotation.x = Math.PI / 2;
    camLens.position.set(0, -0.14, 0.22);
    camLens.material = redGlow;
    camLens.parent = this.drone;

    // Smooth translucent searchlight cone
    this.searchlight = MeshBuilder.CreateCylinder(
      'chDroneLight',
      { diameterTop: 0.12, diameterBottom: 1.15, height: 2.25, tessellation: 16 },
      scene
    );
    this.searchlight.position.set(0, -0.96, 0.86);
    this.searchlight.rotation.x = -0.68;
    this.searchlight.material = mats.createGlow('#fef08a', 0.14);
    this.searchlight.parent = this.drone;
  }

  resetIntro(): void {
    this.zOffset = -2.2;
    this.targetOffset = -2.2;
  }

  setChaseClose(): void {
    this.targetOffset = -2.0;
  }

  setRetreat(): void {
    this.targetOffset = -9.0;
  }

  setCaught(): void {
    this.targetOffset = -1.15;
  }

  update(
    dt: number,
    speed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    hideForJetpack: boolean
  ): void {
    const effectiveSpeed = Math.max(speed, 4.5);
    this.phase += dt * (effectiveSpeed * 0.78);
    this.zOffset += (this.targetOffset - this.zOffset) * Math.min(1, dt * 3.2);

    this.root.position.x += (playerX - this.root.position.x) * Math.min(1, dt * 6.5);
    this.root.position.y = playerY * 0.25;
    this.root.position.z = playerZ + this.zOffset;

    const isIdle = speed <= 0.01;
    const sSin = isIdle ? Math.sin(this.phase * 0.3) * 0.08 : Math.sin(this.phase);
    const sCos = isIdle ? Math.cos(this.phase * 0.3) * 0.1 : Math.cos(this.phase);
    const bounce = isIdle ? Math.sin(this.phase * 0.3) * 0.02 : Math.abs(sCos) * 0.12;

    // Heavy, energetic pursuit sprint with full knee & elbow articulation
    this.botPelvis.position.y = 0.74 + bounce;
    this.botPelvis.rotation.set(isIdle ? 0.05 : 0.2, sSin * 0.12, sSin * 0.06);
    this.botChest.rotation.set(isIdle ? 0.02 : 0.08, -sSin * 0.16, 0);
    this.botHead.rotation.set(isIdle ? 0 : -0.14, isIdle ? Math.sin(this.phase * 0.22) * 0.2 : sSin * 0.08, 0);

    this.leftHip.rotation.x = isIdle ? -0.08 : -sSin * 0.92;
    this.rightHip.rotation.x = isIdle ? 0.06 : sSin * 0.92;
    this.leftKnee.rotation.x = isIdle ? 0.12 : Math.max(0.12, 0.8 + sCos * 0.75);
    this.rightKnee.rotation.x = isIdle ? 0.08 : Math.max(0.12, 0.8 - sCos * 0.75);

    this.leftShoulder.rotation.set(isIdle ? 0.12 : sSin * 0.9, 0, -0.18);
    this.leftElbow.rotation.x = isIdle ? -0.45 : -1.25 - Math.max(0, -sSin) * 0.3;
    this.rightShoulder.rotation.set(isIdle ? -0.25 : -sSin * 0.9 - 0.2, 0, 0.18);
    this.rightElbow.rotation.x = isIdle ? -0.85 : -1.35 - Math.max(0, sSin) * 0.25;

    // Drone hover, tilt, spinning twin rotors & sweeping searchlight
    this.drone.position.y = 2.12 + Math.sin(this.phase * 0.55) * 0.18;
    this.drone.rotation.z = Math.sin(this.phase * 0.35) * 0.12;
    this.drone.rotation.x = isIdle ? 0.06 : 0.18;
    this.rotorL.rotation.y += dt * 34;
    this.rotorR.rotation.y -= dt * 34;
    this.searchlight.rotation.z = Math.sin(this.phase * 0.4) * 0.18;

    // Alternating police strobe light bar
    const flash = Math.floor(this.phase * 2.8) % 2 === 0;
    this.sirenBlue.isVisible = flash;
    this.sirenRed.isVisible = !flash;

    this.root.setEnabled(!hideForJetpack && this.zOffset > -8.2);
  }
}

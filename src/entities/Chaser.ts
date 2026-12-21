import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { MaterialLibrary, applyToonOutline } from '../render/Materials';

export class ChaserEntity {
  public root: TransformNode;
  private botHips: TransformNode;
  private leftArm: TransformNode;
  private rightArm: TransformNode;
  private leftLeg: TransformNode;
  private rightLeg: TransformNode;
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
    const darkArmorMat = mats.getToon('#1e293b', 0.1);
    const slateMat = mats.getToon('#475569', 0.14);
    const trimMat = mats.getToon('#e2e8f0', 0.18);
    const goldMat = mats.getToon('#facc15', 0.28);
    const visorMat = mats.createGlow('#ef4444');
    const blueGlow = mats.createGlow('#38bdf8');
    const redGlow = mats.createGlow('#ef4444');

    // =========================================
    // 1. PATROL SECURITY BOT
    // =========================================
    this.botHips = new TransformNode('chBotHips', scene);
    this.botHips.position.y = 0.72;
    this.botHips.parent = this.root;

    // Pelvis & Utility Belt
    const pelvis = MeshBuilder.CreateCylinder(
      'chPelvis',
      { diameterTop: 0.56, diameterBottom: 0.48, height: 0.24, tessellation: 12 },
      scene
    );
    pelvis.scaling.set(1, 1, 0.76);
    pelvis.material = darkArmorMat;
    pelvis.parent = this.botHips;

    const belt = MeshBuilder.CreateTorus(
      'chBelt',
      { diameter: 0.56, thickness: 0.075, tessellation: 14 },
      scene
    );
    belt.scaling.set(1, 1, 0.8);
    belt.position.y = 0.08;
    belt.material = goldMat;
    belt.parent = this.botHips;

    // Bulky Tactical Torso Armor
    const torso = MeshBuilder.CreateCylinder(
      'chTorso',
      { diameterTop: 0.78, diameterBottom: 0.56, height: 0.62, tessellation: 14 },
      scene
    );
    torso.scaling.set(1, 1, 0.74);
    torso.position.y = 0.4;
    torso.material = armorMat;
    torso.parent = this.botHips;
    applyToonOutline(torso, 0.025);

    // Chest armor plate + high-vis stripe + Gold Security Badge
    const chestPlate = MeshBuilder.CreateSphere(
      'chChestPlate',
      { diameterX: 0.62, diameterY: 0.36, diameterZ: 0.22, segments: 12 },
      scene
    );
    chestPlate.position.set(0, 0.46, 0.21);
    chestPlate.material = slateMat;
    chestPlate.parent = this.botHips;

    const badge = MeshBuilder.CreateCylinder(
      'chBadge',
      { diameter: 0.16, height: 0.04, tessellation: 6 },
      scene
    );
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0.14, 0.5, 0.31);
    badge.material = goldMat;
    badge.parent = this.botHips;

    // Rounded Shoulder Pauldrons
    for (const side of [-1, 1]) {
      const pauldron = MeshBuilder.CreateSphere(
        `chPauldron_${side}`,
        { diameter: 0.28, segments: 10 },
        scene
      );
      pauldron.position.set(side * 0.43, 0.62, 0);
      pauldron.material = armorMat;
      pauldron.parent = this.botHips;
      applyToonOutline(pauldron, 0.02);
    }

    // Rounded Patrol Helmet + Cyber Visor + Flashing Police Light Bar
    const helmet = MeshBuilder.CreateSphere(
      'chHelmet',
      { diameterX: 0.52, diameterY: 0.48, diameterZ: 0.5, segments: 14 },
      scene
    );
    helmet.position.set(0, 0.92, 0);
    helmet.material = armorMat;
    helmet.parent = this.botHips;
    applyToonOutline(helmet, 0.022);

    const helmetBrim = MeshBuilder.CreateCylinder(
      'chHelmetBrim',
      { diameter: 0.42, height: 0.045, tessellation: 12 },
      scene
    );
    helmetBrim.position.set(0, 1.03, 0.18);
    helmetBrim.rotation.x = 0.15;
    helmetBrim.material = darkArmorMat;
    helmetBrim.parent = this.botHips;

    const visor = MeshBuilder.CreateCylinder(
      'chVisor',
      { diameter: 0.51, height: 0.14, tessellation: 14, arc: 0.46, sideOrientation: Mesh.DOUBLESIDE },
      scene
    );
    visor.rotation.y = -0.04 * Math.PI;
    visor.position.set(0, 0.92, 0.02);
    visor.material = visorMat;
    visor.parent = this.botHips;

    // Police Light Bar on top of helmet
    const barBase = MeshBuilder.CreateBox(
      'chSirenBar',
      { width: 0.46, height: 0.06, depth: 0.14 },
      scene
    );
    barBase.position.set(0, 1.18, 0);
    barBase.material = darkArmorMat;
    barBase.parent = this.botHips;

    this.sirenBlue = MeshBuilder.CreateCapsule(
      'chSirenB',
      { height: 0.16, radius: 0.065, tessellation: 10 },
      scene
    );
    this.sirenBlue.rotation.z = Math.PI / 2;
    this.sirenBlue.position.set(-0.14, 1.24, 0);
    this.sirenBlue.material = blueGlow;
    this.sirenBlue.parent = this.botHips;

    this.sirenRed = MeshBuilder.CreateCapsule(
      'chSirenR',
      { height: 0.16, radius: 0.065, tessellation: 10 },
      scene
    );
    this.sirenRed.rotation.z = Math.PI / 2;
    this.sirenRed.position.set(0.14, 1.24, 0);
    this.sirenRed.material = redGlow;
    this.sirenRed.parent = this.botHips;
    this.sirenRed.isVisible = false;

    // Articulated Arms (right arm holds glowing electric baton)
    const buildArm = (side: -1 | 1): TransformNode => {
      const arm = new TransformNode(`chArm_${side}`, scene);
      arm.position.set(side * 0.46, 0.56, 0);
      arm.parent = this.botHips;

      const limb = MeshBuilder.CreateCapsule(
        `chArmM_${side}`,
        { height: 0.52, radius: 0.095, tessellation: 10 },
        scene
      );
      limb.position.y = -0.22;
      limb.material = slateMat;
      limb.parent = arm;
      applyToonOutline(limb, 0.018);

      const glove = MeshBuilder.CreateSphere(`chGlove_${side}`, { diameter: 0.17, segments: 8 }, scene);
      glove.position.y = -0.47;
      glove.material = darkArmorMat;
      glove.parent = arm;

      if (side > 0) {
        // Electric Patrol Baton
        const handle = MeshBuilder.CreateCylinder(
          'chBatonHandle',
          { diameter: 0.06, height: 0.2, tessellation: 8 },
          scene
        );
        handle.rotation.x = Math.PI / 2;
        handle.position.set(0, -0.47, 0.08);
        handle.material = darkArmorMat;
        handle.parent = arm;

        const rod = MeshBuilder.CreateCylinder(
          'chBatonRod',
          { diameter: 0.065, height: 0.42, tessellation: 8 },
          scene
        );
        rod.rotation.x = Math.PI / 2;
        rod.position.set(0, -0.47, 0.36);
        rod.material = blueGlow;
        rod.parent = arm;
      }

      return arm;
    };

    this.leftArm = buildArm(-1);
    this.rightArm = buildArm(1);

    // Articulated Armored Legs + Chunky Patrol Boots
    const buildLeg = (side: -1 | 1): TransformNode => {
      const leg = new TransformNode(`chLeg_${side}`, scene);
      leg.position.set(side * 0.19, -0.04, 0);
      leg.parent = this.botHips;

      const limb = MeshBuilder.CreateCapsule(
        `chLegM_${side}`,
        { height: 0.56, radius: 0.115, tessellation: 10 },
        scene
      );
      limb.position.y = -0.28;
      limb.material = darkArmorMat;
      limb.parent = leg;
      applyToonOutline(limb, 0.018);

      const kneePad = MeshBuilder.CreateSphere(
        `chKnee_${side}`,
        { diameter: 0.16, segments: 8 },
        scene
      );
      kneePad.position.set(0, -0.28, 0.09);
      kneePad.material = slateMat;
      kneePad.parent = leg;

      const boot = MeshBuilder.CreateCapsule(
        `chBoot_${side}`,
        { height: 0.34, radius: 0.11, tessellation: 10 },
        scene
      );
      boot.rotation.x = Math.PI / 2;
      boot.scaling.set(1.05, 1, 0.65);
      boot.position.set(0, -0.6, 0.06);
      boot.material = armorMat;
      boot.parent = leg;

      return leg;
    };

    this.leftLeg = buildLeg(-1);
    this.rightLeg = buildLeg(1);

    // =========================================
    // 2. SLEEK TWIN-ROTOR HOVERING SECURITY DRONE
    // =========================================
    this.drone = new TransformNode('chDrone', scene);
    this.drone.position.set(1.05, 2.08, 0.35);
    this.drone.parent = this.root;

    // Aerodynamic fuselage
    const fuselage = MeshBuilder.CreateSphere(
      'chDroneBody',
      { diameterX: 0.56, diameterY: 0.28, diameterZ: 0.64, segments: 12 },
      scene
    );
    fuselage.material = trimMat;
    fuselage.parent = this.drone;
    applyToonOutline(fuselage, 0.02);

    const dorsalCap = MeshBuilder.CreateSphere(
      'chDroneCap',
      { diameterX: 0.42, diameterY: 0.16, diameterZ: 0.48, segments: 10 },
      scene
    );
    dorsalCap.position.y = 0.08;
    dorsalCap.material = armorMat;
    dorsalCap.parent = this.drone;

    const statusStrip = MeshBuilder.CreateBox(
      'chDroneStrip',
      { width: 0.44, height: 0.045, depth: 0.1 },
      scene
    );
    statusStrip.position.set(0, 0.02, 0.28);
    statusStrip.material = blueGlow;
    statusStrip.parent = this.drone;

    // Twin Outrigger Arms + Ducted Rotor Rings + Spinning Blades
    const buildRotorPod = (side: -1 | 1): Mesh => {
      const arm = MeshBuilder.CreateBox(
        `chDroneArm_${side}`,
        { width: 0.36, height: 0.06, depth: 0.1 },
        scene
      );
      arm.position.set(side * 0.36, 0.04, 0);
      arm.material = darkArmorMat;
      arm.parent = this.drone;

      const shroud = MeshBuilder.CreateTorus(
        `chDroneRing_${side}`,
        { diameter: 0.44, thickness: 0.05, tessellation: 14 },
        scene
      );
      shroud.position.set(side * 0.52, 0.07, 0);
      shroud.material = slateMat;
      shroud.parent = this.drone;

      const blade = MeshBuilder.CreateBox(
        `chDroneBlade_${side}`,
        { width: 0.38, height: 0.02, depth: 0.07 },
        scene
      );
      blade.position.set(side * 0.52, 0.09, 0);
      blade.material = mats.getToon('#facc15', 0.3);
      blade.parent = this.drone;
      return blade;
    };

    this.rotorL = buildRotorPod(-1);
    this.rotorR = buildRotorPod(1);

    // Underslung Gimbaled Camera Lens
    const camHousing = MeshBuilder.CreateSphere(
      'chDroneCam',
      { diameter: 0.22, segments: 10 },
      scene
    );
    camHousing.position.set(0, -0.14, 0.12);
    camHousing.material = darkArmorMat;
    camHousing.parent = this.drone;

    const camLens = MeshBuilder.CreateCylinder(
      'chDroneLens',
      { diameter: 0.13, height: 0.08, tessellation: 10 },
      scene
    );
    camLens.rotation.x = Math.PI / 2;
    camLens.position.set(0, -0.14, 0.22);
    camLens.material = redGlow;
    camLens.parent = this.drone;

    // Subtle Translucent Searchlight Cone
    this.searchlight = MeshBuilder.CreateCylinder(
      'chDroneLight',
      { diameterTop: 0.12, diameterBottom: 1.15, height: 2.2, tessellation: 12 },
      scene
    );
    this.searchlight.position.set(0, -0.95, 0.85);
    this.searchlight.rotation.x = -0.68;
    this.searchlight.material = mats.createGlow('#fef08a', 0.16);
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
    const swing = isIdle ? Math.sin(this.phase * 0.3) * 0.08 : Math.sin(this.phase);
    const bounce = isIdle ? Math.sin(this.phase * 0.3) * 0.02 : Math.abs(Math.cos(this.phase)) * 0.11;

    this.botHips.position.y = 0.72 + bounce;
    this.botHips.rotation.x = isIdle ? 0.04 : 0.16;
    this.botHips.rotation.y = swing * 0.12;

    this.leftLeg.rotation.x = -swing * 0.85;
    this.rightLeg.rotation.x = swing * 0.85;
    this.leftArm.rotation.x = swing * 0.85;
    this.rightArm.rotation.x = -swing * 0.85 - (isIdle ? 0.25 : 0.35);

    // Drone hover, tilt, spinning twin rotors & sweeping searchlight
    this.drone.position.y = 2.08 + Math.sin(this.phase * 0.55) * 0.18;
    this.drone.rotation.z = Math.sin(this.phase * 0.35) * 0.12;
    this.drone.rotation.x = isIdle ? 0.06 : 0.18;
    this.rotorL.rotation.y += dt * 32;
    this.rotorR.rotation.y -= dt * 32;
    this.searchlight.rotation.z = Math.sin(this.phase * 0.4) * 0.18;

    // Alternating police strobe light bar
    const flash = Math.floor(this.phase * 2.8) % 2 === 0;
    this.sirenBlue.isVisible = flash;
    this.sirenRed.isVisible = !flash;

    this.root.setEnabled(!hideForJetpack && this.zOffset > -8.2);
  }
}

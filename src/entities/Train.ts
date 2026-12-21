import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { CONFIG } from '../core/Config';
import { MaterialLibrary, applyToonOutline } from '../render/Materials';

export interface TrainEntity {
  root: TransformNode;
  body: Mesh;
  ramp: Mesh | null;
  beam: Mesh | null;
  lane: number;
  x: number;
  z: number;
  length: number;
  hasRamp: boolean;
  moving: boolean;
  speed: number;
  disabled: boolean;
  warned: boolean;
}

/** Build a custom climbable wedge ramp facing -Z (player approaches from -Z moving +Z) */
function createRampMesh(
  name: string,
  width: number,
  height: number,
  length: number,
  scene: Scene
): Mesh {
  const hw = width * 0.47;
  // Local coordinates: z=0 is bottom entry (-Z side), z=length is top meeting train front
  const positions = [
    // Bottom face (0..3)
    -hw, 0, 0,
    hw, 0, 0,
    hw, 0, length,
    -hw, 0, length,
    // Top-back edge (4..5)
    -hw, height, length,
    hw, height, length,
  ];
  const indices = [
    // Sloped deck (facing up and -Z)
    0, 4, 5,
    0, 5, 1,
    // Back vertical face (+Z)
    3, 2, 5,
    3, 5, 4,
    // Left triangle (-X)
    0, 3, 4,
    // Right triangle (+X)
    1, 5, 2,
  ];
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);

  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.applyToMesh(mesh);
  return mesh;
}

export class TrainFactory {
  private scene: Scene;
  private mats: MaterialLibrary;
  private shadowGen: ShadowGenerator | null;
  private counter = 0;

  constructor(scene: Scene, mats: MaterialLibrary, shadowGen: ShadowGenerator | null) {
    this.scene = scene;
    this.mats = mats;
    this.shadowGen = shadowGen;
  }

  create(hasRamp: boolean, moving: boolean): TrainEntity {
    const id = this.counter++;
    const root = new TransformNode(`train_${id}`, this.scene);

    const w = CONFIG.TRAIN_WIDTH;
    const h = CONFIG.TRAIN_HEIGHT;
    const len = CONFIG.TRAIN_LENGTH;
    const halfLen = len / 2;

    const darkSteel = this.mats.getToon('#1e293b', 0.1);
    const midSteel = this.mats.getToon('#475569', 0.12);
    const chromeMat = this.mats.getToon('#e2e8f0', 0.18);
    const roofMat = this.mats.getToon('#cbd5e1', 0.12);
    const roofTrimMat = this.mats.getToon('#94a3b8', 0.12);
    const glassMat = this.mats.getToon('#0f172a', 0.06);
    const glassGlareMat = this.mats.getToon('#38bdf8', 0.34);
    const hazardYellow = this.mats.getToon('#facc15', 0.22);
    const tailRedMat = this.mats.createGlow('#ef4444');
    const headLightMat = moving
      ? this.mats.createGlow('#fef08a')
      : this.mats.getToon('#fde047', 0.35);

    // =========================================
    // 1. MAIN SUBWAY CAR BODY (Graffiti/Windows Livery)
    // =========================================
    const chassisY = 0.44;
    const bodyH = h - chassisY - 0.34;
    const body = MeshBuilder.CreateBox(
      `trainBody_${id}`,
      { width: w, height: bodyH, depth: len },
      this.scene
    );
    body.position.y = chassisY + bodyH / 2;
    body.material = this.mats.trainMaterials[id % this.mats.trainMaterials.length];
    body.parent = root;
    applyToonOutline(body, 0.03);
    this.shadowGen?.addShadowCaster(body);

    // Lower chassis frame skirt + side rubbing rails
    const chassis = MeshBuilder.CreateBox(
      `trainChassis_${id}`,
      { width: w + 0.06, height: 0.24, depth: len + 0.08 },
      this.scene
    );
    chassis.position.y = chassisY - 0.06;
    chassis.material = darkSteel;
    chassis.parent = root;

    // Detailed side sliding door seams & recessed upper window trim strips
    for (const side of [-1, 1]) {
      const sideX = side * (w / 2 + 0.015);
      // Upper chrome rain gutter along roofline
      const gutter = MeshBuilder.CreateBox(
        `trainGutter_${id}_${side}`,
        { width: 0.05, height: 0.07, depth: len + 0.04 },
        this.scene
      );
      gutter.position.set(sideX, h - 0.35, 0);
      gutter.material = chromeMat;
      gutter.parent = root;

      // Sliding door vertical seams (2 pairs of doors per car side)
      for (const dz of [-len * 0.22, len * 0.22]) {
        const doorFrame = MeshBuilder.CreateBox(
          `trainDoorF_${id}_${side}_${dz}`,
          { width: 0.03, height: bodyH * 0.92, depth: 1.5 },
          this.scene
        );
        doorFrame.position.set(sideX, chassisY + bodyH / 2, dz);
        doorFrame.material = darkSteel;
        doorFrame.parent = root;

        const doorSeam = MeshBuilder.CreateBox(
          `trainDoorS_${id}_${side}_${dz}`,
          { width: 0.045, height: bodyH * 0.9, depth: 0.05 },
          this.scene
        );
        doorSeam.position.set(sideX, chassisY + bodyH / 2, dz);
        doorSeam.material = chromeMat;
        doorSeam.parent = root;
      }
    }

    // =========================================
    // 2. SMOOTHLY ROUNDED / BEVELED ROOFLINE + SCULPTED AC PODS
    // =========================================
    // Lower beveled roof crown
    const roofLower = MeshBuilder.CreateBox(
      `trainRoofL_${id}`,
      { width: w - 0.22, height: 0.2, depth: len - 0.02 },
      this.scene
    );
    roofLower.position.y = h - 0.24;
    roofLower.material = roofTrimMat;
    roofLower.parent = root;

    // Upper smooth roof deck (top aligns cleanly at CONFIG.TRAIN_HEIGHT = 3.3)
    const roofUpper = MeshBuilder.CreateBox(
      `trainRoofU_${id}`,
      { width: w - 0.46, height: 0.16, depth: len - 0.06 },
      this.scene
    );
    roofUpper.position.y = h - 0.08;
    roofUpper.material = roofMat;
    roofUpper.parent = root;

    // Smooth rounded side eaves along left & right edges
    for (const side of [-1, 1]) {
      const eave = MeshBuilder.CreateCylinder(
        `trainEave_${id}_${side}`,
        { diameter: 0.36, height: len - 0.02, tessellation: 14 },
        this.scene
      );
      eave.rotation.x = Math.PI / 2;
      eave.position.set(side * (w / 2 - 0.18), h - 0.22, 0);
      eave.material = roofMat;
      eave.parent = root;
    }

    // Front & rear rounded roof brow caps
    for (const endDir of [-1, 1] as const) {
      const brow = MeshBuilder.CreateCylinder(
        `trainBrow_${id}_${endDir}`,
        { diameter: 0.32, height: w - 0.26, tessellation: 12 },
        this.scene
      );
      brow.rotation.z = Math.PI / 2;
      brow.position.set(0, h - 0.2, endDir * (halfLen - 0.06));
      brow.material = roofTrimMat;
      brow.parent = root;
    }

    // Low-profile sculpted rooftop AC pods & louver vents (flush enough for smooth roof running)
    for (const az of [-len * 0.25, len * 0.25]) {
      const acPod = MeshBuilder.CreateCapsule(
        `trainAC_${id}_${az}`,
        { height: 2.4, radius: 0.56, tessellation: 12 },
        this.scene
      );
      acPod.rotation.x = Math.PI / 2;
      acPod.scaling.set(1.0, 1.0, 0.18);
      acPod.position.set(0, h + 0.02, az);
      acPod.material = midSteel;
      acPod.parent = root;

      const vent = MeshBuilder.CreateBox(
        `trainVent_${id}_${az}`,
        { width: w * 0.42, height: 0.03, depth: 1.7 },
        this.scene
      );
      vent.position.set(0, h + 0.095, az);
      vent.material = darkSteel;
      vent.parent = root;
    }

    // =========================================
    // 3. FRONT CAB (-Z, facing player) & REAR CAB (+Z)
    // =========================================
    for (const endDir of [-1, 1] as const) {
      const faceZ = endDir * (halfLen + 0.02);
      const isFront = endDir === -1;

      // Sculpted cab fascia frame surround
      const frame = MeshBuilder.CreateBox(
        `trainWFrame_${id}_${endDir}`,
        { width: w * 0.84, height: 1.02, depth: 0.09 },
        this.scene
      );
      frame.position.set(0, 2.24, faceZ);
      frame.material = darkSteel;
      frame.parent = root;

      // Recessed dark windshield glass
      const windshield = MeshBuilder.CreateBox(
        `trainWind_${id}_${endDir}`,
        { width: w * 0.76, height: 0.86, depth: 0.06 },
        this.scene
      );
      windshield.position.set(0, 2.24, faceZ + endDir * 0.025);
      windshield.material = glassMat;
      windshield.parent = root;

      // Center windshield mullion divider
      const mullion = MeshBuilder.CreateBox(
        `trainMull_${id}_${endDir}`,
        { width: 0.08, height: 0.9, depth: 0.09 },
        this.scene
      );
      mullion.position.set(0, 2.24, faceZ + endDir * 0.03);
      mullion.material = darkSteel;
      mullion.parent = root;

      // Glossy angled sky reflection glare streaks on windshield
      const glare1 = MeshBuilder.CreateBox(
        `trainGlare1_${id}_${endDir}`,
        { width: 0.15, height: 0.72, depth: 0.02 },
        this.scene
      );
      glare1.position.set(-0.44, 2.26, faceZ + endDir * 0.062);
      glare1.rotation.z = -0.28;
      glare1.material = glassGlareMat;
      glare1.parent = root;

      const glare2 = MeshBuilder.CreateBox(
        `trainGlare2_${id}_${endDir}`,
        { width: 0.07, height: 0.62, depth: 0.02 },
        this.scene
      );
      glare2.position.set(-0.22, 2.26, faceZ + endDir * 0.062);
      glare2.rotation.z = -0.28;
      glare2.material = chromeMat;
      glare2.parent = root;

      // Windshield wipers (front cab)
      if (isFront) {
        for (const wx of [-0.36, 0.36]) {
          const wiper = MeshBuilder.CreateBox(
            `trainWiper_${id}_${wx}`,
            { width: 0.035, height: 0.44, depth: 0.03 },
            this.scene
          );
          wiper.position.set(wx, 2.04, faceZ - 0.068);
          wiper.rotation.z = 0.28;
          wiper.material = darkSteel;
          wiper.parent = root;
        }
      }

      // Overhead Destination LED Sign
      const ledBox = MeshBuilder.CreateBox(
        `trainLedBox_${id}_${endDir}`,
        { width: w * 0.58, height: 0.2, depth: 0.08 },
        this.scene
      );
      ledBox.position.set(0, 2.86, faceZ);
      ledBox.material = darkSteel;
      ledBox.parent = root;

      const ledGlow = MeshBuilder.CreateBox(
        `trainLed_${id}_${endDir}`,
        { width: w * 0.48, height: 0.09, depth: 0.05 },
        this.scene
      );
      ledGlow.position.set(0, 2.86, faceZ + endDir * 0.032);
      ledGlow.material =
        moving && isFront
          ? this.mats.createGlow('#f97316')
          : this.mats.createGlow('#38bdf8');
      ledGlow.parent = root;

      // Twin Recessed Chrome-Bezel Headlights / Tail Lights
      for (const side of [-1, 1]) {
        const bezel = MeshBuilder.CreateCylinder(
          `trainLightBezel_${id}_${endDir}_${side}`,
          { diameter: 0.36, height: 0.1, tessellation: 14 },
          this.scene
        );
        bezel.rotation.x = Math.PI / 2;
        bezel.position.set(side * 0.62, 1.08, faceZ + endDir * 0.02);
        bezel.material = chromeMat;
        bezel.parent = root;

        const lens = MeshBuilder.CreateCylinder(
          `trainLight_${id}_${endDir}_${side}`,
          { diameter: 0.25, height: 0.06, tessellation: 14 },
          this.scene
        );
        lens.rotation.x = Math.PI / 2;
        lens.position.set(side * 0.62, 1.08, faceZ + endDir * 0.056);
        lens.material = isFront ? headLightMat : tailRedMat;
        lens.parent = root;

        const marker = MeshBuilder.CreateBox(
          `trainMarker_${id}_${endDir}_${side}`,
          { width: 0.15, height: 0.1, depth: 0.06 },
          this.scene
        );
        marker.position.set(side * 0.88, 1.38, faceZ + endDir * 0.02);
        marker.material = tailRedMat;
        marker.parent = root;
      }

      // Heavy Chrome-Trimmed Bumper Beam + Hazard Accent + Coupler + Cowcatcher
      const bumper = MeshBuilder.CreateBox(
        `trainBumper_${id}_${endDir}`,
        { width: w + 0.1, height: 0.26, depth: 0.24 },
        this.scene
      );
      bumper.position.set(0, 0.52, faceZ + endDir * 0.09);
      bumper.material = darkSteel;
      bumper.parent = root;

      const bumperChrome = MeshBuilder.CreateBox(
        `trainBChrome_${id}_${endDir}`,
        { width: w + 0.04, height: 0.07, depth: 0.05 },
        this.scene
      );
      bumperChrome.position.set(0, 0.61, faceZ + endDir * 0.2);
      bumperChrome.material = chromeMat;
      bumperChrome.parent = root;

      const bumperStripe = MeshBuilder.CreateBox(
        `trainBStripe_${id}_${endDir}`,
        { width: w * 0.86, height: 0.085, depth: 0.04 },
        this.scene
      );
      bumperStripe.position.set(0, 0.5, faceZ + endDir * 0.205);
      bumperStripe.material = hazardYellow;
      bumperStripe.parent = root;

      // Central Coupler Knuckle
      const coupler = MeshBuilder.CreateCylinder(
        `trainCoupler_${id}_${endDir}`,
        { diameter: 0.25, height: 0.36, tessellation: 12 },
        this.scene
      );
      coupler.rotation.x = Math.PI / 2;
      coupler.position.set(0, 0.52, faceZ + endDir * 0.25);
      coupler.material = chromeMat;
      coupler.parent = root;

      // Lower Cowcatcher Skirt
      const cowcatcher = MeshBuilder.CreateBox(
        `trainCow_${id}_${endDir}`,
        { width: w * 0.88, height: 0.26, depth: 0.15 },
        this.scene
      );
      cowcatcher.position.set(0, 0.24, faceZ + endDir * 0.07);
      cowcatcher.rotation.x = endDir * 0.28;
      cowcatcher.material = darkSteel;
      cowcatcher.parent = root;
    }

    // =========================================
    // 4. CHUNKY UNDERCARRIAGE BOGIES & STEEL WHEELS
    // =========================================
    for (const bz of [-len * 0.32, len * 0.32]) {
      const bogie = MeshBuilder.CreateBox(
        `trainBogie_${id}_${bz}`,
        { width: w * 0.86, height: 0.24, depth: 2.4 },
        this.scene
      );
      bogie.position.set(0, 0.25, bz);
      bogie.material = darkSteel;
      bogie.parent = root;

      for (const wz of [-0.74, 0.74]) {
        for (const side of [-1, 1]) {
          const wheel = MeshBuilder.CreateCylinder(
            `trainWheel_${id}_${bz}_${wz}_${side}`,
            { diameter: 0.46, height: 0.15, tessellation: 14 },
            this.scene
          );
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(side * 0.72, 0.23, bz + wz);
          wheel.material = midSteel;
          wheel.parent = root;

          const hub = MeshBuilder.CreateCylinder(
            `trainHub_${id}_${bz}_${wz}_${side}`,
            { diameter: 0.2, height: 0.18, tessellation: 10 },
            this.scene
          );
          hub.rotation.z = Math.PI / 2;
          hub.position.set(side * 0.72, 0.23, bz + wz);
          hub.material = chromeMat;
          hub.parent = root;
        }
      }
    }

    // =========================================
    // 5. ONCOMING TRAIN HEADLIGHT CONES & ROOF WARNING BEACON
    // =========================================
    let beam: Mesh | null = null;
    if (moving) {
      const beamMat = this.mats.createGlow('#fef08a', 0.2);
      beam = MeshBuilder.CreateCylinder(
        `beam_${id}`,
        { diameterTop: 0.24, diameterBottom: 2.6, height: 5.2, tessellation: 14 },
        this.scene
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.set(0, 1.05, -halfLen - 2.65);
      beam.material = beamMat;
      beam.parent = root;

      const beaconBase = MeshBuilder.CreateCylinder(
        `beaconBase_${id}`,
        { diameter: 0.28, height: 0.1, tessellation: 12 },
        this.scene
      );
      beaconBase.position.set(0, h + 0.05, -halfLen + 0.45);
      beaconBase.material = darkSteel;
      beaconBase.parent = root;

      const beaconDome = MeshBuilder.CreateSphere(
        `beaconDome_${id}`,
        { diameter: 0.24, segments: 12 },
        this.scene
      );
      beaconDome.position.set(0, h + 0.14, -halfLen + 0.45);
      beaconDome.material = this.mats.createGlow('#ef4444');
      beaconDome.parent = root;
    }

    // =========================================
    // 6. CLIMBABLE FRONT RAMP WITH HAZARD STRIPES & GUARDRAILS
    // =========================================
    let ramp: Mesh | null = null;
    if (hasRamp) {
      const rLen = CONFIG.RAMP_LENGTH;
      ramp = createRampMesh(`ramp_${id}`, w, h, rLen, this.scene);
      ramp.position.set(0, 0, -halfLen - rLen);
      ramp.material = midSteel;
      ramp.parent = root;
      applyToonOutline(ramp, 0.025);

      const slopeAngle = Math.atan2(h, rLen);
      const slopeDist = Math.hypot(h, rLen);

      const treads = 6;
      for (let i = 0; i < treads; i++) {
        const frac = (i + 0.5) / treads;
        const tread = MeshBuilder.CreateBox(
          `rampTread_${id}_${i}`,
          { width: w * 0.86, height: 0.05, depth: 0.42 },
          this.scene
        );
        tread.position.set(0, frac * h + 0.02, frac * rLen);
        tread.rotation.x = -slopeAngle;
        tread.material = i % 2 === 0 ? hazardYellow : darkSteel;
        tread.parent = ramp;
      }

      for (const side of [-1, 1]) {
        const rail = MeshBuilder.CreateBox(
          `rampRail_${id}_${side}`,
          { width: 0.09, height: 0.12, depth: slopeDist },
          this.scene
        );
        rail.position.set(side * (w * 0.46), h * 0.5 + 0.22, rLen * 0.5);
        rail.rotation.x = -slopeAngle;
        rail.material = hazardYellow;
        rail.parent = ramp;

        for (const pFrac of [0.18, 0.52, 0.86]) {
          const post = MeshBuilder.CreateBox(
            `rampPost_${id}_${side}_${pFrac}`,
            { width: 0.08, height: 0.28, depth: 0.08 },
            this.scene
          );
          post.position.set(side * (w * 0.46), pFrac * h + 0.12, pFrac * rLen);
          post.material = darkSteel;
          post.parent = ramp;
        }
      }
    }

    return {
      root,
      body,
      ramp,
      beam,
      lane: 1,
      x: 0,
      z: 0,
      length: len,
      hasRamp,
      moving,
      speed: 0,
      disabled: false,
      warned: false,
    };
  }
}

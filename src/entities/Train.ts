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
    const roofMat = this.mats.getToon('#cbd5e1', 0.12);
    const roofTrimMat = this.mats.getToon('#94a3b8', 0.12);
    const glassMat = this.mats.getToon('#0f172a', 0.06);
    const glassGlareMat = this.mats.getToon('#38bdf8', 0.35);
    const hazardYellow = this.mats.getToon('#facc15', 0.22);
    const tailRedMat = this.mats.createGlow('#ef4444');
    const headLightMat = moving
      ? this.mats.createGlow('#fef08a')
      : this.mats.getToon('#fde047', 0.35);

    // =========================================
    // 1. MAIN SUBWAY CAR BODY (Graffiti/Windows Material)
    // =========================================
    const chassisY = 0.42;
    const bodyH = h - chassisY - 0.26;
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

    // Lower chassis frame skirt
    const chassis = MeshBuilder.CreateBox(
      `trainChassis_${id}`,
      { width: w + 0.04, height: 0.22, depth: len + 0.06 },
      this.scene
    );
    chassis.position.y = chassisY - 0.06;
    chassis.material = darkSteel;
    chassis.parent = root;

    // =========================================
    // 2. CHAMFERED / ROUNDED ROOF + AC UNITS & VENTS
    // =========================================
    // Main upper roof deck (top aligns cleanly at CONFIG.TRAIN_HEIGHT = 3.3)
    const roofCenter = MeshBuilder.CreateBox(
      `trainRoof_${id}`,
      { width: w - 0.24, height: 0.26, depth: len - 0.04 },
      this.scene
    );
    roofCenter.position.y = h - 0.13;
    roofCenter.material = roofMat;
    roofCenter.parent = root;

    // Rounded side roof eaves along left & right edges
    for (const side of [-1, 1]) {
      const eave = MeshBuilder.CreateCylinder(
        `trainEave_${id}_${side}`,
        { diameter: 0.28, height: len - 0.04, tessellation: 10 },
        this.scene
      );
      eave.rotation.x = Math.PI / 2;
      eave.position.set(side * (w / 2 - 0.13), h - 0.14, 0);
      eave.material = roofTrimMat;
      eave.parent = root;
    }

    // Low-profile rooftop AC units & louver vents (flush enough for smooth roof running)
    for (const az of [-len * 0.24, len * 0.24]) {
      const acBox = MeshBuilder.CreateBox(
        `trainAC_${id}_${az}`,
        { width: w * 0.56, height: 0.1, depth: 2.3 },
        this.scene
      );
      acBox.position.set(0, h + 0.04, az);
      acBox.material = midSteel;
      acBox.parent = root;

      const vent = MeshBuilder.CreateBox(
        `trainVent_${id}_${az}`,
        { width: w * 0.44, height: 0.03, depth: 1.9 },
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

      // Windshield frame surround
      const frame = MeshBuilder.CreateBox(
        `trainWFrame_${id}_${endDir}`,
        { width: w * 0.82, height: 0.96, depth: 0.08 },
        this.scene
      );
      frame.position.set(0, 2.28, faceZ);
      frame.material = darkSteel;
      frame.parent = root;

      // Recessed dark windshield glass
      const windshield = MeshBuilder.CreateBox(
        `trainWind_${id}_${endDir}`,
        { width: w * 0.74, height: 0.82, depth: 0.06 },
        this.scene
      );
      windshield.position.set(0, 2.28, faceZ + endDir * 0.025);
      windshield.material = glassMat;
      windshield.parent = root;

      // Center windshield mullion divider
      const mullion = MeshBuilder.CreateBox(
        `trainMull_${id}_${endDir}`,
        { width: 0.08, height: 0.86, depth: 0.09 },
        this.scene
      );
      mullion.position.set(0, 2.28, faceZ + endDir * 0.03);
      mullion.material = darkSteel;
      mullion.parent = root;

      // Sky reflection diagonal glare streak on glass
      const glare = MeshBuilder.CreateBox(
        `trainGlare_${id}_${endDir}`,
        { width: 0.14, height: 0.68, depth: 0.02 },
        this.scene
      );
      glare.position.set(-0.42, 2.3, faceZ + endDir * 0.06);
      glare.rotation.z = -0.26;
      glare.material = glassGlareMat;
      glare.parent = root;

      // Windshield wipers (front cab)
      if (isFront) {
        for (const wx of [-0.36, 0.36]) {
          const wiper = MeshBuilder.CreateBox(
            `trainWiper_${id}_${wx}`,
            { width: 0.035, height: 0.42, depth: 0.03 },
            this.scene
          );
          wiper.position.set(wx, 2.08, faceZ - 0.065);
          wiper.rotation.z = 0.28;
          wiper.material = darkSteel;
          wiper.parent = root;
        }
      }

      // Overhead Destination LED Sign
      const ledBox = MeshBuilder.CreateBox(
        `trainLedBox_${id}_${endDir}`,
        { width: w * 0.56, height: 0.2, depth: 0.08 },
        this.scene
      );
      ledBox.position.set(0, 2.88, faceZ);
      ledBox.material = darkSteel;
      ledBox.parent = root;

      const ledGlow = MeshBuilder.CreateBox(
        `trainLed_${id}_${endDir}`,
        { width: w * 0.46, height: 0.09, depth: 0.05 },
        this.scene
      );
      ledGlow.position.set(0, 2.88, faceZ + endDir * 0.03);
      ledGlow.material = moving && isFront ? this.mats.createGlow('#f97316') : this.mats.createGlow('#38bdf8');
      ledGlow.parent = root;

      // Twin Recessed Headlights / Tail Lights
      for (const side of [-1, 1]) {
        const bezel = MeshBuilder.CreateCylinder(
          `trainLightBezel_${id}_${endDir}_${side}`,
          { diameter: 0.34, height: 0.1, tessellation: 12 },
          this.scene
        );
        bezel.rotation.x = Math.PI / 2;
        bezel.position.set(side * 0.62, 1.08, faceZ + endDir * 0.02);
        bezel.material = darkSteel;
        bezel.parent = root;

        const lens = MeshBuilder.CreateCylinder(
          `trainLight_${id}_${endDir}_${side}`,
          { diameter: 0.24, height: 0.06, tessellation: 12 },
          this.scene
        );
        lens.rotation.x = Math.PI / 2;
        lens.position.set(side * 0.62, 1.08, faceZ + endDir * 0.055);
        lens.material = isFront ? headLightMat : tailRedMat;
        lens.parent = root;

        // Corner red marker / tail light
        const marker = MeshBuilder.CreateBox(
          `trainMarker_${id}_${endDir}_${side}`,
          { width: 0.14, height: 0.1, depth: 0.06 },
          this.scene
        );
        marker.position.set(side * 0.88, 1.38, faceZ + endDir * 0.02);
        marker.material = tailRedMat;
        marker.parent = root;
      }

      // Heavy Bumper Beam + Hazard Trim + Coupler + Cowcatcher
      const bumper = MeshBuilder.CreateBox(
        `trainBumper_${id}_${endDir}`,
        { width: w + 0.08, height: 0.26, depth: 0.22 },
        this.scene
      );
      bumper.position.set(0, 0.52, faceZ + endDir * 0.08);
      bumper.material = darkSteel;
      bumper.parent = root;

      const bumperStripe = MeshBuilder.CreateBox(
        `trainBStripe_${id}_${endDir}`,
        { width: w * 0.88, height: 0.09, depth: 0.04 },
        this.scene
      );
      bumperStripe.position.set(0, 0.52, faceZ + endDir * 0.19);
      bumperStripe.material = hazardYellow;
      bumperStripe.parent = root;

      // Central Coupler Knuckle
      const coupler = MeshBuilder.CreateCylinder(
        `trainCoupler_${id}_${endDir}`,
        { diameter: 0.24, height: 0.34, tessellation: 10 },
        this.scene
      );
      coupler.rotation.x = Math.PI / 2;
      coupler.position.set(0, 0.52, faceZ + endDir * 0.24);
      coupler.material = midSteel;
      coupler.parent = root;

      // Lower Cowcatcher Skirt
      const cowcatcher = MeshBuilder.CreateBox(
        `trainCow_${id}_${endDir}`,
        { width: w * 0.86, height: 0.26, depth: 0.14 },
        this.scene
      );
      cowcatcher.position.set(0, 0.24, faceZ + endDir * 0.06);
      cowcatcher.rotation.x = endDir * 0.28;
      cowcatcher.material = darkSteel;
      cowcatcher.parent = root;
    }

    // =========================================
    // 4. UNDERCARRIAGE BOGIES & STEEL WHEELS
    // =========================================
    for (const bz of [-len * 0.32, len * 0.32]) {
      const bogie = MeshBuilder.CreateBox(
        `trainBogie_${id}_${bz}`,
        { width: w * 0.84, height: 0.22, depth: 2.3 },
        this.scene
      );
      bogie.position.set(0, 0.24, bz);
      bogie.material = darkSteel;
      bogie.parent = root;

      for (const wz of [-0.72, 0.72]) {
        for (const side of [-1, 1]) {
          const wheel = MeshBuilder.CreateCylinder(
            `trainWheel_${id}_${bz}_${wz}_${side}`,
            { diameter: 0.44, height: 0.14, tessellation: 12 },
            this.scene
          );
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(side * 0.72, 0.22, bz + wz);
          wheel.material = midSteel;
          wheel.parent = root;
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
        { diameterTop: 0.24, diameterBottom: 2.6, height: 5.2, tessellation: 12 },
        this.scene
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.set(0, 1.05, -halfLen - 2.65);
      beam.material = beamMat;
      beam.parent = root;

      // Glowing roof warning beacon at front top
      const beaconBase = MeshBuilder.CreateCylinder(
        `beaconBase_${id}`,
        { diameter: 0.28, height: 0.1, tessellation: 10 },
        this.scene
      );
      beaconBase.position.set(0, h + 0.05, -halfLen + 0.45);
      beaconBase.material = darkSteel;
      beaconBase.parent = root;

      const beaconDome = MeshBuilder.CreateSphere(
        `beaconDome_${id}`,
        { diameter: 0.24, segments: 10 },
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

      // High-visibility yellow/dark hazard tread strips stepping up the ramp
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

      // Left & right yellow safety guardrails along ramp edges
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

        // Vertical guardrail posts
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

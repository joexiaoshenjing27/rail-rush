import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { MaterialLibrary, applyToonOutline } from '../render/Materials';
import { ObjectPool } from '../world/Pool';

export type PowerupPickupType =
  | 'magnet'
  | 'jetpack'
  | 'sneakers'
  | 'multiplier'
  | 'mystery'
  | 'hoverboard'
  | 'key'
  | 'attack_box'
  | 'rescue_beacon';

export interface CoinEntity {
  mesh: InstancedMesh;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export interface PowerupEntity {
  root: TransformNode;
  type: PowerupPickupType;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export class PickupFactory {
  private scene: Scene;
  private mats: MaterialLibrary;
  private coinMaster: Mesh;
  private coinPool: ObjectPool<InstancedMesh>;
  private burstSystem: ParticleSystem;
  private counter = 0;

  constructor(scene: Scene, mats: MaterialLibrary) {
    this.scene = scene;
    this.mats = mats;

    // Detailed embossed gold coin merged into a single master mesh for fast pooled instancing
    this.coinMaster = this._createCoinMaster();

    this.coinPool = new ObjectPool<InstancedMesh>(
      () => this.coinMaster.createInstance(`coin_${this.counter++}`),
      (m) => {
        m.setEnabled(true);
      },
      (m) => {
        m.setEnabled(false);
      }
    );

    this.burstSystem = this._createBurstParticles();
  }

  private _createCoinMaster(): Mesh {
    const parts: Mesh[] = [];

    // Main thick coin disc (standing upright facing +/-Z)
    const disc = MeshBuilder.CreateCylinder(
      'coinDisc',
      { diameter: 0.78, height: 0.14, tessellation: 18 },
      this.scene
    );
    disc.rotation.x = Math.PI / 2;
    parts.push(disc);

    // Embossed raised rim torus around outer edge
    const rim = MeshBuilder.CreateTorus(
      'coinRim',
      { diameter: 0.78, thickness: 0.12, tessellation: 18 },
      this.scene
    );
    rim.rotation.x = Math.PI / 2;
    parts.push(rim);

    // Embossed inner star/bolt diamond badge on both faces
    for (const faceZ of [-0.075, 0.075]) {
      const starV = MeshBuilder.CreateBox(
        `coinStarV_${faceZ}`,
        { width: 0.15, height: 0.42, depth: 0.05 },
        this.scene
      );
      starV.position.z = faceZ;
      parts.push(starV);

      const starH = MeshBuilder.CreateBox(
        `coinStarH_${faceZ}`,
        { width: 0.42, height: 0.15, depth: 0.05 },
        this.scene
      );
      starH.position.z = faceZ;
      parts.push(starH);

      const starD = MeshBuilder.CreateBox(
        `coinStarD_${faceZ}`,
        { width: 0.24, height: 0.24, depth: 0.055 },
        this.scene
      );
      starD.position.z = faceZ;
      starD.rotation.z = Math.PI / 4;
      parts.push(starD);
    }

    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false);
    const master = merged ?? disc;
    master.name = 'coinMaster';
    master.material = this.mats.getToon('#fbbf24', 0.36);
    master.isVisible = false;
    return master;
  }

  private _createBurstParticles(): ParticleSystem {
    const tex = new DynamicTexture('coinSparkTex', { width: 32, height: 32 }, this.scene, false);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, 32, 32);
    const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,220,80,0.9)');
    grad.addColorStop(1, 'rgba(255,180,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    tex.hasAlpha = true;
    tex.update();

    const ps = new ParticleSystem('pickupBurst', 80, this.scene);
    ps.particleTexture = tex;
    ps.emitter = Vector3.Zero();
    ps.minSize = 0.18;
    ps.maxSize = 0.42;
    ps.minLifeTime = 0.16;
    ps.maxLifeTime = 0.32;
    ps.minEmitPower = 2.5;
    ps.maxEmitPower = 5.5;
    ps.direction1 = new Vector3(-1, 1.5, -1);
    ps.direction2 = new Vector3(1, 2.5, 1);
    ps.color1 = new Color4(1, 0.9, 0.2, 1);
    ps.color2 = new Color4(1, 0.55, 0.1, 1);
    ps.colorDead = new Color4(1, 0.8, 0, 0);
    ps.emitRate = 0;
    ps.start();
    return ps;
  }

  emitBurst(x: number, y: number, z: number, count = 10): void {
    const emitter = this.burstSystem.emitter as Vector3;
    emitter.set(x, y, z);
    this.burstSystem.manualEmitCount = count;
  }

  acquireCoin(x: number, y: number, z: number): CoinEntity {
    const mesh = this.coinPool.acquire();
    mesh.position.set(x, y, z);
    mesh.rotation.y = 0;
    return { mesh, x, y, z, collected: false };
  }

  releaseCoin(coin: CoinEntity): void {
    this.coinPool.release(coin.mesh);
  }

  createPowerup(type: PowerupPickupType, x: number, y: number, z: number): PowerupEntity {
    const id = this.counter++;
    const root = new TransformNode(`pu_${type}_${id}`, this.scene);
    root.position.set(x, y, z);

    if (type === 'magnet') {
      // Curved Horseshoe Magnet with glowing electric pole tips
      const red = this.mats.getToon('#ef4444', 0.26);
      const silver = this.mats.getToon('#e2e8f0', 0.22);
      const spark = this.mats.createGlow('#38bdf8');

      // Curved bottom U-arch built from 5 rounded segments
      const archSegs = 7;
      for (let i = 0; i < archSegs; i++) {
        const a = Math.PI + (i / (archSegs - 1)) * Math.PI;
        const seg = MeshBuilder.CreateSphere(
          `mArch_${id}_${i}`,
          { diameter: 0.24, segments: 10 },
          this.scene
        );
        seg.position.set(Math.cos(a) * 0.3, Math.sin(a) * 0.28 - 0.08, 0);
        seg.material = red;
        seg.parent = root;
      }

      for (const side of [-1, 1]) {
        const arm = MeshBuilder.CreateCylinder(
          `mArm_${id}_${side}`,
          { diameter: 0.23, height: 0.44, tessellation: 12 },
          this.scene
        );
        arm.position.set(side * 0.3, 0.14, 0);
        arm.material = red;
        arm.parent = root;
        applyToonOutline(arm, 0.02);

        const tip = MeshBuilder.CreateCylinder(
          `mTip_${id}_${side}`,
          { diameter: 0.24, height: 0.16, tessellation: 12 },
          this.scene
        );
        tip.position.set(side * 0.3, 0.42, 0);
        tip.material = silver;
        tip.parent = root;

        const glowCap = MeshBuilder.CreateSphere(
          `mGlow_${id}_${side}`,
          { diameter: 0.18, segments: 8 },
          this.scene
        );
        glowCap.position.set(side * 0.3, 0.53, 0);
        glowCap.material = spark;
        glowCap.parent = root;
      }
    } else if (type === 'jetpack') {
      // Twin-Nozzle Jetpack with harness & glowing thruster cores
      const orange = this.mats.getToon('#f97316', 0.28);
      const dark = this.mats.getToon('#1e293b', 0.14);
      const metal = this.mats.getToon('#cbd5e1', 0.2);
      const flame = this.mats.createGlow('#38bdf8');

      const bridge = MeshBuilder.CreateBox(
        `jpBr_${id}`,
        { width: 0.42, height: 0.24, depth: 0.16 },
        this.scene
      );
      bridge.material = metal;
      bridge.parent = root;

      for (const side of [-1, 1]) {
        const tank = MeshBuilder.CreateCapsule(
          `jpT_${id}_${side}`,
          { height: 0.72, radius: 0.15, tessellation: 12 },
          this.scene
        );
        tank.position.x = side * 0.22;
        tank.material = orange;
        tank.parent = root;
        applyToonOutline(tank, 0.022);

        const strap = MeshBuilder.CreateTorus(
          `jpS_${id}_${side}`,
          { diameter: 0.31, thickness: 0.045, tessellation: 12 },
          this.scene
        );
        strap.position.set(side * 0.22, 0.05, 0);
        strap.material = dark;
        strap.parent = root;

        const nozzle = MeshBuilder.CreateCylinder(
          `jpN_${id}_${side}`,
          { diameterTop: 0.15, diameterBottom: 0.23, height: 0.18, tessellation: 10 },
          this.scene
        );
        nozzle.position.set(side * 0.22, -0.39, 0);
        nozzle.material = dark;
        nozzle.parent = root;

        const core = MeshBuilder.CreateSphere(
          `jpC_${id}_${side}`,
          { diameter: 0.16, segments: 8 },
          this.scene
        );
        core.position.set(side * 0.22, -0.48, 0);
        core.material = flame;
        core.parent = root;
      }
    } else if (type === 'sneakers') {
      // Winged Super Sneakers
      const green = this.mats.getToon('#22c55e', 0.28);
      const white = this.mats.getToon('#f8fafc', 0.2);
      const wingGold = this.mats.getToon('#fef08a', 0.38);
      const glow = this.mats.createGlow('#4ade80');

      const sole = MeshBuilder.CreateCapsule(
        `snSole_${id}`,
        { height: 0.86, radius: 0.22, tessellation: 12 },
        this.scene
      );
      sole.rotation.x = Math.PI / 2;
      sole.scaling.set(1.05, 1, 0.45);
      sole.position.y = -0.18;
      sole.material = white;
      sole.parent = root;
      applyToonOutline(sole, 0.022);

      const soleGlow = MeshBuilder.CreateCapsule(
        `snGlow_${id}`,
        { height: 0.9, radius: 0.24, tessellation: 10 },
        this.scene
      );
      soleGlow.rotation.x = Math.PI / 2;
      soleGlow.scaling.set(1.06, 1, 0.24);
      soleGlow.position.y = -0.25;
      soleGlow.material = glow;
      soleGlow.parent = root;

      const upper = MeshBuilder.CreateSphere(
        `snUp_${id}`,
        { diameterX: 0.44, diameterY: 0.38, diameterZ: 0.74, segments: 12 },
        this.scene
      );
      upper.position.set(0, 0.04, -0.04);
      upper.material = green;
      upper.parent = root;
      applyToonOutline(upper, 0.024);

      const cuff = MeshBuilder.CreateCylinder(
        `snCuff_${id}`,
        { diameter: 0.34, height: 0.22, tessellation: 12 },
        this.scene
      );
      cuff.position.set(0, 0.24, -0.16);
      cuff.material = white;
      cuff.parent = root;

      // Stylized wings on both sides
      for (const side of [-1, 1]) {
        const wing1 = MeshBuilder.CreateBox(
          `snW1_${id}_${side}`,
          { width: 0.05, height: 0.2, depth: 0.44 },
          this.scene
        );
        wing1.position.set(side * 0.29, 0.16, -0.12);
        wing1.rotation.set(0.32, side * 0.28, side * -0.22);
        wing1.material = wingGold;
        wing1.parent = root;

        const wing2 = MeshBuilder.CreateBox(
          `snW2_${id}_${side}`,
          { width: 0.04, height: 0.14, depth: 0.34 },
          this.scene
        );
        wing2.position.set(side * 0.33, 0.02, -0.18);
        wing2.rotation.set(0.24, side * 0.34, side * -0.32);
        wing2.material = white;
        wing2.parent = root;
      }
    } else if (type === 'multiplier') {
      // Spinning 3D 2x Star Badge with orbital halo
      const gold = this.mats.getToon('#facc15', 0.35);
      const cyan = this.mats.createGlow('#38bdf8');
      const blue = this.mats.getToon('#0284c7', 0.28);

      // 8-point 3D star medallion (two intersecting rotated boxes + core sphere)
      const s1 = MeshBuilder.CreateBox(
        `mStar1_${id}`,
        { width: 0.64, height: 0.64, depth: 0.18 },
        this.scene
      );
      s1.material = gold;
      s1.parent = root;
      applyToonOutline(s1, 0.022);

      const s2 = MeshBuilder.CreateBox(
        `mStar2_${id}`,
        { width: 0.64, height: 0.64, depth: 0.18 },
        this.scene
      );
      s2.rotation.z = Math.PI / 4;
      s2.material = gold;
      s2.parent = root;
      applyToonOutline(s2, 0.022);

      const core = MeshBuilder.CreateCylinder(
        `mCore_${id}`,
        { diameter: 0.42, height: 0.24, tessellation: 14 },
        this.scene
      );
      core.rotation.x = Math.PI / 2;
      core.material = blue;
      core.parent = root;

      // Chunky "X" relief bars on front & back
      for (const fz of [-0.13, 0.13]) {
        for (const angle of [Math.PI / 4, -Math.PI / 4]) {
          const bar = MeshBuilder.CreateBox(
            `mX_${id}_${fz}_${angle}`,
            { width: 0.3, height: 0.08, depth: 0.05 },
            this.scene
          );
          bar.position.z = fz;
          bar.rotation.z = angle;
          bar.material = cyan;
          bar.parent = root;
        }
      }

      const halo = MeshBuilder.CreateTorus(
        `mHalo_${id}`,
        { diameter: 0.96, thickness: 0.055, tessellation: 18 },
        this.scene
      );
      halo.rotation.x = Math.PI / 2 + 0.35;
      halo.material = cyan;
      halo.parent = root;
    } else if (type === 'mystery') {
      // Ornate Glowing Mystery Box with Gold Ribbons, Bow & Question Trim
      const purple = this.mats.getToon('#9333ea', 0.28);
      const gold = this.mats.getToon('#facc15', 0.32);
      const glow = this.mats.createGlow('#fde047');

      const box = MeshBuilder.CreateBox(`mys_${id}`, { size: 0.72 }, this.scene);
      box.material = purple;
      box.parent = root;
      applyToonOutline(box, 0.028);

      const ribH = MeshBuilder.CreateBox(
        `mysRH_${id}`,
        { width: 0.77, height: 0.15, depth: 0.77 },
        this.scene
      );
      ribH.material = gold;
      ribH.parent = root;

      const ribV = MeshBuilder.CreateBox(
        `mysRV_${id}`,
        { width: 0.15, height: 0.77, depth: 0.77 },
        this.scene
      );
      ribV.material = gold;
      ribV.parent = root;

      // Top ribbon bow loops
      for (const side of [-1, 1]) {
        const loop = MeshBuilder.CreateTorus(
          `mysBow_${id}_${side}`,
          { diameter: 0.26, thickness: 0.07, tessellation: 12 },
          this.scene
        );
        loop.position.set(side * 0.14, 0.44, 0);
        loop.rotation.z = side * -0.45;
        loop.material = glow;
        loop.parent = root;
      }

      // Glowing center emblem dots on front & back
      for (const fz of [-0.39, 0.39]) {
        const gem = MeshBuilder.CreateSphere(
          `mysGem_${id}_${fz}`,
          { diameter: 0.2, segments: 8 },
          this.scene
        );
        gem.position.z = fz;
        gem.material = glow;
        gem.parent = root;
      }
    } else if (type === 'key') {
      // Glowing Ornate Cyan Key
      const cyanMat = this.mats.getToon('#22d3ee', 0.4);
      const glowMat = this.mats.createGlow('#67e8f9');

      const ring = MeshBuilder.CreateTorus(
        `keyR_${id}`,
        { diameter: 0.48, thickness: 0.12, tessellation: 16 },
        this.scene
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.28;
      ring.material = cyanMat;
      ring.parent = root;
      applyToonOutline(ring, 0.02);

      const jewel = MeshBuilder.CreatePolyhedron(
        `keyJ_${id}`,
        { type: 1, size: 0.12 },
        this.scene
      );
      jewel.position.y = 0.28;
      jewel.material = glowMat;
      jewel.parent = root;

      const shaft = MeshBuilder.CreateCylinder(
        `keyS_${id}`,
        { diameter: 0.12, height: 0.58, tessellation: 10 },
        this.scene
      );
      shaft.position.y = -0.14;
      shaft.material = cyanMat;
      shaft.parent = root;

      const tooth1 = MeshBuilder.CreateBox(
        `keyT1_${id}`,
        { width: 0.24, height: 0.09, depth: 0.1 },
        this.scene
      );
      tooth1.position.set(0.13, -0.34, 0);
      tooth1.material = glowMat;
      tooth1.parent = root;

      const tooth2 = MeshBuilder.CreateBox(
        `keyT2_${id}`,
        { width: 0.18, height: 0.09, depth: 0.1 },
        this.scene
      );
      tooth2.position.set(0.1, -0.2, 0);
      tooth2.material = glowMat;
      tooth2.parent = root;
    } else if (type === 'hoverboard') {
      // Sculpted Neon Hoverboard Pickup
      const pink = this.mats.getToon('#ec4899', 0.32);
      const cyan = this.mats.createGlow('#22d3ee');
      const dark = this.mats.getToon('#1e293b', 0.12);

      const tilt = new TransformNode(`hbTilt_${id}`, this.scene);
      tilt.rotation.set(0.45, 0, 0.22);
      tilt.parent = root;

      const deck = MeshBuilder.CreateCapsule(
        `hbDeck_${id}`,
        { height: 1.15, radius: 0.24, tessellation: 12 },
        this.scene
      );
      deck.rotation.x = Math.PI / 2;
      deck.scaling.set(1, 1, 0.2);
      deck.material = pink;
      deck.parent = tilt;
      applyToonOutline(deck, 0.022);

      const grip = MeshBuilder.CreateCapsule(
        `hbGrip_${id}`,
        { height: 0.82, radius: 0.16, tessellation: 10 },
        this.scene
      );
      grip.rotation.x = Math.PI / 2;
      grip.scaling.set(1, 1, 0.16);
      grip.position.y = 0.04;
      grip.material = dark;
      grip.parent = tilt;

      for (const tz of [-0.28, 0.28]) {
        const thruster = MeshBuilder.CreateTorus(
          `hbThr_${id}_${tz}`,
          { diameter: 0.24, thickness: 0.05, tessellation: 12 },
          this.scene
        );
        thruster.position.set(0, -0.05, tz);
        thruster.material = cyan;
        thruster.parent = tilt;
      }
    } else if (type === 'attack_box') {
      // Battle mode interference crate: glowing violet cube with amber lightning bands
      const purple = this.mats.getToon('#9333ea', 0.26);
      const amber = this.mats.createGlow('#f59e0b');
      const box = MeshBuilder.CreateBox(`atkBox_${id}`, { size: 0.82 }, this.scene);
      box.rotation.set(0.35, 0.45, 0.2);
      box.material = purple;
      box.parent = root;
      applyToonOutline(box, 0.028);

      const band = MeshBuilder.CreateTorus(
        `atkBand_${id}`,
        { diameter: 1.05, thickness: 0.09, tessellation: 16 },
        this.scene
      );
      band.rotation.x = Math.PI / 3;
      band.material = amber;
      band.parent = root;
    } else if (type === 'rescue_beacon') {
      // Co-op relay rescue beacon: bright emerald pulsing core + floating halo
      const green = this.mats.createGlow('#22c55e');
      const white = this.mats.getToon('#f8fafc', 0.25);
      const core = MeshBuilder.CreateSphere(`resCore_${id}`, { diameter: 0.68, segments: 12 }, this.scene);
      core.material = green;
      core.parent = root;
      applyToonOutline(core, 0.025);

      const crossV = MeshBuilder.CreateBox(`resCV_${id}`, { width: 0.16, height: 0.48, depth: 0.72 }, this.scene);
      crossV.material = white;
      crossV.parent = root;
      const crossH = MeshBuilder.CreateBox(`resCH_${id}`, { width: 0.48, height: 0.16, depth: 0.72 }, this.scene);
      crossH.material = white;
      crossH.parent = root;

      const halo = MeshBuilder.CreateTorus(
        `resHalo_${id}`,
        { diameter: 1.08, thickness: 0.07, tessellation: 16 },
        this.scene
      );
      halo.rotation.x = Math.PI / 2;
      halo.material = green;
      halo.parent = root;
    }

    return { root, type, x, y, z, collected: false };
  }
}

import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { MaterialLibrary } from '../render/Materials';

export type BarrierType = 'low' | 'jump_only' | 'bush' | 'high' | 'wall' | 'pillar';

export interface BarrierEntity {
  root: TransformNode;
  type: BarrierType;
  lane: number;
  x: number;
  z: number;
  disabled: boolean;
}

export class ObstacleFactory {
  private scene: Scene;
  private mats: MaterialLibrary;
  private counter = 0;

  constructor(scene: Scene, mats: MaterialLibrary) {
    this.scene = scene;
    this.mats = mats;
  }

  createBarrier(type: BarrierType): BarrierEntity {
    const id = this.counter++;
    const root = new TransformNode(`bar_${type}_${id}`, this.scene);
    const steelDark = this.mats.getToon('#1e293b', 0.08);
    const steelMid = this.mats.getToon('#475569', 0.08);
    const amberGlow = this.mats.createGlow('#facc15');
    const redGlow = this.mats.createGlow('#ef4444');
    const greenGlow = this.mats.createGlow('#22c55e');

    if (type === 'low') {
      // 1. Classic Subway Surfers Dual-Pass Barrier (JUMP OR ROLL UNDER!)
      // Elevated red/white striped plank (y=1.02..1.44) with completely open space underneath!
      for (const side of [-1, 1]) {
        const lx = side * 0.96;
        // Slender side A-frame legs placed wide outside the roll corridor
        const legF = MeshBuilder.CreateBox(`bLF_${id}_${side}`, { width: 0.11, height: 1.44, depth: 0.1 }, this.scene);
        legF.position.set(lx, 0.72, -0.14);
        legF.rotation.x = 0.18;
        legF.material = steelDark;
        legF.parent = root;

        const legB = MeshBuilder.CreateBox(`bLB_${id}_${side}`, { width: 0.11, height: 1.44, depth: 0.1 }, this.scene);
        legB.position.set(lx, 0.72, 0.14);
        legB.rotation.x = -0.18;
        legB.material = steelDark;
        legB.parent = root;

        // Metal foot skid
        const foot = MeshBuilder.CreateBox(`bFt_${id}_${side}`, { width: 0.2, height: 0.08, depth: 0.62 }, this.scene);
        foot.position.set(lx, 0.04, 0);
        foot.material = steelMid;
        foot.parent = root;

        // Top corner amber warning reflector
        const refl = MeshBuilder.CreateBox(`bRf_${id}_${side}`, { width: 0.16, height: 0.14, depth: 0.14 }, this.scene);
        refl.position.set(lx, 1.5, 0);
        refl.material = amberGlow;
        refl.parent = root;
      }

      // Main red/white diagonal striped plank suspended at y=1.02..1.44 (clear 1.02m roll gap below!)
      const plank = MeshBuilder.CreateBox(`bBar_${id}`, { width: 2.22, height: 0.42, depth: 0.24 }, this.scene);
      plank.position.set(0, 1.23, 0);
      plank.material = this.mats.lowBarrierMat;
      plank.parent = root;
    } else if (type === 'jump_only') {
      // 2. Classic Subway Surfers Solid-Base Barrier (JUMP ONLY — blocked to the ground, cannot roll!)
      // Heavy concrete/steel lower skirt + red/white striped top board (y=0..1.18)
      const base = MeshBuilder.CreateBox(`bJB_${id}`, { width: 2.18, height: 0.72, depth: 0.44 }, this.scene);
      base.position.set(0, 0.36, 0);
      base.material = steelMid;
      base.parent = root;

      const trim = MeshBuilder.CreateBox(`bJT_${id}`, { width: 2.24, height: 0.12, depth: 0.5 }, this.scene);
      trim.position.set(0, 0.06, 0);
      trim.material = steelDark;
      trim.parent = root;

      const topBoard = MeshBuilder.CreateBox(`bJP_${id}`, { width: 2.22, height: 0.46, depth: 0.32 }, this.scene);
      topBoard.position.set(0, 0.95, 0);
      topBoard.material = this.mats.lowBarrierMat;
      topBoard.parent = root;

      for (const side of [-1, 1]) {
        const cap = MeshBuilder.CreateBox(`bJC_${id}_${side}`, { width: 0.16, height: 1.2, depth: 0.38 }, this.scene);
        cap.position.set(side * 1.06, 0.6, 0);
        cap.material = steelDark;
        cap.parent = root;

        const refl = MeshBuilder.CreateBox(`bJR_${id}_${side}`, { width: 0.16, height: 0.14, depth: 0.16 }, this.scene);
        refl.position.set(side * 1.06, 1.25, 0);
        refl.material = redGlow;
        refl.parent = root;
      }
    } else if (type === 'bush') {
      // 3. Classic Subway Surfers Trackside Bush + Utility Box (JUMP ONLY — solid low foliage!)
      const leafDark = this.mats.getToon('#15803d', 0.1);
      const leafMid = this.mats.getToon('#22c55e', 0.12);
      const leafBright = this.mats.getToon('#4ade80', 0.12);
      const boxMat = this.mats.getToon('#cbd5e1', 0.08);
      const planterMat = this.mats.getToon('#78350f', 0.06);

      // Low timber/concrete planter base
      const planter = MeshBuilder.CreateBox(`bPlt_${id}`, { width: 2.1, height: 0.32, depth: 0.72 }, this.scene);
      planter.position.set(0, 0.16, 0);
      planter.material = planterMat;
      planter.parent = root;

      // Stylized multi-puff cartoon foliage (top ~1.18m)
      const puffs: Array<[number, number, number, number, ReturnType<MaterialLibrary['getToon']>]> = [
        [-0.68, 0.64, 0, 0.92, leafDark],
        [0.0, 0.76, 0.04, 1.02, leafMid],
        [0.68, 0.64, -0.04, 0.9, leafDark],
        [-0.32, 0.86, -0.1, 0.72, leafBright],
        [0.36, 0.84, 0.1, 0.7, leafBright],
      ];
      for (let i = 0; i < puffs.length; i++) {
        const [px, py, pz, dia, mat] = puffs[i];
        const s = MeshBuilder.CreateSphere(`bBsh_${id}_${i}`, { diameter: dia, segments: 7 }, this.scene);
        s.position.set(px, py, pz);
        s.scaling.set(1.08, 0.82, 0.88);
        s.material = mat;
        s.parent = root;
      }

      // Classic little railway electric box tucked on one side of the bush
      const ebox = MeshBuilder.CreateBox(`bEB_${id}`, { width: 0.42, height: 0.82, depth: 0.42 }, this.scene);
      ebox.position.set(0.76, 0.56, 0.12);
      ebox.material = boxMat;
      ebox.parent = root;

      const eStripe = MeshBuilder.CreateBox(`bES_${id}`, { width: 0.44, height: 0.14, depth: 0.44 }, this.scene);
      eStripe.position.set(0.76, 0.82, 0.12);
      eStripe.material = amberGlow;
      eStripe.parent = root;
    } else if (type === 'high') {
      // 4. Classic Overhead Gantry (ROLL ONLY — tall 3.05m top prevents normal jump, Super Sneakers can vault!)
      for (const side of [-1, 1]) {
        const lx = side * 1.04;
        const post = MeshBuilder.CreateBox(`bP_${id}_${side}`, { width: 0.18, height: 3.08, depth: 0.24 }, this.scene);
        post.position.set(lx, 1.54, 0);
        post.material = steelDark;
        post.parent = root;

        const base = MeshBuilder.CreateBox(`bBs_${id}_${side}`, { width: 0.34, height: 0.1, depth: 0.44 }, this.scene);
        base.position.set(lx, 0.05, 0);
        base.material = steelMid;
        base.parent = root;

        const lamp = MeshBuilder.CreateCylinder(
          `bLm_${id}_${side}`,
          { diameter: 0.2, height: 0.18, tessellation: 8 },
          this.scene
        );
        lamp.position.set(lx, 3.16, 0);
        lamp.material = amberGlow;
        lamp.parent = root;
      }

      // Tall overhead yellow/black hazard signboard (bottom 1.38m, top 3.02m — unmistakable roll-only height!)
      const sign = MeshBuilder.CreateBox(`bBm_${id}`, { width: 2.28, height: 1.56, depth: 0.34 }, this.scene);
      sign.position.set(0, 2.2, 0);
      sign.material = this.mats.highBarrierMat;
      sign.parent = root;

      const topRail = MeshBuilder.CreateBox(`bTR_${id}`, { width: 2.38, height: 0.14, depth: 0.4 }, this.scene);
      topRail.position.set(0, 3.02, 0);
      topRail.material = steelDark;
      topRail.parent = root;

      const botRail = MeshBuilder.CreateBox(`bBR_${id}`, { width: 2.38, height: 0.12, depth: 0.4 }, this.scene);
      botRail.position.set(0, 1.38, 0);
      botRail.material = steelDark;
      botRail.parent = root;
    } else if (type === 'pillar') {
      // 5. Classic Subway Surfers Between-Track Railway Signal Pole (sits at x = ±1.25 between rails!)
      // Slim profile (width <= 0.30m) fits cleanly in the 0.35m divider between adjacent trains
      const base = MeshBuilder.CreateBox(`bPB_${id}`, { width: 0.3, height: 0.48, depth: 0.36 }, this.scene);
      base.position.set(0, 0.24, 0);
      base.material = steelMid;
      base.parent = root;

      // Yellow/black striped lower warning bumper sleeve
      const sleeve = MeshBuilder.CreateBox(`bPS_${id}`, { width: 0.26, height: 1.35, depth: 0.28 }, this.scene);
      sleeve.position.set(0, 1.15, 0);
      sleeve.material = this.mats.highBarrierMat;
      sleeve.parent = root;

      // Slim vertical steel mast rising to 5.4m
      const mast = MeshBuilder.CreateBox(`bPM_${id}`, { width: 0.2, height: 3.7, depth: 0.2 }, this.scene);
      mast.position.set(0, 3.55, 0);
      mast.material = steelDark;
      mast.parent = root;

      // Railway signal light housing facing player (-Z)
      const head = MeshBuilder.CreateBox(`bPH_${id}`, { width: 0.3, height: 1.05, depth: 0.32 }, this.scene);
      head.position.set(0, 3.25, -0.14);
      head.material = steelDark;
      head.parent = root;

      const lights: Array<[number, ReturnType<MaterialLibrary['createGlow']>]> = [
        [3.56, redGlow],
        [3.25, amberGlow],
        [2.94, greenGlow],
      ];
      for (let i = 0; i < lights.length; i++) {
        const [ly, lmat] = lights[i];
        const bulb = MeshBuilder.CreateSphere(`bPL_${id}_${i}`, { diameter: 0.18, segments: 8 }, this.scene);
        bulb.position.set(0, ly, -0.3);
        bulb.material = lmat;
        bulb.parent = root;
      }
    } else {
      // 6. Full blocker barricade ('wall'): tall reinforced concrete/metal barricade (0..3.45m, MUST sidestep!)
      const wall = MeshBuilder.CreateBox(`bWl_${id}`, { width: 2.18, height: 3.36, depth: 0.58 }, this.scene);
      wall.position.set(0, 1.68, 0);
      wall.material = this.mats.wallBarricadeMat;
      wall.parent = root;

      const plinth = MeshBuilder.CreateBox(`bPl_${id}`, { width: 2.28, height: 0.4, depth: 0.8 }, this.scene);
      plinth.position.set(0, 0.2, 0);
      plinth.material = steelMid;
      plinth.parent = root;

      const cap = MeshBuilder.CreateBox(`bCp_${id}`, { width: 2.26, height: 0.16, depth: 0.66 }, this.scene);
      cap.position.set(0, 3.42, 0);
      cap.material = steelDark;
      cap.parent = root;

      for (const side of [-1, 1]) {
        const col = MeshBuilder.CreateBox(`bCl_${id}_${side}`, { width: 0.16, height: 3.44, depth: 0.66 }, this.scene);
        col.position.set(side * 1.06, 1.72, 0);
        col.material = steelDark;
        col.parent = root;

        const beacon = MeshBuilder.CreateSphere(
          `bBc_${id}_${side}`,
          { diameter: 0.32, segments: 8 },
          this.scene
        );
        beacon.position.set(side * 0.72, 3.64, 0);
        beacon.material = redGlow;
        beacon.parent = root;
      }
    }

    return { root, type, lane: 1, x: 0, z: 0, disabled: false };
  }
}

import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { MaterialLibrary } from '../render/Materials';

export type BarrierType = 'low' | 'high' | 'wall';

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

    if (type === 'low') {
      // Chunky red/white diagonal-striped sawhorse barrier with A-frame metal legs, feet & reflectors
      for (const side of [-1, 1]) {
        const lx = side * 0.9;
        // Front & back angled A-frame legs
        const legF = MeshBuilder.CreateBox(`bLF_${id}_${side}`, { width: 0.12, height: 1.02, depth: 0.1 }, this.scene);
        legF.position.set(lx, 0.5, -0.14);
        legF.rotation.x = 0.22;
        legF.material = steelDark;
        legF.parent = root;

        const legB = MeshBuilder.CreateBox(`bLB_${id}_${side}`, { width: 0.12, height: 1.02, depth: 0.1 }, this.scene);
        legB.position.set(lx, 0.5, 0.14);
        legB.rotation.x = -0.22;
        legB.material = steelDark;
        legB.parent = root;

        // Heavy rubberized metal foot skid
        const foot = MeshBuilder.CreateBox(`bFt_${id}_${side}`, { width: 0.22, height: 0.08, depth: 0.62 }, this.scene);
        foot.position.set(lx, 0.04, 0);
        foot.material = steelMid;
        foot.parent = root;

        // Top corner amber warning reflector
        const refl = MeshBuilder.CreateBox(`bRf_${id}_${side}`, { width: 0.16, height: 0.14, depth: 0.14 }, this.scene);
        refl.position.set(lx, 1.14, 0);
        refl.material = amberGlow;
        refl.parent = root;
      }

      // Lower horizontal stabilizer bar
      const subBar = MeshBuilder.CreateBox(`bSub_${id}`, { width: 1.88, height: 0.1, depth: 0.12 }, this.scene);
      subBar.position.set(0, 0.42, 0);
      subBar.material = steelMid;
      subBar.parent = root;

      // Main red/white diagonal striped top plank
      const plank = MeshBuilder.CreateBox(`bBar_${id}`, { width: 2.18, height: 0.4, depth: 0.24 }, this.scene);
      plank.position.set(0, 0.9, 0);
      plank.material = this.mats.lowBarrierMat;
      plank.parent = root;
    } else if (type === 'high') {
      // Overhead steel gantry with bold yellow/black hazard sign & side support trusses
      for (const side of [-1, 1]) {
        const lx = side * 1.02;
        // Main vertical steel stanchion
        const post = MeshBuilder.CreateBox(`bP_${id}_${side}`, { width: 0.18, height: 2.66, depth: 0.22 }, this.scene);
        post.position.set(lx, 1.33, 0);
        post.material = steelDark;
        post.parent = root;

        // Anchored steel base plate
        const base = MeshBuilder.CreateBox(`bBs_${id}_${side}`, { width: 0.34, height: 0.1, depth: 0.44 }, this.scene);
        base.position.set(lx, 0.05, 0);
        base.material = steelMid;
        base.parent = root;

        // Diagonal side support truss bracket near top
        const strut = MeshBuilder.CreateBox(`bSt_${id}_${side}`, { width: 0.1, height: 0.72, depth: 0.1 }, this.scene);
        strut.position.set(lx - side * 0.24, 1.48, 0);
        strut.rotation.z = side * 0.72;
        strut.material = steelMid;
        strut.parent = root;

        // Top corner warning beacon
        const lamp = MeshBuilder.CreateCylinder(
          `bLm_${id}_${side}`,
          { diameter: 0.18, height: 0.16, tessellation: 8 },
          this.scene
        );
        lamp.position.set(lx, 2.74, 0);
        lamp.material = amberGlow;
        lamp.parent = root;
      }

      // Main overhead yellow/black hazard signboard (bottom ~1.48m, top ~2.52m — clear roll clearance!)
      const sign = MeshBuilder.CreateBox(`bBm_${id}`, { width: 2.26, height: 0.96, depth: 0.3 }, this.scene);
      sign.position.set(0, 2.02, 0);
      sign.material = this.mats.highBarrierMat;
      sign.parent = root;

      // Top & bottom dark steel frame trim rails
      const topRail = MeshBuilder.CreateBox(`bTR_${id}`, { width: 2.34, height: 0.12, depth: 0.36 }, this.scene);
      topRail.position.set(0, 2.54, 0);
      topRail.material = steelDark;
      topRail.parent = root;

      const botRail = MeshBuilder.CreateBox(`bBR_${id}`, { width: 2.34, height: 0.1, depth: 0.36 }, this.scene);
      botRail.position.set(0, 1.5, 0);
      botRail.material = steelDark;
      botRail.parent = root;
    } else {
      // Full blocker wall: reinforced concrete/metal barricade with red/white chevrons & glowing warning beacons
      const wall = MeshBuilder.CreateBox(`bWl_${id}`, { width: 2.16, height: 2.48, depth: 0.56 }, this.scene);
      wall.position.set(0, 1.24, 0);
      wall.material = this.mats.wallBarricadeMat;
      wall.parent = root;

      // Heavy concrete base plinth
      const plinth = MeshBuilder.CreateBox(`bPl_${id}`, { width: 2.26, height: 0.36, depth: 0.78 }, this.scene);
      plinth.position.set(0, 0.18, 0);
      plinth.material = steelMid;
      plinth.parent = root;

      // Top steel bumper cap
      const cap = MeshBuilder.CreateBox(`bCp_${id}`, { width: 2.24, height: 0.14, depth: 0.64 }, this.scene);
      cap.position.set(0, 2.52, 0);
      cap.material = steelDark;
      cap.parent = root;

      // Side steel reinforcement columns & twin glowing red warning beacons
      for (const side of [-1, 1]) {
        const col = MeshBuilder.CreateBox(`bCl_${id}_${side}`, { width: 0.16, height: 2.54, depth: 0.64 }, this.scene);
        col.position.set(side * 1.06, 1.27, 0);
        col.material = steelDark;
        col.parent = root;

        const stalk = MeshBuilder.CreateCylinder(
          `bSk_${id}_${side}`,
          { diameter: 0.1, height: 0.2, tessellation: 6 },
          this.scene
        );
        stalk.position.set(side * 0.72, 2.64, 0);
        stalk.material = steelDark;
        stalk.parent = root;

        const beacon = MeshBuilder.CreateSphere(
          `bBc_${id}_${side}`,
          { diameter: 0.3, segments: 8 },
          this.scene
        );
        beacon.position.set(side * 0.72, 2.8, 0);
        beacon.material = redGlow;
        beacon.parent = root;
      }
    }

    return { root, type, lane: 1, x: 0, z: 0, disabled: false };
  }
}

import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { MaterialLibrary, applyToonOutline } from '../render/Materials';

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
    const dark = this.mats.getToon('#1e293b', 0.1);
    const yellow = this.mats.getToon('#facc15', 0.2);

    if (type === 'low') {
      const pL = MeshBuilder.CreateBox(`bPL_${id}`, { width: 0.18, height: 1.15, depth: 0.18 }, this.scene);
      pL.position.set(-0.95, 0.575, 0);
      pL.material = dark;
      pL.parent = root;

      const pR = MeshBuilder.CreateBox(`bPR_${id}`, { width: 0.18, height: 1.15, depth: 0.18 }, this.scene);
      pR.position.set(0.95, 0.575, 0);
      pR.material = dark;
      pR.parent = root;

      const bar = MeshBuilder.CreateBox(`bBar_${id}`, { width: 2.15, height: 0.36, depth: 0.24 }, this.scene);
      bar.position.y = 0.96;
      bar.material = this.mats.getToon('#ef4444', 0.22);
      bar.parent = root;
      applyToonOutline(bar, 0.025);

      const stripe = MeshBuilder.CreateBox(`bSt_${id}`, { width: 2.18, height: 0.12, depth: 0.27 }, this.scene);
      stripe.position.y = 0.96;
      stripe.material = yellow;
      stripe.parent = root;
    } else if (type === 'high') {
      const pL = MeshBuilder.CreateBox(`bPL_${id}`, { width: 0.18, height: 2.65, depth: 0.18 }, this.scene);
      pL.position.set(-1.0, 1.325, 0);
      pL.material = dark;
      pL.parent = root;

      const pR = MeshBuilder.CreateBox(`bPR_${id}`, { width: 0.18, height: 2.65, depth: 0.18 }, this.scene);
      pR.position.set(1.0, 1.325, 0);
      pR.material = dark;
      pR.parent = root;

      const beam = MeshBuilder.CreateBox(`bBm_${id}`, { width: 2.24, height: 1.0, depth: 0.34 }, this.scene);
      beam.position.y = 2.02;
      beam.material = this.mats.getToon('#2563eb', 0.2);
      beam.parent = root;
      applyToonOutline(beam, 0.025);

      const stripe = MeshBuilder.CreateBox(`bSt_${id}`, { width: 2.28, height: 0.2, depth: 0.38 }, this.scene);
      stripe.position.y = 1.64;
      stripe.material = yellow;
      stripe.parent = root;
    } else {
      const wall = MeshBuilder.CreateBox(`bWl_${id}`, { width: 2.18, height: 2.55, depth: 0.56 }, this.scene);
      wall.position.y = 1.275;
      wall.material = this.mats.getToon('#475569', 0.14);
      wall.parent = root;
      applyToonOutline(wall, 0.03);

      const band = MeshBuilder.CreateBox(`bBd_${id}`, { width: 2.22, height: 0.4, depth: 0.6 }, this.scene);
      band.position.y = 1.4;
      band.material = yellow;
      band.parent = root;

      const beaconMat = this.mats.createGlow('#ef4444');
      const bL = MeshBuilder.CreateSphere(`bBL_${id}`, { diameter: 0.32, segments: 8 }, this.scene);
      bL.position.set(-0.7, 2.68, 0);
      bL.material = beaconMat;
      bL.parent = root;

      const bR = MeshBuilder.CreateSphere(`bBR_${id}`, { diameter: 0.32, segments: 8 }, this.scene);
      bR.position.set(0.7, 2.68, 0);
      bR.material = beaconMat;
      bR.parent = root;
    }

    return { root, type, lane: 1, x: 0, z: 0, disabled: false };
  }
}

import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { CONFIG } from '../core/Config';
import { MaterialLibrary, applyToonOutline } from '../render/Materials';
import { AssetLoader } from '../render/AssetLoader';
import type { CoinEntity } from './Pickups';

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
  /** -1 = oncoming (-Z), 0 = stationary, 1 = forward-moving (+Z, same direction as player) */
  direction: -1 | 0 | 1;
  speed: number;
  disabled: boolean;
  warned: boolean;
  /** Coins riding on top of a moving train roof */
  roofCoins: CoinEntity[];
}

/** Fallback custom climbable wedge ramp facing -Z */
function createFallbackRampMesh(
  name: string,
  width: number,
  height: number,
  length: number,
  scene: Scene
): Mesh {
  const hw = width * 0.47;
  const positions = [
    -hw, 0, 0,
    hw, 0, 0,
    hw, 0, length,
    -hw, 0, length,
    -hw, height, length,
    hw, height, length,
  ];
  const indices = [
    0, 4, 5,
    0, 5, 1,
    3, 2, 5,
    3, 5, 4,
    0, 3, 4,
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

  create(hasRamp: boolean, moving: boolean, direction: -1 | 0 | 1 = moving ? -1 : 0): TrainEntity {
    const id = this.counter++;
    const root = new TransformNode(`train_${id}`, this.scene);

    const w = CONFIG.TRAIN_WIDTH;
    const h = CONFIG.TRAIN_HEIGHT;
    const len = CONFIG.TRAIN_LENGTH;
    const halfLen = len / 2;

    const assets = AssetLoader.getForScene(this.scene);
    const liveryMat = this.mats.trainMaterials[id % this.mats.trainMaterials.length];

    // =========================================
    // 1. AUTHENTIC PAINTED SUBWAY SURFERS CAR (3 classic liveries!)
    // =========================================
    const parkedKeys = ['train', 'train_blue', 'train_yellow'] as const;
    const movingKeys = ['train_yellow', 'train_blue'] as const;
    const modelKey =
      direction === -1
        ? movingKeys[id % movingKeys.length]
        : parkedKeys[id % parkedKeys.length];

    let body: Mesh;
    const trainInst = assets?.instantiate(modelKey, `train_${id}`, {
      doNotInstantiate: true,
      enableBlending: false,
      shadowGen: this.shadowGen,
    });

    if (trainInst) {
      trainInst.root.parent = root;
      body = (trainInst.meshes[0] as Mesh) ?? MeshBuilder.CreateBox(`trainBodyFb_${id}`, { width: w, height: h, depth: len }, this.scene);
    } else {
      // Fallback box if train.glb unavailable
      body = MeshBuilder.CreateBox(`trainBody_${id}`, { width: w, height: h, depth: len }, this.scene);
      body.position.y = h / 2;
      body.material = liveryMat;
      body.parent = root;
      applyToonOutline(body, 0.03);
      this.shadowGen?.addShadowCaster(body);
    }

    // =========================================
    // 2. MOVING TRAIN HEADLIGHT GLOW (clean authentic Subway Surfers headlights, NO clunky roof siren!)
    // =========================================
    let beam: Mesh | null = null;
    if (direction === -1) {
      // Subtle translucent twin headlight glow + ground light strip ahead of oncoming train (-Z)
      const headGlow = this.mats.createGlow('#fef08a', 0.95);
      const beamMat = this.mats.createGlow('#fef9c3', 0.14);

      for (const lx of [-0.64, 0.64]) {
        const halo = MeshBuilder.CreateSphere(
          `hlHalo_${id}_${lx}`,
          { diameter: 0.42, segments: 10 },
          this.scene
        );
        halo.position.set(lx, 0.98, -halfLen - 0.14);
        halo.material = headGlow;
        halo.parent = root;
      }

      // Soft ground light pool projected onto the tracks ahead of the oncoming train
      beam = MeshBuilder.CreateBox(
        `beam_${id}`,
        { width: 2.0, height: 0.04, depth: 5.5 },
        this.scene
      );
      beam.position.set(0, 0.08, -halfLen - 2.9);
      beam.material = beamMat;
      beam.parent = root;
    } else if (direction === 1) {
      const cyanGlow = this.mats.createGlow('#22d3ee', 0.9);
      const beamMat = this.mats.createGlow('#fef08a', 0.14);

      beam = MeshBuilder.CreateBox(
        `fwdBeam_${id}`,
        { width: 2.0, height: 0.04, depth: 4.5 },
        this.scene
      );
      beam.position.set(0, 0.08, halfLen + 2.4);
      beam.material = beamMat;
      beam.parent = root;

      for (const tx of [-0.64, 0.64]) {
        const tail = MeshBuilder.CreateSphere(
          `tailLight_${id}_${tx}`,
          { diameter: 0.3, segments: 10 },
          this.scene
        );
        tail.position.set(tx, 0.98, -halfLen - 0.1);
        tail.material = cyanGlow;
        tail.parent = root;
      }
    }

    // =========================================
    // 3. CLIMBABLE STRIPED FRONT RAMP (Blender GLB)
    // =========================================
    let ramp: Mesh | null = null;
    if (hasRamp) {
      const rampInst = assets?.instantiate('train_ramp', `ramp_${id}`, {
        doNotInstantiate: true,
        enableBlending: false,
        shadowGen: this.shadowGen,
      });
      if (rampInst) {
        // train_ramp.glb spans z = -RAMP_LENGTH (bottom) to z = 0 (top at train front)
        rampInst.root.position.set(0, 0, -halfLen);
        rampInst.root.parent = root;
        ramp = (rampInst.meshes[0] as Mesh) ?? null;
      } else {
        ramp = createFallbackRampMesh(`ramp_${id}`, w, h, CONFIG.RAMP_LENGTH, this.scene);
        ramp.position.set(0, 0, -halfLen - CONFIG.RAMP_LENGTH);
        ramp.material = this.mats.getToon('#f59e0b', 0.16);
        ramp.parent = root;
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
      moving: direction !== 0,
      direction,
      speed: 0,
      disabled: false,
      warned: false,
      roofCoins: [],
    };
  }
}

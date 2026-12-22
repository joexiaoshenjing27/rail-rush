import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { CONFIG } from '../core/Config';
import { MaterialLibrary, applyToonOutline } from '../render/Materials';
import { AssetLoader } from '../render/AssetLoader';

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

  create(hasRamp: boolean, moving: boolean): TrainEntity {
    const id = this.counter++;
    const root = new TransformNode(`train_${id}`, this.scene);

    const w = CONFIG.TRAIN_WIDTH;
    const h = CONFIG.TRAIN_HEIGHT;
    const len = CONFIG.TRAIN_LENGTH;
    const halfLen = len / 2;

    const assets = AssetLoader.getForScene(this.scene);
    const liveryMat = this.mats.trainMaterials[id % this.mats.trainMaterials.length];

    // =========================================
    // 1. BLENDER-SCULPTED AERODYNAMIC SUBWAY CAR
    // =========================================
    let body: Mesh;
    const trainInst = assets?.instantiate('train', `train_${id}`, {
      doNotInstantiate: true,
      enableBlending: false,
      shadowGen: this.shadowGen,
    });

    if (trainInst) {
      trainInst.root.parent = root;
      const bodyMesh = trainInst.meshes.find((m) => m.name.endsWith('TrainBody')) as Mesh | undefined;
      if (bodyMesh) {
        bodyMesh.material = liveryMat;
        body = bodyMesh;
      } else {
        body = (trainInst.meshes[0] as Mesh) ?? MeshBuilder.CreateBox(`trainBodyFb_${id}`, { width: w, height: h, depth: len }, this.scene);
      }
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
    // 2. ONCOMING TRAIN HEADLIGHT CONE & ROOF WARNING BEACON
    // =========================================
    let beam: Mesh | null = null;
    if (moving) {
      const darkSteel = this.mats.getToon('#1e293b', 0.1);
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
      moving,
      speed: 0,
      disabled: false,
      warned: false,
    };
  }
}

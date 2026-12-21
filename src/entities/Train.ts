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
function createRampMesh(name: string, width: number, height: number, length: number, scene: Scene): Mesh {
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

    const body = MeshBuilder.CreateBox(`trainBody_${id}`, { width: w, height: h, depth: len }, this.scene);
    body.position.y = h / 2;
    body.material = this.mats.trainMaterials[id % this.mats.trainMaterials.length];
    body.parent = root;
    applyToonOutline(body, 0.03);
    this.shadowGen?.addShadowCaster(body);

    // Roof cap
    const roof = MeshBuilder.CreateBox(`trainRoof_${id}`, { width: w + 0.04, height: 0.14, depth: len + 0.04 }, this.scene);
    roof.position.y = h - 0.05;
    roof.material = this.mats.getToon('#cbd5e1', 0.12);
    roof.parent = root;

    // Front face (-Z side, facing player running +Z)
    const windshield = MeshBuilder.CreateBox(`trainWind_${id}`, { width: w * 0.72, height: 0.85, depth: 0.08 }, this.scene);
    windshield.position.set(0, 2.3, -len / 2 - 0.02);
    windshield.material = this.mats.getToon('#0f172a', 0.05);
    windshield.parent = root;

    // Headlights
    const lightMat = moving ? this.mats.createGlow('#fef08a') : this.mats.getToon('#fde047', 0.3);
    const hlL = MeshBuilder.CreateBox(`hlL_${id}`, { width: 0.34, height: 0.24, depth: 0.1 }, this.scene);
    hlL.position.set(-0.62, 1.0, -len / 2 - 0.04);
    hlL.material = lightMat;
    hlL.parent = root;

    const hlR = MeshBuilder.CreateBox(`hlR_${id}`, { width: 0.34, height: 0.24, depth: 0.1 }, this.scene);
    hlR.position.set(0.62, 1.0, -len / 2 - 0.04);
    hlR.material = lightMat;
    hlR.parent = root;

    let beam: Mesh | null = null;
    if (moving) {
      beam = MeshBuilder.CreateCylinder(
        `beam_${id}`,
        { diameterTop: 0.2, diameterBottom: 2.3, height: 4.6, tessellation: 10 },
        this.scene
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.set(0, 1.0, -len / 2 - 2.3);
      beam.material = this.mats.createGlow('#fef08a', 0.2);
      beam.parent = root;
    }

    let ramp: Mesh | null = null;
    if (hasRamp) {
      ramp = createRampMesh(`ramp_${id}`, w, h, CONFIG.RAMP_LENGTH, this.scene);
      ramp.position.set(0, 0, -len / 2 - CONFIG.RAMP_LENGTH);
      ramp.material = this.mats.getToon('#f59e0b', 0.16);
      ramp.parent = root;
      applyToonOutline(ramp, 0.025);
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

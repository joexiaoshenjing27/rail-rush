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
  | 'key';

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

    // Master coin mesh (no outline for instanced performance)
    this.coinMaster = MeshBuilder.CreateCylinder(
      'coinMaster',
      { diameter: 0.84, height: 0.14, tessellation: 14 },
      scene
    );
    this.coinMaster.rotation.x = Math.PI / 2;
    this.coinMaster.bakeCurrentTransformIntoVertices();
    this.coinMaster.material = mats.getToon('#ffd13b', 0.35);
    this.coinMaster.isVisible = false;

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
      const red = this.mats.getToon('#ef4444', 0.25);
      const silver = this.mats.getToon('#e2e8f0', 0.2);
      const l = MeshBuilder.CreateBox(`mL_${id}`, { width: 0.22, height: 0.65, depth: 0.22 }, this.scene);
      l.position.set(-0.28, 0.1, 0);
      l.material = red;
      l.parent = root;
      const r = MeshBuilder.CreateBox(`mR_${id}`, { width: 0.22, height: 0.65, depth: 0.22 }, this.scene);
      r.position.set(0.28, 0.1, 0);
      r.material = red;
      r.parent = root;
      const b = MeshBuilder.CreateBox(`mB_${id}`, { width: 0.78, height: 0.22, depth: 0.22 }, this.scene);
      b.position.set(0, -0.22, 0);
      b.material = red;
      b.parent = root;
      const t1 = MeshBuilder.CreateBox(`mT1_${id}`, { width: 0.24, height: 0.18, depth: 0.24 }, this.scene);
      t1.position.set(-0.28, 0.46, 0);
      t1.material = silver;
      t1.parent = root;
      const t2 = MeshBuilder.CreateBox(`mT2_${id}`, { width: 0.24, height: 0.18, depth: 0.24 }, this.scene);
      t2.position.set(0.28, 0.46, 0);
      t2.material = silver;
      t2.parent = root;
    } else if (type === 'jetpack') {
      const mat = this.mats.getToon('#f97316', 0.3);
      const l = MeshBuilder.CreateCylinder(`jpL_${id}`, { diameter: 0.34, height: 0.76, tessellation: 10 }, this.scene);
      l.position.x = -0.22;
      l.material = mat;
      l.parent = root;
      const r = MeshBuilder.CreateCylinder(`jpR_${id}`, { diameter: 0.34, height: 0.76, tessellation: 10 }, this.scene);
      r.position.x = 0.22;
      r.material = mat;
      r.parent = root;
    } else if (type === 'sneakers') {
      const sole = MeshBuilder.CreateBox(`snS_${id}`, { width: 0.45, height: 0.22, depth: 0.78 }, this.scene);
      sole.position.y = -0.18;
      sole.material = this.mats.getToon('#ffffff', 0.2);
      sole.parent = root;
      const upper = MeshBuilder.CreateBox(`snU_${id}`, { width: 0.42, height: 0.36, depth: 0.56 }, this.scene);
      upper.position.set(0, 0.08, -0.06);
      upper.material = this.mats.getToon('#22c55e', 0.28);
      upper.parent = root;
      applyToonOutline(upper, 0.025);
    } else if (type === 'multiplier') {
      const gem = MeshBuilder.CreatePolyhedron(`mult_${id}`, { type: 1, size: 0.46 }, this.scene);
      gem.material = this.mats.getToon('#38bdf8', 0.4);
      gem.parent = root;
      applyToonOutline(gem, 0.025);
    } else if (type === 'mystery') {
      const box = MeshBuilder.CreateBox(`mys_${id}`, { size: 0.74 }, this.scene);
      box.material = this.mats.getToon('#a855f7', 0.3);
      box.parent = root;
      applyToonOutline(box, 0.03);
      const ribbon = MeshBuilder.CreateBox(`mysR_${id}`, { width: 0.78, height: 0.16, depth: 0.78 }, this.scene);
      ribbon.material = this.mats.getToon('#facc15', 0.25);
      ribbon.parent = root;
    } else if (type === 'key') {
      const mat = this.mats.getToon('#22d3ee', 0.42);
      const ring = MeshBuilder.CreateTorus(`keyR_${id}`, { diameter: 0.46, thickness: 0.13, tessellation: 14 }, this.scene);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.28;
      ring.material = mat;
      ring.parent = root;
      const shaft = MeshBuilder.CreateBox(`keyS_${id}`, { width: 0.12, height: 0.56, depth: 0.12 }, this.scene);
      shaft.position.y = -0.14;
      shaft.material = mat;
      shaft.parent = root;
      const tooth = MeshBuilder.CreateBox(`keyT_${id}`, { width: 0.24, height: 0.1, depth: 0.12 }, this.scene);
      tooth.position.set(0.12, -0.32, 0);
      tooth.material = mat;
      tooth.parent = root;
    } else {
      const deck = MeshBuilder.CreateBox(`hb_${id}`, { width: 0.52, height: 0.1, depth: 1.05 }, this.scene);
      deck.rotation.x = 0.35;
      deck.material = this.mats.getToon('#ec4899', 0.3);
      deck.parent = root;
      applyToonOutline(deck, 0.025);
    }

    return { root, type, x, y, z, collected: false };
  }
}

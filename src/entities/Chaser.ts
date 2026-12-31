import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { MaterialLibrary } from '../render/Materials';
import { AssetLoader, type InstantiatedModel } from '../render/AssetLoader';

export class ChaserEntity {
  public root: TransformNode;
  private chaserModel: InstantiatedModel | null = null;
  private droneModel: InstantiatedModel | null = null;
  private currentAnimName: string | null = null;
  private currentAnim: AnimationGroup | null = null;

  private drone: TransformNode;

  private zOffset = -2.4; // Behind player (-Z is behind in +Z forward world)
  private targetOffset = -2.4;
  private phase = 0;
  private isCaughtState = false;

  constructor(scene: Scene, mats: MaterialLibrary) {
    this.root = new TransformNode('chaserRoot', scene);

    const assets = AssetLoader.getForScene(scene);

    // =========================================
    // 1. BLENDER-SCULPTED PATROL SECURITY BOT
    // =========================================
    this.chaserModel =
      assets?.instantiate('chaser', 'chaserBot', {
        doNotInstantiate: true,
        enableBlending: true,
        blendingSpeed: 0.16,
      }) ?? null;

    if (this.chaserModel) {
      this.chaserModel.root.parent = this.root;
      this._playAnim('Idle', true, 1.0);
    } else {
      // Minimal fallback if GLB unavailable
      const body = MeshBuilder.CreateCapsule(
        'chFallback',
        { height: 1.85, radius: 0.42, tessellation: 12 },
        scene
      );
      body.position.y = 0.92;
      body.material = mats.getToon('#1e3a8a', 0.14);
      body.parent = this.root;
    }

    // =========================================
    // 2. BLENDER-SCULPTED CHUNKY GUARD DOG (runs on ground beside the Inspector!)
    // =========================================
    this.drone = new TransformNode('chGuardDog', scene);
    this.drone.position.set(1.02, 0, 0.48);
    this.drone.parent = this.root;

    this.droneModel =
      assets?.instantiate('drone', 'chaserDog', {
        doNotInstantiate: true,
        enableBlending: false,
      }) ?? null;

    if (this.droneModel) {
      this.droneModel.root.parent = this.drone;
    } else {
      const fb = MeshBuilder.CreateSphere('chDogFb', { diameter: 0.48, segments: 10 }, scene);
      fb.position.y = 0.28;
      fb.material = mats.getToon('#d97706', 0.14);
      fb.parent = this.drone;
    }
  }

  private _playAnim(name: string, loop: boolean, speedRatio = 1.0): void {
    if (!this.chaserModel) return;
    if (this.currentAnimName === name && this.currentAnim) {
      this.currentAnim.speedRatio = speedRatio;
      return;
    }
    const next = this.chaserModel.getAnimation(name);
    if (!next) return;
    if (this.currentAnim && this.currentAnim !== next) {
      this.currentAnim.stop();
    }
    next.enableBlending = true;
    next.blendingSpeed = 0.16;
    next.start(loop, speedRatio);
    this.currentAnim = next;
    this.currentAnimName = name;
  }

  resetIntro(): void {
    this.zOffset = -2.2;
    this.targetOffset = -2.2;
    this.isCaughtState = false;
  }

  setChaseClose(): void {
    this.targetOffset = -2.0;
    this.isCaughtState = false;
  }

  setRetreat(): void {
    this.targetOffset = -9.0;
    this.isCaughtState = false;
  }

  setCaught(): void {
    this.targetOffset = -1.15;
    this.isCaughtState = true;
  }

  update(
    dt: number,
    speed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    hideForJetpack: boolean
  ): void {
    const effectiveSpeed = Math.max(speed, 4.5);
    this.phase += dt * (effectiveSpeed * 0.78);
    this.zOffset += (this.targetOffset - this.zOffset) * Math.min(1, dt * 3.2);

    this.root.position.x += (playerX - this.root.position.x) * Math.min(1, dt * 6.5);
    this.root.position.y = playerY * 0.25;
    this.root.position.z = playerZ + this.zOffset;

    const isIdle = speed <= 0.01;
    if (this.isCaughtState) {
      this._playAnim('Caught', false, 1.1);
    } else if (isIdle) {
      this._playAnim('Idle', true, 1.0);
    } else {
      const runRatio = Math.max(0.95, Math.min(2.0, speed / 14.5));
      this._playAnim('Run', true, runRatio);
    }

    // Guard dog lively bounding run right on the ground beside the Inspector!
    const dogHop = isIdle ? Math.abs(Math.sin(this.phase * 0.45)) * 0.04 : Math.abs(Math.sin(this.phase * 1.35)) * 0.22;
    this.drone.position.y = dogHop;
    this.drone.rotation.x = isIdle ? 0 : Math.sin(this.phase * 1.35) * 0.16;
    this.drone.rotation.z = Math.sin(this.phase * 0.65) * 0.08;

    this.root.setEnabled(!hideForJetpack && this.zOffset > -8.2);
  }
}

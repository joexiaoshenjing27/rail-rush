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
  private dogAnimName: string | null = null;
  private dogAnim: AnimationGroup | null = null;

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
        enableBlending: true,
        blendingSpeed: 0.16,
      }) ?? null;

    if (this.droneModel) {
      this.droneModel.root.parent = this.drone;
      this._playDogAnim('Idle', true, 1.0);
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
      next.enableBlending = true;
      next.blendingSpeed = 0.16;
    } else {
      next.enableBlending = false;
    }
    next.start(loop, speedRatio);
    this.currentAnim = next;
    this.currentAnimName = name;
  }

  private _playDogAnim(name: string, loop: boolean, speedRatio = 1.0): void {
    if (!this.droneModel) return;
    if (this.dogAnimName === name && this.dogAnim) {
      this.dogAnim.speedRatio = speedRatio;
      return;
    }
    const next = this.droneModel.getAnimation(name);
    if (!next) return;
    if (this.dogAnim && this.dogAnim !== next) {
      this.dogAnim.stop();
      next.enableBlending = true;
      next.blendingSpeed = 0.16;
    } else {
      next.enableBlending = false;
    }
    next.start(loop, speedRatio);
    this.dogAnim = next;
    this.dogAnimName = name;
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
      this._playAnim('Caught', true, 1.05);
    } else if (isIdle) {
      this._playAnim('Idle', true, 0.95);
    } else {
      const runRatio = Math.max(1.05, Math.min(1.58, 1.12 + (speed - 15) * 0.022));
      this._playAnim('Run', true, runRatio);
    }

    // Guard dog plays real skeletal Gallop (Run) / Idle animations beside the Inspector!
    if (isIdle) {
      this._playDogAnim('Idle', true, 1.0);
      this.drone.position.y = 0;
      this.drone.rotation.x = 0;
      this.drone.rotation.z = 0;
    } else {
      const dogRunRatio = Math.max(1.1, Math.min(2.4, speed / 12.0));
      this._playDogAnim('Run', true, dogRunRatio);
      this.drone.position.y = 0;
      this.drone.rotation.x = 0;
      this.drone.rotation.z = Math.sin(this.phase * 0.65) * 0.04;
    }

    this.root.setEnabled(!hideForJetpack && this.zOffset > -8.2);
  }
}

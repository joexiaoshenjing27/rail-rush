import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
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

  private sirenBlue: Mesh;
  private sirenRed: Mesh;

  private drone: TransformNode;
  private rotorL: AbstractMesh | null = null;
  private rotorR: AbstractMesh | null = null;
  private searchlight: Mesh;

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

    // Flashing Police Strobe Halo Domes above cap
    const blueGlow = mats.createGlow('#38bdf8');
    const redGlow = mats.createGlow('#ef4444');

    this.sirenBlue = MeshBuilder.CreateSphere('chSirenFlashB', { diameter: 0.18, segments: 8 }, scene);
    this.sirenBlue.position.set(-0.13, 2.08, -0.02);
    this.sirenBlue.material = blueGlow;
    this.sirenBlue.parent = this.root;

    this.sirenRed = MeshBuilder.CreateSphere('chSirenFlashR', { diameter: 0.18, segments: 8 }, scene);
    this.sirenRed.position.set(0.13, 2.08, -0.02);
    this.sirenRed.material = redGlow;
    this.sirenRed.parent = this.root;
    this.sirenRed.isVisible = false;

    // =========================================
    // 2. BLENDER-SCULPTED TWIN-ROTOR SECURITY DRONE
    // =========================================
    this.drone = new TransformNode('chDrone', scene);
    this.drone.position.set(1.08, 2.12, 0.35);
    this.drone.parent = this.root;

    this.droneModel =
      assets?.instantiate('drone', 'chaserDrone', {
        doNotInstantiate: true,
        enableBlending: false,
      }) ?? null;

    if (this.droneModel) {
      this.droneModel.root.parent = this.drone;
      for (const m of this.droneModel.meshes) {
        if (m.name.endsWith('RotorL')) this.rotorL = m;
        else if (m.name.endsWith('RotorR')) this.rotorR = m;
      }
    } else {
      const fb = MeshBuilder.CreateSphere('chDroneFb', { diameter: 0.5, segments: 10 }, scene);
      fb.material = mats.getToon('#f1f5f9', 0.16);
      fb.parent = this.drone;
    }

    // Translucent sweeping searchlight cone
    this.searchlight = MeshBuilder.CreateCylinder(
      'chDroneLight',
      { diameterTop: 0.12, diameterBottom: 1.15, height: 2.25, tessellation: 16 },
      scene
    );
    this.searchlight.position.set(0, -0.96, 0.86);
    this.searchlight.rotation.x = -0.68;
    this.searchlight.material = mats.createGlow('#fef08a', 0.14);
    this.searchlight.parent = this.drone;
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

    // Drone hover, tilt, spinning twin rotors & sweeping searchlight
    this.drone.position.y = 2.12 + Math.sin(this.phase * 0.55) * 0.18;
    this.drone.rotation.z = Math.sin(this.phase * 0.35) * 0.12;
    this.drone.rotation.x = isIdle ? 0.06 : 0.18;
    if (this.rotorL) this.rotorL.rotation.y += dt * 34;
    if (this.rotorR) this.rotorR.rotation.y -= dt * 34;
    this.searchlight.rotation.z = Math.sin(this.phase * 0.4) * 0.18;

    // Alternating police strobe light bar
    const flash = Math.floor(this.phase * 2.8) % 2 === 0;
    this.sirenBlue.isVisible = flash;
    this.sirenRed.isVisible = !flash;

    this.root.setEnabled(!hideForJetpack && this.zOffset > -8.2);
  }
}

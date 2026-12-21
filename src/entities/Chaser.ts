import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { MaterialLibrary, applyToonOutline } from '../render/Materials';

export class ChaserEntity {
  public root: TransformNode;
  private leftLeg: Mesh;
  private rightLeg: Mesh;
  private drone: TransformNode;
  private rotor: Mesh;
  private sirenBlue: Mesh;
  private sirenRed: Mesh;

  private zOffset = -2.4; // Behind player (-Z is behind in +Z forward world)
  private targetOffset = -2.4;
  private phase = 0;

  constructor(scene: Scene, mats: MaterialLibrary) {
    this.root = new TransformNode('chaserRoot', scene);

    // Patrol Robot body
    const body = MeshBuilder.CreateBox('chBody', { width: 0.88, height: 0.98, depth: 0.62 }, scene);
    body.position.y = 1.06;
    body.material = mats.getToon('#334155', 0.12);
    body.parent = this.root;
    applyToonOutline(body, 0.025);

    const visor = MeshBuilder.CreateBox('chVisor', { width: 0.66, height: 0.2, depth: 0.12 }, scene);
    visor.position.set(0, 1.32, 0.3);
    visor.material = mats.createGlow('#ef4444');
    visor.parent = this.root;

    this.sirenBlue = MeshBuilder.CreateCylinder('chSirenB', { diameter: 0.28, height: 0.22, tessellation: 10 }, scene);
    this.sirenBlue.position.set(0, 1.68, 0);
    this.sirenBlue.material = mats.createGlow('#38bdf8');
    this.sirenBlue.parent = this.root;

    this.sirenRed = MeshBuilder.CreateCylinder('chSirenR', { diameter: 0.28, height: 0.22, tessellation: 10 }, scene);
    this.sirenRed.position.set(0, 1.68, 0);
    this.sirenRed.material = mats.createGlow('#ef4444');
    this.sirenRed.parent = this.root;
    this.sirenRed.isVisible = false;

    const legMat = mats.getToon('#1e293b', 0.1);
    this.leftLeg = MeshBuilder.CreateBox('chLLeg', { width: 0.24, height: 0.56, depth: 0.24 }, scene);
    this.leftLeg.position.set(-0.22, 0.34, 0);
    this.leftLeg.material = legMat;
    this.leftLeg.parent = this.root;

    this.rightLeg = MeshBuilder.CreateBox('chRLeg', { width: 0.24, height: 0.56, depth: 0.24 }, scene);
    this.rightLeg.position.set(0.22, 0.34, 0);
    this.rightLeg.material = legMat;
    this.rightLeg.parent = this.root;

    // Companion Hovering Drone
    this.drone = new TransformNode('chDrone', scene);
    this.drone.position.set(1.0, 2.05, 0.35);
    this.drone.parent = this.root;

    const core = MeshBuilder.CreateSphere('chDroneCore', { diameter: 0.56, segments: 10 }, scene);
    core.material = mats.getToon('#f59e0b', 0.2);
    core.parent = this.drone;
    applyToonOutline(core, 0.022);

    const eye = MeshBuilder.CreateSphere('chDroneEye', { diameter: 0.24, segments: 8 }, scene);
    eye.position.set(0, 0, 0.24);
    eye.material = mats.createGlow('#ef4444');
    eye.parent = this.drone;

    this.rotor = MeshBuilder.CreateBox('chRotor', { width: 0.8, height: 0.04, depth: 0.12 }, scene);
    this.rotor.position.y = 0.34;
    this.rotor.material = mats.getToon('#e2e8f0', 0.2);
    this.rotor.parent = this.drone;
  }

  resetIntro(): void {
    this.zOffset = -2.2;
    this.targetOffset = -2.2;
  }

  setChaseClose(): void {
    this.targetOffset = -2.0;
  }

  setRetreat(): void {
    this.targetOffset = -9.0;
  }

  setCaught(): void {
    this.targetOffset = -1.15;
  }

  update(dt: number, speed: number, playerX: number, playerY: number, playerZ: number, hideForJetpack: boolean): void {
    this.phase += dt * (speed * 0.78);
    this.zOffset += (this.targetOffset - this.zOffset) * Math.min(1, dt * 3.2);

    this.root.position.x += (playerX - this.root.position.x) * Math.min(1, dt * 6.5);
    this.root.position.y = playerY * 0.25;
    this.root.position.z = playerZ + this.zOffset;

    const swing = Math.sin(this.phase);
    this.leftLeg.rotation.x = swing * 0.8;
    this.rightLeg.rotation.x = -swing * 0.8;
    this.drone.position.y = 2.05 + Math.sin(this.phase * 0.6) * 0.2;
    this.rotor.rotation.y += dt * 26;

    const flash = Math.floor(this.phase * 2.5) % 2 === 0;
    this.sirenBlue.isVisible = flash;
    this.sirenRed.isVisible = !flash;

    this.root.setEnabled(!hideForJetpack && this.zOffset > -8.2);
  }
}

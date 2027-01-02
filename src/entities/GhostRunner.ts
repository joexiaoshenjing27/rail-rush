import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { AssetLoader, type InstantiatedModel } from '../render/AssetLoader';
import { CurvedWorldPlugin } from '../render/CurvedWorldPlugin';

export type GhostAnimCode = 0 | 1 | 2 | 3 | 4 | 5;
// 0=Run, 1=Jump, 2=Roll, 3=Jetpack, 4=Hoverboard, 5=Caught/Downed

const ANIM_NAMES: Record<GhostAnimCode, string> = {
  0: 'Run',
  1: 'Jump',
  2: 'Roll',
  3: 'Jetpack',
  4: 'Hoverboard',
  5: 'Caught',
};

const GHOST_COLORS = ['#22d3ee', '#f472b6', '#4ade80', '#facc15'];

function damp(cur: number, target: number, lambda: number, dt: number): number {
  const t = 1 - Math.exp(-lambda * Math.min(dt, 0.05));
  return cur + (target - cur) * t;
}

export class GhostRunner {
  public readonly id: string;
  public name: string;
  public charId: string;
  public root: TransformNode;
  public x = 0;
  public y = 0;
  public z = 0;
  public alive = true;
  public downed = false;
  public score = 0;
  public dist = 0;

  private targetX = 0;
  private targetY = 0;
  private targetZ = 0;
  private animCode: GhostAnimCode = 0;
  private glbModel: InstantiatedModel | null = null;
  private currentAnimName: string | null = null;
  private currentAnim: AnimationGroup | null = null;
  private clonedMats: StandardMaterial[] = [];

  private labelPlane: Mesh;
  private labelTex: DynamicTexture;
  private labelMat: StandardMaterial;
  private lastLabelText = '';
  private tintHex: string;

  constructor(
    scene: Scene,
    id: string,
    name: string,
    charId: string,
    colorIndex: number
  ) {
    this.id = id;
    this.name = name;
    this.charId = charId;
    this.tintHex = GHOST_COLORS[colorIndex % GHOST_COLORS.length];

    this.root = new TransformNode(`ghost_${id}`, scene);

    const assets = AssetLoader.getForScene(scene);
    const validChars = new Set(['kai', 'mia', 'leo', 'hana', 'zoe', 'rex']);
    const key = validChars.has(charId) ? charId : 'kai';
    this.glbModel =
      assets?.instantiate(key, `ghost_${id}_${key}`, {
        doNotInstantiate: true,
        enableBlending: true,
        blendingSpeed: 0.18,
      }) ?? null;

    const tint = Color3.FromHexString(this.tintHex);

    if (this.glbModel) {
      this.glbModel.root.parent = this.root;
      for (const m of this.glbModel.meshes) {
        m.isPickable = false;
        if (m.material && m.material instanceof StandardMaterial) {
          const clone = m.material.clone(`ghostMat_${id}_${m.name}`);
          clone.alpha = 0.56;
          clone.backFaceCulling = true;
          clone.diffuseColor = Color3.Lerp(clone.diffuseColor, tint, 0.42);
          clone.emissiveColor = tint.scale(0.32);
          clone.needDepthPrePass = false;
          new CurvedWorldPlugin(clone);
          m.material = clone;
          this.clonedMats.push(clone);
        }
      }
      this._playAnim('Run', true, 1.32);
    } else {
      const fb = MeshBuilder.CreateCapsule(`ghostFb_${id}`, { height: 1.7, radius: 0.34, tessellation: 10 }, scene);
      fb.position.y = 0.85;
      fb.isPickable = false;
      const mat = new StandardMaterial(`ghostFbMat_${id}`, scene);
      mat.diffuseColor = tint;
      mat.emissiveColor = tint.scale(0.4);
      mat.alpha = 0.55;
      new CurvedWorldPlugin(mat);
      fb.material = mat;
      fb.parent = this.root;
      this.clonedMats.push(mat);
    }

    // Compact billboard nameplate floating cleanly above head
    this.labelTex = new DynamicTexture(`ghostLblTex_${id}`, { width: 256, height: 64 }, scene, true);
    this.labelTex.hasAlpha = true;
    this.labelMat = new StandardMaterial(`ghostLblMat_${id}`, scene);
    this.labelMat.diffuseTexture = this.labelTex;
    this.labelMat.emissiveColor = Color3.White();
    this.labelMat.disableLighting = true;
    this.labelMat.useAlphaFromDiffuseTexture = true;
    this.labelMat.backFaceCulling = false;
    new CurvedWorldPlugin(this.labelMat);

    this.labelPlane = MeshBuilder.CreatePlane(`ghostLbl_${id}`, { width: 1.85, height: 0.46 }, scene);
    this.labelPlane.position.set(0, 2.25, 0);
    this.labelPlane.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.labelPlane.isPickable = false;
    this.labelPlane.material = this.labelMat;
    this.labelPlane.parent = this.root;

    this.setLabel(name);
  }

  setLabel(text: string): void {
    if (text === this.lastLabelText) return;
    this.lastLabelText = text;
    const ctx = this.labelTex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 256, 64);

    // Compact dark pill with player tint border
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.strokeStyle = this.tintHex;
    ctx.lineWidth = 5;
    const r = 24;
    ctx.beginPath();
    ctx.moveTo(12 + r, 8);
    ctx.lineTo(244 - r, 8);
    ctx.quadraticCurveTo(244, 8, 244, 8 + r);
    ctx.lineTo(244, 56 - r);
    ctx.quadraticCurveTo(244, 56, 244 - r, 56);
    ctx.lineTo(12 + r, 56);
    ctx.quadraticCurveTo(12, 56, 12, 56 - r);
    ctx.lineTo(12, 8 + r);
    ctx.quadraticCurveTo(12, 8, 12 + r, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.font = 'bold 26px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const clipped = text.length > 14 ? `${text.slice(0, 13)}…` : text;
    ctx.fillText(clipped, 128, 33);
    this.labelTex.update();
  }

  setTargetState(
    x: number,
    y: number,
    z: number,
    anim: GhostAnimCode,
    score: number,
    dist: number,
    alive: boolean,
    downed = false,
    snap = false
  ): void {
    this.targetX = x;
    this.targetY = y;
    this.targetZ = z;
    this.animCode = anim;
    this.score = score;
    this.dist = dist;
    this.alive = alive;
    this.downed = downed;

    if (snap) {
      this.x = x;
      this.y = y;
      this.z = z;
      this.root.position.set(x, y, z);
    }
  }

  private _playAnim(name: string, loop: boolean, speedRatio: number): void {
    if (!this.glbModel) return;
    if (this.currentAnimName === name && this.currentAnim) {
      this.currentAnim.speedRatio = speedRatio;
      return;
    }
    const next = this.glbModel.getAnimation(name);
    if (!next) return;
    if (this.currentAnim && this.currentAnim !== next) {
      this.currentAnim.stop();
    }
    next.start(loop, speedRatio, next.from, next.to, false);
    this.currentAnimName = name;
    this.currentAnim = next;
  }

  update(dt: number, localPlayerZ: number): void {
    this.x = damp(this.x, this.targetX, 16, dt);
    this.y = damp(this.y, this.targetY, 16, dt);
    this.z = damp(this.z, this.targetZ, 16, dt);
    this.root.position.set(this.x, this.y, this.z);

    // Hide ghost if too far behind or ahead (beyond curve horizon) or eliminated
    const dz = this.z - localPlayerZ;
    const visible = (this.alive || this.downed) && dz > -28 && dz < 190;
    this.root.setEnabled(visible);
    if (!visible) return;

    const animName = ANIM_NAMES[this.animCode] ?? 'Run';
    const loop = animName === 'Run' || animName === 'Jetpack' || animName === 'Hoverboard';
    const ratio = animName === 'Run' ? 1.32 : 1.0;
    this._playAnim(animName, loop, ratio);
  }

  dispose(): void {
    this.glbModel?.dispose();
    this.labelPlane.dispose(false, false);
    this.labelMat.dispose(false, false);
    this.labelTex.dispose();
    for (const m of this.clonedMats) {
      m.dispose(false, false);
    }
    this.clonedMats = [];
    this.root.dispose(false, false);
  }
}

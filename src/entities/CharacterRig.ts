import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { CONFIG, type CharacterDef } from '../core/Config';
import { MaterialLibrary } from '../render/Materials';
import { AssetLoader, type InstantiatedModel } from '../render/AssetLoader';

export interface RigAnimState {
  dt: number;
  speed: number;
  vy: number;
  isGrounded: boolean;
  isRolling: boolean;
  isJetpack: boolean;
  hasSneakers: boolean;
  hasHoverboard: boolean;
  stumbleTimer: number;
  caughtAnim: number;
  leanX: number;
  flipProgress: number; // 0..1 during sneakers jump flip
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  const t = 1 - Math.exp(-lambda * Math.min(dt, 0.05));
  return current + (target - current) * t;
}

export class CharacterRig {
  public root: TransformNode;
  private modelPivot: TransformNode;
  private glbModel: InstantiatedModel | null = null;
  private currentAnimName: string | null = null;
  private currentAnim: AnimationGroup | null = null;

  // Fallback minimal mesh if GLB unavailable
  private fallbackBody: Mesh | null = null;

  // Powerup accessories & VFX
  private boardNode: TransformNode;
  private jetpackNode: TransformNode;
  private sneakerAura: TransformNode;
  private jetFlameL: ParticleSystem;
  private jetFlameR: ParticleSystem;

  // Procedural polish state (banking, landing squash, hover bob)
  private runPhase = 0;
  private wasGrounded = true;
  private landSquash = 0;

  constructor(
    scene: Scene,
    mats: MaterialLibrary,
    charDef: CharacterDef,
    shadowGen: ShadowGenerator | null
  ) {
    this.root = new TransformNode('playerRigRoot', scene);
    this.modelPivot = new TransformNode('playerModelPivot', scene);
    this.modelPivot.parent = this.root;

    const assets = AssetLoader.getForScene(scene);
    const validChars = new Set(['kai', 'mia', 'leo', 'hana', 'zoe', 'rex']);
    const key = validChars.has(charDef.id) ? charDef.id : 'kai';
    this.glbModel =
      assets?.instantiate(key, `player_${key}`, {
        doNotInstantiate: true,
        enableBlending: true,
        blendingSpeed: 0.16,
        shadowGen,
      }) ?? null;

    if (this.glbModel) {
      this.glbModel.root.parent = this.modelPivot;
      this._playAnim('Idle', true, 1.0);
    } else {
      // Minimal crash-safe fallback if GLB was not preloaded
      const fb = MeshBuilder.CreateCapsule(
        'pFallback',
        { height: 1.7, radius: 0.34, tessellation: 12 },
        scene
      );
      fb.position.y = 0.85;
      fb.material = mats.getToon(charDef.colors.jacket, 0.16);
      fb.parent = this.modelPivot;
      shadowGen?.addShadowCaster(fb);
      this.fallbackBody = fb;
    }

    const darkMat = mats.getToon('#1e293b', 0.1);
    const metalMat = mats.getToon('#cbd5e1', 0.18);

    // =========================================
    // SUPER SNEAKERS GLOWING AURA & WINGS (at feet)
    // =========================================
    this.sneakerAura = new TransformNode('pSneakerAura', scene);
    this.sneakerAura.parent = this.modelPivot;
    const sneakerGlowMat = mats.createGlow('#4ade80', 0.85);
    const wingMat = mats.getToon('#fef08a', 0.34);

    for (const side of [-1, 1]) {
      const ring = MeshBuilder.CreateTorus(
        `pSnRing_${side}`,
        { diameter: 0.36, thickness: 0.055, tessellation: 14 },
        scene
      );
      ring.position.set(side * 0.16, 0.08, 0.05);
      ring.material = sneakerGlowMat;
      ring.parent = this.sneakerAura;

      const wing = MeshBuilder.CreateBox(
        `pSnWing_${side}`,
        { width: 0.04, height: 0.16, depth: 0.3 },
        scene
      );
      wing.position.set(side * 0.34, 0.18, -0.02);
      wing.rotation.set(0.32, side * 0.25, side * -0.22);
      wing.material = wingMat;
      wing.parent = this.sneakerAura;
    }
    this.sneakerAura.setEnabled(false);

    // =========================================
    // SLEEK CURVED HOVERBOARD
    // =========================================
    this.boardNode = new TransformNode('pBoard', scene);
    this.boardNode.parent = this.root;

    const deck = MeshBuilder.CreateCapsule(
      'pBoardDeck',
      { height: 1.66, radius: 0.33, tessellation: 16, subdivisions: 6 },
      scene
    );
    deck.rotation.x = Math.PI / 2;
    deck.scaling.set(1, 1, 0.17);
    deck.position.y = 0.11;
    deck.material = mats.getToon('#22d3ee', 0.28);
    deck.parent = this.boardNode;
    shadowGen?.addShadowCaster(deck);

    const grip = MeshBuilder.CreateCapsule(
      'pBoardGrip',
      { height: 1.24, radius: 0.23, tessellation: 12 },
      scene
    );
    grip.rotation.x = Math.PI / 2;
    grip.scaling.set(1, 1, 0.14);
    grip.position.y = 0.145;
    grip.material = darkMat;
    grip.parent = this.boardNode;

    for (const dir of [-1, 1]) {
      const tip = MeshBuilder.CreateSphere(
        `pBoardTip_${dir}`,
        { diameterX: 0.5, diameterY: 0.085, diameterZ: 0.34, segments: 12 },
        scene
      );
      tip.position.set(0, 0.15, dir * 0.74);
      tip.rotation.x = dir * -0.28;
      tip.material = mats.getToon('#ec4899', 0.3);
      tip.parent = this.boardNode;
    }

    const thrusterMat = mats.createGlow('#fde047');
    for (const tz of [-0.42, 0.42]) {
      const ring = MeshBuilder.CreateTorus(
        `pBoardRing_${tz}`,
        { diameter: 0.35, thickness: 0.055, tessellation: 16 },
        scene
      );
      ring.position.set(0, 0.04, tz);
      ring.material = thrusterMat;
      ring.parent = this.boardNode;
    }
    this.boardNode.setEnabled(false);

    // =========================================
    // DETAILED TWIN-TANK JETPACK + FLAME PARTICLES
    // =========================================
    this.jetpackNode = new TransformNode('pJetpack', scene);
    this.jetpackNode.position.set(0, 1.15, -0.26);
    this.jetpackNode.rotation.x = 0.52;
    this.jetpackNode.parent = this.modelPivot;

    const tankMat = mats.getToon('#f97316', 0.22);
    const nozzleMat = mats.getToon('#334155', 0.14);
    const nozzleGlowMat = mats.createGlow('#38bdf8');

    const bridge = MeshBuilder.CreateBox(
      'pJetBridge',
      { width: 0.34, height: 0.2, depth: 0.12 },
      scene
    );
    bridge.material = metalMat;
    bridge.parent = this.jetpackNode;

    const makeTank = (side: -1 | 1): Mesh => {
      const tag = side < 0 ? 'L' : 'R';
      const tank = MeshBuilder.CreateCapsule(
        `pTank${tag}`,
        { height: 0.58, radius: 0.12, tessellation: 14 },
        scene
      );
      tank.position.x = side * 0.165;
      tank.material = tankMat;
      tank.parent = this.jetpackNode;
      shadowGen?.addShadowCaster(tank);

      const band = MeshBuilder.CreateTorus(
        `pTankBand${tag}`,
        { diameter: 0.24, thickness: 0.034, tessellation: 14 },
        scene
      );
      band.position.set(side * 0.165, 0.04, 0);
      band.material = darkMat;
      band.parent = this.jetpackNode;

      const nozzle = MeshBuilder.CreateCylinder(
        `pNozzle${tag}`,
        { diameterTop: 0.125, diameterBottom: 0.19, height: 0.15, tessellation: 12 },
        scene
      );
      nozzle.position.set(side * 0.165, -0.31, 0);
      nozzle.material = nozzleMat;
      nozzle.parent = this.jetpackNode;

      const core = MeshBuilder.CreateSphere(
        `pNozzleCore${tag}`,
        { diameter: 0.13, segments: 8 },
        scene
      );
      core.position.set(side * 0.165, -0.37, 0);
      core.material = nozzleGlowMat;
      core.parent = this.jetpackNode;

      return tank;
    };

    const tankL = makeTank(-1);
    const tankR = makeTank(1);
    this.jetpackNode.setEnabled(false);

    const flameTex = new DynamicTexture('jetFlameTex', { width: 32, height: 32 }, scene, false);
    const fCtx = flameTex.getContext();
    const grad = fCtx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(56,189,248,0.92)');
    grad.addColorStop(1, 'rgba(56,189,248,0)');
    fCtx.fillStyle = grad;
    fCtx.fillRect(0, 0, 32, 32);
    flameTex.hasAlpha = true;
    flameTex.update();

    const makeFlame = (name: string, emitterMesh: Mesh): ParticleSystem => {
      const ps = new ParticleSystem(name, 55, scene);
      ps.particleTexture = flameTex;
      ps.emitter = emitterMesh;
      ps.minEmitBox = new Vector3(-0.03, -0.36, -0.03);
      ps.maxEmitBox = new Vector3(0.03, -0.36, 0.03);
      ps.minSize = 0.16;
      ps.maxSize = 0.36;
      ps.minLifeTime = 0.12;
      ps.maxLifeTime = 0.24;
      ps.emitRate = 90;
      ps.direction1 = new Vector3(-0.35, -4.5, -1.8);
      ps.direction2 = new Vector3(0.35, -6.5, -0.6);
      ps.color1 = new Color4(0.22, 0.78, 0.99, 1);
      ps.color2 = new Color4(0.99, 0.88, 0.28, 1);
      ps.colorDead = new Color4(0.2, 0.5, 1, 0);
      return ps;
    };

    this.jetFlameL = makeFlame('jetFlameL', tankL);
    this.jetFlameR = makeFlame('jetFlameR', tankR);
  }

  private _playAnim(name: string, loop: boolean, speedRatio = 1.0, snap = false): void {
    if (!this.glbModel) return;
    if (this.currentAnimName === name && this.currentAnim && !snap) {
      this.currentAnim.speedRatio = speedRatio;
      return;
    }
    const next = this.glbModel.getAnimation(name);
    if (!next) return;
    if (this.currentAnim && this.currentAnim !== next) {
      this.currentAnim.stop();
      next.enableBlending = !snap;
      next.blendingSpeed = 0.18;
    } else {
      if (snap) next.stop();
      next.enableBlending = false;
    }
    next.start(loop, speedRatio);
    this.currentAnim = next;
    this.currentAnimName = name;
  }

  /** Restart Roll immediately from frame 0 with zero slow-blend drift */
  restartRoll(): void {
    if (!this.glbModel) return;
    const rollAg = this.glbModel.getAnimation('Roll');
    const rawSpan = rollAg ? Math.max(0.25, rollAg.to - rollAg.from) : 1.1;
    const clipSec = rawSpan > 12 ? rawSpan / 30 : rawSpan;
    const ratio = Math.max(1.2, Math.min(2.2, clipSec / CONFIG.ROLL_DURATION));
    this._playAnim('Roll', false, ratio, true);
  }

  /** Lively idle animation on the title screen */
  updateIdle(dt: number): void {
    this.boardNode.setEnabled(false);
    this.jetpackNode.setEnabled(false);
    this.sneakerAura.setEnabled(false);
    if (this.jetFlameL.isStarted()) {
      this.jetFlameL.stop();
      this.jetFlameR.stop();
    }

    this.modelPivot.position.y = damp(this.modelPivot.position.y, 0, 12, dt);
    this.modelPivot.rotation.set(0, 0, damp(this.modelPivot.rotation.z, 0, 12, dt));
    this.modelPivot.scaling.set(1, 1, 1);

    this._playAnim('Idle', true, 1.0);
  }

  update(s: RigAnimState): void {
    const dt = s.dt;

    // Landing squash-and-stretch trigger
    if (s.isGrounded && !this.wasGrounded && !s.isJetpack) {
      this.landSquash = 1.0;
    }
    this.wasGrounded = s.isGrounded;
    if (this.landSquash > 0) {
      this.landSquash = Math.max(0, this.landSquash - dt * 5.8);
    }

    if (s.speed <= 0.01 && s.caughtAnim <= 0 && !s.isJetpack && !s.isRolling) {
      this.updateIdle(dt);
      return;
    }

    this.runPhase += dt * (s.speed * 0.74);

    this.boardNode.setEnabled(s.hasHoverboard && !s.isJetpack);
    this.jetpackNode.setEnabled(s.isJetpack);
    this.sneakerAura.setEnabled(s.hasSneakers && !s.isJetpack && !s.isRolling);

    if (s.isJetpack) {
      if (!this.jetFlameL.isStarted()) {
        this.jetFlameL.start();
        this.jetFlameR.start();
      }
    } else if (this.jetFlameL.isStarted()) {
      this.jetFlameL.stop();
      this.jetFlameR.stop();
    }

    // Subtle squash-and-stretch on landing
    const sq = Math.sin(this.landSquash * Math.PI) * 0.13;
    this.modelPivot.scaling.set(1 + sq * 0.55, 1 - sq, 1 + sq * 0.55);

    const leanZ = Math.max(-0.34, Math.min(0.34, -s.leanX * 0.17));
    this.modelPivot.rotation.z = damp(this.modelPivot.rotation.z, leanZ, 16, dt);

    if (s.caughtAnim > 0) {
      this.modelPivot.position.y = damp(this.modelPivot.position.y, 0, 14, dt);
      this._playAnim('Caught', false, 1.2);
      return;
    }

    if (s.isJetpack) {
      this.modelPivot.position.y = damp(
        this.modelPivot.position.y,
        Math.sin(this.runPhase * 0.45) * 0.08,
        12,
        dt
      );
      this._playAnim('Jetpack', true, 1.0);
      return;
    }

    if (s.isRolling) {
      this.modelPivot.position.y = 0;
      const rollAg = this.glbModel?.getAnimation('Roll');
      const rawSpan = rollAg ? Math.max(0.25, rollAg.to - rollAg.from) : 1.1;
      const clipSec = rawSpan > 12 ? rawSpan / 30 : rawSpan;
      const ratio = Math.max(1.2, Math.min(2.2, clipSec / CONFIG.ROLL_DURATION));
      if (this.currentAnimName !== 'Roll' || !this.currentAnim?.isPlaying) {
        this._playAnim('Roll', false, ratio, true);
      }
      return;
    }

    if (s.hasHoverboard) {
      const bob = Math.sin(this.runPhase * 0.65) * 0.05;
      this.boardNode.position.y = bob;
      this.boardNode.rotation.z = leanZ * 1.25;
      this.boardNode.rotation.x = Math.sin(this.runPhase * 0.45) * 0.05;
      this.modelPivot.position.y = damp(this.modelPivot.position.y, 0.14 + bob, 14, dt);
      this._playAnim('Hoverboard', true, 1.0);
      return;
    }

    this.modelPivot.position.y = damp(this.modelPivot.position.y, 0, 16, dt);

    if (!s.isGrounded) {
      if (s.flipProgress > 0) {
        this._playAnim('Flip', false, 0.96);
      } else if (s.vy > 0.5 || this.currentAnimName === 'Jump') {
        this._playAnim('Jump', false, 1.0);
      } else {
        this._playAnim('Fall', true, 1.0);
      }
      return;
    }

    // Brief stagger animation right after stumbling, then athletic sprint
    const isFreshStumble = s.stumbleTimer > CONFIG.STUMBLE_WINDOW_SEC - 0.65;
    if (isFreshStumble) {
      this._playAnim('Stumble', false, 1.25);
      return;
    }

    // Natural athletic sprint cadence scaling smoothly with speed (1.15x..1.65x; never blurry windmill!)
    const runRatio = Math.max(1.12, Math.min(1.65, 1.18 + (s.speed - CONFIG.BASE_SPEED) * 0.025));
    this._playAnim('Run', true, runRatio);

    if (this.fallbackBody) {
      this.fallbackBody.position.y = 0.85 + Math.abs(Math.cos(this.runPhase)) * 0.1;
    }
  }

  dispose(): void {
    this.jetFlameL.dispose();
    this.jetFlameR.dispose();
    this.glbModel?.dispose();
    this.root.dispose(false, false);
  }
}

import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import type { CharacterDef } from '../core/Config';
import { MaterialLibrary, applyToonOutline } from '../render/Materials';

export interface RigAnimState {
  dt: number;
  speed: number;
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

export class CharacterRig {
  public root: TransformNode;
  private hips: TransformNode;
  private leftArm: TransformNode;
  private rightArm: TransformNode;
  private leftLeg: TransformNode;
  private rightLeg: TransformNode;
  private boardNode: TransformNode;
  private jetpackNode: TransformNode;
  private sneakerGlowL: Mesh;
  private sneakerGlowR: Mesh;
  private jetFlameL: ParticleSystem;
  private jetFlameR: ParticleSystem;
  private runPhase = 0;

  constructor(
    scene: Scene,
    mats: MaterialLibrary,
    charDef: CharacterDef,
    shadowGen: ShadowGenerator | null
  ) {
    this.root = new TransformNode('playerRigRoot', scene);
    this.hips = new TransformNode('playerHips', scene);
    this.hips.parent = this.root;

    const c = charDef.colors;
    const jacketMat = mats.getToon(c.jacket, 0.18);
    const pantsMat = mats.getToon(c.pants, 0.12);
    const skinMat = mats.getToon(c.skin, 0.14);
    const capMat = mats.getToon(c.cap, 0.2);
    const shoeMat = mats.getToon(c.shoes, 0.22);
    const accentMat = mats.getToon(c.accent, 0.25);

    // Torso
    const torso = MeshBuilder.CreateBox('pTorso', { width: 0.64, height: 0.7, depth: 0.36 }, scene);
    torso.position.y = 1.06;
    torso.material = jacketMat;
    torso.parent = this.hips;
    applyToonOutline(torso, 0.025);
    shadowGen?.addShadowCaster(torso);

    const stripe = MeshBuilder.CreateBox('pStripe', { width: 0.66, height: 0.14, depth: 0.38 }, scene);
    stripe.position.y = 1.08;
    stripe.material = accentMat;
    stripe.parent = this.hips;

    // Head + Cap
    const head = MeshBuilder.CreateBox('pHead', { size: 0.46 }, scene);
    head.position.y = 1.62;
    head.material = skinMat;
    head.parent = this.hips;
    applyToonOutline(head, 0.022);
    shadowGen?.addShadowCaster(head);

    const cap = MeshBuilder.CreateBox('pCap', { width: 0.5, height: 0.2, depth: 0.5 }, scene);
    cap.position.y = 1.85;
    cap.material = capMat;
    cap.parent = this.hips;
    applyToonOutline(cap, 0.02);

    // Backwards cap brim (-Z is behind player)
    const brim = MeshBuilder.CreateBox('pBrim', { width: 0.44, height: 0.08, depth: 0.26 }, scene);
    brim.position.set(0, 1.77, -0.28);
    brim.material = capMat;
    brim.parent = this.hips;

    // Arms
    this.leftArm = new TransformNode('pLArm', scene);
    this.leftArm.position.set(-0.42, 1.32, 0);
    this.leftArm.parent = this.hips;
    const lArmMesh = MeshBuilder.CreateBox('pLArmM', { width: 0.18, height: 0.54, depth: 0.18 }, scene);
    lArmMesh.position.y = -0.24;
    lArmMesh.material = jacketMat;
    lArmMesh.parent = this.leftArm;
    applyToonOutline(lArmMesh, 0.02);

    this.rightArm = new TransformNode('pRArm', scene);
    this.rightArm.position.set(0.42, 1.32, 0);
    this.rightArm.parent = this.hips;
    const rArmMesh = MeshBuilder.CreateBox('pRArmM', { width: 0.18, height: 0.54, depth: 0.18 }, scene);
    rArmMesh.position.y = -0.24;
    rArmMesh.material = jacketMat;
    rArmMesh.parent = this.rightArm;
    applyToonOutline(rArmMesh, 0.02);

    // Legs + Shoes + Sneaker Glow
    const glowMat = mats.createGlow('#4ade80');
    this.leftLeg = new TransformNode('pLLeg', scene);
    this.leftLeg.position.set(-0.18, 0.72, 0);
    this.leftLeg.parent = this.hips;
    const lLegMesh = MeshBuilder.CreateBox('pLLegM', { width: 0.22, height: 0.58, depth: 0.22 }, scene);
    lLegMesh.position.y = -0.29;
    lLegMesh.material = pantsMat;
    lLegMesh.parent = this.leftLeg;
    applyToonOutline(lLegMesh, 0.02);
    const lShoe = MeshBuilder.CreateBox('pLShoe', { width: 0.25, height: 0.16, depth: 0.34 }, scene);
    lShoe.position.set(0, -0.58, 0.05);
    lShoe.material = shoeMat;
    lShoe.parent = this.leftLeg;
    this.sneakerGlowL = MeshBuilder.CreateBox('pLGlow', { width: 0.32, height: 0.09, depth: 0.42 }, scene);
    this.sneakerGlowL.position.set(0, -0.64, 0.05);
    this.sneakerGlowL.material = glowMat;
    this.sneakerGlowL.parent = this.leftLeg;
    this.sneakerGlowL.isVisible = false;

    this.rightLeg = new TransformNode('pRLeg', scene);
    this.rightLeg.position.set(0.18, 0.72, 0);
    this.rightLeg.parent = this.hips;
    const rLegMesh = MeshBuilder.CreateBox('pRLegM', { width: 0.22, height: 0.58, depth: 0.22 }, scene);
    rLegMesh.position.y = -0.29;
    rLegMesh.material = pantsMat;
    rLegMesh.parent = this.rightLeg;
    applyToonOutline(rLegMesh, 0.02);
    const rShoe = MeshBuilder.CreateBox('pRShoe', { width: 0.25, height: 0.16, depth: 0.34 }, scene);
    rShoe.position.set(0, -0.58, 0.05);
    rShoe.material = shoeMat;
    rShoe.parent = this.rightLeg;
    this.sneakerGlowR = MeshBuilder.CreateBox('pRGlow', { width: 0.32, height: 0.09, depth: 0.42 }, scene);
    this.sneakerGlowR.position.set(0, -0.64, 0.05);
    this.sneakerGlowR.material = glowMat;
    this.sneakerGlowR.parent = this.rightLeg;
    this.sneakerGlowR.isVisible = false;

    // Hoverboard
    this.boardNode = new TransformNode('pBoard', scene);
    this.boardNode.parent = this.root;
    const deck = MeshBuilder.CreateBox('pBoardDeck', { width: 0.64, height: 0.1, depth: 1.58 }, scene);
    deck.position.y = 0.08;
    deck.material = mats.getToon('#22d3ee', 0.35);
    deck.parent = this.boardNode;
    applyToonOutline(deck, 0.025);
    const underGlow = MeshBuilder.CreateBox('pBoardGlow', { width: 0.45, height: 0.05, depth: 1.25 }, scene);
    underGlow.position.y = 0.02;
    underGlow.material = mats.createGlow('#fde047');
    underGlow.parent = this.boardNode;
    this.boardNode.setEnabled(false);

    // Jetpack
    this.jetpackNode = new TransformNode('pJetpack', scene);
    this.jetpackNode.position.set(0, 1.06, -0.28);
    this.jetpackNode.parent = this.hips;
    const tankMat = mats.getToon('#f97316', 0.25);
    const tankL = MeshBuilder.CreateCylinder('pTankL', { diameter: 0.24, height: 0.56, tessellation: 10 }, scene);
    tankL.position.x = -0.15;
    tankL.material = tankMat;
    tankL.parent = this.jetpackNode;
    const tankR = MeshBuilder.CreateCylinder('pTankR', { diameter: 0.24, height: 0.56, tessellation: 10 }, scene);
    tankR.position.x = 0.15;
    tankR.material = tankMat;
    tankR.parent = this.jetpackNode;
    this.jetpackNode.setEnabled(false);

    // Jetpack flame particles
    const flameTex = new DynamicTexture('jetFlameTex', { width: 32, height: 32 }, scene, false);
    const fCtx = flameTex.getContext();
    const grad = fCtx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(56,189,248,0.9)');
    grad.addColorStop(1, 'rgba(56,189,248,0)');
    fCtx.fillStyle = grad;
    fCtx.fillRect(0, 0, 32, 32);
    flameTex.hasAlpha = true;
    flameTex.update();

    const makeFlame = (name: string, emitterMesh: Mesh): ParticleSystem => {
      const ps = new ParticleSystem(name, 40, scene);
      ps.particleTexture = flameTex;
      ps.emitter = emitterMesh;
      ps.minEmitBox = new Vector3(0, -0.28, 0);
      ps.maxEmitBox = new Vector3(0, -0.28, 0);
      ps.minSize = 0.16;
      ps.maxSize = 0.34;
      ps.minLifeTime = 0.12;
      ps.maxLifeTime = 0.22;
      ps.emitRate = 70;
      ps.direction1 = new Vector3(-0.3, -4, -1.5);
      ps.direction2 = new Vector3(0.3, -6, -0.5);
      ps.color1 = new Color4(0.22, 0.74, 0.97, 1);
      ps.color2 = new Color4(0.99, 0.88, 0.28, 1);
      ps.colorDead = new Color4(0.2, 0.5, 1, 0);
      return ps;
    };

    this.jetFlameL = makeFlame('jetFlameL', tankL);
    this.jetFlameR = makeFlame('jetFlameR', tankR);
  }

  update(s: RigAnimState): void {
    this.runPhase += s.dt * (s.speed * 0.72);

    this.boardNode.setEnabled(s.hasHoverboard && !s.isJetpack);
    this.jetpackNode.setEnabled(s.isJetpack);
    this.sneakerGlowL.isVisible = s.hasSneakers;
    this.sneakerGlowR.isVisible = s.hasSneakers;

    if (s.isJetpack) {
      if (!this.jetFlameL.isStarted()) {
        this.jetFlameL.start();
        this.jetFlameR.start();
      }
    } else if (this.jetFlameL.isStarted()) {
      this.jetFlameL.stop();
      this.jetFlameR.stop();
    }

    // Caught / fallen backwards animation
    if (s.caughtAnim > 0) {
      this.hips.scaling.set(1, 1, 1);
      this.hips.position.y = 0.1;
      this.hips.rotation.set(-Math.min(1.2, s.caughtAnim * 2.8), 0, 0.2);
      this.leftArm.rotation.x = -1.4;
      this.rightArm.rotation.x = -1.2;
      return;
    }

    // Lean into lane switching
    this.hips.rotation.z = Math.max(-0.32, Math.min(0.32, -s.leanX * 0.16));

    if (s.isJetpack) {
      this.hips.scaling.set(1, 1, 1);
      this.hips.position.y = Math.sin(this.runPhase * 0.5) * 0.08;
      this.hips.rotation.x = 0.35;
      this.hips.rotation.y = 0;
      this.leftArm.rotation.set(-0.5, 0, 0.2);
      this.rightArm.rotation.set(-0.5, 0, -0.2);
      this.leftLeg.rotation.x = -0.25;
      this.rightLeg.rotation.x = 0.15;
      return;
    }

    if (s.isRolling) {
      this.hips.scaling.set(1.08, 0.52, 1.08);
      this.hips.position.y = 0.04;
      this.hips.rotation.x = 0.55;
      this.hips.rotation.y = 0;
      this.leftArm.rotation.set(1.2, 0, 0);
      this.rightArm.rotation.set(1.2, 0, 0);
      this.leftLeg.rotation.x = -0.9;
      this.rightLeg.rotation.x = -0.9;
      return;
    }

    this.hips.scaling.set(1, 1, 1);

    if (s.hasHoverboard) {
      this.hips.position.y = 0.14 + Math.sin(this.runPhase * 0.7) * 0.04;
      this.hips.rotation.y = 0.45;
      this.hips.rotation.x = 0;
      this.leftArm.rotation.set(0, 0, 0.55);
      this.rightArm.rotation.set(0, 0, -0.55);
      this.leftLeg.rotation.x = 0.15;
      this.rightLeg.rotation.x = -0.15;
      return;
    }

    this.hips.rotation.y = 0;
    this.leftArm.rotation.z = 0;
    this.rightArm.rotation.z = 0;

    if (!s.isGrounded) {
      this.hips.position.y = 0;
      // Front flip when jumping with Super Sneakers
      this.hips.rotation.x = s.flipProgress > 0 ? s.flipProgress * Math.PI * 2 : 0.1;
      this.leftArm.rotation.x = 1.1;
      this.rightArm.rotation.x = -0.65;
      this.leftLeg.rotation.x = -0.7;
      this.rightLeg.rotation.x = 0.55;
      return;
    }

    // Deterministic running cycle
    const swing = Math.sin(this.runPhase);
    const stagger = s.stumbleTimer > 0 ? Math.sin(this.runPhase * 1.6) * 0.15 : 0;
    this.hips.position.y = Math.abs(Math.cos(this.runPhase)) * 0.12;
    this.hips.rotation.x = 0.08 + stagger;
    this.leftLeg.rotation.x = swing * 0.95;
    this.rightLeg.rotation.x = -swing * 0.95;
    this.leftArm.rotation.x = -swing * 0.85;
    this.rightArm.rotation.x = swing * 0.85;
  }

  dispose(): void {
    this.jetFlameL.dispose();
    this.jetFlameR.dispose();
    this.root.dispose(false, true);
  }
}

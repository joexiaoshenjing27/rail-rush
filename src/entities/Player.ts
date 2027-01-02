import type { Scene } from '@babylonjs/core/scene';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { CONFIG, type CharacterDef } from '../core/Config';
import { MaterialLibrary } from '../render/Materials';
import { CharacterRig } from './CharacterRig';
import { ChaserEntity } from './Chaser';
import type { InputManager, GameplayAction } from '../core/Input';

export interface PlayerCallbacks {
  onLaneSwitch?: () => void;
  onJump?: () => void;
  onCoyoteJump?: () => void;
  onLand?: (fastDrop: boolean) => void;
  onRoll?: () => void;
  onWallStumble?: () => void;
}

export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export class PlayerEntity {
  private scene: Scene;
  private mats: MaterialLibrary;
  private shadowGen: ShadowGenerator | null;
  public rig: CharacterRig;
  public chaser: ChaserEntity;

  public lane = 1;
  public prevLane = 1;
  public x = 0;
  public startX = 0;
  public targetX = 0;
  public laneTimer = 0;
  public isSwitchingLane = false;

  public y = 0;
  public z = 0;
  public vy = 0;
  public isGrounded = true;
  /** Brief grace window after running off a train roof edge so roof-to-roof jumps feel crisp */
  private coyoteTimer = 0;

  public isRolling = false;
  public rollTimer = 0;
  private pendingRollAfterDrop = false;
  private wasFastDrop = false;
  private flipProgress = 0;
  private flipActive = false;

  public isJetpack = false;
  public hasSneakers = false;
  public hasHoverboard = false;

  public invincibleTimer = 0;
  public stumbleTimer = 0;
  public introChaseTimer = 0;
  public caughtAnim = 0;

  constructor(
    scene: Scene,
    mats: MaterialLibrary,
    charDef: CharacterDef,
    shadowGen: ShadowGenerator | null
  ) {
    this.scene = scene;
    this.mats = mats;
    this.shadowGen = shadowGen;
    this.rig = new CharacterRig(scene, mats, charDef, shadowGen);
    this.chaser = new ChaserEntity(scene, mats);
    this.reset();
  }

  setCharacter(charDef: CharacterDef): void {
    this.rig.dispose();
    this.rig = new CharacterRig(this.scene, this.mats, charDef, this.shadowGen);
    this.rig.root.position.set(this.x, this.y, this.z);
  }

  reset(): void {
    this.lane = 1;
    this.prevLane = 1;
    this.x = CONFIG.LANE_X[1];
    this.startX = this.x;
    this.targetX = this.x;
    this.laneTimer = CONFIG.LANE_SWITCH_DURATION;
    this.isSwitchingLane = false;

    this.y = 0;
    this.z = 0;
    this.vy = 0;
    this.isGrounded = true;
    this.coyoteTimer = 0;

    this.isRolling = false;
    this.rollTimer = 0;
    this.pendingRollAfterDrop = false;
    this.wasFastDrop = false;
    this.flipProgress = 0;
    this.flipActive = false;

    this.isJetpack = false;
    this.hasSneakers = false;
    this.hasHoverboard = false;

    this.invincibleTimer = 0;
    this.stumbleTimer = 0;
    this.introChaseTimer = CONFIG.INTRO_CHASE_SEC;
    this.caughtAnim = 0;

    this.chaser.resetIntro();
    this.rig.root.setEnabled(true);
    this.rig.root.position.set(this.x, this.y, this.z);
    this.chaser.root.position.set(this.x, 0, this.z - 2.2);
  }

  updateIdle(dt: number): void {
    this.rig.root.setEnabled(true);
    this.rig.root.position.set(this.x, this.y, this.z);
    this.rig.updateIdle(dt);
    this.chaser.update(dt, 0, this.x, this.y, this.z, false);
  }

  handleAction(action: GameplayAction, cb: PlayerCallbacks = {}): boolean {
    if (action === 'left' || action === 'right') {
      const dir = action === 'left' ? -1 : 1;
      const nextLane = this.lane + dir;
      if (nextLane < 0 || nextLane > 2) {
        // Attempting to switch past outer edge bumps the wall -> stumble!
        if (!this.isJetpack && this.invincibleTimer <= 0) {
          cb.onWallStumble?.();
        }
        return true;
      }
      if (this.isSwitchingLane && this.laneTimer < CONFIG.LANE_SWITCH_DURATION * CONFIG.LANE_CHAIN_RATIO) {
        return false;
      }
      this.prevLane = this.lane;
      this.lane = nextLane;
      this.startX = this.x;
      this.targetX = CONFIG.LANE_X[this.lane];
      this.laneTimer = 0;
      this.isSwitchingLane = true;
      cb.onLaneSwitch?.();
      return true;
    }

    if (action === 'jump') {
      if (this.isJetpack) return true;
      if (!this.isGrounded && this.coyoteTimer <= 0) return false; // buffer until landing
      const usedCoyote = !this.isGrounded && this.coyoteTimer > 0;
      this.isRolling = false;
      this.rollTimer = 0;
      this.pendingRollAfterDrop = false;
      this.wasFastDrop = false;
      this.coyoteTimer = 0;
      this.vy = this.hasSneakers ? CONFIG.SNEAKER_JUMP_VELOCITY : CONFIG.JUMP_VELOCITY;
      this.isGrounded = false;
      this.flipActive = this.hasSneakers;
      this.flipProgress = 0;
      cb.onJump?.();
      if (usedCoyote) cb.onCoyoteJump?.();
      return true;
    }

    if (action === 'roll') {
      if (this.isJetpack) return true;
      if (!this.isGrounded) {
        this.vy = Math.min(this.vy, CONFIG.FAST_DROP_VELOCITY);
        this.pendingRollAfterDrop = true;
        this.wasFastDrop = true;
        this.flipActive = false;
        this.flipProgress = 0;
        cb.onRoll?.();
        return true;
      }
      this.isRolling = true;
      this.rollTimer = CONFIG.ROLL_DURATION;
      this.rig.restartRoll();
      cb.onRoll?.();
      return true;
    }

    return false;
  }

  triggerStumble(bounceBack = true): 'stumbled' | 'caught' {
    if (bounceBack && this.prevLane !== this.lane) {
      this.lane = this.prevLane;
      this.startX = this.x;
      this.targetX = CONFIG.LANE_X[this.lane];
      this.laneTimer = 0;
      this.isSwitchingLane = true;
    }

    if (this.stumbleTimer > 0) {
      this.chaser.setCaught();
      return 'caught';
    }
    this.stumbleTimer = CONFIG.STUMBLE_WINDOW_SEC;
    this.chaser.setChaseClose();
    return 'stumbled';
  }

  grantInvincibility(seconds: number): void {
    this.invincibleTimer = Math.max(this.invincibleTimer, seconds);
  }

  getAABB(): AABB {
    const height = this.isRolling ? CONFIG.PLAYER_ROLL_HEIGHT : CONFIG.PLAYER_STAND_HEIGHT;
    return {
      minX: this.x - CONFIG.PLAYER_HALF_WIDTH,
      maxX: this.x + CONFIG.PLAYER_HALF_WIDTH,
      minY: this.y + 0.05,
      maxY: this.y + height,
      minZ: this.z - CONFIG.PLAYER_HALF_DEPTH,
      maxZ: this.z + CONFIG.PLAYER_HALF_DEPTH,
    };
  }

  update(
    dt: number,
    speed: number,
    groundY: number,
    input: InputManager | null,
    cb: PlayerCallbacks = {}
  ): void {
    // Move forward along +Z
    this.z += speed * dt;

    if (this.invincibleTimer > 0) {
      this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);
    }

    if (this.introChaseTimer > 0) {
      this.introChaseTimer = Math.max(0, this.introChaseTimer - dt);
      if (this.introChaseTimer <= 0 && this.stumbleTimer <= 0) {
        this.chaser.setRetreat();
      }
    }

    if (this.stumbleTimer > 0) {
      this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
      if (this.stumbleTimer <= 0 && this.introChaseTimer <= 0) {
        this.chaser.setRetreat();
      }
    }

    // Lane switching (easeOutQuad)
    if (this.isSwitchingLane) {
      this.laneTimer += dt;
      const t = Math.min(1, this.laneTimer / CONFIG.LANE_SWITCH_DURATION);
      const ease = 1 - (1 - t) * (1 - t);
      this.x = this.startX + (this.targetX - this.startX) * ease;
      if (t >= 1) {
        this.x = this.targetX;
        this.isSwitchingLane = false;
      }
    }

    // Vertical motion
    if (this.isJetpack) {
      this.y += (CONFIG.JETPACK_HEIGHT - this.y) * Math.min(1, dt * 8);
      this.vy = 0;
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.isRolling = false;
      this.flipActive = false;
      this.flipProgress = 0;
    } else if (!this.isGrounded || this.y > groundY + 0.02) {
      // Just stepped off a train roof edge without jumping -> grant generous coyote jump window
      if (this.isGrounded && this.y > groundY + 0.02 && this.vy <= 0) {
        this.isGrounded = false;
        this.coyoteTimer = 0.2;
      } else if (this.coyoteTimer > 0) {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }

      this.vy -= CONFIG.GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.flipActive) {
        this.flipProgress = Math.min(1, this.flipProgress + dt * 1.65);
      }
      if (this.y <= groundY) {
        this.y = groundY;
        this.vy = 0;
        this.isGrounded = true;
        this.coyoteTimer = 0;
        this.flipActive = false;
        this.flipProgress = 0;
        const fast = this.wasFastDrop;
        this.wasFastDrop = false;
        cb.onLand?.(fast);
        if (this.pendingRollAfterDrop) {
          this.pendingRollAfterDrop = false;
          this.isRolling = true;
          this.rollTimer = CONFIG.ROLL_DURATION;
          this.rig.restartRoll();
        }
      }
    } else {
      this.y = groundY;
      this.vy = 0;
      this.isGrounded = true;
      this.coyoteTimer = 0;
    }

    // Roll timer
    if (this.isRolling) {
      this.rollTimer -= dt;
      if (this.rollTimer <= 0) {
        this.isRolling = false;
        this.rollTimer = 0;
      }
    }

    // Drain input buffer
    if (input) {
      const next = input.peekNext();
      if (next && this.handleAction(next, cb)) {
        input.popNext();
      }
    }

    // Blink during invincibility
    const visible = this.invincibleTimer <= 0 || Math.floor(this.invincibleTimer * 16) % 2 === 0;
    this.rig.root.setEnabled(visible);
    this.rig.root.position.set(this.x, this.y, this.z);

    this.rig.update({
      dt,
      speed,
      vy: this.vy,
      isGrounded: this.isGrounded,
      isRolling: this.isRolling,
      isJetpack: this.isJetpack,
      hasSneakers: this.hasSneakers,
      hasHoverboard: this.hasHoverboard,
      stumbleTimer: this.stumbleTimer,
      caughtAnim: this.caughtAnim,
      leanX: this.targetX - this.x,
      flipProgress: this.flipProgress,
    });

    this.chaser.update(dt, speed, this.x, this.y, this.z, this.isJetpack);
  }
}

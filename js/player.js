import * as THREE from 'three';
import { createCharacterModel, createChaserModel } from './models.js';

export const LANE_X = [-2.4, 0, 2.4];
export const TRAIN_HEIGHT = 3.2;

const LANE_SWITCH_DURATION = 0.14;
const JUMP_VELOCITY = 11.4;
const SNEAKER_JUMP_VELOCITY = 16.0;
const GRAVITY = 38.0;
const FAST_FALL_VELOCITY = -24.0;
const ROLL_DURATION = 0.58;
const JETPACK_HEIGHT = 9.0;
const STUMBLE_DURATION = 8.0;

export class PlayerController {
  constructor(scene, charDef) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.charModel = null;
    this.setCharacter(charDef);

    this.chaser = createChaserModel();
    this.scene.add(this.chaser.root);

    this.reset();
  }

  setCharacter(charDef) {
    if (this.charModel) {
      this.group.remove(this.charModel.root);
    }
    this.charModel = createCharacterModel(charDef);
    this.group.add(this.charModel.root);
  }

  reset() {
    this.lane = 1;
    this.prevLane = 1;
    this.x = LANE_X[1];
    this.startX = this.x;
    this.targetX = this.x;
    this.laneTimer = LANE_SWITCH_DURATION;
    this.isSwitchingLane = false;

    this.y = 0;
    this.z = 0;
    this.vy = 0;
    this.groundY = 0;
    this.isGrounded = true;

    this.isRolling = false;
    this.rollTimer = 0;
    this.pendingRollAfterFastFall = false;

    this.isJetpack = false;
    this.hasSneakers = false;
    this.hasHoverboard = false;

    this.invincibleTimer = 0;
    this.stumbleTimer = 0;
    this.stumbleAnim = 0;

    this.runCycle = 0;
    this.chaserZOffset = 5.2; // Behind player (+z is behind)
    this.chaserTargetOffset = 5.2;

    this._syncTransform();
  }

  // Try immediate action; returns true if executed, false if it should stay buffered
  handleAction(action, callbacks = {}) {
    if (action === 'left' || action === 'right') {
      const dir = action === 'left' ? -1 : 1;
      const nextLane = this.lane + dir;
      if (nextLane < 0 || nextLane > 2) {
        // Wall bump feedback
        return true;
      }
      // Allow chaining when >= 55% through current lane switch
      if (this.isSwitchingLane && this.laneTimer < LANE_SWITCH_DURATION * 0.55) {
        return false;
      }
      this.prevLane = this.lane;
      this.lane = nextLane;
      this.startX = this.x;
      this.targetX = LANE_X[this.lane];
      this.laneTimer = 0;
      this.isSwitchingLane = true;
      callbacks.onLaneSwitch?.();
      return true;
    }

    if (action === 'jump') {
      if (this.isJetpack) return true;
      if (!this.isGrounded) return false; // buffer until landing!
      this.isRolling = false;
      this.rollTimer = 0;
      this.pendingRollAfterFastFall = false;
      this.vy = this.hasSneakers ? SNEAKER_JUMP_VELOCITY : JUMP_VELOCITY;
      this.isGrounded = false;
      callbacks.onJump?.();
      return true;
    }

    if (action === 'roll') {
      if (this.isJetpack) return true;
      if (!this.isGrounded) {
        // Instant fast-fall into roll!
        this.vy = Math.min(this.vy, FAST_FALL_VELOCITY);
        this.pendingRollAfterFastFall = true;
        callbacks.onRoll?.();
        return true;
      }
      this.isRolling = true;
      this.rollTimer = ROLL_DURATION;
      callbacks.onRoll?.();
      return true;
    }

    return false;
  }

  triggerStumble() {
    // Bounce back to previous lane if mid-switch
    if (this.prevLane !== this.lane) {
      this.lane = this.prevLane;
      this.startX = this.x;
      this.targetX = LANE_X[this.lane];
      this.laneTimer = 0;
      this.isSwitchingLane = true;
    }

    if (this.stumbleTimer > 0) {
      // Second stumble within 8s -> caught!
      return 'caught';
    }
    this.stumbleTimer = STUMBLE_DURATION;
    this.stumbleAnim = 0.35;
    this.chaserTargetOffset = 2.1;
    return 'stumbled';
  }

  grantInvincibility(seconds) {
    this.invincibleTimer = Math.max(this.invincibleTimer, seconds);
  }

  getAABB() {
    const height = this.isRolling ? 0.85 : 1.75;
    return {
      minX: this.x - 0.34,
      maxX: this.x + 0.34,
      minY: this.y + 0.05,
      maxY: this.y + height,
      minZ: this.z - 0.34,
      maxZ: this.z + 0.34,
    };
  }

  update(dt, speed, groundY, input, callbacks = {}) {
    // Forward movement along -z
    this.z -= speed * dt;

    // Timers
    if (this.invincibleTimer > 0) {
      this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);
    }
    if (this.stumbleTimer > 0) {
      this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
      if (this.stumbleTimer <= 0) {
        this.chaserTargetOffset = 5.4;
      }
    }
    if (this.stumbleAnim > 0) {
      this.stumbleAnim = Math.max(0, this.stumbleAnim - dt);
    }

    // Lane interpolation (smooth easeOutCubic)
    if (this.isSwitchingLane) {
      this.laneTimer += dt;
      const t = Math.min(1, this.laneTimer / LANE_SWITCH_DURATION);
      const ease = 1 - Math.pow(1 - t, 3);
      this.x = this.startX + (this.targetX - this.startX) * ease;
      if (t >= 1) {
        this.x = this.targetX;
        this.isSwitchingLane = false;
      }
    }

    // Vertical physics
    this.groundY = groundY;
    if (this.isJetpack) {
      this.y += (JETPACK_HEIGHT - this.y) * Math.min(1, dt * 8);
      this.vy = 0;
      this.isGrounded = false;
      this.isRolling = false;
    } else {
      if (!this.isGrounded || this.y > groundY + 0.02) {
        this.vy -= GRAVITY * dt;
        this.y += this.vy * dt;
        if (this.y <= groundY) {
          this.y = groundY;
          this.vy = 0;
          this.isGrounded = true;
          if (this.pendingRollAfterFastFall) {
            this.pendingRollAfterFastFall = false;
            this.isRolling = true;
            this.rollTimer = ROLL_DURATION;
          }
        }
      } else {
        this.y = groundY;
        this.vy = 0;
        this.isGrounded = true;
      }
    }

    // Roll timer
    if (this.isRolling) {
      this.rollTimer -= dt;
      if (this.rollTimer <= 0) {
        this.isRolling = false;
        this.rollTimer = 0;
      }
    }

    // Drain buffered inputs as soon as legal
    if (input) {
      const next = input.peekNext();
      if (next && this.handleAction(next, callbacks)) {
        input.popNext();
      }
    }

    // Animate character limbs & attachments
    this._animateCharacter(dt, speed);
    this._animateChaser(dt, speed);
    this._syncTransform();
  }

  _animateCharacter(dt, speed) {
    const m = this.charModel;
    this.runCycle += dt * (speed * 0.72);

    // Visual toggles for powerups
    m.boardGroup.visible = this.hasHoverboard && !this.isJetpack;
    m.jetpackGroup.visible = this.isJetpack;
    m.leftAura.visible = this.hasSneakers;
    m.rightAura.visible = this.hasSneakers;

    // Blink during invincibility
    if (this.invincibleTimer > 0) {
      this.group.visible = Math.floor(this.invincibleTimer * 16) % 2 === 0;
    } else {
      this.group.visible = true;
    }

    // Lean into lane switch
    const dx = this.targetX - this.x;
    m.bodyPivot.rotation.z = THREE.MathUtils.clamp(-dx * 0.16, -0.32, 0.32);

    if (this.isJetpack) {
      m.bodyPivot.scale.set(1, 1, 1);
      m.bodyPivot.position.y = 0;
      m.bodyPivot.rotation.x = -0.35;
      m.leftArm.rotation.x = 0.5;
      m.rightArm.rotation.x = 0.5;
      m.leftLeg.rotation.x = 0.25;
      m.rightLeg.rotation.x = -0.15;
      const flicker = 0.8 + Math.random() * 0.5;
      m.leftFlame.scale.y = flicker;
      m.rightFlame.scale.y = flicker;
      return;
    }

    if (this.isRolling) {
      m.bodyPivot.scale.set(1.08, 0.52, 1.08);
      m.bodyPivot.position.y = 0.02;
      m.bodyPivot.rotation.x = -0.45;
      m.leftArm.rotation.x = -1.2;
      m.rightArm.rotation.x = -1.2;
      m.leftLeg.rotation.x = 0.9;
      m.rightLeg.rotation.x = 0.9;
      return;
    }

    m.bodyPivot.scale.set(1, 1, 1);
    m.bodyPivot.rotation.x = this.stumbleAnim > 0 ? 0.35 : 0;

    if (this.hasHoverboard) {
      // Surfing stance
      m.bodyPivot.position.y = 0.14 + Math.sin(this.runCycle * 0.7) * 0.04;
      m.bodyPivot.rotation.y = 0.45;
      m.leftArm.rotation.x = 0;
      m.rightArm.rotation.x = 0;
      m.leftArm.rotation.z = 0.55;
      m.rightArm.rotation.z = -0.55;
      m.leftLeg.rotation.x = 0.15;
      m.rightLeg.rotation.x = -0.15;
      return;
    }

    m.bodyPivot.rotation.y = 0;
    m.leftArm.rotation.z = 0;
    m.rightArm.rotation.z = 0;

    if (!this.isGrounded) {
      // Jump pose
      m.bodyPivot.position.y = 0;
      m.leftArm.rotation.x = -1.1;
      m.rightArm.rotation.x = 0.65;
      m.leftLeg.rotation.x = 0.7;
      m.rightLeg.rotation.x = -0.55;
    } else {
      // Running cycle
      const swing = Math.sin(this.runCycle);
      m.bodyPivot.position.y = Math.abs(Math.cos(this.runCycle)) * 0.11;
      m.leftLeg.rotation.x = swing * 0.95;
      m.rightLeg.rotation.x = -swing * 0.95;
      m.leftArm.rotation.x = -swing * 0.85;
      m.rightArm.rotation.x = swing * 0.85;
    }
  }

  _animateChaser(dt, speed) {
    // Move chaser close when stumbling or at start of run
    this.chaserZOffset += (this.chaserTargetOffset - this.chaserZOffset) * Math.min(1, dt * 3.5);
    const ch = this.chaser;
    ch.root.position.x += (this.x - ch.root.position.x) * Math.min(1, dt * 6);
    ch.root.position.z = this.z + this.chaserZOffset;
    ch.root.position.y = this.y * 0.25;

    const step = Math.sin(this.runCycle * 1.15);
    ch.leftLeg.rotation.x = step * 0.8;
    ch.rightLeg.rotation.x = -step * 0.8;
    ch.drone.position.y = 2.0 + Math.sin(this.runCycle * 0.6) * 0.2;
    ch.rotor.rotation.y += dt * 28;
    ch.siren.material.color.setHex(Math.floor(performance.now() / 220) % 2 === 0 ? 0x38bdf8 : 0xef4444);

    // Hide chaser when jetpacking high up
    ch.root.visible = !this.isJetpack && this.chaserZOffset < 7.5;
  }

  _syncTransform() {
    this.group.position.set(this.x, this.y, this.z);
  }
}

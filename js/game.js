import * as THREE from 'three';
import { CHARACTERS } from './save.js';
import { PlayerController, TRAIN_HEIGHT } from './player.js';
import { TrackWorld } from './world.js';
import { PowerupManager, POWERUP_META } from './powerups.js';
import { MissionManager } from './missions.js';

export const GameState = {
  MENU: 'MENU',
  RUNNING: 'RUNNING',
  PAUSED: 'PAUSED',
  DYING: 'DYING',
  REVIVE: 'REVIVE',
  GAMEOVER: 'GAMEOVER',
};

const BASE_SPEED = 14;
const MAX_SPEED = 32;
const SPEED_ACCEL = 0.22; // reaches ~32 over ~80s

export class Game {
  constructor({ canvas, save, input, audio, ui }) {
    this.canvas = canvas;
    this.save = save;
    this.input = input;
    this.audio = audio;
    this.ui = ui;

    this.state = GameState.MENU;
    this.speed = BASE_SPEED;
    this.distance = 0;
    this.score = 0;
    this.runCoins = 0;
    this.revivesUsed = 0;
    this.reviveCountdown = 5;
    this.dyingTimer = 0;
    this.cameraShake = 0;
    this.roofMetersAcc = 0;

    this.powerups = new PowerupManager(save);
    this.missions = new MissionManager(save);

    this._initThree();
    this.applyQuality();

    const selectedChar = this._getSelectedCharDef();
    this.player = new PlayerController(this.scene, selectedChar);
    this.world = new TrackWorld(this.scene);

    // Menu preview camera positioning
    this._updateCamera(0.016, true);
  }

  _getSelectedCharDef() {
    return (
      CHARACTERS.find((c) => c.id === this.save.data.characters.selected) ||
      CHARACTERS[0]
    );
  }

  _initThree() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = this._createSkyGradientTexture();
    this.scene.fog = new THREE.Fog(0x7dd3fc, 48, 165);

    this.camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      210
    );

    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x334155, 0.95);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfffbeb, 1.15);
    this.sun.position.set(16, 28, 18);
    this.sun.shadow.mapSize.width = 1024;
    this.sun.shadow.mapSize.height = 1024;
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 90;
    this.sun.shadow.camera.left = -18;
    this.sun.shadow.camera.right = 18;
    this.sun.shadow.camera.top = 24;
    this.sun.shadow.camera.bottom = -18;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }

  _createSkyGradientTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#0284c7');
    grad.addColorStop(0.55, '#38bdf8');
    grad.addColorStop(1, '#bae6fd');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 2, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  applyQuality() {
    const isHigh = this.save.data.settings.quality === 'high';
    this.renderer.setPixelRatio(isHigh ? Math.min(window.devicePixelRatio || 1, 2) : 1);
    this.renderer.shadowMap.enabled = isHigh;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sun.castShadow = isHigh;
  }

  refreshCharacterModel() {
    this.player.setCharacter(this._getSelectedCharDef());
  }

  handleResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  startRun() {
    this.audio.unlock();
    this.input.clearQueue();
    this.powerups.reset();
    this.player.reset();
    this.world.reset();

    this.speed = BASE_SPEED;
    this.distance = 0;
    this.score = 0;
    this.runCoins = 0;
    this.revivesUsed = 0;
    this.roofMetersAcc = 0;
    this.cameraShake = 0;

    this.state = GameState.RUNNING;
    this.audio.startMusic();
    this.ui.showRunningHUD();
    this._pushHudUpdate();
  }

  pause() {
    if (this.state !== GameState.RUNNING) return;
    this.state = GameState.PAUSED;
    this.input.clearQueue();
    this.audio.stopMusic();
    this.ui.showPause();
  }

  resume() {
    if (this.state !== GameState.PAUSED) return;
    this.state = GameState.RUNNING;
    this.input.clearQueue();
    this.audio.startMusic();
    this.ui.showRunningHUD();
  }

  returnToMenu() {
    this.state = GameState.MENU;
    this.input.clearQueue();
    this.audio.stopMusic();
    this.powerups.reset();
    this.player.reset();
    this.world.reset();
    this.ui.showMainMenu();
  }

  handleGameplayAction(action) {
    if (this.state !== GameState.RUNNING) return false;

    if (action === 'hoverboard') {
      this._tryActivateHoverboard();
      return true;
    }

    return this.player.handleAction(action, {
      onLaneSwitch: () => this.audio.playLane(),
      onJump: () => {
        this.audio.playJump();
        this._recordMission('jumps', 1);
      },
      onRoll: () => {
        this.audio.playRoll();
        this._recordMission('rolls', 1);
      },
    });
  }

  _tryActivateHoverboard() {
    if (this.powerups.isActive('hoverboard') || this.player.isJetpack) return;
    if (this.save.data.hoverboards <= 0) {
      this.ui.toast('滑板不足！可在商店购买');
      return;
    }
    this.save.data.hoverboards -= 1;
    this.save.save();
    this.powerups.activate('hoverboard');
    this.player.hasHoverboard = true;
    this.audio.playHoverboard();
    this._recordMission('hoverboards', 1);
    this._recordMission('powerups', 1);
    this.ui.toast('🛹 防撞滑板已启动！');
  }

  getReviveCost() {
    return Math.pow(2, this.revivesUsed);
  }

  tryRevive() {
    if (this.state !== GameState.REVIVE) return false;
    const cost = this.getReviveCost();
    if (this.save.data.keys < cost) {
      this.ui.toast('钥匙不足，无法复活');
      return false;
    }
    this.save.data.keys -= cost;
    this.save.save();
    this.revivesUsed += 1;

    this.world.clearObstaclesAhead(this.player.z, 48);
    this.player.y = 0;
    this.player.vy = 0;
    this.player.isGrounded = true;
    this.player.stumbleTimer = 0;
    this.player.chaserTargetOffset = 5.4;
    this.player.grantInvincibility(2.5);
    this.input.clearQueue();

    this.state = GameState.RUNNING;
    this.audio.playPowerup();
    this.audio.startMusic();
    this.ui.showRunningHUD();
    this.ui.toast('⚡ 复活成功！继续冲刺！');
    return true;
  }

  skipRevive() {
    if (this.state !== GameState.REVIVE) return;
    this._enterGameOver();
  }

  _recordMission(type, value, isAbsolute = false) {
    const res = this.missions.record(type, value, isAbsolute);
    for (const m of res.newlyCompleted) {
      this.audio.playMissionComplete();
      this.ui.toast(`🎯 任务完成：${m.title}`);
    }
    if (res.setCompleted) {
      this.ui.toast(`🔥 基础倍率提升至 x${this.save.data.scoreMultiplierLevel}！`);
    }
  }

  _onPowerupCollected(type) {
    this.audio.playPowerup();
    this._recordMission('powerups', 1);

    if (type === 'mystery') {
      const reward = this.save.rollMysteryReward();
      this.save.save();
      this.ui.toast(`🎁 神秘盒：${reward.label}`);
      return;
    }
    if (type === 'key') {
      this.save.data.keys += 1;
      this.save.save();
      this.ui.toast('🔑 获得 1 把钥匙！');
      return;
    }
    if (type === 'hoverboard') {
      this.save.data.hoverboards += 1;
      this.save.save();
      this.ui.toast('🛹 获得 1 块防撞滑板！');
      return;
    }

    const dur = this.powerups.activate(type);
    const meta = POWERUP_META[type];
    this.ui.toast(`${meta.icon} ${meta.name} (${dur}秒)`);

    if (type === 'jetpack') {
      this.player.isJetpack = true;
      this.world.spawnJetpackCoins(this.player.z, dur, this.speed);
    } else if (type === 'sneakers') {
      this.player.hasSneakers = true;
    }
  }

  _handleCrash() {
    if (this.player.invincibleTimer > 0) return;

    // Hoverboard absorbs fatal hit!
    if (this.powerups.isActive('hoverboard')) {
      this.powerups.deactivate('hoverboard');
      this.player.hasHoverboard = false;
      this.player.grantInvincibility(2.0);
      this.world.clearObstaclesAhead(this.player.z, 34);
      this.cameraShake = 0.55;
      this.audio.playCrash();
      this.ui.toast('🛹 滑板抵挡了撞击！2秒无敌');
      return;
    }

    this.cameraShake = 0.75;
    this.audio.playCrash();
    this.audio.stopMusic();
    this.state = GameState.DYING;
    this.dyingTimer = 0.45;
    this.input.clearQueue();
  }

  _enterGameOver() {
    this.state = GameState.GAMEOVER;
    const finalScore = Math.floor(this.score);
    const isNewRecord = finalScore > this.save.data.highScore;
    if (isNewRecord) {
      this.save.data.highScore = finalScore;
    }
    this.save.data.coins += this.runCoins;
    this.save.data.totalCoins += this.runCoins;
    this.save.data.totalRuns += 1;
    this._recordMission('run_score', finalScore, true);
    this.save.save();

    this.ui.showGameOver({
      score: finalScore,
      best: this.save.data.highScore,
      runCoins: this.runCoins,
      distance: Math.floor(this.distance),
      isNewRecord,
    });
  }

  update(dt) {
    if (this.state === GameState.MENU) {
      // Gentle idle animation on menu
      this.world.update(dt, this.player.z);
      this._updateCamera(dt, false);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === GameState.PAUSED || this.state === GameState.GAMEOVER) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === GameState.DYING) {
      this.dyingTimer -= dt;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
      this._updateCamera(dt, false);
      this.renderer.render(this.scene, this.camera);
      if (this.dyingTimer <= 0) {
        this.reviveCountdown = 5.0;
        this.state = GameState.REVIVE;
        this.ui.showRevive(this.getReviveCost(), this.save.data.keys, 5);
      }
      return;
    }

    if (this.state === GameState.REVIVE) {
      this.reviveCountdown -= dt;
      this.ui.updateReviveCountdown(Math.ceil(Math.max(0, this.reviveCountdown)));
      this.renderer.render(this.scene, this.camera);
      if (this.reviveCountdown <= 0) {
        this._enterGameOver();
      }
      return;
    }

    // RUNNING state
    this.speed = Math.min(MAX_SPEED, this.speed + SPEED_ACCEL * dt);
    const deltaDist = this.speed * dt;
    this.distance += deltaDist;

    const baseMult = this.save.data.scoreMultiplierLevel || 1;
    const itemMult = this.powerups.isActive('multiplier') ? 2 : 1;
    this.score += deltaDist * baseMult * itemMult;

    // Powerup timers
    this.powerups.update(dt, (expired) => {
      if (expired === 'jetpack') {
        this.player.isJetpack = false;
        this.player.grantInvincibility(1.2);
      } else if (expired === 'sneakers') {
        this.player.hasSneakers = false;
      } else if (expired === 'hoverboard') {
        this.player.hasHoverboard = false;
      }
    });

    // Sync powerup flags
    this.player.isJetpack = this.powerups.isActive('jetpack');
    this.player.hasSneakers = this.powerups.isActive('sneakers');
    this.player.hasHoverboard = this.powerups.isActive('hoverboard');

    // Update world & player
    const groundY = this.world.getGroundHeight(this.player.x, this.player.z, this.player.y);
    this.player.update(dt, this.speed, groundY, this.input, {
      onLaneSwitch: () => this.audio.playLane(),
      onJump: () => {
        this.audio.playJump();
        this._recordMission('jumps', 1);
      },
      onRoll: () => {
        this.audio.playRoll();
        this._recordMission('rolls', 1);
      },
    });
    this.world.update(dt, this.player.z);

    // Track roof running distance for missions
    if (this.player.isGrounded && this.player.y >= TRAIN_HEIGHT - 0.2) {
      this.roofMetersAcc += deltaDist;
      if (this.roofMetersAcc >= 5) {
        const whole = Math.floor(this.roofMetersAcc);
        this.roofMetersAcc -= whole;
        this._recordMission('roof_meters', whole);
      }
    }

    // Collect coins & powerups
    this.world.collectPickups(
      dt,
      this.player,
      this.powerups.isActive('magnet'),
      () => {
        this.runCoins += 1;
        this.audio.playCoin();
        this._recordMission('coins', 1);
      },
      (pType) => this._onPowerupCollected(pType)
    );

    // Check obstacles
    const hit = this.world.checkObstacles(this.player.getAABB(), this.player);
    if (hit && this.player.invincibleTimer <= 0) {
      if (hit.kind === 'side') {
        const res = this.player.triggerStumble();
        if (res === 'caught') {
          this._handleCrash();
        } else {
          this.cameraShake = 0.35;
          this.audio.playStumble();
        }
      } else {
        this._handleCrash();
      }
    }

    // Periodic run score mission check
    this._recordMission('run_score', Math.floor(this.score), true);

    // Camera & sun follow
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.8);
    this._updateCamera(dt, false);

    this.sun.position.set(16, 28, this.player.z + 18);
    this.sun.target.position.set(0, 0, this.player.z - 12);

    this._pushHudUpdate();
    this.renderer.render(this.scene, this.camera);
  }

  _updateCamera(dt, instant) {
    const targetX = this.player.x * 0.68;
    const targetY = this.player.isJetpack ? this.player.y + 4.4 : this.player.y * 0.65 + 4.4;
    const targetZ = this.player.z + (this.player.isJetpack ? 9.5 : 7.8);

    if (instant) {
      this.camera.position.set(targetX, targetY, targetZ);
    } else {
      const lerp = Math.min(1, dt * 8);
      this.camera.position.x += (targetX - this.camera.position.x) * lerp;
      this.camera.position.y += (targetY - this.camera.position.y) * lerp;
      this.camera.position.z = targetZ;
    }

    // Dynamic speed FOV
    const speedRatio = (this.speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED);
    const targetFov = 60 + speedRatio * 10 + (this.player.isJetpack ? 6 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 4);
    this.camera.updateProjectionMatrix();

    // Camera shake
    if (this.cameraShake > 0) {
      const s = this.cameraShake * 0.35;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }

    this.camera.lookAt(
      this.player.x * 0.35,
      this.player.y + 1.5,
      this.player.z - 10
    );
  }

  _pushHudUpdate() {
    const baseMult = this.save.data.scoreMultiplierLevel || 1;
    const totalMult = baseMult * (this.powerups.isActive('multiplier') ? 2 : 1);
    this.ui.updateHUD({
      score: Math.floor(this.score),
      multiplier: totalMult,
      coins: this.runCoins,
      boards: this.save.data.hoverboards,
      keys: this.save.data.keys,
      powerups: this.powerups.getActiveList(),
      inDanger: this.player.stumbleTimer > 0,
    });
  }
}

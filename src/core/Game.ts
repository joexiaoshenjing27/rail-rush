import type { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';

import { CONFIG, CHARACTERS, type CharacterDef } from './Config';
import { StateMachine, GameState } from './StateMachine';
import { SaveManager } from './Save';
import { InputManager, type GameplayAction } from './Input';
import { AudioManager } from './Audio';
import { CurvedWorldState } from '../render/CurvedWorldPlugin';
import { AssetLoader } from '../render/AssetLoader';
import { MaterialLibrary } from '../render/Materials';
import { ThemeManager } from '../render/Themes';
import { TrackGenerator } from '../world/TrackGenerator';
import { PlayerEntity } from '../entities/Player';
import type { PowerupPickupType } from '../entities/Pickups';
import { checkObstacleCollisions, collectTrackPickups } from '../systems/Collision';
import { PowerupSystem, POWERUP_META } from '../systems/Powerups';
import { MissionSystem, type MissionType } from '../systems/Missions';
import { ScoreSystem } from '../systems/Score';
import { MenusController } from '../ui/Menus';

export class Game {
  public engine: Engine;
  public scene: Scene;
  public assets: AssetLoader;
  public state = new StateMachine();
  public save: SaveManager;
  public input: InputManager;
  public audio: AudioManager;
  public ui: MenusController;

  private camera: FreeCamera;
  private hemi: HemisphericLight;
  private sun: DirectionalLight;
  private shadowGen: ShadowGenerator;
  private mats: MaterialLibrary;
  private themes: ThemeManager;
  private track: TrackGenerator;
  private player: PlayerEntity;
  private powerups: PowerupSystem;
  private missions: MissionSystem;
  private scoreSys = new ScoreSystem();

  private speed: number = CONFIG.BASE_SPEED;
  private revivesUsed = 0;
  private reviveCountdown: number = CONFIG.REVIVE_COUNTDOWN_SEC;
  private dyingTimer = 0;
  private cameraShake = 0;
  private roofMetersAcc = 0;
  private camGroundY = 0;
  private camTarget = new Vector3();
  private camCurrentTarget = new Vector3();
  private menuCamTime = 0;
  private camSwoopActive = false;
  private camSwoopTimer = 0;
  private camSwoopStartPos = new Vector3();
  private camSwoopStartTarget = new Vector3();
  private camSwoopStartFov: number = CONFIG.MENU_CAM_FOV;
  private sunTargetDiffuse = new Color3(1.0, 0.95, 0.84);

  /** Async factory: preloads all Blender .glb models before constructing world & entities. */
  static async create(engine: Engine, canvas: HTMLCanvasElement): Promise<Game> {
    const scene = new Scene(engine);
    const assets = new AssetLoader(scene);
    await assets.preloadAll();
    return new Game(engine, canvas, scene, assets);
  }

  constructor(engine: Engine, canvas: HTMLCanvasElement, scene?: Scene, assets?: AssetLoader) {
    this.engine = engine;
    this.scene = scene ?? new Scene(engine);
    this.assets = assets ?? AssetLoader.getForScene(this.scene) ?? new AssetLoader(this.scene);

    this.save = new SaveManager();
    this.audio = new AudioManager(this.save);
    this.input = new InputManager(canvas);
    this.ui = new MenusController(this.save, this.audio);

    this.powerups = new PowerupSystem(this.save);
    this.missions = new MissionSystem(this.save);

    // Camera (starts in front-3/4 hero angle on title screen, swoops behind runner on start)
    this.camera = new FreeCamera(
      'mainCam',
      new Vector3(CONFIG.MENU_CAM_POS_X, CONFIG.MENU_CAM_POS_Y, CONFIG.MENU_CAM_POS_Z),
      this.scene
    );
    this.camera.fov = CONFIG.MENU_CAM_FOV;
    this.camera.minZ = 0.2;
    this.camera.maxZ = 420;

    // Lighting & Shadows (balanced warm sunlight + cool ground bounce so colors stay vivid)
    this.hemi = new HemisphericLight('hemi', new Vector3(0.1, 1, -0.15), this.scene);
    this.hemi.diffuse = new Color3(0.95, 0.97, 1.0);
    this.hemi.groundColor = new Color3(0.32, 0.38, 0.52);
    this.hemi.specular = new Color3(0.15, 0.15, 0.18);
    this.hemi.intensity = 0.62;

    this.sun = new DirectionalLight('sun', new Vector3(-0.42, -0.82, -0.38).normalize(), this.scene);
    this.sun.position.set(16, 28, 18);
    this.sun.diffuse = new Color3(1.0, 0.95, 0.84);
    this.sun.specular = new Color3(0.42, 0.39, 0.34);
    this.sun.intensity = 0.78;
    this.sun.shadowMinZ = 2;
    this.sun.shadowMaxZ = 95;

    this.shadowGen = new ShadowGenerator(1024, this.sun);
    this.shadowGen.usePercentageCloserFiltering = true;
    this.shadowGen.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    this.shadowGen.darkness = 0.28;
    this.shadowGen.bias = 0.0005;
    this.shadowGen.normalBias = 0.015;

    this.mats = new MaterialLibrary(this.scene);
    this.themes = new ThemeManager(this.scene);
    this.track = new TrackGenerator(this.scene, this.mats, this.shadowGen);
    this.player = new PlayerEntity(this.scene, this.mats, this._getSelectedChar(), this.shadowGen);

    CurvedWorldState.update(0, this.player.z);
    this.player.updateIdle(0.016);
    this.applyQuality();
    this._wireCallbacks();
    this._updateLighting(0.016, true);
    this._updateCamera(0.016, true);
    this.ui.showMainMenu();

    // Daily login reward & v1 migration notice
    if (this.save.migratedFromV1) {
      this.ui.hud.toast('✨ 已自动迁移旧版存档金币与最高分');
    }
    const dailyBonus = this.save.claimDailyRewardIfEligible();
    if (dailyBonus > 0) {
      this.ui.refreshMenuStats();
      this.ui.hud.toast(`🎁 每日登录奖励：+${dailyBonus} 金币！`);
    }
  }

  private _getSelectedChar(): CharacterDef {
    return CHARACTERS.find((c) => c.id === this.save.data.characters.selected) || CHARACTERS[0];
  }

  private _wireCallbacks(): void {
    this.ui.setActions({
      onPlay: () => this.startRun(),
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onMenu: () => this.returnToMenu(),
      onRevive: () => this.tryRevive(),
      onSkipRevive: () => this.skipRevive(),
      onHoverboardClick: () => this._tryActivateHoverboard(),
      onToggleMute: () => {
        this.audio.unlock();
        this.ui.hud.setMuteIcon(this.audio.toggleMute());
      },
      onQualityChange: () => this.applyQuality(),
      onCharacterChange: () => this.player.setCharacter(this._getSelectedChar()),
      onSaveImported: () => {
        this.missions.ensureMissions();
        this.applyQuality();
        this.player.setCharacter(this._getSelectedChar());
        this.audio.applySettings();
      },
    });

    this.input.setHandlers({
      onAnyUserGesture: () => this.audio.unlock(),
      onToggleMute: () => this.ui.hud.setMuteIcon(this.audio.toggleMute()),
      onPauseOrBack: () => {
        if (this.ui.openModalId) {
          this.ui.closeModal();
          return;
        }
        if (this.state.is(GameState.RUNNING)) this.pause();
        else if (this.state.is(GameState.PAUSED)) this.resume();
      },
      onQuickRestart: () => {
        if (
          this.state.is(GameState.RUNNING) ||
          this.state.is(GameState.PAUSED) ||
          this.state.is(GameState.GAMEOVER)
        ) {
          this.startRun();
        }
      },
      onConfirm: () => {
        if (this.ui.openModalId) return;
        if (this.state.is(GameState.MENU)) this.ui.triggerFocusedMenuButton();
        else if (this.state.is(GameState.GAMEOVER)) this.startRun();
        else if (this.state.is(GameState.REVIVE)) {
          if (!this.tryRevive()) this.skipRevive();
        } else if (this.state.is(GameState.PAUSED)) this.resume();
      },
      isMenuNavigationActive: () => this.state.is(GameState.MENU) && !this.ui.openModalId,
      onMenuMove: (delta) => this.ui.moveMenuFocus(delta),
      onGameplayAction: (action) => this.handleGameplayAction(action),
      onAutoPause: () => {
        if (this.state.is(GameState.RUNNING)) this.pause();
      },
    });
  }

  applyQuality(): void {
    const isLow = this.save.data.settings.quality === 'low';
    this.engine.setHardwareScalingLevel(isLow ? 1.5 : Math.max(0.5, 1 / Math.min(window.devicePixelRatio || 1, 2)));
    this.sun.shadowEnabled = !isLow;
  }

  startRun(): void {
    const fromMenu = this.state.is(GameState.MENU);
    this.audio.unlock();
    this.input.clearQueue();
    this.powerups.reset();
    this.scoreSys.reset();
    this.player.reset();
    this.track.reset();
    this.themes.applyImmediate(0);
    this._updateLighting(0.016, true);

    this.speed = CONFIG.BASE_SPEED;
    this.revivesUsed = 0;
    this.roofMetersAcc = 0;
    this.camGroundY = 0;
    this.cameraShake = 0;

    if (fromMenu) {
      this.camSwoopActive = true;
      this.camSwoopTimer = 0;
      this.camSwoopStartPos.copyFrom(this.camera.position);
      this.camSwoopStartTarget.copyFrom(this.camCurrentTarget);
      this.camSwoopStartFov = this.camera.fov;
    } else {
      this.camSwoopActive = false;
    }

    this.state.transition(GameState.RUNNING);
    if (!fromMenu) {
      this._updateCamera(0.016, true);
    }
    this.audio.startMusic();
    this.ui.showRunning();
    this._pushHud();
  }

  pause(): void {
    if (!this.state.is(GameState.RUNNING)) return;
    this.state.transition(GameState.PAUSED);
    this.input.clearQueue();
    this.audio.stopMusic();
    this.ui.showPause();
  }

  resume(): void {
    if (!this.state.is(GameState.PAUSED)) return;
    this.state.transition(GameState.RUNNING);
    this.input.clearQueue();
    this.audio.startMusic();
    this.ui.showRunning();
  }

  returnToMenu(): void {
    this.state.transition(GameState.MENU);
    this.camSwoopActive = false;
    this.menuCamTime = 0;
    this.input.clearQueue();
    this.audio.stopMusic();
    this.powerups.reset();
    this.player.reset();
    this.player.updateIdle(0.016);
    this.track.reset();
    this.themes.applyImmediate(0);
    this._updateLighting(0.016, true);
    this._updateCamera(0.016, true);
    this.ui.showMainMenu();
  }

  handleGameplayAction(action: GameplayAction): boolean {
    if (!this.state.is(GameState.RUNNING)) return false;

    if (action === 'hoverboard') {
      this._tryActivateHoverboard();
      return true;
    }

    return this.player.handleAction(action, {
      onLaneSwitch: () => this.audio.playLane(),
      onJump: () => {
        this.audio.playJump();
        this.cameraShake = Math.max(this.cameraShake, 0.14);
        this._recordMission('jumps', 1);
      },
      onLand: (fastDrop) => {
        this.cameraShake = Math.max(this.cameraShake, fastDrop ? 0.34 : 0.12);
      },
      onRoll: () => {
        this.audio.playRoll();
        this._recordMission('rolls', 1);
      },
      onWallStumble: () => this._applyStumble(false),
    });
  }

  private _tryActivateHoverboard(): void {
    if (!this.state.is(GameState.RUNNING)) return;
    if (this.powerups.isActive('hoverboard') || this.player.isJetpack) return;
    if (this.save.data.hoverboards <= 0) {
      this.ui.hud.toast('滑板不足！可在商店购买');
      return;
    }
    this.save.data.hoverboards -= 1;
    this.save.save();
    this.powerups.activate('hoverboard');
    this.player.hasHoverboard = true;
    this.audio.playHoverboard();
    this._recordMission('hoverboards', 1);
    this._recordMission('powerups', 1);
  }

  private _applyStumble(bounceBack: boolean): void {
    const res = this.player.triggerStumble(bounceBack);
    if (res === 'caught') {
      this._handleCrash(true);
    } else {
      this.cameraShake = 0.36;
      this.audio.playStumble();
    }
  }

  private _handleCrash(isCaught = false): void {
    if (this.player.invincibleTimer > 0) return;

    if (this.powerups.isActive('hoverboard')) {
      this.powerups.deactivate('hoverboard');
      this.player.hasHoverboard = false;
      this.player.grantInvincibility(CONFIG.HOVERBOARD_SHIELD_INVINCIBLE);
      this.track.clearObstaclesAhead(this.player.z, CONFIG.HOVERBOARD_CLEAR_RANGE);
      this.cameraShake = 0.55;
      this.audio.playCrash();
      this.ui.hud.toast('🛹 滑板抵挡撞击！清除前方障碍并获得 2 秒无敌');
      return;
    }

    this.cameraShake = 0.78;
    this.audio.playCrash();
    this.audio.stopMusic();
    this.player.caughtAnim = isCaught ? 0.01 : 0.25;
    this.dyingTimer = 0.5;
    this.input.clearQueue();
    this.state.transition(GameState.DYING);
  }

  getReviveCost(): number {
    return Math.pow(2, this.revivesUsed);
  }

  tryRevive(): boolean {
    if (!this.state.is(GameState.REVIVE)) return false;
    const cost = this.getReviveCost();
    if (this.save.data.keys < cost) {
      this.ui.hud.toast('钥匙不足，无法复活');
      return false;
    }
    this.save.data.keys -= cost;
    this.save.save();
    this.revivesUsed += 1;

    this.track.clearObstaclesAhead(this.player.z, CONFIG.REVIVE_CLEAR_RANGE);
    this.player.y = 0;
    this.player.vy = 0;
    this.player.isGrounded = true;
    this.camGroundY = 0;
    this.player.stumbleTimer = 0;
    this.player.caughtAnim = 0;
    this.player.chaser.setRetreat();
    this.player.grantInvincibility(CONFIG.REVIVE_INVINCIBLE_SEC);
    this.input.clearQueue();

    this.state.transition(GameState.RUNNING);
    this.audio.playPowerup();
    this.audio.startMusic();
    this.ui.showRunning();
    this.ui.hud.toast('⚡ 复活成功！继续冲刺！');
    return true;
  }

  skipRevive(): void {
    if (!this.state.is(GameState.REVIVE)) return;
    this._enterGameOver();
  }

  private _enterGameOver(): void {
    this.state.transition(GameState.GAMEOVER);
    const finalScore = this.scoreSys.intScore;
    const isNewRecord = finalScore > this.save.data.highScore;
    if (isNewRecord) this.save.data.highScore = finalScore;

    this.save.data.coins += this.scoreSys.runCoins;
    this.save.data.totalCoins += this.scoreSys.runCoins;
    this.save.data.totalRuns += 1;
    this._recordMission('run_score', finalScore, true);
    this.save.save();

    this.ui.showGameOver({
      score: finalScore,
      best: this.save.data.highScore,
      runCoins: this.scoreSys.runCoins,
      distance: Math.floor(this.scoreSys.distance),
      isNewRecord,
    });
  }

  private _recordMission(type: MissionType, value: number, isAbsolute = false): void {
    const res = this.missions.record(type, value, isAbsolute);
    for (const m of res.newlyCompleted) {
      this.audio.playMissionComplete();
      this.ui.hud.toast(`🎯 任务完成：${m.title}`);
    }
    if (res.setCompleted) {
      this.ui.hud.toast(`🔥 基础倍率提升至 x${this.save.data.scoreMultiplierLevel}！`);
    }
  }

  private _onPowerupCollected(type: PowerupPickupType): void {
    this.audio.playPowerup();
    this._recordMission('powerups', 1);

    if (type === 'mystery') {
      const reward = this.save.rollMysteryReward();
      this.save.save();
      this.ui.hud.toast(`🎁 神秘盒：${reward.label}`);
      return;
    }
    if (type === 'key') {
      this.save.data.keys += 1;
      this.save.save();
      this.ui.hud.toast('🔑 获得 1 把钥匙！');
      return;
    }
    if (type === 'hoverboard') {
      this.save.data.hoverboards += 1;
      this.save.save();
      this.ui.hud.toast('🛹 获得 1 块防撞滑板！');
      return;
    }

    const dur = this.powerups.activate(type);

    if (type === 'jetpack') {
      this.player.isJetpack = true;
      this.track.spawnJetpackCoins(this.player.z, dur, this.speed);
    } else if (type === 'sneakers') {
      this.player.hasSneakers = true;
    }
  }

  update(dt: number): void {
    CurvedWorldState.update(dt, this.player.z);

    if (this.state.is(GameState.MENU)) {
      this.menuCamTime += dt;
      this.player.updateIdle(dt);
      this.track.update(dt, this.player.z);
      this.sun.position.set(16, 28, this.player.z + 18);
      this._updateLighting(dt, false);
      this._updateCamera(dt, false);
      return;
    }

    if (this.state.is(GameState.PAUSED) || this.state.is(GameState.GAMEOVER)) {
      return;
    }

    if (this.state.is(GameState.DYING)) {
      this.dyingTimer -= dt;
      this.player.caughtAnim += dt;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
      this._updateCamera(dt, false);
      if (this.dyingTimer <= 0) {
        this.reviveCountdown = CONFIG.REVIVE_COUNTDOWN_SEC;
        this.state.transition(GameState.REVIVE);
        this.ui.showRevive(this.getReviveCost(), this.save.data.keys, CONFIG.REVIVE_COUNTDOWN_SEC);
      }
      return;
    }

    if (this.state.is(GameState.REVIVE)) {
      this.reviveCountdown -= dt;
      this.ui.updateReviveCountdown(Math.ceil(Math.max(0, this.reviveCountdown)));
      if (this.reviveCountdown <= 0) {
        this._enterGameOver();
      }
      return;
    }

    // RUNNING
    this.speed = this.scoreSys.getSpeedForDistance(this.scoreSys.distance);
    const deltaDist = this.speed * dt;
    this.scoreSys.advance(
      deltaDist,
      this.save.data.scoreMultiplierLevel,
      this.powerups.isActive('multiplier')
    );

    this.themes.update(dt, this.scoreSys.distance, CONFIG.THEME_SWITCH_DISTANCE);

    this.powerups.update(dt, (expired) => {
      if (expired === 'jetpack') {
        this.player.isJetpack = false;
        this.player.grantInvincibility(CONFIG.JETPACK_END_INVINCIBLE);
      } else if (expired === 'sneakers') {
        this.player.hasSneakers = false;
      } else if (expired === 'hoverboard') {
        this.player.hasHoverboard = false;
      }
    });

    this.player.isJetpack = this.powerups.isActive('jetpack');
    this.player.hasSneakers = this.powerups.isActive('sneakers');
    this.player.hasHoverboard = this.powerups.isActive('hoverboard');

    const groundY = this.track.getGroundHeight(this.player.x, this.player.z, this.player.y);
    this.camGroundY = groundY;
    this.player.update(dt, this.speed, groundY, this.input, {
      onLaneSwitch: () => this.audio.playLane(),
      onJump: () => {
        this.audio.playJump();
        this.cameraShake = Math.max(this.cameraShake, 0.14);
        this._recordMission('jumps', 1);
      },
      onLand: (fastDrop) => {
        this.cameraShake = Math.max(this.cameraShake, fastDrop ? 0.34 : 0.12);
      },
      onRoll: () => {
        this.audio.playRoll();
        this._recordMission('rolls', 1);
      },
      onWallStumble: () => this._applyStumble(false),
    });

    this.track.update(dt, this.player.z, () => this.audio.playTrainWarning());

    // Roof running mission progress
    if (this.player.isGrounded && this.player.y >= CONFIG.TRAIN_HEIGHT - 0.2) {
      this.roofMetersAcc += deltaDist;
      if (this.roofMetersAcc >= 5) {
        const whole = Math.floor(this.roofMetersAcc);
        this.roofMetersAcc -= whole;
        this._recordMission('roof_meters', whole);
      }
    }

    // Collect coins & powerups
    collectTrackPickups(
      dt,
      this.player,
      this.track,
      this.powerups.isActive('magnet'),
      () => {
        this.scoreSys.addCoin();
        this.audio.playCoin();
        this._recordMission('coins', 1);
      },
      (pType) => this._onPowerupCollected(pType)
    );

    // Obstacle collisions
    const hit = checkObstacleCollisions(this.player, this.track);
    if (hit && this.player.invincibleTimer <= 0) {
      if (hit.kind === 'side') {
        this._applyStumble(hit.bounceBack);
      } else {
        this._handleCrash(false);
      }
    }

    this._recordMission('run_score', this.scoreSys.intScore, true);

    // Camera & sun follow
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.9);
    this._updateCamera(dt, false);
    this._updateLighting(dt, false);
    this.sun.position.set(16, 28, this.player.z + 18);

    this._pushHud();
  }

  private _updateLighting(dt: number, instant: boolean): void {
    const themeId = this.themes.current.id;
    let targetHemi = 0.62;
    let targetSun = 0.78;
    if (themeId === 'tunnel') {
      targetHemi = 0.48;
      targetSun = 0.56;
      this.sunTargetDiffuse.set(0.74, 0.88, 1.0);
    } else if (themeId === 'harbor') {
      targetHemi = 0.58;
      targetSun = 0.82;
      this.sunTargetDiffuse.set(1.0, 0.83, 0.64);
    } else {
      this.sunTargetDiffuse.set(1.0, 0.95, 0.84);
    }

    const lerp = instant ? 1 : Math.min(1, dt * 2.2);
    this.hemi.intensity += (targetHemi - this.hemi.intensity) * lerp;
    this.sun.intensity += (targetSun - this.sun.intensity) * lerp;
    Color3.LerpToRef(this.sun.diffuse, this.sunTargetDiffuse, lerp, this.sun.diffuse);
  }

  private _updateCamera(dt: number, instant: boolean): void {
    if (this.state.is(GameState.MENU)) {
      const mx = CONFIG.MENU_CAM_POS_X + Math.sin(this.menuCamTime * 0.45) * 0.14;
      const my = CONFIG.MENU_CAM_POS_Y + Math.cos(this.menuCamTime * 0.6) * 0.05;
      const mz = CONFIG.MENU_CAM_POS_Z + Math.cos(this.menuCamTime * 0.35) * 0.08;
      this.camTarget.set(CONFIG.MENU_CAM_TARGET_X, CONFIG.MENU_CAM_TARGET_Y, CONFIG.MENU_CAM_TARGET_Z);

      if (instant) {
        this.camera.position.set(mx, my, mz);
        this.camCurrentTarget.copyFrom(this.camTarget);
        this.camera.fov = CONFIG.MENU_CAM_FOV;
      } else {
        const lerp = Math.min(1, dt * 6);
        this.camera.position.x += (mx - this.camera.position.x) * lerp;
        this.camera.position.y += (my - this.camera.position.y) * lerp;
        this.camera.position.z += (mz - this.camera.position.z) * lerp;
        Vector3.LerpToRef(this.camCurrentTarget, this.camTarget, lerp, this.camCurrentTarget);
        this.camera.fov += (CONFIG.MENU_CAM_FOV - this.camera.fov) * lerp;
      }
      this.camera.setTarget(this.camCurrentTarget);
      return;
    }

    const targetX = this.player.x * 0.65;
    const airY = Math.max(0, this.player.y - this.camGroundY);
    const roofBoost = Math.min(0.65, this.camGroundY * 0.2);
    let targetY = this.player.isJetpack
      ? this.player.y + 4.3
      : this.camGroundY + airY * 0.62 + CONFIG.CAM_OFFSET_Y + roofBoost;
    // Keep camera comfortably below tunnel ceiling slab (bottom at y=11.85m, light ribs at 11.35m)
    if (this.themes.current.hasTunnelArches) {
      targetY = Math.min(targetY, 10.65);
    }
    const targetZ = this.player.z + (this.player.isJetpack ? CONFIG.CAM_OFFSET_Z - 1.8 : CONFIG.CAM_OFFSET_Z);

    // Speed FOV scaling (0.95 -> 1.12 rad)
    const speedRatio = Math.min(
      1,
      Math.max(0, (this.speed - CONFIG.BASE_SPEED) / (CONFIG.MAX_SPEED - CONFIG.BASE_SPEED))
    );
    const targetFov =
      CONFIG.CAM_FOV_MIN +
      speedRatio * (CONFIG.CAM_FOV_MAX - CONFIG.CAM_FOV_MIN) +
      (this.player.isJetpack ? 0.08 : 0);

    this.camTarget.set(this.player.x * 0.35, this.camGroundY + airY * 0.55 + 1.5, this.player.z + 11);

    if (this.camSwoopActive) {
      this.camSwoopTimer += dt;
      const rawT = Math.min(1, this.camSwoopTimer / CONFIG.CAM_SWOOP_DURATION);
      const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      const arc = Math.sin(rawT * Math.PI);

      this.camera.position.x =
        this.camSwoopStartPos.x + (targetX - this.camSwoopStartPos.x) * ease + arc * 1.4;
      this.camera.position.y =
        this.camSwoopStartPos.y + (targetY - this.camSwoopStartPos.y) * ease + arc * 0.45;
      this.camera.position.z =
        this.camSwoopStartPos.z + (targetZ - this.camSwoopStartPos.z) * ease;

      Vector3.LerpToRef(this.camSwoopStartTarget, this.camTarget, ease, this.camCurrentTarget);
      this.camera.fov = this.camSwoopStartFov + (targetFov - this.camSwoopStartFov) * ease;

      if (rawT >= 1) {
        this.camSwoopActive = false;
      }
    } else if (instant) {
      this.camera.position.set(targetX, targetY, targetZ);
      this.camCurrentTarget.copyFrom(this.camTarget);
      this.camera.fov = targetFov;
    } else {
      const lerp = Math.min(1, dt * 8.5);
      this.camera.position.x += (targetX - this.camera.position.x) * lerp;
      this.camera.position.y += (targetY - this.camera.position.y) * lerp;
      this.camera.position.z = targetZ;
      this.camCurrentTarget.copyFrom(this.camTarget);
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 4);
    }

    if (this.cameraShake > 0) {
      const s = this.cameraShake * 0.3;
      this.camera.position.x += Math.sin(performance.now() * 0.08) * s;
      this.camera.position.y += Math.cos(performance.now() * 0.11) * s;
    }

    this.camera.setTarget(this.camCurrentTarget);
  }

  private _pushHud(): void {
    const baseMult = this.save.data.scoreMultiplierLevel;
    const mult = baseMult * (this.powerups.isActive('multiplier') ? 2 : 1);
    this.ui.hud.render({
      score: this.scoreSys.intScore,
      multiplier: mult,
      coins: this.scoreSys.runCoins,
      boards: this.save.data.hoverboards,
      keys: this.save.data.keys,
      themeName: this.themes.current.name,
      powerups: this.powerups.getActiveList(),
      inDanger: this.player.stumbleTimer > 0,
    });
  }
}

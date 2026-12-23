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
import { getDailyDateString, hashSeedString } from './SeededRng';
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
import { GhostRunner, type GhostAnimCode } from '../entities/GhostRunner';
import type { PowerupPickupType } from '../entities/Pickups';
import { checkObstacleCollisions, collectTrackPickups } from '../systems/Collision';
import { PowerupSystem } from '../systems/Powerups';
import { MissionSystem, type MissionType } from '../systems/Missions';
import { AchievementSystem } from '../systems/Achievements';
import { ScoreSystem } from '../systems/Score';
import {
  NetClient,
  type BattleAttackKind,
  type DailyLeaderboardEntry,
  type MultiplayerMode,
  type RoomPlayerInfo,
} from '../net/NetClient';
import { ReplayPlayer, ReplayRecorder } from '../net/ReplayRecorder';
import { MenusController } from '../ui/Menus';
import type { MpRankItem } from '../ui/Hud';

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
  private achievements: AchievementSystem;
  private scoreSys = new ScoreSystem();

  // Multiplayer, Daily Challenge & Ghost state
  private net = new NetClient();
  private sessionMode: 'solo' | MultiplayerMode | 'daily' = 'solo';
  private mpCountdownActive = false;
  private mpMatchEnded = false;
  private isRelayDowned = false;
  private relayRescueProgress = 0;
  private relayRescueTarget = 5;
  private ghosts = new Map<string, GhostRunner>();
  private stateSendAcc = 0;
  private coinStealTimer = 0;
  private coinStealAttackerId = '';
  private replayRecorder = new ReplayRecorder();
  private dailyReplayPlayer: ReplayPlayer | null = null;
  private dailyGhostEntry: DailyLeaderboardEntry | null = null;
  private dailyEntries: DailyLeaderboardEntry[] = [];
  private lastMpRankings: RoomPlayerInfo[] | undefined = undefined;
  private lastRelaySummary: { teamDist: number; teamScore: number } | null = null;

  // Per-run achievement & Twin-Roof zigzag tech trackers
  private runRoofMeters = 0;
  private roofAirJumpChain = 0;
  private wasOnRoofBeforeJump = false;
  private twinRoofStreak = 0;
  private lastTwinRoofSwitchMs = 0;
  private wallBonkStumbled = false;
  private fastDropTimestamps: number[] = [];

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
    this.achievements = new AchievementSystem(this.save);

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
      onMpCreateRoom: (name, mode) => void this._mpConnect(NetClient.generateRoomCode(), name, mode),
      onMpJoinRoom: (code, name) => void this._mpConnect(code, name),
      onMpLeaveRoom: () => {
        this.net.disconnect();
        this._clearGhosts();
        this.sessionMode = 'solo';
        this.ui.renderMpLobby(null, '');
        this.ui.hud.toast('已离开房间');
      },
      onMpToggleReady: () => {
        const me = this.net.room?.players.find((p) => p.id === this.net.myId);
        if (me) this.net.setReady(!me.ready);
      },
      onMpSetMode: (mode) => this.net.setMode(mode),
      onMpStartMatch: () => this.net.startMatch(),
      onDailyOpen: () => void this._loadDailyLeaderboard(),
      onDailyPickGhost: (entry) => {
        this.dailyGhostEntry = entry;
        this.ui.setDailySelectedGhost(entry);
        this.ui.renderDailyLeaderboard(this.dailyEntries, entry?.id ?? null);
      },
      onDailyStart: (name) => void this._startDailyChallenge(name),
    });

    this._wireNetCallbacks();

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
        if (this.sessionMode !== 'solo' && this.sessionMode !== 'daily') return;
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

  startRun(opts?: { mode?: 'solo' | MultiplayerMode | 'daily'; seed?: number; holdCountdown?: boolean }): void {
    // If clicking Retry inside an active multiplayer room, host triggers rematch
    if (!opts && (this.sessionMode === 'race' || this.sessionMode === 'battle' || this.sessionMode === 'relay')) {
      if (this.net.connected && this.net.room) {
        if (this.net.room.hostId === this.net.myId) {
          this.net.requestRematch();
        } else {
          this.ui.hud.toast('等待房主开始下一局…');
        }
        return;
      }
      this.sessionMode = 'solo';
    }

    if (!opts && this.sessionMode === 'daily') {
      void this._startDailyChallenge(this.save.data.playerName || '疾跑者');
      return;
    }

    const targetMode = opts?.mode ?? 'solo';
    this.sessionMode = targetMode;
    this.mpCountdownActive = Boolean(opts?.holdCountdown);
    this.mpMatchEnded = false;
    this.isRelayDowned = false;
    this.relayRescueProgress = 0;
    this.coinStealTimer = 0;
    this.coinStealAttackerId = '';
    this.lastMpRankings = undefined;
    this.lastRelaySummary = null;
    this.stateSendAcc = 0;

    // Reset achievement & twin-roof trackers
    this.runRoofMeters = 0;
    this.roofAirJumpChain = 0;
    this.wasOnRoofBeforeJump = false;
    this.twinRoofStreak = 0;
    this.lastTwinRoofSwitchMs = 0;
    this.wallBonkStumbled = false;
    this.fastDropTimestamps = [];

    if (targetMode === 'solo') {
      this._clearGhosts();
      this.dailyReplayPlayer = null;
    }

    this.track.spawnAttackBoxes = targetMode === 'battle';
    this.track.spawnRescueBeacons = false;

    const fromMenu = this.state.is(GameState.MENU);
    this.audio.unlock();
    this.input.clearQueue();
    this.powerups.reset();
    this.scoreSys.reset();
    this.player.reset();
    this.track.reset(opts?.seed);
    this.themes.applyImmediate(0);
    this._updateLighting(0.016, true);
    this.replayRecorder.reset();
    this.dailyReplayPlayer?.reset();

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
    if (!this.mpCountdownActive) {
      this.ui.hud.showCountdown(null);
      this.audio.startMusic();
    }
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
    this.net.disconnect();
    this._clearGhosts();
    this.dailyReplayPlayer = null;
    this.sessionMode = 'solo';
    this.mpCountdownActive = false;
    this.isRelayDowned = false;
    this.track.spawnAttackBoxes = false;
    this.track.spawnRescueBeacons = false;
    this.ui.hud.showCountdown(null);
    this.ui.renderMpLobby(null, '');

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
    if (!this.state.is(GameState.RUNNING) || this.mpCountdownActive || this.isRelayDowned) return false;

    if (action === 'hoverboard') {
      this._tryActivateHoverboard();
      return true;
    }

    return this.player.handleAction(action, this._makePlayerCallbacks());
  }

  private _makePlayerCallbacks() {
    return {
      onLaneSwitch: () => {
        this.audio.playLane();
        this._checkTwinRoofZigzag();
      },
      onJump: () => {
        this.audio.playJump();
        this.cameraShake = Math.max(this.cameraShake, 0.14);
        this._recordMission('jumps', 1);
        this.wasOnRoofBeforeJump = this.player.y >= CONFIG.TRAIN_HEIGHT - 0.35;
      },
      onCoyoteJump: () => {
        this._unlockAchievement('hidden_coyote_jump');
      },
      onLand: (fastDrop: boolean) => {
        this.cameraShake = Math.max(this.cameraShake, fastDrop ? 0.34 : 0.12);
        if (fastDrop) {
          const now = performance.now();
          this.fastDropTimestamps.push(now);
          this.fastDropTimestamps = this.fastDropTimestamps.filter((t) => now - t <= 10000);
          if (this.fastDropTimestamps.length >= 5) {
            this._unlockAchievement('hidden_fast_drop_roll');
          }
        }
        if (this.player.y >= CONFIG.TRAIN_HEIGHT - 0.35 && this.wasOnRoofBeforeJump) {
          this.roofAirJumpChain += 1;
          if (this.roofAirJumpChain >= 4) {
            this._unlockAchievement('sky_chain');
          }
        } else if (this.player.y < 0.25) {
          this.roofAirJumpChain = 0;
        }
        this.wasOnRoofBeforeJump = false;
      },
      onRoll: () => {
        this.audio.playRoll();
        this._recordMission('rolls', 1);
      },
      onWallStumble: () => {
        this.wallBonkStumbled = true;
        this._applyStumble(false);
      },
    };
  }

  private _checkTwinRoofZigzag(): void {
    const ctx = this.track.getRoofContext(this.player.x, this.player.z, this.player.y);
    if (!ctx.hasTwinRoof) {
      this.twinRoofStreak = 0;
      return;
    }
    const now = performance.now();
    if (now - this.lastTwinRoofSwitchMs <= 600) {
      this.twinRoofStreak += 1;
    } else {
      this.twinRoofStreak = 1;
    }
    this.lastTwinRoofSwitchMs = now;

    if (this.twinRoofStreak >= 4) {
      this._unlockAchievement('bug_twin_roof');
      // Reward official Twin-Roof Zigzag technique with subtle score boost!
      if (this.twinRoofStreak % 4 === 0) {
        this.scoreSys.advance(35, this.save.data.scoreMultiplierLevel, this.powerups.isActive('multiplier'));
        this.ui.hud.toast(`⚡ 双轨量子横跳 x${this.twinRoofStreak}！双轨双收`);
      }
    }
  }

  private _unlockAchievement(id: string): void {
    const unlocked = this.achievements.unlock(id);
    if (!unlocked) return;
    this.audio.playMissionComplete();
    const prefix = unlocked.category === 'hidden' ? '🐛 隐藏成就解锁' : '🏆 成就解锁';
    this.ui.hud.toast(`${prefix}：${unlocked.icon} ${unlocked.title} (+★${unlocked.rewardCoins})`);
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
      const wasInDanger = this.player.stumbleTimer > 0;
      this.powerups.deactivate('hoverboard');
      this.player.hasHoverboard = false;
      this.player.grantInvincibility(CONFIG.HOVERBOARD_SHIELD_INVINCIBLE);
      this.track.clearObstaclesAhead(this.player.z, CONFIG.HOVERBOARD_CLEAR_RANGE);
      this.cameraShake = 0.55;
      this.audio.playCrash();
      this.ui.hud.toast('🛹 滑板抵挡撞击！清除前方障碍并获得 2 秒无敌');
      if (wasInDanger) {
        this._unlockAchievement('hidden_hoverboard_clutch');
      }
      return;
    }

    // Relay Co-op Mode: Enter downed spectate state instead of immediate Game Over
    if (this.sessionMode === 'relay' && this.net.connected) {
      this.isRelayDowned = true;
      this.cameraShake = 0.72;
      this.audio.playCrash();
      this.player.rig.root.setEnabled(false);
      this.player.chaser.root.setEnabled(false);
      this.net.sendDowned(this.scoreSys.intScore, this.scoreSys.distance, this.scoreSys.runCoins);
      this.ui.hud.toast('🆘 你被抓住了！正在观战队友收集救援信号…');
      return;
    }

    this.cameraShake = 0.78;
    this.audio.playCrash();
    this.audio.stopMusic();
    this.player.caughtAnim = isCaught ? 0.01 : 0.25;
    this.dyingTimer = 0.5;
    this.input.clearQueue();
    this.state.transition(GameState.DYING);

    if ((this.sessionMode === 'race' || this.sessionMode === 'battle') && this.net.connected) {
      this.net.sendEliminated(this.scoreSys.intScore, this.scoreSys.distance, this.scoreSys.runCoins);
    }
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
    const finalDist = Math.floor(this.scoreSys.distance);
    const isNewRecord = finalScore > this.save.data.highScore;
    if (isNewRecord) this.save.data.highScore = finalScore;

    this.save.data.coins += this.scoreSys.runCoins;
    this.save.data.totalCoins += this.scoreSys.runCoins;
    this.save.data.totalRuns += 1;
    if (this.save.data.totalCoins >= 2000) {
      this._unlockAchievement('coin_hoarder');
    }
    this._recordMission('run_score', finalScore, true);
    this.save.save();

    if (this.sessionMode === 'daily') {
      this.ui.showGameOver({
        score: finalScore,
        best: this.save.data.highScore,
        runCoins: this.scoreSys.runCoins,
        distance: finalDist,
        isNewRecord,
        dailyRankText: '正在上传成绩与幽灵回放…',
      });
      void NetClient.submitDailyRun({
        date: getDailyDateString(),
        name: this.save.data.playerName || '疾跑者',
        charId: this.save.data.characters.selected,
        score: finalScore,
        distance: finalDist,
        coins: this.scoreSys.runCoins,
        frames: this.replayRecorder.getFrames(),
      })
        .then((res) => {
          this.ui.showGameOver({
            score: finalScore,
            best: this.save.data.highScore,
            runCoins: this.scoreSys.runCoins,
            distance: finalDist,
            isNewRecord,
            dailyRankText: `今日全球第 #${res.rank} 名（已保存幽灵回放）`,
          });
        })
        .catch(() => {
          this.ui.showGameOver({
            score: finalScore,
            best: this.save.data.highScore,
            runCoins: this.scoreSys.runCoins,
            distance: finalDist,
            isNewRecord,
            dailyRankText: '成绩上传失败（离线模式）',
          });
        });
      return;
    }

    this.ui.showGameOver({
      score: finalScore,
      best: this.save.data.highScore,
      runCoins: this.scoreSys.runCoins,
      distance: finalDist,
      isNewRecord,
      mpRankings: this.lastMpRankings,
      myId: this.net.myId,
      relaySummary: this.lastRelaySummary,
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
    if (type === 'attack_box') {
      const kinds: BattleAttackKind[] = ['barrier', 'chaser', 'magnet_steal'];
      const chosen = kinds[Math.floor(Math.random() * kinds.length)];
      this.net.sendAttack(chosen);
      const label =
        chosen === 'barrier' ? '🚧 路障投送' : chosen === 'chaser' ? '🤖 巡逻加速' : '🧲 金币劫掠';
      this.ui.hud.toast(`⚡ 已向领先对手发动【${label}】！`);
      return;
    }
    if (type === 'rescue_beacon') {
      this.net.sendRescuePickup(this.player.x, this.player.y, this.player.z);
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
        // Multiplayer & Daily Challenge are fair one-life runs (no key revives)
        if (this.sessionMode !== 'solo') {
          this._enterGameOver();
          return;
        }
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
    // Hold runner in place during 3-2-1 synchronized multiplayer countdown
    if (this.mpCountdownActive) {
      this.player.updateIdle(dt);
      this._updateGhosts(dt, this.player.z);
      this._updateCamera(dt, false);
      this._pushHud();
      return;
    }

    // Relay Co-op Downed Spectate Mode: follow live teammate while waiting for rescue beacons!
    if (this.isRelayDowned) {
      const mate = Array.from(this.ghosts.values()).find((g) => g.alive && !g.downed);
      if (mate) {
        this.player.x = mate.x;
        this.player.y = mate.y;
        this.player.z = mate.z;
        this.camGroundY = mate.y >= CONFIG.TRAIN_HEIGHT - 0.5 ? CONFIG.TRAIN_HEIGHT : 0;
      }
      this.track.update(dt, this.player.z);
      this._updateGhosts(dt, this.player.z);
      this._updateCamera(dt, false);
      this.sun.position.set(16, 28, this.player.z + 18);
      this._pushHud();
      return;
    }

    this.speed = this.scoreSys.getSpeedForDistance(this.scoreSys.distance);
    const deltaDist = this.speed * dt;
    this.scoreSys.advance(
      deltaDist,
      this.save.data.scoreMultiplierLevel,
      this.powerups.isActive('multiplier')
    );

    if (this.coinStealTimer > 0) {
      this.coinStealTimer = Math.max(0, this.coinStealTimer - dt);
    }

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

    const prevStumble = this.player.stumbleTimer;
    // Continuous sub-stepping (max ~0.38m per step) so high-speed running (up to 34 m/s)
    // and oncoming trains (up to 22 m/s) NEVER tunnel through barriers, ramps, coins, or trains!
    const maxStepDist = 0.38;
    const subSteps = Math.max(1, Math.min(8, Math.ceil((this.speed * dt) / maxStepDist)));
    const subDt = dt / subSteps;
    let groundY = this.track.getGroundHeight(this.player.x, this.player.z, this.player.y);
    let pendingHit: ReturnType<typeof checkObstacleCollisions> = null;

    for (let s = 0; s < subSteps; s++) {
      const prevZ = this.player.z;
      groundY = this.track.getGroundHeight(this.player.x, this.player.z, this.player.y);
      this.player.update(subDt, this.speed, groundY, this.input, this._makePlayerCallbacks());
      this.track.update(subDt, this.player.z, () => this.audio.playTrainWarning());

      // Collect coins & powerups
      collectTrackPickups(
        subDt,
        this.player,
        this.track,
        this.powerups.isActive('magnet'),
        () => {
          if (this.coinStealTimer > 0 && this.coinStealAttackerId) {
            this.net.sendCoinStolenCredit(this.coinStealAttackerId, 1);
            return;
          }
          this.scoreSys.addCoin();
          this.audio.playCoin();
          this._recordMission('coins', 1);
        },
        (pType) => this._onPowerupCollected(pType)
      );

      const hit = checkObstacleCollisions(this.player, this.track, prevZ);
      if (hit && this.player.invincibleTimer <= 0) {
        pendingHit = hit;
        break;
      }
    }

    // Smooth camera base height so jumping over train-to-train gaps NEVER snaps or jitters the view!
    if (this.player.isGrounded) {
      this.camGroundY += (groundY - this.camGroundY) * Math.min(1, dt * 10);
    } else if (this.player.y < this.camGroundY - 0.35) {
      // Only lower camera baseline when player actually descends below previous roof level
      const targetDrop = Math.max(groundY, this.player.y);
      this.camGroundY += (targetDrop - this.camGroundY) * Math.min(1, dt * 6);
    }

    // Hidden achievement: survived full 10s chase after intentionally bonking the side wall!
    if (this.wallBonkStumbled && prevStumble > 0 && this.player.stumbleTimer <= 0) {
      this.wallBonkStumbled = false;
      this._unlockAchievement('hidden_wall_bonk');
    }

    // Roof running mission & achievement progress
    if (this.player.isGrounded && this.player.y >= CONFIG.TRAIN_HEIGHT - 0.25) {
      this.roofMetersAcc += deltaDist;
      this.runRoofMeters += deltaDist;
      if (this.runRoofMeters >= 200) {
        this._unlockAchievement('roof_surfer');
      }
      const roofCtx = this.track.getRoofContext(this.player.x, this.player.z, this.player.y);
      if (roofCtx.onMovingTrain) {
        this._unlockAchievement('oncoming_hop');
      }
      if (this.roofMetersAcc >= 5) {
        const whole = Math.floor(this.roofMetersAcc);
        this.roofMetersAcc -= whole;
        this._recordMission('roof_meters', whole);
      }
    }

    // Distance & score milestone + hidden zero-coin achievements
    if (this.scoreSys.distance >= 300 && this.scoreSys.runCoins === 0) {
      this._unlockAchievement('hidden_zero_coin');
    }
    if (this.scoreSys.distance >= 1000) this._unlockAchievement('first_1000m');
    if (this.scoreSys.distance >= 5000) this._unlockAchievement('runner_5000m');
    if (this.scoreSys.intScore >= 50000) this._unlockAchievement('score_50k');
    if (this.scoreSys.intScore >= 200000) this._unlockAchievement('score_200k');

    // Resolve obstacle hit caught during sub-stepping
    if (pendingHit) {
      if (pendingHit.kind === 'side') {
        this._applyStumble(pendingHit.bounceBack);
      } else {
        this._handleCrash(false);
      }
    }

    this._recordMission('run_score', this.scoreSys.intScore, true);

    // Daily Challenge replay recording & ghost playback
    if (this.sessionMode === 'daily') {
      this.replayRecorder.record(dt, this.player.x, this.player.y, this.player.z, this._getLocalAnimCode());
      if (this.dailyReplayPlayer) {
        const dg = this.ghosts.get('daily-ghost');
        if (dg) this.dailyReplayPlayer.update(dt, dg);
      }
    }

    // Real-time Multiplayer 12Hz state broadcast
    if ((this.sessionMode === 'race' || this.sessionMode === 'battle' || this.sessionMode === 'relay') && this.net.connected) {
      this.stateSendAcc += dt;
      if (this.stateSendAcc >= 0.08) {
        this.stateSendAcc = 0;
        this.net.sendState(
          this.player.x,
          this.player.y,
          this.player.z,
          this._getLocalAnimCode(),
          this.scoreSys.intScore,
          this.scoreSys.distance,
          this.scoreSys.runCoins,
          true,
          false
        );
      }
    }

    this._updateGhosts(dt, this.player.z);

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
      const yLerp = Math.min(1, dt * 6.5);
      this.camera.position.x += (targetX - this.camera.position.x) * lerp;
      this.camera.position.y += (targetY - this.camera.position.y) * yLerp;
      this.camera.position.z = targetZ;
      this.camCurrentTarget.x += (this.camTarget.x - this.camCurrentTarget.x) * lerp;
      this.camCurrentTarget.y += (this.camTarget.y - this.camCurrentTarget.y) * yLerp;
      this.camCurrentTarget.z = this.camTarget.z;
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
    const anyMateDowned =
      this.sessionMode === 'relay' &&
      !this.isRelayDowned &&
      Array.from(this.ghosts.values()).some((g) => g.downed);

    this.ui.hud.render({
      score: this.scoreSys.intScore,
      multiplier: mult,
      coins: this.scoreSys.runCoins,
      boards: this.save.data.hoverboards,
      keys: this.save.data.keys,
      themeName: this.themes.current.name,
      powerups: this.powerups.getActiveList(),
      inDanger: this.player.stumbleTimer > 0,
      mpRanks: this._buildMpRanks(),
      relayRescue: anyMateDowned
        ? { progress: this.relayRescueProgress, target: this.relayRescueTarget, active: true }
        : null,
      spectateText: this.isRelayDowned
        ? `👀 观战队友中 · 救援信号 ${this.relayRescueProgress}/${this.relayRescueTarget}`
        : null,
    });
  }

  // =========================================================================
  // MULTIPLAYER & DAILY CHALLENGE ORCHESTRATION
  // =========================================================================
  private _getLocalAnimCode(): GhostAnimCode {
    if (this.player.caughtAnim > 0 || this.isRelayDowned) return 5;
    if (this.player.isJetpack) return 3;
    if (this.player.isRolling) return 2;
    if (this.player.hasHoverboard) return 4;
    if (!this.player.isGrounded) return 1;
    return 0;
  }

  private _clearGhosts(): void {
    for (const g of this.ghosts.values()) {
      g.dispose();
    }
    this.ghosts.clear();
  }

  private _syncRoomGhosts(): void {
    const room = this.net.room;
    if (!room) return;
    const activeIds = new Set<string>();
    let idx = 0;
    for (const p of room.players) {
      if (p.id === this.net.myId) continue;
      activeIds.add(p.id);
      let g = this.ghosts.get(p.id);
      if (!g) {
        g = new GhostRunner(this.scene, p.id, p.name, p.charId, idx);
        this.ghosts.set(p.id, g);
      }
      g.alive = p.alive;
      g.downed = p.downed;
      idx++;
    }
    for (const [id, g] of this.ghosts) {
      if (!activeIds.has(id)) {
        g.dispose();
        this.ghosts.delete(id);
      }
    }
  }

  private _updateGhosts(dt: number, localZ: number): void {
    const ranks = this._buildMpRanks();
    for (const g of this.ghosts.values()) {
      g.update(dt, localZ);
      const rIdx = ranks.findIndex((r) => !r.isMe && r.name === g.name);
      const rankTag = rIdx >= 0 ? `#${rIdx + 1} ` : '';
      g.setLabel(`${rankTag}${g.name}`);
    }
  }

  private _buildMpRanks(): MpRankItem[] {
    if (this.sessionMode === 'solo') return [];
    const list: MpRankItem[] = [
      {
        name: this.save.data.playerName || '你',
        score: this.scoreSys.intScore,
        dist: Math.floor(this.scoreSys.distance),
        isMe: true,
        alive: !this.isRelayDowned && this.state.is(GameState.RUNNING),
        downed: this.isRelayDowned,
      },
    ];
    for (const g of this.ghosts.values()) {
      list.push({
        name: g.name,
        score: g.score,
        dist: Math.floor(g.dist),
        isMe: false,
        alive: g.alive,
        downed: g.downed,
      });
    }
    list.sort((a, b) => b.score - a.score || b.dist - a.dist);
    return list;
  }

  private async _mpConnect(code: string, name: string, mode?: MultiplayerMode): Promise<void> {
    try {
      this.ui.hud.toast(`正在连接房间 ${code}…`);
      await this.net.connectRoom(code, name, this.save.data.characters.selected, mode);
      this.ui.renderMpLobby(this.net.room, this.net.myId);
      this.ui.hud.toast(`✅ 已进入房间 ${this.net.room?.code ?? code}`);
    } catch (err) {
      this.ui.hud.toast(`❌ ${(err as Error).message}`);
    }
  }

  private _wireNetCallbacks(): void {
    this.net.setCallbacks({
      onRoomUpdate: (room) => {
        this.relayRescueProgress = room.rescueProgress;
        this.relayRescueTarget = room.rescueTarget;
        this.ui.renderMpLobby(room, this.net.myId);
        if (this.state.is(GameState.RUNNING)) {
          this._syncRoomGhosts();
          if (this.sessionMode === 'relay') {
            const anyMateDowned = room.players.some((p) => p.id !== this.net.myId && p.downed);
            this.track.spawnRescueBeacons = anyMateDowned && !this.isRelayDowned;
          }
        }
      },
      onCountdown: (count, seed, mode) => {
        if (count === 3 || !this.state.is(GameState.RUNNING)) {
          this._clearGhosts();
          this.startRun({ mode, seed, holdCountdown: true });
          this._syncRoomGhosts();
        }
        this.ui.hud.showCountdown(count);
        this.audio.playLane();
      },
      onMatchStart: (_seed, _mode) => {
        this.mpCountdownActive = false;
        this.ui.hud.showCountdown('GO!');
        this.audio.playPowerup();
        this.audio.startMusic();
        window.setTimeout(() => this.ui.hud.showCountdown(null), 650);
      },
      onRemoteState: (st) => {
        const g = this.ghosts.get(st.id);
        if (g) {
          g.setTargetState(st.x, st.y, st.z, st.anim, st.score, st.dist, st.alive, st.downed);
        }
      },
      onAttackReceived: (fromName, kind, lane) => {
        if (!this.state.is(GameState.RUNNING) || this.mpCountdownActive) return;
        if (kind === 'barrier') {
          this.track.spawnAttackBarrier(this.player.z + 42, lane);
          this.ui.hud.toast(`🚧 ${fromName} 向前方投送了路障！`);
        } else if (kind === 'chaser') {
          this.player.stumbleTimer = Math.max(this.player.stumbleTimer, 3.5);
          this.player.chaser.setChaseClose();
          this.audio.playStumble();
          this.ui.hud.toast(`🤖 ${fromName} 触发了巡逻加速！`);
        } else if (kind === 'magnet_steal') {
          this.coinStealTimer = 5.0;
          this.coinStealAttackerId =
            this.net.room?.players.find((p) => p.name === fromName)?.id ?? '';
          this.ui.hud.toast(`🧲 ${fromName} 正在劫掠你的金币 (5s)！`);
        }
      },
      onCoinsStolen: (amount) => {
        for (let i = 0; i < amount; i++) this.scoreSys.addCoin();
        this.audio.playCoin();
      },
      onRescueProgress: (progress, target, byName) => {
        this.relayRescueProgress = progress;
        this.relayRescueTarget = target;
        this.audio.playPowerup();
        this.ui.hud.toast(`📡 ${byName} 收集救援信号 (${progress}/${target})`);
      },
      onRelayRevive: (revivedId, revivedName, x, y, z) => {
        this.relayRescueProgress = 0;
        this.track.spawnRescueBeacons = false;
        if (revivedId === this.net.myId) {
          this.isRelayDowned = false;
          this.player.x = x;
          this.player.y = y;
          this.player.z = z;
          this.player.vy = 0;
          this.player.isGrounded = true;
          this.player.stumbleTimer = 0;
          this.player.caughtAnim = 0;
          this.player.rig.root.setEnabled(true);
          this.player.chaser.root.setEnabled(true);
          this.player.chaser.setRetreat();
          this.player.grantInvincibility(2.5);
          this.track.clearObstaclesAhead(z, 32);
          this.audio.playPowerup();
          this.ui.hud.toast('🎉 队友成功把你拉回赛道！获得 2.5 秒无敌！');
        } else {
          this._unlockAchievement('relay_hero');
          this.ui.hud.toast(`🎉 已成功救援 ${revivedName} 回到赛道！`);
        }
      },
      onMatchFinished: (rankings, teamDist, teamScore) => {
        if (this.mpMatchEnded) return;
        this.mpMatchEnded = true;
        this.lastMpRankings = rankings;
        this.lastRelaySummary =
          teamDist !== undefined && teamScore !== undefined ? { teamDist, teamScore } : null;

        if (
          this.sessionMode !== 'relay' &&
          rankings.length >= 2 &&
          rankings[0]?.id === this.net.myId
        ) {
          this._unlockAchievement('mp_winner');
        }

        if (this.state.is(GameState.RUNNING) || this.state.is(GameState.DYING)) {
          this.audio.stopMusic();
          this._enterGameOver();
        } else if (this.state.is(GameState.GAMEOVER)) {
          this.ui.showGameOver({
            score: this.scoreSys.intScore,
            best: this.save.data.highScore,
            runCoins: this.scoreSys.runCoins,
            distance: Math.floor(this.scoreSys.distance),
            isNewRecord: false,
            mpRankings: rankings,
            myId: this.net.myId,
            relaySummary: this.lastRelaySummary,
          });
        }
      },
      onError: (msg) => this.ui.hud.toast(`❌ ${msg}`),
      onDisconnect: () => {
        if (this.sessionMode === 'race' || this.sessionMode === 'battle' || this.sessionMode === 'relay') {
          this.ui.hud.toast('⚠ 与联机房间断开连接');
        }
        this.ui.renderMpLobby(null, '');
      },
    });
  }

  private async _loadDailyLeaderboard(): Promise<void> {
    try {
      const data = await NetClient.fetchDailyLeaderboard(getDailyDateString());
      this.dailyEntries = data.entries;
      this.ui.renderDailyLeaderboard(this.dailyEntries, this.dailyGhostEntry?.id ?? null);
    } catch {
      this.ui.renderDailyLeaderboard([], null);
    }
  }

  private async _startDailyChallenge(_name: string): Promise<void> {
    const date = getDailyDateString();
    const seed = hashSeedString(`rail-rush-daily-${date}`);
    this._clearGhosts();
    this.dailyReplayPlayer = null;

    if (this.dailyGhostEntry) {
      try {
        const rep = await NetClient.fetchDailyReplay(date, this.dailyGhostEntry.id);
        this.dailyReplayPlayer = new ReplayPlayer(rep.name, rep.charId, rep.score, rep.frames);
        const g = new GhostRunner(this.scene, 'daily-ghost', rep.name, rep.charId, 0);
        this.ghosts.set('daily-ghost', g);
      } catch {
        this.ui.hud.toast('⚠ 幽灵回放加载失败，将以单人每日赛道开始');
      }
    }

    this.startRun({ mode: 'daily', seed });
  }
}

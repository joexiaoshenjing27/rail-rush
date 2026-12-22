import { CONFIG, CHARACTERS } from '../core/Config';
import { getDailyDateString } from '../core/SeededRng';
import type { SaveManager, UpgradeKey } from '../core/Save';
import type { AudioManager } from '../core/Audio';
import { POWERUP_META } from '../systems/Powerups';
import { ACHIEVEMENTS } from '../systems/Achievements';
import type {
  DailyLeaderboardEntry,
  MultiplayerMode,
  RoomPlayerInfo,
  RoomSnapshot,
} from '../net/NetClient';
import { HudView } from './Hud';

const UPGRADE_KEYS: readonly UpgradeKey[] = ['magnet', 'jetpack', 'sneakers', 'multiplier'];

const MP_MODE_LABELS: Record<MultiplayerMode, string> = {
  race: '👻 幽灵竞速',
  battle: '⚡ 道具对抗',
  relay: '🤝 双人接力',
};

export interface MenuActions {
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onMenu: () => void;
  onRevive: () => void;
  onSkipRevive: () => void;
  onHoverboardClick: () => void;
  onToggleMute: () => void;
  onQualityChange: () => void;
  onCharacterChange: () => void;
  onSaveImported: () => void;
  onMpCreateRoom: (name: string, mode: MultiplayerMode) => void;
  onMpJoinRoom: (code: string, name: string) => void;
  onMpLeaveRoom: () => void;
  onMpToggleReady: () => void;
  onMpSetMode: (mode: MultiplayerMode) => void;
  onMpStartMatch: () => void;
  onDailyOpen: () => void;
  onDailyPickGhost: (entry: DailyLeaderboardEntry | null) => void;
  onDailyStart: (name: string) => void;
}

export class MenusController {
  private save: SaveManager;
  private audio: AudioManager;
  public hud: HudView;
  private actions!: MenuActions;

  public openModalId: string | null = null;
  private navButtons: HTMLButtonElement[];
  private navIndex = 0;
  private resetArmed = false;
  private resetTimer: number | null = null;

  private elMenuMain = document.getElementById('menu-main')!;
  private elOverlayPause = document.getElementById('overlay-pause')!;
  private elOverlayRevive = document.getElementById('overlay-revive')!;
  private elOverlayGameOver = document.getElementById('overlay-gameover')!;

  private elMenuCoins = document.getElementById('menu-coins')!;
  private elMenuKeys = document.getElementById('menu-keys')!;
  private elMenuBoards = document.getElementById('menu-boards')!;
  private elMenuHigh = document.getElementById('menu-highscore')!;
  private elMenuMult = document.getElementById('menu-mult-badge')!;
  private elMenuAch = document.getElementById('menu-ach-badge')!;

  private elMpNickname = document.getElementById('mp-nickname') as HTMLInputElement;
  private elMpCodeInput = document.getElementById('mp-room-code-input') as HTMLInputElement;
  private elMpEntry = document.getElementById('mp-room-entry')!;
  private elMpLobby = document.getElementById('mp-room-lobby')!;
  private elMpLobbyCode = document.getElementById('mp-lobby-code')!;
  private elMpLobbyModePill = document.getElementById('mp-lobby-mode-pill')!;
  private elMpHostModes = document.getElementById('mp-lobby-host-modes')!;
  private elMpPlayers = document.getElementById('mp-lobby-players')!;
  private elBtnMpStart = document.getElementById('btn-mp-start') as HTMLButtonElement;
  private elBtnMpReady = document.getElementById('btn-mp-ready') as HTMLButtonElement;
  private elDailyDate = document.getElementById('daily-date-label')!;
  private elDailyGhostPill = document.getElementById('daily-selected-ghost')!;
  private elDailyList = document.getElementById('daily-leaderboard-list')!;
  private elGoMpRankings = document.getElementById('gameover-mp-rankings')!;
  private selectedCreateMode: MultiplayerMode = 'race';

  private elReviveCount = document.getElementById('revive-countdown')!;
  private elReviveCost = document.getElementById('revive-cost')!;
  private elReviveOwned = document.getElementById('revive-owned')!;
  private elBtnRevive = document.getElementById('btn-revive') as HTMLButtonElement;

  private elGoNewRecord = document.getElementById('gameover-new-record')!;
  private elGoScore = document.getElementById('go-score')!;
  private elGoBest = document.getElementById('go-best')!;
  private elGoCoins = document.getElementById('go-coins')!;
  private elGoDist = document.getElementById('go-distance')!;

  private elSetVolume = document.getElementById('set-volume') as HTMLInputElement;
  private elSetVolumeVal = document.getElementById('set-volume-val')!;
  private elSetMusic = document.getElementById('set-music') as HTMLInputElement;
  private elSetSfx = document.getElementById('set-sfx') as HTMLInputElement;
  private elSetQuality = document.getElementById('set-quality') as HTMLSelectElement;
  private elSetFps = document.getElementById('set-fps') as HTMLInputElement;
  private elSaveText = document.getElementById('save-code-text') as HTMLTextAreaElement;
  private elResetHint = document.getElementById('reset-confirm-hint')!;

  constructor(save: SaveManager, audio: AudioManager) {
    this.save = save;
    this.audio = audio;
    this.hud = new HudView();
    this.navButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#menu-main [data-nav]'));
    this._bindEvents();
    this.syncSettingsUI();
    this.updateNavFocus();
  }

  setActions(actions: MenuActions): void {
    this.actions = actions;
  }

  private _bindEvents(): void {
    document.getElementById('btn-play')!.addEventListener('click', () => this.actions.onPlay());
    document.getElementById('btn-multiplayer')!.addEventListener('click', () => this.openModal('modal-multiplayer'));
    document.getElementById('btn-shop')!.addEventListener('click', () => this.openModal('modal-shop'));
    document.getElementById('btn-missions')!.addEventListener('click', () => this.openModal('modal-missions'));
    document.getElementById('btn-achievements')!.addEventListener('click', () => this.openModal('modal-achievements'));
    document.getElementById('btn-characters')!.addEventListener('click', () => this.openModal('modal-characters'));
    document.getElementById('btn-controls')!.addEventListener('click', () => this.openModal('modal-controls'));
    document.getElementById('btn-settings')!.addEventListener('click', () => this.openModal('modal-settings'));

    // Multiplayer modal bindings
    this.elMpNickname.value = this.save.data.playerName || '';
    this.elMpNickname.addEventListener('change', () => {
      this.save.data.playerName = this.elMpNickname.value.trim().slice(0, 12);
      this.save.save();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-mp-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.mpTab;
        document.querySelectorAll<HTMLButtonElement>('[data-mp-tab]').forEach((t) => {
          t.classList.toggle('active', t === tab);
        });
        document.getElementById('mp-pane-room')!.classList.toggle('hidden', target !== 'room');
        document.getElementById('mp-pane-daily')!.classList.toggle('hidden', target !== 'daily');
        if (target === 'daily') {
          this.elDailyDate.textContent = getDailyDateString();
          this.actions.onDailyOpen();
        }
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-mp-mode]').forEach((card) => {
      card.addEventListener('click', () => {
        this.selectedCreateMode = (card.dataset.mpMode as MultiplayerMode) || 'race';
        document.querySelectorAll<HTMLButtonElement>('[data-mp-mode]').forEach((c) => {
          c.classList.toggle('selected', c === card);
        });
      });
    });

    document.getElementById('btn-mp-create')!.addEventListener('click', () => {
      this.actions.onMpCreateRoom(this._getPlayerName(), this.selectedCreateMode);
    });
    document.getElementById('btn-mp-join')!.addEventListener('click', () => {
      const code = this.elMpCodeInput.value.trim().toUpperCase();
      if (code.length < 2) {
        this.hud.toast('请输入 4 位房间码');
        return;
      }
      this.actions.onMpJoinRoom(code, this._getPlayerName());
    });
    document.getElementById('btn-mp-copy')!.addEventListener('click', () => {
      const code = this.elMpLobbyCode.textContent || '';
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code).then(
          () => this.hud.toast(`📋 房间码 ${code} 已复制`),
          () => this.hud.toast(`房间码：${code}`)
        );
      } else {
        this.hud.toast(`房间码：${code}`);
      }
    });
    document.querySelectorAll<HTMLButtonElement>('[data-host-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onMpSetMode((btn.dataset.hostMode as MultiplayerMode) || 'race');
      });
    });
    this.elBtnMpStart.addEventListener('click', () => this.actions.onMpStartMatch());
    this.elBtnMpReady.addEventListener('click', () => this.actions.onMpToggleReady());
    document.getElementById('btn-mp-leave')!.addEventListener('click', () => this.actions.onMpLeaveRoom());
    document.getElementById('btn-daily-start')!.addEventListener('click', () => {
      this.actions.onDailyStart(this._getPlayerName());
    });

    document.getElementById('btn-pause')!.addEventListener('click', () => this.actions.onPause());
    document.getElementById('btn-mute')!.addEventListener('click', () => this.actions.onToggleMute());
    document.getElementById('btn-hud-board')!.addEventListener('click', () => this.actions.onHoverboardClick());

    document.getElementById('btn-resume')!.addEventListener('click', () => this.actions.onResume());
    document.getElementById('btn-pause-restart')!.addEventListener('click', () => this.actions.onPlay());
    document.getElementById('btn-pause-menu')!.addEventListener('click', () => this.actions.onMenu());

    this.elBtnRevive.addEventListener('click', () => this.actions.onRevive());
    document.getElementById('btn-skip-revive')!.addEventListener('click', () => this.actions.onSkipRevive());

    document.getElementById('btn-retry')!.addEventListener('click', () => this.actions.onPlay());
    document.getElementById('btn-gameover-shop')!.addEventListener('click', () => this.openModal('modal-shop'));
    document.getElementById('btn-gameover-menu')!.addEventListener('click', () => this.actions.onMenu());

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal());
    });
    document.querySelectorAll('.modal').forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this.closeModal();
      });
    });

    this.elSetVolume.addEventListener('input', () => {
      this.save.data.settings.volume = Number(this.elSetVolume.value) / 100;
      this.elSetVolumeVal.textContent = `${this.elSetVolume.value}%`;
      this.audio.applySettings();
      this.save.save();
    });
    this.elSetMusic.addEventListener('change', () => {
      this.save.data.settings.music = this.elSetMusic.checked;
      this.audio.applySettings();
      this.save.save();
    });
    this.elSetSfx.addEventListener('change', () => {
      this.save.data.settings.sfx = this.elSetSfx.checked;
      this.audio.applySettings();
      this.save.save();
    });
    this.elSetQuality.addEventListener('change', () => {
      this.save.data.settings.quality = this.elSetQuality.value === 'low' ? 'low' : 'high';
      this.save.save();
      this.actions.onQualityChange();
    });
    this.elSetFps.addEventListener('change', () => {
      this.save.data.settings.showFps = this.elSetFps.checked;
      this.save.save();
      this.hud.setShowFps(this.save.data.settings.showFps);
    });

    document.getElementById('btn-export-save')!.addEventListener('click', () => {
      const code = this.save.exportCode();
      this.elSaveText.value = code;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code).then(
          () => this.hud.toast('📤 存档码已导出并复制'),
          () => this.hud.toast('📤 存档码已生成，请手动复制')
        );
      } else {
        this.hud.toast('📤 存档码已生成，请手动复制');
      }
    });

    document.getElementById('btn-import-save')!.addEventListener('click', () => {
      const res = this.save.importCode(this.elSaveText.value);
      if (res.ok) {
        this.syncSettingsUI();
        this.refreshMenuStats();
        this.actions.onSaveImported();
        this.hud.toast('📥 存档导入成功！');
      } else {
        this.hud.toast(`❌ ${res.error}`);
      }
    });

    document.getElementById('btn-reset-save')!.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.elResetHint.classList.remove('hidden');
        if (this.resetTimer) window.clearTimeout(this.resetTimer);
        this.resetTimer = window.setTimeout(() => {
          this.resetArmed = false;
          this.elResetHint.classList.add('hidden');
        }, 4500);
        return;
      }
      this.resetArmed = false;
      this.elResetHint.classList.add('hidden');
      this.save.reset();
      this.syncSettingsUI();
      this.refreshMenuStats();
      this.actions.onSaveImported();
      this.hud.toast('🗑 进度已重置');
    });
  }

  syncSettingsUI(): void {
    const s = this.save.data.settings;
    this.elSetVolume.value = String(Math.round(s.volume * 100));
    this.elSetVolumeVal.textContent = `${this.elSetVolume.value}%`;
    this.elSetMusic.checked = s.music;
    this.elSetSfx.checked = s.sfx;
    this.elSetQuality.value = s.quality;
    this.elSetFps.checked = s.showFps;
    this.hud.setShowFps(s.showFps);
  }

  moveMenuFocus(delta: number): void {
    if (!this.navButtons.length) return;
    this.navIndex = (this.navIndex + delta + this.navButtons.length) % this.navButtons.length;
    this.updateNavFocus();
  }

  updateNavFocus(): void {
    this.navButtons.forEach((btn, i) => btn.classList.toggle('nav-focused', i === this.navIndex));
  }

  triggerFocusedMenuButton(): void {
    this.navButtons[this.navIndex]?.click();
  }

  refreshMenuStats(): void {
    const d = this.save.data;
    this.elMenuCoins.textContent = String(d.coins);
    this.elMenuKeys.textContent = String(d.keys);
    this.elMenuBoards.textContent = String(d.hoverboards);
    this.elMenuHigh.textContent = d.highScore.toLocaleString();
    this.elMenuMult.textContent = `x${d.scoreMultiplierLevel}`;
    this.elMenuAch.textContent = `${d.achievements.length}/${ACHIEVEMENTS.length}`;
  }

  private _getPlayerName(): string {
    const val = this.elMpNickname.value.trim().slice(0, 12);
    if (val) {
      this.save.data.playerName = val;
      this.save.save();
      return val;
    }
    return this.save.data.playerName || '疾跑者';
  }

  renderMpLobby(room: RoomSnapshot | null, myId: string): void {
    if (!room) {
      this.elMpEntry.classList.remove('hidden');
      this.elMpLobby.classList.add('hidden');
      return;
    }
    this.elMpEntry.classList.add('hidden');
    this.elMpLobby.classList.remove('hidden');
    this.elMpLobbyCode.textContent = room.code;
    this.elMpLobbyModePill.textContent = MP_MODE_LABELS[room.mode] ?? room.mode;

    const isHost = room.hostId === myId;
    this.elMpHostModes.classList.toggle('hidden', !isHost);
    this.elMpHostModes.querySelectorAll<HTMLButtonElement>('[data-host-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.hostMode === room.mode);
    });

    const me = room.players.find((p) => p.id === myId);
    this.elBtnMpStart.classList.toggle('hidden', !isHost);
    this.elBtnMpReady.classList.toggle('hidden', isHost);
    if (me && !isHost) {
      this.elBtnMpReady.textContent = me.ready ? '取消准备' : '✓ 准备';
    }

    this.elMpPlayers.innerHTML = room.players
      .map((p) => {
        const badge = p.isHost ? '👑 房主' : p.ready ? '✅ 已准备' : '⏳ 等待中';
        const meTag = p.id === myId ? ' (你)' : '';
        return `<div class="mp-player-item"><span>${p.name}${meTag}</span><span>${badge}</span></div>`;
      })
      .join('');
  }

  renderDailyLeaderboard(entries: DailyLeaderboardEntry[], selectedGhostId: string | null): void {
    this.elDailyDate.textContent = getDailyDateString();
    if (!entries.length) {
      this.elDailyList.innerHTML = '<div class="modal-tip">今日暂无记录，快来跑出第一名并留下你的幽灵回放！</div>';
      return;
    }
    this.elDailyList.innerHTML = entries
      .map((e, idx) => {
        const picked = selectedGhostId === e.id;
        const btn = e.hasReplay
          ? `<button class="btn-ghost-pick" data-ghost-id="${e.id}">${picked ? '✓ 已选幽灵' : '👻 挑战幽灵'}</button>`
          : '';
        return `
          <div class="daily-row">
            <div class="daily-row-left">
              <span class="daily-rank-num">#${idx + 1}</span>
              <span>${e.name}</span>
              <span style="color:#475569;font-size:12px;">${e.score.toLocaleString()}分 · ${e.distance}m</span>
            </div>
            ${btn}
          </div>`;
      })
      .join('');

    this.elDailyList.querySelectorAll<HTMLButtonElement>('[data-ghost-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ghostId!;
        const entry = entries.find((x) => x.id === id) || null;
        this.actions.onDailyPickGhost(selectedGhostId === id ? null : entry);
      });
    });
  }

  setDailySelectedGhost(entry: DailyLeaderboardEntry | null): void {
    if (!entry) {
      this.elDailyGhostPill.classList.add('hidden');
      return;
    }
    this.elDailyGhostPill.classList.remove('hidden');
    this.elDailyGhostPill.innerHTML = `<span>👻 当前挑战幽灵：${entry.name} (${entry.score.toLocaleString()}分)</span><button class="btn-copy-code" id="btn-clear-daily-ghost">取消</button>`;
    document.getElementById('btn-clear-daily-ghost')?.addEventListener('click', () => {
      this.actions.onDailyPickGhost(null);
    });
  }

  showMainMenu(): void {
    this.closeModal();
    this.refreshMenuStats();
    this.hud.setVisible(false, this.save.data.settings.showFps);
    this.elOverlayPause.classList.add('hidden');
    this.elOverlayRevive.classList.add('hidden');
    this.elOverlayGameOver.classList.add('hidden');
    this.elMenuMain.classList.remove('hidden');
    this.navIndex = 0;
    this.updateNavFocus();
  }

  showRunning(): void {
    this.closeModal();
    this.elMenuMain.classList.add('hidden');
    this.elOverlayPause.classList.add('hidden');
    this.elOverlayRevive.classList.add('hidden');
    this.elOverlayGameOver.classList.add('hidden');
    this.hud.setVisible(true, this.save.data.settings.showFps);
  }

  showPause(): void {
    this.elOverlayPause.classList.remove('hidden');
  }

  showRevive(cost: number, owned: number, seconds: number): void {
    this.elReviveCost.textContent = String(cost);
    this.elReviveOwned.textContent = String(owned);
    this.elReviveCount.textContent = String(seconds);
    this.elBtnRevive.disabled = owned < cost;
    this.elOverlayRevive.classList.remove('hidden');
  }

  updateReviveCountdown(seconds: number): void {
    this.elReviveCount.textContent = String(seconds);
  }

  showGameOver(opts: {
    score: number;
    best: number;
    runCoins: number;
    distance: number;
    isNewRecord: boolean;
    mpRankings?: RoomPlayerInfo[];
    myId?: string;
    relaySummary?: { teamDist: number; teamScore: number } | null;
    dailyRankText?: string | null;
  }): void {
    this.elOverlayRevive.classList.add('hidden');
    this.hud.setVisible(false, this.save.data.settings.showFps);
    this.elGoNewRecord.classList.toggle('hidden', !opts.isNewRecord);
    this.elGoScore.textContent = opts.score.toLocaleString();
    this.elGoBest.textContent = opts.best.toLocaleString();
    this.elGoCoins.textContent = `+${opts.runCoins}`;
    this.elGoDist.textContent = `${opts.distance}m`;

    if (opts.mpRankings && opts.mpRankings.length > 0) {
      const header = opts.relaySummary
        ? `<div class="go-mp-row" style="color:#16a34a;"><span>🤝 双人接力合计</span><span>${opts.relaySummary.teamScore.toLocaleString()}分 · ${opts.relaySummary.teamDist}m</span></div>`
        : '';
      this.elGoMpRankings.innerHTML =
        header +
        opts.mpRankings
          .map((p, i) => {
            const isMe = p.id === opts.myId;
            return `<div class="go-mp-row${isMe ? ' is-me' : ''}"><span>#${i + 1} ${p.name}${isMe ? ' (你)' : ''}</span><span>${p.score.toLocaleString()}分 · ${p.dist}m</span></div>`;
          })
          .join('');
      this.elGoMpRankings.classList.remove('hidden');
    } else if (opts.dailyRankText) {
      this.elGoMpRankings.innerHTML = `<div class="go-mp-row is-me"><span>📅 每日挑战</span><span>${opts.dailyRankText}</span></div>`;
      this.elGoMpRankings.classList.remove('hidden');
    } else {
      this.elGoMpRankings.classList.add('hidden');
    }

    this.elOverlayGameOver.classList.remove('hidden');
    this.refreshMenuStats();
  }

  openModal(modalId: string): void {
    this.closeModal();
    const modal = document.getElementById(modalId);
    if (!modal) return;
    this.hud.clearToasts();
    this.openModalId = modalId;
    document.body.classList.add('modal-open');
    if (modalId === 'modal-shop') this.renderShop();
    if (modalId === 'modal-missions') this.renderMissions();
    if (modalId === 'modal-achievements') this.renderAchievements();
    if (modalId === 'modal-characters') this.renderCharacters();
    if (modalId === 'modal-settings') this.syncSettingsUI();
    if (modalId === 'modal-multiplayer') {
      this.elMpNickname.value = this.save.data.playerName || '';
      this.elDailyDate.textContent = getDailyDateString();
    }
    modal.classList.remove('hidden');
  }

  renderAchievements(): void {
    const unlockedSet = new Set(this.save.data.achievements);
    const hiddenTotal = ACHIEVEMENTS.filter((a) => a.category === 'hidden').length;
    const hiddenUnlocked = ACHIEVEMENTS.filter((a) => a.category === 'hidden' && unlockedSet.has(a.id)).length;
    document.getElementById('ach-count-val')!.textContent = `${unlockedSet.size} / ${ACHIEVEMENTS.length}`;
    document.getElementById('ach-hidden-val')!.textContent = `${hiddenUnlocked} / ${hiddenTotal}`;

    document.getElementById('achievements-list')!.innerHTML = ACHIEVEMENTS.map((a) => {
      const done = unlockedSet.has(a.id);
      const isHiddenLocked = a.category === 'hidden' && !done;
      const icon = isHiddenLocked ? '❓' : a.icon;
      const title = isHiddenLocked ? '??? 隐藏彩蛋成就' : a.title;
      const desc = isHiddenLocked ? (a.hiddenHint || '探索赛道中的奇妙机制以解锁…') : a.desc;
      const reward = `★${a.rewardCoins}${a.rewardKeys ? ` + 🔑${a.rewardKeys}` : ''}`;
      return `
        <div class="ach-card ${done ? 'unlocked' : isHiddenLocked ? 'locked-hidden' : ''}">
          <div class="ach-icon">${icon}</div>
          <div class="ach-info">
            <div class="ach-title">${done ? '✅ ' : ''}${title}</div>
            <div class="ach-desc">${desc}</div>
          </div>
          <div class="ach-reward">${done ? '已领取' : reward}</div>
        </div>`;
    }).join('');
  }

  closeModal(): void {
    if (!this.openModalId) return;
    document.getElementById(this.openModalId)?.classList.add('hidden');
    this.openModalId = null;
    document.body.classList.remove('modal-open');
    this.refreshMenuStats();
  }

  renderShop(): void {
    const coins = this.save.data.coins;
    document.getElementById('shop-coins')!.textContent = String(coins);

    const cons = document.getElementById('shop-consumables')!;
    cons.innerHTML = `
      <div class="shop-item">
        <div class="shop-item-info">
          <div class="shop-item-title">🛹 防撞滑板 (持有 ${this.save.data.hoverboards})</div>
          <div class="shop-item-desc">持续 30 秒，抵挡 1 次致命撞击</div>
        </div>
        <button class="btn-buy" id="buy-board" ${coins < CONFIG.HOVERBOARD_COST ? 'disabled' : ''}>★ ${CONFIG.HOVERBOARD_COST}</button>
      </div>
      <div class="shop-item">
        <div class="shop-item-info">
          <div class="shop-item-title">🎁 神秘补给盒</div>
          <div class="shop-item-desc">随机开出金币、滑板或复活钥匙</div>
        </div>
        <button class="btn-buy" id="buy-mystery" ${coins < CONFIG.MYSTERY_BOX_COST ? 'disabled' : ''}>★ ${CONFIG.MYSTERY_BOX_COST}</button>
      </div>
    `;

    document.getElementById('buy-board')!.addEventListener('click', () => {
      if (this.save.buyHoverboard()) {
        this.audio.playCoin();
        this.hud.toast('🛹 防撞滑板 +1');
        this.renderShop();
        this.refreshMenuStats();
      }
    });

    document.getElementById('buy-mystery')!.addEventListener('click', () => {
      const reward = this.save.buyMysteryBox();
      if (reward) {
        this.audio.playPowerup();
        this.hud.toast(`🎁 神秘盒：${reward.label}`);
        this.renderShop();
        this.refreshMenuStats();
      }
    });

    const upg = document.getElementById('shop-upgrades')!;
    upg.innerHTML = '';
    for (const key of UPGRADE_KEYS) {
      const meta = POWERUP_META[key];
      const lv = this.save.data.upgrades[key];
      const cost = this.save.getUpgradeCost(key);
      const curDur = meta.baseDuration + lv * 2;
      const pips = Array.from(
        { length: CONFIG.MAX_UPGRADE_LEVEL },
        (_, i) => `<span class="level-pip ${i < lv ? 'filled' : ''}"></span>`
      ).join('');
      const maxClass = cost === null ? ' btn-buy-max' : '';

      const item = document.createElement('div');
      item.className = 'shop-item';
      item.innerHTML = `
        <div class="shop-item-info">
          <div class="shop-item-title">${meta.icon} ${meta.name} (Lv.${lv}/${CONFIG.MAX_UPGRADE_LEVEL})</div>
          <div class="shop-item-desc">${meta.desc} · 当前 ${curDur} 秒</div>
          <div class="level-pips">${pips}</div>
        </div>
        <button class="btn-buy${maxClass}" data-upgrade="${key}" ${cost === null || coins < cost ? 'disabled' : ''}>
          ${cost === null ? '已满级' : `★ ${cost}`}
        </button>
      `;
      upg.appendChild(item);
    }

    upg.querySelectorAll<HTMLButtonElement>('[data-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.upgrade as UpgradeKey;
        if (this.save.buyUpgrade(key)) {
          this.audio.playPowerup();
          this.hud.toast(`⬆ ${POWERUP_META[key].name} 升级成功！`);
          this.renderShop();
          this.refreshMenuStats();
        }
      });
    });
  }

  renderMissions(): void {
    const d = this.save.data;
    document.getElementById('missions-mult')!.textContent = `x${d.scoreMultiplierLevel}`;
    document.getElementById('missions-set')!.textContent = `第 ${d.missionSet} 组`;
    document.getElementById('missions-list')!.innerHTML = d.missions
      .map((m) => {
        const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
        return `
          <div class="mission-card ${m.done ? 'done' : ''}">
            <div class="mission-head">
              <span>${m.done ? '✅' : '🎯'} ${m.title}</span>
              <span>${m.progress} / ${m.target}</span>
            </div>
            <div class="mission-bar"><div class="mission-bar-fill" style="width:${pct}%"></div></div>
          </div>`;
      })
      .join('');
  }

  renderCharacters(): void {
    const d = this.save.data;
    document.getElementById('chars-coins')!.textContent = String(d.coins);
    const list = document.getElementById('characters-list')!;
    list.innerHTML = '';

    for (const c of CHARACTERS) {
      const unlocked = d.characters.unlocked.includes(c.id);
      const selected = d.characters.selected === c.id;
      const btnStateClass = selected
        ? ' btn-buy-selected'
        : unlocked
          ? ' btn-buy-equip'
          : '';
      const card = document.createElement('div');
      card.className = `char-card ${selected ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="char-avatar" style="background:${c.colors.jacket}">${c.emoji}</div>
        <div class="shop-item-title">${c.name} (${c.en})</div>
        <div class="shop-item-desc">${c.desc}</div>
        <button class="btn-buy${btnStateClass}" data-char="${c.id}" ${!unlocked && d.coins < c.cost ? 'disabled' : ''}>
          ${selected ? '✓ 已出战' : unlocked ? '选择出战' : `解锁 ★ ${c.cost}`}
        </button>
      `;
      list.appendChild(card);
    }

    list.querySelectorAll<HTMLButtonElement>('[data-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.save.selectOrBuyCharacter(btn.dataset.char!);
        if (res.ok && res.char) {
          this.audio.playPowerup();
          this.actions.onCharacterChange();
          this.hud.toast(
            res.action === 'unlocked' ? `🎉 解锁并切换：${res.char.name}` : `🏃 已切换：${res.char.name}`
          );
          this.renderCharacters();
          this.refreshMenuStats();
        } else if (res.reason) {
          this.hud.toast(`❌ ${res.reason}`);
        }
      });
    });
  }
}

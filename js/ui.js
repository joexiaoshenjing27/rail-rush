import {
  CHARACTERS,
  HOVERBOARD_COST,
  MYSTERY_BOX_COST,
  MAX_UPGRADE_LEVEL,
} from './save.js';
import { POWERUP_META } from './powerups.js';

const UPGRADE_KEYS = ['magnet', 'jetpack', 'sneakers', 'multiplier'];

export class UIManager {
  constructor(saveManager, audioManager) {
    this.save = saveManager;
    this.audio = audioManager;
    this.actions = {};
    this.openModalId = null;
    this.resetArmed = false;
    this.resetArmTimer = null;

    this.navButtons = Array.from(document.querySelectorAll('#menu-main [data-nav]'));
    this.navIndex = 0;

    this._cacheDom();
    this._bindEvents();
    this.syncSettingsUI();
    this.updateNavFocus();
  }

  setActions(actions) {
    this.actions = actions;
  }

  _cacheDom() {
    this.elHud = document.getElementById('hud');
    this.elHudScore = document.getElementById('hud-score');
    this.elHudMult = document.getElementById('hud-multiplier');
    this.elHudCoins = document.getElementById('hud-coins');
    this.elHudBoards = document.getElementById('hud-boards');
    this.elHudKeys = document.getElementById('hud-keys');
    this.elHudFps = document.getElementById('hud-fps');
    this.elHudPowerups = document.getElementById('hud-powerups');
    this.elHudDanger = document.getElementById('hud-danger');
    this.elBtnMute = document.getElementById('btn-mute');

    this.elMenuMain = document.getElementById('menu-main');
    this.elMenuCoins = document.getElementById('menu-coins');
    this.elMenuKeys = document.getElementById('menu-keys');
    this.elMenuBoards = document.getElementById('menu-boards');
    this.elMenuHighScore = document.getElementById('menu-highscore');
    this.elMenuMultBadge = document.getElementById('menu-mult-badge');

    this.elOverlayPause = document.getElementById('overlay-pause');
    this.elOverlayRevive = document.getElementById('overlay-revive');
    this.elOverlayGameOver = document.getElementById('overlay-gameover');

    this.elReviveCountdown = document.getElementById('revive-countdown');
    this.elReviveCost = document.getElementById('revive-cost');
    this.elReviveOwned = document.getElementById('revive-owned');
    this.elBtnRevive = document.getElementById('btn-revive');

    this.elGoNewRecord = document.getElementById('gameover-new-record');
    this.elGoScore = document.getElementById('go-score');
    this.elGoBest = document.getElementById('go-best');
    this.elGoCoins = document.getElementById('go-coins');
    this.elGoDistance = document.getElementById('go-distance');

    this.elToastContainer = document.getElementById('toast-container');

    // Settings
    this.elSetVolume = document.getElementById('set-volume');
    this.elSetVolumeVal = document.getElementById('set-volume-val');
    this.elSetMusic = document.getElementById('set-music');
    this.elSetSfx = document.getElementById('set-sfx');
    this.elSetQuality = document.getElementById('set-quality');
    this.elSetFps = document.getElementById('set-fps');
    this.elSaveCodeText = document.getElementById('save-code-text');
    this.elResetHint = document.getElementById('reset-confirm-hint');
  }

  _bindEvents() {
    document.getElementById('btn-play').addEventListener('click', () => this.actions.onPlay?.());
    document.getElementById('btn-shop').addEventListener('click', () => this.openModal('modal-shop'));
    document.getElementById('btn-missions').addEventListener('click', () => this.openModal('modal-missions'));
    document.getElementById('btn-characters').addEventListener('click', () => this.openModal('modal-characters'));
    document.getElementById('btn-controls').addEventListener('click', () => this.openModal('modal-controls'));
    document.getElementById('btn-settings').addEventListener('click', () => this.openModal('modal-settings'));

    document.getElementById('btn-pause').addEventListener('click', () => this.actions.onPause?.());
    this.elBtnMute.addEventListener('click', () => this.actions.onToggleMute?.());

    document.getElementById('btn-resume').addEventListener('click', () => this.actions.onResume?.());
    document.getElementById('btn-pause-restart').addEventListener('click', () => this.actions.onPlay?.());
    document.getElementById('btn-pause-menu').addEventListener('click', () => this.actions.onMenu?.());

    this.elBtnRevive.addEventListener('click', () => this.actions.onRevive?.());
    document.getElementById('btn-skip-revive').addEventListener('click', () => this.actions.onSkipRevive?.());

    document.getElementById('btn-retry').addEventListener('click', () => this.actions.onPlay?.());
    document.getElementById('btn-gameover-shop').addEventListener('click', () => {
      this.openModal('modal-shop');
    });
    document.getElementById('btn-gameover-menu').addEventListener('click', () => this.actions.onMenu?.());

    // Close modal buttons & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal());
    });
    document.querySelectorAll('.modal').forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this.closeModal();
      });
    });

    // Settings controls
    this.elSetVolume.addEventListener('input', () => {
      const val = Number(this.elSetVolume.value) / 100;
      this.save.data.settings.volume = val;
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
      this.save.data.settings.quality = this.elSetQuality.value;
      this.save.save();
      this.actions.onQualityChange?.();
    });
    this.elSetFps.addEventListener('change', () => {
      this.save.data.settings.showFps = this.elSetFps.checked;
      this.save.save();
      this.elHudFps.classList.toggle('hidden', !this.save.data.settings.showFps);
    });

    // Save Export / Import
    document.getElementById('btn-export-save').addEventListener('click', () => {
      const code = this.save.exportCode();
      this.elSaveCodeText.value = code;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(
          () => this.toast('📤 存档码已导出并复制到剪贴板'),
          () => this.toast('📤 存档码已生成，请手动复制')
        );
      } else {
        this.toast('📤 存档码已生成，请手动复制');
      }
    });

    document.getElementById('btn-import-save').addEventListener('click', () => {
      const res = this.save.importCode(this.elSaveCodeText.value);
      if (res.ok) {
        this.syncSettingsUI();
        this.refreshMenuStats();
        this.actions.onSaveImported?.();
        this.toast('📥 存档导入成功！');
      } else {
        this.toast(`❌ ${res.error}`);
      }
    });

    // Two-step Reset Save
    document.getElementById('btn-reset-save').addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.elResetHint.classList.remove('hidden');
        clearTimeout(this.resetArmTimer);
        this.resetArmTimer = setTimeout(() => {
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
      this.actions.onSaveImported?.();
      this.toast('🗑 进度已重置为初始状态');
    });
  }

  syncSettingsUI() {
    const s = this.save.data.settings;
    this.elSetVolume.value = Math.round(s.volume * 100);
    this.elSetVolumeVal.textContent = `${this.elSetVolume.value}%`;
    this.elSetMusic.checked = Boolean(s.music);
    this.elSetSfx.checked = Boolean(s.sfx);
    this.elSetQuality.value = s.quality || 'high';
    this.elSetFps.checked = Boolean(s.showFps);
    this.elHudFps.classList.toggle('hidden', !s.showFps);
  }

  setMuteIcon(muted) {
    this.elBtnMute.textContent = muted ? '🔇' : '🔊';
  }

  updateFPS(fps) {
    if (this.save.data.settings.showFps) {
      this.elHudFps.textContent = `${fps} FPS`;
    }
  }

  toast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    this.elToastContainer.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 2600);
  }

  moveMenuFocus(delta) {
    if (!this.navButtons.length) return;
    this.navIndex = (this.navIndex + delta + this.navButtons.length) % this.navButtons.length;
    this.updateNavFocus();
  }

  updateNavFocus() {
    this.navButtons.forEach((btn, idx) => {
      btn.classList.toggle('nav-focused', idx === this.navIndex);
    });
  }

  triggerFocusedMenuButton() {
    const btn = this.navButtons[this.navIndex];
    if (btn) btn.click();
  }

  refreshMenuStats() {
    const d = this.save.data;
    this.elMenuCoins.textContent = d.coins;
    this.elMenuKeys.textContent = d.keys;
    this.elMenuBoards.textContent = d.hoverboards;
    this.elMenuHighScore.textContent = d.highScore.toLocaleString();
    this.elMenuMultBadge.textContent = `x${d.scoreMultiplierLevel}`;
  }

  showMainMenu() {
    this.closeModal();
    this.refreshMenuStats();
    this.elHud.classList.add('hidden');
    this.elOverlayPause.classList.add('hidden');
    this.elOverlayRevive.classList.add('hidden');
    this.elOverlayGameOver.classList.add('hidden');
    this.elMenuMain.classList.remove('hidden');
    this.navIndex = 0;
    this.updateNavFocus();
  }

  showRunningHUD() {
    this.closeModal();
    this.elMenuMain.classList.add('hidden');
    this.elOverlayPause.classList.add('hidden');
    this.elOverlayRevive.classList.add('hidden');
    this.elOverlayGameOver.classList.add('hidden');
    this.elHud.classList.remove('hidden');
    this.elHudFps.classList.toggle('hidden', !this.save.data.settings.showFps);
  }

  showPause() {
    this.elOverlayPause.classList.remove('hidden');
  }

  showRevive(cost, owned, seconds) {
    this.elReviveCost.textContent = cost;
    this.elReviveOwned.textContent = owned;
    this.elReviveCountdown.textContent = seconds;
    this.elBtnRevive.disabled = owned < cost;
    this.elOverlayRevive.classList.remove('hidden');
  }

  updateReviveCountdown(seconds) {
    this.elReviveCountdown.textContent = seconds;
  }

  showGameOver({ score, best, runCoins, distance, isNewRecord }) {
    this.elOverlayRevive.classList.add('hidden');
    this.elHud.classList.add('hidden');
    this.elGoNewRecord.classList.toggle('hidden', !isNewRecord);
    this.elGoScore.textContent = score.toLocaleString();
    this.elGoBest.textContent = best.toLocaleString();
    this.elGoCoins.textContent = `+${runCoins}`;
    this.elGoDistance.textContent = `${distance}m`;
    this.elOverlayGameOver.classList.remove('hidden');
    this.refreshMenuStats();
  }

  updateHUD({ score, multiplier, coins, boards, keys, powerups, inDanger }) {
    this.elHudScore.textContent = String(score).padStart(6, '0');
    this.elHudMult.textContent = `x${multiplier}`;
    this.elHudCoins.textContent = coins;
    this.elHudBoards.textContent = boards;
    this.elHudKeys.textContent = keys;
    this.elHudDanger.classList.toggle('hidden', !inDanger);

    // Render active powerup bars
    this.elHudPowerups.innerHTML = powerups
      .map(
        (p) => `
        <div class="powerup-item">
          <div class="powerup-icon">${p.icon}</div>
          <div class="powerup-bar-wrap">
            <div class="powerup-label">
              <span>${p.name}</span>
              <span>${p.remaining.toFixed(1)}s</span>
            </div>
            <div class="powerup-track">
              <div class="powerup-fill" style="width:${Math.round(p.ratio * 100)}%"></div>
            </div>
          </div>
        </div>`
      )
      .join('');
  }

  openModal(modalId) {
    this.closeModal();
    const modal = document.getElementById(modalId);
    if (!modal) return;
    this.openModalId = modalId;
    if (modalId === 'modal-shop') this.renderShop();
    if (modalId === 'modal-missions') this.renderMissions();
    if (modalId === 'modal-characters') this.renderCharacters();
    if (modalId === 'modal-settings') this.syncSettingsUI();
    modal.classList.remove('hidden');
  }

  closeModal() {
    if (!this.openModalId) return;
    const modal = document.getElementById(this.openModalId);
    if (modal) modal.classList.add('hidden');
    this.openModalId = null;
    this.refreshMenuStats();
  }

  renderShop() {
    const coins = this.save.data.coins;
    document.getElementById('shop-coins').textContent = coins;

    // Consumables
    const consContainer = document.getElementById('shop-consumables');
    consContainer.innerHTML = `
      <div class="shop-item">
        <div class="shop-item-info">
          <div class="shop-item-title">🛹 防撞滑板 (持有 ${this.save.data.hoverboards})</div>
          <div class="shop-item-desc">持续 30 秒，抵挡 1 次致命撞击</div>
        </div>
        <button class="btn-buy" id="buy-board" ${coins < HOVERBOARD_COST ? 'disabled' : ''}>● ${HOVERBOARD_COST}</button>
      </div>
      <div class="shop-item">
        <div class="shop-item-info">
          <div class="shop-item-title">🎁 神秘补给盒</div>
          <div class="shop-item-desc">随机开出大量金币、滑板或钥匙</div>
        </div>
        <button class="btn-buy" id="buy-mystery" ${coins < MYSTERY_BOX_COST ? 'disabled' : ''}>● ${MYSTERY_BOX_COST}</button>
      </div>
    `;

    document.getElementById('buy-board').addEventListener('click', () => {
      if (this.save.buyHoverboard()) {
        this.audio.playCoin();
        this.toast('🛹 购买防撞滑板 +1');
        this.renderShop();
        this.refreshMenuStats();
      }
    });

    document.getElementById('buy-mystery').addEventListener('click', () => {
      const reward = this.save.buyMysteryBox();
      if (reward) {
        this.audio.playPowerup();
        this.toast(`🎁 开启神秘盒：${reward.label}`);
        this.renderShop();
        this.refreshMenuStats();
      }
    });

    // Upgrades
    const upgContainer = document.getElementById('shop-upgrades');
    upgContainer.innerHTML = '';
    for (const key of UPGRADE_KEYS) {
      const meta = POWERUP_META[key];
      const lv = this.save.data.upgrades[key] || 0;
      const cost = this.save.getUpgradeCost(key);
      const curDur = meta.baseDuration + lv * 2;

      const pips = Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) =>
        `<span class="level-pip ${i < lv ? 'filled' : ''}"></span>`
      ).join('');

      const item = document.createElement('div');
      item.className = 'shop-item';
      item.innerHTML = `
        <div class="shop-item-info">
          <div class="shop-item-title">${meta.icon} ${meta.name} (Lv.${lv}/${MAX_UPGRADE_LEVEL})</div>
          <div class="shop-item-desc">${meta.desc} · 当前 ${curDur} 秒</div>
          <div class="level-pips">${pips}</div>
        </div>
        <button class="btn-buy" data-upgrade="${key}" ${cost === null || coins < cost ? 'disabled' : ''}>
          ${cost === null ? '已满级' : `● ${cost}`}
        </button>
      `;
      upgContainer.appendChild(item);
    }

    upgContainer.querySelectorAll('[data-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-upgrade');
        if (this.save.buyUpgrade(key)) {
          this.audio.playPowerup();
          this.toast(`⬆ ${POWERUP_META[key].name} 升级成功！`);
          this.renderShop();
          this.refreshMenuStats();
        }
      });
    });
  }

  renderMissions() {
    const d = this.save.data;
    document.getElementById('missions-mult').textContent = `x${d.scoreMultiplierLevel}`;
    document.getElementById('missions-set').textContent = `第 ${d.missionSet} 组`;

    const list = document.getElementById('missions-list');
    list.innerHTML = (d.missions || [])
      .map((m) => {
        const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
        return `
          <div class="mission-card ${m.done ? 'done' : ''}">
            <div class="mission-head">
              <span>${m.done ? '✅' : '⬜'} ${m.title}</span>
              <span>${m.progress} / ${m.target}</span>
            </div>
            <div class="mission-bar">
              <div class="mission-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  renderCharacters() {
    const d = this.save.data;
    document.getElementById('chars-coins').textContent = d.coins;
    const list = document.getElementById('characters-list');
    list.innerHTML = '';

    for (const c of CHARACTERS) {
      const unlocked = d.characters.unlocked.includes(c.id);
      const selected = d.characters.selected === c.id;
      const bgHex = `#${c.colors.jacket.toString(16).padStart(6, '0')}`;

      const card = document.createElement('div');
      card.className = `char-card ${selected ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="char-avatar" style="background:${bgHex}">${c.emoji}</div>
        <div class="shop-item-title">${c.name} (${c.en})</div>
        <div class="shop-item-desc">${c.desc}</div>
        <button class="btn-buy" data-char="${c.id}" ${!unlocked && d.coins < c.cost ? 'disabled' : ''}>
          ${selected ? '已出战' : unlocked ? '选择出战' : `解锁 ● ${c.cost}`}
        </button>
      `;
      list.appendChild(card);
    }

    list.querySelectorAll('[data-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const charId = btn.getAttribute('data-char');
        const res = this.save.selectOrBuyCharacter(charId);
        if (res.ok) {
          this.audio.playPowerup();
          this.actions.onCharacterChange?.();
          this.toast(
            res.action === 'unlocked'
              ? `🎉 解锁并切换角色：${res.char.name}`
              : `🏃 已切换角色：${res.char.name}`
          );
          this.renderCharacters();
          this.refreshMenuStats();
        } else {
          this.toast(`❌ ${res.reason}`);
        }
      });
    });
  }
}

import type { ActivePowerupView } from '../systems/Powerups';

export interface MpRankItem {
  name: string;
  score: number;
  dist: number;
  isMe: boolean;
  alive: boolean;
  downed?: boolean;
}

export interface HudSnapshot {
  score: number;
  multiplier: number;
  coins: number;
  boards: number;
  keys: number;
  themeName: string;
  powerups: ActivePowerupView[];
  inDanger: boolean;
  mpRanks?: MpRankItem[];
  relayRescue?: { progress: number; target: number; active: boolean } | null;
  spectateText?: string | null;
}

export class HudView {
  private elHud = document.getElementById('hud')!;
  private elScore = document.getElementById('hud-score')!;
  private elMult = document.getElementById('hud-multiplier')!;
  private elCoins = document.getElementById('hud-coins')!;
  private elBoards = document.getElementById('hud-boards')!;
  private elKeys = document.getElementById('hud-keys')!;
  private elTheme = document.getElementById('hud-theme')!;
  private elFps = document.getElementById('hud-fps')!;
  private elPowerups = document.getElementById('hud-powerups')!;
  private elBtnMute = document.getElementById('btn-mute')!;
  private elToasts = document.getElementById('toast-container')!;
  private elMpRanks = document.getElementById('hud-mp-ranks')!;
  private elRelayBar = document.getElementById('hud-relay-bar')!;
  private elCountdown = document.getElementById('hud-countdown')!;
  private elSpectateBar = document.getElementById('hud-spectate-bar')!;

  setVisible(visible: boolean, showFps: boolean): void {
    this.elHud.classList.toggle('hidden', !visible);
    this.elFps.classList.toggle('hidden', !showFps);
  }

  setShowFps(show: boolean): void {
    this.elFps.classList.toggle('hidden', !show);
  }

  setFps(fps: number): void {
    this.elFps.textContent = `${fps} FPS`;
  }

  setMuteIcon(muted: boolean): void {
    this.elBtnMute.textContent = muted ? '🔇' : '🔊';
  }

  toast(message: string): void {
    while (this.elToasts.children.length >= 2) {
      this.elToasts.firstElementChild?.remove();
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    this.elToasts.appendChild(el);
    window.setTimeout(() => el.remove(), 1900);
  }

  clearToasts(): void {
    this.elToasts.innerHTML = '';
  }

  showCountdown(value: number | string | null): void {
    if (value === null) {
      this.elCountdown.classList.add('hidden');
      return;
    }
    this.elCountdown.textContent = String(value);
    this.elCountdown.classList.remove('hidden');
  }

  render(snap: HudSnapshot): void {
    this.elScore.textContent = String(snap.score).padStart(6, '0');
    this.elMult.textContent = `x${snap.multiplier}`;
    this.elCoins.textContent = String(snap.coins);
    this.elBoards.textContent = String(snap.boards);
    this.elKeys.textContent = String(snap.keys);
    this.elTheme.textContent = snap.themeName;
    this.elHud.classList.toggle('in-danger', snap.inDanger);

    this.elPowerups.innerHTML = snap.powerups
      .map((p) => {
        const lowClass = p.remaining <= 3 ? ' powerup-low' : '';
        return `
        <div class="powerup-item${lowClass}" data-powerup="${p.type}">
          <div class="powerup-icon">${p.icon}</div>
          <div class="powerup-bar-wrap">
            <div class="powerup-label">
              <span>${p.name}</span>
              <span class="powerup-time">${p.remaining.toFixed(1)}s</span>
            </div>
            <div class="powerup-track">
              <div class="powerup-fill" style="width:${Math.round(p.ratio * 100)}%"></div>
            </div>
          </div>
        </div>`;
      })
      .join('');

    if (snap.mpRanks && snap.mpRanks.length > 0) {
      this.elMpRanks.classList.remove('hidden');
      this.elMpRanks.innerHTML = snap.mpRanks
        .slice(0, 4)
        .map((r, i) => {
          const cls = `mp-rank-row${r.isMe ? ' is-me' : ''}${!r.alive ? ' is-out' : ''}`;
          const status = r.downed ? '🆘' : !r.alive ? '✕' : `#${i + 1}`;
          return `<div class="${cls}"><span class="mp-rk-pos">${status}</span><span class="mp-rk-name">${r.name}</span><span class="mp-rk-dist">${r.dist}m</span></div>`;
        })
        .join('');
    } else {
      this.elMpRanks.classList.add('hidden');
    }

    if (snap.relayRescue && snap.relayRescue.active) {
      this.elRelayBar.classList.remove('hidden');
      this.elRelayBar.textContent = `📡 救援队友信号：${snap.relayRescue.progress} / ${snap.relayRescue.target}`;
    } else {
      this.elRelayBar.classList.add('hidden');
    }

    if (snap.spectateText) {
      this.elSpectateBar.classList.remove('hidden');
      this.elSpectateBar.textContent = snap.spectateText;
    } else {
      this.elSpectateBar.classList.add('hidden');
    }
  }
}

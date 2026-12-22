import type { GhostAnimCode } from '../entities/GhostRunner';
import type { ReplayFrame } from './ReplayRecorder';

export type MultiplayerMode = 'race' | 'battle' | 'relay';
export type BattleAttackKind = 'barrier' | 'chaser' | 'magnet_steal';

export interface RoomPlayerInfo {
  id: string;
  name: string;
  charId: string;
  ready: boolean;
  isHost: boolean;
  alive: boolean;
  downed: boolean;
  score: number;
  dist: number;
  coins: number;
}

export interface RoomSnapshot {
  code: string;
  mode: MultiplayerMode;
  status: 'lobby' | 'countdown' | 'running' | 'finished';
  seed: number;
  hostId: string;
  players: RoomPlayerInfo[];
  rescueProgress: number;
  rescueTarget: number;
  countdown?: number;
}

export interface RemoteStatePayload {
  id: string;
  x: number;
  y: number;
  z: number;
  anim: GhostAnimCode;
  score: number;
  dist: number;
  coins: number;
  alive: boolean;
  downed: boolean;
}

export interface DailyLeaderboardEntry {
  id: string;
  name: string;
  charId: string;
  score: number;
  distance: number;
  coins: number;
  hasReplay: boolean;
  createdAt: number;
}

export interface DailyLeaderboardResponse {
  date: string;
  seed: number;
  entries: DailyLeaderboardEntry[];
}

export interface DailyReplayResponse {
  id: string;
  name: string;
  charId: string;
  score: number;
  distance: number;
  frames: ReplayFrame[];
}

export interface NetClientCallbacks {
  onRoomUpdate?: (room: RoomSnapshot) => void;
  onCountdown?: (count: number, seed: number, mode: MultiplayerMode) => void;
  onMatchStart?: (seed: number, mode: MultiplayerMode) => void;
  onRemoteState?: (state: RemoteStatePayload) => void;
  onAttackReceived?: (fromName: string, kind: BattleAttackKind, lane: number) => void;
  onCoinsStolen?: (amount: number) => void;
  onRescueProgress?: (progress: number, target: number, byName: string) => void;
  onRelayRevive?: (revivedId: string, revivedName: string, x: number, y: number, z: number) => void;
  onMatchFinished?: (rankings: RoomPlayerInfo[], teamDist?: number, teamScore?: number) => void;
  onError?: (msg: string) => void;
  onDisconnect?: () => void;
}

const DEFAULT_API_BASE = 'https://rail-rush-mp.joexiaoshenjing.workers.dev';

export function getMpApiBase(): string {
  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_MP_URL;
  return (envUrl && envUrl.trim()) || DEFAULT_API_BASE;
}

export class NetClient {
  private ws: WebSocket | null = null;
  private cb: NetClientCallbacks = {};
  public myId = '';
  public room: RoomSnapshot | null = null;
  public connected = false;

  setCallbacks(cb: NetClientCallbacks): void {
    this.cb = cb;
  }

  /** Generate a random 4-character human-friendly room code (no confusing O/0/I/1). */
  static generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  connectRoom(code: string, name: string, charId: string, preferredMode?: MultiplayerMode): Promise<void> {
    this.disconnect();
    const cleanCode = code.trim().toUpperCase().slice(0, 6);
    const httpBase = getMpApiBase().replace(/\/+$/, '');
    const wsBase = httpBase.replace(/^http/, 'ws');
    const url = `${wsBase}/ws/room/${encodeURIComponent(cleanCode)}`;

    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(url);
      this.ws = ws;

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          ws.close();
          reject(new Error('连接房间超时，请检查网络'));
        }
      }, 8000);

      ws.onopen = () => {
        this.connected = true;
        this._send({
          type: 'join',
          name: name.trim().slice(0, 12) || '疾跑者',
          charId,
          mode: preferredMode,
        });
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'welcome') {
            this.myId = msg.playerId;
            this.room = msg.room;
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              resolve();
            }
            this.cb.onRoomUpdate?.(msg.room);
          } else if (msg.type === 'room_update') {
            this.room = msg.room;
            this.cb.onRoomUpdate?.(msg.room);
          } else if (msg.type === 'countdown') {
            this.cb.onCountdown?.(msg.count, msg.seed, msg.mode);
          } else if (msg.type === 'match_start') {
            if (this.room) {
              this.room.status = 'running';
              this.room.seed = msg.seed;
              this.room.mode = msg.mode;
            }
            this.cb.onMatchStart?.(msg.seed, msg.mode);
          } else if (msg.type === 'state') {
            this.cb.onRemoteState?.(msg.payload);
          } else if (msg.type === 'attack') {
            this.cb.onAttackReceived?.(msg.fromName, msg.kind, msg.lane ?? 1);
          } else if (msg.type === 'coins_stolen') {
            this.cb.onCoinsStolen?.(msg.amount ?? 1);
          } else if (msg.type === 'rescue_progress') {
            this.cb.onRescueProgress?.(msg.progress, msg.target, msg.byName);
          } else if (msg.type === 'relay_revive') {
            this.cb.onRelayRevive?.(msg.revivedId, msg.revivedName, msg.x, msg.y, msg.z);
          } else if (msg.type === 'match_finished') {
            if (this.room) this.room.status = 'finished';
            this.cb.onMatchFinished?.(msg.rankings, msg.teamDist, msg.teamScore);
          } else if (msg.type === 'error') {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              reject(new Error(msg.message || '加入房间失败'));
            } else {
              this.cb.onError?.(msg.message || '房间错误');
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error('无法连接到联机服务器'));
        }
      };

      ws.onclose = () => {
        const wasConnected = this.connected;
        this.connected = false;
        this.ws = null;
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error('房间连接已关闭'));
        } else if (wasConnected) {
          this.cb.onDisconnect?.();
        }
      };
    });
  }

  disconnect(): void {
    if (this.ws) {
      const s = this.ws;
      this.ws = null;
      this.connected = false;
      this.room = null;
      this.myId = '';
      try {
        s.close(1000, 'leave');
      } catch {
        // ignore
      }
    }
  }

  private _send(obj: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  setReady(ready: boolean): void {
    this._send({ type: 'ready', ready });
  }

  setMode(mode: MultiplayerMode): void {
    this._send({ type: 'set_mode', mode });
  }

  startMatch(): void {
    this._send({ type: 'start' });
  }

  requestRematch(): void {
    this._send({ type: 'rematch' });
  }

  sendState(
    x: number,
    y: number,
    z: number,
    anim: GhostAnimCode,
    score: number,
    dist: number,
    coins: number,
    alive: boolean,
    downed: boolean
  ): void {
    this._send({
      type: 'state',
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(z * 100) / 100,
      anim,
      score,
      dist: Math.floor(dist),
      coins,
      alive,
      downed,
    });
  }

  sendAttack(kind: BattleAttackKind): void {
    this._send({ type: 'attack', kind });
  }

  sendCoinStolenCredit(attackerId: string, amount = 1): void {
    this._send({ type: 'coin_steal_credit', attackerId, amount });
  }

  sendRescuePickup(x: number, y: number, z: number): void {
    this._send({ type: 'rescue_pickup', x, y, z });
  }

  sendDowned(score: number, dist: number, coins: number): void {
    this._send({ type: 'downed', score, dist: Math.floor(dist), coins });
  }

  sendEliminated(score: number, dist: number, coins: number): void {
    this._send({ type: 'eliminated', score, dist: Math.floor(dist), coins });
  }

  // =========================================================================
  // DAILY CHALLENGE HTTP API
  // =========================================================================
  static async fetchDailyLeaderboard(date: string): Promise<DailyLeaderboardResponse> {
    const base = getMpApiBase().replace(/\/+$/, '');
    const res = await fetch(`${base}/api/daily/leaderboard?date=${encodeURIComponent(date)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as DailyLeaderboardResponse;
  }

  static async fetchDailyReplay(date: string, id: string): Promise<DailyReplayResponse> {
    const base = getMpApiBase().replace(/\/+$/, '');
    const res = await fetch(
      `${base}/api/daily/replay?date=${encodeURIComponent(date)}&id=${encodeURIComponent(id)}`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as DailyReplayResponse;
  }

  static async submitDailyRun(payload: {
    date: string;
    name: string;
    charId: string;
    score: number;
    distance: number;
    coins: number;
    frames: ReplayFrame[];
  }): Promise<{ ok: boolean; id: string; rank: number }> {
    const base = getMpApiBase().replace(/\/+$/, '');
    const res = await fetch(`${base}/api/daily/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as { ok: boolean; id: string; rank: number };
  }
}

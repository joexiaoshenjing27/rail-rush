import { CONFIG, CHARACTERS, type CharacterDef } from './Config';

const STORAGE_KEY_V2 = 'railrush_save_v2';
const STORAGE_KEY_V1 = 'railrush_save_v1';
const SAVE_VERSION = 2;

export type UpgradeKey = 'magnet' | 'jetpack' | 'sneakers' | 'multiplier';

export interface MissionItem {
  id: string;
  type: string;
  target: number;
  progress: number;
  done: boolean;
  title: string;
}

export interface SaveData {
  version: number;
  coins: number;
  keys: number;
  hoverboards: number;
  highScore: number;
  totalCoins: number;
  totalRuns: number;
  lastDailyRewardDate: string;
  upgrades: Record<UpgradeKey, number>;
  missionSet: number;
  missions: MissionItem[];
  scoreMultiplierLevel: number;
  achievements: string[];
  playerName: string;
  characters: {
    unlocked: string[];
    selected: string;
  };
  settings: {
    volume: number;
    music: boolean;
    sfx: boolean;
    quality: 'high' | 'low';
    showFps: boolean;
  };
}

export interface MysteryReward {
  type: 'coins' | 'hoverboards' | 'keys';
  amount: number;
  label: string;
}

export function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    coins: 0,
    keys: 3,
    hoverboards: 3,
    highScore: 0,
    totalCoins: 0,
    totalRuns: 0,
    lastDailyRewardDate: '',
    upgrades: {
      magnet: 0,
      jetpack: 0,
      sneakers: 0,
      multiplier: 0,
    },
    missionSet: 1,
    missions: [],
    scoreMultiplierLevel: 1,
    achievements: [],
    playerName: '',
    characters: {
      unlocked: ['kai'],
      selected: 'kai',
    },
    settings: {
      volume: 0.7,
      music: true,
      sfx: true,
      quality: 'high',
      showFps: false,
    },
  };
}

function sanitizeSave(incoming: Partial<SaveData> | null | undefined): SaveData {
  const def = createDefaultSave();
  if (!incoming || typeof incoming !== 'object') return def;

  const s: SaveData = {
    version: SAVE_VERSION,
    coins: Math.max(0, Math.floor(Number(incoming.coins) || 0)),
    keys: Math.max(0, Math.floor(incoming.keys !== undefined ? Number(incoming.keys) : def.keys)),
    hoverboards: Math.max(
      0,
      Math.floor(incoming.hoverboards !== undefined ? Number(incoming.hoverboards) : def.hoverboards)
    ),
    highScore: Math.max(0, Math.floor(Number(incoming.highScore) || 0)),
    totalCoins: Math.max(0, Math.floor(Number(incoming.totalCoins) || 0)),
    totalRuns: Math.max(0, Math.floor(Number(incoming.totalRuns) || 0)),
    lastDailyRewardDate:
      typeof incoming.lastDailyRewardDate === 'string' ? incoming.lastDailyRewardDate : '',
    upgrades: {
      magnet: Math.min(CONFIG.MAX_UPGRADE_LEVEL, Math.max(0, Math.floor(Number(incoming.upgrades?.magnet) || 0))),
      jetpack: Math.min(CONFIG.MAX_UPGRADE_LEVEL, Math.max(0, Math.floor(Number(incoming.upgrades?.jetpack) || 0))),
      sneakers: Math.min(CONFIG.MAX_UPGRADE_LEVEL, Math.max(0, Math.floor(Number(incoming.upgrades?.sneakers) || 0))),
      multiplier: Math.min(
        CONFIG.MAX_UPGRADE_LEVEL,
        Math.max(0, Math.floor(Number(incoming.upgrades?.multiplier) || 0))
      ),
    },
    missionSet: Math.max(1, Math.floor(Number(incoming.missionSet) || 1)),
    missions: Array.isArray(incoming.missions) ? incoming.missions : [],
    scoreMultiplierLevel: Math.min(30, Math.max(1, Math.floor(Number(incoming.scoreMultiplierLevel) || 1))),
    achievements: Array.isArray(incoming.achievements)
      ? Array.from(new Set(incoming.achievements.filter((x): x is string => typeof x === 'string')))
      : [],
    playerName: typeof incoming.playerName === 'string' ? incoming.playerName.trim().slice(0, 12) : '',
    characters: {
      unlocked: ['kai'],
      selected: 'kai',
    },
    settings: {
      volume: Math.min(
        1,
        Math.max(0, incoming.settings?.volume !== undefined ? Number(incoming.settings.volume) : def.settings.volume)
      ),
      music: incoming.settings?.music !== undefined ? Boolean(incoming.settings.music) : def.settings.music,
      sfx: incoming.settings?.sfx !== undefined ? Boolean(incoming.settings.sfx) : def.settings.sfx,
      quality: incoming.settings?.quality === 'low' ? 'low' : 'high',
      showFps: Boolean(incoming.settings?.showFps),
    },
  };

  const validIds = new Set(CHARACTERS.map((c) => c.id));
  const rawUnlocked = Array.isArray(incoming.characters?.unlocked) ? incoming.characters.unlocked : [];
  s.characters.unlocked = Array.from(new Set(['kai', ...rawUnlocked.filter((id) => validIds.has(id))]));
  s.characters.selected =
    incoming.characters?.selected && s.characters.unlocked.includes(incoming.characters.selected)
      ? incoming.characters.selected
      : 'kai';

  return s;
}

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export class SaveManager {
  public data: SaveData;
  public migratedFromV1 = false;

  constructor() {
    this.data = this._loadOrMigrate();
    this._bindLifecycle();
  }

  private _loadOrMigrate(): SaveData {
    try {
      const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
      if (rawV2) {
        return sanitizeSave(JSON.parse(rawV2));
      }
      const rawV1 = window.localStorage.getItem(STORAGE_KEY_V1);
      if (rawV1) {
        const parsedV1 = JSON.parse(rawV1);
        const migrated = sanitizeSave({
          coins: parsedV1.coins,
          highScore: parsedV1.highScore,
          keys: parsedV1.keys,
          hoverboards: parsedV1.hoverboards,
          upgrades: parsedV1.upgrades,
          scoreMultiplierLevel: parsedV1.scoreMultiplierLevel,
          characters: parsedV1.characters,
        });
        this.migratedFromV1 = true;
        window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(migrated));
        return migrated;
      }
    } catch {
      // Fallback to default save
    }
    return createDefaultSave();
  }

  save(): boolean {
    try {
      window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  reset(): SaveData {
    this.data = createDefaultSave();
    this.data.lastDailyRewardDate = getTodayKey();
    this.save();
    return this.data;
  }

  claimDailyRewardIfEligible(): number {
    const today = getTodayKey();
    if (this.data.lastDailyRewardDate === today) return 0;
    this.data.lastDailyRewardDate = today;
    this.data.coins += CONFIG.DAILY_REWARD_COINS;
    this.data.totalCoins += CONFIG.DAILY_REWARD_COINS;
    this.save();
    return CONFIG.DAILY_REWARD_COINS;
  }

  exportCode(): string {
    const json = JSON.stringify(this.data);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  importCode(code: string): { ok: boolean; error?: string } {
    try {
      const trimmed = (code || '').trim();
      if (!trimmed) return { ok: false, error: '存档码为空' };
      const bin = atob(trimmed);
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      const json = new TextDecoder().decode(bytes);
      const parsed = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: '存档格式无效' };
      }
      this.data = sanitizeSave(parsed);
      this.save();
      return { ok: true };
    } catch {
      return { ok: false, error: '无法解析该存档码，请检查是否完整' };
    }
  }

  getUpgradeCost(type: UpgradeKey): number | null {
    const lv = this.data.upgrades[type] || 0;
    if (lv >= CONFIG.MAX_UPGRADE_LEVEL) return null;
    return CONFIG.UPGRADE_COSTS[lv];
  }

  buyUpgrade(type: UpgradeKey): boolean {
    const cost = this.getUpgradeCost(type);
    if (cost === null || this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.upgrades[type] += 1;
    this.save();
    return true;
  }

  buyHoverboard(): boolean {
    if (this.data.coins < CONFIG.HOVERBOARD_COST) return false;
    this.data.coins -= CONFIG.HOVERBOARD_COST;
    this.data.hoverboards += 1;
    this.save();
    return true;
  }

  buyMysteryBox(): MysteryReward | null {
    if (this.data.coins < CONFIG.MYSTERY_BOX_COST) return null;
    this.data.coins -= CONFIG.MYSTERY_BOX_COST;
    const reward = this.rollMysteryReward();
    this.save();
    return reward;
  }

  rollMysteryReward(): MysteryReward {
    const r = Math.random();
    if (r < 0.45) {
      const amount = 100 + Math.floor(Math.random() * 141); // 100–240 coins (matched to 200-coin box cost)
      this.data.coins += amount;
      this.data.totalCoins += amount;
      return { type: 'coins', amount, label: `获得 ${amount} 金币` };
    }
    if (r < 0.52) {
      const amount = 260 + Math.floor(Math.random() * 91); // 7% lucky jackpot: 260–350 coins
      this.data.coins += amount;
      this.data.totalCoins += amount;
      return { type: 'coins', amount, label: `运气爆棚！获得 ${amount} 金币` };
    }
    if (r < 0.85) {
      const amount = 1 + (Math.random() < 0.5 ? 1 : 0); // 1–2 hoverboards (worth 100–200)
      this.data.hoverboards += amount;
      return { type: 'hoverboards', amount, label: `获得 ${amount} 块滑板` };
    }
    const amount = 1 + (Math.random() < 0.1 ? 1 : 0); // 1 key (10% chance for 2)
    this.data.keys += amount;
    return { type: 'keys', amount, label: `获得 ${amount} 把钥匙` };
  }

  selectOrBuyCharacter(charId: string): {
    ok: boolean;
    action?: 'selected' | 'unlocked';
    char?: CharacterDef;
    reason?: string;
  } {
    const char = CHARACTERS.find((c) => c.id === charId);
    if (!char) return { ok: false, reason: '未知角色' };
    if (this.data.characters.unlocked.includes(charId)) {
      this.data.characters.selected = charId;
      this.save();
      return { ok: true, action: 'selected', char };
    }
    if (this.data.coins < char.cost) {
      return { ok: false, reason: '金币不足' };
    }
    this.data.coins -= char.cost;
    this.data.characters.unlocked.push(charId);
    this.data.characters.selected = charId;
    this.save();
    return { ok: true, action: 'unlocked', char };
  }

  private _bindLifecycle(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.save();
    });
    window.addEventListener('beforeunload', () => {
      this.save();
    });
  }
}

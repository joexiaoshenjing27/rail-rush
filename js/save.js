const STORAGE_KEY = 'railrush_save_v1';
const SAVE_VERSION = 1;

export const UPGRADE_COSTS = [500, 1000, 2000, 4000, 8000];
export const MAX_UPGRADE_LEVEL = 5;
export const HOVERBOARD_COST = 300;
export const MYSTERY_BOX_COST = 500;

export const CHARACTERS = [
  {
    id: 'kai',
    name: '疾风凯',
    en: 'Kai',
    cost: 0,
    emoji: '⚡',
    desc: '街头涂鸦少年，轻盈敏捷',
    colors: {
      jacket: 0x2563eb,
      pants: 0x1e293b,
      skin: 0xf6c59f,
      cap: 0xef4444,
      shoes: 0xfacc15,
      accent: 0x38bdf8,
    },
  },
  {
    id: 'mia',
    name: '霓虹米娅',
    en: 'Mia',
    cost: 2500,
    emoji: '🎧',
    desc: '电音滑板手，节奏感拉满',
    colors: {
      jacket: 0xec4899,
      pants: 0x312e81,
      skin: 0xf3c3a1,
      cap: 0x22d3ee,
      shoes: 0xf43f5e,
      accent: 0xfde047,
    },
  },
  {
    id: 'leo',
    name: '像素雷欧',
    en: 'Leo',
    cost: 6000,
    emoji: '🚀',
    desc: '未来赛博跑者，全速突破',
    colors: {
      jacket: 0x10b981,
      pants: 0x0f172a,
      skin: 0xe6b48a,
      cap: 0xa855f7,
      shoes: 0x22d3ee,
      accent: 0x4ade80,
    },
  },
];

export function createDefaultSave() {
  return {
    version: SAVE_VERSION,
    coins: 0,
    keys: 3,
    hoverboards: 3,
    highScore: 0,
    totalCoins: 0,
    totalRuns: 0,
    upgrades: {
      magnet: 0,
      jetpack: 0,
      sneakers: 0,
      multiplier: 0,
    },
    missionSet: 1,
    missions: [],
    scoreMultiplierLevel: 1,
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

function deepMerge(defaults, incoming) {
  if (!incoming || typeof incoming !== 'object') {
    return structuredClone(defaults);
  }
  const result = Array.isArray(defaults) ? [...defaults] : { ...defaults };
  for (const key of Object.keys(defaults)) {
    const defVal = defaults[key];
    const incVal = incoming[key];
    if (incVal === undefined || incVal === null) continue;
    if (Array.isArray(defVal)) {
      result[key] = Array.isArray(incVal) ? incVal : [...defVal];
    } else if (typeof defVal === 'object') {
      result[key] = deepMerge(defVal, incVal);
    } else if (typeof incVal === typeof defVal) {
      result[key] = incVal;
    }
  }
  return result;
}

function sanitizeSave(data) {
  const s = deepMerge(createDefaultSave(), data);
  s.version = SAVE_VERSION;
  s.coins = Math.max(0, Math.floor(s.coins));
  s.keys = Math.max(0, Math.floor(s.keys));
  s.hoverboards = Math.max(0, Math.floor(s.hoverboards));
  s.highScore = Math.max(0, Math.floor(s.highScore));
  s.totalCoins = Math.max(0, Math.floor(s.totalCoins));
  s.totalRuns = Math.max(0, Math.floor(s.totalRuns));
  s.missionSet = Math.max(1, Math.floor(s.missionSet));
  s.scoreMultiplierLevel = Math.min(30, Math.max(1, Math.floor(s.scoreMultiplierLevel)));

  for (const k of ['magnet', 'jetpack', 'sneakers', 'multiplier']) {
    s.upgrades[k] = Math.min(MAX_UPGRADE_LEVEL, Math.max(0, Math.floor(s.upgrades[k] || 0)));
  }

  const validIds = new Set(CHARACTERS.map((c) => c.id));
  s.characters.unlocked = Array.from(
    new Set(['kai', ...(s.characters.unlocked || []).filter((id) => validIds.has(id))])
  );
  if (!s.characters.unlocked.includes(s.characters.selected)) {
    s.characters.selected = 'kai';
  }

  s.settings.volume = Math.min(1, Math.max(0, Number(s.settings.volume) || 0));
  if (s.settings.quality !== 'low' && s.settings.quality !== 'high') {
    s.settings.quality = 'high';
  }
  return s;
}

export class SaveManager {
  constructor() {
    this.data = this.load();
    this._bindLifecycle();
  }

  load() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw);
      return sanitizeSave(parsed);
    } catch {
      return createDefaultSave();
    }
  }

  save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  reset() {
    this.data = createDefaultSave();
    this.save();
    return this.data;
  }

  exportCode() {
    const json = JSON.stringify(this.data);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  importCode(code) {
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

  getUpgradeCost(type) {
    const lv = this.data.upgrades[type] || 0;
    if (lv >= MAX_UPGRADE_LEVEL) return null;
    return UPGRADE_COSTS[lv];
  }

  buyUpgrade(type) {
    const cost = this.getUpgradeCost(type);
    if (cost === null || this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.upgrades[type] += 1;
    this.save();
    return true;
  }

  buyHoverboard() {
    if (this.data.coins < HOVERBOARD_COST) return false;
    this.data.coins -= HOVERBOARD_COST;
    this.data.hoverboards += 1;
    this.save();
    return true;
  }

  buyMysteryBox() {
    if (this.data.coins < MYSTERY_BOX_COST) return null;
    this.data.coins -= MYSTERY_BOX_COST;
    const reward = this.rollMysteryReward();
    this.save();
    return reward;
  }

  rollMysteryReward() {
    const r = Math.random();
    if (r < 0.45) {
      const amt = 300 + Math.floor(Math.random() * 500);
      this.data.coins += amt;
      this.data.totalCoins += amt;
      return { type: 'coins', amount: amt, label: `获得 ${amt} 金币` };
    }
    if (r < 0.78) {
      const amt = 2 + Math.floor(Math.random() * 3);
      this.data.hoverboards += amt;
      return { type: 'hoverboards', amount: amt, label: `获得 ${amt} 块滑板` };
    }
    const amt = 1 + (Math.random() < 0.25 ? 1 : 0);
    this.data.keys += amt;
    return { type: 'keys', amount: amt, label: `获得 ${amt} 把钥匙` };
  }

  selectOrBuyCharacter(charId) {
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

  _bindLifecycle() {
    window.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.save();
    });
    window.addEventListener('beforeunload', () => {
      this.save();
    });
  }
}

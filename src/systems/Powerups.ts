import { CONFIG } from '../core/Config';
import type { SaveManager, UpgradeKey } from '../core/Save';

export type ActivePowerupType = UpgradeKey | 'hoverboard';

export interface PowerupMeta {
  name: string;
  icon: string;
  baseDuration: number;
  upgradeable: boolean;
  desc: string;
}

export const POWERUP_META: Record<ActivePowerupType, PowerupMeta> = {
  magnet: { name: '金币磁铁', icon: '🧲', baseDuration: 10, upgradeable: true, desc: '吸附三条车道内的金币' },
  jetpack: { name: '喷气背包', icon: '🚀', baseDuration: 8, upgradeable: true, desc: '高空飞行并生成空中金币线' },
  sneakers: { name: '超级跑鞋', icon: '👟', baseDuration: 10, upgradeable: true, desc: '大幅提升跳跃高度并触发空翻' },
  multiplier: { name: '2x 倍率', icon: '⭐', baseDuration: 10, upgradeable: true, desc: '生效期间所有得分翻倍' },
  hoverboard: { name: '防撞滑板', icon: '🛹', baseDuration: CONFIG.HOVERBOARD_DURATION, upgradeable: false, desc: '抵挡一次撞击并清除前方障碍' },
};

export interface ActivePowerupView {
  type: ActivePowerupType;
  name: string;
  icon: string;
  remaining: number;
  duration: number;
  ratio: number;
}

export class PowerupSystem {
  private save: SaveManager;
  private active = new Map<ActivePowerupType, { remaining: number; duration: number }>();

  constructor(save: SaveManager) {
    this.save = save;
  }

  reset(): void {
    this.active.clear();
  }

  getDuration(type: ActivePowerupType): number {
    const meta = POWERUP_META[type];
    if (!meta.upgradeable) return meta.baseDuration;
    const lv = this.save.data.upgrades[type as UpgradeKey] || 0;
    return meta.baseDuration + lv * 2;
  }

  activate(type: ActivePowerupType): number {
    const duration = this.getDuration(type);
    this.active.set(type, { remaining: duration, duration });
    return duration;
  }

  deactivate(type: ActivePowerupType): boolean {
    return this.active.delete(type);
  }

  isActive(type: ActivePowerupType): boolean {
    return this.active.has(type);
  }

  update(dt: number, onExpire?: (type: ActivePowerupType) => void): void {
    for (const [type, st] of this.active.entries()) {
      st.remaining -= dt;
      if (st.remaining <= 0) {
        this.active.delete(type);
        onExpire?.(type);
      }
    }
  }

  getActiveList(): ActivePowerupView[] {
    const list: ActivePowerupView[] = [];
    for (const [type, st] of this.active.entries()) {
      const meta = POWERUP_META[type];
      list.push({
        type,
        name: meta.name,
        icon: meta.icon,
        remaining: Math.max(0, st.remaining),
        duration: st.duration,
        ratio: Math.max(0, Math.min(1, st.remaining / st.duration)),
      });
    }
    return list;
  }
}

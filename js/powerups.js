export const POWERUP_META = {
  magnet: { name: '金币磁铁', icon: '🧲', baseDuration: 10, upgradeable: true, desc: '自动吸附三条车道内的金币' },
  jetpack: { name: '喷气背包', icon: '🚀', baseDuration: 8, upgradeable: true, desc: '冲上高空无视障碍并收集空中金币' },
  sneakers: { name: '弹簧跑鞋', icon: '👟', baseDuration: 10, upgradeable: true, desc: '大幅提升跳跃高度，轻松跃上车顶' },
  multiplier: { name: '2x 倍率', icon: '⭐', baseDuration: 10, upgradeable: true, desc: '生效期间所有得分翻倍' },
  hoverboard: { name: '防撞滑板', icon: '🛹', baseDuration: 30, upgradeable: false, desc: '抵挡一次致命撞击并清除前方障碍' },
};

export class PowerupManager {
  constructor(saveManager) {
    this.save = saveManager;
    this.active = new Map(); // type -> { remaining, duration }
  }

  reset() {
    this.active.clear();
  }

  getDuration(type) {
    const meta = POWERUP_META[type];
    if (!meta) return 10;
    if (!meta.upgradeable) return meta.baseDuration;
    const lv = this.save.data.upgrades[type] || 0;
    return meta.baseDuration + lv * 2;
  }

  activate(type) {
    const duration = this.getDuration(type);
    this.active.set(type, { remaining: duration, duration });
    return duration;
  }

  deactivate(type) {
    return this.active.delete(type);
  }

  isActive(type) {
    return this.active.has(type);
  }

  update(dt, onExpire) {
    for (const [type, state] of this.active.entries()) {
      state.remaining -= dt;
      if (state.remaining <= 0) {
        this.active.delete(type);
        onExpire?.(type);
      }
    }
  }

  getActiveList() {
    const list = [];
    for (const [type, state] of this.active.entries()) {
      const meta = POWERUP_META[type];
      list.push({
        type,
        name: meta.name,
        icon: meta.icon,
        remaining: Math.max(0, state.remaining),
        duration: state.duration,
        ratio: Math.max(0, Math.min(1, state.remaining / state.duration)),
      });
    }
    return list;
  }
}

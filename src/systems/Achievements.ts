import type { SaveManager } from '../core/Save';

export type AchievementCategory = 'milestone' | 'skill' | 'hidden';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  /** Shown while locked for hidden achievements */
  hiddenHint?: string;
  icon: string;
  category: AchievementCategory;
  rewardCoins: number;
  rewardKeys?: number;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // =========================================================================
  // 里程碑成就
  // =========================================================================
  {
    id: 'first_1000m',
    title: '铁轨初行',
    desc: '单局奔跑距离达到 1,000 米',
    icon: '🏃',
    category: 'milestone',
    rewardCoins: 300,
  },
  {
    id: 'runner_5000m',
    title: '疾风长跑手',
    desc: '单局奔跑距离达到 5,000 米',
    icon: '🌪️',
    category: 'milestone',
    rewardCoins: 1000,
    rewardKeys: 1,
  },
  {
    id: 'score_50k',
    title: '五万分俱乐部',
    desc: '单局得分突破 50,000',
    icon: '⭐',
    category: 'milestone',
    rewardCoins: 500,
  },
  {
    id: 'score_200k',
    title: '街头传奇',
    desc: '单局得分突破 200,000',
    icon: '👑',
    category: 'milestone',
    rewardCoins: 1500,
    rewardKeys: 2,
  },
  {
    id: 'coin_hoarder',
    title: '金币收割机',
    desc: '累计收集 2,000 枚金币',
    icon: '💰',
    category: 'milestone',
    rewardCoins: 600,
  },
  {
    id: 'roof_surfer',
    title: '车顶冲浪王',
    desc: '单局在列车车顶累计奔跑 200 米',
    icon: '🚆',
    category: 'milestone',
    rewardCoins: 600,
  },

  // =========================================================================
  // 技巧与联机成就
  // =========================================================================
  {
    id: 'oncoming_hop',
    title: '踏浪而行',
    desc: '跳上迎面疾驰的动态列车车顶并稳稳奔跑',
    icon: '🚄',
    category: 'skill',
    rewardCoins: 500,
  },
  {
    id: 'sky_chain',
    title: '空中飞人',
    desc: '单局内连续完成 4 次不落地的车顶跨缝连跳',
    icon: '🦅',
    category: 'skill',
    rewardCoins: 800,
    rewardKeys: 1,
  },
  {
    id: 'mp_winner',
    title: '同轨称王',
    desc: '在实时联机对战中赢得 1 次冠军',
    icon: '🏆',
    category: 'skill',
    rewardCoins: 800,
    rewardKeys: 1,
  },
  {
    id: 'relay_hero',
    title: '金牌救援员',
    desc: '在双人接力模式中集齐救援信号拉回队友',
    icon: '📡',
    category: 'skill',
    rewardCoins: 800,
    rewardKeys: 1,
  },

  // =========================================================================
  // 隐藏彩蛋 / 「发现机制 & Bug」成就
  // =========================================================================
  {
    id: 'bug_twin_roof',
    title: '发现 Bug！双轨量子横跳',
    desc: '在两列并排列车车顶快速左右横跳（≥4 次）同时收割双轨金币——「这真不是 Bug，是官方认证的物理特性！」',
    hiddenHint: '在并排的列车车顶上试试疯狂左右横跳……',
    icon: '🐛',
    category: 'hidden',
    rewardCoins: 888,
    rewardKeys: 1,
  },
  {
    id: 'hidden_wall_bonk',
    title: '撞墙测试员',
    desc: '故意撞向赛道边缘墙引发追捕后奇迹逃过 10 秒——「你在测试空气墙碰撞体积对吧？」',
    hiddenHint: '也许有人喜欢反复试探赛道的边界？',
    icon: '🧱',
    category: 'hidden',
    rewardCoins: 500,
  },
  {
    id: 'hidden_zero_coin',
    title: '视金钱如粪土',
    desc: '单局奔跑超过 300 米却 1 枚金币都没吃——「完美避开所有金币比全吃还难！」',
    hiddenHint: '开局之后试着一颗金币都别碰……',
    icon: '🙈',
    category: 'hidden',
    rewardCoins: 777,
    rewardKeys: 1,
  },
  {
    id: 'hidden_fast_drop_roll',
    title: '重力加速度大师',
    desc: '10 秒内连续触发 5 次「空中速降接滑铲」——「脚不沾地？不，是疯狂砸地！」',
    hiddenHint: '起跳后立刻下砸，循环往复……',
    icon: '⬇️',
    category: 'hidden',
    rewardCoins: 500,
  },
  {
    id: 'hidden_hoverboard_clutch',
    title: '丝血保命',
    desc: '在巡逻机器人贴身追捕的危险状态下，用滑板正面撞碎障碍物脱险——「滑板是最强防弹衣！」',
    hiddenHint: '危急关头，试试踩着滑板硬刚障碍物……',
    icon: '🛹',
    category: 'hidden',
    rewardCoins: 600,
  },
  {
    id: 'hidden_coyote_jump',
    title: '悬崖蹬空气',
    desc: '冲出列车车尾悬空瞬间触发「土狼跳」腾空——「牛顿的棺材板压不住了！」',
    hiddenHint: '从列车车尾冲出去的一刹那按下跳跃……',
    icon: '🦘',
    category: 'hidden',
    rewardCoins: 666,
  },
];

export class AchievementSystem {
  private save: SaveManager;

  constructor(save: SaveManager) {
    this.save = save;
  }

  isUnlocked(id: string): boolean {
    return this.save.data.achievements.includes(id);
  }

  unlock(id: string): AchievementDef | null {
    if (this.isUnlocked(id)) return null;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return null;

    this.save.data.achievements.push(id);
    this.save.data.coins += def.rewardCoins;
    this.save.data.totalCoins += def.rewardCoins;
    if (def.rewardKeys) {
      this.save.data.keys += def.rewardKeys;
    }
    this.save.save();
    return def;
  }

  getUnlockedCount(): number {
    return this.save.data.achievements.length;
  }

  getTotalCount(): number {
    return ACHIEVEMENTS.length;
  }
}

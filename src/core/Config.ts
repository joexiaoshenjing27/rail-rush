export const CONFIG = {
  // Lanes (Babylon.js left-handed: +Z forward, +X right, +Y up)
  LANE_X: [-2.5, 0, 2.5] as readonly [number, number, number],
  LANE_SWITCH_DURATION: 0.12,
  LANE_CHAIN_RATIO: 0.6,

  // Speed progression
  BASE_SPEED: 15.0,
  SPEED_STEP_DISTANCE: 400,
  SPEED_STEP_MULTIPLIER: 1.08,
  MAX_SPEED: 34.0,

  // Player physics (authentic Subway height hierarchy + long horizontal jump distance ~14.2m at 15m/s)
  // Normal jump peak = 10.2^2 / (2*21.5) = 2.42m (clears low/jump barriers, CANNOT jump over roll-only gantry or ground->train)
  // Sneakers jump peak = 13.6^2 / (2*21.5) = 4.30m (clears roll-only gantry AND leaps straight from ground onto train roofs!)
  JUMP_VELOCITY: 10.2,
  SNEAKER_JUMP_VELOCITY: 13.6,
  GRAVITY: 21.5,
  FAST_DROP_VELOCITY: -30.0,
  ROLL_DURATION: 0.6,
  PLAYER_STAND_HEIGHT: 1.8,
  PLAYER_ROLL_HEIGHT: 0.9,
  PLAYER_HALF_WIDTH: 0.36,
  PLAYER_HALF_DEPTH: 0.36,

  // Track & Obstacles
  CHUNK_LENGTH: 40,
  LOOKAHEAD_DISTANCE: 200,
  BEHIND_DISTANCE: 30,
  TRAIN_HEIGHT: 3.3,
  TRAIN_WIDTH: 2.15,
  TRAIN_LENGTH: 13.5,
  RAMP_LENGTH: 5.5,
  // 1. Dual barrier ('low'): open underneath (y >= 1.02) so player can EITHER jump over OR roll under!
  DUAL_BARRIER_BOTTOM: 1.02,
  DUAL_BARRIER_TOP: 1.44,
  // 2. Jump-only barrier ('jump_only' / 'bush'): solid to ground (0..1.18), MUST jump over (cannot roll under)
  LOW_BARRIER_HEIGHT: 1.18,
  // 3. Roll-only overhead gantry ('high'): open underneath (y >= 1.22), tall top (3.05) -> MUST roll (or Super Sneakers vault)
  HIGH_BARRIER_BOTTOM: 1.22,
  HIGH_BARRIER_TOP: 3.05,
  // 4. Full blocker wall ('wall') & railway signal pillar ('pillar'): MUST switch lanes
  WALL_HEIGHT: 3.45,
  PILLAR_HEIGHT: 5.6,
  ONCOMING_WARN_DISTANCE: 60,

  // Stumble & Chaser
  STUMBLE_WINDOW_SEC: 10.0,
  INTRO_CHASE_SEC: 3.0,

  // Powerups
  MAGNET_RADIUS: 7.0,
  JETPACK_HEIGHT: 10.0,
  JETPACK_END_INVINCIBLE: 1.5,
  HOVERBOARD_DURATION: 30.0,
  HOVERBOARD_SHIELD_INVINCIBLE: 2.0,
  HOVERBOARD_CLEAR_RANGE: 30.0,
  REVIVE_COUNTDOWN_SEC: 5.0,
  REVIVE_INVINCIBLE_SEC: 2.5,
  REVIVE_CLEAR_RANGE: 50.0,

  // Shop costs (friendly, accessible progression!)
  UPGRADE_COSTS: [150, 300, 500, 800, 1200] as readonly number[],
  MAX_UPGRADE_LEVEL: 5,
  HOVERBOARD_COST: 100,
  MYSTERY_BOX_COST: 200,
  DAILY_REWARD_COINS: 300,

  // Camera
  CAM_OFFSET_Y: 4.2,
  CAM_OFFSET_Z: -7.0,
  CAM_FOV_MIN: 0.95,
  CAM_FOV_MAX: 1.12,
  MENU_CAM_POS_X: 1.65,
  MENU_CAM_POS_Y: 2.25,
  MENU_CAM_POS_Z: 4.75,
  MENU_CAM_TARGET_X: 0.05,
  MENU_CAM_TARGET_Y: 1.38,
  MENU_CAM_TARGET_Z: -0.6,
  MENU_CAM_FOV: 0.78,
  CAM_SWOOP_DURATION: 0.55,

  // Input
  INPUT_BUFFER_MAX: 3,
  INPUT_BUFFER_TTL_MS: 200,
  DOUBLE_TAP_MS: 300,
  SWIPE_THRESHOLD_PX: 30,
  TAP_MAX_MOVE_PX: 12,

  // Themes
  THEME_SWITCH_DISTANCE: 1000,
} as const;

export interface CharacterDef {
  id: string;
  name: string;
  en: string;
  cost: number;
  emoji: string;
  desc: string;
  colors: {
    jacket: string;
    pants: string;
    skin: string;
    cap: string;
    shoes: string;
    accent: string;
  };
}

export const CHARACTERS: readonly CharacterDef[] = [
  {
    id: 'kai',
    name: '杰克',
    en: 'Jake',
    cost: 0,
    emoji: '🧢',
    desc: '经典反戴橙红棒球帽 + 街头连帽卫衣与板鞋，招牌跑酷少年',
    colors: {
      jacket: '#64748b',
      pants: '#1e293b',
      skin: '#f5c29b',
      cap: '#ea580c',
      shoes: '#e2e8f0',
      accent: '#38bdf8',
    },
  },
  {
    id: 'mia',
    name: '米歇尔',
    en: 'Michelle',
    cost: 300,
    emoji: '🎧',
    desc: '蓬松双丸子头 + 红黑 DJ 耳机、墨镜与亮黄嘻哈工装裤',
    colors: {
      jacket: '#64748b',
      pants: '#eab308',
      skin: '#7c4728',
      cap: '#ef4444',
      shoes: '#0f172a',
      accent: '#facc15',
    },
  },
  {
    id: 'leo',
    name: '卡亚',
    en: 'Kaya',
    cost: 500,
    emoji: '🧶',
    desc: '超大针织雷鬼帽 + 脏辫与橙白条纹街头套头衫，潇洒滑板少年',
    colors: {
      jacket: '#ea580c',
      pants: '#ca8a04',
      skin: '#f5d0b5',
      cap: '#78350f',
      shoes: '#1e293b',
      accent: '#f97316',
    },
  },
  {
    id: 'hana',
    name: '克莱尔',
    en: 'Claire',
    cost: 700,
    emoji: '🎀',
    desc: '元气黑马尾 + 红色格纹连衣裙，灵动轻盈的都市跑者',
    colors: {
      jacket: '#dc2626',
      pants: '#1e293b',
      skin: '#fce0cb',
      cap: '#0f172a',
      shoes: '#1e293b',
      accent: '#ef4444',
    },
  },
  {
    id: 'zoe',
    name: '泰伊',
    en: 'Ty',
    cost: 900,
    emoji: '🧣',
    desc: '金色刺猬头 + 青蓝针织围巾与酒红夹克，无畏街头少年',
    colors: {
      jacket: '#991b1b',
      pants: '#334155',
      skin: '#fad4b8',
      cap: '#eab308',
      shoes: '#57534e',
      accent: '#14b8a6',
    },
  },
  {
    id: 'rex',
    name: '暴走奶奶',
    en: 'Granny',
    cost: 1200,
    emoji: '📣',
    desc: '天蓝运动套装 + 粉色卷发筒、遮阳帽与金哨子，全场最硬核传奇跑者',
    colors: {
      jacket: '#0ea5e9',
      pants: '#0284c7',
      skin: '#fce0cb',
      cap: '#f472b6',
      shoes: '#f8fafc',
      accent: '#facc15',
    },
  },
];

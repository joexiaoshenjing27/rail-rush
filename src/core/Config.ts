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
    desc: '经典红白棒球帽与蓝色牛仔卫衣，地铁跑酷初代主角',
    colors: {
      jacket: '#1d4ed8',
      pants: '#2563eb',
      skin: '#f5c29b',
      cap: '#e11d48',
      shoes: '#dc2626',
      accent: '#f8fafc',
    },
  },
  {
    id: 'mia',
    name: '琪琪',
    en: 'Tricky',
    cost: 300,
    emoji: '🎀',
    desc: '标志性红色针织帽 + 金色侧马尾与红白球鞋',
    colors: {
      jacket: '#f8fafc',
      pants: '#2563eb',
      skin: '#fad0b0',
      cap: '#dc2626',
      shoes: '#e11d48',
      accent: '#facc15',
    },
  },
  {
    id: 'leo',
    name: '弗雷什',
    en: 'Fresh',
    cost: 500,
    emoji: '🕶️',
    desc: '超高复古平头 + 白框眼镜与红色篮球背心',
    colors: {
      jacket: '#dc2626',
      pants: '#1d4ed8',
      skin: '#7c4728',
      cap: '#1c1917',
      shoes: '#e11d48',
      accent: '#f8fafc',
    },
  },
  {
    id: 'hana',
    name: '尤塔尼',
    en: 'Yutani',
    cost: 700,
    emoji: '👽',
    desc: '标志性荧光绿外星人连体服与双触角，科技宅天才少女',
    colors: {
      jacket: '#65a30d',
      pants: '#65a30d',
      skin: '#fce0cb',
      cap: '#65a30d',
      shoes: '#3f6212',
      accent: '#fde047',
    },
  },
  {
    id: 'zoe',
    name: '斯派克',
    en: 'Spike',
    cost: 900,
    emoji: '🎸',
    desc: '鲜红朋克莫西干发型 + 黑色摇滚马甲与皮靴',
    colors: {
      jacket: '#1e293b',
      pants: '#334155',
      skin: '#f5c29b',
      cap: '#dc2626',
      shoes: '#0f172a',
      accent: '#e11d48',
    },
  },
  {
    id: 'rex',
    name: '塔博特',
    en: 'Tagbot',
    cost: 1200,
    emoji: '🤖',
    desc: '银色金属机身 + 橙色装甲与青蓝发光大眼，经典喷漆机器人',
    colors: {
      jacket: '#cbd5e1',
      pants: '#334155',
      skin: '#cbd5e1',
      cap: '#f97316',
      shoes: '#334155',
      accent: '#22d3ee',
    },
  },
];

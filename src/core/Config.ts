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
    name: '疾风凯',
    en: 'Kai',
    cost: 0,
    emoji: '⚡',
    desc: '反戴红帽与喷漆背包，经典街头涂鸦跑者',
    colors: {
      jacket: '#2563eb',
      pants: '#1e3a5f',
      skin: '#f8c8a0',
      cap: '#ef4444',
      shoes: '#facc15',
      accent: '#38bdf8',
    },
  },
  {
    id: 'mia',
    name: '霓虹米娅',
    en: 'Mia',
    cost: 300,
    emoji: '🎧',
    desc: '紫色双马尾 + 霓虹猫耳耳机，电音滑板甜妹',
    colors: {
      jacket: '#ec4899',
      pants: '#1e1b4b',
      skin: '#fad0b0',
      cap: '#22d3ee',
      shoes: '#f43f5e',
      accent: '#22d3ee',
    },
  },
  {
    id: 'leo',
    name: '音浪里奥',
    en: 'Leo',
    cost: 500,
    emoji: '📻',
    desc: '脏辫针织帽 + 棒球服与复古录音机背包',
    colors: {
      jacket: '#16a34a',
      pants: '#1f2937',
      skin: '#d69e72',
      cap: '#f97316',
      shoes: '#fb923c',
      accent: '#facc15',
    },
  },
  {
    id: 'hana',
    name: '樱花花奈',
    en: 'Hana',
    cost: 700,
    emoji: '🌸',
    desc: '丸子头 + 狐狸面具与原宿潮流羽织',
    colors: {
      jacket: '#f472b6',
      pants: '#0f172a',
      skin: '#fde0c8',
      cap: '#ffffff',
      shoes: '#f43f5e',
      accent: '#fde047',
    },
  },
  {
    id: 'zoe',
    name: '涂鸦佐伊',
    en: 'Zoe',
    cost: 900,
    emoji: '🛹',
    desc: '朋克皮衣 + 贝雷帽与背负式街头滑板',
    colors: {
      jacket: '#18181b',
      pants: '#334155',
      skin: '#f3c3a1',
      cap: '#a855f7',
      shoes: '#f97316',
      accent: '#a855f7',
    },
  },
  {
    id: 'rex',
    name: '机甲雷克斯',
    en: 'Rex',
    cost: 1200,
    emoji: '🤖',
    desc: '荧光 LED 笑脸面罩 + 机能羽绒马甲与喷射背包',
    colors: {
      jacket: '#f97316',
      pants: '#1e293b',
      skin: '#e2e8f0',
      cap: '#0f172a',
      shoes: '#38bdf8',
      accent: '#22d3ee',
    },
  },
];

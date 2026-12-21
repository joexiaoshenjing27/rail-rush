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

  // Player physics
  JUMP_VELOCITY: 12.0,
  SNEAKER_JUMP_VELOCITY: 16.5,
  GRAVITY: 40.0,
  FAST_DROP_VELOCITY: -28.0,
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
  LOW_BARRIER_HEIGHT: 1.15,
  HIGH_BARRIER_BOTTOM: 1.25,
  HIGH_BARRIER_TOP: 2.65,
  WALL_HEIGHT: 2.55,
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

  // Shop costs
  UPGRADE_COSTS: [500, 1000, 2000, 4000, 8000] as readonly number[],
  MAX_UPGRADE_LEVEL: 5,
  HOVERBOARD_COST: 300,
  MYSTERY_BOX_COST: 500,
  DAILY_REWARD_COINS: 250,

  // Camera
  CAM_OFFSET_Y: 4.2,
  CAM_OFFSET_Z: -7.0,
  CAM_FOV_MIN: 0.95,
  CAM_FOV_MAX: 1.12,
  MENU_CAM_POS_X: 2.2,
  MENU_CAM_POS_Y: 2.3,
  MENU_CAM_POS_Z: 4.5,
  MENU_CAM_TARGET_X: 0,
  MENU_CAM_TARGET_Y: 1.3,
  MENU_CAM_TARGET_Z: 0,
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
    desc: '街头涂鸦跑者，轻盈敏捷',
    colors: {
      jacket: '#2563eb',
      pants: '#1e293b',
      skin: '#f6c59f',
      cap: '#ef4444',
      shoes: '#facc15',
      accent: '#38bdf8',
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
      jacket: '#ec4899',
      pants: '#312e81',
      skin: '#f3c3a1',
      cap: '#22d3ee',
      shoes: '#f43f5e',
      accent: '#fde047',
    },
  },
  {
    id: 'leo',
    name: '像素雷欧',
    en: 'Leo',
    cost: 6000,
    emoji: '🚀',
    desc: '赛博疾风跑者，全速突破',
    colors: {
      jacket: '#10b981',
      pants: '#0f172a',
      skin: '#e6b48a',
      cap: '#a855f7',
      shoes: '#22d3ee',
      accent: '#4ade80',
    },
  },
];

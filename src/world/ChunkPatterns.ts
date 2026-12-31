export type CellType =
  | 'empty'
  | 'coins'
  | 'coin_arc'
  | 'low'
  | 'jump_only'
  | 'bush'
  | 'high'
  | 'wall'
  | 'train'
  | 'ramp_train'
  | 'oncoming_train';

export interface PatternRow {
  /** Local Z offset inside 40m chunk (0..40) */
  zOffset: number;
  lanes: [CellType, CellType, CellType];
  /** Optional roof coins over train lanes */
  roofCoins?: [boolean, boolean, boolean];
  /** Optional roof jump coin arc ahead of a train car to guide roof-to-roof jumps */
  roofJumpArc?: [boolean, boolean, boolean];
}

export interface ChunkPattern {
  id: string;
  difficulty: 1 | 2 | 3;
  /** 'entry' starts a multi-chunk train-surf wave; 'chain' continues roof-to-roof surfing */
  surfRole?: 'entry' | 'chain';
  rows: PatternRow[];
}

export const CHUNK_PATTERNS: readonly ChunkPattern[] = [
  // =========================================================================
  // DIFFICULTY 1 — Authentic Subway Surfers Intro Yard:
  // Coupled 2-car train columns, clear ramp-up roofs, rhythmic low/high barriers
  // =========================================================================
  {
    id: 'd1_open_slalom',
    difficulty: 1,
    rows: [
      { zOffset: 8, lanes: ['low', 'coins', 'empty'] },
      { zOffset: 20, lanes: ['empty', 'empty', 'jump_only'] },
      { zOffset: 32, lanes: ['coins', 'high', 'empty'] },
    ],
  },
  {
    id: 'd1_ramp_coupled_center',
    difficulty: 1,
    rows: [
      // Classic 2-car coupled center train column with ramp entry (gap = 0.35m!)
      { zOffset: 13.0, lanes: ['coins', 'ramp_train', 'empty'], roofCoins: [false, true, false] },
      { zOffset: 26.85, lanes: ['low', 'train', 'coins'], roofCoins: [false, true, false] },
    ],
  },
  {
    id: 'd1_barrier_rhythm',
    difficulty: 1,
    rows: [
      { zOffset: 9, lanes: ['coin_arc', 'empty', 'empty'] },
      { zOffset: 20, lanes: ['empty', 'coins', 'low'] },
      { zOffset: 31, lanes: ['high', 'empty', 'empty'] },
    ],
  },
  {
    id: 'd1_coupled_flank_yard',
    difficulty: 1,
    rows: [
      // Classic Subway Surfers 2-car parked column on left + open center/right slalom
      { zOffset: 13.0, lanes: ['train', 'coins', 'empty'] },
      { zOffset: 26.85, lanes: ['train', 'low', 'coins'] },
    ],
  },
  {
    id: 'd1_ramp_right_yard',
    difficulty: 1,
    rows: [
      // Coupled 2-car column on right with ramp + left flank car
      { zOffset: 13.0, lanes: ['empty', 'coins', 'ramp_train'], roofCoins: [false, false, true] },
      { zOffset: 26.85, lanes: ['high', 'empty', 'train'], roofCoins: [false, false, true] },
    ],
  },
  {
    id: 'd1_high_low_mix',
    difficulty: 1,
    rows: [
      { zOffset: 10, lanes: ['high', 'empty', 'coins'] },
      { zOffset: 21, lanes: ['empty', 'low', 'empty'] },
      { zOffset: 32, lanes: ['coins', 'empty', 'jump_only'] },
    ],
  },

  // =========================================================================
  // DIFFICULTY 2 — Classic 2-Lane Train Yards + Dedicated Oncoming Express Lanes
  // Every oncoming_train lane is 100% clear of static obstacles in that chunk!
  // =========================================================================
  {
    id: 'd2_oncoming_center_express',
    difficulty: 2,
    rows: [
      // Center lane is a 100% dedicated oncoming express rail; left/right have clean slalom
      { zOffset: 12.0, lanes: ['coins', 'oncoming_train', 'empty'] },
      { zOffset: 26.0, lanes: ['low', 'empty', 'coins'] },
    ],
  },
  {
    id: 'd2_twin_coupled_ramp',
    difficulty: 2,
    rows: [
      // Iconic 2-lane coupled train yard: ramp up left, hop across to coupled center train, right track open!
      { zOffset: 13.0, lanes: ['ramp_train', 'train', 'coins'], roofCoins: [true, false, false] },
      { zOffset: 26.85, lanes: ['train', 'train', 'high'], roofCoins: [true, true, false] },
    ],
  },
  {
    id: 'd2_oncoming_left_with_ramp',
    difficulty: 2,
    rows: [
      // Left lane: dedicated oncoming express; Center: ramp onto 2-car coupled column; Right: coin escape
      { zOffset: 13.0, lanes: ['oncoming_train', 'ramp_train', 'coins'], roofCoins: [false, true, false] },
      { zOffset: 26.85, lanes: ['empty', 'train', 'low'], roofCoins: [false, true, false] },
    ],
  },
  {
    id: 'd2_oncoming_right_yard',
    difficulty: 2,
    rows: [
      // Left: 2-car coupled train; Center: clear slalom; Right: dedicated oncoming express
      { zOffset: 13.0, lanes: ['train', 'coins', 'oncoming_train'] },
      { zOffset: 26.85, lanes: ['train', 'high', 'empty'] },
    ],
  },
  {
    id: 'd2_wall_gauntlet',
    difficulty: 2,
    rows: [
      { zOffset: 8, lanes: ['empty', 'coin_arc', 'empty'] },
      { zOffset: 17, lanes: ['wall', 'empty', 'empty'] },
      { zOffset: 25, lanes: ['empty', 'high', 'empty'] },
      { zOffset: 34, lanes: ['empty', 'empty', 'bush'] },
    ],
  },
  {
    id: 'd2_coupled_right_roof_hop',
    difficulty: 2,
    rows: [
      // Ramp up right -> hop onto coupled center & right roofs
      { zOffset: 13.0, lanes: ['coins', 'train', 'ramp_train'], roofCoins: [false, false, true] },
      { zOffset: 26.85, lanes: ['low', 'train', 'train'], roofCoins: [false, true, true] },
    ],
  },

  // =========================================================================
  // DIFFICULTY 3 — High-Speed Subway Surfers Express Yards (Still Fair & Clear!)
  // =========================================================================
  {
    id: 'd3_express_corridor',
    difficulty: 3,
    rows: [
      // Left dedicated oncoming express, Right 2-car coupled train, Center escape + hurdle
      { zOffset: 13.0, lanes: ['oncoming_train', 'coins', 'train'] },
      { zOffset: 26.85, lanes: ['empty', 'low', 'train'] },
    ],
  },
  {
    id: 'd3_skyway_coupled_express',
    difficulty: 3,
    rows: [
      // Left 2-car coupled, Center ramp-up 2-car coupled, Right dedicated oncoming express!
      { zOffset: 13.0, lanes: ['train', 'ramp_train', 'oncoming_train'], roofCoins: [false, true, false] },
      { zOffset: 26.85, lanes: ['train', 'train', 'empty'], roofCoins: [true, true, false] },
    ],
  },
  {
    id: 'd3_triple_rhythm',
    difficulty: 3,
    rows: [
      { zOffset: 8, lanes: ['wall', 'high', 'empty'] },
      { zOffset: 19, lanes: ['empty', 'coins', 'coin_arc'] },
      { zOffset: 28, lanes: ['jump_only', 'empty', 'wall'] },
      { zOffset: 36, lanes: ['empty', 'low', 'empty'] },
    ],
  },
  {
    id: 'd3_canyon_coupled',
    difficulty: 3,
    rows: [
      // Outer lanes have 2-car coupled trains (left has ramp!), center lane is high-speed slalom
      { zOffset: 13.0, lanes: ['ramp_train', 'coins', 'train'], roofCoins: [true, false, false] },
      { zOffset: 26.85, lanes: ['train', 'high', 'train'], roofCoins: [true, false, false] },
    ],
  },

  // =========================================================================
  // ICONIC TRAIN-SURF CHAINS (连续列车车顶连跳：斜坡上车 -> 5.5m 跨缝/双排/迎面列车连跳)
  // =========================================================================
  {
    id: 'd1_surf_entry_center',
    difficulty: 1,
    surfRole: 'entry',
    rows: [
      {
        zOffset: 12.5,
        lanes: ['coins', 'ramp_train', 'empty'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
      {
        // Clean 5.5m roof-to-roof jump gap (12.5+6.75=19.25 to 31.5-6.75=24.75)
        zOffset: 31.5,
        lanes: ['train', 'train', 'low'],
        roofCoins: [true, true, false],
        roofJumpArc: [true, false, false],
      },
    ],
  },
  {
    id: 'd2_surf_entry_left',
    difficulty: 2,
    surfRole: 'entry',
    rows: [
      {
        zOffset: 12.5,
        lanes: ['ramp_train', 'coins', 'oncoming_train'],
        roofCoins: [true, false, false],
        roofJumpArc: [true, false, false],
      },
      {
        zOffset: 31.5,
        lanes: ['train', 'train', 'empty'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
    ],
  },
  {
    id: 'd2_surf_chain_twin_corridor',
    difficulty: 2,
    surfRole: 'chain',
    rows: [
      {
        // Twin-Roof Coin Corridor: tightly coupled parallel trains (Δz=13.85m) BOTH lined with roof coins
        zOffset: 12.5,
        lanes: ['train', 'train', 'coins'],
        roofCoins: [true, true, false],
      },
      {
        zOffset: 26.35,
        lanes: ['train', 'train', 'low'],
        roofCoins: [true, true, false],
        roofJumpArc: [false, true, false],
      },
    ],
  },
  {
    id: 'd2_surf_chain_stagger',
    difficulty: 2,
    surfRole: 'chain',
    rows: [
      {
        zOffset: 12.5,
        lanes: ['train', 'train', 'coins'],
        roofCoins: [true, false, false],
        roofJumpArc: [false, true, false],
      },
      {
        zOffset: 31.5,
        lanes: ['low', 'train', 'train'],
        roofCoins: [false, true, true],
        roofJumpArc: [false, false, true],
      },
    ],
  },
  {
    id: 'd2_surf_chain_oncoming_center',
    difficulty: 2,
    surfRole: 'chain',
    rows: [
      {
        // Dedicated center oncoming express flanked by coupled left roof & right escape
        zOffset: 12.5,
        lanes: ['train', 'oncoming_train', 'coins'],
        roofCoins: [true, false, false],
      },
      {
        zOffset: 26.35,
        lanes: ['train', 'empty', 'high'],
        roofCoins: [true, false, false],
        roofJumpArc: [true, false, false],
      },
    ],
  },
  {
    id: 'd3_surf_entry_triple',
    difficulty: 3,
    surfRole: 'entry',
    rows: [
      {
        zOffset: 12.5,
        lanes: ['oncoming_train', 'ramp_train', 'coins'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
      {
        zOffset: 31.5,
        lanes: ['empty', 'train', 'train'],
        roofCoins: [false, true, true],
        roofJumpArc: [false, true, false],
      },
    ],
  },
];

function isGroundPassable(cell: CellType): boolean {
  return (
    cell === 'empty' ||
    cell === 'coins' ||
    cell === 'coin_arc' ||
    cell === 'low' ||
    cell === 'jump_only' ||
    cell === 'bush' ||
    cell === 'high' ||
    cell === 'ramp_train'
  );
}

/**
 * Strict passability validator:
 * 1. EVERY row MUST have at least 1 ground-passable lane (so ground players NEVER hit an unavoidable 3-lane dead end).
 * 2. Consecutive rows closer than 16m must keep at least one ground-passable lane within 1 lane switch.
 */
export function validatePattern(pattern: ChunkPattern): boolean {
  let prevPassable: number[] | null = null;
  let prevZ = -100;

  for (const row of pattern.rows) {
    const passable: number[] = [];
    for (let lane = 0; lane < 3; lane++) {
      if (isGroundPassable(row.lanes[lane])) {
        passable.push(lane);
      }
    }
    if (passable.length === 0) return false;

    if (prevPassable && row.zOffset - prevZ < 16) {
      const reachable = passable.some((l) => prevPassable!.some((pl) => Math.abs(l - pl) <= 1));
      if (!reachable) return false;
    }

    prevPassable = passable;
    prevZ = row.zOffset;
  }

  return true;
}

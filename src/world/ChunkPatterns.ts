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
  | 'oncoming_train'
  | 'forward_train';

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
  // Difficulty 1 — Flowing, staggered warmups (NO crowded 3-across walls!)
  {
    id: 'd1_open_slalom',
    difficulty: 1,
    rows: [
      { zOffset: 8, lanes: ['low', 'coins', 'empty'] },
      { zOffset: 20, lanes: ['empty', 'empty', 'bush'] },
      { zOffset: 32, lanes: ['coins', 'high', 'empty'] },
    ],
  },
  {
    id: 'd1_ramp_intro',
    difficulty: 1,
    rows: [
      { zOffset: 12, lanes: ['empty', 'ramp_train', 'coins'], roofCoins: [false, true, false] },
      { zOffset: 26.2, lanes: ['empty', 'train', 'empty'], roofCoins: [false, true, false] },
      { zOffset: 34, lanes: ['jump_only', 'empty', 'empty'] },
    ],
  },
  {
    id: 'd1_barrier_rhythm',
    difficulty: 1,
    rows: [
      // Staggered Jump-then-Roll rhythm with breathing room
      { zOffset: 9, lanes: ['coin_arc', 'empty', 'empty'] },
      { zOffset: 20, lanes: ['empty', 'coins', 'low'] },
      { zOffset: 30, lanes: ['high', 'empty', 'empty'] },
    ],
  },
  {
    id: 'd1_side_trains',
    difficulty: 1,
    rows: [
      { zOffset: 12, lanes: ['train', 'coins', 'empty'] },
      { zOffset: 24, lanes: ['empty', 'bush', 'empty'] },
      { zOffset: 33, lanes: ['empty', 'empty', 'train'] },
    ],
  },
  {
    id: 'd1_high_low_mix',
    difficulty: 1,
    rows: [
      { zOffset: 10, lanes: ['high', 'empty', 'coins'] },
      { zOffset: 22, lanes: ['empty', 'low', 'empty'] },
      { zOffset: 33, lanes: ['coins', 'empty', 'jump_only'] },
    ],
  },
  {
    id: 'd1_bush_park',
    difficulty: 1,
    rows: [
      { zOffset: 9, lanes: ['bush', 'coins', 'empty'] },
      { zOffset: 21, lanes: ['empty', 'coin_arc', 'empty'] },
      { zOffset: 32, lanes: ['empty', 'empty', 'low'] },
    ],
  },

  // Difficulty 2 — Faster switching, oncoming trains, staggered combos
  {
    id: 'd2_oncoming_center',
    difficulty: 2,
    rows: [
      { zOffset: 11, lanes: ['coins', 'oncoming_train', 'empty'] },
      { zOffset: 23, lanes: ['empty', 'empty', 'low'] },
      { zOffset: 33, lanes: ['high', 'empty', 'coins'] },
    ],
  },
  {
    id: 'd2_double_train_ramp',
    difficulty: 2,
    rows: [
      { zOffset: 13, lanes: ['ramp_train', 'train', 'coins'], roofCoins: [true, false, false] },
      { zOffset: 27.2, lanes: ['train', 'train', 'empty'], roofCoins: [true, true, false] },
    ],
  },
  {
    id: 'd2_wall_gauntlet',
    difficulty: 2,
    rows: [
      // Staggered Jump -> Roll -> Sidestep combo instead of 3-across walls
      { zOffset: 8, lanes: ['empty', 'coin_arc', 'empty'] },
      { zOffset: 17, lanes: ['wall', 'empty', 'empty'] },
      { zOffset: 24, lanes: ['empty', 'high', 'empty'] },
      { zOffset: 34, lanes: ['empty', 'empty', 'bush'] },
    ],
  },
  {
    id: 'd2_oncoming_flank',
    difficulty: 2,
    rows: [
      { zOffset: 12, lanes: ['oncoming_train', 'coins', 'empty'] },
      { zOffset: 24, lanes: ['empty', 'empty', 'high'] },
      { zOffset: 32, lanes: ['low', 'coins', 'oncoming_train'] },
    ],
  },
  {
    id: 'd2_roof_jump_chain',
    difficulty: 2,
    rows: [
      { zOffset: 13, lanes: ['empty', 'coins', 'ramp_train'], roofCoins: [false, false, true] },
      { zOffset: 27.2, lanes: ['empty', 'train', 'train'], roofCoins: [false, true, true] },
      { zOffset: 34, lanes: ['high', 'empty', 'empty'] },
    ],
  },

  // Difficulty 3 — High intensity, still staggered & readable!
  {
    id: 'd3_express_duo',
    difficulty: 3,
    rows: [
      { zOffset: 10, lanes: ['oncoming_train', 'empty', 'empty'] },
      { zOffset: 18, lanes: ['empty', 'low', 'train'] },
      { zOffset: 30, lanes: ['coins', 'oncoming_train', 'empty'] },
    ],
  },
  {
    id: 'd3_triple_threat',
    difficulty: 3,
    rows: [
      { zOffset: 8, lanes: ['wall', 'high', 'empty'] },
      { zOffset: 19, lanes: ['empty', 'coins', 'coin_arc'] },
      { zOffset: 28, lanes: ['jump_only', 'empty', 'wall'] },
      { zOffset: 36, lanes: ['empty', 'low', 'empty'] },
    ],
  },
  {
    id: 'd3_skyway_express',
    difficulty: 3,
    rows: [
      { zOffset: 13, lanes: ['train', 'ramp_train', 'coins'], roofCoins: [false, true, false] },
      { zOffset: 27.2, lanes: ['train', 'train', 'empty'], roofCoins: [true, true, false] },
    ],
  },
  {
    id: 'd3_oncoming_weave',
    difficulty: 3,
    rows: [
      { zOffset: 11, lanes: ['empty', 'oncoming_train', 'low'] },
      { zOffset: 23, lanes: ['high', 'empty', 'empty'] },
      { zOffset: 31, lanes: ['oncoming_train', 'coin_arc', 'empty'] },
    ],
  },
  {
    id: 'd3_canyon_run',
    difficulty: 3,
    rows: [
      { zOffset: 13, lanes: ['ramp_train', 'empty', 'train'], roofCoins: [true, false, false] },
      { zOffset: 27.2, lanes: ['train', 'empty', 'train'], roofCoins: [true, false, false] },
      { zOffset: 34, lanes: ['empty', 'low', 'empty'] },
    ],
  },

  // =========================================================================
  // ICONIC TRAIN-SURF CHAINS (连续列车车顶连跳：斜坡上车 -> 跨缝/换道/迎面列车连跳)
  // =========================================================================
  {
    id: 'd1_surf_entry_center',
    difficulty: 1,
    surfRole: 'entry',
    rows: [
      {
        zOffset: 10,
        lanes: ['coins', 'ramp_train', 'empty'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
      {
        // 5.2m forgiving jump gap between z=10 (back=16.75) and z=28.7 (front=21.95)
        zOffset: 28.7,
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
        zOffset: 10,
        lanes: ['ramp_train', 'empty', 'oncoming_train'],
        roofCoins: [true, false, false],
        roofJumpArc: [true, false, false],
      },
      {
        zOffset: 28.7,
        lanes: ['train', 'train', 'coins'],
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
        // Twin-Roof Coin Corridor: two coupled parallel trains BOTH lined with roof coins
        // so players who master rapid A-D-A-D roof zigzag can sweep both lanes at once!
        zOffset: 10,
        lanes: ['train', 'train', 'coins'],
        roofCoins: [true, true, false],
      },
      {
        zOffset: 24.2,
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
        // Staggered roof-to-roof zig-zag with generous jump arcs
        zOffset: 9.5,
        lanes: ['train', 'train', 'coins'],
        roofCoins: [true, false, false],
        roofJumpArc: [false, true, false],
      },
      {
        zOffset: 28.2,
        lanes: ['low', 'train', 'train'],
        roofCoins: [false, true, true],
        roofJumpArc: [false, false, true],
      },
    ],
  },
  {
    id: 'd2_surf_chain_forward_chase',
    difficulty: 2,
    surfRole: 'chain',
    rows: [
      {
        // Forward-moving express train cruising ahead in center lane (jump onto it & ride forward!)
        zOffset: 10,
        lanes: ['train', 'forward_train', 'coins'],
        roofCoins: [true, true, false],
        roofJumpArc: [true, false, false],
      },
      {
        zOffset: 28.5,
        lanes: ['train', 'empty', 'forward_train'],
        roofCoins: [true, false, true],
        roofJumpArc: [false, false, true],
      },
    ],
  },
  {
    id: 'd2_surf_chain_oncoming_wave',
    difficulty: 2,
    surfRole: 'chain',
    rows: [
      {
        // Oncoming train in left lane drives clear toward -Z; right lane is clear for row 1 oncoming train
        zOffset: 9.5,
        lanes: ['oncoming_train', 'train', 'empty'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
      {
        zOffset: 28.2,
        lanes: ['train', 'train', 'oncoming_train'],
        roofCoins: [true, true, false],
        roofJumpArc: [true, false, false],
      },
    ],
  },
  {
    id: 'd3_surf_chain_dual_flow',
    difficulty: 3,
    surfRole: 'chain',
    rows: [
      {
        // Dual traffic flow: oncoming on left, forward-moving express on center, ground escape on right!
        zOffset: 9.5,
        lanes: ['oncoming_train', 'forward_train', 'coins'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
      {
        zOffset: 28.5,
        lanes: ['train', 'low', 'forward_train'],
        roofCoins: [true, false, true],
        roofJumpArc: [true, false, true],
      },
    ],
  },
  {
    id: 'd3_surf_chain_express_river',
    difficulty: 3,
    surfRole: 'chain',
    rows: [
      {
        // High-speed continuous train river with guaranteed center/side ground escape!
        zOffset: 9.5,
        lanes: ['oncoming_train', 'train', 'coins'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
      {
        zOffset: 28.2,
        lanes: ['train', 'low', 'train'],
        roofCoins: [true, false, true],
        roofJumpArc: [true, false, true],
      },
    ],
  },
  {
    id: 'd3_surf_entry_triple',
    difficulty: 3,
    surfRole: 'entry',
    rows: [
      {
        zOffset: 10,
        lanes: ['oncoming_train', 'ramp_train', 'coins'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
      {
        zOffset: 28.7,
        lanes: ['train', 'train', 'low'],
        roofCoins: [true, true, false],
        roofJumpArc: [true, false, false],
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

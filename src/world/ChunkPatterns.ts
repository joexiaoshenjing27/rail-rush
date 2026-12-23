export type CellType =
  | 'empty'
  | 'coins'
  | 'coin_arc'
  | 'low'
  | 'jump_only'
  | 'bush'
  | 'high'
  | 'wall'
  | 'pillar'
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
  // Difficulty 1 — Accessible warmups showcasing authentic Subway Surfers barrier types
  {
    id: 'd1_open_slalom',
    difficulty: 1,
    rows: [
      { zOffset: 10, lanes: ['low', 'coins', 'bush'] },
      { zOffset: 28, lanes: ['coins', 'high', 'jump_only'] },
    ],
  },
  {
    id: 'd1_ramp_intro',
    difficulty: 1,
    rows: [
      { zOffset: 14, lanes: ['empty', 'ramp_train', 'coins'], roofCoins: [false, true, false] },
      { zOffset: 28.2, lanes: ['jump_only', 'train', 'bush'], roofCoins: [false, true, false] },
    ],
  },
  {
    id: 'd1_barrier_rhythm',
    difficulty: 1,
    rows: [
      // Classic Jump-then-Roll rhythm in left lane + Dual-pass ('low') in right lane!
      { zOffset: 9, lanes: ['coin_arc', 'pillar', 'low'] },
      { zOffset: 24, lanes: ['high', 'coins', 'jump_only'] },
    ],
  },
  {
    id: 'd1_side_trains',
    difficulty: 1,
    rows: [
      { zOffset: 14, lanes: ['train', 'coins', 'bush'] },
      { zOffset: 32, lanes: ['low', 'jump_only', 'train'] },
    ],
  },
  {
    id: 'd1_high_low_mix',
    difficulty: 1,
    rows: [
      { zOffset: 10, lanes: ['high', 'high', 'coins'] },
      { zOffset: 26, lanes: ['coins', 'low', 'low'] },
    ],
  },
  {
    id: 'd1_bush_pillar_park',
    difficulty: 1,
    rows: [
      { zOffset: 10, lanes: ['bush', 'coin_arc', 'pillar'] },
      { zOffset: 27, lanes: ['pillar', 'high', 'bush'] },
    ],
  },

  // Difficulty 2 — Faster switching, oncoming trains, roof chains
  {
    id: 'd2_oncoming_center',
    difficulty: 2,
    rows: [
      { zOffset: 12, lanes: ['coins', 'oncoming_train', 'low'] },
      { zOffset: 30, lanes: ['high', 'empty', 'coins'] },
    ],
  },
  {
    id: 'd2_double_train_ramp',
    difficulty: 2,
    rows: [
      { zOffset: 13, lanes: ['ramp_train', 'train', 'coins'], roofCoins: [true, false, false] },
      { zOffset: 27.2, lanes: ['train', 'train', 'low'], roofCoins: [true, true, false] },
    ],
  },
  {
    id: 'd2_wall_gauntlet',
    difficulty: 2,
    rows: [
      // Iconic Subway Surfers Jump -> Fast-Drop Roll -> Jump combo down center corridor!
      { zOffset: 8, lanes: ['pillar', 'coin_arc', 'pillar'] },
      { zOffset: 21, lanes: ['bush', 'high', 'wall'] },
      { zOffset: 34, lanes: ['wall', 'jump_only', 'coins'] },
    ],
  },
  {
    id: 'd2_oncoming_flank',
    difficulty: 2,
    rows: [
      { zOffset: 12, lanes: ['oncoming_train', 'coins', 'high'] },
      { zOffset: 30, lanes: ['low', 'wall', 'oncoming_train'] },
    ],
  },
  {
    id: 'd2_roof_jump_chain',
    difficulty: 2,
    rows: [
      { zOffset: 13, lanes: ['empty', 'wall', 'ramp_train'], roofCoins: [false, false, true] },
      { zOffset: 27.2, lanes: ['high', 'train', 'train'], roofCoins: [false, true, true] },
    ],
  },

  // Difficulty 3 — High intensity
  {
    id: 'd3_express_duo',
    difficulty: 3,
    rows: [
      { zOffset: 11, lanes: ['oncoming_train', 'low', 'train'] },
      { zOffset: 29, lanes: ['coins', 'oncoming_train', 'high'] },
    ],
  },
  {
    id: 'd3_triple_threat',
    difficulty: 3,
    rows: [
      { zOffset: 9, lanes: ['pillar', 'high', 'pillar'] },
      { zOffset: 21, lanes: ['jump_only', 'wall', 'coin_arc'] },
      { zOffset: 33, lanes: ['wall', 'low', 'high'] },
    ],
  },
  {
    id: 'd3_skyway_express',
    difficulty: 3,
    rows: [
      { zOffset: 13, lanes: ['train', 'ramp_train', 'oncoming_train'], roofCoins: [false, true, false] },
      { zOffset: 27.2, lanes: ['train', 'train', 'low'], roofCoins: [true, true, false] },
    ],
  },
  {
    id: 'd3_oncoming_weave',
    difficulty: 3,
    rows: [
      { zOffset: 12, lanes: ['high', 'oncoming_train', 'wall'] },
      { zOffset: 30, lanes: ['oncoming_train', 'coin_arc', 'low'] },
    ],
  },
  {
    id: 'd3_canyon_run',
    difficulty: 3,
    rows: [
      { zOffset: 13, lanes: ['ramp_train', 'high', 'train'], roofCoins: [true, false, false] },
      { zOffset: 27.2, lanes: ['train', 'wall', 'train'], roofCoins: [true, false, false] },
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
        // Dual traffic flow: oncoming on left, forward-moving express on center, static on right!
        zOffset: 9.5,
        lanes: ['oncoming_train', 'forward_train', 'train'],
        roofCoins: [false, true, true],
        roofJumpArc: [false, true, true],
      },
      {
        zOffset: 28.5,
        lanes: ['train', 'empty', 'forward_train'],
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
        // High-speed 3-lane continuous train river: oncoming trains lead in front so they never clip static cars
        zOffset: 9.5,
        lanes: ['oncoming_train', 'train', 'oncoming_train'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
      {
        zOffset: 28.2,
        lanes: ['train', 'train', 'train'],
        roofCoins: [true, true, true],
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
        lanes: ['oncoming_train', 'ramp_train', 'oncoming_train'],
        roofCoins: [false, true, false],
        roofJumpArc: [false, true, false],
      },
      {
        zOffset: 28.7,
        lanes: ['train', 'train', 'train'],
        roofCoins: [true, true, true],
        roofJumpArc: [true, false, true],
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
 * Passability validator: guarantees every row in a pattern has at least one
 * valid lane (ground-passable or reachable roof continuity).
 */
export function validatePattern(pattern: ChunkPattern): boolean {
  // Surf chain chunks are entered from a preceding roof-surf chunk, so all 3 lanes are roof-reachable at entry
  let prevRoofReachable = pattern.surfRole === 'chain' ? [true, true, true] : [false, false, false];

  for (const row of pattern.rows) {
    const curRoofReachable = [false, false, false];
    let rowHasPath = false;

    for (let lane = 0; lane < 3; lane++) {
      const cell = row.lanes[lane];
      if (isGroundPassable(cell)) {
        rowHasPath = true;
      }
      if (cell === 'ramp_train') {
        curRoofReachable[lane] = true;
      } else if (cell === 'train' || cell === 'oncoming_train' || cell === 'forward_train') {
        // Reachable from previous row's roof on same or adjacent lane
        const fromRoof =
          prevRoofReachable[lane] ||
          (lane > 0 && prevRoofReachable[lane - 1]) ||
          (lane < 2 && prevRoofReachable[lane + 1]);
        if (fromRoof) {
          curRoofReachable[lane] = true;
          rowHasPath = true;
        }
      }
    }

    if (!rowHasPath) return false;
    prevRoofReachable = curRoofReachable;
  }

  return true;
}

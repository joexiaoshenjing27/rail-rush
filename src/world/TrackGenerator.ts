import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { CONFIG } from '../core/Config';
import { SeededRng } from '../core/SeededRng';
import { MaterialLibrary } from '../render/Materials';
import { THEMES } from '../render/Themes';
import { CHUNK_PATTERNS, validatePattern, type ChunkPattern } from './ChunkPatterns';
import { TrainFactory, type TrainEntity } from '../entities/Train';
import { ObstacleFactory, type BarrierEntity, type BarrierType } from './ObstacleFactory';
import { PickupFactory, type CoinEntity, type PowerupEntity, type PowerupPickupType } from '../entities/Pickups';

const POWERUP_TYPES: readonly PowerupPickupType[] = [
  'magnet',
  'jetpack',
  'sneakers',
  'multiplier',
  'mystery',
  'hoverboard',
  'key',
];

const TRACK_SEGMENTS = 4; // Subdivide 40m chunks into 4x10m segments so CurvedWorld bends smoothly

export interface TrackChunk {
  index: number;
  zStart: number;
  zEnd: number;
  root: TransformNode;
  trains: TrainEntity[];
  barriers: BarrierEntity[];
  coins: CoinEntity[];
  powerups: PowerupEntity[];
}

export class TrackGenerator {
  private scene: Scene;
  private mats: MaterialLibrary;
  private trainFactory: TrainFactory;
  private obstacleFactory: ObstacleFactory;
  public pickups: PickupFactory;

  public chunks: TrackChunk[] = [];
  /** Chunk-independent moving trains (oncoming & forward) so recycling old chunks NEVER deletes them mid-run! */
  public movingTrains: TrainEntity[] = [];
  public aerialCoins: CoinEntity[] = [];

  private nextChunkZ = 0;
  private chunkIndex = 0;
  private distSincePowerup = 0;
  private nextPowerupDist = 280;
  private distSinceSpecial = 0;
  private nextSpecialDist = 120;
  private surfChainRemaining = 0;
  private coinSpin = 0;
  private validPatterns: ChunkPattern[];
  private surfChainPatterns: ChunkPattern[];
  private rng = new SeededRng(0x5241494c);

  /** Optional multiplayer mode hooks for spawning battle boxes or relay rescue beacons */
  public spawnAttackBoxes = false;
  public spawnRescueBeacons = false;

  constructor(scene: Scene, mats: MaterialLibrary, shadowGen: ShadowGenerator | null) {
    this.scene = scene;
    this.mats = mats;
    this.trainFactory = new TrainFactory(scene, mats, shadowGen);
    this.obstacleFactory = new ObstacleFactory(scene, mats);
    this.pickups = new PickupFactory(scene, mats);
    const allValid = CHUNK_PATTERNS.filter(validatePattern);
    this.surfChainPatterns = allValid.filter((p) => p.surfRole === 'chain');
    this.validPatterns = allValid.filter((p) => p.surfRole !== 'chain');
    this.reset();
  }

  reset(seed?: number): void {
    for (const chunk of this.chunks) {
      this._disposeChunk(chunk);
    }
    this.chunks = [];
    this._clearMovingTrains();
    this._clearAerialCoins();

    this.rng = new SeededRng(seed ?? ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0));
    this.nextChunkZ = -12; // Start slightly behind player at z=0
    this.chunkIndex = 0;
    this.distSincePowerup = 0;
    this.nextPowerupDist = 260;
    this.distSinceSpecial = 0;
    this.nextSpecialDist = 110;
    this.surfChainRemaining = 0;

    while (this.nextChunkZ < CONFIG.LOOKAHEAD_DISTANCE) {
      this._spawnChunk(this.chunkIndex === 0);
    }
  }

  private _clearMovingTrains(): void {
    for (const t of this.movingTrains) {
      for (const rc of t.roofCoins) {
        this.pickups.releaseCoin(rc);
      }
      t.roofCoins = [];
      t.root.dispose(false, false);
    }
    this.movingTrains = [];
  }

  private _disposeMovingTrain(index: number): void {
    const t = this.movingTrains[index];
    for (const rc of t.roofCoins) {
      this.pickups.releaseCoin(rc);
    }
    t.roofCoins = [];
    t.root.dispose(false, false);
    this.movingTrains.splice(index, 1);
  }

  private _clearAerialCoins(): void {
    for (const c of this.aerialCoins) {
      this.pickups.releaseCoin(c);
    }
    this.aerialCoins = [];
  }

  private _disposeChunk(chunk: TrackChunk): void {
    for (const c of chunk.coins) {
      this.pickups.releaseCoin(c);
    }
    // IMPORTANT: disposeMaterialAndTextures MUST be false so shared MaterialLibrary
    // materials & DynamicTextures are never destroyed on reset or chunk recycling!
    for (const p of chunk.powerups) {
      p.root.dispose(false, false);
    }
    for (const t of chunk.trains) {
      t.root.dispose(false, false);
    }
    for (const b of chunk.barriers) {
      b.root.dispose(false, false);
    }
    chunk.root.dispose(false, false);
  }

  spawnJetpackCoins(playerZ: number, durationSec: number, speed: number): void {
    this._clearAerialCoins();
    const totalDist = Math.max(70, speed * durationSec * 0.85);
    const step = 3.2;
    const count = Math.floor(totalDist / step);
    let lane = 1;
    for (let i = 0; i < count; i++) {
      if (i > 0 && i % 8 === 0) {
        lane = (lane + 1 + this.rng.int(2)) % 3;
      }
      const x = CONFIG.LANE_X[lane];
      const y = CONFIG.JETPACK_HEIGHT;
      const z = playerZ + 14 + i * step;
      this.aerialCoins.push(this.pickups.acquireCoin(x, y, z));
    }
  }

  clearObstaclesAhead(playerZ: number, range: number): void {
    const minZ = playerZ - 4;
    const maxZ = playerZ + range;
    for (const t of this.movingTrains) {
      if (t.z >= minZ && t.z <= maxZ) {
        t.disabled = true;
        t.root.setEnabled(false);
      }
    }
    for (const chunk of this.chunks) {
      for (const t of chunk.trains) {
        if (t.z >= minZ && t.z <= maxZ) {
          t.disabled = true;
          t.root.setEnabled(false);
        }
      }
      for (const b of chunk.barriers) {
        if (b.z >= minZ && b.z <= maxZ) {
          b.disabled = true;
          b.root.setEnabled(false);
        }
      }
    }
  }

  private _createChunkShell(chunkIdx: number, zStart: number): TransformNode {
    const root = new TransformNode(`chunk_${chunkIdx}`, this.scene);
    const len = CONFIG.CHUNK_LENGTH;
    const segLen = len / TRACK_SEGMENTS;

    const themeIdx = Math.floor(Math.max(0, zStart) / CONFIG.THEME_SWITCH_DISTANCE) % THEMES.length;
    const theme = THEMES[themeIdx];

    const roadMat = theme.hasTunnelArches ? this.mats.tunnelRoadbedMat : this.mats.roadbedMat;
    const wallMat = theme.hasTunnelArches
      ? this.mats.tunnelWallMat
      : this.mats.wallMaterials[chunkIdx % this.mats.wallMaterials.length];
    const copingMat = this.mats.getToon(theme.hasTunnelArches ? '#334155' : '#64748b', 0.06);
    const steelMat = this.mats.getToon('#334155', 0.08);
    const darkSteelMat = this.mats.getToon('#1e293b', 0.08);

    // Subdivided roadbed, rails & side walls (4x10m) for seamless CurvedWorld bending
    for (let s = 0; s < TRACK_SEGMENTS; s++) {
      const segMidZ = zStart + (s + 0.5) * segLen;

      // Textured ballast/gravel roadbed
      const ground = MeshBuilder.CreateBox(
        `gnd_${chunkIdx}_${s}`,
        { width: 11.4, height: 0.4, depth: segLen + 0.04 },
        this.scene
      );
      ground.position.set(0, -0.2, segMidZ);
      ground.material = roadMat;
      ground.receiveShadows = true;
      ground.parent = root;

      // Brushed steel rails (2 per lane)
      for (let l = 0; l < 3; l++) {
        const lx = CONFIG.LANE_X[l];
        const rL = MeshBuilder.CreateBox(
          `rL_${chunkIdx}_${s}_${l}`,
          { width: 0.1, height: 0.13, depth: segLen + 0.04 },
          this.scene
        );
        rL.position.set(lx - 0.58, 0.065, segMidZ);
        rL.material = this.mats.railMat;
        rL.parent = root;

        const rR = MeshBuilder.CreateBox(
          `rR_${chunkIdx}_${s}_${l}`,
          { width: 0.1, height: 0.13, depth: segLen + 0.04 },
          this.scene
        );
        rR.position.set(lx + 0.58, 0.065, segMidZ);
        rR.material = this.mats.railMat;
        rR.parent = root;
      }

      // Detailed brick/graffiti retaining side walls + top coping ledges
      const wallHeight = theme.hasTunnelArches ? 11.4 : 4.4;
      for (const side of [-1, 1]) {
        const wx = side * 5.55;
        const wall = MeshBuilder.CreateBox(
          `w_${chunkIdx}_${s}_${side}`,
          { width: 0.75, height: wallHeight, depth: segLen + 0.04 },
          this.scene
        );
        wall.position.set(wx, wallHeight * 0.5, segMidZ);
        wall.material = wallMat;
        wall.parent = root;

        // Protruding concrete top trim ledge (open-air only)
        if (!theme.hasTunnelArches) {
          const ledge = MeshBuilder.CreateBox(
            `wCap_${chunkIdx}_${s}_${side}`,
            { width: 0.96, height: 0.24, depth: segLen + 0.04 },
            this.scene
          );
          ledge.position.set(wx, 4.48, segMidZ);
          ledge.material = copingMat;
          ledge.parent = root;
        }
      }

      if (theme.hasTunnelArches) {
        // High-clearance tunnel roof slab (bottom at y=11.85m so roof-running & cameras are never blocked)
        const roof = MeshBuilder.CreateBox(
          `tRoof_${chunkIdx}_${s}`,
          { width: 12.2, height: 0.7, depth: segLen + 0.04 },
          this.scene
        );
        roof.position.set(0, 12.2, segMidZ);
        roof.material = darkSteelMat;
        roof.parent = root;

        // Upper chamfered tunnel haunches
        for (const side of [-1, 1]) {
          const haunch = MeshBuilder.CreateBox(
            `tH_${chunkIdx}_${s}_${side}`,
            { width: 1.5, height: 2.8, depth: segLen + 0.04 },
            this.scene
          );
          haunch.position.set(side * 5.25, 10.65, segMidZ);
          haunch.rotation.z = side * 0.34;
          haunch.material = steelMat;
          haunch.parent = root;
        }
      }
    }

    // Thin-instanced weathered wood sleepers across all 3 tracks
    const sleeperBase = MeshBuilder.CreateBox(
      `sl_${chunkIdx}`,
      { width: 1.78, height: 0.08, depth: 0.32 },
      this.scene
    );
    sleeperBase.material = this.mats.sleeperMat;
    sleeperBase.parent = root;
    const rows = Math.floor(len / 2.0);
    const matrices = new Float32Array(rows * 3 * 16);
    const tmpMat = new Matrix();
    const tmpPos = new Vector3();
    let ptr = 0;
    for (let l = 0; l < 3; l++) {
      for (let r = 0; r < rows; r++) {
        tmpPos.set(CONFIG.LANE_X[l], 0.035, zStart + 1.0 + r * 2.0);
        Matrix.TranslationToRef(tmpPos.x, tmpPos.y, tmpPos.z, tmpMat);
        tmpMat.copyToArray(matrices, ptr);
        ptr += 16;
      }
    }
    sleeperBase.thinInstanceSetBuffer('matrix', matrices, 16);

    // Theme-specific overhead structures & side environments
    if (theme.hasTunnelArches) {
      this._buildTunnelDetails(root, chunkIdx, zStart, theme.accentColor, darkSteelMat);
    } else {
      this._buildFluffyClouds(root, chunkIdx, zStart);
      if (theme.id === 'harbor') {
        this._buildHarborScenery(root, chunkIdx, zStart, steelMat);
      } else {
        this._buildCityScenery(root, chunkIdx, zStart, steelMat);
      }
    }

    return root;
  }

  private _buildFluffyClouds(root: TransformNode, chunkIdx: number, zStart: number): void {
    // 2 stylized multi-puff cloud clusters per open-air chunk high overhead
    for (let i = 0; i < 2; i++) {
      const side = (chunkIdx + i) % 2 === 0 ? -1 : 1;
      const cx = side * (16 + ((chunkIdx * 7 + i * 11) % 18));
      const cy = 22 + ((chunkIdx * 5 + i * 3) % 9);
      const cz = zStart + 10 + i * 20;
      const scale = 1.0 + ((chunkIdx + i) % 3) * 0.25;

      const puffs: Array<[number, number, number, number]> = [
        [0, 0, 0, 4.6],
        [-2.8, -0.6, 0.4, 3.4],
        [2.9, -0.5, -0.3, 3.6],
        [0.9, 1.3, 0.2, 3.1],
      ];
      for (let p = 0; p < puffs.length; p++) {
        const [ox, oy, oz, dia] = puffs[p];
        const puff = MeshBuilder.CreateSphere(
          `cld_${chunkIdx}_${i}_${p}`,
          { diameter: dia * scale, segments: 7 },
          this.scene
        );
        puff.position.set(cx + ox * scale, cy + oy * scale, cz + oz * scale);
        puff.scaling.set(1.25, 0.72, 0.95);
        puff.material = this.mats.cloudMat;
        puff.parent = root;
      }
    }
  }

  private _buildTunnelDetails(
    root: TransformNode,
    chunkIdx: number,
    zStart: number,
    accentHex: string,
    ribMat: ReturnType<MaterialLibrary['getToon']>
  ): void {
    const cyanGlow = this.mats.createGlow(accentHex);
    const magentaGlow = this.mats.createGlow('#f472b6');

    for (let i = 0; i < 4; i++) {
      const lz = zStart + 5 + i * 10;
      // High-clearance concrete arch rib (keeps train-roof camera completely unobstructed)
      const topRib = MeshBuilder.CreateBox(`tRibT_${chunkIdx}_${i}`, { width: 10.6, height: 0.48, depth: 0.55 }, this.scene);
      topRib.position.set(0, 11.65, lz);
      topRib.material = ribMat;
      topRib.parent = root;

      for (const side of [-1, 1]) {
        const sideRib = MeshBuilder.CreateBox(`tRibS_${chunkIdx}_${i}_${side}`, { width: 0.45, height: 11.7, depth: 0.55 }, this.scene);
        sideRib.position.set(side * 5.05, 5.85, lz);
        sideRib.material = ribMat;
        sideRib.parent = root;
      }

      // Glowing neon ceiling light bar (alternating cyan & magenta accents)
      const strip = MeshBuilder.CreateBox(`tLight_${chunkIdx}_${i}`, { width: 7.4, height: 0.16, depth: 0.34 }, this.scene);
      strip.position.set(0, 11.35, lz);
      strip.material = i % 2 === 0 ? cyanGlow : magentaGlow;
      strip.parent = root;
    }
  }

  private _buildCityScenery(
    root: TransformNode,
    chunkIdx: number,
    zStart: number,
    steelMat: ReturnType<MaterialLibrary['getToon']>
  ): void {
    const roofMat = this.mats.getToon('#475569', 0.06);
    const acMat = this.mats.getToon('#94a3b8', 0.08);
    const trunkMat = this.mats.getToon('#6b4423', 0.06);
    const leafMats = [
      this.mats.getToon('#16a34a', 0.1),
      this.mats.getToon('#22c55e', 0.1),
      this.mats.getToon('#15803d', 0.08),
    ];
    const awningMats = [
      this.mats.getToon('#dc2626', 0.12),
      this.mats.getToon('#2563eb', 0.12),
      this.mats.getToon('#f59e0b', 0.12),
    ];

    // Periodic elevated station platform & signpost on one side every 3 chunks
    const hasPlatform = chunkIdx > 0 && chunkIdx % 3 === 1;
    const platSide = chunkIdx % 2 === 0 ? 1 : -1;
    if (hasPlatform) {
      const px = platSide * 7.6;
      const pz = zStart + 20;
      const deck = MeshBuilder.CreateBox(`plat_${chunkIdx}`, { width: 3.4, height: 1.4, depth: 26 }, this.scene);
      deck.position.set(px, 0.7, pz);
      deck.material = this.mats.platformMat;
      deck.parent = root;

      // Canopy shelter roof + steel posts
      const canopy = MeshBuilder.CreateBox(`can_${chunkIdx}`, { width: 3.6, height: 0.24, depth: 18 }, this.scene);
      canopy.position.set(px, 4.9, pz);
      canopy.material = this.mats.getToon('#1d4ed8', 0.1);
      canopy.parent = root;

      for (const dz of [-7, 0, 7]) {
        const col = MeshBuilder.CreateCylinder(`pCol_${chunkIdx}_${dz}`, { diameter: 0.22, height: 3.5, tessellation: 6 }, this.scene);
        col.position.set(px + platSide * 0.4, 3.15, pz + dz);
        col.material = steelMat;
        col.parent = root;
      }

      // Station signpost
      const signPost = MeshBuilder.CreateBox(`sSign_${chunkIdx}`, { width: 0.18, height: 0.72, depth: 3.4 }, this.scene);
      signPost.position.set(px - platSide * 1.4, 4.2, pz - 8);
      signPost.material = this.mats.createGlow('#38bdf8');
      signPost.parent = root;
    }

    // Multi-story sunlit city buildings & embankment trees
    for (let i = 0; i < 3; i++) {
      const bz = zStart + 6.5 + i * 13.2;
      for (const side of [-1, 1]) {
        if (hasPlatform && side === platSide && i === 1) continue;

        const seed = chunkIdx * 7 + i * 3 + (side > 0 ? 2 : 0);
        const h = 10 + (seed % 5) * 2.8;
        const w = 5.4 + (seed % 2) * 1.1;
        const d = 9.6;
        const bx = side * (9.2 + w * 0.46);

        const bldg = MeshBuilder.CreateBox(`bldg_${chunkIdx}_${i}_${side}`, { width: w, height: h, depth: d }, this.scene);
        bldg.position.set(bx, h / 2 - 0.2, bz);
        bldg.material = this.mats.buildingMaterials[seed % this.mats.buildingMaterials.length];
        bldg.parent = root;

        // Rooftop parapet ledge
        const parapet = MeshBuilder.CreateBox(`par_${chunkIdx}_${i}_${side}`, { width: w + 0.35, height: 0.45, depth: d + 0.35 }, this.scene);
        parapet.position.set(bx, h - 0.05, bz);
        parapet.material = roofMat;
        parapet.parent = root;

        // Rooftop AC unit
        const ac = MeshBuilder.CreateBox(`ac_${chunkIdx}_${i}_${side}`, { width: 1.4, height: 0.9, depth: 1.6 }, this.scene);
        ac.position.set(bx - side * 0.8, h + 0.55, bz + (i % 2 === 0 ? -1.5 : 1.5));
        ac.material = acMat;
        ac.parent = root;

        // Colorful street-facing awning
        const awning = MeshBuilder.CreateBox(`awn_${chunkIdx}_${i}_${side}`, { width: 1.1, height: 0.24, depth: 4.8 }, this.scene);
        awning.position.set(bx - side * (w * 0.5 + 0.35), 4.8, bz);
        awning.rotation.z = side * 0.25;
        awning.material = awningMats[seed % awningMats.length];
        awning.parent = root;

        // Stylized embankment tree nestled along the wall top
        if ((chunkIdx + i + (side > 0 ? 1 : 0)) % 2 === 0) {
          const tx = side * 6.55;
          const tz = bz + 5.6;
          const trunk = MeshBuilder.CreateCylinder(
            `trk_${chunkIdx}_${i}_${side}`,
            { diameterTop: 0.22, diameterBottom: 0.36, height: 2.2, tessellation: 6 },
            this.scene
          );
          trunk.position.set(tx, 4.6, tz);
          trunk.material = trunkMat;
          trunk.parent = root;

          const crown = MeshBuilder.CreateSphere(
            `crn_${chunkIdx}_${i}_${side}`,
            { diameter: 2.35, segments: 6 },
            this.scene
          );
          crown.position.set(tx, 6.2, tz);
          crown.scaling.set(1.05, 0.9, 1.05);
          crown.material = leafMats[seed % leafMats.length];
          crown.parent = root;

          const bush = MeshBuilder.CreateSphere(
            `bsh_${chunkIdx}_${i}_${side}`,
            { diameter: 1.5, segments: 6 },
            this.scene
          );
          bush.position.set(tx + side * 0.55, 5.5, tz - 0.7);
          bush.material = leafMats[(seed + 1) % leafMats.length];
          bush.parent = root;
        }
      }
    }
  }

  private _buildHarborScenery(
    root: TransformNode,
    chunkIdx: number,
    zStart: number,
    steelMat: ReturnType<MaterialLibrary['getToon']>
  ): void {
    const craneMat = this.mats.getToon('#f59e0b', 0.12);
    const craneAccent = this.mats.getToon('#dc2626', 0.12);

    // Stacked ribbed shipping containers along both flanks
    for (let i = 0; i < 3; i++) {
      const bz = zStart + 6.5 + i * 13.0;
      for (const side of [-1, 1]) {
        const seed = chunkIdx * 5 + i * 3 + (side > 0 ? 1 : 0);
        const stackCount = 1 + (seed % 3);
        const cx = side * 8.6;
        for (let lv = 0; lv < stackCount; lv++) {
          const cont = MeshBuilder.CreateBox(
            `cnt_${chunkIdx}_${i}_${side}_${lv}`,
            { width: 3.6, height: 2.8, depth: 10.6 },
            this.scene
          );
          cont.position.set(cx, 1.4 + lv * 2.84, bz);
          cont.material = this.mats.containerMaterials[(seed + lv) % this.mats.containerMaterials.length];
          cont.parent = root;
        }
      }
    }

    // Towering harbor gantry crane spanning overhead every 2 chunks
    if (chunkIdx % 2 === 0) {
      const cz = zStart + 20;
      for (const side of [-1, 1]) {
        const leg = MeshBuilder.CreateBox(`cLeg_${chunkIdx}_${side}`, { width: 0.75, height: 15.5, depth: 0.75 }, this.scene);
        leg.position.set(side * 10.6, 7.75, cz);
        leg.material = craneMat;
        leg.parent = root;
      }
      const boom = MeshBuilder.CreateBox(`cBm_${chunkIdx}`, { width: 24.5, height: 1.05, depth: 1.1 }, this.scene);
      boom.position.set(0, 15.2, cz);
      boom.material = craneMat;
      boom.parent = root;

      const trolley = MeshBuilder.CreateBox(`cTr_${chunkIdx}`, { width: 2.2, height: 0.9, depth: 1.5 }, this.scene);
      trolley.position.set((chunkIdx % 4 === 0 ? -1 : 1) * 3.5, 14.3, cz);
      trolley.material = craneAccent;
      trolley.parent = root;

      const cab = MeshBuilder.CreateBox(`cCb_${chunkIdx}`, { width: 1.4, height: 1.2, depth: 1.4 }, this.scene);
      cab.position.set(8.6, 13.8, cz);
      cab.material = steelMat;
      cab.parent = root;
    }
  }

  private _spawnChunk(isIntroSafe: boolean): void {
    const idx = this.chunkIndex++;
    const zStart = this.nextChunkZ;
    this.nextChunkZ += CONFIG.CHUNK_LENGTH;

    const root = this._createChunkShell(idx, zStart);
    const chunk: TrackChunk = {
      index: idx,
      zStart,
      zEnd: zStart + CONFIG.CHUNK_LENGTH,
      root,
      trains: [],
      barriers: [],
      coins: [],
      powerups: [],
    };

    if (isIntroSafe) {
      // Friendly opening coins on center lane
      this._addCoinLine(chunk, 1, zStart + 20, zStart + 36, 3.0, 0.95);
    } else {
      this._populateFromPattern(chunk);
    }

    this.chunks.push(chunk);
  }

  /**
   * Proactive corridor checks so moving trains ALWAYS run smoothly on clear rails
   * without EVER clipping into static trains, ramps, barriers, or other trains!
   */
  private _hasLaneObstacleInZRange(lane: number, zMin: number, zMax: number, currentChunk?: TrackChunk): boolean {
    const checkChunk = (c: TrackChunk): boolean => {
      if (c.zEnd < zMin - 18 || c.zStart > zMax + 18) return false;
      for (const t of c.trains) {
        if (t.disabled || t.lane !== lane) continue;
        const front = t.z - t.length / 2 - (t.hasRamp ? CONFIG.RAMP_LENGTH : 0);
        const back = t.z + t.length / 2;
        if (back >= zMin && front <= zMax) return true;
      }
      for (const b of c.barriers) {
        if (b.disabled || b.type === 'pillar' || b.lane !== lane) continue;
        if (b.z >= zMin && b.z <= zMax) return true;
      }
      return false;
    };

    for (const c of this.chunks) {
      if (checkChunk(c)) return true;
    }
    if (currentChunk && checkChunk(currentChunk)) return true;

    for (const mt of this.movingTrains) {
      if (mt.disabled || mt.lane !== lane) continue;
      const front = mt.z - mt.length / 2;
      const back = mt.z + mt.length / 2;
      if (back >= zMin && front <= zMax) return true;
    }
    return false;
  }

  /** True if an active forward-moving train (+Z) in `lane` will cruise through `worldZ`. */
  private _isReservedByForwardTrain(lane: number, worldZ: number): boolean {
    for (const mt of this.movingTrains) {
      if (mt.disabled || mt.direction !== 1 || mt.lane !== lane) continue;
      // Reserve 95m of clear track ahead of the forward-moving train so it never hits anything
      if (worldZ >= mt.z - mt.length / 2 - 4 && worldZ <= mt.z + 95) {
        return true;
      }
    }
    return false;
  }

  /** True if an oncoming train (-Z) spawned at `spawnZ` has a 100% clear rail corridor ahead of it. */
  private _isCorridorClearForOncoming(lane: number, spawnZ: number, currentChunk: TrackChunk): boolean {
    // Check 95m ahead in -Z (where the oncoming train will drive while visible to the player)
    return !this._hasLaneObstacleInZRange(lane, spawnZ - 95, spawnZ + 16, currentChunk);
  }

  private _populateFromPattern(chunk: TrackChunk): void {
    const maxDiff: 1 | 2 | 3 = chunk.zStart < 250 ? 1 : chunk.zStart < 700 ? 2 : 3;
    let pattern: ChunkPattern;

    if (this.surfChainRemaining > 0 && this.surfChainPatterns.length > 0) {
      // Continue iconic multi-chunk continuous train-roof surfing wave!
      const chainPool = this.surfChainPatterns.filter((p) => p.difficulty <= Math.max(2, maxDiff));
      pattern = chainPool[this.rng.int(chainPool.length)] || this.surfChainPatterns[0];
      this.surfChainRemaining -= 1;
    } else {
      const pool = this.validPatterns.filter((p) => p.difficulty <= maxDiff);
      pattern = pool[this.rng.int(pool.length)] || this.validPatterns[0];
      if (pattern.surfRole === 'entry') {
        // Chain 1-2 additional nonstop train-surf chunks (80m-120m total)
        this.surfChainRemaining = maxDiff >= 3 ? 2 : 1 + this.rng.int(2);
      }
    }

    for (const row of pattern.rows) {
      const worldZ = chunk.zStart + row.zOffset;

      // Track how many lanes are hard-blocked (wall / non-ramp train) in this row so we NEVER create a 3-lane dead end
      let hardBlockedCount = 0;

      for (let lane = 0; lane < 3; lane++) {
        let cell = row.lanes[lane];
        if (cell === 'empty') continue;

        // If an active forward-moving train is cruising up this lane, keep the rail clear for it!
        if (cell !== 'coins' && this._isReservedByForwardTrain(lane, worldZ)) {
          this._addCoinLine(chunk, lane, worldZ - 4.0, worldZ + 4.0, 2.6, 0.95);
          continue;
        }

        // Never hard-block all 3 lanes in any row!
        const isHardBlocker =
          cell === 'wall' || cell === 'train' || cell === 'oncoming_train' || cell === 'forward_train';
        if (isHardBlocker && hardBlockedCount >= 2) {
          cell = 'low';
        }

        if (cell === 'coins') {
          this._addCoinLine(chunk, lane, worldZ - 4.5, worldZ + 4.5, 2.8, 0.95);
        } else if (cell === 'coin_arc') {
          this._addBarrier(chunk, lane, worldZ, 'jump_only');
          this._addCoinArc(chunk, lane, worldZ, 6);
        } else if (
          cell === 'low' ||
          cell === 'jump_only' ||
          cell === 'bush' ||
          cell === 'high' ||
          cell === 'wall'
        ) {
          if (cell === 'wall') hardBlockedCount += 1;
          this._addBarrier(chunk, lane, worldZ, cell);
          if (cell === 'high') {
            this._addCoinLine(chunk, lane, worldZ - 3.6, worldZ + 3.6, 2.4, 0.62);
          }
        } else if (
          cell === 'train' ||
          cell === 'ramp_train' ||
          cell === 'oncoming_train' ||
          cell === 'forward_train'
        ) {
          let isOncoming = cell === 'oncoming_train';
          let isForward = cell === 'forward_train';
          const hasRamp = cell === 'ramp_train';

          // Proactive corridor check: only spawn an oncoming train if its 95m -Z path is 100% clear!
          if (isOncoming) {
            const spawnZ = worldZ + 14;
            if (!this._isCorridorClearForOncoming(lane, spawnZ, chunk)) {
              // Corridor occupied -> cleanly convert to static train if local spot is clear, else leave open!
              isOncoming = false;
              if (this._hasLaneObstacleInZRange(lane, worldZ - 14, worldZ + 14, chunk)) {
                this._addCoinLine(chunk, lane, worldZ - 4.0, worldZ + 4.0, 2.6, 0.95);
                continue;
              }
            }
          }

          // Proactive corridor check for forward trains (+Z)
          if (isForward) {
            if (this._hasLaneObstacleInZRange(lane, worldZ - 14, worldZ + 22, chunk)) {
              isForward = false;
              if (this._hasLaneObstacleInZRange(lane, worldZ - 14, worldZ + 14, chunk)) {
                this._addCoinLine(chunk, lane, worldZ - 4.0, worldZ + 4.0, 2.6, 0.95);
                continue;
              }
            }
          }

          const direction: -1 | 0 | 1 = isOncoming ? -1 : isForward ? 1 : 0;
          const moving = direction !== 0;
          const train = this.trainFactory.create(hasRamp, moving, direction);
          train.lane = lane;
          train.x = CONFIG.LANE_X[lane];
          train.z = isOncoming ? worldZ + 14 : worldZ;
          train.speed = isOncoming
            ? 13 + Math.min(9, chunk.zStart * 0.005)
            : isForward
              ? 6.5 + Math.min(3.5, chunk.zStart * 0.0025)
              : 0;

          // Match speed with any same-lane oncoming train ahead so they never overtake/clip each other
          if (isOncoming) {
            for (const mt of this.movingTrains) {
              if (!mt.disabled && mt.direction === -1 && mt.lane === lane && mt.z < train.z) {
                train.speed = Math.min(train.speed, mt.speed);
              }
            }
          }

          train.root.position.set(train.x, 0, train.z);
          if (moving) {
            this.movingTrains.push(train);
          } else {
            chunk.trains.push(train);
          }

          if (!hasRamp) hardBlockedCount += 1;

          if (row.roofCoins?.[lane]) {
            const coinStart = worldZ - 4.8;
            const coinEnd = worldZ + 4.8;
            if (isForward) {
              // Forward-moving train owns its roof coins (chunk-independent so they never vanish!)
              const x = CONFIG.LANE_X[lane];
              for (let z = coinStart; z <= coinEnd; z += 2.2) {
                train.roofCoins.push(this.pickups.acquireCoin(x, CONFIG.TRAIN_HEIGHT + 0.95, z));
              }
            } else if (!isOncoming) {
              this._addCoinLine(chunk, lane, coinStart, coinEnd, 2.2, CONFIG.TRAIN_HEIGHT + 0.95);
            }
          }

          if (row.roofJumpArc?.[lane]) {
            this._addRoofCoinArc(chunk, lane, worldZ + CONFIG.TRAIN_LENGTH * 0.5 + 2.6, 6);
          }
        }
      }
    }

    // Spawn standalone between-track railway signal poles (x = -1.25 / +1.25)
    // ONLY in clear track gaps far away from any barrier so they NEVER cluster with hurdles!
    if (chunk.index > 0 && this.rng.next() < 0.72) {
      const poleZ = chunk.zStart + 10 + this.rng.next() * 20;
      const tooCloseToBarrier = chunk.barriers.some((b) => Math.abs(b.z - poleZ) < 6.5);
      if (!tooCloseToBarrier) {
        const poleX = this.rng.next() < 0.5 ? -1.25 : 1.25;
        const p = this.obstacleFactory.createBarrier('pillar');
        p.lane = -1;
        p.x = poleX;
        p.z = poleZ;
        p.root.position.set(p.x, 0, p.z);
        chunk.barriers.push(p);
      }
    }

    // Powerup spawning every 250–400m
    this.distSincePowerup += CONFIG.CHUNK_LENGTH;
    if (this.distSincePowerup >= this.nextPowerupDist) {
      this.distSincePowerup = 0;
      this.nextPowerupDist = 250 + this.rng.next() * 150;

      const pType = POWERUP_TYPES[this.rng.int(POWERUP_TYPES.length)];
      const lane = this.rng.int(3);
      const pz = chunk.zStart + 20;
      const hasTrainThere = chunk.trains.some(
        (t) => t.lane === lane && Math.abs(t.z - pz) < t.length * 0.65
      );
      const py = hasTrainThere ? CONFIG.TRAIN_HEIGHT + 1.15 : 1.15;
      chunk.powerups.push(this.pickups.createPowerup(pType, CONFIG.LANE_X[lane], py, pz));
    }

    // Multiplayer special pickups (Battle interference crates / Relay rescue beacons)
    if (this.spawnAttackBoxes || this.spawnRescueBeacons) {
      this.distSinceSpecial += CONFIG.CHUNK_LENGTH;
      if (this.distSinceSpecial >= this.nextSpecialDist) {
        this.distSinceSpecial = 0;
        this.nextSpecialDist = this.spawnRescueBeacons ? 75 : 115;
        const lane = this.rng.int(3);
        const pz = chunk.zStart + 22;
        const hasTrainThere = chunk.trains.some(
          (t) => t.lane === lane && Math.abs(t.z - pz) < t.length * 0.65
        );
        const py = hasTrainThere ? CONFIG.TRAIN_HEIGHT + 1.15 : 1.15;
        const specialType: PowerupPickupType = this.spawnRescueBeacons ? 'rescue_beacon' : 'attack_box';
        chunk.powerups.push(this.pickups.createPowerup(specialType, CONFIG.LANE_X[lane], py, pz));
      }
    }
  }

  /** Battle Mode: inject an opponent-sent low barrier 40m ahead with a red ground warning strip. */
  spawnAttackBarrier(targetZ: number, lane: number): void {
    const safeLane = Math.max(0, Math.min(2, lane));
    const chunk = this.chunks.find((c) => targetZ >= c.zStart && targetZ <= c.zEnd) ?? this.chunks[this.chunks.length - 1];
    if (!chunk) return;

    const b = this.obstacleFactory.createBarrier('low');
    b.lane = safeLane;
    b.x = CONFIG.LANE_X[safeLane];
    b.z = targetZ;
    b.root.position.set(b.x, 0, b.z);

    // Glowing red ground warning strip extending 10m in front of the dropped barrier
    const warn = MeshBuilder.CreateBox(
      `atkWarn_${Math.floor(targetZ)}_${safeLane}`,
      { width: 2.0, height: 0.06, depth: 10.0 },
      this.scene
    );
    warn.position.set(0, 0.05, -5.2);
    warn.material = this.mats.createGlow('#ef4444', 0.65);
    warn.parent = b.root;

    chunk.barriers.push(b);
  }

  private _addBarrier(chunk: TrackChunk, lane: number, z: number, type: BarrierType): void {
    const b = this.obstacleFactory.createBarrier(type);
    b.lane = lane;
    b.x = CONFIG.LANE_X[lane];
    b.z = z;
    b.root.position.set(b.x, 0, b.z);
    chunk.barriers.push(b);
  }

  private _addCoinLine(
    chunk: TrackChunk,
    lane: number,
    zFrom: number,
    zTo: number,
    step: number,
    y: number
  ): CoinEntity[] {
    const x = CONFIG.LANE_X[lane];
    const list: CoinEntity[] = [];
    for (let z = zFrom; z <= zTo; z += step) {
      const c = this.pickups.acquireCoin(x, y, z);
      chunk.coins.push(c);
      list.push(c);
    }
    return list;
  }

  private _addCoinArc(chunk: TrackChunk, lane: number, zCenter: number, count: number): void {
    const x = CONFIG.LANE_X[lane];
    const span = 9.6;
    const arcCount = Math.max(count, 6);
    for (let i = 0; i < arcCount; i++) {
      const t = i / (arcCount - 1);
      const z = zCenter - span / 2 + t * span;
      const y = 0.95 + Math.sin(t * Math.PI) * 2.05;
      chunk.coins.push(this.pickups.acquireCoin(x, y, z));
    }
  }

  private _addRoofCoinArc(chunk: TrackChunk, lane: number, zCenter: number, count: number): void {
    const x = CONFIG.LANE_X[lane];
    const span = 10.8;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const z = zCenter - span / 2 + t * span;
      const y = CONFIG.TRAIN_HEIGHT + 0.9 + Math.sin(t * Math.PI) * 2.25;
      chunk.coins.push(this.pickups.acquireCoin(x, y, z));
    }
  }

  update(dt: number, playerZ: number, onOncomingWarn?: () => void): void {
    this.coinSpin += dt * 3.8;

    // Recycle chunks behind player
    while (this.chunks.length > 0 && this.chunks[0].zEnd < playerZ - CONFIG.BEHIND_DISTANCE) {
      const old = this.chunks.shift()!;
      this._disposeChunk(old);
    }

    // Spawn ahead up to LOOKAHEAD_DISTANCE
    while (this.nextChunkZ < playerZ + CONFIG.LOOKAHEAD_DISTANCE) {
      this._spawnChunk(false);
    }

    // Update chunk-independent moving trains smoothly (proactive corridor planning prevents clipping;
    // chunk-independent lifecycle ensures they NEVER disappear mid-run!)
    for (let i = this.movingTrains.length - 1; i >= 0; i--) {
      const t = this.movingTrains[i];
      if (!t.disabled && t.moving) {
        const distAhead = t.z - playerZ;
        if (t.direction === -1 && distAhead < CONFIG.ONCOMING_WARN_DISTANCE && distAhead > 0 && !t.warned) {
          t.warned = true;
          onOncomingWarn?.();
        }

        if (t.direction === -1 && distAhead < 145) {
          t.z -= t.speed * dt;
          t.root.position.z = t.z;
        } else if (t.direction === 1 && distAhead < 75) {
          const dz = t.speed * dt;
          t.z += dz;
          t.root.position.z = t.z;

          if (t.roofCoins.length > 0) {
            for (const rc of t.roofCoins) {
              if (!rc.collected) {
                rc.z += dz;
                rc.mesh.position.z = rc.z;
                rc.mesh.rotation.y = this.coinSpin;
              }
            }
          }
        }
      }

      // Recycle ONLY once completely behind the camera (or far past lookahead)
      if (
        t.z + t.length / 2 < playerZ - CONFIG.BEHIND_DISTANCE ||
        t.z - t.length / 2 > playerZ + CONFIG.LOOKAHEAD_DISTANCE + 100
      ) {
        this._disposeMovingTrain(i);
      }
    }

    for (const chunk of this.chunks) {
      for (const c of chunk.coins) {
        if (!c.collected) {
          c.mesh.rotation.y = this.coinSpin;
        }
      }

      for (const p of chunk.powerups) {
        if (!p.collected) {
          p.root.rotation.y = this.coinSpin * 0.85;
          p.root.position.y = p.y + Math.sin(this.coinSpin + p.z) * 0.16;
        }
      }
    }

    // Update aerial jetpack coins
    for (let i = this.aerialCoins.length - 1; i >= 0; i--) {
      const ac = this.aerialCoins[i];
      if (!ac.collected) {
        ac.mesh.rotation.y = this.coinSpin;
      }
      if (ac.z < playerZ - 12) {
        this.pickups.releaseCoin(ac);
        this.aerialCoins.splice(i, 1);
      }
    }
  }

  getGroundHeight(x: number, z: number, currentY: number): number {
    let maxGround = 0;
    const onRoofBand = currentY >= CONFIG.TRAIN_HEIGHT - 0.72;

    // Collect nearby active trains to detect both front-to-back coupled cars
    // and side-by-side adjacent train roofs (preventing falling into the gap).
    const nearbyTrains: TrainEntity[] = [];

    const visitTrain = (t: TrainEntity): void => {
      if (t.disabled) return;
      if (Math.abs(t.z - z) > t.length + 10) return;

      const frontZ = t.z - t.length / 2;
      const backZ = t.z + t.length / 2;

      if (Math.abs(x - t.x) <= 1.12) {
        if (t.hasRamp && z >= frontZ - CONFIG.RAMP_LENGTH && z <= frontZ) {
          const frac = Math.max(0, Math.min(1, (z - (frontZ - CONFIG.RAMP_LENGTH)) / CONFIG.RAMP_LENGTH));
          const rampY = frac * CONFIG.TRAIN_HEIGHT;
          if (currentY >= rampY - 0.65) {
            maxGround = Math.max(maxGround, rampY);
          }
        }

        if (z >= frontZ - 0.7 && z <= backZ + 0.7 && onRoofBand) {
          maxGround = Math.max(maxGround, CONFIG.TRAIN_HEIGHT);
        }
      }

      if (onRoofBand && Math.abs(x - t.x) <= 2.65 && z >= frontZ - 6.5 && z <= backZ + 6.5) {
        nearbyTrains.push(t);
      }
    };

    for (const mt of this.movingTrains) {
      visitTrain(mt);
    }
    for (const chunk of this.chunks) {
      for (const t of chunk.trains) {
        visitTrain(t);
      }
    }

    if (onRoofBand && maxGround < CONFIG.TRAIN_HEIGHT && nearbyTrains.length >= 2) {
      // 1) Front-to-back bridge: never fall into the coupler gap between two adjacent cars in the same lane
      for (let i = 0; i < nearbyTrains.length; i++) {
        const a = nearbyTrains[i];
        if (Math.abs(x - a.x) > 1.15) continue;
        const aBack = a.z + a.length / 2;
        if (z < aBack - 0.5) continue;

        for (let j = 0; j < nearbyTrains.length; j++) {
          if (i === j) continue;
          const b = nearbyTrains[j];
          if (Math.abs(a.x - b.x) > 0.3) continue;
          const bFront = b.z - b.length / 2;
          const gap = bFront - aBack;
          // Auto-bridge only tightly coupled cars (<=2.2m gap); wider 5.5-7.5m surf gaps require jumping!
          if (gap >= -0.5 && gap <= 2.2 && z <= bFront + 0.5) {
            return CONFIG.TRAIN_HEIGHT;
          }
        }
      }

      // 2) Side-by-side bridge: never fall into the narrow seam when switching between two adjacent lane train roofs
      let leftX = -Infinity;
      let rightX = Infinity;
      for (const t of nearbyTrains) {
        const frontZ = t.z - t.length / 2 - 0.5;
        const backZ = t.z + t.length / 2 + 0.5;
        if (z < frontZ || z > backZ) continue;
        if (t.x < x && x - t.x <= 1.45) leftX = Math.max(leftX, t.x);
        if (t.x > x && t.x - x <= 1.45) rightX = Math.min(rightX, t.x);
      }
      if (rightX - leftX <= 2.7) {
        return CONFIG.TRAIN_HEIGHT;
      }
    }

    return maxGround;
  }

  /** Returns info about train roof(s) directly under or beside the player for surf & achievement detection. */
  getRoofContext(x: number, z: number, y: number): { onRoof: boolean; onMovingTrain: boolean; hasTwinRoof: boolean } {
    if (y < CONFIG.TRAIN_HEIGHT - 0.55) {
      return { onRoof: false, onMovingTrain: false, hasTwinRoof: false };
    }
    let onRoof = false;
    let onMovingTrain = false;
    const activeLanes = new Set<number>();

    const checkRoofTrain = (t: TrainEntity): void => {
      if (t.disabled) return;
      const frontZ = t.z - t.length / 2 - 0.4;
      const backZ = t.z + t.length / 2 + 0.4;
      if (z < frontZ || z > backZ) return;
      activeLanes.add(t.lane);
      if (Math.abs(x - t.x) <= 1.25) {
        onRoof = true;
        if (t.moving) onMovingTrain = true;
      }
    };

    for (const mt of this.movingTrains) {
      checkRoofTrain(mt);
    }
    for (const chunk of this.chunks) {
      for (const t of chunk.trains) {
        checkRoofTrain(t);
      }
    }

    const hasTwinRoof =
      (activeLanes.has(0) && activeLanes.has(1)) ||
      (activeLanes.has(1) && activeLanes.has(2));
    return { onRoof, onMovingTrain, hasTwinRoof };
  }
}

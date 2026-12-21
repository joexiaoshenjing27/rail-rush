import type { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { CONFIG } from '../core/Config';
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
  public aerialCoins: CoinEntity[] = [];

  private nextChunkZ = 0;
  private chunkIndex = 0;
  private distSincePowerup = 0;
  private nextPowerupDist = 280;
  private coinSpin = 0;
  private validPatterns: ChunkPattern[];

  constructor(scene: Scene, mats: MaterialLibrary, shadowGen: ShadowGenerator | null) {
    this.scene = scene;
    this.mats = mats;
    this.trainFactory = new TrainFactory(scene, mats, shadowGen);
    this.obstacleFactory = new ObstacleFactory(scene, mats);
    this.pickups = new PickupFactory(scene, mats);
    this.validPatterns = CHUNK_PATTERNS.filter(validatePattern);
    this.reset();
  }

  reset(): void {
    for (const chunk of this.chunks) {
      this._disposeChunk(chunk);
    }
    this.chunks = [];
    this._clearAerialCoins();

    this.nextChunkZ = -12; // Start slightly behind player at z=0
    this.chunkIndex = 0;
    this.distSincePowerup = 0;
    this.nextPowerupDist = 260;

    while (this.nextChunkZ < CONFIG.LOOKAHEAD_DISTANCE) {
      this._spawnChunk(this.chunkIndex === 0);
    }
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
    for (const p of chunk.powerups) {
      p.root.dispose(false, true);
    }
    for (const t of chunk.trains) {
      t.root.dispose(false, true);
    }
    for (const b of chunk.barriers) {
      b.root.dispose(false, true);
    }
    chunk.root.dispose(false, true);
  }

  spawnJetpackCoins(playerZ: number, durationSec: number, speed: number): void {
    this._clearAerialCoins();
    const totalDist = Math.max(70, speed * durationSec * 0.85);
    const step = 3.2;
    const count = Math.floor(totalDist / step);
    let lane = 1;
    for (let i = 0; i < count; i++) {
      if (i > 0 && i % 8 === 0) {
        lane = (lane + 1 + Math.floor(Math.random() * 2)) % 3;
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
    const midZ = zStart + len / 2;

    const themeIdx = Math.floor(Math.max(0, zStart) / CONFIG.THEME_SWITCH_DISTANCE) % THEMES.length;
    const theme = THEMES[themeIdx];

    // Roadbed
    const ground = MeshBuilder.CreateBox(`gnd_${chunkIdx}`, { width: 11.2, height: 0.4, depth: len }, this.scene);
    ground.position.set(0, -0.2, midZ);
    ground.material = this.mats.getToon('#64748b', 0.08);
    ground.receiveShadows = true;
    ground.parent = root;

    // Rails
    const railMat = this.mats.getToon('#94a3b8', 0.14);
    for (let l = 0; l < 3; l++) {
      const lx = CONFIG.LANE_X[l];
      const rL = MeshBuilder.CreateBox(`rL_${chunkIdx}_${l}`, { width: 0.12, height: 0.12, depth: len }, this.scene);
      rL.position.set(lx - 0.58, 0.06, midZ);
      rL.material = railMat;
      rL.parent = root;

      const rR = MeshBuilder.CreateBox(`rR_${chunkIdx}_${l}`, { width: 0.12, height: 0.12, depth: len }, this.scene);
      rR.position.set(lx + 0.58, 0.06, midZ);
      rR.material = railMat;
      rR.parent = root;
    }

    // Thin-instanced sleepers across all 3 tracks
    const sleeperBase = MeshBuilder.CreateBox(`sl_${chunkIdx}`, { width: 1.75, height: 0.08, depth: 0.34 }, this.scene);
    sleeperBase.material = this.mats.getToon('#5c4033', 0.08);
    sleeperBase.parent = root;
    const rows = Math.floor(len / 2.5);
    const matrices = new Float32Array(rows * 3 * 16);
    const tmpMat = new Matrix();
    const tmpPos = new Vector3();
    let ptr = 0;
    for (let l = 0; l < 3; l++) {
      for (let r = 0; r < rows; r++) {
        tmpPos.set(CONFIG.LANE_X[l], 0.03, zStart + 1.2 + r * 2.5);
        Matrix.TranslationToRef(tmpPos.x, tmpPos.y, tmpPos.z, tmpMat);
        tmpMat.copyToArray(matrices, ptr);
        ptr += 16;
      }
    }
    sleeperBase.thinInstanceSetBuffer('matrix', matrices, 16);

    // Side graffiti walls
    const wallMat = this.mats.wallMaterials[chunkIdx % this.mats.wallMaterials.length];
    const wallL = MeshBuilder.CreateBox(`wL_${chunkIdx}`, { width: 0.8, height: 4.5, depth: len }, this.scene);
    wallL.position.set(-5.4, 2.25, midZ);
    wallL.material = wallMat;
    wallL.parent = root;

    const wallR = MeshBuilder.CreateBox(`wR_${chunkIdx}`, { width: 0.8, height: 4.5, depth: len }, this.scene);
    wallR.position.set(5.4, 2.25, midZ);
    wallR.material = wallMat;
    wallR.parent = root;

    // Overhead gantries / Tunnel arches
    const darkMat = this.mats.getToon('#1e293b', 0.1);
    if (theme.hasTunnelArches) {
      const roof = MeshBuilder.CreateBox(`tRoof_${chunkIdx}`, { width: 11.8, height: 0.8, depth: len }, this.scene);
      roof.position.set(0, 6.8, midZ);
      roof.material = darkMat;
      roof.parent = root;

      const stripMat = this.mats.createGlow(theme.accentColor);
      for (const lz of [zStart + 10, zStart + 30]) {
        const strip = MeshBuilder.CreateBox(`tLight_${chunkIdx}_${lz}`, { width: 8.2, height: 0.2, depth: 0.4 }, this.scene);
        strip.position.set(0, 6.3, lz);
        strip.material = stripMat;
        strip.parent = root;
      }
    } else {
      for (const lz of [zStart + 12, zStart + 32]) {
        const pL = MeshBuilder.CreateCylinder(`pL_${chunkIdx}_${lz}`, { diameter: 0.24, height: 7.4, tessellation: 6 }, this.scene);
        pL.position.set(-4.9, 3.7, lz);
        pL.material = darkMat;
        pL.parent = root;

        const pR = MeshBuilder.CreateCylinder(`pR_${chunkIdx}_${lz}`, { diameter: 0.24, height: 7.4, tessellation: 6 }, this.scene);
        pR.position.set(4.9, 3.7, lz);
        pR.material = darkMat;
        pR.parent = root;

        const cross = MeshBuilder.CreateBox(`pC_${chunkIdx}_${lz}`, { width: 10.0, height: 0.2, depth: 0.2 }, this.scene);
        cross.position.set(0, 7.3, lz);
        cross.material = darkMat;
        cross.parent = root;
      }

      // Theme side architecture (city towers or stacked harbor containers)
      for (let i = 0; i < 3; i++) {
        const bz = zStart + 7 + i * 13;
        for (const side of [-1, 1]) {
          const isHarbor = theme.id === 'harbor';
          const h = isHarbor
            ? 3.2 + ((chunkIdx + i) % 3) * 2.6
            : 8 + ((chunkIdx * 5 + i * 3 + (side > 0 ? 2 : 0)) % 10);
          const w = isHarbor ? 4.2 : 5.2;
          const d = isHarbor ? 10.5 : 10.0;
          const colorHex = theme.buildingColors[(chunkIdx + i + (side > 0 ? 1 : 0)) % theme.buildingColors.length];
          const bldg = MeshBuilder.CreateBox(`bldg_${chunkIdx}_${i}_${side}`, { width: w, height: h, depth: d }, this.scene);
          bldg.position.set(side * (8.6 + w * 0.45), h / 2 - 0.2, bz);
          bldg.material = this.mats.getToon(colorHex, 0.1);
          bldg.parent = root;
        }
      }
    }

    return root;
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

  private _populateFromPattern(chunk: TrackChunk): void {
    const maxDiff: 1 | 2 | 3 = chunk.zStart < 250 ? 1 : chunk.zStart < 700 ? 2 : 3;
    const pool = this.validPatterns.filter((p) => p.difficulty <= maxDiff);
    const pattern = pool[Math.floor(Math.random() * pool.length)] || this.validPatterns[0];

    for (const row of pattern.rows) {
      const worldZ = chunk.zStart + row.zOffset;

      for (let lane = 0; lane < 3; lane++) {
        const cell = row.lanes[lane];
        if (cell === 'empty') continue;

        if (cell === 'coins') {
          this._addCoinLine(chunk, lane, worldZ - 4.5, worldZ + 4.5, 2.8, 0.95);
        } else if (cell === 'coin_arc') {
          this._addBarrier(chunk, lane, worldZ, 'low');
          this._addCoinArc(chunk, lane, worldZ, 5);
        } else if (cell === 'low' || cell === 'high' || cell === 'wall') {
          this._addBarrier(chunk, lane, worldZ, cell);
        } else if (cell === 'train' || cell === 'ramp_train' || cell === 'oncoming_train') {
          const hasRamp = cell === 'ramp_train';
          const moving = cell === 'oncoming_train';
          const train = this.trainFactory.create(hasRamp, moving);
          train.lane = lane;
          train.x = CONFIG.LANE_X[lane];
          train.z = moving ? worldZ + 14 : worldZ;
          train.speed = moving ? 12 + Math.min(10, chunk.zStart * 0.006) : 0;
          train.root.position.set(train.x, 0, train.z);
          chunk.trains.push(train);

          if (row.roofCoins?.[lane]) {
            this._addCoinLine(
              chunk,
              lane,
              worldZ - 4.5,
              worldZ + 4.5,
              2.5,
              CONFIG.TRAIN_HEIGHT + 0.95
            );
          }
        }
      }
    }

    // Powerup spawning every 250–400m
    this.distSincePowerup += CONFIG.CHUNK_LENGTH;
    if (this.distSincePowerup >= this.nextPowerupDist) {
      this.distSincePowerup = 0;
      this.nextPowerupDist = 250 + Math.random() * 150;

      const pType = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
      const lane = Math.floor(Math.random() * 3);
      const pz = chunk.zStart + 20;
      const hasTrainThere = chunk.trains.some(
        (t) => t.lane === lane && Math.abs(t.z - pz) < t.length * 0.65
      );
      const py = hasTrainThere ? CONFIG.TRAIN_HEIGHT + 1.15 : 1.15;
      chunk.powerups.push(this.pickups.createPowerup(pType, CONFIG.LANE_X[lane], py, pz));
    }
  }

  private _addBarrier(chunk: TrackChunk, lane: number, z: number, type: BarrierType): void {
    const b = this.obstacleFactory.createBarrier(type);
    b.lane = lane;
    b.x = CONFIG.LANE_X[lane];
    b.z = z;
    b.root.position.set(b.x, 0, b.z);
    chunk.barriers.push(b);
  }

  private _addCoinLine(chunk: TrackChunk, lane: number, zFrom: number, zTo: number, step: number, y: number): void {
    const x = CONFIG.LANE_X[lane];
    for (let z = zFrom; z <= zTo; z += step) {
      chunk.coins.push(this.pickups.acquireCoin(x, y, z));
    }
  }

  private _addCoinArc(chunk: TrackChunk, lane: number, zCenter: number, count: number): void {
    const x = CONFIG.LANE_X[lane];
    const span = 8.0;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const z = zCenter - span / 2 + t * span;
      const y = 0.95 + Math.sin(t * Math.PI) * 1.75;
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

    // Update moving trains, coins, powerups
    for (const chunk of this.chunks) {
      for (const t of chunk.trains) {
        if (t.moving && !t.disabled) {
          const distAhead = t.z - playerZ;
          if (distAhead < CONFIG.ONCOMING_WARN_DISTANCE && distAhead > 0 && !t.warned) {
            t.warned = true;
            onOncomingWarn?.();
          }
          if (distAhead < 145 && distAhead > -20) {
            t.z -= t.speed * dt;
            t.root.position.z = t.z;
          }
        }
      }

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

    for (const chunk of this.chunks) {
      if (z < chunk.zStart - 18 || z > chunk.zEnd + 18) continue;
      for (const t of chunk.trains) {
        if (t.disabled) continue;
        if (Math.abs(x - t.x) > 1.12) continue;

        const frontZ = t.z - t.length / 2;
        const backZ = t.z + t.length / 2;

        // Ramp zone (-Z approach side of train)
        if (t.hasRamp && z >= frontZ - CONFIG.RAMP_LENGTH && z <= frontZ) {
          const frac = Math.max(0, Math.min(1, (z - (frontZ - CONFIG.RAMP_LENGTH)) / CONFIG.RAMP_LENGTH));
          const rampY = frac * CONFIG.TRAIN_HEIGHT;
          if (currentY >= rampY - 0.65) {
            maxGround = Math.max(maxGround, rampY);
          }
        }

        // Train roof
        if (z >= frontZ - 0.25 && z <= backZ + 0.25) {
          if (currentY >= CONFIG.TRAIN_HEIGHT - 0.6) {
            maxGround = Math.max(maxGround, CONFIG.TRAIN_HEIGHT);
          }
        }
      }
    }

    return maxGround;
  }
}

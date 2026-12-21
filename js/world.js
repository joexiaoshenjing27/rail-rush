import * as THREE from 'three';
import {
  SharedAssets,
  toonMat,
  createTrainModel,
  createBarrierModel,
  createCoinModel,
  createPowerupModel,
} from './models.js';
import { LANE_X, TRAIN_HEIGHT } from './player.js';

const SEGMENT_LENGTH = 60;
const VISIBLE_SEGMENTS = 5;
const TRAIN_LENGTH = 14;
const RAMP_LENGTH = 5;

const POWERUP_TYPES = ['magnet', 'jetpack', 'sneakers', 'multiplier', 'mystery', 'hoverboard', 'key'];

export class TrackWorld {
  constructor(scene) {
    this.scene = scene;
    this.segments = [];
    this.aerialCoins = [];
    this.nextSegmentZ = 0;
    this.segmentIndex = 0;
    this.distanceSincePowerup = 0;
    this.coinSpin = 0;

    // Shared track base geometries
    this._initBaseGeos();
    this.reset();
  }

  _initBaseGeos() {
    this.groundGeo = new THREE.BoxGeometry(10.8, 0.4, SEGMENT_LENGTH);
    this.railGeo = new THREE.BoxGeometry(0.12, 0.12, SEGMENT_LENGTH);
    this.sleeperGeo = new THREE.BoxGeometry(1.7, 0.08, 0.32);
    this.wallGeo = new THREE.BoxGeometry(0.8, 4.4, SEGMENT_LENGTH);
    this.poleGeo = new THREE.CylinderGeometry(0.12, 0.14, 7.2, 6);
    this.crossBarGeo = new THREE.BoxGeometry(9.6, 0.18, 0.18);
    this.tunnelRoofGeo = new THREE.BoxGeometry(11.6, 0.7, 18);
    this.tunnelSideGeo = new THREE.BoxGeometry(0.9, 6.2, 18);
    this.buildingMats = [
      toonMat(0x3b82f6),
      toonMat(0x6366f1),
      toonMat(0xf59e0b),
      toonMat(0x14b8a6),
      toonMat(0xec4899),
      toonMat(0x64748b),
    ];
  }

  reset() {
    for (const seg of this.segments) {
      this.scene.remove(seg.group);
    }
    this.segments = [];
    this._clearAerialCoins();

    this.nextSegmentZ = 15; // Start slightly behind player (z = 0)
    this.segmentIndex = 0;
    this.distanceSincePowerup = 0;

    for (let i = 0; i < VISIBLE_SEGMENTS; i++) {
      this._spawnNextSegment(i === 0);
    }
  }

  _clearAerialCoins() {
    for (const c of this.aerialCoins) {
      this.scene.remove(c.mesh);
    }
    this.aerialCoins = [];
  }

  spawnJetpackCoins(playerZ, durationSec, speed) {
    this._clearAerialCoins();
    const totalDist = Math.max(60, speed * durationSec * 0.85);
    const count = Math.floor(totalDist / 3.2);
    let lane = 1;
    for (let i = 0; i < count; i++) {
      if (i > 0 && i % 8 === 0) {
        lane = Math.floor(Math.random() * 3);
      }
      const mesh = createCoinModel();
      const x = LANE_X[lane];
      const y = 9.0;
      const z = playerZ - 12 - i * 3.2;
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.aerialCoins.push({ mesh, x, y, z, collected: false });
    }
  }

  clearObstaclesAhead(playerZ, range = 42) {
    const minZ = playerZ - range;
    const maxZ = playerZ + 6;
    for (const seg of this.segments) {
      for (const t of seg.trains) {
        const tz = seg.zStart + t.localZ;
        if (tz >= minZ && tz <= maxZ) {
          t.disabled = true;
          t.mesh.visible = false;
        }
      }
      for (const b of seg.barriers) {
        const bz = seg.zStart + b.localZ;
        if (bz >= minZ && bz <= maxZ) {
          b.disabled = true;
          b.mesh.visible = false;
        }
      }
    }
  }

  _createSegmentShell(segIdx) {
    const group = new THREE.Group();

    // Roadbed
    const ground = new THREE.Mesh(this.groundGeo, SharedAssets.gravelMat);
    ground.position.set(0, -0.2, -SEGMENT_LENGTH / 2);
    ground.receiveShadow = true;
    group.add(ground);

    // 3 tracks: rails + sleepers
    for (const lx of LANE_X) {
      const r1 = new THREE.Mesh(this.railGeo, SharedAssets.railMat);
      r1.position.set(lx - 0.58, 0.06, -SEGMENT_LENGTH / 2);
      const r2 = new THREE.Mesh(this.railGeo, SharedAssets.railMat);
      r2.position.set(lx + 0.58, 0.06, -SEGMENT_LENGTH / 2);
      group.add(r1, r2);

      for (let z = -1.5; z > -SEGMENT_LENGTH; z -= 2.5) {
        const sl = new THREE.Mesh(this.sleeperGeo, SharedAssets.sleeperMat);
        sl.position.set(lx, 0.03, z);
        group.add(sl);
      }
    }

    // Side graffiti walls
    const wallTex = SharedAssets.wallTextures[segIdx % SharedAssets.wallTextures.length];
    const wallMat = new THREE.MeshToonMaterial({ map: wallTex });
    const leftWall = new THREE.Mesh(this.wallGeo, wallMat);
    leftWall.position.set(-5.2, 2.2, -SEGMENT_LENGTH / 2);
    const rightWall = new THREE.Mesh(this.wallGeo, wallMat);
    rightWall.position.set(5.2, 2.2, -SEGMENT_LENGTH / 2);
    group.add(leftWall, rightWall);

    // Overhead power poles (2 per segment)
    for (const pz of [-15, -45]) {
      const pL = new THREE.Mesh(this.poleGeo, SharedAssets.darkMat);
      pL.position.set(-4.7, 3.6, pz);
      const pR = new THREE.Mesh(this.poleGeo, SharedAssets.darkMat);
      pR.position.set(4.7, 3.6, pz);
      const bar = new THREE.Mesh(this.crossBarGeo, SharedAssets.darkMat);
      bar.position.set(0, 7.1, pz);
      group.add(pL, pR, bar);
    }

    // Background cartoon city buildings outside walls
    for (let i = 0; i < 4; i++) {
      const bz = -8 - i * 15;
      for (const side of [-1, 1]) {
        const h = 7 + ((segIdx * 7 + i * 3 + (side > 0 ? 2 : 0)) % 9);
        const w = 4.5 + (i % 2) * 1.5;
        const bMat = this.buildingMats[(segIdx + i + (side > 0 ? 1 : 0)) % this.buildingMats.length];
        const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, 10), bMat);
        bldg.position.set(side * (8.6 + w * 0.45), h / 2 - 0.2, bz);
        group.add(bldg);
      }
    }

    // Occasional tunnel archway every 5 segments
    if (segIdx > 1 && segIdx % 5 === 0) {
      const tunnelMat = toonMat(0x1e293b);
      const roof = new THREE.Mesh(this.tunnelRoofGeo, tunnelMat);
      roof.position.set(0, 6.2, -30);
      const sL = new THREE.Mesh(this.tunnelSideGeo, tunnelMat);
      sL.position.set(-5.3, 3.1, -30);
      const sR = new THREE.Mesh(this.tunnelSideGeo, tunnelMat);
      sR.position.set(5.3, 3.1, -30);
      group.add(roof, sL, sR);
    }

    return group;
  }

  _spawnNextSegment(isSafeStart = false) {
    const segIdx = this.segmentIndex++;
    const zStart = this.nextSegmentZ;
    this.nextSegmentZ -= SEGMENT_LENGTH;

    const group = this._createSegmentShell(segIdx);
    group.position.z = zStart;
    this.scene.add(group);

    const seg = {
      index: segIdx,
      zStart,
      zEnd: zStart - SEGMENT_LENGTH,
      group,
      trains: [],
      barriers: [],
      coins: [],
      powerups: [],
    };

    if (isSafeStart) {
      // Safe intro lane with welcoming coins
      this._addCoinLine(seg, 1, -18, -42, 3.0, 0.9);
    } else {
      this._populateSegment(seg);
    }

    this.segments.push(seg);
  }

  _populateSegment(seg) {
    // Difficulty scales 0 -> 1 over first ~20 segments (1200m)
    const difficulty = Math.min(1, seg.index / 20);
    // Split each 60m segment into 3 rows of 20m (-10, -30, -50)
    const rowCenters = [-10, -30, -50];

    for (let r = 0; r < rowCenters.length; r++) {
      const zCenter = rowCenters[r];
      const patternRoll = Math.random();

      // Always guarantee at least 1 passable lane (open, low/high barrier, or ramp train)
      const openLane = Math.floor(Math.random() * 3);
      const otherLanes = [0, 1, 2].filter((l) => l !== openLane);

      if (patternRoll < 0.42) {
        // Pattern A: 1-2 stationary trains, one may have climbable ramp
        const trainCount = Math.random() < 0.45 + difficulty * 0.35 ? 2 : 1;
        for (let i = 0; i < trainCount; i++) {
          const lane = otherLanes[i];
          const hasRamp = i === 0 && Math.random() < 0.55;
          this._addTrain(seg, lane, zCenter, { hasRamp, moving: false });
          if (hasRamp) {
            // Rewarding roof coins!
            this._addCoinLine(seg, lane, zCenter + 4, zCenter - 6, 2.5, TRAIN_HEIGHT + 0.9);
          }
        }
        // Coins on open lane
        if (Math.random() < 0.65) {
          this._addCoinLine(seg, openLane, zCenter + 6, zCenter - 6, 3.0, 0.9);
        }
      } else if (patternRoll < 0.72) {
        // Pattern B: Staggered barriers (low / high / wall) with guaranteed passable lane
        for (let lane = 0; lane < 3; lane++) {
          if (lane === openLane) {
            if (Math.random() < 0.55) {
              // Either open coins or jumpable low barrier with coin arc
              if (Math.random() < 0.5) {
                this._addBarrier(seg, lane, zCenter, 'low');
                this._addCoinArc(seg, lane, zCenter, 5);
              } else {
                this._addCoinLine(seg, lane, zCenter + 6, zCenter - 6, 3.0, 0.9);
              }
            }
          } else {
            const bType =
              Math.random() < 0.35 ? 'wall' : Math.random() < 0.5 ? 'low' : 'high';
            this._addBarrier(seg, lane, zCenter, bType);
          }
        }
      } else {
        // Pattern C: Oncoming moving train in 1 lane + barrier/train in another, openLane clear
        const movingLane = otherLanes[0];
        this._addTrain(seg, movingLane, zCenter - 12, {
          hasRamp: false,
          moving: true,
          speed: 10 + difficulty * 8,
        });
        if (Math.random() < 0.5 + difficulty * 0.3) {
          this._addBarrier(seg, otherLanes[1], zCenter, Math.random() < 0.5 ? 'high' : 'low');
        }
        this._addCoinLine(seg, openLane, zCenter + 6, zCenter - 6, 3.0, 0.9);
      }
    }

    // Powerup spawn approximately every ~300m (5 segments)
    this.distanceSincePowerup += SEGMENT_LENGTH;
    if (this.distanceSincePowerup >= 240 && (Math.random() < 0.55 || this.distanceSincePowerup >= 360)) {
      this.distanceSincePowerup = 0;
      const pType = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
      const lane = Math.floor(Math.random() * 3);
      const localZ = -20;
      // Place slightly above roof if a train overlaps, else ground height
      const hasTrainThere = seg.trains.some(
        (t) => t.lane === lane && Math.abs(t.localZ - localZ) < TRAIN_LENGTH * 0.65
      );
      const y = hasTrainThere ? TRAIN_HEIGHT + 1.1 : 1.1;
      this._addPowerup(seg, lane, localZ, y, pType);
    }
  }

  _addTrain(seg, lane, localZ, opts) {
    const colorIndex = Math.floor(Math.random() * SharedAssets.trainTextures.length);
    const mesh = createTrainModel({
      colorIndex,
      length: TRAIN_LENGTH,
      hasRamp: opts.hasRamp,
      moving: opts.moving,
    });
    mesh.position.set(LANE_X[lane], 0, localZ);
    seg.group.add(mesh);

    seg.trains.push({
      lane,
      x: LANE_X[lane],
      localZ,
      length: TRAIN_LENGTH,
      hasRamp: Boolean(opts.hasRamp),
      moving: Boolean(opts.moving),
      speed: opts.speed || 0,
      mesh,
      disabled: false,
    });
  }

  _addBarrier(seg, lane, localZ, type) {
    const mesh = createBarrierModel(type);
    mesh.position.set(LANE_X[lane], 0, localZ);
    seg.group.add(mesh);

    seg.barriers.push({
      lane,
      x: LANE_X[lane],
      localZ,
      type,
      mesh,
      disabled: false,
    });
  }

  _addCoinLine(seg, lane, zFrom, zTo, step, y) {
    for (let z = zFrom; z >= zTo; z -= step) {
      const mesh = createCoinModel();
      mesh.position.set(LANE_X[lane], y, z);
      seg.group.add(mesh);
      seg.coins.push({
        mesh,
        x: LANE_X[lane],
        y,
        localZ: z,
        collected: false,
      });
    }
  }

  _addCoinArc(seg, lane, zCenter, count) {
    const span = 8;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const z = zCenter + span / 2 - t * span;
      const y = 0.9 + Math.sin(t * Math.PI) * 1.65;
      const mesh = createCoinModel();
      mesh.position.set(LANE_X[lane], y, z);
      seg.group.add(mesh);
      seg.coins.push({
        mesh,
        x: LANE_X[lane],
        y,
        localZ: z,
        collected: false,
      });
    }
  }

  _addPowerup(seg, lane, localZ, y, type) {
    const mesh = createPowerupModel(type);
    mesh.position.set(LANE_X[lane], y, localZ);
    seg.group.add(mesh);
    seg.powerups.push({
      mesh,
      x: LANE_X[lane],
      y,
      localZ,
      type,
      collected: false,
    });
  }

  update(dt, playerZ) {
    this.coinSpin += dt * 3.6;

    // Recycle old segments behind camera & spawn new ones ahead
    while (this.segments.length && this.segments[0].zEnd > playerZ + 28) {
      const old = this.segments.shift();
      this.scene.remove(old.group);
      this._spawnNextSegment(false);
    }

    // Update moving trains, spin coins & powerups
    for (const seg of this.segments) {
      for (const t of seg.trains) {
        if (t.moving && !t.disabled) {
          // Move toward player (+z) only when within reasonable visibility
          const worldZ = seg.zStart + t.localZ;
          if (worldZ < playerZ + 15 && worldZ > playerZ - 140) {
            t.localZ += t.speed * dt;
            t.mesh.position.z = t.localZ;
          }
        }
      }

      for (const c of seg.coins) {
        if (!c.collected) {
          c.mesh.rotation.y = this.coinSpin;
        }
      }

      for (const p of seg.powerups) {
        if (!p.collected) {
          p.mesh.rotation.y = this.coinSpin * 0.8;
          p.mesh.position.y = p.y + Math.sin(this.coinSpin + p.localZ) * 0.16;
        }
      }
    }

    // Update aerial jetpack coins
    for (let i = this.aerialCoins.length - 1; i >= 0; i--) {
      const ac = this.aerialCoins[i];
      if (!ac.collected) {
        ac.mesh.rotation.y = this.coinSpin;
      }
      if (ac.z > playerZ + 12) {
        this.scene.remove(ac.mesh);
        this.aerialCoins.splice(i, 1);
      }
    }
  }

  // Returns ground/roof/ramp Y height under (x, z)
  getGroundHeight(x, z, currentY) {
    let maxGround = 0;
    for (const seg of this.segments) {
      if (z > seg.zStart + 16 || z < seg.zEnd - 16) continue;
      for (const t of seg.trains) {
        if (t.disabled) continue;
        if (Math.abs(x - t.x) > 1.08) continue;
        const tz = seg.zStart + t.localZ;
        const frontZ = tz + t.length / 2;
        const backZ = tz - t.length / 2;

        // Ramp zone (+z side of train)
        if (t.hasRamp && z <= frontZ + RAMP_LENGTH && z >= frontZ) {
          const frac = THREE.MathUtils.clamp((frontZ + RAMP_LENGTH - z) / RAMP_LENGTH, 0, 1);
          const rampY = frac * TRAIN_HEIGHT;
          if (currentY >= rampY - 0.7) {
            maxGround = Math.max(maxGround, rampY);
          }
        }

        // Train roof
        if (z <= frontZ + 0.2 && z >= backZ - 0.2) {
          if (currentY >= TRAIN_HEIGHT - 0.65) {
            maxGround = Math.max(maxGround, TRAIN_HEIGHT);
          }
        }
      }
    }
    return maxGround;
  }

  // Check collisions with trains & barriers
  // Returns null | { kind: 'fatal' | 'side', source }
  checkObstacles(playerBox, player) {
    if (player.isJetpack) return null;

    for (const seg of this.segments) {
      if (player.z > seg.zStart + 18 || player.z < seg.zEnd - 18) continue;

      // Trains
      for (const t of seg.trains) {
        if (t.disabled) continue;
        const tz = seg.zStart + t.localZ;
        const minX = t.x - 1.02;
        const maxX = t.x + 1.02;
        const minZ = tz - t.length / 2;
        const maxZ = tz + t.length / 2;

        if (
          playerBox.maxX > minX &&
          playerBox.minX < maxX &&
          playerBox.maxZ > minZ &&
          playerBox.minZ < maxZ
        ) {
          // Safe if standing on roof
          if (player.y >= TRAIN_HEIGHT - 0.65) continue;
          // Safe if climbing ramp near front edge
          if (t.hasRamp && player.z > maxZ - 1.1 && player.y >= TRAIN_HEIGHT - 1.1) continue;

          // Side-swipe into train while switching lanes
          const enteringFromSide =
            player.isSwitchingLane &&
            player.z < maxZ - 0.55 &&
            Math.abs(player.x - t.x) > 0.68;

          return {
            kind: enteringFromSide ? 'side' : 'fatal',
            source: 'train',
          };
        }
      }

      // Barriers
      for (const b of seg.barriers) {
        if (b.disabled) continue;
        const bz = seg.zStart + b.localZ;
        const minX = b.x - 0.98;
        const maxX = b.x + 0.98;
        const minZ = bz - 0.32;
        const maxZ = bz + 0.32;

        let minY = 0;
        let maxY = 1.1;
        if (b.type === 'high') {
          minY = 1.25;
          maxY = 2.55;
        } else if (b.type === 'wall') {
          minY = 0;
          maxY = 2.45;
        }

        if (
          playerBox.maxX > minX &&
          playerBox.minX < maxX &&
          playerBox.maxY > minY &&
          playerBox.minY < maxY &&
          playerBox.maxZ > minZ &&
          playerBox.minZ < maxZ
        ) {
          const edgeGraze =
            player.isSwitchingLane && Math.abs(player.x - b.x) > 0.85;
          b.disabled = true;
          b.mesh.visible = false;
          return {
            kind: edgeGraze ? 'side' : 'fatal',
            source: 'barrier',
          };
        }
      }
    }

    return null;
  }

  // Collect coins (with optional magnet attraction) & powerups
  collectPickups(dt, player, hasMagnet, onCoin, onPowerup) {
    const px = player.x;
    const py = player.y + 0.9;
    const pz = player.z;
    const collectRadiusSq = 1.25 * 1.25;
    const magnetRadiusSq = 6.2 * 6.2;

    const processCoin = (c, worldZ, isSegLocal) => {
      if (c.collected) return;
      const dx = px - c.mesh.position.x;
      const dy = py - c.mesh.position.y;
      const dz = pz - worldZ;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (hasMagnet && distSq < magnetRadiusSq) {
        const pull = Math.min(1, dt * 14);
        c.mesh.position.x += dx * pull;
        c.mesh.position.y += dy * pull;
        if (isSegLocal) {
          c.localZ += dz * pull;
          c.mesh.position.z = c.localZ;
        } else {
          c.z += dz * pull;
          c.mesh.position.z = c.z;
        }
      }

      if (distSq < collectRadiusSq) {
        c.collected = true;
        c.mesh.visible = false;
        onCoin();
      }
    };

    for (const seg of this.segments) {
      if (pz > seg.zStart + 12 || pz < seg.zEnd - 12) continue;
      for (const c of seg.coins) {
        processCoin(c, seg.zStart + c.localZ, true);
      }
      for (const p of seg.powerups) {
        if (p.collected) continue;
        const dx = px - p.x;
        const dy = py - p.y;
        const dz = pz - (seg.zStart + p.localZ);
        if (dx * dx + dy * dy + dz * dz < 1.55 * 1.55) {
          p.collected = true;
          p.mesh.visible = false;
          onPowerup(p.type);
        }
      }
    }

    for (const ac of this.aerialCoins) {
      processCoin(ac, ac.z, false);
    }
  }
}

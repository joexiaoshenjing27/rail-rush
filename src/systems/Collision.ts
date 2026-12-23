import { CONFIG } from '../core/Config';
import type { PlayerEntity } from '../entities/Player';
import type { TrainEntity } from '../entities/Train';
import type { TrackGenerator } from '../world/TrackGenerator';
import type { CoinEntity, PowerupPickupType } from '../entities/Pickups';

export interface ObstacleHit {
  kind: 'fatal' | 'side';
  source: 'train' | 'barrier';
  bounceBack: boolean;
}

function testTrainCollision(
  t: TrainEntity,
  player: PlayerEntity,
  box: ReturnType<PlayerEntity['getAABB']>
): ObstacleHit | null {
  if (t.disabled) return null;
  if (Math.abs(t.z - player.z) > t.length + 4) return null;
  const halfW = CONFIG.TRAIN_WIDTH * 0.48;
  const minX = t.x - halfW;
  const maxX = t.x + halfW;
  const frontMargin = t.hasRamp ? 0 : 0.35;
  const frontZ = t.z - t.length / 2 - frontMargin;
  const backZ = t.z + t.length / 2;

  if (box.maxX > minX && box.minX < maxX && box.maxZ > frontZ && box.minZ < backZ) {
    const roofMargin = t.moving ? 0.62 : 0.50;
    if (player.y >= CONFIG.TRAIN_HEIGHT - roofMargin) return null;
    if (t.hasRamp && player.z < frontZ + 1.4 && player.y >= CONFIG.TRAIN_HEIGHT - 1.1) return null;

    const sideHit =
      player.isSwitchingLane &&
      player.z > frontZ + 0.9 &&
      Math.abs(player.x - t.x) > 0.7;

    return {
      kind: sideHit ? 'side' : 'fatal',
      source: 'train',
      bounceBack: sideHit,
    };
  }
  return null;
}

export function checkObstacleCollisions(
  player: PlayerEntity,
  track: TrackGenerator,
  prevZ?: number
): ObstacleHit | null {
  if (player.isJetpack) return null;

  const baseBox = player.getAABB();
  // Continuous swept Z interval prevents tunneling through thin barriers or oncoming trains at high speed
  const sweepMinZ =
    prevZ !== undefined ? Math.min(prevZ, player.z) - CONFIG.PLAYER_HALF_DEPTH : baseBox.minZ;
  const sweepMaxZ =
    prevZ !== undefined ? Math.max(prevZ, player.z) + CONFIG.PLAYER_HALF_DEPTH : baseBox.maxZ;
  const box = {
    minX: baseBox.minX,
    maxX: baseBox.maxX,
    minY: baseBox.minY,
    maxY: baseBox.maxY,
    minZ: sweepMinZ,
    maxZ: sweepMaxZ,
  };

  // 1. Check chunk-independent moving trains (oncoming & forward)
  for (const t of track.movingTrains) {
    const hit = testTrainCollision(t, player, box);
    if (hit) return hit;
  }

  for (const chunk of track.chunks) {
    // 2. Check static & ramp trains owned by chunk
    for (const t of chunk.trains) {
      const hit = testTrainCollision(t, player, box);
      if (hit) return hit;
    }

    if (player.z < chunk.zStart - 18 || player.z > chunk.zEnd + 18) continue;

    // 3. Barriers & Between-Track Signal Poles
    for (const b of chunk.barriers) {
      if (b.disabled) continue;
      const isPillar = b.type === 'pillar';
      // Between-track signal poles sit at x = ±1.25 with slim collision box so running straight in any lane is 100% clear,
      // while switching lanes straight through the pole triggers a stumble + bounce back!
      const halfW = isPillar ? 0.24 : 1.02;
      const halfD =
        b.type === 'low'
          ? 0.22
          : b.type === 'jump_only' || b.type === 'bush'
            ? 0.28
            : isPillar
              ? 0.42
              : 0.34;
      const minX = b.x - halfW;
      const maxX = b.x + halfW;
      const minZ = b.z - halfD;
      const maxZ = b.z + halfD;

      let minY = 0;
      let maxY: number = CONFIG.LOW_BARRIER_HEIGHT;
      let clearMargin = 0.42;

      if (b.type === 'low') {
        minY = CONFIG.DUAL_BARRIER_BOTTOM;
        maxY = CONFIG.DUAL_BARRIER_TOP;
        clearMargin = 0.42;
      } else if (b.type === 'jump_only' || b.type === 'bush') {
        minY = 0;
        maxY = CONFIG.LOW_BARRIER_HEIGHT;
        clearMargin = 0.42;
      } else if (b.type === 'high') {
        minY = CONFIG.HIGH_BARRIER_BOTTOM;
        maxY = CONFIG.HIGH_BARRIER_TOP;
        clearMargin = 0.35;
      } else if (b.type === 'pillar') {
        minY = 0;
        maxY = CONFIG.PILLAR_HEIGHT;
        clearMargin = 0.2;
      } else {
        minY = 0;
        maxY = CONFIG.WALL_HEIGHT;
        clearMargin = 0.3;
      }

      if (
        box.maxX > minX &&
        box.minX < maxX &&
        box.maxY > minY &&
        box.minY < maxY &&
        box.maxZ > minZ &&
        box.minZ < maxZ
      ) {
        if (player.y >= maxY - clearMargin) {
          continue;
        }

        if (isPillar) {
          // Between-track signal pole: always stumbles & bounces player back to their lane (never destroys pole)
          return {
            kind: 'side',
            source: 'barrier',
            bounceBack: true,
          };
        }

        const edgeGraze = player.isSwitchingLane && Math.abs(player.x - b.x) > 0.72;
        if (edgeGraze) {
          return {
            kind: 'side',
            source: 'barrier',
            bounceBack: true,
          };
        }

        b.disabled = true;
        b.root.setEnabled(false);

        return {
          kind: 'fatal',
          source: 'barrier',
          bounceBack: false,
        };
      }
    }
  }

  return null;
}

export function collectTrackPickups(
  dt: number,
  player: PlayerEntity,
  track: TrackGenerator,
  hasMagnet: boolean,
  onCoin: () => void,
  onPowerup: (type: PowerupPickupType) => void
): void {
  const px = player.x;
  const py = player.y + 0.95;
  const pz = player.z;
  const collectR2 = 1.3 * 1.3;
  const magnetR2 = CONFIG.MAGNET_RADIUS * CONFIG.MAGNET_RADIUS;

  const handleCoin = (c: CoinEntity): void => {
    if (c.collected) return;
    const dx = px - c.x;
    const dy = py - c.y;
    const dz = pz - c.z;
    const d2 = dx * dx + dy * dy + dz * dz;

    if (hasMagnet && d2 < magnetR2) {
      const pull = Math.min(1, dt * 15);
      c.x += dx * pull;
      c.y += dy * pull;
      c.z += dz * pull;
      c.mesh.position.set(c.x, c.y, c.z);
    }

    if (d2 < collectR2) {
      c.collected = true;
      c.mesh.setEnabled(false);
      track.pickups.emitBurst(c.x, c.y, c.z, 8);
      onCoin();
    }
  };

  for (const chunk of track.chunks) {
    if (pz < chunk.zStart - 12 || pz > chunk.zEnd + 12) continue;
    for (const c of chunk.coins) {
      handleCoin(c);
    }
    for (const p of chunk.powerups) {
      if (p.collected) continue;
      const dx = px - p.x;
      const dy = py - p.y;
      const dz = pz - p.z;
      if (dx * dx + dy * dy + dz * dz < 1.65 * 1.65) {
        p.collected = true;
        p.root.setEnabled(false);
        track.pickups.emitBurst(p.x, p.y, p.z, 16);
        onPowerup(p.type);
      }
    }
  }

  // Coins riding on top of moving forward trains (chunk-independent)
  for (const mt of track.movingTrains) {
    if (mt.disabled || mt.roofCoins.length === 0) continue;
    for (const rc of mt.roofCoins) {
      handleCoin(rc);
    }
  }

  for (const ac of track.aerialCoins) {
    handleCoin(ac);
  }
}

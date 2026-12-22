import type { GhostAnimCode, GhostRunner } from '../entities/GhostRunner';

/** Compact quantized replay frame: [tMs, x*10, y*10, z*10, animCode] */
export type ReplayFrame = [number, number, number, number, GhostAnimCode];

const SAMPLE_INTERVAL_MS = 150;
const MAX_FRAMES = 1600; // ~4 minutes at 150ms interval

export class ReplayRecorder {
  private frames: ReplayFrame[] = [];
  private elapsedMs = 0;
  private lastSampleMs = -SAMPLE_INTERVAL_MS;

  reset(): void {
    this.frames = [];
    this.elapsedMs = 0;
    this.lastSampleMs = -SAMPLE_INTERVAL_MS;
  }

  record(dt: number, x: number, y: number, z: number, anim: GhostAnimCode): void {
    this.elapsedMs += dt * 1000;
    if (this.frames.length >= MAX_FRAMES) return;
    if (this.elapsedMs - this.lastSampleMs < SAMPLE_INTERVAL_MS) return;

    this.lastSampleMs = this.elapsedMs;
    this.frames.push([
      Math.round(this.elapsedMs),
      Math.round(x * 10),
      Math.round(y * 10),
      Math.round(z * 10),
      anim,
    ]);
  }

  getFrames(): ReplayFrame[] {
    return this.frames;
  }
}

export class ReplayPlayer {
  private frames: ReplayFrame[];
  private cursor = 0;
  private elapsedMs = 0;
  public readonly name: string;
  public readonly charId: string;
  public readonly totalScore: number;

  constructor(name: string, charId: string, totalScore: number, frames: ReplayFrame[]) {
    this.name = name;
    this.charId = charId;
    this.totalScore = totalScore;
    this.frames = frames;
  }

  reset(): void {
    this.cursor = 0;
    this.elapsedMs = 0;
  }

  update(dt: number, ghost: GhostRunner): void {
    if (this.frames.length === 0) return;
    this.elapsedMs += dt * 1000;

    while (
      this.cursor + 1 < this.frames.length &&
      this.frames[this.cursor + 1][0] <= this.elapsedMs
    ) {
      this.cursor++;
    }

    const a = this.frames[this.cursor];
    const b = this.frames[Math.min(this.cursor + 1, this.frames.length - 1)];
    const span = Math.max(1, b[0] - a[0]);
    const t = Math.max(0, Math.min(1, (this.elapsedMs - a[0]) / span));

    const x = (a[1] + (b[1] - a[1]) * t) / 10;
    const y = (a[2] + (b[2] - a[2]) * t) / 10;
    const z = (a[3] + (b[3] - a[3]) * t) / 10;
    const anim = a[4];
    const finished = this.cursor >= this.frames.length - 1 && this.elapsedMs > b[0] + 500;
    const estScore = Math.round(this.totalScore * (this.cursor / Math.max(1, this.frames.length - 1)));

    ghost.setTargetState(x, y, z, finished ? 5 : anim, estScore, Math.floor(z), !finished, false);
  }
}

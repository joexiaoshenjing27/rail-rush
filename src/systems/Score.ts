import { CONFIG } from '../core/Config';

export class ScoreSystem {
  public distance = 0;
  public score = 0;
  public runCoins = 0;

  reset(): void {
    this.distance = 0;
    this.score = 0;
    this.runCoins = 0;
  }

  getSpeedForDistance(distance: number): number {
    const steps = Math.floor(distance / CONFIG.SPEED_STEP_DISTANCE);
    const speed = CONFIG.BASE_SPEED * Math.pow(CONFIG.SPEED_STEP_MULTIPLIER, steps);
    return Math.min(CONFIG.MAX_SPEED, speed);
  }

  advance(deltaDist: number, baseMultiplier: number, hasDoubleScore: boolean): void {
    this.distance += deltaDist;
    const mult = baseMultiplier * (hasDoubleScore ? 2 : 1);
    this.score += deltaDist * mult;
  }

  addCoin(): void {
    this.runCoins += 1;
  }

  get intScore(): number {
    return Math.floor(this.score);
  }
}

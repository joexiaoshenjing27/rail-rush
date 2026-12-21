import { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';

export type ThemeId = 'viaduct' | 'tunnel' | 'harbor';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  skyColor: Color4;
  fogColor: Color3;
  fogDensity: number;
  buildingColors: string[];
  accentColor: string;
  hasTunnelArches: boolean;
}

export const THEMES: readonly ThemeDef[] = [
  {
    id: 'viaduct',
    name: '城市高架',
    skyColor: new Color4(0.22, 0.74, 0.97, 1),
    fogColor: Color3.FromHexString('#7dd3fc'),
    fogDensity: 0.0052,
    buildingColors: ['#3b82f6', '#6366f1', '#f59e0b', '#14b8a6', '#ec4899'],
    accentColor: '#38bdf8',
    hasTunnelArches: false,
  },
  {
    id: 'tunnel',
    name: '地铁隧道',
    skyColor: new Color4(0.06, 0.09, 0.17, 1),
    fogColor: Color3.FromHexString('#1e293b'),
    fogDensity: 0.0075,
    buildingColors: ['#1e293b', '#334155', '#0f172a', '#475569'],
    accentColor: '#22d3ee',
    hasTunnelArches: true,
  },
  {
    id: 'harbor',
    name: '港口货场',
    skyColor: new Color4(0.98, 0.57, 0.24, 1),
    fogColor: Color3.FromHexString('#fdba74'),
    fogDensity: 0.0058,
    buildingColors: ['#ea580c', '#dc2626', '#0284c7', '#16a34a', '#ca8a04'],
    accentColor: '#facc15',
    hasTunnelArches: false,
  },
];

export class ThemeManager {
  private scene: Scene;
  private currentIndex = 0;

  constructor(scene: Scene) {
    this.scene = scene;
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.applyImmediate(0);
  }

  get current(): ThemeDef {
    return THEMES[this.currentIndex];
  }

  getIndexForDistance(distance: number, switchDistance: number): number {
    return Math.floor(distance / switchDistance) % THEMES.length;
  }

  applyImmediate(index: number): void {
    this.currentIndex = index % THEMES.length;
    const t = this.current;
    this.scene.clearColor.copyFrom(t.skyColor);
    this.scene.fogColor.copyFrom(t.fogColor);
    this.scene.fogDensity = t.fogDensity;
  }

  update(dt: number, distance: number, switchDistance: number): boolean {
    const targetIdx = this.getIndexForDistance(distance, switchDistance);
    const changed = targetIdx !== this.currentIndex;
    this.currentIndex = targetIdx;

    const target = this.current;
    const lerp = Math.min(1, dt * 2.2);
    Color4.LerpToRef(this.scene.clearColor, target.skyColor, lerp, this.scene.clearColor);
    Color3.LerpToRef(this.scene.fogColor, target.fogColor, lerp, this.scene.fogColor);
    this.scene.fogDensity += (target.fogDensity - this.scene.fogDensity) * lerp;

    return changed;
  }
}

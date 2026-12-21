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
    name: '阳光都市',
    skyColor: new Color4(0.24, 0.72, 0.98, 1),
    fogColor: Color3.FromHexString('#bae6fd'),
    fogDensity: 0.0036,
    buildingColors: ['#d97706', '#2563eb', '#e11d48', '#0d9488', '#7c3aed'],
    accentColor: '#38bdf8',
    hasTunnelArches: false,
  },
  {
    id: 'tunnel',
    name: '霓虹地铁',
    skyColor: new Color4(0.05, 0.08, 0.16, 1),
    fogColor: Color3.FromHexString('#0f172a'),
    fogDensity: 0.0068,
    buildingColors: ['#1e293b', '#334155', '#0f172a', '#475569'],
    accentColor: '#22d3ee',
    hasTunnelArches: true,
  },
  {
    id: 'harbor',
    name: '落日货港',
    skyColor: new Color4(0.96, 0.52, 0.22, 1),
    fogColor: Color3.FromHexString('#fdba74'),
    fogDensity: 0.0044,
    buildingColors: ['#dc2626', '#0284c7', '#ea580c', '#16a34a', '#ca8a04'],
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

import { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Material } from '@babylonjs/core/Materials/material';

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
    fogDensity: 0.0034,
    buildingColors: ['#d97706', '#2563eb', '#e11d48', '#0d9488', '#7c3aed'],
    accentColor: '#38bdf8',
    hasTunnelArches: false,
  },
  {
    id: 'tunnel',
    name: '霓虹地铁',
    skyColor: new Color4(0.05, 0.08, 0.16, 1),
    fogColor: Color3.FromHexString('#0f172a'),
    fogDensity: 0.0066,
    buildingColors: ['#1e293b', '#334155', '#0f172a', '#475569'],
    accentColor: '#22d3ee',
    hasTunnelArches: true,
  },
  {
    id: 'harbor',
    name: '落日货港',
    skyColor: new Color4(0.96, 0.52, 0.22, 1),
    fogColor: Color3.FromHexString('#fdba74'),
    fogDensity: 0.0042,
    buildingColors: ['#dc2626', '#0284c7', '#ea580c', '#16a34a', '#ca8a04'],
    accentColor: '#facc15',
    hasTunnelArches: false,
  },
];

function buildSkyTexture(scene: Scene, themeId: ThemeId): DynamicTexture {
  const tex = new DynamicTexture(
    `skyDomeTex_${themeId}`,
    { width: 1024, height: 512 },
    scene,
    false,
    Texture.BILINEAR_SAMPLINGMODE
  );
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;

  // Vertical sky gradient (y=0 is zenith, y=256 is horizon, y=512 is nadir)
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  if (themeId === 'viaduct') {
    grad.addColorStop(0.0, '#0284c7');
    grad.addColorStop(0.24, '#22a7f0');
    grad.addColorStop(0.42, '#7dd3fc');
    grad.addColorStop(0.50, '#e0f2fe');
    grad.addColorStop(0.55, '#fef3c7');
    grad.addColorStop(1.0, '#bae6fd');
  } else if (themeId === 'harbor') {
    grad.addColorStop(0.0, '#1e1b4b');
    grad.addColorStop(0.20, '#6d28d9');
    grad.addColorStop(0.36, '#e11d48');
    grad.addColorStop(0.47, '#fb923c');
    grad.addColorStop(0.53, '#fef08a');
    grad.addColorStop(1.0, '#fdba74');
  } else {
    grad.addColorStop(0.0, '#020617');
    grad.addColorStop(0.45, '#0f172a');
    grad.addColorStop(0.55, '#1e293b');
    grad.addColorStop(1.0, '#0f172a');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  if (themeId === 'viaduct' || themeId === 'harbor') {
    // Painted stylized sun & soft atmospheric halo
    const sunX = themeId === 'viaduct' ? 320 : 512;
    const sunY = themeId === 'viaduct' ? 148 : 226;
    const sunR = themeId === 'viaduct' ? 110 : 145;
    const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, sunR);
    if (themeId === 'viaduct') {
      halo.addColorStop(0, 'rgba(255,253,235,0.95)');
      halo.addColorStop(0.26, 'rgba(254,240,138,0.65)');
      halo.addColorStop(0.65, 'rgba(254,249,195,0.22)');
      halo.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      halo.addColorStop(0, 'rgba(255,251,235,0.98)');
      halo.addColorStop(0.28, 'rgba(253,224,71,0.75)');
      halo.addColorStop(0.62, 'rgba(251,146,60,0.32)');
      halo.addColorStop(1, 'rgba(251,146,60,0)');
    }
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    // Soft painted high-altitude cloud bands around the dome
    const cloudColor = themeId === 'viaduct' ? 'rgba(255,255,255,0.78)' : 'rgba(255,224,185,0.62)';
    const cloudShadow = themeId === 'viaduct' ? 'rgba(186,230,253,0.45)' : 'rgba(244,114,182,0.34)';
    const clusters = [
      { x: 110, y: 185, s: 1.0 },
      { x: 430, y: 162, s: 1.25 },
      { x: 740, y: 192, s: 1.1 },
      { x: 920, y: 168, s: 0.9 },
      { x: 250, y: 218, s: 0.85 },
      { x: 610, y: 212, s: 0.95 },
    ];
    for (const c of clusters) {
      // Soft lower tint
      ctx.fillStyle = cloudShadow;
      ctx.beginPath();
      ctx.arc(c.x, c.y + 8 * c.s, 36 * c.s, 0, Math.PI * 2);
      ctx.arc(c.x - 32 * c.s, c.y + 12 * c.s, 26 * c.s, 0, Math.PI * 2);
      ctx.arc(c.x + 34 * c.s, c.y + 12 * c.s, 28 * c.s, 0, Math.PI * 2);
      ctx.fill();
      // Bright sunlit puffs
      ctx.fillStyle = cloudColor;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 34 * c.s, 0, Math.PI * 2);
      ctx.arc(c.x - 30 * c.s, c.y + 8 * c.s, 24 * c.s, 0, Math.PI * 2);
      ctx.arc(c.x + 32 * c.s, c.y + 7 * c.s, 26 * c.s, 0, Math.PI * 2);
      ctx.arc(c.x + 14 * c.s, c.y - 12 * c.s, 22 * c.s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant painted city skyline silhouette band right along the horizon (y ~ 244..295)
    ctx.fillStyle = themeId === 'viaduct' ? 'rgba(96,165,250,0.42)' : 'rgba(124,45,18,0.42)';
    let sx = 0;
    let idx = 0;
    while (sx < 1024) {
      const bw = 20 + ((idx * 17) % 34);
      const bh = 18 + ((idx * 29) % 52);
      ctx.fillRect(sx, 266 - bh, bw - 2, bh + 34);
      // Occasional tower spire
      if (idx % 5 === 0) {
        ctx.fillRect(sx + bw * 0.42, 266 - bh - 16, 4, 16);
      }
      sx += bw;
      idx++;
    }
  }

  tex.hasAlpha = false;
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  // invertY = false so canvas y=0 (zenith) maps to sphere top pole (v=1) and skyline stands upright
  tex.update(false);
  return tex;
}

export class ThemeManager {
  private scene: Scene;
  private currentIndex = 0;
  private skyDome: Mesh;
  private skyMat: StandardMaterial;
  private skyTextures: DynamicTexture[] = [];

  constructor(scene: Scene) {
    this.scene = scene;
    this.scene.fogMode = Scene.FOGMODE_EXP2;

    // Build painted sky dome textures for all 3 themes
    for (const t of THEMES) {
      this.skyTextures.push(buildSkyTexture(scene, t.id));
    }

    this.skyMat = new StandardMaterial('skyDomeMat', scene);
    this.skyMat.emissiveTexture = this.skyTextures[0];
    this.skyMat.diffuseColor = Color3.Black();
    this.skyMat.specularColor = Color3.Black();
    // StandardMaterial ADDS emissiveColor + emissiveTexture, so keep emissiveColor Black
    this.skyMat.emissiveColor = Color3.Black();
    this.skyMat.disableLighting = true;
    this.skyMat.backFaceCulling = false;
    this.skyMat.transparencyMode = Material.MATERIAL_OPAQUE;

    this.skyDome = MeshBuilder.CreateSphere(
      'skyDome',
      { diameter: 380, segments: 16 },
      scene
    );
    this.skyDome.material = this.skyMat;
    this.skyDome.infiniteDistance = true;
    this.skyDome.applyFog = false;
    this.skyDome.isPickable = false;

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
    this.skyMat.emissiveTexture = this.skyTextures[this.currentIndex];
  }

  update(dt: number, distance: number, switchDistance: number): boolean {
    const targetIdx = this.getIndexForDistance(distance, switchDistance);
    const changed = targetIdx !== this.currentIndex;
    this.currentIndex = targetIdx;

    if (changed) {
      this.skyMat.emissiveTexture = this.skyTextures[this.currentIndex];
    }

    const target = this.current;
    const lerp = Math.min(1, dt * 2.2);
    Color4.LerpToRef(this.scene.clearColor, target.skyColor, lerp, this.scene.clearColor);
    Color3.LerpToRef(this.scene.fogColor, target.fogColor, lerp, this.scene.fogColor);
    this.scene.fogDensity += (target.fogDensity - this.scene.fogDensity) * lerp;

    return changed;
  }
}

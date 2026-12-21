import type { Scene } from '@babylonjs/core/scene';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import '@babylonjs/core/Rendering/outlineRenderer';
import { CurvedWorldPlugin } from './CurvedWorldPlugin';

const OUTLINE_COLOR = Color3.FromHexString('#111827');

export function applyToonOutline(mesh: AbstractMesh, width = 0.03): void {
  mesh.renderOutline = true;
  mesh.outlineColor = OUTLINE_COLOR;
  mesh.outlineWidth = width;
}

export class MaterialLibrary {
  private scene: Scene;
  private colorCache = new Map<string, StandardMaterial>();
  public trainMaterials: StandardMaterial[] = [];
  public wallMaterials: StandardMaterial[] = [];

  constructor(scene: Scene) {
    this.scene = scene;
    this._createTrainMaterials();
    this._createWallMaterials();
  }

  getToon(hex: string, emissiveFactor = 0.14): StandardMaterial {
    const key = `${hex}_${emissiveFactor.toFixed(2)}`;
    const cached = this.colorCache.get(key);
    if (cached) return cached;

    const mat = new StandardMaterial(`mat_${key}`, this.scene);
    const col = Color3.FromHexString(hex);
    mat.diffuseColor = col;
    mat.specularColor = Color3.Black();
    mat.emissiveColor = col.scale(emissiveFactor);
    new CurvedWorldPlugin(mat);
    this.colorCache.set(key, mat);
    return mat;
  }

  createGlow(hex: string, alpha = 1): StandardMaterial {
    const key = `glow_${hex}_${alpha.toFixed(2)}`;
    const cached = this.colorCache.get(key);
    if (cached) return cached;

    const mat = new StandardMaterial(`mat_${key}`, this.scene);
    const col = Color3.FromHexString(hex);
    mat.diffuseColor = col;
    mat.emissiveColor = col;
    mat.specularColor = Color3.Black();
    mat.disableLighting = true;
    if (alpha < 1) {
      mat.alpha = alpha;
      mat.backFaceCulling = false;
    }
    new CurvedWorldPlugin(mat);
    this.colorCache.set(key, mat);
    return mat;
  }

  private _createTrainMaterials(): void {
    const schemes = [
      { base: '#2563eb', stripe: '#facc15', accent: '#38bdf8', code: 'RR-104' },
      { base: '#dc2626', stripe: '#fb923c', accent: '#fef08a', code: 'RR-208' },
      { base: '#059669', stripe: '#34d399', accent: '#fde047', code: 'RR-315' },
      { base: '#7c3aed', stripe: '#f472b6', accent: '#22d3ee', code: 'RR-422' },
    ];

    for (let idx = 0; idx < schemes.length; idx++) {
      const s = schemes[idx];
      const tex = new DynamicTexture(`trainTex_${idx}`, { width: 512, height: 192 }, this.scene, false);
      const ctx = tex.getContext();

      ctx.fillStyle = s.base;
      ctx.fillRect(0, 0, 512, 192);

      // Bold speed stripe
      ctx.fillStyle = s.stripe;
      ctx.beginPath();
      ctx.moveTo(0, 140);
      ctx.lineTo(512, 110);
      ctx.lineTo(512, 148);
      ctx.lineTo(0, 178);
      ctx.closePath();
      ctx.fill();

      // Original geometric graffiti shapes
      ctx.fillStyle = s.accent;
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.translate(42 + i * 80, 108);
        ctx.rotate((i % 2 === 0 ? -1 : 1) * 0.16);
        ctx.fillRect(-18, -14, 36, 28);
        ctx.restore();
      }

      // Train windows
      for (let i = 0; i < 5; i++) {
        const wx = 32 + i * 92;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(wx, 20, 66, 48);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 4;
        ctx.strokeRect(wx, 20, 66, 48);
        ctx.fillStyle = 'rgba(125,211,252,0.4)';
        ctx.fillRect(wx + 6, 26, 18, 34);
      }

      // Car number
      ctx.font = '900 28px sans-serif';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.strokeText(s.code, 22, 166);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(s.code, 22, 166);

      tex.update();

      const mat = new StandardMaterial(`trainMat_${idx}`, this.scene);
      mat.diffuseTexture = tex;
      mat.specularColor = Color3.Black();
      mat.emissiveColor = new Color3(0.12, 0.12, 0.12);
      new CurvedWorldPlugin(mat);
      this.trainMaterials.push(mat);
    }
  }

  private _createWallMaterials(): void {
    const murals = [
      { bg: '#475569', c1: '#f59e0b', c2: '#22d3ee', text: 'RAIL RUSH' },
      { bg: '#334155', c1: '#ec4899', c2: '#a3e635', text: 'TURBO 09' },
      { bg: '#3f4d63', c1: '#38bdf8', c2: '#fb7185', text: 'VELOCITY' },
    ];

    for (let idx = 0; idx < murals.length; idx++) {
      const m = murals[idx];
      const tex = new DynamicTexture(`wallTex_${idx}`, { width: 512, height: 256 }, this.scene, false);
      const ctx = tex.getContext();

      ctx.fillStyle = m.bg;
      ctx.fillRect(0, 0, 512, 256);

      // Panel seams
      ctx.strokeStyle = 'rgba(15,23,42,0.35)';
      ctx.lineWidth = 3;
      for (let y = 0; y < 256; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();
      }
      for (let x = 0; x < 512; x += 128) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 256);
        ctx.stroke();
      }

      ctx.fillStyle = m.c1;
      ctx.beginPath();
      ctx.arc(150, 130, 56, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = m.c2;
      ctx.beginPath();
      ctx.moveTo(230, 185);
      ctx.lineTo(315, 70);
      ctx.lineTo(400, 185);
      ctx.closePath();
      ctx.fill();

      ctx.font = '900 44px sans-serif';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8;
      ctx.strokeText(m.text, 92, 152);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(m.text, 92, 152);

      tex.update();

      const mat = new StandardMaterial(`wallMat_${idx}`, this.scene);
      mat.diffuseTexture = tex;
      mat.specularColor = Color3.Black();
      mat.emissiveColor = new Color3(0.08, 0.08, 0.08);
      new CurvedWorldPlugin(mat);
      this.wallMaterials.push(mat);
    }
  }
}

import type { Scene } from '@babylonjs/core/scene';
import { Material } from '@babylonjs/core/Materials/material';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CurvedWorldPlugin } from './CurvedWorldPlugin';

/**
 * Intentionally a no-op: Babylon's built-in OutlineRenderer uses a separate
 * vertex shader without CurvedWorldPlugin displacement, which causes outlines
 * on distant curved meshes to float above the geometry. Crisp geometry trim
 * and high-contrast procedural textures provide clean cartoon readability.
 */
export function applyToonOutline(_mesh: AbstractMesh, _width = 0.03): void {
  // no-op for CurvedWorld compatibility
}

function getCtx(tex: DynamicTexture): CanvasRenderingContext2D {
  return tex.getContext() as unknown as CanvasRenderingContext2D;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class MaterialLibrary {
  private scene: Scene;
  private colorCache = new Map<string, StandardMaterial>();

  public trainMaterials: StandardMaterial[] = [];
  public wallMaterials: StandardMaterial[] = [];
  public buildingMaterials: StandardMaterial[] = [];
  public containerMaterials: StandardMaterial[] = [];

  public roadbedMat!: StandardMaterial;
  public tunnelRoadbedMat!: StandardMaterial;
  public tunnelWallMat!: StandardMaterial;
  public railMat!: StandardMaterial;
  public sleeperMat!: StandardMaterial;
  public platformMat!: StandardMaterial;
  public lowBarrierMat!: StandardMaterial;
  public highBarrierMat!: StandardMaterial;
  public wallBarricadeMat!: StandardMaterial;

  constructor(scene: Scene) {
    this.scene = scene;
    this._createRoadbedMaterials();
    this._createTrackMaterials();
    this._createTrainMaterials();
    this._createWallMaterials();
    this._createBuildingMaterials();
    this._createContainerMaterials();
    this._createObstacleMaterials();
  }

  /** Helper to configure an opaque DynamicTexture material with CurvedWorldPlugin */
  private _createTexturedMat(
    name: string,
    tex: DynamicTexture,
    diffuseScale = 0.86,
    emissive = 0.03,
    specular = 0
  ): StandardMaterial {
    tex.hasAlpha = false;
    tex.anisotropicFilteringLevel = 4;

    const mat = new StandardMaterial(name, this.scene);
    mat.diffuseTexture = tex;
    mat.diffuseColor = new Color3(diffuseScale, diffuseScale, diffuseScale);
    mat.emissiveColor = new Color3(emissive, emissive, emissive);
    mat.specularColor = specular > 0 ? new Color3(specular, specular, specular) : Color3.Black();
    mat.useAlphaFromDiffuseTexture = false;
    mat.transparencyMode = Material.MATERIAL_OPAQUE;
    new CurvedWorldPlugin(mat);
    return mat;
  }

  getToon(hex: string, emissiveFactor = 0.12): StandardMaterial {
    const key = `${hex}_${emissiveFactor.toFixed(2)}`;
    const cached = this.colorCache.get(key);
    if (cached) return cached;

    const mat = new StandardMaterial(`mat_${key}`, this.scene);
    const col = Color3.FromHexString(hex);
    // Slightly tame diffuse & emissive so bright sunlit lighting keeps colors vivid, never washed-out white
    mat.diffuseColor = col.scale(0.88);
    mat.specularColor = Color3.Black();
    mat.emissiveColor = col.scale(Math.min(emissiveFactor, 0.16));
    mat.transparencyMode = Material.MATERIAL_OPAQUE;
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

  private _createRoadbedMaterials(): void {
    // 1. Sunlit warm gravel/ballast roadbed (512x512 POT, tiled along track)
    const buildBallast = (name: string, darkMode: boolean): StandardMaterial => {
      const tex = new DynamicTexture(
        `${name}_tex`,
        { width: 512, height: 512 },
        this.scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      const ctx = getCtx(tex);
      const rand = seededRandom(darkMode ? 9021 : 4017);

      // Warm brown/taupe base (or damp charcoal in tunnel)
      ctx.fillStyle = darkMode ? '#303642' : '#7a6958';
      ctx.fillRect(0, 0, 512, 512);

      // Subtle darker ballast beds under the 3 track lanes (X: -2.5, 0, +2.5 across 11.2m width)
      const laneCentersU = [0.277, 0.5, 0.723];
      for (const u of laneCentersU) {
        const cx = u * 512;
        const grad = ctx.createLinearGradient(cx - 56, 0, cx + 56, 0);
        if (darkMode) {
          grad.addColorStop(0, 'rgba(15,20,30,0)');
          grad.addColorStop(0.25, 'rgba(15,20,30,0.42)');
          grad.addColorStop(0.5, 'rgba(10,14,22,0.55)');
          grad.addColorStop(0.75, 'rgba(15,20,30,0.42)');
          grad.addColorStop(1, 'rgba(15,20,30,0)');
        } else {
          grad.addColorStop(0, 'rgba(48,38,28,0)');
          grad.addColorStop(0.25, 'rgba(58,46,35,0.38)');
          grad.addColorStop(0.5, 'rgba(42,33,25,0.52)');
          grad.addColorStop(0.75, 'rgba(58,46,35,0.38)');
          grad.addColorStop(1, 'rgba(48,38,28,0)');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(cx - 56, 0, 112, 512);
      }

      // Edge concrete curb/drainage strips on left & right borders
      ctx.fillStyle = darkMode ? '#222834' : '#5e5347';
      ctx.fillRect(0, 0, 26, 512);
      ctx.fillRect(486, 0, 26, 512);

      // Thousands of crisp gravel pebbles
      const palettes = darkMode
        ? ['#475569', '#334155', '#1e293b', '#52525b', '#3f3f46']
        : ['#9c8974', '#857360', '#6b5b4b', '#b09e89', '#574a3d', '#8c7e6f'];

      for (let i = 0; i < 4200; i++) {
        const px = rand() * 512;
        const py = rand() * 512;
        const rw = 2 + rand() * 5;
        const rh = 2 + rand() * 4;
        ctx.fillStyle = palettes[Math.floor(rand() * palettes.length)];
        ctx.fillRect(px, py, rw, rh);
      }

      // Scattered bright & dark stone highlights for tactile grain
      for (let i = 0; i < 600; i++) {
        const px = rand() * 512;
        const py = rand() * 512;
        ctx.fillStyle = darkMode
          ? rand() > 0.5
            ? 'rgba(148,163,184,0.22)'
            : 'rgba(10,12,18,0.45)'
          : rand() > 0.5
            ? 'rgba(226,210,190,0.32)'
            : 'rgba(38,29,22,0.38)';
        ctx.fillRect(px, py, 2.5, 2.5);
      }

      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = 1;
      tex.vScale = 2;
      tex.update();

      return this._createTexturedMat(name, tex, darkMode ? 0.78 : 0.84, 0.02);
    };

    this.roadbedMat = buildBallast('roadbedMat', false);
    this.tunnelRoadbedMat = buildBallast('tunnelRoadbedMat', true);
  }

  private _createTrackMaterials(): void {
    // Brushed steel rail material
    const railMat = new StandardMaterial('railMat', this.scene);
    railMat.diffuseColor = Color3.FromHexString('#cbd5e1').scale(0.85);
    railMat.specularColor = new Color3(0.45, 0.48, 0.52);
    railMat.specularPower = 48;
    railMat.emissiveColor = new Color3(0.06, 0.07, 0.08);
    railMat.transparencyMode = Material.MATERIAL_OPAQUE;
    new CurvedWorldPlugin(railMat);
    this.railMat = railMat;

    // Weathered timber wood sleeper texture (256x128 POT)
    const slTex = new DynamicTexture(
      'sleeperTex',
      { width: 256, height: 128 },
      this.scene,
      true,
      Texture.TRILINEAR_SAMPLINGMODE
    );
    const sctx = getCtx(slTex);
    const rand = seededRandom(7731);
    sctx.fillStyle = '#5c3d28';
    sctx.fillRect(0, 0, 256, 128);

    // Horizontal wood grain streaks
    for (let i = 0; i < 90; i++) {
      const y = rand() * 128;
      const h = 1 + rand() * 4;
      sctx.fillStyle = rand() > 0.5 ? 'rgba(42,26,16,0.45)' : 'rgba(122,86,58,0.35)';
      sctx.fillRect(0, y, 256, h);
    }
    // Iron tie plates where rails sit
    sctx.fillStyle = '#334155';
    sctx.fillRect(36, 14, 28, 100);
    sctx.fillRect(192, 14, 28, 100);
    sctx.fillStyle = '#64748b';
    sctx.fillRect(40, 20, 6, 14);
    sctx.fillRect(54, 94, 6, 14);
    sctx.fillRect(196, 20, 6, 14);
    sctx.fillRect(210, 94, 6, 14);
    slTex.update();
    this.sleeperMat = this._createTexturedMat('sleeperMat', slTex, 0.85, 0.02);

    // Concrete station platform with yellow tactile safety edge (256x256 POT)
    const pTex = new DynamicTexture(
      'platformTex',
      { width: 256, height: 256 },
      this.scene,
      true,
      Texture.TRILINEAR_SAMPLINGMODE
    );
    const pctx = getCtx(pTex);
    pctx.fillStyle = '#9ca3af';
    pctx.fillRect(0, 0, 256, 256);
    // Concrete paving slab grid
    pctx.strokeStyle = 'rgba(55,65,81,0.35)';
    pctx.lineWidth = 3;
    for (let i = 0; i <= 256; i += 64) {
      pctx.beginPath();
      pctx.moveTo(i, 0);
      pctx.lineTo(i, 256);
      pctx.stroke();
      pctx.beginPath();
      pctx.moveTo(0, i);
      pctx.lineTo(256, i);
      pctx.stroke();
    }
    // Bright yellow tactile warning strip along edges
    pctx.fillStyle = '#eab308';
    pctx.fillRect(0, 0, 256, 24);
    pctx.fillRect(0, 232, 256, 24);
    pctx.fillStyle = '#ca8a04';
    for (let x = 8; x < 256; x += 16) {
      pctx.fillRect(x, 6, 6, 6);
      pctx.fillRect(x, 240, 6, 6);
    }
    pTex.wrapU = Texture.WRAP_ADDRESSMODE;
    pTex.wrapV = Texture.WRAP_ADDRESSMODE;
    pTex.update();
    this.platformMat = this._createTexturedMat('platformMat', pTex, 0.84, 0.02);
  }

  private _createTrainMaterials(): void {
    const schemes = [
      { base: '#1d4ed8', lower: '#1e3a8a', stripe: '#facc15', accent: '#38bdf8', graffiti: '#fb7185', tag: 'RUSH', code: 'RR-104' },
      { base: '#dc2626', lower: '#991b1b', stripe: '#fb923c', accent: '#fef08a', graffiti: '#38bdf8', tag: 'BOLT', code: 'RR-208' },
      { base: '#059669', lower: '#065f46', stripe: '#a3e635', accent: '#fde047', graffiti: '#f472b6', tag: 'FLOW', code: 'RR-315' },
      { base: '#7c3aed', lower: '#4c1d95', stripe: '#f472b6', accent: '#22d3ee', graffiti: '#facc15', tag: 'VIBE', code: 'RR-422' },
      { base: '#0284c7', lower: '#075985', stripe: '#f97316', accent: '#fde047', graffiti: '#4ade80', tag: 'DASH', code: 'RR-509' },
    ];

    for (let idx = 0; idx < schemes.length; idx++) {
      const s = schemes[idx];
      const tex = new DynamicTexture(
        `trainTex_${idx}`,
        { width: 512, height: 256 },
        this.scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      const ctx = getCtx(tex);

      // Main metallic body
      ctx.fillStyle = s.base;
      ctx.fillRect(0, 0, 512, 256);

      // Lower darker skirt band
      ctx.fillStyle = s.lower;
      ctx.fillRect(0, 184, 512, 72);

      // Horizontal ribbed metal flutes
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      for (let y = 128; y < 248; y += 12) {
        ctx.fillRect(0, y, 512, 3);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let y = 131; y < 252; y += 12) {
        ctx.fillRect(0, y, 512, 3);
      }

      // Bold angled racing livery stripe
      ctx.fillStyle = s.stripe;
      ctx.beginPath();
      ctx.moveTo(0, 154);
      ctx.lineTo(512, 132);
      ctx.lineTo(512, 162);
      ctx.lineTo(0, 184);
      ctx.closePath();
      ctx.fill();

      // Thin crisp white pinstripe above racing stripe
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 118, 512, 5);

      // Doors (2 double-leaf sliding doors)
      const doorXs = [132, 332];
      for (const dx of doorXs) {
        ctx.fillStyle = 'rgba(15,23,42,0.22)';
        ctx.fillRect(dx, 20, 62, 218);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 3;
        ctx.strokeRect(dx, 20, 62, 218);
        // Center door seam
        ctx.beginPath();
        ctx.moveTo(dx + 31, 20);
        ctx.lineTo(dx + 31, 238);
        ctx.stroke();
        // Door windows
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(dx + 6, 32, 20, 62);
        ctx.fillRect(dx + 36, 32, 20, 62);
        ctx.fillStyle = 'rgba(125,211,252,0.38)';
        ctx.fillRect(dx + 8, 35, 7, 52);
        ctx.fillRect(dx + 38, 35, 7, 52);
      }

      // Passenger windows with tinted glass & angled reflection streaks
      const winXs = [24, 216, 416];
      for (const wx of winXs) {
        ctx.fillStyle = '#0b1220';
        ctx.fillRect(wx, 28, 86, 66);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 5;
        ctx.strokeRect(wx, 28, 86, 66);
        // Diagonal glass shine
        ctx.fillStyle = 'rgba(147,197,253,0.42)';
        ctx.beginPath();
        ctx.moveTo(wx + 10, 32);
        ctx.lineTo(wx + 34, 32);
        ctx.lineTo(wx + 20, 90);
        ctx.lineTo(wx + 4, 90);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.moveTo(wx + 44, 32);
        ctx.lineTo(wx + 56, 32);
        ctx.lineTo(wx + 42, 90);
        ctx.lineTo(wx + 32, 90);
        ctx.closePath();
        ctx.fill();
      }

      // Original vibrant street-art graffiti piece across lower side
      ctx.save();
      ctx.translate(260, 178);
      ctx.rotate(-0.07);
      // Spray burst backing
      ctx.fillStyle = s.accent;
      ctx.beginPath();
      ctx.ellipse(0, 0, 118, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.stroke();
      // Graffiti tag lettering
      ctx.font = '900 italic 54px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(s.tag, 0, 2);
      ctx.fillStyle = s.graffiti;
      ctx.fillText(s.tag, 0, 2);
      ctx.restore();

      // Car number stencil
      ctx.font = '900 24px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 5;
      ctx.strokeText(s.code, 18, 224);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(s.code, 18, 224);

      tex.update();
      this.trainMaterials.push(this._createTexturedMat(`trainMat_${idx}`, tex, 0.86, 0.04));
    }
  }

  private _createWallMaterials(): void {
    const murals = [
      { brick: '#8c4a38', mortar: '#593025', c1: '#f59e0b', c2: '#22d3ee', c3: '#f43f5e', text: 'RAIL RUSH' },
      { brick: '#64748b', mortar: '#475569', c1: '#ec4899', c2: '#a3e635', c3: '#facc15', text: 'TURBO 09' },
      { brick: '#9a5b3c', mortar: '#663a24', c1: '#38bdf8', c2: '#fb7185', c3: '#fde047', text: 'VELOCITY' },
      { brick: '#57534e', mortar: '#3f3b37', c1: '#a855f7', c2: '#2dd4bf', c3: '#fb923c', text: 'STREET X' },
    ];

    for (let idx = 0; idx < murals.length; idx++) {
      const m = murals[idx];
      const tex = new DynamicTexture(
        `wallTex_${idx}`,
        { width: 512, height: 256 },
        this.scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      const ctx = getCtx(tex);
      const rand = seededRandom(1200 + idx * 97);

      // Base mortar
      ctx.fillStyle = m.mortar;
      ctx.fillRect(0, 0, 512, 256);

      // Brick courses with subtle per-brick color variation
      const brickH = 18;
      const brickW = 44;
      for (let row = 0; row < 15; row++) {
        const y = row * (brickH + 2);
        const offset = (row % 2) * (brickW / 2);
        for (let col = -1; col < 13; col++) {
          const x = col * (brickW + 2) + offset;
          ctx.fillStyle = m.brick;
          ctx.fillRect(x, y, brickW, brickH);
          const shade = (rand() - 0.5) * 0.22;
          ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(0,0,0,${-shade})`;
          ctx.fillRect(x, y, brickW, brickH);
        }
      }

      // Concrete top cornice & lower kickplate
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, 512, 24);
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 224, 512, 32);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(0, 24, 512, 6);

      // Vibrant street-art geometric splash shapes
      ctx.fillStyle = m.c1;
      ctx.beginPath();
      ctx.arc(130, 128, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.stroke();

      ctx.fillStyle = m.c2;
      ctx.beginPath();
      ctx.moveTo(215, 195);
      ctx.lineTo(310, 56);
      ctx.lineTo(415, 195);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lightning bolt / arrow motif
      ctx.fillStyle = m.c3;
      ctx.beginPath();
      ctx.moveTo(418, 64);
      ctx.lineTo(468, 64);
      ctx.lineTo(445, 118);
      ctx.lineTo(482, 118);
      ctx.lineTo(426, 196);
      ctx.lineTo(442, 134);
      ctx.lineTo(410, 134);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bold graffiti lettering with thick dark outline & drop shadow
      ctx.font = '900 italic 52px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(15,23,42,0.75)';
      ctx.fillText(m.text, 250, 142);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 10;
      ctx.strokeText(m.text, 244, 136);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(m.text, 244, 136);

      // Small street poster on far left
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(16, 62, 46, 64);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.strokeRect(16, 62, 46, 64);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(22, 70, 34, 18);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(22, 94, 34, 6);
      ctx.fillRect(22, 106, 24, 6);

      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.CLAMP_ADDRESSMODE;
      tex.update();
      this.wallMaterials.push(this._createTexturedMat(`wallMat_${idx}`, tex, 0.85, 0.03));
    }

    // Tunnel concrete & tiled metro wall (512x256 POT)
    const tTex = new DynamicTexture(
      'tunnelWallTex',
      { width: 512, height: 256 },
      this.scene,
      true,
      Texture.TRILINEAR_SAMPLINGMODE
    );
    const tctx = getCtx(tTex);
    tctx.fillStyle = '#1e293b';
    tctx.fillRect(0, 0, 512, 256);
    // Lower subway ceramic tiles
    tctx.fillStyle = '#334155';
    tctx.fillRect(0, 130, 512, 126);
    tctx.strokeStyle = '#0f172a';
    tctx.lineWidth = 2;
    for (let y = 130; y < 256; y += 22) {
      tctx.beginPath();
      tctx.moveTo(0, y);
      tctx.lineTo(512, y);
      tctx.stroke();
    }
    for (let x = 0; x < 512; x += 48) {
      tctx.beginPath();
      tctx.moveTo(x, 130);
      tctx.lineTo(x, 256);
      tctx.stroke();
    }
    // Bright cyan metro stripe & yellow safety band
    tctx.fillStyle = '#22d3ee';
    tctx.fillRect(0, 118, 512, 12);
    tctx.fillStyle = '#facc15';
    tctx.fillRect(0, 236, 512, 10);
    // Conduit pipes along upper wall
    tctx.fillStyle = '#475569';
    tctx.fillRect(0, 44, 512, 8);
    tctx.fillRect(0, 62, 512, 6);
    tTex.wrapU = Texture.WRAP_ADDRESSMODE;
    tTex.wrapV = Texture.CLAMP_ADDRESSMODE;
    tTex.update();
    this.tunnelWallMat = this._createTexturedMat('tunnelWallMat', tTex, 0.84, 0.06);
  }

  private _createBuildingMaterials(): void {
    const facades = [
      { wall: '#d97757', trim: '#7c2d12', win: '#1e3a5f', glow: '#fef08a' }, // Sunlit terracotta
      { wall: '#e2c08d', trim: '#78350f', win: '#0f2942', glow: '#fde68a' }, // Warm sandstone
      { wall: '#5b8fb9', trim: '#1e3a8a', win: '#0f172a', glow: '#bae6fd' }, // Urban sky-blue
      { wall: '#c96f85', trim: '#831843', win: '#1e293b', glow: '#fbcfe8' }, // Coral loft
      { wall: '#5fa897', trim: '#134e4a', win: '#0f172a', glow: '#a7f3d0' }, // Mint stucco
    ];

    for (let idx = 0; idx < facades.length; idx++) {
      const f = facades[idx];
      const tex = new DynamicTexture(
        `bldgTex_${idx}`,
        { width: 256, height: 512 },
        this.scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      const ctx = getCtx(tex);
      const rand = seededRandom(5000 + idx * 53);

      ctx.fillStyle = f.wall;
      ctx.fillRect(0, 0, 256, 512);

      // Horizontal floor ledges
      for (let y = 0; y < 512; y += 64) {
        ctx.fillStyle = f.trim;
        ctx.fillRect(0, y, 256, 8);
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fillRect(0, y + 8, 256, 4);
      }

      // Multi-story window grid (4 columns x 7 floors)
      for (let row = 0; row < 7; row++) {
        const wy = 20 + row * 64;
        for (let col = 0; col < 4; col++) {
          const wx = 18 + col * 60;
          const isLit = rand() > 0.62;
          // Window recess & glass
          ctx.fillStyle = isLit ? f.glow : f.win;
          ctx.fillRect(wx, wy, 38, 36);
          // Glass reflection highlight
          if (!isLit) {
            ctx.fillStyle = 'rgba(186,230,253,0.32)';
            ctx.fillRect(wx + 4, wy + 4, 12, 26);
          }
          // Mullion cross & frame
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 3;
          ctx.strokeRect(wx, wy, 38, 36);
          ctx.beginPath();
          ctx.moveTo(wx + 19, wy);
          ctx.lineTo(wx + 19, wy + 36);
          ctx.stroke();
          // Window sill
          ctx.fillStyle = f.trim;
          ctx.fillRect(wx - 4, wy + 36, 46, 5);
        }
      }

      // Ground-floor dark storefront base
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 468, 256, 44);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(20, 476, 84, 28);
      ctx.fillRect(152, 476, 84, 28);

      tex.update();
      this.buildingMaterials.push(this._createTexturedMat(`bldgMat_${idx}`, tex, 0.86, 0.03));
    }
  }

  private _createContainerMaterials(): void {
    const colors = [
      { base: '#dc2626', dark: '#991b1b', code: 'FREIGHT 01' },
      { base: '#0284c7', dark: '#075985', code: 'HARBOR 42' },
      { base: '#ea580c', dark: '#9a3412', code: 'CARGO 88' },
      { base: '#16a34a', dark: '#166534', code: 'PORT 19' },
      { base: '#ca8a04', dark: '#854d0e', code: 'TRANS 77' },
    ];

    for (let idx = 0; idx < colors.length; idx++) {
      const c = colors[idx];
      const tex = new DynamicTexture(
        `contTex_${idx}`,
        { width: 256, height: 256 },
        this.scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      const ctx = getCtx(tex);

      ctx.fillStyle = c.base;
      ctx.fillRect(0, 0, 256, 256);

      // Vertical corrugated steel ribs
      for (let x = 0; x < 256; x += 16) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(x, 16, 6, 224);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(x + 6, 16, 4, 224);
      }

      // Top & bottom structural frame beams
      ctx.fillStyle = c.dark;
      ctx.fillRect(0, 0, 256, 18);
      ctx.fillRect(0, 238, 256, 18);

      // Cargo stencil plate
      ctx.fillStyle = 'rgba(15,23,42,0.55)';
      ctx.fillRect(24, 34, 150, 34);
      ctx.font = 'bold 20px monospace';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(c.code, 34, 58);

      tex.update();
      this.containerMaterials.push(this._createTexturedMat(`contMat_${idx}`, tex, 0.86, 0.03));
    }
  }

  private _createObstacleMaterials(): void {
    // 1. Low hurdle: chunky red & white diagonal sawhorse stripes (256x128 POT)
    const lowTex = new DynamicTexture(
      'lowBarTex',
      { width: 256, height: 128 },
      this.scene,
      true,
      Texture.TRILINEAR_SAMPLINGMODE
    );
    const lctx = getCtx(lowTex);
    lctx.fillStyle = '#f8fafc';
    lctx.fillRect(0, 0, 256, 128);
    lctx.fillStyle = '#dc2626';
    for (let x = -128; x < 384; x += 64) {
      lctx.beginPath();
      lctx.moveTo(x, 0);
      lctx.lineTo(x + 32, 0);
      lctx.lineTo(x - 16, 128);
      lctx.lineTo(x - 48, 128);
      lctx.closePath();
      lctx.fill();
    }
    lctx.strokeStyle = '#1e293b';
    lctx.lineWidth = 8;
    lctx.strokeRect(4, 4, 248, 120);
    lowTex.update();
    this.lowBarrierMat = this._createTexturedMat('lowBarrierMat', lowTex, 0.88, 0.06);

    // 2. High overhead gantry: bold yellow & black hazard chevrons (512x128 POT)
    const highTex = new DynamicTexture(
      'highBarTex',
      { width: 512, height: 128 },
      this.scene,
      true,
      Texture.TRILINEAR_SAMPLINGMODE
    );
    const hctx = getCtx(highTex);
    hctx.fillStyle = '#facc15';
    hctx.fillRect(0, 0, 512, 128);
    hctx.fillStyle = '#111827';
    for (let x = -128; x < 640; x += 64) {
      hctx.beginPath();
      hctx.moveTo(x, 0);
      hctx.lineTo(x + 30, 0);
      hctx.lineTo(x - 18, 128);
      hctx.lineTo(x - 48, 128);
      hctx.closePath();
      hctx.fill();
    }
    // Center warning plaque
    hctx.fillStyle = '#111827';
    hctx.fillRect(146, 26, 220, 76);
    hctx.strokeStyle = '#facc15';
    hctx.lineWidth = 6;
    hctx.strokeRect(150, 30, 212, 68);
    hctx.font = '900 34px sans-serif';
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    hctx.fillStyle = '#facc15';
    hctx.fillText('LOW CLEAR', 256, 66);
    highTex.update();
    this.highBarrierMat = this._createTexturedMat('highBarrierMat', highTex, 0.88, 0.06);

    // 3. Full blocker barricade: reinforced concrete + red/white hazard chevrons (512x256 POT)
    const wallTex = new DynamicTexture(
      'barricadeTex',
      { width: 512, height: 256 },
      this.scene,
      true,
      Texture.TRILINEAR_SAMPLINGMODE
    );
    const wctx = getCtx(wallTex);
    wctx.fillStyle = '#475569';
    wctx.fillRect(0, 0, 512, 256);
    // Concrete panel seams & rivets
    wctx.strokeStyle = '#1e293b';
    wctx.lineWidth = 6;
    wctx.strokeRect(4, 4, 504, 248);
    wctx.beginPath();
    wctx.moveTo(256, 0);
    wctx.lineTo(256, 256);
    wctx.stroke();
    // Bold red/white chevron stripe band in middle
    wctx.fillStyle = '#f8fafc';
    wctx.fillRect(8, 76, 496, 92);
    wctx.fillStyle = '#dc2626';
    for (let x = -64; x < 576; x += 64) {
      wctx.beginPath();
      wctx.moveTo(x, 76);
      wctx.lineTo(x + 32, 76);
      wctx.lineTo(x + 6, 168);
      wctx.lineTo(x - 26, 168);
      wctx.closePath();
      wctx.fill();
    }
    // Dark steel frame around chevron band
    wctx.strokeStyle = '#0f172a';
    wctx.lineWidth = 8;
    wctx.strokeRect(8, 76, 496, 92);
    // STOP badge
    wctx.fillStyle = '#0f172a';
    wctx.fillRect(190, 94, 132, 56);
    wctx.font = '900 34px sans-serif';
    wctx.textAlign = 'center';
    wctx.textBaseline = 'middle';
    wctx.fillStyle = '#ffffff';
    wctx.fillText('STOP', 256, 124);
    wallTex.update();
    this.wallBarricadeMat = this._createTexturedMat('wallBarricadeMat', wallTex, 0.86, 0.05);
  }
}

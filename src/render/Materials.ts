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
 * on distant curved meshes to float above the geometry. Crisp cel + Fresnel rim
 * shading and high-contrast painted textures provide clean cartoon readability.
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
  public cloudMat!: StandardMaterial;

  constructor(scene: Scene) {
    this.scene = scene;
    this._createRoadbedMaterials();
    this._createTrackMaterials();
    this._createTrainMaterials();
    this._createWallMaterials();
    this._createBuildingMaterials();
    this._createContainerMaterials();
    this._createObstacleMaterials();
    this._createCloudMaterial();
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

  private _createCloudMaterial(): void {
    const mat = new StandardMaterial('cloudMat', this.scene);
    mat.diffuseColor = new Color3(0.98, 0.98, 1.0);
    mat.emissiveColor = new Color3(0.76, 0.80, 0.86);
    mat.specularColor = Color3.Black();
    mat.transparencyMode = Material.MATERIAL_OPAQUE;
    new CurvedWorldPlugin(mat);
    this.cloudMat = mat;
  }

  private _createRoadbedMaterials(): void {
    // Smooth hand-painted 1024x1024 stylized ballast roadbed (no blocky square pixels!)
    const buildBallast = (name: string, darkMode: boolean): StandardMaterial => {
      const S = 1024;
      const tex = new DynamicTexture(
        `${name}_tex`,
        { width: S, height: S },
        this.scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      const ctx = getCtx(tex);
      const rand = seededRandom(darkMode ? 9021 : 4017);

      // Smooth blended warm-stone base gradient across the track width
      const baseGrad = ctx.createLinearGradient(0, 0, S, 0);
      if (darkMode) {
        baseGrad.addColorStop(0.0, '#1e2430');
        baseGrad.addColorStop(0.15, '#2b3342');
        baseGrad.addColorStop(0.50, '#323b4c');
        baseGrad.addColorStop(0.85, '#2b3342');
        baseGrad.addColorStop(1.0, '#1e2430');
      } else {
        baseGrad.addColorStop(0.0, '#6e5e4f');
        baseGrad.addColorStop(0.12, '#8b7a68');
        baseGrad.addColorStop(0.50, '#998774');
        baseGrad.addColorStop(0.88, '#8b7a68');
        baseGrad.addColorStop(1.0, '#6e5e4f');
      }
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, S, S);

      // Soft watercolor/painted tonal patches for organic ground variation
      for (let i = 0; i < 65; i++) {
        const cx = rand() * S;
        const cy = rand() * S;
        const rad = 45 + rand() * 90;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
        if (darkMode) {
          g.addColorStop(0, rand() > 0.5 ? 'rgba(62,74,94,0.22)' : 'rgba(15,20,30,0.24)');
        } else {
          g.addColorStop(0, rand() > 0.5 ? 'rgba(182,164,142,0.22)' : 'rgba(92,76,60,0.20)');
        }
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft darker ballast troughs & oil shading centered under each of the 3 lanes
      const laneCentersU = [0.277, 0.5, 0.723];
      for (const u of laneCentersU) {
        const cx = u * S;
        const grad = ctx.createLinearGradient(cx - 120, 0, cx + 120, 0);
        if (darkMode) {
          grad.addColorStop(0, 'rgba(12,16,26,0)');
          grad.addColorStop(0.25, 'rgba(12,16,26,0.34)');
          grad.addColorStop(0.5, 'rgba(8,11,18,0.48)');
          grad.addColorStop(0.75, 'rgba(12,16,26,0.34)');
          grad.addColorStop(1, 'rgba(12,16,26,0)');
        } else {
          grad.addColorStop(0, 'rgba(54,42,32,0)');
          grad.addColorStop(0.22, 'rgba(62,48,36,0.32)');
          grad.addColorStop(0.5, 'rgba(46,35,26,0.44)');
          grad.addColorStop(0.78, 'rgba(62,48,36,0.32)');
          grad.addColorStop(1, 'rgba(54,42,32,0)');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(cx - 120, 0, 240, S);
      }

      // Smooth rounded painted pebbles with soft drop shadow + sunlit upper-left highlight
      const palettes = darkMode
        ? ['#475569', '#3b4759', '#2d3748', '#525e70', '#334155']
        : ['#a89580', '#96836e', '#7e6c5a', '#b8a691', '#8a7967', '#6f5f4e'];

      const drawPebble = (px: number, py: number, rx: number, ry: number, rot: number, col: string) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);
        // Drop shadow
        ctx.fillStyle = darkMode ? 'rgba(8,10,16,0.38)' : 'rgba(42,31,22,0.30)';
        ctx.beginPath();
        ctx.ellipse(1.5, 2.2, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        // Pebble body
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        // Warm top-left highlight
        ctx.fillStyle = darkMode ? 'rgba(180,196,220,0.18)' : 'rgba(255,245,230,0.26)';
        ctx.beginPath();
        ctx.ellipse(-rx * 0.25, -ry * 0.25, rx * 0.45, ry * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      for (let i = 0; i < 1650; i++) {
        const px = rand() * S;
        const py = rand() * S;
        const rx = 4.5 + rand() * 7.5;
        const ry = rx * (0.62 + rand() * 0.35);
        const rot = rand() * Math.PI;
        const col = palettes[Math.floor(rand() * palettes.length)];
        drawPebble(px, py, rx, ry, rot, col);
        // Seamless vertical wrap for pebbles near top/bottom edge
        if (py < 18) drawPebble(px, py + S, rx, ry, rot, col);
        else if (py > S - 18) drawPebble(px, py - S, rx, ry, rot, col);
      }

      // Clean concrete edge drainage curbs on left & right borders
      ctx.fillStyle = darkMode ? '#222834' : '#6b6258';
      ctx.fillRect(0, 0, 44, S);
      ctx.fillRect(S - 44, 0, 44, S);
      ctx.fillStyle = darkMode ? 'rgba(0,0,0,0.35)' : 'rgba(40,32,24,0.28)';
      ctx.fillRect(44, 0, 10, S);
      ctx.fillRect(S - 54, 0, 10, S);

      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.WRAP_ADDRESSMODE;
      tex.uScale = 1;
      tex.vScale = 1.5;
      tex.update();

      return this._createTexturedMat(name, tex, darkMode ? 0.80 : 0.86, 0.02);
    };

    this.roadbedMat = buildBallast('roadbedMat', false);
    this.tunnelRoadbedMat = buildBallast('tunnelRoadbedMat', true);
  }

  private _createTrackMaterials(): void {
    // Brushed steel rail material
    const railMat = new StandardMaterial('railMat', this.scene);
    railMat.diffuseColor = Color3.FromHexString('#cbd5e1').scale(0.86);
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
    sctx.fillStyle = '#63432c';
    sctx.fillRect(0, 0, 256, 128);

    // Smooth horizontal wood grain bands
    for (let i = 0; i < 65; i++) {
      const y = rand() * 128;
      const h = 2 + rand() * 5;
      sctx.fillStyle = rand() > 0.5 ? 'rgba(42,26,16,0.38)' : 'rgba(136,96,64,0.32)';
      sctx.fillRect(0, y, 256, h);
    }
    // Iron tie plates & bolts where rails sit
    sctx.fillStyle = '#334155';
    sctx.fillRect(36, 14, 28, 100);
    sctx.fillRect(192, 14, 28, 100);
    sctx.fillStyle = '#94a3b8';
    sctx.fillRect(40, 22, 6, 12);
    sctx.fillRect(54, 94, 6, 12);
    sctx.fillRect(196, 22, 6, 12);
    sctx.fillRect(210, 94, 6, 12);
    slTex.update();
    this.sleeperMat = this._createTexturedMat('sleeperMat', slTex, 0.86, 0.02);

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
    this.platformMat = this._createTexturedMat('platformMat', pTex, 0.85, 0.02);
  }

  private _createTrainMaterials(): void {
    const schemes = [
      { base: '#1d4ed8', top: '#2563eb', lower: '#172554', stripe: '#facc15', accent: '#38bdf8', graffiti: '#fb7185', tag: 'RUSH', code: 'RR-104' },
      { base: '#dc2626', top: '#ef4444', lower: '#7f1d1d', stripe: '#fb923c', accent: '#fef08a', graffiti: '#38bdf8', tag: 'BOLT', code: 'RR-208' },
      { base: '#059669', top: '#10b981', lower: '#064e3b', stripe: '#a3e635', accent: '#fde047', graffiti: '#f472b6', tag: 'FLOW', code: 'RR-315' },
      { base: '#7c3aed', top: '#8b5cf6', lower: '#3b0764', stripe: '#f472b6', accent: '#22d3ee', graffiti: '#facc15', tag: 'VIBE', code: 'RR-422' },
      { base: '#0284c7', top: '#0ea5e9', lower: '#0c4a6e', stripe: '#f97316', accent: '#fde047', graffiti: '#4ade80', tag: 'DASH', code: 'RR-509' },
    ];

    for (let idx = 0; idx < schemes.length; idx++) {
      const s = schemes[idx];
      // High-res 1024x512 layered street-art livery
      const tex = new DynamicTexture(
        `trainTex_${idx}`,
        { width: 1024, height: 512 },
        this.scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      const ctx = getCtx(tex);

      // Painted metallic vertical body gradient
      const bodyGrad = ctx.createLinearGradient(0, 0, 0, 512);
      bodyGrad.addColorStop(0, s.top);
      bodyGrad.addColorStop(0.68, s.base);
      bodyGrad.addColorStop(0.72, s.lower);
      bodyGrad.addColorStop(1, s.lower);
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(0, 0, 1024, 512);

      // Subtle metallic vertical panel seams & lower corrugated flutes
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      for (let y = 264; y < 496; y += 22) {
        ctx.fillRect(0, y, 1024, 5);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let y = 269; y < 502; y += 22) {
        ctx.fillRect(0, y, 1024, 5);
      }

      // Bold angled racing livery stripe with glossy highlight
      ctx.fillStyle = s.stripe;
      ctx.beginPath();
      ctx.moveTo(0, 312);
      ctx.lineTo(1024, 268);
      ctx.lineTo(1024, 326);
      ctx.lineTo(0, 370);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(0, 312);
      ctx.lineTo(1024, 268);
      ctx.lineTo(1024, 279);
      ctx.lineTo(0, 323);
      ctx.closePath();
      ctx.fill();

      // Crisp upper beltline trim
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 232, 1024, 8);
      ctx.fillStyle = 'rgba(15,23,42,0.35)';
      ctx.fillRect(0, 240, 1024, 6);

      // Sliding double doors (2 sets)
      const doorXs = [264, 664];
      for (const dx of doorXs) {
        ctx.fillStyle = 'rgba(15,23,42,0.22)';
        ctx.fillRect(dx, 36, 124, 444);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 5;
        ctx.strokeRect(dx, 36, 124, 444);
        ctx.beginPath();
        ctx.moveTo(dx + 62, 36);
        ctx.lineTo(dx + 62, 480);
        ctx.stroke();

        // Rounded door glass windows
        for (const ox of [12, 72]) {
          ctx.fillStyle = '#0b1220';
          ctx.fillRect(dx + ox, 58, 40, 128);
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 4;
          ctx.strokeRect(dx + ox, 58, 40, 128);
          ctx.fillStyle = 'rgba(186,230,253,0.38)';
          ctx.fillRect(dx + ox + 5, 64, 13, 110);
        }
      }

      // Large tinted passenger windows with multi-band sky reflections
      const winXs = [44, 432, 832];
      for (const wx of winXs) {
        const wg = ctx.createLinearGradient(wx, 52, wx, 186);
        wg.addColorStop(0, '#0f172a');
        wg.addColorStop(0.55, '#1e3a5f');
        wg.addColorStop(1, '#0b1220');
        ctx.fillStyle = wg;
        ctx.fillRect(wx, 52, 174, 134);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 8;
        ctx.strokeRect(wx, 52, 174, 134);
        // Diagonal glass shine
        ctx.fillStyle = 'rgba(186,230,253,0.42)';
        ctx.beginPath();
        ctx.moveTo(wx + 18, 58);
        ctx.lineTo(wx + 64, 58);
        ctx.lineTo(wx + 36, 180);
        ctx.lineTo(wx + 6, 180);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.moveTo(wx + 82, 58);
        ctx.lineTo(wx + 106, 58);
        ctx.lineTo(wx + 78, 180);
        ctx.lineTo(wx + 58, 180);
        ctx.closePath();
        ctx.fill();
      }

      // Vibrant layered street-art graffiti piece with spray-paint mist halo & drips
      ctx.save();
      ctx.translate(520, 356);
      ctx.rotate(-0.06);

      // Soft radial spray-paint halo
      const mist = ctx.createRadialGradient(0, 0, 40, 0, 0, 260);
      mist.addColorStop(0, s.accent);
      mist.addColorStop(0.55, 'rgba(255,255,255,0.18)');
      mist.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = mist;
      ctx.beginPath();
      ctx.ellipse(0, 0, 260, 108, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dynamic geometric wildstyle backing ribbon
      ctx.fillStyle = s.accent;
      ctx.beginPath();
      ctx.ellipse(0, 0, 224, 82, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 10;
      ctx.stroke();

      // Paint drips below backing
      ctx.fillStyle = s.graffiti;
      for (const dx of [-130, -40, 72, 145]) {
        ctx.beginPath();
        ctx.roundRect(dx, 52, 12, 36 + ((dx * dx) % 26), 6);
        ctx.fill();
      }

      // Bold 3D-extruded graffiti lettering with gradient fill & glossy highlights
      ctx.font = '900 italic 112px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0f172a';
      ctx.fillText(s.tag, 8, 12);
      ctx.lineWidth = 18;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(s.tag, 0, 2);

      const lg = ctx.createLinearGradient(0, -48, 0, 48);
      lg.addColorStop(0, '#ffffff');
      lg.addColorStop(0.28, s.graffiti);
      lg.addColorStop(1, s.stripe);
      ctx.fillStyle = lg;
      ctx.fillText(s.tag, 0, 2);
      ctx.restore();

      // Car number stencil
      ctx.font = '900 44px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 9;
      ctx.strokeText(s.code, 34, 452);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(s.code, 34, 452);

      tex.update();
      this.trainMaterials.push(this._createTexturedMat(`trainMat_${idx}`, tex, 0.88, 0.04));
    }
  }

  private _createWallMaterials(): void {
    const murals = [
      { brick: '#9a503c', mortar: '#5c3125', c1: '#f59e0b', c2: '#22d3ee', c3: '#f43f5e', text: 'RAIL RUSH' },
      { brick: '#64748b', mortar: '#475569', c1: '#ec4899', c2: '#a3e635', c3: '#facc15', text: 'TURBO 09' },
      { brick: '#a66240', mortar: '#663a24', c1: '#38bdf8', c2: '#fb7185', c3: '#fde047', text: 'VELOCITY' },
      { brick: '#5c5752', mortar: '#3f3b37', c1: '#a855f7', c2: '#2dd4bf', c3: '#fb923c', text: 'STREET X' },
    ];

    for (let idx = 0; idx < murals.length; idx++) {
      const m = murals[idx];
      // High-res 1024x512 painted brick & street-art mural
      const tex = new DynamicTexture(
        `wallTex_${idx}`,
        { width: 1024, height: 512 },
        this.scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      const ctx = getCtx(tex);
      const rand = seededRandom(1200 + idx * 97);

      // Base mortar
      ctx.fillStyle = m.mortar;
      ctx.fillRect(0, 0, 1024, 512);

      // Crisp brick courses with painted shading
      const brickH = 34;
      const brickW = 86;
      for (let row = 0; row < 15; row++) {
        const y = row * (brickH + 4);
        const offset = (row % 2) * (brickW / 2);
        for (let col = -1; col < 13; col++) {
          const x = col * (brickW + 4) + offset;
          ctx.fillStyle = m.brick;
          ctx.fillRect(x, y, brickW, brickH);
          const shade = (rand() - 0.5) * 0.2;
          ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(0,0,0,${-shade})`;
          ctx.fillRect(x, y, brickW, brickH);
          // Subtle top brick bevel highlight
          ctx.fillStyle = 'rgba(255,255,255,0.10)';
          ctx.fillRect(x, y, brickW, 4);
        }
      }

      // Concrete top cornice & lower kickplate with soft contact shadow
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, 1024, 44);
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 448, 1024, 64);
      const topShadow = ctx.createLinearGradient(0, 44, 0, 78);
      topShadow.addColorStop(0, 'rgba(0,0,0,0.42)');
      topShadow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topShadow;
      ctx.fillRect(0, 44, 1024, 34);

      // Soft spray-paint mist background cloud
      const spray = ctx.createRadialGradient(512, 260, 40, 512, 260, 390);
      spray.addColorStop(0, 'rgba(255,255,255,0.22)');
      spray.addColorStop(0.6, 'rgba(15,23,42,0.16)');
      spray.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = spray;
      ctx.fillRect(80, 50, 864, 400);

      // Vibrant layered street-art shapes
      ctx.fillStyle = m.c1;
      ctx.beginPath();
      ctx.arc(265, 256, 122, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 10;
      ctx.stroke();

      ctx.fillStyle = m.c2;
      ctx.beginPath();
      ctx.moveTo(420, 392);
      ctx.lineTo(615, 108);
      ctx.lineTo(820, 392);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lightning bolt motif
      ctx.fillStyle = m.c3;
      ctx.beginPath();
      ctx.moveTo(835, 122);
      ctx.lineTo(936, 122);
      ctx.lineTo(890, 232);
      ctx.lineTo(962, 232);
      ctx.lineTo(850, 392);
      ctx.lineTo(882, 268);
      ctx.lineTo(818, 268);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bold 3D wildstyle graffiti lettering with yellow-white gradient fill
      ctx.font = '900 italic 104px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      ctx.fillText(m.text, 504, 286);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 18;
      ctx.strokeText(m.text, 492, 272);
      const tGrad = ctx.createLinearGradient(0, 215, 0, 325);
      tGrad.addColorStop(0, '#ffffff');
      tGrad.addColorStop(0.55, '#fef08a');
      tGrad.addColorStop(1, m.c1);
      ctx.fillStyle = tGrad;
      ctx.fillText(m.text, 492, 272);

      // Wheatpaste street poster on left
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(32, 122, 92, 128);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 5;
      ctx.strokeRect(32, 122, 92, 128);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(44, 136, 68, 36);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(44, 186, 68, 12);
      ctx.fillRect(44, 210, 48, 12);

      tex.wrapU = Texture.WRAP_ADDRESSMODE;
      tex.wrapV = Texture.CLAMP_ADDRESSMODE;
      tex.update();
      this.wallMaterials.push(this._createTexturedMat(`wallMat_${idx}`, tex, 0.86, 0.03));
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
    tctx.fillStyle = '#22d3ee';
    tctx.fillRect(0, 118, 512, 12);
    tctx.fillStyle = '#facc15';
    tctx.fillRect(0, 236, 512, 10);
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
      { wall: '#df7a57', trim: '#7c2d12', win: '#1e3a5f', glow: '#fef08a' }, // Sunlit terracotta
      { wall: '#e8c796', trim: '#78350f', win: '#0f2942', glow: '#fde68a' }, // Warm sandstone
      { wall: '#5c95c4', trim: '#1e3a8a', win: '#0f172a', glow: '#bae6fd' }, // Urban sky-blue
      { wall: '#d2738c', trim: '#831843', win: '#1e293b', glow: '#fbcfe8' }, // Coral loft
      { wall: '#5eb09c', trim: '#134e4a', win: '#0f172a', glow: '#a7f3d0' }, // Mint stucco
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
          ctx.fillStyle = isLit ? f.glow : f.win;
          ctx.fillRect(wx, wy, 38, 36);
          if (!isLit) {
            ctx.fillStyle = 'rgba(186,230,253,0.34)';
            ctx.fillRect(wx + 4, wy + 4, 12, 26);
          }
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 3;
          ctx.strokeRect(wx, wy, 38, 36);
          ctx.beginPath();
          ctx.moveTo(wx + 19, wy);
          ctx.lineTo(wx + 19, wy + 36);
          ctx.stroke();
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

      for (let x = 0; x < 256; x += 16) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(x, 16, 6, 224);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(x + 6, 16, 4, 224);
      }

      ctx.fillStyle = c.dark;
      ctx.fillRect(0, 0, 256, 18);
      ctx.fillRect(0, 238, 256, 18);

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
    wctx.strokeStyle = '#1e293b';
    wctx.lineWidth = 6;
    wctx.strokeRect(4, 4, 504, 248);
    wctx.beginPath();
    wctx.moveTo(256, 0);
    wctx.lineTo(256, 256);
    wctx.stroke();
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
    wctx.strokeStyle = '#0f172a';
    wctx.lineWidth = 8;
    wctx.strokeRect(8, 76, 496, 92);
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

import type { Scene } from '@babylonjs/core/scene';
import { SceneLoader } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Skeleton } from '@babylonjs/core/Bones/skeleton';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Material } from '@babylonjs/core/Materials/material';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial';
import { PBRBaseMaterial } from '@babylonjs/core/Materials/PBR/pbrBaseMaterial';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { CurvedWorldPlugin } from './CurvedWorldPlugin';

export type ModelKey =
  | 'kai'
  | 'mia'
  | 'leo'
  | 'hana'
  | 'zoe'
  | 'rex'
  | 'chaser'
  | 'drone'
  | 'train'
  | 'train_yellow'
  | 'train_blue'
  | 'train_ramp'
  | 'barrier_low'
  | 'barrier_jump'
  | 'barrier_cement';

export const MODEL_FILES: Readonly<Record<ModelKey, string>> = {
  kai: 'kai.glb',
  mia: 'mia.glb',
  leo: 'leo.glb',
  hana: 'hana.glb',
  zoe: 'zoe.glb',
  rex: 'rex.glb',
  chaser: 'chaser.glb',
  drone: 'drone.glb',
  train: 'train.glb',
  train_yellow: 'train_yellow.glb',
  train_blue: 'train_blue.glb',
  train_ramp: 'train_ramp.glb',
  barrier_low: 'barrier_low.glb',
  barrier_jump: 'barrier_jump.glb',
  barrier_cement: 'barrier_cement.glb',
};

export interface InstantiateOptions {
  /** Clone meshes independently instead of GPU instancing (recommended for skinned rigs & per-instance materials). Default: true */
  doNotInstantiate?: boolean;
  /** Enable smooth animation blending on all returned AnimationGroups. Default: true */
  enableBlending?: boolean;
  /** AnimationGroup blendingSpeed when enableBlending is true. Default: 0.15 */
  blendingSpeed?: number;
  /** Optional ShadowGenerator to register all non-empty meshes as shadow casters. */
  shadowGen?: ShadowGenerator | null;
}

export interface InstantiatedModel {
  root: TransformNode;
  meshes: AbstractMesh[];
  animationGroups: AnimationGroup[];
  skeletons: Skeleton[];
  getAnimation(name: string): AnimationGroup | undefined;
  stopAllAnimations(): void;
  dispose(): void;
}

const sceneLoaders = new WeakMap<Scene, AssetLoader>();

export class AssetLoader {
  private scene: Scene;
  private containers = new Map<string, AssetContainer>();
  private convertedMaterials = new Set<StandardMaterial>();

  constructor(scene: Scene) {
    this.scene = scene;
    sceneLoaders.set(scene, this);
  }

  /** Retrieve the AssetLoader registered for a Babylon Scene (no constructor plumbing required). */
  static getForScene(scene: Scene): AssetLoader | null {
    return sceneLoaders.get(scene) ?? null;
  }

  /** Preload all standard game .glb models from relative `./models/` (GitHub Pages safe). */
  async preloadAll(keys?: readonly ModelKey[]): Promise<void> {
    const list: readonly ModelKey[] = keys ?? (Object.keys(MODEL_FILES) as ModelKey[]);
    await Promise.allSettled(
      list.map(async (key) => {
        try {
          await this.loadModel(key, MODEL_FILES[key]);
        } catch {
          // Optional or not-yet-exported .glb falls back gracefully via has(key) === false
        }
      })
    );
  }

  /** Load a single .glb model from `./models/<fileName>` and convert its PBR materials to Stylized CurvedWorld StandardMaterials. */
  async loadModel(key: string, fileName: string): Promise<AssetContainer | null> {
    const existing = this.containers.get(key);
    if (existing) return existing;

    const container = await SceneLoader.LoadAssetContainerAsync('./models/', fileName, this.scene);
    this._convertContainerMaterials(container);
    this.containers.set(key, container);
    return container;
  }

  has(key: string): boolean {
    return this.containers.has(key);
  }

  /** Instantiate a preloaded .glb container into the scene with independent root, skeleton & AnimationGroups. */
  instantiate(
    key: string,
    namePrefix: string,
    options: InstantiateOptions = {}
  ): InstantiatedModel | null {
    const container = this.containers.get(key);
    if (!container) return null;

    const doNotInstantiate = options.doNotInstantiate ?? true;
    const enableBlending = options.enableBlending ?? true;
    const blendingSpeed = options.blendingSpeed ?? 0.15;

    const entries = container.instantiateModelsToScene(
      (sourceName) => `${namePrefix}_${sourceName}`,
      false,
      { doNotInstantiate }
    );

    const root = new TransformNode(`${namePrefix}_root`, this.scene);
    const meshes: AbstractMesh[] = [];

    for (const node of entries.rootNodes) {
      node.parent = root;
      if ('getChildMeshes' in node && typeof node.getChildMeshes === 'function') {
        const children = node.getChildMeshes(false);
        for (const m of children) {
          meshes.push(m);
        }
      }
      if ('getTotalVertices' in node) {
        meshes.push(node as AbstractMesh);
      }
    }

    // Deduplicate meshes and configure shadow casters / receiveShadows
    const uniqueMeshes = Array.from(new Set(meshes));
    for (const m of uniqueMeshes) {
      if (m.getTotalVertices() > 0) {
        m.receiveShadows = true;
        options.shadowGen?.addShadowCaster(m);
      }
    }

    const animationGroups = entries.animationGroups;
    for (const ag of animationGroups) {
      ag.stop();
      if (enableBlending) {
        ag.enableBlending = true;
        ag.blendingSpeed = blendingSpeed;
      }
    }

    const animMap = new Map<string, AnimationGroup>();
    for (const ag of animationGroups) {
      // Strip namePrefix if Babylon prefixed the group name
      const rawName = ag.name.startsWith(`${namePrefix}_`)
        ? ag.name.slice(namePrefix.length + 1)
        : ag.name;
      animMap.set(rawName, ag);
      animMap.set(rawName.toLowerCase(), ag);
      animMap.set(ag.name, ag);
    }

    return {
      root,
      meshes: uniqueMeshes,
      animationGroups,
      skeletons: entries.skeletons,
      getAnimation(name: string): AnimationGroup | undefined {
        return animMap.get(name) ?? animMap.get(name.toLowerCase());
      },
      stopAllAnimations(): void {
        for (const ag of animationGroups) {
          ag.stop();
        }
      },
      dispose(): void {
        for (const ag of animationGroups) {
          ag.stop();
          ag.dispose();
        }
        for (const skel of entries.skeletons) {
          skel.dispose();
        }
        // Preserve shared converted materials & textures on the container!
        root.dispose(false, false);
      },
    };
  }

  /**
   * Convert glTF PBRMaterials inside an AssetContainer into stylized StandardMaterials
   * with CurvedWorldPlugin attached (cel + Fresnel rim + curved horizon, zero dark PBR/IBL issues).
   */
  private _convertContainerMaterials(container: AssetContainer): void {
    const remap = new Map<Material, StandardMaterial>();

    const convertOne = (mat: Material): StandardMaterial => {
      const cached = remap.get(mat);
      if (cached) return cached;

      if (mat instanceof StandardMaterial) {
        if (!this.convertedMaterials.has(mat)) {
          new CurvedWorldPlugin(mat);
          this.convertedMaterials.add(mat);
        }
        remap.set(mat, mat);
        return mat;
      }

      const std = new StandardMaterial(`${mat.name}_stylized`, this.scene);

      if (mat instanceof PBRMaterial || mat instanceof PBRBaseMaterial) {
        const pbr = mat as PBRMaterial;
        const albedo = pbr.albedoColor ? pbr.albedoColor.toGammaSpace() : Color3.White();
        // Crisp sunlit cartoon albedo
        std.diffuseColor = albedo.scale(0.96);

        const isAlphaBlend =
          pbr.transparencyMode === Material.MATERIAL_ALPHABLEND ||
          (typeof pbr.alpha === 'number' && pbr.alpha < 0.98);
        const isAlphaTest =
          pbr.transparencyMode === Material.MATERIAL_ALPHATEST ||
          pbr.transparencyMode === Material.MATERIAL_ALPHATESTANDBLEND;

        if (pbr.albedoTexture) {
          std.diffuseTexture = pbr.albedoTexture;
          std.diffuseTexture.hasAlpha = isAlphaBlend || isAlphaTest || !!pbr.useAlphaFromAlbedoTexture;
        }

        const em = pbr.emissiveColor ?? Color3.Black();
        const emSum = em.r + em.g + em.b;
        if (emSum > 0.015 || pbr.emissiveTexture) {
          const emIntensity = pbr.emissiveIntensity ?? 1.0;
          const emGamma = em.toGammaSpace().scale(emIntensity);
          std.emissiveColor = new Color3(
            Math.min(1, emGamma.r),
            Math.min(1, emGamma.g),
            Math.min(1, emGamma.b)
          );
          if (pbr.emissiveTexture) {
            std.emissiveTexture = pbr.emissiveTexture;
          }
        } else {
          // Bright sunny cartoon fill so faces & street outfits never look muddy or gray
          std.emissiveColor = std.diffuseColor.scale(0.24);
        }

        const roughness = typeof pbr.roughness === 'number' ? pbr.roughness : 0.65;
        const metallic = typeof pbr.metallic === 'number' ? pbr.metallic : 0.0;
        if (roughness < 0.35 || metallic > 0.5) {
          const spec = roughness < 0.25 ? 0.42 : 0.28;
          std.specularColor = new Color3(spec, spec, spec);
          std.specularPower = roughness < 0.25 ? 64 : 36;
        } else {
          std.specularColor = new Color3(0.06, 0.06, 0.06);
          std.specularPower = 20;
        }

        if (isAlphaBlend) {
          std.alpha = pbr.alpha;
          std.useAlphaFromDiffuseTexture = !!std.diffuseTexture?.hasAlpha;
          std.transparencyMode = Material.MATERIAL_ALPHABLEND;
        } else if (isAlphaTest) {
          std.alpha = 1.0;
          std.useAlphaFromDiffuseTexture = !!std.diffuseTexture?.hasAlpha;
          std.alphaCutOff = typeof pbr.alphaCutOff === 'number' ? pbr.alphaCutOff : 0.4;
          std.transparencyMode = Material.MATERIAL_ALPHATEST;
        } else {
          std.alpha = 1.0;
          std.useAlphaFromDiffuseTexture = false;
          std.transparencyMode = Material.MATERIAL_OPAQUE;
        }

        std.backFaceCulling = pbr.backFaceCulling;
      } else {
        std.diffuseColor = new Color3(0.85, 0.85, 0.85);
        std.emissiveColor = new Color3(0.09, 0.09, 0.09);
        std.specularColor = Color3.Black();
        std.transparencyMode = Material.MATERIAL_OPAQUE;
      }

      new CurvedWorldPlugin(std);
      this.convertedMaterials.add(std);
      remap.set(mat, std);
      return std;
    };

    for (const mesh of container.meshes) {
      if (!mesh.material) continue;
      if (mesh.material instanceof MultiMaterial) {
        mesh.material.subMaterials = mesh.material.subMaterials.map((sub) =>
          sub ? convertOne(sub) : null
        );
      } else {
        mesh.material = convertOne(mesh.material);
      }
    }

    // Replace container's material list & dispose old PBR materials (keep transferred textures alive!)
    const newMaterials: Material[] = [];
    for (const mat of container.materials) {
      const converted = remap.get(mat);
      if (converted && converted !== mat) {
        newMaterials.push(converted);
        mat.dispose(true, false);
      } else {
        newMaterials.push(mat);
      }
    }
    container.materials = newMaterials;
  }

  dispose(): void {
    for (const container of this.containers.values()) {
      container.dispose();
    }
    this.containers.clear();
    this.convertedMaterials.clear();
    sceneLoaders.delete(this.scene);
  }
}

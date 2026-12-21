import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { Material } from '@babylonjs/core/Materials/material';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';

export const CurvedWorldState = {
  enabled: true,
  originZ: 0,
  curveY: 0.0016,
  curveX: 0,
  time: 0,

  update(dt: number, playerZ: number): void {
    this.originZ = playerZ;
    this.time += dt;
    // Gentle horizon sway between -0.0008 and +0.0008
    this.curveX = Math.sin(this.time * 0.18) * 0.0008;
  },
};

export class CurvedWorldPlugin extends MaterialPluginBase {
  constructor(material: Material) {
    super(material, 'CurvedWorld', 200, { CURVED_WORLD: false });
    this._enable(true);
  }

  override getClassName(): string {
    return 'CurvedWorldPlugin';
  }

  override prepareDefines(defines: MaterialDefines): void {
    defines['CURVED_WORLD'] = CurvedWorldState.enabled;
  }

  override getUniforms(): {
    ubo: Array<{ name: string; size: number; type: string }>;
    vertex: string;
  } {
    return {
      ubo: [
        { name: 'curveOriginZ', size: 1, type: 'float' },
        { name: 'curveY', size: 1, type: 'float' },
        { name: 'curveX', size: 1, type: 'float' },
      ],
      vertex: `
        #ifdef CURVED_WORLD
          uniform float curveOriginZ;
          uniform float curveY;
          uniform float curveX;
        #endif
      `,
    };
  }

  override bindForSubMesh(uniformBuffer: UniformBuffer): void {
    if (CurvedWorldState.enabled) {
      uniformBuffer.updateFloat('curveOriginZ', CurvedWorldState.originZ);
      uniformBuffer.updateFloat('curveY', CurvedWorldState.curveY);
      uniformBuffer.updateFloat('curveX', CurvedWorldState.curveX);
    }
  }

  override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') {
      return {
        CUSTOM_VERTEX_UPDATE_WORLDPOS: `
          #ifdef CURVED_WORLD
            float cw_d = max(0.0, worldPos.z - curveOriginZ);
            worldPos.y -= curveY * cw_d * cw_d;
            worldPos.x += curveX * cw_d * cw_d;
          #endif
        `,
      };
    }
    return null;
  }
}

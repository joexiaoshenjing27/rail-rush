import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { Material } from '@babylonjs/core/Materials/material';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';

export const CurvedWorldState = {
  enabled: true,
  originZ: 0,
  curveY: 0.0014,
  curveX: 0,
  time: 0,

  update(dt: number, playerZ: number): void {
    this.originZ = playerZ;
    this.time += dt;
    // Gentle horizon sway between -0.0007 and +0.0007
    this.curveX = Math.sin(this.time * 0.16) * 0.0007;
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
    // Pack all curve parameters into a single vec4 for guaranteed 16-byte std140 UBO alignment
    // across all WebGL2 drivers and materials (both solid-colored and textured).
    return {
      ubo: [{ name: 'uCurveParams', size: 4, type: 'vec4' }],
      vertex: `
        #ifdef CURVED_WORLD
          uniform vec4 uCurveParams;
        #endif
      `,
    };
  }

  override bindForSubMesh(uniformBuffer: UniformBuffer): void {
    if (CurvedWorldState.enabled) {
      uniformBuffer.updateFloat4(
        'uCurveParams',
        CurvedWorldState.originZ,
        CurvedWorldState.curveY,
        CurvedWorldState.curveX,
        0.0
      );
    }
  }

  override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') {
      return {
        CUSTOM_VERTEX_UPDATE_WORLDPOS: `
          #ifdef CURVED_WORLD
            float cw_d = max(0.0, worldPos.z - uCurveParams.x);
            float cw_d2 = cw_d * cw_d;
            worldPos.y -= uCurveParams.y * cw_d2;
            worldPos.x += uCurveParams.z * cw_d2;
          #endif
        `,
      };
    }
    return null;
  }
}

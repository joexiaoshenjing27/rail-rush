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

    if (shaderType === 'fragment') {
      return {
        CUSTOM_FRAGMENT_BEFORE_FOG: `
          #if defined(CURVED_WORLD) && defined(NORMAL) && defined(LIGHT0)
            // Stylized sunlit cartoon cel-ramp (warm key vs cool saturated shadow) + crisp Fresnel rim
            vec3 cw_sunDir = normalize(vec3(0.45, 0.82, -0.35));
            float cw_ndotl = dot(normalW, cw_sunDir);
            float cw_lit = smoothstep(-0.18, 0.28, cw_ndotl);
            vec3 cw_tint = mix(vec3(0.84, 0.88, 0.98), vec3(1.06, 1.03, 0.96), cw_lit);
            color.rgb *= cw_tint;

            float cw_ndotv = clamp(dot(normalW, viewDirectionW), 0.0, 1.0);
            float cw_rim = pow(1.0 - cw_ndotv, 3.2) * (0.35 + 0.65 * cw_lit);
            color.rgb += vec3(0.20, 0.23, 0.28) * cw_rim;

            float cw_luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
            color.rgb = clamp(mix(vec3(cw_luma), color.rgb, 1.12), 0.0, 1.0);
          #endif
        `,
      };
    }

    return null;
  }
}

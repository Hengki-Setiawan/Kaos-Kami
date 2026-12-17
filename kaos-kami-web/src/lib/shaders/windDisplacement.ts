/**
 * Wind displacement shader — injeksi vertex/fragment via onBeforeCompile.
 * Uniforms `sharedWindUniforms` dibagi by-reference sehingga update per-frame
 * tidak memicu recompile material WebGL.
 *
 * Upgrade startup cloth wave:
 * - Multi-gust envelope breathing (gelombang angin datang bertahap, bukan osilasi mekanis datar)
 * - Traveling wave + secondary diagonal fabric ripple pada tepi hem/lengan (`pow(windWeight, 1.35)`)
 * - Pinning kerah & dada tengah tetap stabil untuk presisi proyeksi DTF
 */
export const sharedWindUniforms = {
  uWindDir: { value: null as unknown as { x: number; y: number; z: number } },
  uGust: { value: 0.6 },
};

export interface WindApplyOpts {
  strength: number;
  /** Vektor arah gerak udara (lihat windDirectionToVec). Default (0,0,-1). */
  dir?: { x: number; y: number; z: number };
}

export function applyWindToMaterial(
  material: any,
  windStrength: number | WindApplyOpts
) {
  const opts: WindApplyOpts =
    typeof windStrength === "number" ? { strength: windStrength } : windStrength;
  if (opts.dir) {
    sharedWindUniforms.uWindDir.value = opts.dir;
  } else if (!sharedWindUniforms.uWindDir.value) {
    // Default malas: depan→belakang (hindari import three di modul shader murni).
    sharedWindUniforms.uWindDir.value = { x: 0, y: 0, z: -1 };
  }
  // Guard inject ganda (StrictMode dev / apply ulang material sama).
  if (material.userData.windInjectedV2) return material;
  const prevCacheKey = typeof material.customProgramCacheKey === "function" ? material.customProgramCacheKey.bind(material) : null;
  material.customProgramCacheKey = () => `${prevCacheKey ? prevCacheKey() : "std"}-windv2`;
  material.userData.windInjectedV2 = true;
  const prevOnBeforeCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader: any) => {
    if (typeof prevOnBeforeCompile === "function") {
      prevOnBeforeCompile.call(material, shader);
    }
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uWindStrength = { value: opts.strength };
    shader.uniforms.uWindDir = sharedWindUniforms.uWindDir as never;
    shader.uniforms.uGust = sharedWindUniforms.uGust as never;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      `#include <common>\nuniform float uTime;\nuniform float uWindStrength;\nuniform vec3 uWindDir;\nuniform float uGust;\nattribute float windWeight;\nvarying float vWindRipple;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
{
  float g = uWindStrength * uGust;
  float edgeMask = pow(clamp(windWeight, 0.0, 1.0), 1.35);
  float gustEnv = 0.65 + 0.35 * sin(uTime * 0.9 + position.x * 2.2);
  float w1 = sin(uTime * 2.8 - dot(position.xy, vec2(4.2, 5.5)));
  float w2 = sin(uTime * 5.2 + position.y * 10.5 - position.x * 7.5) * 0.42;
  float wave = (w1 + w2) * gustEnv;
  vec3 flutter = uWindDir * wave * edgeMask * 0.072 * g;
  flutter.y += w2 * edgeMask * 0.022 * g;
  flutter.x += sin(uTime * 2.3 + position.y * 6.0) * edgeMask * 0.014 * g;
  transformed += flutter;
  vWindRipple = (w1 + w2 * 1.4) * gustEnv * edgeMask * g;
}`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>\nvarying float vWindRipple;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>\ndiffuseColor.rgb *= (1.0 + clamp(vWindRipple, -1.0, 1.0) * 0.11);`
    );
    material.userData.shader = shader;
  };
  material.needsUpdate = true;
  return material;
}

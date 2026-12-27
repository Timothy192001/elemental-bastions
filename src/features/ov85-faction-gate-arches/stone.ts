// The one material of all the gates: cut stone, enamel and cast bronze told apart by the fourth byte of a corner's colour.
// It lies on the standard shader, so sun, shadow, sky and haze fall on it as on everything else; its grain is the ground's
// own two textures, which are there already.
import * as THREE from 'three'
import { rockDetail } from '../../game/nature.ts'

export function gateMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ name: 'arena-gates', vertexColors: true, roughness: 0.84, metalness: 1 })
  const grain = rockDetail()
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, grain)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGateAt;\nvarying vec3 vGateN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGateAt = (modelMatrix * vec4(position, 1.0)).xyz;\nvGateN = mat3(modelMatrix) * normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGateAt;
        varying vec3 vGateN;
        uniform sampler2D tRock;
        uniform sampler2D tPatch;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gateBronze = smoothstep(0.6, 0.9, vColor.a);
        float gateEnamel = smoothstep(0.2, 0.4, vColor.a) - gateBronze;
        diffuseColor.a = opacity;
        vec3 gateUp = normalize(vGateN);
        {
          vec3 w = pow(abs(gateUp), vec3(4.0));
          w /= w.x + w.y + w.z;
          vec3 p = vGateAt * 0.36;
          float grit = dot(texture2D(tRock, p.zy).rgb * w.x + texture2D(tRock, p.xz).rgb * w.y + texture2D(tRock, p.xy).rgb * w.z, vec3(0.3, 0.59, 0.11));
          float across = abs(gateUp.x) > abs(gateUp.z) ? vGateAt.z : vGateAt.x;
          float bed = texture2D(tPatch, vec2(across * 0.07, vGateAt.y * 0.05)).r;
          // rain has run down the stone
          float run = smoothstep(0.55, 0.8, texture2D(tPatch, vec2(across * 0.31, vGateAt.y * 0.02)).r) * (1.0 - w.y);
          float worn = clamp(0.62 + grit * 1.6, 0.6, 1.3) * mix(0.9, 1.1, bed) * (1.0 - 0.2 * run);
          diffuseColor.rgb *= mix(worn, 1.0, 0.7 * gateEnamel + 0.5 * gateBronze);
          // and left the bronze green where it stays wet
          float green = gateBronze * smoothstep(0.42, 0.72, bed + 0.3 * run - 0.25 * gateUp.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.27, 0.21), 0.45 * green);
          gateBronze *= 1.0 - 0.5 * green;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.36, gateEnamel), 0.4, gateBronze);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= gateBronze * 0.86;')
      // the pale court throws the day back at them: two of the four always have the sun behind them
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat gateBack = 1.0 - smoothstep(-0.2, 0.9, gateUp.y);\nreflectedLight.indirectDiffuse *= 1.0 + 0.85 * gateBack;\nreflectedLight.indirectSpecular *= 1.0 + 0.7 * gateBack;')
  }
  material.customProgramCacheKey = () => 'ov85-gates'
  return material
}

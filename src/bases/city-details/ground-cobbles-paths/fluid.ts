// What runs in the channels: clear water, a rocky stream, cooled magma or drifting mist. A standard material with a few
// lines added, so it keeps the scene's light, reflections and fog. Everything moves by one clock.
import * as THREE from 'three'
import type { ChannelKind, ThemeConfig } from './theme.ts'

export interface FluidUniforms {
  uCdTime: { value: number }
}

const KIND: Record<ChannelKind, number> = { water: 0, stream: 1, magma: 2, mist: 3 }

// `aFlow`: metres across from the middle, metres along, 0..1 nearness to the bank, 0..1 how much it is falling.
const PARS = /* glsl */ `
uniform float uCdTime;
uniform vec3 uCdDeep;
uniform vec3 uCdLight;
varying vec4 vFlow;
float cdHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cdNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cdHash(i), cdHash(i + vec2(1.0, 0.0)), f.x), mix(cdHash(i + vec2(0.0, 1.0)), cdHash(i + 1.0), f.x), f.y);
}
#if CD_KIND == 2
vec2 cdPlates(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); float a = 8.0; float b = 8.0; float id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(cdHash(i + g), cdHash(i + g + 19.7));
    o = 0.5 + 0.34 * sin(uCdTime * 0.16 + 6.283 * o);
    float d = length(g + o - f);
    if (d < a) { b = a; a = d; id = cdHash(i + g + 7.1); } else if (d < b) b = d;
  }
  return vec2(b - a, id);
}
#endif
`

const COLOR = /* glsl */ `#include <color_fragment>
  float cdBank = vFlow.z; float cdFall = vFlow.w;
#if CD_KIND <= 1
  float cdSpeed = CD_KIND == 1 ? 1.1 : 0.42;
  vec2 cdA = vec2(vFlow.x, vFlow.y - uCdTime * cdSpeed * (1.0 + cdFall * 2.0));
  float cdSwell = cdNoise(cdA * 1.7) + 0.5 * cdNoise(cdA * 4.1 + uCdTime * 0.3);
  vec2 cdW = vec2(vFlow.x, vFlow.y - uCdTime * cdSpeed * 0.5) * 2.6;
  cdW += 0.7 * vec2(cdNoise(cdW + uCdTime * 0.5), cdNoise(cdW.yx - uCdTime * 0.4));
  float cdCaustic = pow(1.0 - abs(2.0 * cdNoise(cdW * 1.4) - 1.0), 9.0);
  float cdFoam = smoothstep(0.72, 1.0, cdBank + 0.35 * cdNoise(cdA * 6.0) - 0.12);
  cdFoam = max(cdFoam * (CD_KIND == 1 ? 0.7 : 0.38), cdFall * smoothstep(0.3, 0.75, cdNoise(vec2(vFlow.x * 9.0, cdA.y * 2.2))));
  diffuseColor.rgb = mix(uCdDeep, uCdLight, clamp(0.12 + 0.3 * cdSwell * cdBank + 0.55 * cdCaustic, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.97, 0.98), cdFoam);
  diffuseColor.a = mix(0.74 - 0.2 * cdBank, 0.93, cdFoam);
#elif CD_KIND == 2
  vec2 cdA = vec2(vFlow.x, vFlow.y - uCdTime * 0.035);
  vec2 cdP = cdPlates(cdA * 1.5 + 0.35 * cdNoise(cdA * 3.0));
  float cdCrack = 1.0 - smoothstep(0.012, 0.05 + 0.1 * cdNoise(cdA * 1.3 + 4.0), cdP.x);
  float cdHeat = cdCrack * smoothstep(0.12, 0.8, cdNoise(cdA * 0.75 + uCdTime * 0.1)) * (1.0 - 0.5 * cdBank);
  float cdCrust = cdNoise(cdA * 14.0) * 0.6 + cdNoise(cdA * 31.0) * 0.4;
  diffuseColor.rgb = uCdDeep * (0.5 + 1.7 * cdCrust + 1.1 * cdP.y);
#else
  vec2 cdA = vec2(vFlow.x * 0.7 + sin(uCdTime * 0.13) * 0.4, vFlow.y * 0.42 - uCdTime * 0.17);
  float cdVeil = cdNoise(cdA * 1.3 + cdNoise(cdA * 2.0 + uCdTime * 0.09)) * 0.65 + cdNoise(cdA * 3.7 - uCdTime * 0.11) * 0.35;
  diffuseColor.rgb = mix(uCdDeep, uCdLight, cdVeil);
  diffuseColor.a = 0.5 * smoothstep(0.32, 0.85, cdVeil) * (1.0 - smoothstep(0.55, 1.0, cdBank));
#endif
`

const NORMAL = /* glsl */ `#include <normal_fragment_maps>
#if CD_KIND <= 2
{
#if CD_KIND == 2
  float cdH = min(cdP.x, 0.2) * 0.22 + cdCrust * 0.018;
#else
  float cdH = cdSwell * (CD_KIND == 1 ? 0.07 : 0.045);
#endif
  vec3 cdDx = dFdx(-vViewPosition); vec3 cdDy = dFdy(-vViewPosition);
  vec3 cdR1 = cross(cdDy, normal); vec3 cdR2 = cross(normal, cdDx);
  float cdDet = dot(cdDx, cdR1);
  vec3 cdG = sign(cdDet) * (dFdx(cdH) * cdR1 + dFdy(cdH) * cdR2);
  normal = normalize(abs(cdDet) * normal - cdG + normal * 1e-9);
}
#endif
`

const GLOW = /* glsl */ `#include <emissivemap_fragment>
#if CD_KIND == 2
  totalEmissiveRadiance += mix(uCdLight * vec3(0.8, 0.45, 0.3), uCdLight + vec3(0.3, 0.32, 0.08), cdHeat * cdHeat) * cdHeat * 2.4;
#endif
`

export function fluidMaterial(t: ThemeConfig, uniforms: FluidUniforms): THREE.MeshStandardMaterial {
  const kind = t.channel
  const solid = kind === 'magma'
  const m = new THREE.MeshStandardMaterial({
    name: `cd-${kind}`,
    roughness: kind === 'magma' ? 0.86 : kind === 'mist' ? 1 : 0.2,
    metalness: 0,
    transparent: !solid,
    depthWrite: solid,
    side: kind === 'mist' ? THREE.DoubleSide : THREE.FrontSide,
  })
  m.defines = { ...m.defines, CD_KIND: KIND[kind] }
  const deep = { value: new THREE.Color(t.palette.fluid[0]) }
  const light = { value: new THREE.Color(t.palette.fluid[1]) }
  m.onBeforeCompile = (s) => {
    s.uniforms.uCdTime = uniforms.uCdTime
    s.uniforms.uCdDeep = deep
    s.uniforms.uCdLight = light
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFlow;\nvarying vec4 vFlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <emissivemap_fragment>', GLOW)
      // a bright sky's mirror image would hide the bed
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 0.3;')
  }
  m.customProgramCacheKey = () => `eb-cd-fluid-${kind}`
  return m
}

// The kerbs' surfaces: ice one looks into, basalt that glows where it is near the melt, banded rock, veined marble. Lines
// put into three's standard material, so sun, lamps, shadows, sky and fog stay the scene's. No picture is read.
import * as THREE from 'three'
import type { AccentKind, AccentLook } from './looks.ts'

/** `aBrim`: 1 where the liquid touches the kerb, 0 on its outer side. */
export const BRIM = 'aBrim'

const VERTEX = /* glsl */ `#include <common>
attribute float ${BRIM};
varying float vFeBrim;
varying vec3 vFeAt;
varying vec3 vFeUp;`

const AT = /* glsl */ `#include <fog_vertex>
  vFeBrim = ${BRIM};
  vFeAt = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vFeUp = mat3(modelMatrix) * objectNormal;`

const PARS = /* glsl */ `#include <common>
varying float vFeBrim;
varying vec3 vFeAt;
varying vec3 vFeUp;
uniform float uFeTime;
uniform vec3 uFeDark;
uniform vec3 uFeLight;
uniform vec3 uFeThird;
float feHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float feNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(feHash(i), feHash(i + vec3(1,0,0)), f.x), mix(feHash(i + vec3(0,1,0)), feHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(feHash(i + vec3(0,0,1)), feHash(i + vec3(1,0,1)), f.x), mix(feHash(i + vec3(0,1,1)), feHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// fine grain fades out before it is smaller than a pixel
float feFine(float size) { return 1.0 - smoothstep(0.25, 0.9, length(fwidth(vFeAt)) / size); }`

/** `color`: after the material's own colour. `last`: right before the light is put out. FE_LOW: phones. */
const LINES: Readonly<Record<AccentKind, { color: string; last?: string }>> = {
  ice: {
    color: /* glsl */ `
  float feTop = smoothstep(0.5, 0.95, vFeUp.y);
  float feGrain = feNoise(vFeAt * 26.0);
  float feFrost = clamp(0.62 * feTop + 0.25 * (1.0 - feTop) * smoothstep(0.24, 0.05, vFeAt.y), 0.0, 1.0) * smoothstep(0.3, 0.68, 0.6 * feNoise(vFeAt * 6.0) + 0.4 * feGrain);
  diffuseColor.rgb = mix(uFeLight * 0.6, uFeThird, feFrost);
  float feRough = mix(roughness, 0.7, feFrost);`,
    last: /* glsl */ `
  {
    vec3 feN = inverseTransformDirection(normal, viewMatrix);
    vec3 feV = normalize(cameraPosition - vFeAt);
    float feFace = clamp(dot(feN, feV), 0.0, 1.0);
    // the ray goes on inside, and meets cracks and clouds of air at several depths
    vec3 feIn = refract(-feV, feN, 0.763);
    float feCrack = 0.0;
    float feCloud = 0.0;
#ifdef FE_LOW
    const int feLooks = 1;
#else
    const int feLooks = 3;
#endif
    for (int i = 0; i < feLooks; i++) {
      vec3 p = vFeAt * 2.6 + feIn * (0.25 + 0.5 * float(i));
      float n = feNoise(p * 1.4 + float(i) * 7.0);
      vec3 way = i == 0 ? vec3(0.62, 0.55, 0.56) : i == 1 ? vec3(-0.71, 0.31, 0.63) : vec3(0.18, 0.83, -0.53);
      float sheet = abs(fract(dot(p, way) * 0.8 + n * 0.5) - 0.5);
      feCrack += (1.0 - smoothstep(0.006, 0.035, sheet)) * smoothstep(0.38, 0.6, n) * (1.0 - 0.28 * float(i));
      feCloud += smoothstep(0.5, 0.85, feNoise(p * 4.0 + 3.0));
    }
    feCrack = min(1.0, feCrack * 0.7);
    feCloud /= float(feLooks);
    vec3 feLit = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.04));
    vec3 feBody = mix(mix(uFeLight, uFeDark, 0.25 + 0.6 * feFace), uFeThird, 0.25 * feCloud + 0.5 * feCrack) * feLit;
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
    // the sky seen through it, split a little into its colours
#ifdef FE_LOW
    vec3 feBack = textureCubeUV(envMap, envMapRotation * feIn, 0.3).rgb;
#else
    vec3 feBack = vec3(textureCubeUV(envMap, envMapRotation * refract(-feV, feN, 0.79), 0.22).r,
      textureCubeUV(envMap, envMapRotation * feIn, 0.22).g, textureCubeUV(envMap, envMapRotation * refract(-feV, feN, 0.73), 0.22).b);
#endif
    feBody = mix(feBody, feBack * envMapIntensity * mix(uFeLight, vec3(1.0), 0.3) + 0.4 * feBody, 0.4 * (1.0 - feCrack));
#endif
    vec3 feShine = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
    float feRim = pow(1.0 - feFace, 4.0);
    // single crystals of the frost catch the light as the eye moves
    float feSpark = smoothstep(0.9, 0.97, feNoise(vFeAt * 60.0 + feV * 3.0)) * feFrost * feFine(0.016);
    outgoingLight = mix(feBody + feShine * (1.0 + 1.5 * feRim), diffuseColor.rgb * feLit + feShine, feFrost) + feLit * feSpark * 0.5;
  }`,
  },
  basalt: {
    color: /* glsl */ `
  vec3 feP = vFeAt * vec3(3.1, 2.2, 3.1);
  float feBig = feNoise(feP);
  float feGrain = feNoise(vFeAt * 22.0);
  // cracks: where two humps of noise meet; the nearer the melt, the hotter
  float feRidge = abs(feNoise(feP * 1.7 + 0.6 * feBig) * 2.0 - 1.0);
  float feCrack = 1.0 - smoothstep(0.02, 0.1, feRidge);
  diffuseColor.rgb = mix(uFeDark, uFeLight, 0.25 + 0.5 * feBig * feGrain) * (1.0 - 0.7 * feCrack);
  float feBreath = 0.85 + 0.15 * sin(uFeTime * 0.9 + feBig * 6.0);
  float feNear = vFeBrim * vFeBrim;
  vec3 feGlow = uFeThird * feBreath * (feNear * (0.1 + 1.5 * feCrack) + 0.5 * feCrack * smoothstep(0.25, 0.8, vFeBrim));
  float feRough = mix(roughness, 0.9, feGrain);`,
  },
  strata: {
    color: /* glsl */ `
  // beds laid down one over the other, a little warped, and the lichen that took hold low on them
  float feWarp = feNoise(vFeAt * vec3(1.1, 2.0, 1.1));
  float feBed = vFeAt.y * 13.0 + feWarp * 2.2;
  float feBand = feHash(vec3(floor(feBed), 3.0, 7.0));
  float feSeam = smoothstep(0.0, 0.14, abs(fract(feBed) - 0.5) * 2.0 + 0.0);
  float feGrain = feNoise(vFeAt * 30.0);
  float feTop = smoothstep(0.5, 0.95, vFeUp.y);
  float feMix = mix(feBand, feNoise(vFeAt * 3.0), feTop);
  diffuseColor.rgb = mix(uFeDark, uFeLight, 0.2 + 0.65 * feMix) * (0.84 + 0.3 * feGrain * feFine(0.033)) * mix(0.72 + 0.28 * feSeam, 1.0, feTop);
  float feMoss = smoothstep(0.52, 0.74, feNoise(vFeAt * 4.2) + 0.35 * vFeBrim - 0.5 * vFeAt.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, uFeThird * (0.7 + 0.5 * feGrain), 0.75 * feMoss);
  // grains of mica
  float feMica = smoothstep(0.88, 0.95, feNoise(vFeAt * 55.0)) * (1.0 - feMoss) * feFine(0.018);
  diffuseColor.rgb += 0.25 * uFeLight * feMica;
  float feRough = mix(roughness, 0.3, feMica);`,
  },
  marble: {
    color: /* glsl */ `
  float feWarp = feNoise(vFeAt * 1.6);
  float feFlow = dot(vFeAt, vec3(1.3, 1.9, 0.8)) + 2.4 * feWarp + 0.5 * feNoise(vFeAt * 5.0);
  float feVein = pow(1.0 - abs(sin(feFlow * 2.1)), 7.0) * (0.35 + 0.65 * feNoise(vFeAt * 2.3 + 9.0));
  float feCloud = feNoise(vFeAt * vec3(2.4, 3.4, 2.4) + 4.0);
  diffuseColor.rgb = mix(mix(uFeDark, uFeLight, 0.45 + 0.55 * feCloud), uFeThird, 0.6 * feVein);
  // light through moving air wanders over it
  float feAir = smoothstep(0.5, 0.8, feNoise(vec3(vFeAt.xz * 0.9 - uFeTime * vec2(0.22, 0.13), uFeTime * 0.08)));
  diffuseColor.rgb *= 0.94 + 0.12 * feAir;
  float feRough = mix(roughness, 0.55, feVein);`,
  },
}

interface ShaderText { vertexShader: string; fragmentShader: string }

function put(text: string, at: string, by: string): string {
  if (!text.includes(at)) throw new Error(`three's standard shader has no ${at} any more`)
  return text.replace(at, () => by)
}

export function accentShader(s: ShaderText, kind: AccentKind): void {
  const { color, last } = LINES[kind]
  s.vertexShader = put(put(s.vertexShader, '#include <common>', VERTEX), '#include <fog_vertex>', AT)
  let f = put(s.fragmentShader, '#include <common>', PARS)
  f = put(f, '#include <color_fragment>', `#include <color_fragment>${color}`)
  f = put(f, '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = feRough;')
  if (kind === 'basalt') f = put(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += feGlow;')
  if (last) f = put(f, '#include <opaque_fragment>', `${last}\n#include <opaque_fragment>`)
  s.fragmentShader = f
}

/** One faction's kerbs. `time` is shared: whoever made it moves it. */
export function accentMaterial(look: AccentLook, low: boolean, time: { value: number }): THREE.MeshStandardMaterial {
  const { kind, colors: [dark, light, third], roughness } = look
  const m = new THREE.MeshStandardMaterial({ name: `eb-accent-${kind}`, roughness, metalness: 0 })
  if (low) m.defines = { ...m.defines, FE_LOW: '' }
  const own = { uFeTime: time, uFeDark: { value: new THREE.Color(dark) }, uFeLight: { value: new THREE.Color(light) }, uFeThird: { value: new THREE.Color(third) } }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own)
    accentShader(s, kind)
  }
  // (materials whose `onBeforeCompile` reads the same would share one program)
  m.customProgramCacheKey = () => `eb-accent-${kind}${low ? '-low' : ''}`
  return m
}

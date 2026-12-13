// City surface looks (Tim: "upgrade the bases"). The cities are built from plain boxes with vertex
// colours (cities.ts); these shader additions give them the detail of real buildings without any new
// textures or triangles: weathered plaster, rows of curved roof tiles, wood grain, and paper windows
// with a wooden lattice. All of it is worked out from the world position, so the merged city meshes
// need no UVs. Each material gets its own program key (three.js would reuse one program otherwise).
import * as THREE from 'three'
import { WINDOW_GLOW } from './city-weather.ts'

type Shader = { vertexShader: string; fragmentShader: string }

const NOISE = /* glsl */ `
float ebcHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float ebcNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(ebcHash(i), ebcHash(i + vec3(1, 0, 0)), f.x), mix(ebcHash(i + vec3(0, 1, 0)), ebcHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(ebcHash(i + vec3(0, 0, 1)), ebcHash(i + vec3(1, 0, 1)), f.x), mix(ebcHash(i + vec3(0, 1, 1)), ebcHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// the horizontal coordinate along a wall (x for walls facing z, z for walls facing x)
float ebcAcross(vec3 wp, vec3 n) { return abs(n.x) > abs(n.z) ? wp.z : wp.x; }
`

/** World position (vCityW), world normal (vCityN) and the part's own height above its base (vCityH). */
function withWorld(shader: Shader): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCityW;\nvarying vec3 vCityN;\nvarying float vCityH;')
    .replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vCityW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vCityN = normalize(mat3(modelMatrix) * normal);
      vCityH = transformed.y;`,
    )
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <common>',
    `#include <common>\nvarying vec3 vCityW;\nvarying vec3 vCityN;\nvarying float vCityH;\n${NOISE}`,
  )
}

function patch(mat: THREE.Material, key: string, edit: (shader: Shader) => void): void {
  mat.onBeforeCompile = (shader) => {
    withWorld(shader)
    edit(shader)
  }
  mat.customProgramCacheKey = () => `eb-city-${key}`
  mat.needsUpdate = true
}

/** Plaster: blotchy, uneven lime wash; dirt splashed up the foot of the wall; rain streaks below the eaves. */
export function plasterLook<M extends THREE.MeshStandardMaterial>(mat: M): M {
  patch(mat, 'plaster', (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        vec3 wp = vCityW;
        vec3 n = normalize(vCityN);
        float blot = ebcNoise(wp * 0.45) * 0.55 + ebcNoise(wp * 2.1) * 0.3 + ebcNoise(wp * 9.0) * 0.15;
        diffuseColor.rgb *= 0.86 + 0.2 * blot;
        if (abs(n.y) < 0.6) {
          // splashed dirt and damp at the foot, ragged at its top edge
          float foot = 1.0 - smoothstep(0.05, 0.9 + 0.6 * ebcNoise(wp * vec3(1.3, 0.0, 1.3) + 3.1), vCityH);
          diffuseColor.rgb *= mix(1.0, 0.58, foot * 0.9);
          // thin streaks where rain ran down
          float a = ebcAcross(wp, n);
          float streak = smoothstep(0.62, 0.92, ebcNoise(vec3(a * 5.5, wp.y * 0.35, a * 0.3)));
          streak *= 0.35 + 0.65 * ebcNoise(vec3(a * 1.2, wp.y * 1.4, 7.0));
          diffuseColor.rgb *= 1.0 - 0.22 * streak;
        }
      }`,
    )
  })
  return mat
}

/**
 * Roof tiles: rows of round channel tiles running straight down each roof face (the way water runs:
 * along the face's own downhill direction), the lower lip of every course in shadow, each tile a
 * little different, with a bump so the channels catch the light. Works on the lathe and cone roofs.
 */
export function roofLook<M extends THREE.MeshStandardMaterial>(mat: M): M {
  patch(mat, 'roof', (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nfloat gRoofTilt;\nvec3 gRoofT;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        gRoofTilt = 0.0;
        gRoofT = vec3(1.0, 0.0, 0.0);
        {
          vec3 wp = vCityW;
          vec3 n = normalize(vCityN);
          vec2 d = n.xz;
          float dl = length(d);
          if (dl > 0.08) {
            d /= dl;
            float across = dot(wp.xz, vec2(-d.y, d.x));
            float along = dot(wp.xz, d) - wp.y * 0.35;
            const float W = 0.3;
            const float L = 0.34;
            float ch = fract(across / W);
            // far off the channels are finer than a pixel: fade to their average instead of shimmering
            float aaA = 1.0 - smoothstep(0.4, 0.9, fwidth(across / W));
            float aaL = 1.0 - smoothstep(0.4, 0.9, fwidth(along / L));
            float prof = mix(0.64, sin(ch * 3.14159), aaA);
            float course = fract(along / L);
            float edge = mix(0.1, smoothstep(0.8, 0.97, course), aaL);
            float tileVar = mix(0.5, ebcHash(floor(vec3(across / W, along / L, 3.0))), aaA * aaL);
            float shade = mix(0.5, 1.07, pow(prof, 0.55)) * (1.0 - 0.38 * edge) * (0.9 + 0.2 * tileVar);
            // weathering: dark patches and lichen, more near the eaves
            float grime = ebcNoise(wp * 0.8) * 0.6 + ebcNoise(wp * 3.0) * 0.4;
            shade *= 0.88 + 0.18 * grime;
            diffuseColor.rgb *= shade;
            gRoofTilt = cos(ch * 3.14159) * 0.55 * (1.0 - edge) * aaA;
            gRoofT = vec3(-d.y, 0.0, d.x);
          }
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (gRoofTilt != 0.0) normal = normalize(normal + (viewMatrix * vec4(gRoofT, 0.0)).xyz * gRoofTilt);`,
      )
  })
  return mat
}

/** Painted wood (pillars, beams, trim): grain and wear. */
export function woodLook<M extends THREE.MeshStandardMaterial>(mat: M): M {
  patch(mat, 'wood', (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        vec3 wp = vCityW;
        float grain = ebcNoise(wp * vec3(2.5, 14.0, 2.5)) * 0.6 + ebcNoise(wp * vec3(14.0, 2.5, 14.0)) * 0.4;
        float wear = ebcNoise(wp * 1.3);
        diffuseColor.rgb *= (0.82 + 0.26 * grain) * (0.92 + 0.12 * wear);
      }`,
    )
  })
  return mat
}

/** Look plan Step 72.2: how lit the windows are (0 day .. 1 dusk; `city-weather.ts` `windowGlow`, set with the time of day). */
export const CITY_NIGHT = { value: 0 }

/** Windows: rice paper (warm, a little uneven) behind a dark wooden lattice. */
export function windowLook<M extends THREE.MeshBasicMaterial>(mat: M): M {
  patch(mat, 'window', (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        vec3 wp = vCityW;
        vec3 n = normalize(vCityN);
        float u = ebcAcross(wp, n);
        float gx = abs(fract(u / 0.13) - 0.5);
        float gy = abs(fract(wp.y / 0.17) - 0.5);
        float bar = max(smoothstep(0.38, 0.45, gx), smoothstep(0.38, 0.45, gy));
        // too fine to draw far off: the lattice just darkens the paper a little
        float aa = 1.0 - smoothstep(0.25, 0.6, max(fwidth(u / 0.13), fwidth(wp.y / 0.17)));
        bar = mix(0.3, bar, aa);
        float paper = 0.74 + 0.12 * ebcNoise(wp * 7.0) + 0.06 * ebcNoise(wp * 23.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * paper, vec3(0.08, 0.05, 0.035), bar * 0.85);
        diffuseColor.rgb *= mix(${WINDOW_GLOW.day.toFixed(2)}, ${WINDOW_GLOW.night.toFixed(2)}, uCityNight);
      }`,
    )
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uCityNight;')
    ;(shader as unknown as { uniforms: Record<string, unknown> }).uniforms.uCityNight = CITY_NIGHT
  })
  return mat
}

// The folds themselves, in the skin's shader: slopes for the light and a little shade at the bottom. The five heads lie the
// same way on their shared picture, so the lines are drawn on its UVs. That costs no varying (the skin has twenty already)
// and they ride along with the skin as it moves. All slopes are worked out, none taken from neighbouring pixels.
import type { IUniform } from 'three'

/** Where the face lies on the picture, and about how many units (near enough millimetres) one UV is. */
export const FACE_UV = { middle: 0.482, eyes: 0.304, across: 435, up: 400 } as const

export interface ShaderText {
  uniforms: Record<string, IUniform>
  fragmentShader: string
}

/** 0 while the feature is off. A number, so that switching it makes no program. */
export const on: IUniform<number> = { value: 0 }

const PHYSICAL = '#include <lights_physical_fragment>'

const HEAD = /* glsl */ `uniform float uCrease[5];
uniform float uCreaseOn;
// x, y: the slope against the light; z: how deep. d: distance from the line, n: the way it is measured, w: half its width.
vec3 ebGroove(float d, vec2 n, float w, float deep) {
  float e = deep * exp(-d * d / (w * w));
  return vec3(-2.0 * d / (w * w) * e * n, e);
}
float ebSpan(float a, float b, float c, float d, float v) {
  return smoothstep(a, b, v) * (1.0 - smoothstep(c, d, v));
}
`

const f = (n: number): string => n.toFixed(3)

const BODY = /* glsl */ `
#ifdef USE_NORMALMAP_TANGENTSPACE
{
  // from between the eyes: across, and up the forehead
  vec2 at = vec2(vMapUv.x - ${f(FACE_UV.middle)}, ${f(FACE_UV.eyes)} - vMapUv.y) * vec2(${f(FACE_UV.across)}, ${f(FACE_UV.up)});
  vec2 px = fwidth(at);
  float size = max(px.x, px.y);
  // each kind goes before it is thinner than a pixel
  float fine = 1.0 - smoothstep(0.8, 2.4, size);
  float wide = 1.0 - smoothstep(2.0, 5.5, size);
  if (uCreaseOn * wide > 0.0 && abs(at.x) < 80.0 && abs(at.y) < 82.0) {
    float s = at.x < 0.0 ? -1.0 : 1.0;
    vec2 q = vec2(abs(at.x), at.y);
    vec3 c = vec3(0.0);
    float k = uCrease[0] * fine;
    if (k > 0.0 && q.x < 16.0) {
      // between the brows: two upright lines, never quite alike, and one across the root of the nose
      float d = q.x - (5.6 + 0.5 * s + 0.11 * (q.y - 16.0));
      c += ebGroove(d, vec2(1.0, -0.11), 1.7, 0.95 * k * ebSpan(5.0, 12.0, 19.0 + 2.0 * s, 30.0 + 2.0 * s, q.y));
      c += ebGroove(q.y - 2.5 - 0.02 * q.x * q.x, vec2(0.0, 1.0), 1.6, 0.5 * k * k * (1.0 - smoothstep(4.0, 10.0, q.x)));
    }
    k = uCrease[1] * fine;
    if (k > 0.0 && q.y > 24.0) {
      // over the forehead: three lines that arch with the brows
      for (int i = 0; i < 3; i++) {
        float n = float(i);
        float d = q.y - (31.0 + 8.6 * n + 1.1 * sin(at.x * 0.11 + 2.1 * n) - 0.0022 * q.x * q.x);
        c += ebGroove(d, vec2(0.0, 1.0), 1.7, (0.8 - 0.13 * n) * k * (1.0 - smoothstep(20.0, 46.0 - 5.0 * n, q.x)));
      }
    }
    k = uCrease[2] * fine;
    if (k > 0.0 && q.x > 44.0) {
      // from the outer corner of the eye: three short rays
      vec2 r = q - vec2(37.0, 0.0);
      for (int i = 0; i < 3; i++) {
        float a = 0.40 * (1.0 - float(i)) - 0.06;
        vec2 t = vec2(cos(a), sin(a));
        c += ebGroove(dot(r, vec2(-t.y, t.x)), vec2(-t.y, t.x), 1.25, 0.44 * k * ebSpan(11.0, 16.0, 21.0, 32.0, dot(r, t)));
      }
    }
    k = (s > 0.0 ? uCrease[3] : uCrease[4]) * wide;
    if (k > 0.0 && q.y < -28.0) {
      // from the wing of the nose round the corner of the mouth: the cheek stands over the lip
      float t = (-33.0 - q.y) / 38.0;
      float lean = (30.0 - 18.0 * t) / 38.0;
      vec2 n = vec2(1.0, lean) * inversesqrt(1.0 + lean * lean);
      float d = (q.x - (15.0 + 30.0 * t - 9.0 * t * t)) * n.x;
      k *= ebSpan(-0.04, 0.2, 0.62, 1.05, t);
      c += ebGroove(d, n, 2.6, 1.0 * k);
      c.xy -= 0.22 * k * exp(-(d - 5.0) * (d - 5.0) / 22.0) * n;
    }
    normal = normalize(normal + tbn * vec3(s * c.x, -c.y, 0.0));
    // less light gets to the bottom, and what comes back has been through skin
    float shade = min(c.z, 1.0);
    diffuseColor.rgb *= 1.0 - vec3(0.31, 0.41, 0.43) * shade;
    roughnessFactor = min(1.0, roughnessFactor + 0.12 * shade);
  }
}
#endif
`

/** Puts the folds in. False (and nothing changed) for a shader without the places they need. */
export function crease(sh: ShaderText, depth: Float32Array): boolean {
  if (!sh.fragmentShader.includes(PHYSICAL)) return false
  sh.uniforms.uCrease = { value: depth }
  sh.uniforms.uCreaseOn = on
  sh.fragmentShader = HEAD + sh.fragmentShader.replace(PHYSICAL, BODY + PHYSICAL)
  return true
}

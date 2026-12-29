// The ground under a champion's attack as one lit material: it takes the scene's sun, shade, night and fog like the ground round
// it, and shines only along the line that counts and in the cracks. The shapes and the clock are those of `BossGroundFx`
// (attributes aAt, aZone, aWhen), so what is drawn is still exactly what is struck.
import * as THREE from 'three'
import { FLOW_GLSL, noiseUniform } from '../../game/element-glsl.ts'
import { SIGN } from './rules.ts'

const f = (v: number): string => v.toFixed(3)

const PARS = /* glsl */ `
  uniform float uTime, uKind, uDrift;
  uniform vec3 uGlow;
  varying vec2 vAt;
  varying vec2 vWorld;
  flat varying vec4 vZone; // from, to, half, shape
  flat varying vec4 vWhen; // told, struck, gone
  ${FLOW_GLSL}
  vec2 csHash(vec2 p) {
    p = fract(p * vec2(0.1031, 0.1030) + 0.13);
    p += dot(p, p.yx + 33.33);
    return fract((p.xx + p.yx) * p.xy);
  }
  // broken ground: how far the nearest crack is, and a number for the piece
  vec2 csCracks(vec2 p) {
    vec2 c = floor(p);
    vec2 f = p - c;
    vec3 o = vec3(8.0, 8.0, 0.0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 h = csHash(c + g + 57.0);
      vec2 d = g + h - f;
      float l = dot(d, d);
      if (l < o.x) o = vec3(l, o.x, h.x);
      else if (l < o.y) o.y = l;
    }
    return vec2(sqrt(o.y) - sqrt(o.x), o.z);
  }
  vec3 csLight; float csRough;
  // one layer over another, each with its cover
  void csOver(inout vec4 under, vec3 col, float a) {
    float all = a + under.a * (1.0 - a);
    under = vec4(mix(under.rgb, col, a / max(all, 1e-4)), all);
  }
  vec4 csGround() {
    csLight = vec3(0.0); csRough = 0.95;
    float r = length(vAt), inner = vZone.x, outer = vZone.y, wide = vZone.z, shape = vZone.w;
    // metres past the zone's edge (inside: below 0), and past the line where the blow starts out
    float d, from, ends = 1.0;
    if (shape > 2.5) {
      float side = abs(vAt.x) - wide, end = max(inner - vAt.y, vAt.y - outer);
      d = max(side, end);
      from = vAt.y - inner;
      // (a road comes in pieces: the lines between them are faint, so that it reads as one)
      ends = side > end ? 1.0 : ${f(SIGN.seam)};
    } else {
      d = max(r - outer, inner > 0.0 ? inner - r : -99.0);
      from = r - inner;
      if (shape > 1.5) d = max(d, (abs(atan(vAt.x, vAt.y)) - wide) * r);
    }
    float px = max(fwidth(d), 0.006);
    float told = vWhen.x, hit = vWhen.y, gone = vWhen.z;
    float near = clamp((uTime - told) / max(0.01, hit - told), 0.0, 1.0);
    float since = uTime - hit;
    float struck = step(0.0, since);
    vec2 p = vWorld;
    vec4 big = ebNoise(p * 0.11), fine = ebNoise(p * 0.37), grit = ebNoise(p * 1.7);
    float inside = 1.0 - smoothstep(-px, px, d);
    float torn = (big.g - 0.5) * 1.5 + (fine.r - 0.5) * 0.9 + (grit.a - 0.5) * 0.3;
    // before the blow the ground gives way from the middle outward, and has got to the edge as it lands
    float reach = near * (outer - inner + ${f(SIGN.past)});
    float edge = from + torn * mix(1.0, 0.3, smoothstep(0.75, 1.0, near));
    float before = (1.0 - smoothstep(reach - 0.35, reach, edge)) * inside;
    // after it the edge is as ragged as anything broken
    float after = 1.0 - smoothstep(-0.45, 0.05, d + torn * 0.45);
    float open = mix(before, after, struck);
    float cooling = struck * exp(-max(since, 0.0) * ${f(SIGN.cool)});
    float hot = mix(near * near, cooling, struck);
    vec4 c = vec4(0.0);
    // (a breath of colour on all of it, so that one who stands in it sees so)
    csOver(c, uGlow * 0.5, inside * (1.0 - struck) * mix(0.05, 0.12, near));
    if (uKind < 0.5) {
      // Tide: it freezes over, in ferns, and cracks
      float fern = max(big.b, ebNoise(p * 0.29 + 0.37).b);
      float white = clamp(fern * 0.62 + ebNoise(p * 0.83).b * 0.3 + (grit.b - 0.4) * 0.25, 0.0, 1.0);
      vec2 v = csCracks(p * 0.62 + (fine.rg - 0.5) * 0.5);
      float line = 1.0 - smoothstep(0.0, 0.045, v.x);
      csOver(c, mix(vec3(0.05, 0.17, 0.25), vec3(0.66, 0.8, 0.87), white), open * (0.5 + 0.42 * white));
      csOver(c, mix(vec3(0.03, 0.11, 0.17), vec3(0.8, 0.9, 0.95), struck), open * line * 0.65);
      csRough = mix(0.3, 0.8, white);
      csLight += uGlow * open * line * (0.05 + 0.3 * hot);
    } else if (uKind < 1.5) {
      // Stone: the ground splits into slabs that lift; its own picture stays on them
      vec2 v = csCracks(p * 0.66 + (big.rg - 0.5) * 0.8 + (fine.rg - 0.5) * 0.35 + (grit.ga - 0.5) * 0.06);
      csOver(c, vec3(0.09, 0.076, 0.056) * (0.5 + 1.1 * fine.r), open * (0.22 + 0.45 * v.y + 0.18 * struck));
      csOver(c, vec3(0.03, 0.025, 0.019), open * (1.0 - smoothstep(0.05, 0.3, v.x)) * 0.55);
      csOver(c, vec3(0.4, 0.35, 0.27), open * smoothstep(0.08, 0.11, v.x) * (1.0 - smoothstep(0.11, 0.2, v.x)) * (0.15 + 0.6 * v.y) * grit.g);
      float crack = 1.0 - smoothstep(0.02, 0.09 + 0.05 * struck, v.x);
      csOver(c, vec3(0.008, 0.007, 0.005), open * crack * 0.96);
      csLight += uGlow * open * (1.0 - smoothstep(0.0, 0.03, v.x)) * 0.16 * hot;
    } else if (uKind < 2.5) {
      // Flame: it chars and splits, with embers in the cracks
      vec2 v = csCracks(p * 0.9 + (big.rg - 0.5) * 0.9 + (fine.rg - 0.5) * 0.4 + (grit.ga - 0.5) * 0.12);
      csOver(c, vec3(0.032, 0.024, 0.02) * (0.5 + v.y) * (0.5 + 1.4 * grit.r), open * 0.84);
      float crack = 1.0 - smoothstep(0.0, 0.13, v.x);
      float live = mix(0.35 + 0.65 * near, 0.25 + 0.75 * exp(-max(since, 0.0) * 0.5), struck);
      float heat = clamp(crack * (0.2 + 0.72 * ebNoise(p * 0.2 + uDrift * 0.05).r) * live, 0.0, 1.0);
      csLight += ebFire(heat) * open * smoothstep(0.08, 0.4, heat) * 0.85;
    } else {
      // Gale: the dust is drawn round, or, before a blade of wind, blown along it
      float arm;
      if (shape > 1.5) {
        float a = atan(vAt.x, vAt.y);
        arm = ebNoise(vec2(a * 0.9 + big.r * 0.12, r * 0.045 - uDrift * 0.5)).r * 0.65 + ebNoise(vec2(a * 2.6, r * 0.11 - uDrift * 0.9)).g * 0.45;
      } else {
        float turn = log(r / outer + 0.12) * 2.4 - uDrift * mix(1.1, 0.35, struck);
        float cs = cos(turn), sn = sin(turn);
        vec2 way = mat2(cs, sn, -sn, cs) * (vAt / max(r, 0.001));
        arm = ebNoise(way * 0.34 + 0.21).r * 0.68 + ebNoise(way * 0.95 - 0.33).g * 0.42;
      }
      arm = smoothstep(0.36, 0.8, arm + (fine.g - 0.5) * 0.22);
      csOver(c, mix(vec3(0.075, 0.062, 0.046), vec3(0.36, 0.315, 0.235), arm) * (0.7 + 0.6 * grit.r), open * (0.16 + 0.5 * arm) * (0.55 + 0.45 * fine.r));
      csLight += uGlow * open * arm * 0.05 * hot;
    }
    // where it is giving way right now
    // (Stone's is only a shade of it: green on green reads as moss)
    float front = exp(-pow((edge - reach) / 0.13, 2.0)) * inside * (1.0 - struck) * step(0.02, near) * (abs(uKind - 1.0) < 0.5 ? 0.45 : 1.0);
    csOver(c, uGlow * 0.45, front * 0.35);
    csLight += uGlow * front * 0.16;
    // the line that counts: outside it nobody is struck. Slim, dark on both sides, and gone with the blow
    float off = abs(d + 0.07);
    float there = (1.0 - struck) * ends;
    csOver(c, vec3(0.012, 0.011, 0.01), (1.0 - smoothstep(0.06, 0.24, off)) * 0.62 * there);
    float late = smoothstep(0.7, 1.0, near);
    float line = (1.0 - smoothstep(${f(SIGN.line)}, ${f(SIGN.line)} + px * 1.3, off)) * (0.74 + 0.26 * smoothstep(0.25, 0.5, fine.g)) * there;
    csOver(c, uGlow * 0.75, line * 0.92);
    csLight *= 1.0 - line;
    csLight += uGlow * line * (${f(SIGN.shine)} + 0.3 * late * (0.6 + 0.4 * sin(uTime * 16.0)));
    // told, broken off (no blow came), worn away
    float show = smoothstep(0.0, 0.12, uTime - told) * step(uTime, gone);
    show *= gone < hit ? clamp((gone - uTime) / ${f(SIGN.cancel)}, 0.0, 1.0) : mix(1.0, smoothstep(0.0, 0.45, (gone - uTime) / max(gone - hit, 0.01)), struck);
    c.a *= show;
    csLight *= show / max(c.a, 0.12);
    return c;
  }
`

export type Uniforms = Record<'uTime' | 'uKind' | 'uGlow', THREE.IUniform>

/** `uniforms`: those `BossGroundFx` writes to, so that its clock is this one's. */
export function signMaterial(uniforms: Uniforms, drift: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name: 'siege-champion-sign', transparent: true, depthWrite: false, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uDrift: drift, uNoise: noiseUniform() })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aAt; attribute vec4 aZone; attribute vec4 aWhen;
        varying vec2 vAt; varying vec2 vWorld; flat varying vec4 vZone; flat varying vec4 vWhen;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt = aAt; vWorld = position.xz; vZone = aZone; vWhen = aWhen;`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <map_fragment>', 'diffuseColor = csGround();\n if (diffuseColor.a < 0.004) discard;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = csRough;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += csLight;')
  }
  mat.customProgramCacheKey = () => 'eb-siege-champion-sign'
  return mat
}

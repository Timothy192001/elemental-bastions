// How a marked piece of ground looks: a slim line where the blow reaches, and inside it the ground itself giving way as the blow
// comes near (chars, splits, freezes, or its dust is blown along), full as it lands; then what is left of it, which fades. It
// reads the very numbers `BossGroundFx` writes for each zone, so it lies and fills exactly where and when that did.
import { FLOW_GLSL } from '../../game/element-glsl.ts'

/** Seconds. `line`: the line goes out once the blow has landed. `cancel`: a warning broken off, as in `GROUND_FX`. */
export const TOLD = { line: 0.22, heat: 0.3, cancel: 0.3 } as const

export const VERT = /* glsl */ `
  attribute vec2 aAt; attribute vec4 aZone; attribute vec4 aWhen;
  varying vec2 vAt; flat varying vec4 vZone; flat varying vec4 vWhen; varying vec2 vWorld;
  #include <fog_pars_vertex>
  void main() {
    vAt = aAt; vZone = aZone; vWhen = aWhen; vWorld = position.xz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`

export const FRAG = /* glsl */ `
  uniform float uTime, uKind, uCalm; uniform vec3 uGlow;
  varying vec2 vAt; flat varying vec4 vZone; flat varying vec4 vWhen; varying vec2 vWorld;
  #include <common>
  #include <fog_pars_fragment>
  ${FLOW_GLSL}
  vec2 tgHash(vec2 p) {
    p = fract(p * vec2(0.1031, 0.1030) + 0.13);
    p += dot(p, p.yx + 33.33);
    return fract((p.xx + p.yx) * p.xy);
  }
  // broken ground: how far the nearest crack is, and a number for the piece
  vec2 tgCracks(vec2 p) {
    vec2 c = floor(p), f = p - c;
    vec3 o = vec3(8.0, 8.0, 0.0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j)), h = tgHash(c + g + 57.0), d = g + h - f;
      float l = dot(d, d);
      if (l < o.x) o = vec3(l, o.x, h.x);
      else if (l < o.y) o.y = l;
    }
    return vec2(sqrt(o.y) - sqrt(o.x), o.z);
  }
  // one colour laid over another, each with its cover
  void tgOver(inout vec4 under, vec3 col, float a) {
    float all = a + under.a * (1.0 - a);
    under = vec4(mix(under.rgb, col, a / max(all, 1e-4)), all);
  }
  void main() {
    float r = length(vAt), inner = vZone.x, outer = vZone.y, half_ = vZone.z, shape = vZone.w;
    // how far outside the zone's edge this spot is (m; inside below 0), and how far along the zone it lies (0..1)
    float d, along;
    if (shape > 2.5) { d = max(abs(vAt.x) - half_, max(inner - vAt.y, vAt.y - outer)); along = (vAt.y - inner) / (outer - inner); }
    else {
      d = max(r - outer, inner > 0.0 ? inner - r : -99.0); along = (r - inner) / (outer - inner);
      if (shape > 1.5) d = max(d, (abs(atan(vAt.x, vAt.y)) - half_) * r);
    }
    float start = vWhen.x, hit = vWhen.y, gone = vWhen.z, since = uTime - hit;
    float px = max(fwidth(d), 0.006);
    vec2 p = vWorld;
    vec4 big = ebNoise(p * 0.13), fine = ebNoise(p * 0.41 + 0.37), grit = ebNoise(p * 1.7);
    float told = step(since, 0.0);
    float near = told > 0.5 ? clamp((uTime - start) / max(0.01, hit - start), 0.0, 1.0) : 1.0;
    float there = told > 0.5
      ? smoothstep(0.0, 0.1, near) * (gone < hit ? clamp((gone - uTime) / ${TOLD.cancel.toFixed(2)}, 0.0, 1.0) : 1.0)
      : smoothstep(0.0, uKind > 2.5 ? 0.95 : 0.5, clamp((gone - uTime) / (gone - hit), 0.0, 1.0));
    if (there < 0.004) discard;
    float hot = told > 0.5 ? 0.0 : exp(-since / ${TOLD.heat.toFixed(2)});
    float ragged = (big.g - 0.5) * 0.9 + (fine.r - 0.5) * 0.5 + (grit.a - 0.5) * 0.16;
    // the ground gives way from where the blow comes from, outward: at the line as it lands. Where it has struck, its rim is broken
    float inside = 1.0 - smoothstep(-px, px, d);
    float reach = (near * 1.08 - along) * (outer - inner) - ragged * mix(0.8, 0.25, smoothstep(0.8, 1.0, near));
    float open = told > 0.5 ? smoothstep(0.0, 0.16, reach) * inside : 1.0 - smoothstep(-0.2, 0.02, d + max(0.0, ragged + 0.12) * 0.8);
    vec4 c = vec4(0.0);
    // a breath of colour on all of it, so that one who stands in it sees so
    tgOver(c, uGlow * 0.55, inside * mix(0.1, 0.16, near) * told);
    if (uKind < 0.5) {
      // Tide: it freezes over, in ferns; the ground shows through
      float fern = max(big.b, ebNoise(p * 0.31 + 0.6).b);
      float white = clamp(fern * 0.75 + ebNoise(p * 0.8 - 0.2).b * 0.3 + (grit.b - 0.4) * 0.3, 0.0, 1.0);
      tgOver(c, mix(vec3(0.02, 0.085, 0.14), vec3(0.42, 0.62, 0.74), white), open * (0.34 + 0.4 * white));
      vec2 v = tgCracks(p * 0.8 + (fine.rg - 0.5) * 0.3);
      tgOver(c, vec3(0.02, 0.1, 0.17), open * (1.0 - smoothstep(0.0, 0.06, v.x)) * 0.6);
    } else if (uKind < 1.5) {
      // Stone: the ground splits into slabs: its own picture stays on them
      vec2 v = tgCracks(p * 0.95 + (big.rg - 0.5) * 0.8 + (fine.rg - 0.5) * 0.3 + (grit.ga - 0.5) * 0.06);
      tgOver(c, vec3(0.03, 0.026, 0.02), open * (0.2 + 0.42 * v.y) * (0.75 + 0.5 * grit.r));
      tgOver(c, vec3(0.03, 0.026, 0.02), open * (1.0 - smoothstep(0.05, 0.3, v.x)) * 0.5);
      tgOver(c, vec3(0.42, 0.38, 0.3), open * smoothstep(0.08, 0.11, v.x) * (1.0 - smoothstep(0.11, 0.2, v.x)) * (0.2 + 0.6 * v.y) * grit.g);
      tgOver(c, vec3(0.008, 0.007, 0.005), open * (1.0 - smoothstep(0.025, 0.09, v.x)) * 0.96);
      tgOver(c, uGlow * 0.6, open * (1.0 - smoothstep(0.0, 0.04, v.x)) * (0.45 * near * told + 0.8 * hot));
    } else if (uKind < 2.5) {
      // Flame: it chars and splits, embers in the cracks that die down
      vec2 v = tgCracks(p * 1.2 + (big.rg - 0.5) * 0.9 + (fine.rg - 0.5) * 0.35 + (grit.ga - 0.5) * 0.12);
      tgOver(c, vec3(0.018, 0.012, 0.01) * (0.5 + v.y) * (0.4 + 1.6 * grit.r), open * 0.74);
      float live = told > 0.5 ? 1.0 : 0.25 + 0.75 * exp(-since * 0.7);
      float heat = clamp((1.0 - smoothstep(0.0, 0.12, v.x)) * (0.2 + 0.72 * ebNoise(p * 0.2 + uTime * 0.05 * uCalm).r) * live + hot * 0.3 * fine.r, 0.0, 1.0);
      tgOver(c, ebFire(heat) * 1.1, open * smoothstep(0.1, 0.45, heat));
    } else {
      // Gale: the dust is blown along the way the wind goes; round, where it comes down on a spot
      float flow = uTime * uCalm, dust;
      if (shape > 1.5) {
        vec2 way = shape > 2.5 ? vAt : vec2(atan(vAt.x, vAt.y) * 3.0, r);
        way.x += (fine.g - 0.5) * 0.35;
        dust = ebNoise(vec2(way.x * 0.62, way.y * 0.075 - flow * 0.55)).r * 0.65 + ebNoise(vec2(way.x * 1.5 + 0.4, way.y * 0.17 - flow * 0.9)).g * 0.45;
      } else {
        float turn = log(along + 0.12) * 2.6 - flow * 2.6, cs = cos(turn), sn = sin(turn);
        vec2 way = mat2(cs, sn, -sn, cs) * (vAt / max(r, 0.001));
        dust = ebNoise(way * 0.34).r * 0.7 + ebNoise(way * 0.95 + 0.3).g * 0.4;
      }
      float arm = smoothstep(0.34, 0.9, dust);
      tgOver(c, mix(vec3(0.05, 0.042, 0.03), vec3(0.46, 0.41, 0.32), arm), open * (0.24 + 0.46 * arm) * (0.5 + 0.35 * fine.g + 0.4 * grit.r));
    }
    // the edge of what has given way glows a little, and runs out to the line
    tgOver(c, uGlow, exp(-pow(reach / 0.13, 2.0)) * inside * 0.32 * told * step(0.03, near));
    // the line that counts: outside it nobody is struck. Slim, dark on both sides so that it shows by day
    float off = abs(d + 0.06), stays = told > 0.5 ? 1.0 : clamp(1.0 - since / ${TOLD.line.toFixed(2)}, 0.0, 1.0);
    float late = smoothstep(0.7, 1.0, near), beat = 1.0 - (0.08 + 0.12 * late) * uCalm * (0.5 + 0.5 * sin(uTime * mix(5.0, 12.0, late)));
    tgOver(c, vec3(0.01, 0.009, 0.008), (1.0 - smoothstep(0.05, 0.18, off)) * 0.6 * stays);
    tgOver(c, uGlow * (1.0 + 0.25 * late) * beat, (1.0 - smoothstep(0.045, 0.045 + px, off)) * (0.78 + 0.22 * smoothstep(0.25, 0.5, fine.g)) * stays);
    c.a *= there;
    if (c.a < 0.004) discard;
    gl_FragColor = vec4(c.rgb, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    // (laid over by its cover: \`BossGroundFx\` blends what has been multiplied by it)
    gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);
  }`

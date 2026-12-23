// The fine detail of every Earth stone, drawn on the card: the thrown rocks and walls of all modes
// (earth-visuals.ts `patchRock`) and Trial 2's stones (bending-earth-geo.ts `stoneLook`) share this text.
// From a point in the stone's own space it works out the beds it was laid down in (each a little
// lighter or darker and standing a little further out than the next), hairline fractures, veins of quartz and
// grains of mica. The heights tilt the surface (so the relief is lit, not painted), the veins are smooth where
// the stone is rough, and both catch the sun itself, never the sky: a stone's dark side stays dull.
// It fades out where a pixel covers more than the detail does, so far stones do not shimmer.

/** Numbers in the shader text (changing them never makes a new program while playing). */
export const STONE_SHADE = {
  /** beds a metre up the stone, and how far each may stand out (m) */
  beds: 4.6,
  bedStep: 0.011,
  /** how much lighter / darker one bed is than the next */
  bedTone: 0.17,
  /** depth of the seams between beds and of the hairline fractures (m) */
  seam: 0.012,
  fracture: 0.009,
  /** the grain's own relief (m, from the scanned stone's light and dark) */
  grain: 0.012,
  /** roughness of quartz (the stone round it is about 0.93) */
  quartz: 0.34,
  /** brightness of the sun off quartz and off a grain of mica */
  shine: 0.55,
  mica: 1.8,
  /** detail is gone where a pixel is this many metres of stone wide (from .. to) */
  fade: [0.012, 0.055],
} as const

const g = (v: number): string => v.toFixed(4)
const S = STONE_SHADE

/** Functions: put after `#include <common>` in the fragment shader. */
export const STONE_PARS = /* glsl */ `
float ebHash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float ebNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(ebHash3(i), ebHash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(ebHash3(i + vec3(0.0, 1.0, 0.0)), ebHash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(ebHash3(i + vec3(0.0, 0.0, 1.0)), ebHash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(ebHash3(i + vec3(0.0, 1.0, 1.0)), ebHash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
// p: metres in the stone's own space, n: its facing there, lum: the scanned grain.
// x: height (m), y: quartz, z: how dark a seam or fracture is, w: this bed's tone (-1..1)
vec4 ebStone(vec3 p, vec3 n, float lum) {
  float broad = ebNoise3(p * 1.35 + 7.1);
  float fine = ebNoise3(p * 4.9 + broad * 3.0);
  float up = n.y / max(length(n), 1e-4);
  float side = 1.0 - up * up;
  float bed = dot(p, vec3(0.2, 1.0, 0.13)) * ${g(S.beds)} + 1.5 * broad + 0.45 * fine;
  float at = fract(bed);
  float id = floor(bed);
  float seam = smoothstep(0.84, 0.97, abs(at * 2.0 - 1.0)) * side;
  float mine = ebHash3(vec3(id, id * 1.7 + 3.0, 4.0));
  float next = ebHash3(vec3(id + 1.0, (id + 1.0) * 1.7 + 3.0, 4.0));
  float tone = mix(mine, next, smoothstep(0.93, 1.0, at)) * 2.0 - 1.0;
  // hairlines run where the fine noise crosses its middle, only through the parts that are strained
  float line = (1.0 - smoothstep(0.012, 0.05, abs(fine - 0.5))) * smoothstep(0.5, 0.68, broad);
  // quartz fills a few of the wider ones
  float vein = (1.0 - smoothstep(0.012, 0.034, abs(broad - 0.47 + 0.1 * (fine - 0.5)))) * smoothstep(0.42, 0.6, fine);
  float h = ${g(S.bedStep)} * tone * side - ${g(S.seam)} * seam - ${g(S.fracture)} * line + ${g(S.grain)} * (lum - 0.4) + 0.003 * vein;
  return vec4(h, vein, max(seam * 0.8, line), tone * side);
}
// how much of the detail a pixel this size can show
float ebStoneNear(vec3 p) {
  vec3 w = fwidth(p);
  return 1.0 - smoothstep(${g(S.fade[0])}, ${g(S.fade[1])}, max(w.x, max(w.y, w.z)));
}
// tilt a facing by the slope of a height (m) across the picture
vec3 ebTilt(vec3 n, vec3 view, float h) {
  vec3 sx = dFdx(view), sy = dFdy(view);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 o = abs(det) * n - grad;
  float l = dot(o, o);
  return l > 1e-20 ? o / sqrt(l) : n;
}
// the sun off quartz and mica: a = quartz here, m = a grain's own hash (0..1), nv = facing, l = to the sun, v = to the eye
float ebMineral(float a, vec3 cell, vec3 n, vec3 l, vec3 v) {
  vec3 hv = normalize(l + v);
  float q = pow(max(dot(n, hv), 0.0), 36.0) * a * ${g(S.shine)};
  float m = ebHash3(cell);
  // each grain is a small mirror set its own way
  vec3 jit = vec3(ebHash3(cell + 11.0), ebHash3(cell + 23.0), ebHash3(cell + 37.0)) - 0.5;
  float f = step(0.982, m) * pow(max(dot(normalize(n + jit * 0.9), hv), 0.0), 90.0) * ${g(S.mica)};
  return (q + f) * smoothstep(0.0, 0.2, dot(n, l));
}
`

/** After three's light loops `directLight` still holds the sun with its shadow: `k` how much of it this stone shows. */
export const stoneMineral = (quartz: string, p: string, k: string): string => /* glsl */ `
#if NUM_DIR_LIGHTS > 0
  reflectedLight.directSpecular += directLight.color * ebMineral(${quartz}, floor(${p} * 70.0), normal, directLight.direction, normalize(vViewPosition)) * (${k});
#endif
`

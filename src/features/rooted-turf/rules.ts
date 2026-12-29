// How grass grows between the slabs of an arena, in numbers and as text for the turf's shader. Pure: no three.js, no DOM.

export const ROOTS = {
  /** the paving's own height, 0 (a joint) to 1 (the top of a slab): grass reaches this high at a patch's rim and at its heart */
  rim: 0.3,
  heart: 0.66,
  /** how softly it ends against a stone, in the same measure */
  soft: 0.13,
  /** how far a patch's own unevenness moves that up and down */
  uneven: 0.2,
  /** blades stand where the ground around them is no higher than the turf there, and a little more */
  blades: 0.1,
  /** linear light, about as bright as the turf's own picture: grass in a dry court, and where it is thin and sunburnt */
  fresh: [0.04, 0.078, 0.015] as const,
  dry: [0.12, 0.112, 0.04] as const,
  /** the turf's picture once more, this much smaller: single blades where it alone is a blur of 10 cm strokes */
  fine: 4.3,
  /** the brightness the turf's picture has on average (linear), which its light and dark blades are measured by */
  mean: 0.115,
} as const

const clamp = (x: number): number => Math.min(1, Math.max(0, x))
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/**
 * 0..1: how much of the ground is grass where the paving is `height` high. `heart`: 0 at a patch's rim, 1 in its middle;
 * `patchy`: -0.5..0.5, its unevenness; `paved`: 0 on bare earth, where a patch keeps the shape it was laid in.
 * The shader below does the same sum.
 */
export function cover(height: number, heart: number, patchy: number, paved: number): number {
  const up = ROOTS.rim + (ROOTS.heart - ROOTS.rim) * heart + patchy * ROOTS.uneven
  return 1 + (1 - smooth(up - ROOTS.soft, up + ROOTS.soft, height) - 1) * clamp(paved)
}

const f = (n: number): string => n.toFixed(4)
const v = (c: readonly number[]): string => `vec3(${c.map(f).join(', ')})`

export const VERTEX_PARS = 'varying vec2 vRootAt;\n'
export const VERTEX = '\nvRootAt = (modelMatrix * vec4(position, 1.0)).xz;'

export const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D tRootStone;
uniform sampler2D tRootPaved;
uniform vec3 uRoot; // slabs a metre, half the paved square (m), 1: there is paving to grow in
varying vec2 vRootAt;
float rootNoise(vec2 p) {
  vec2 i = floor(p), w = fract(p);
  w *= w * (3.0 - 2.0 * w);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, w.x), mix(h.z, h.w, w.x), w.y);
}
`

/** After the turf's picture and corner colours are in `diffuseColor`. A blade's corners carry an alpha over 1.5. */
export const FRAGMENT = /* glsl */ `
{
  bool blade = vColor.a > 1.5;
  float patchy = rootNoise(vRootAt * 0.9) * 0.65 + rootNoise(vRootAt * 3.7) * 0.35 - 0.5;
  float paved = texture2D(tRootPaved, vRootAt / (2.0 * uRoot.y) + 0.5).r * uRoot.z;
  float heart = blade ? 1.0 : smoothstep(0.0, 0.96, vColor.a);
  // (a blade goes by the ground round its foot, not by the grain under its tip)
  float high = texture2D(tRootStone, vRootAt * uRoot.x, blade ? 3.5 : 0.0).z;
  float up = ${f(ROOTS.rim)} + ${f(ROOTS.heart - ROOTS.rim)} * heart + patchy * ${f(ROOTS.uneven)} + (blade ? ${f(ROOTS.blades)} : 0.0);
  float grown = mix(1.0, 1.0 - smoothstep(up - ${f(ROOTS.soft)}, up + ${f(ROOTS.soft)}, high), clamp(paved, 0.0, 1.0));
  // the picture's light and dark blades stay; the green is that of grass, drier toward the rim and where it is thin
  vec3 weight = vec3(0.2126, 0.7152, 0.0722);
  float lit = dot(diffuseColor.rgb, weight) / ${f(ROOTS.mean)};
  float fine = blade ? 1.0 : dot(texture2D(map, vMapUv.yx * ${f(ROOTS.fine)} + 0.37).rgb, weight) / ${f(ROOTS.mean)};
  float dry = clamp(0.8 - heart * 0.62 + patchy * 0.9, 0.0, 0.9);
  diffuseColor.rgb = mix(${v(ROOTS.fresh)}, ${v(ROOTS.dry)}, dry) * mix(1.0, clamp(lit, 0.35, 1.9), 0.7) * mix(1.0, clamp(fine, 0.3, 2.0), 0.75);
  // (shaded down between the stones)
  if (!blade) diffuseColor.rgb *= mix(1.0, 0.62 + 0.5 * smoothstep(0.1, 0.6, high), paved);
  // The blades' alpha is 2.6, to make them whole. The picture is drawn in half floats, where nothing cuts that off at 1:
  // the ground behind them was taken away one and a half times over, and they came out magenta and teal.
  diffuseColor.a = min(1.0, diffuseColor.a) * grown;
}
`

/** Where the turf's shader is opened. */
export const VERTEX_AT = '#include <begin_vertex>'
export const FRAGMENT_AT = '#include <color_fragment>'

// What is left of a face's blush and shade once everybody has added theirs, and how bright eyes may be (numbers and text; no
// three.js at run time). Seven features each colour the same cheeks a little and darken the same hollows a little. Each is
// right by itself; multiplied they were a sunburn, and a shut eye was a black hole. So the sum is held here, after all of them.
import type { IUniform } from 'three'

export const FACE = {
  /** the most that all layers together may redden skin (share of its green and blue taken), and darken it. Both are neared
   *  softly: a small blush is hardly touched, and a stronger one is still the stronger one */
  blush: 0.09,
  shade: 0.42,
  /** at home only, where a portrait layer more than doubles the light on eyes: what is left of the sky's, the sun's, the
   *  shine and the glow. An eye lies in its socket's shade */
  eye: { sky: [0.42, 0.395, 0.36], sun: 0.6, shine: 0.6, glow: 0.12 },
  /** at home only as well: edge light on a lid's rim or between the lips is thinner than a pixel and came out as white specks: how far the surface
   *  turns from pixel to pixel when it begins to go and when it is gone, and from where (m) to where it is left alone */
  edge: { from: 0.2, gone: 0.7, near: 3, far: 6 },
} as const

type Rgb = readonly [r: number, g: number, b: number]
const LUMA: Rgb = [0.3, 0.5, 0.2]
const soft = (v: number, most: number): number => most * (1 - Math.exp(-v / most))

/** The same as `ebSettle` in the shader: `all` is the colour with every layer on it, `own` the skin's without any. */
export function settle(all: Rgb, own: Rgb): [number, number, number] {
  const [r, g, b] = all.map((v, i) => v / Math.max(own[i], 1e-4))
  const light = r * LUMA[0] + g * LUMA[1] + b * LUMA[2]
  const kept = 1 - soft(Math.max(0, 1 - (0.5 * (g + b)) / Math.max(r, 1e-3)), FACE.blush)
  const k = (light > 1 ? light : 1 - soft(1 - light, FACE.shade)) / (LUMA[0] + (LUMA[1] + LUMA[2]) * kept)
  return [own[0] * k, own[1] * k * kept, own[2] * k * kept]
}

export interface ShaderText {
  uniforms: Record<string, IUniform>
  fragmentShader: string
}

const f = (n: number): string => n.toFixed(3)
const v3 = (c: readonly number[]): string => `vec3(${c.map(f).join(', ')})`

// Places that three.js itself writes. Other layers put theirs before or right behind them, whether they come earlier or later
// than this one: what is taken down first stays first, and what is held last stays last.
const COLOUR = '#include <color_fragment>'
const SURFACE = '#include <lights_physical_fragment>'
const SUM = 'vec3 totalDiffuse ='

const HEAD = /* glsl */ `uniform float uNaturalFace;
uniform float uNaturalHome;
`
const SETTLE = /* glsl */ `vec3 ebSettle(vec3 all, vec3 own) {
  vec3 c = all / own;
  float light = dot(c, ${v3(LUMA)});
  float blush = max(0.0, 1.0 - 0.5 * (c.g + c.b) / max(c.r, 1e-3));
  float kept = 1.0 - ${f(FACE.blush)} * (1.0 - exp(-blush / ${f(FACE.blush)}));
  float shade = max(0.0, 1.0 - light);
  vec3 h = vec3(1.0, kept, kept);
  h *= (light > 1.0 ? light : 1.0 - ${f(FACE.shade)} * (1.0 - exp(-shade / ${f(FACE.shade)}))) / dot(h, ${v3(LUMA)});
  return mix(all, own * h, uNaturalFace);
}
`
const E = FACE.edge
const EDGE = /* glsl */ `{
  float thin = smoothstep(${f(E.from)}, ${f(E.gone)}, length(fwidth(normal))) * (1.0 - smoothstep(${f(E.near)}, ${f(E.far)}, length(vViewPosition)));
  float left = 1.0 - thin * uNaturalFace * uNaturalHome;
  totalEmissiveRadiance *= left;
  reflectedLight.directSpecular *= left;
  reflectedLight.indirectSpecular *= left;
}
`
const EYE = /* glsl */ `{
  float home = uNaturalFace * uNaturalHome;
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), ${v3(FACE.eye.sky)}, home);
  reflectedLight.directDiffuse *= mix(1.0, ${f(FACE.eye.sun)}, home);
  reflectedLight.directSpecular *= mix(1.0, ${f(FACE.eye.shine)}, home);
  totalEmissiveRadiance *= mix(1.0, ${f(FACE.eye.glow)}, home);
}
`

/** Puts the rules into the shader of one fighter's skin or eyes. False if a place for them is missing: it is left as it is. */
export function naturalFace(sh: ShaderText, kind: 'skin' | 'eyes', on: IUniform<number>, home: IUniform<number>): boolean {
  const { fragmentShader: text } = sh
  if (![COLOUR, SURFACE, SUM].every((s) => text.includes(s))) return false
  sh.uniforms.uNaturalFace = on
  sh.uniforms.uNaturalHome = home
  sh.fragmentShader = kind === 'eyes'
    ? HEAD + text.replace(SUM, EYE + SUM)
    : HEAD + SETTLE + text
      .replace(COLOUR, `vec3 ebOwnSkin = max(diffuseColor.rgb, vec3(1e-4));\n${COLOUR}`)
      .replace(SURFACE, `${SURFACE}\ndiffuseColor.rgb = ebSettle(diffuseColor.rgb, ebOwnSkin);\nmaterial.diffuseColor = diffuseColor.rgb * (1.0 - metalnessFactor);`)
      .replace(SUM, EDGE + SUM)
  return true
}

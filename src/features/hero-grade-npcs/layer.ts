// The one thing a citizen's shader learns: what lies on the hero's own pictures (face, hands, eyes, strands of hair) and what
// keeps its own colour. Everything else about the material stays as it is, for whoever has a layer above or below this one.
import * as THREE from 'three'
import { SLOT } from '../../bases/city-details/living-citizens/look.ts'
import { BONES } from '../../bases/city-details/living-citizens/rig.ts'
import type { Rgb } from '../../bases/hero/index.ts'
import { KIND } from './bake.ts'
import type { HeroPictures } from './hero.ts'

export const KEY = '|hero-grade'
const AT = (slot: number): string => `texelFetch(uCrew, ivec2(${BONES.length * 3 + slot}, int(aRow + .5)), 0)`
const POSED = '#include <project_vertex>', COLOUR = '#include <color_fragment>', TILT = '#include <normal_fragment_maps>'

const VERTEX_HEAD = `attribute vec4 aHero;
attribute vec2 aHeroUv;
varying vec4 vHero; // what it is, whether a beard is worn, the height on the figure at rest
varying vec2 vHeroUv;
varying vec3 vHeroHair;
`
const VERTEX = `vHero = vec4(aHero.x, ${AT(SLOT.beard)}.a, position.y, 0.); vHeroUv = aHeroUv; vHeroHair = ${AT(SLOT.hair)}.rgb;
if (aHero.x > ${KIND.own}. - .5) vDye.rgb = aHero.yzw;
${POSED}`

const FRAGMENT_HEAD = `uniform sampler2D uHeroSkin, uHeroSkinN, uHeroEyes, uHeroHair;
uniform vec3 uHeroSkinMid, uHeroHairMid;
varying vec4 vHero;
varying vec2 vHeroUv;
varying vec3 vHeroHair;
const vec3 HERO_LUM = vec3(.2126, .7152, .0722);
`
const FRAGMENT = `int heroKind = int(vHero.x + .5);
vec2 heroX = dFdx(vHeroUv), heroY = dFdy(vHeroUv);
if (heroKind == ${KIND.skin}) {
  vec3 c = textureGrad(uHeroSkin, vHeroUv, heroX, heroY).rgb;
  float k = dot(c, HERO_LUM) / dot(uHeroSkinMid, HERO_LUM);
  // (dark and hardly red is painted hair: scalp, brows, beard. Lips, nostrils and shadows are red)
  float hair = (1. - smoothstep(.3, .65, k)) * (1. - smoothstep(1.7, 2.3, c.r / max(c.g, .001)));
  float beard = step(vHero.z, 1.592);
  vec3 to = vDye.rgb * .74 / uHeroSkinMid;
  // what is paler than the rest, a palm, takes less of a lighter tone: it would burn out
  vec3 skin = c * (1. + min(to - 1., 0.) + max(to - 1., 0.) / max(k, 1.));
  vec3 strand = min(c * vHeroHair / uHeroHairMid, max(c, vHeroHair * 1.4));
  // shaven: the shade of the beard is all that is left of it
  strand = mix(strand, mix(vDye.rgb * .6, vHeroHair, .1), beard * (1. - vHero.y));
  diffuseColor.rgb = mix(skin, strand, hair) * mix(.45, 1., vDye.a);
} else if (heroKind == ${KIND.eyes}) {
  diffuseColor.rgb = textureGrad(uHeroEyes, vHeroUv, heroX, heroY).rgb;
} else if (heroKind == ${KIND.hair}) {
  vec4 t = textureGrad(uHeroHair, vHeroUv, heroX * .6, heroY * .6);
  if (t.a < .42) discard;
  diffuseColor.rgb = vDye.rgb * clamp(dot(t.rgb, HERO_LUM) / dot(uHeroHairMid, HERO_LUM), .35, 2.2) * mix(.4, 1., vDye.a);
}
${COLOUR}`
/** After the citizen's own roughness: a wet eye, skin a little glossier where it is stretched. */
const GLOSS_AT = '#include <normal_fragment_begin>'
const GLOSS = `if (heroKind == ${KIND.eyes}) { roughnessFactor = .16; metalnessFactor = 0.; }
else if (heroKind == ${KIND.hair}) roughnessFactor = .58;
${GLOSS_AT}`
const RELIEF = `${TILT}
if (heroKind == ${KIND.skin}) {
  vec3 p1 = cross(dFdy(-vViewPosition), normal), p0 = cross(normal, dFdx(-vViewPosition));
  vec3 T = p1 * heroX.x + p0 * heroY.x, B = p1 * heroX.y + p0 * heroY.y;
  float det = max(dot(T, T), dot(B, B));
  vec2 t = textureGrad(uHeroSkinN, vHeroUv, heroX, heroY).xy * 2. - 1.;
  if (det > 0.) normal = normalize(normal + (T * t.x + B * t.y) * inversesqrt(det) * faceDirection);
}`

export interface ShaderText { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }

/** (the citizen's material has replaced `map_fragment` with its own; `color_fragment` is the first line after it) */
export function addHero(sh: ShaderText, u: Record<string, THREE.IUniform>): void {
  Object.assign(sh.uniforms, u)
  sh.vertexShader = VERTEX_HEAD + sh.vertexShader.replace(POSED, VERTEX)
  sh.fragmentShader = FRAGMENT_HEAD + sh.fragmentShader.replace(COLOUR, FRAGMENT).replace(GLOSS_AT, GLOSS).replace(TILT, RELIEF)
}

/** A picture that tilts nothing, for a hero without a relief of the skin. */
export function flatPicture(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)
  t.needsUpdate = true
  return t
}

const colour = (c: Rgb): THREE.Color => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace)
export function heroUniforms(p: HeroPictures, flat: THREE.Texture, mid: { skin: Rgb; hair: Rgb }): Record<string, THREE.IUniform> {
  return {
    uHeroSkin: { value: p.skin }, uHeroSkinN: { value: p.skinNormal ?? flat }, uHeroEyes: { value: p.eyes }, uHeroHair: { value: p.hair },
    uHeroSkinMid: { value: colour(mid.skin) }, uHeroHairMid: { value: colour(mid.hair) },
  }
}

/** The layer on one material, over whatever it does already. */
export class HeroLayer {
  readonly material: THREE.Material
  private readonly compile: THREE.Material['onBeforeCompile']
  private readonly key: THREE.Material['customProgramCacheKey']
  private readonly mine: THREE.Material['onBeforeCompile']

  constructor(material: THREE.Material, uniforms: Record<string, THREE.IUniform>) {
    this.material = material
    const compile = (this.compile = material.onBeforeCompile), key = (this.key = material.customProgramCacheKey)
    this.mine = material.onBeforeCompile = (sh, renderer) => {
      compile.call(material, sh, renderer)
      addHero(sh, uniforms)
    }
    material.customProgramCacheKey = () => key.call(material) + KEY
    material.needsUpdate = true
  }

  /** Gives back what was there. A layer that somebody put over ours since keeps it: without the hero's shape it does nothing. */
  off(): void {
    const { material } = this
    if (material.onBeforeCompile !== this.mine) return
    material.onBeforeCompile = this.compile
    material.customProgramCacheKey = this.key
    material.needsUpdate = true
  }
}

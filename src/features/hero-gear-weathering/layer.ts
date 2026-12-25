// The wear, as a last layer in the shaders the outfit's materials have already: pictures, dyes, weave, boots, the arena's
// light all stay under it. It works on what they have come to just before the light is added up (colour, roughness, metal),
// so it follows day and night by itself. No texture, no light, no draw call, one varying.
import * as THREE from 'three'
import { DUSTY, LEATHER, METAL, type Kind, type Wear } from './rules.ts'

/** how much a corner is an outer edge; a shape without it reads 0: scratches only */
export const EDGE_ATTRIBUTE = 'aHgwEdge'
export const KEY = '|hero-gear-weathering-'

export type WearUniforms = Record<'uHgwOn' | 'uHgwDust' | 'uHgwHem' | 'uHgwBare', THREE.IUniform>

/** One hero's numbers, shared by all their materials. */
export const wearUniforms = (w: Wear, hem: number): WearUniforms => ({
  /** 1 = on; 0 leaves everything as it was */
  uHgwOn: { value: 1 },
  uHgwDust: { value: new THREE.Vector4(...w.dust, w.most) },
  /** the hem's height, how far up dust goes, how rough it is, how damp */
  uHgwHem: { value: new THREE.Vector4(hem, w.reach, w.rough, w.damp) },
  uHgwBare: { value: new THREE.Vector3(...w.bare) },
})

const f = (n: number): string => n.toFixed(5)

const vertex = (edged: boolean): string => `#include <begin_vertex>
vHgw = vec4(position, ${edged ? EDGE_ATTRIBUTE : '0.0'});`

const HEAD = /* glsl */ `uniform float uHgwOn;
uniform vec4 uHgwDust;
uniform vec4 uHgwHem;
uniform vec3 uHgwBare;
varying vec4 vHgw; // where it was when it was made (m), and how much of an edge it is
float hgwHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
// 0..1; its middle once the grain is finer than a pixel (it would crawl)
float hgwNoise(vec3 p) {
  vec3 w = fwidth(p);
  float seen = 1.0 - smoothstep(0.35, 0.9, max(w.x, max(w.y, w.z)));
  vec3 i = floor(p);
  vec3 q = fract(p);
  q = q * q * (3.0 - 2.0 * q);
  float a = mix(mix(hgwHash(i), hgwHash(i + vec3(1, 0, 0)), q.x), mix(hgwHash(i + vec3(0, 1, 0)), hgwHash(i + vec3(1, 1, 0)), q.x), q.y);
  float b = mix(mix(hgwHash(i + vec3(0, 0, 1)), hgwHash(i + vec3(1, 0, 1)), q.x), mix(hgwHash(i + vec3(0, 1, 1)), hgwHash(i + vec3(1, 1, 1)), q.x), q.y);
  return mix(0.5, mix(a, b, q.z), seen);
}
`

const SCRATCH = /* glsl */ `
// Short straight scratches, at most one in a square, turned its own way. px: metres to a pixel; finer than that a scratch
// gets fainter, not thinner.
float hgwScratch(vec2 at, float turn, float px) {
  float c = cos(turn), s = sin(turn);
  vec2 p = mat2(c, s, -s, c) * at / vec2(${f(METAL.cell)}, ${f(METAL.cell * 0.4)});
  vec2 cell = floor(p);
  vec2 q = p - cell - 0.5;
  float a = hgwHash(vec3(cell, 3.0 + turn * 7.0));
  float b = hgwHash(vec3(cell, 19.0 + turn * 7.0));
  float off = abs(q.y - (b - 0.5) * 0.6 - q.x * (a - 0.5) * 0.7) * ${f(METAL.cell * 0.4)};
  float line = (1.0 - smoothstep(${f(METAL.half)}, ${f(METAL.half)} + max(px, ${f(METAL.half)}), off)) * min(1.0, ${f(METAL.half * 2.5)} / px);
  return line * (1.0 - smoothstep(0.1 + 0.3 * b, 0.2 + 0.3 * b, abs(q.x))) * step(${f(METAL.few)}, a) * (0.3 + 0.7 * b * b);
}
`

const metal = (kind: 'metal' | 'plate'): string => /* glsl */ `
float hgwRub = 0.0;
if (uHgwOn > 0.0) {
  vec3 at = vHgw.xyz;
  vec3 dx = dFdx(at), dy = dFdy(at);
  float px = max(max(length(dx), length(dy)), 1e-6);
  // scratches lie in the face, from whichever side it looks
  vec3 face = abs(cross(dx, dy));
  vec2 flat_ = face.y > max(face.x, face.z) ? at.xz : face.x > face.z ? at.zy : at.xy;
  float patch_ = hgwNoise(at * 55.0 + 11.0);
  float grain = hgwNoise(at * 420.0 + 5.0);
  // an edge is rubbed here more and there less, never as an even line
  hgwRub = uHgwOn * smoothstep(0.42, 0.95, vHgw.w * (0.45 + 0.75 * patch_) + 0.16 * (grain - 0.5));
  float cut = uHgwOn * max(hgwScratch(flat_, 0.5, px), max(hgwScratch(flat_ + 0.37, 1.9, px), hgwScratch(flat_ + 0.71, 2.7, px))) * (0.35 + 0.9 * patch_);
  vec3 bare = max(uHgwBare * (0.85 + 0.3 * grain), diffuseColor.rgb);
  diffuseColor.rgb = mix(diffuseColor.rgb, bare, min(1.0, ${f(METAL.rub[kind])} * hgwRub + ${f(METAL.bright)} * cut));
  metalnessFactor = mix(metalnessFactor, max(metalnessFactor, 0.85), ${f(METAL.rub[kind])} * hgwRub);
  // rubbed it shines, handled it is duller, and a scratch catches the light from all sides
  roughnessFactor = mix(roughnessFactor, min(roughnessFactor, ${f(METAL.rubbed)}), 0.7 * hgwRub);
  roughnessFactor = clamp(roughnessFactor + ${f(METAL.dull)} * (cut + uHgwOn * (patch_ - 0.5)), 0.08, 1.0);
}
`

/** Creases of leather; `on`: a condition for the pixels that are leather. */
const leather = (on: string): string => /* glsl */ `
if (uHgwOn > 0.0 && ${on}) {
  vec3 at = vHgw.xyz;
  bool arm = abs(at.x) > ${f(LEATHER.arm)};
  bool boot = !arm && at.y < ${f(LEATHER.boot)};
  float patch_ = hgwNoise(at * 34.0 + 23.0);
  float grain = hgwNoise(at * 700.0 + 9.0);
  float wander = hgwNoise(at * vec3(60.0, 45.0, 60.0) + 41.0) - 0.5;
  // across what is wound round a limb or the waist: along the arm, up the shaft, round the belt
  float run = arm ? at.x : boot ? at.y : atan(at.x, at.z) * 0.15;
  float px = arm ? length(vec2(dFdx(at.x), dFdy(at.x))) : boot ? length(vec2(dFdx(at.y), dFdy(at.y))) : max(length(dFdx(at)), length(dFdy(at)));
  float crease = pow(0.5 + 0.5 * sin((run + 0.014 * wander) * ${f(LEATHER.tight)}), 6.0) * smoothstep(0.35, 0.75, patch_ + 0.5 * wander);
  // (closer together than a few pixels they are gone)
  crease *= 1.0 - smoothstep(0.0012, 0.004, px);
  float much = uHgwOn * (boot ? ${f(LEATHER.boots)} : 1.0);
  float handled = clamp(0.6 * vHgw.w + smoothstep(0.55, 0.8, 1.0 - patch_), 0.0, 1.0);
  roughnessFactor = clamp(roughnessFactor + much * (${f(LEATHER.rough)} * crease - ${f(LEATHER.handled)} * handled + 0.1 * (grain - 0.5)), 0.2, 1.0);
  diffuseColor.rgb *= 1.0 + much * (0.22 * vHgw.w * patch_ + 0.12 * (patch_ - 0.5) - ${f(LEATHER.dark)} * crease);
}
`

const DUST = /* glsl */ `
if (uHgwOn > 0.0) {
  vec3 at = vHgw.xyz;
  float up = (at.y - uHgwHem.x) / uHgwHem.y;
  if (up < 1.4) {
    float cloud = hgwNoise(at * vec3(17.0, 11.0, 17.0) + 3.0);
    float smear = hgwNoise(at * vec3(75.0, 14.0, 75.0) + 31.0);
    float grain = 0.5 * hgwNoise(at * 380.0 + 13.0) + 0.5 * hgwNoise(at * 930.0 + 57.0);
    // settled() in rules.ts, made uneven by the noise
    float torn = up + 0.5 * (cloud - 0.5) + 0.22 * (smear - 0.5);
    float lies = 1.0 - smoothstep(0.0, 1.0, torn);
    lies *= lies;
    // damp: dark up to a soft, wavering height, and a breath of salt where it has dried
    float wet = uHgwOn * uHgwHem.w * (1.0 - smoothstep(0.2, 0.7, torn));
    float salt = 0.3 * uHgwHem.w * smoothstep(0.35, 0.6, torn) * (1.0 - smoothstep(0.6, 0.85, torn)) * smoothstep(0.35, 0.75, smear);
    float dust = uHgwOn * min(1.0, uHgwDust.a * lies * (0.55 + 0.9 * grain) + salt);
    // (a thin film: on dark cloth it is a darker dust than on pale cloth)
    vec3 film = min(uHgwDust.rgb, diffuseColor.rgb * ${f(DUSTY.over)} + uHgwDust.rgb * ${f(DUSTY.film)});
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - wet), film * (0.8 + 0.4 * grain), dust);
    roughnessFactor = mix(roughnessFactor, uHgwHem.z, max(dust, wet));
    metalnessFactor *= 1.0 - dust;
  }
}
`

const BODY: Readonly<Record<Kind, string>> = {
  metal: metal('metal'),
  plate: metal('plate'),
  leather: leather('true'),
  cloth: DUST,
  // the picture of the trim: ribbons above, leather straps and the belt below
  trim: `#ifdef USE_MAP
bool hgwStrap = fract(vMapUv.y) > ${f(LEATHER.straps)};
#else
const bool hgwStrap = false;
#endif
${leather('hgwStrap')}
if (!hgwStrap) {${DUST}}
`,
}

/** the first line after colour, roughness and metalness are known */
const BEFORE_LIGHT = '#include <normal_fragment_begin>'
const LACQUER = '#include <lights_physical_fragment>'

export interface ShaderSource {
  uniforms: Record<string, THREE.IUniform>
  vertexShader: string
  fragmentShader: string
}

export function addWear(sh: ShaderSource, kind: Kind, uniforms: WearUniforms): void {
  const solid = kind === 'metal' || kind === 'plate'
  const edged = solid || kind === 'leather'
  Object.assign(sh.uniforms, uniforms)
  // (one of ours that went silent under somebody else's layer: it speaks again, with these numbers)
  if (sh.fragmentShader.includes('uniform float uHgwOn;')) return
  sh.vertexShader = `${edged ? `attribute float ${EDGE_ATTRIBUTE};\n` : ''}varying vec4 vHgw;\n` + sh.vertexShader.replace('#include <begin_vertex>', vertex(edged))
  sh.fragmentShader = HEAD + (solid ? SCRATCH : '') + sh.fragmentShader.replace(BEFORE_LIGHT, BODY[kind] + BEFORE_LIGHT)
  // where the edge is bare the lacquer is gone
  if (solid) sh.fragmentShader = sh.fragmentShader.replace(LACQUER, `${LACQUER}
#ifdef USE_CLEARCOAT
material.clearcoat *= 1.0 - 0.8 * hgwRub;
#endif`)
}

/**
 * The layer on one material. What was there runs first and its program key stays, ours added at the end. `off` gives both
 * back; if somebody has added theirs since, ours falls silent under it.
 */
export class WearLayer {
  readonly material: THREE.Material
  private readonly compile: THREE.Material['onBeforeCompile']
  private readonly key: THREE.Material['customProgramCacheKey']
  private readonly mine: THREE.Material['onBeforeCompile']

  constructor(material: THREE.Material, kind: Kind, uniforms: WearUniforms) {
    this.material = material
    const compile = (this.compile = material.onBeforeCompile)
    const key = (this.key = material.customProgramCacheKey)
    this.mine = material.onBeforeCompile = (sh, renderer) => {
      compile.call(material, sh, renderer)
      addWear(sh, kind, uniforms)
    }
    // (three's own key is the text of `onBeforeCompile`, which would now be ours whatever lies below)
    const below = key === THREE.Material.prototype.customProgramCacheKey ? compile.toString() : null
    material.customProgramCacheKey = () => (below ?? key.call(material)) + KEY + kind
    material.needsUpdate = true
  }

  /** Has somebody put back what lay below us? (The wardrobe does when it undresses a hero.) */
  get lost(): boolean {
    return !this.material.customProgramCacheKey().includes(KEY)
  }

  off(): void {
    const { material } = this
    if (material.onBeforeCompile !== this.mine) return
    material.onBeforeCompile = this.compile
    material.customProgramCacheKey = this.key
    material.needsUpdate = true
    // (three.js keeps a program for each key a material had, but only the last uniforms: compiled anew, both fit)
    material.dispose()
  }
}

// The sweat on the skin's own program: one layer over the face's roughness, specular and normals, chained after whatever
// the material already does (the pores of hero-skin.ts, the marks, rim and arena light, the other face features). Its
// program key gets one fixed word when it is put on and never changes after: wet or dry, Low or High, is uniforms only.
import { Material, Vector4, type WebGLProgramParametersWithUniforms as Shader } from 'three'
import { AREAS_GLSL, FACE } from './face.ts'

/** The look of the water, in the skin's own units (mm, roughness, shares). */
export const LOOK = {
  /** bead cells across (mm): the large drops and the fine ones between them */
  cell: 8,
  fine: 3.4,
  /** the two lattices turned (radians), so no row of drops runs along the brow or another */
  turn: 0.52,
  fineTurn: -0.41,
  /** radius in cells: least and most (a large drop 0.8-1.9 mm, a fine one 0.25-0.5 mm) */
  drop: [0.1, 0.24] as const,
  mist: [0.075, 0.15] as const,
  /** most cells with a drop in them, at the fullest: the large and the fine */
  most: 0.38,
  mistMost: 0.26,
  /** cells per pixel at which drops are still whole, and where they have melted into the film */
  resolve: [0.14, 0.42] as const,
  /** the slope a drop's edge stands at (sine of the angle) */
  tilt: 0.8,
  /** roughness of the film at its fullest, of a drop's water */
  filmRough: 0.3,
  dropRough: 0.07,
  /** most of the film's wetness, and of its grazing specular */
  filmMost: 0.8,
  filmSpec: 0.4,
} as const

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n))
/** A turn by `a` radians as GLSL (columns: the turned x and y axes). */
const turn = (a: number): string => `mat2(${f(Math.cos(a))}, ${f(Math.sin(a))}, ${f(-Math.sin(a))}, ${f(Math.cos(a))})`

const VERTEX_PARS = /* glsl */ `
varying vec3 vSweat;
`
const VERTEX = /* glsl */ `
  vSweat = position * 1000.0;
`

const FRAGMENT_PARS = /* glsl */ `
uniform vec4 uSweat;
uniform vec4 uSweatFace;
varying vec3 vSweat;
vec3 swHash(vec2 c) {
  vec3 h = fract(c.xyx * vec3(0.1031, 0.1030, 0.0973));
  h += dot(h, h.yxz + 33.33);
  return fract((h.xxy + h.yxx) * h.zyx);
}
float swNoise(vec2 x) {
  vec2 i = floor(x);
  vec2 u = fract(x);
  u = u * u * (3.0 - 2.0 * u);
  float a = swHash(i).x, b = swHash(i + vec2(1.0, 0.0)).x;
  float c = swHash(i + vec2(0.0, 1.0)).x, d = swHash(i + vec2(1.0, 1.0)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// One lattice of drops, one at most a cell, each with a level of its own at which it stands. Returns its cover (x), the
// slope of its dome pointing out from its middle, as far out as it is (yz), and that share of its radius (w).
vec4 swDrop(vec2 g, float amount, float rMin, float rMax) {
  vec2 cell = floor(g);
  vec3 h = swHash(cell);
  float grow = clamp((amount - h.z) / 0.12, 0.0, 1.0);
  if (grow <= 0.0) return vec4(0.0);
  vec3 k = swHash(cell + 17.0);
  // mostly small, now and then a large one
  float r = mix(rMin, rMax, h.x * sqrt(h.x)) * sqrt(grow);
  vec2 c = vec2(rMax * 1.25) + (1.0 - 2.5 * rMax) * k.xy;
  vec2 d = fract(g) - c;
  // it hangs: longer and fuller below its middle; some a little wider than others
  d.y = (d.y + 0.18 * r) / 1.16;
  d.x *= mix(0.88, 1.12, k.z);
  float q = dot(d, d) / (r * r);
  if (q >= 1.0) return vec4(0.0);
  float s = sqrt(q);
  return vec4(1.0 - smoothstep(0.8, 1.0, s), d / r, s);
}
`

/** Before the lights read the surface: the areas, the film, the drops, their normals and the skin seen through them. */
const SURFACE = /* glsl */ `
float swArea = 0.0, swBeadArea = 0.0, swFilm = 0.0, swBead = 0.0;
if (uSweat.x > 0.001) {
  vec3 swP = vSweat;
  ${AREAS_GLSL}
  // Low uses the same program but skips both lattices, their derivatives and all noise.
  swFilm = swArea * uSweat.x;
  if (uSweat.z > 0.5) {
    // Take derivatives before branching on the local face mask.
    vec2 swQ = vec2(atan(swP.x, swP.z + ${f(FACE.round.axis)}) * ${f(FACE.round.radius)}, swP.y);
    mat2 swM1 = ${turn(LOOK.turn)};
    mat2 swM2 = ${turn(LOOK.fineTurn)};
    vec2 swG1 = swM1 * swQ / ${f(LOOK.cell)} + uSweat.w;
    vec2 swG2 = swM2 * swQ / ${f(LOOK.fine)} + uSweat.w * 1.7 + 0.37;
    vec2 swW1 = fwidth(swG1);
    vec2 swW2 = fwidth(swG2);
    vec3 swN = normalize(nonPerturbedNormal);
    vec3 swV1 = dFdx(-vViewPosition), swV2 = dFdy(-vViewPosition);
    vec2 swQ1 = dFdx(swQ), swQ2 = dFdy(swQ);
    if (swArea + swBeadArea > 0.0) {
      // it gathers in patches first and spreads from them
      float swPatch = 0.65 * swNoise(swP.xy * 0.075 + uSweat.w) + 0.35 * swNoise(swP.xy * 0.19 - uSweat.w);
      swFilm = swArea * clamp(uSweat.x * 1.3 - 0.45 * (1.0 - swPatch), 0.0, 1.0);
      // the film is thicker in some pores than on the ridges between them (gone before it is a pixel)
      float swFine = 1.0 - smoothstep(0.2, 0.6, max(swW2.x, swW2.y));
      swFilm *= 1.0 - 0.18 * swFine * swNoise(swP.xy * 0.62 + uSweat.w);
      float swRes1 = 1.0 - smoothstep(${f(LOOK.resolve[0])}, ${f(LOOK.resolve[1])}, max(swW1.x, swW1.y));
      float swRes2 = 1.0 - smoothstep(${f(LOOK.resolve[0])}, ${f(LOOK.resolve[1])}, max(swW2.x, swW2.y));
      float swAmt = uSweat.y * swBeadArea * (0.75 + 0.5 * swPatch);
      // drops too small to see still wet the skin they stand on
      swFilm = min(1.0, swFilm + 0.3 * swAmt * (1.0 - swRes1));
      vec4 swD = vec4(0.0);
      if (swAmt > 0.001 && swRes1 > 0.0) swD = swDrop(swG1, swAmt * ${f(LOOK.most)}, ${f(LOOK.drop[0])}, ${f(LOOK.drop[1])}) * vec4(swRes1, 1.0, 1.0, 1.0);
      // (a slope worked out on a turned lattice is turned back onto the skin: v * M is the turn undone)
      if (swD.x > 0.0) swD.yz = swD.yz * swM1;
      else if (swAmt > 0.001 && swRes2 > 0.0) {
        swD = swDrop(swG2, swAmt * ${f(LOOK.mistMost)}, ${f(LOOK.mist[0])}, ${f(LOOK.mist[1])}) * vec4(swRes2, 1.0, 1.0, 1.0);
        swD.yz = swD.yz * swM2;
      }
      if (swD.x > 0.0) {
        // the dome's slope along the skin: the frame of the drop cells on the screen (as three's tangent frame from uvs)
        vec3 swA = cross(swV2, swN), swB = cross(swN, swV1);
        vec3 swT = swA * swQ1.x + swB * swQ2.x;
        vec3 swU = swA * swQ1.y + swB * swQ2.y;
        swT *= inversesqrt(max(dot(swT, swT), 1e-20));
        swU *= inversesqrt(max(dot(swU, swU), 1e-20));
        float swTilt = ${f(LOOK.tilt)} * swD.w;
        vec3 swDome = normalize(swN * sqrt(1.0 - swTilt * swTilt) + (swT * swD.y + swU * swD.z) * ${f(LOOK.tilt)});
        // water fills the pores under it: its own smooth face, not theirs
        normal = normalize(mix(normal, swDome, swD.x));
        swBead = swD.x;
        // the skin shows a little darker through its rim (light bent away), and it gathers light into a crescent on its
        // lower side
        float swLens = swD.x * smoothstep(0.2, 0.75, -swD.z);
        float swRim = swD.x * smoothstep(0.55, 0.92, swD.w);
        diffuseColor.rgb *= (1.0 - 0.03 * swD.x - 0.16 * swRim) * (1.0 + 0.2 * swLens);
      }
    }
  }
  diffuseColor.rgb *= 1.0 - 0.045 * swFilm;
}
`

/** After the material is read: water's roughness and its plain dielectric specular, up to a full grazing reflection. */
const LIGHTING = /* glsl */ `
if (swFilm + swBead > 0.0005) {
  float swWet = min(swFilm * ${f(LOOK.filmMost)}, ${f(LOOK.filmMost)});
  material.roughness = mix(material.roughness, max(${f(LOOK.filmRough)}, geometryRoughness + 0.12), swWet);
  material.roughness = mix(material.roughness, min(1.0, ${f(LOOK.dropRough)} + geometryRoughness), swBead);
  float swSpec = max(swWet * ${f(LOOK.filmSpec)} / ${f(LOOK.filmMost)}, swBead);
  material.specularColor = mix(material.specularColor, vec3(0.02), swSpec);
  material.specularF90 = mix(material.specularF90, 1.0, swSpec);
  #ifdef USE_SHEEN
    material.sheenColor *= 1.0 - 0.5 * swSpec;
  #endif
}
`

const BEGIN = '#include <begin_vertex>'
const PHYSICAL = '#include <lights_physical_fragment>'

/** The word the program key gets. */
export const KEY = '|astra-sweat'

/** Whether a program can take the layer (the skin's: three's physical chunks, as hero-skin.ts leaves them). */
export function fits(sh: Pick<Shader, 'vertexShader' | 'fragmentShader'>): boolean {
  return sh.vertexShader.includes(BEGIN) && sh.fragmentShader.includes(PHYSICAL) && sh.fragmentShader.includes('vViewPosition')
    && sh.fragmentShader.includes('#include <normal_fragment_begin>')
}

/** Puts the layer into a program: `sweat` is the body's own (film, beads, detail, seed), `face` its measures. */
export function layer(sh: Shader, sweat: { value: Vector4 }, face: { value: Vector4 }): void {
  if (!fits(sh)) return
  sh.uniforms.uSweat = sweat
  sh.uniforms.uSweatFace = face
  sh.vertexShader = VERTEX_PARS + sh.vertexShader.replace(BEGIN, BEGIN + VERTEX)
  sh.fragmentShader = FRAGMENT_PARS + sh.fragmentShader.replace(PHYSICAL, SURFACE + PHYSICAL + LIGHTING)
}

/** The body's sweat uniform: (film, beads, detail, seed). Doubles from the start, so writes never box on Node 22. */
export function sweatUniform(seed: number): { value: Vector4 } {
  const v = new Vector4(0.5, 0.5, 0.5, 0.5)
  v.set(0, 0, 1, seed)
  return { value: v }
}

/** Every material the layer is on, and how to take it off again. */
export class Layers {
  private readonly undo = new Map<Material, () => void>()

  has(mat: Material): boolean {
    return this.undo.has(mat)
  }

  get size(): number {
    return this.undo.size
  }

  /** Chains the layer after the material's own patch, once. */
  put(mat: Material, sweat: { value: Vector4 }, face: { value: Vector4 }): void {
    if (this.undo.has(mat)) return
    const before = mat.onBeforeCompile
    const oldKey = mat.customProgramCacheKey
    // (three keys a material on its compile hook's source when it has no key of its own)
    const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
    let live = true
    const compile: Material['onBeforeCompile'] = (sh, renderer) => {
      before.call(mat, sh, renderer)
      if (live) layer(sh, sweat, face)
    }
    const key = (): string => (base ?? oldKey.call(mat)) + (live ? KEY : '')
    const restore = (): void => {
      live = false
      if (mat.onBeforeCompile === compile) mat.onBeforeCompile = before
      if (mat.customProgramCacheKey === key) mat.customProgramCacheKey = oldKey
      mat.removeEventListener('dispose', restore)
      this.undo.delete(mat)
      mat.needsUpdate = true
    }
    mat.onBeforeCompile = compile
    mat.customProgramCacheKey = key
    mat.addEventListener('dispose', restore)
    this.undo.set(mat, restore)
    mat.needsUpdate = true
  }

  dispose(): void {
    for (const restore of [...this.undo.values()]) restore()
  }
}

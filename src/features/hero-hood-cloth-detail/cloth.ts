// The cloth of one hero: two materials (the robe with its hood, and the trim) get a few lines more in their shaders, and
// their shapes one small attribute. No picture, no mesh, no draw call and no bone.
import * as THREE from 'three'
import type { BodyParts } from '../../game/body-parts.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { CLOTH, STITCH, SWAY, folds, loose, stepHem, type Hem } from './rules.ts'

/** What is needed of a `BaseHero`. */
export interface Robed {
  readonly look: { readonly faction: FactionId }
  readonly state: { readonly speed: number }
  readonly captain: { readonly lod: { parts(): { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry }[] } }
}

/** x: how loose (0..1), y: how deep in a fold (-1..1). A shape without it reads 0, 0: firm and flat. */
export const ATTRIBUTE = 'aHhcd'

const HANGS = /^(SashEnds|Pendant|PendantStraps)$/
const LOOSE = /^(Coat|CoatTrim)$/

/** The points of a shape that belong to parts of these names. */
function pointsOf(geo: THREE.BufferGeometry, name: RegExp): number[] {
  const parts = geo.userData.parts as BodyParts | undefined
  const at = geo.getAttribute('position')
  const out: number[] = []
  if (!parts || !at) return out
  const yes = parts.names.map((n) => name.test(n))
  for (let i = 0; i < at.count; i++) if (yes[parts.of[i]]) out.push(i)
  return out
}
const spots = (geo: THREE.BufferGeometry, list: readonly number[]): Float32Array => {
  const at = geo.getAttribute('position')
  const out = new Float32Array(list.length * 3)
  list.forEach((i, k) => out.set([at.getX(i), at.getY(i), at.getZ(i)], k * 3))
  return out
}

/** Marks the robe's shapes. They are shared by all heroes of a kind, so each is worked out once. */
export function markCloth(parts: readonly { mesh: THREE.Mesh; geo: THREE.BufferGeometry }[], marked: Set<THREE.BufferGeometry>): void {
  const cloth = parts.filter((p) => /^(coat|trim)$/.test((p.mesh.material as THREE.Material).name))
  let hem: number = SWAY.top
  let over: Float32Array | null = null
  for (const { mesh, geo } of cloth) {
    if (!geo.getAttribute(ATTRIBUTE)) {
      const at = geo.getAttribute('position')
      if (!over) {
        for (const p of cloth) for (const i of pointsOf(p.geo, LOOSE)) hem = Math.min(hem, p.geo.getAttribute('position').getY(i))
        over = Float32Array.from(parts.flatMap((p) => Array.from(spots(p.geo, pointsOf(p.geo, HANGS)))))
      }
      const data = new Int16Array(at.count * 2)
      const list = pointsOf(geo, LOOSE)
      loose(spots(geo, list), hem, over).forEach((k, j) => (data[list[j] * 2] = Math.round(k * 32767)))
      const normal = geo.getAttribute('normal')
      if ((mesh.material as THREE.Material).name === 'coat' && normal && geo.index) {
        const all = Array.from({ length: at.count }, (_, i) => i)
        const n = new Float32Array(at.count * 3)
        for (const i of all) n.set([normal.getX(i), normal.getY(i), normal.getZ(i)], i * 3)
        folds(spots(geo, all), n, geo.index.array).forEach((d, i) => (data[i * 2 + 1] = Math.round(d * 32767)))
      }
      geo.setAttribute(ATTRIBUTE, new THREE.BufferAttribute(data, 2, true))
      marked.add(geo)
    }
    // (an outfit that leaves a piece off is shown through a copy with the same points: parts.ts)
    const shown = mesh.geometry
    if (shown !== geo && shown.getAttribute('position') === geo.getAttribute('position') && !shown.getAttribute(ATTRIBUTE)) {
      shown.setAttribute(ATTRIBUTE, geo.getAttribute(ATTRIBUTE))
      marked.add(shown)
    }
  }
}

const f = (n: number): string => n.toFixed(5)

const VERTEX_PARS = `attribute vec2 ${ATTRIBUTE};
uniform vec3 uHhcd;
varying vec2 vHhcd;
`
// the skirt goes round an axis a little behind the hips; `hhcdOut` is hemOut() in rules.ts
const VERTEX_NORMAL = `#include <beginnormal_vertex>
float hhcdLoose = ${ATTRIBUTE}.x * uHhcd.x;
vec3 hhcdWay = vec3(0.0);
float hhcdOut = 0.0;
vHhcd = vec2(${ATTRIBUTE}.y * uHhcd.x, 0.0);
if (hhcdLoose > 0.0) {
  float hhcdR = atan(position.x, position.z + 0.05);
  hhcdWay = vec3(sin(hhcdR), 0.0, cos(hhcdR));
  float hhcdSide = max(0.0, hhcdWay.x * sin(uHhcd.z));
  float hhcdRun = 5.0 * hhcdR - 2.0 * uHhcd.z;
  hhcdOut = hhcdLoose * uHhcd.y * (${f(SWAY.ripple)} * (0.5 + 0.5 * sin(hhcdRun)) + ${f(SWAY.swing)} * hhcdSide * hhcdSide);
  float hhcdFlute = ${f(CLOTH.flute.round)} * hhcdR + 1.4 * sin(2.0 * hhcdR + 0.7) + 0.35 * uHhcd.y * sin(uHhcd.z);
  objectNormal = normalize(objectNormal - vec3(hhcdWay.z, 0.0, -hhcdWay.x) * hhcdLoose
    * (${f(CLOTH.flute.lean)} * cos(hhcdFlute) + ${f(SWAY.ripple * 12)} * uHhcd.y * cos(hhcdRun)));
  vHhcd.y = hhcdLoose * (0.5 - 0.5 * sin(hhcdFlute));
}`
const VERTEX_PLACE = `#include <begin_vertex>
transformed += hhcdWay * hhcdOut;`

const FRAGMENT_PARS = `uniform vec3 uHhcd;
uniform vec4 uHhcdThread;
varying vec2 vHhcd;
float hhcdHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
`

// Two threads over and under each other. It fades out before a thread is smaller than two pixels, so it never shimmers.
const WEAVE_COLOR = `#include <color_fragment>
vec2 hhcdLean = vec2(0.0);
#ifdef USE_MAP
{
  vec2 p = vMapUv * vec2(${f(CLOTH.threads[0])}, ${f(CLOTH.threads[1])});
  vec2 w = fwidth(p);
  float near = uHhcd.x * (1.0 - smoothstep(0.22, 0.6, max(w.x, w.y)));
  if (near > 0.0) {
    vec2 cell = floor(p);
    vec2 q = p - cell - 0.5;
    float warp = mod(cell.x + cell.y, 2.0);
    float across = mix(q.y, q.x, warp);
    float slub = hhcdHash(mix(cell.y + 57.0, cell.x, warp)) - 0.5;
    diffuseColor.rgb *= 1.0 + near * (${f(CLOTH.weave.shade)} * (0.667 - 4.0 * across * across)
      + ${f(CLOTH.weave.tint)} * (warp - 0.5) + ${f(CLOTH.weave.slub * 2)} * slub);
    hhcdLean = near * ${f(CLOTH.weave.lean)} * mix(vec2(0.0, across), vec2(across, 0.0), warp);
  }
}
#endif
{
  // (light goes from thread to thread in a fold: it is darker there, and deeper in colour)
  float valley = max(0.0, vHhcd.x) * ${f(CLOTH.fold.dark)} + vHhcd.y * ${f(CLOTH.flute.dark)};
  diffuseColor.rgb *= pow(clamp(diffuseColor.rgb, 0.02, 1.0), vec3(valley * 0.35)) * (1.0 - valley) * (1.0 + max(0.0, -vHhcd.x) * ${f(CLOTH.fold.light)});
}`

// Thread that lies on the ribbon, sunk where the needle went in. uHhcdThread: its colour, and 1 where the ribbon has none painted.
const STITCH_COLOR = `#include <color_fragment>
vec2 hhcdLean = vec2(0.0);
#ifdef USE_MAP
if (vMapUv.y < ${f(STITCH.ribbon)}) {
  float sewn = uHhcdThread.a;
  float row = 1.0;
${STITCH.rows.map((y) => `  if (abs(vMapUv.y - ${f(y)}) < abs(row)) row = vMapUv.y - ${f(y)};`).join('\n')}
  float s = vMapUv.x * mix(${f(STITCH.painted.count)}, ${f(STITCH.sewn.count)}, sewn);
  vec2 w = vec2(fwidth(s), fwidth(vMapUv.y));
  float half_ = mix(${f(STITCH.painted.half)}, ${f(STITCH.sewn.half)}, sewn);
  float run = mix(${f(STITCH.painted.thread)}, ${f(STITCH.sewn.thread)}, sewn);
  // (-1 .. 1 along the thread and across it)
  float along = (fract(s) - run * 0.5) / (run * 0.5);
  float across = row / half_;
  float near = uHhcd.x * (1.0 - smoothstep(0.18, 0.5, w.x));
  float thread = (1.0 - smoothstep(1.0 - min(1.0, w.y / half_), 1.0 + w.y / half_, abs(across))) * (1.0 - smoothstep(0.8, 1.05, abs(along)));
  // far off the single stitches run together into one paler line
  float line = mix(run * (1.0 - smoothstep(0.6, 1.4 + w.y / half_, abs(across))) * uHhcd.x, thread * near, near);
  float pull = near * (1.0 - thread) * (1.0 - smoothstep(1.0, 4.0, abs(across)));
  diffuseColor.rgb = mix(diffuseColor.rgb, uHhcdThread.rgb, line * sewn);
  diffuseColor.rgb *= (1.0 - 0.3 * pull) * (1.0 + thread * near * (0.3 - 0.45 * along * along));
  hhcdLean = near * thread * vec2(0.55 * along, 0.8 * clamp(across, -1.0, 1.0)) - pull * vec2(0.0, 0.3 * sign(across));
}
#endif`

const NORMAL = `#include <normal_fragment_maps>
#ifdef USE_NORMALMAP_TANGENTSPACE
normal = normalize(normal + tbn * vec3(hhcdLean, 0.0));
#endif`

/** The thread of a plain ribbon, linear; the others have theirs painted on. */
const THREAD: Partial<Record<FactionId, readonly [number, number, number]>> = { stone: [0.42, 0.325, 0.205] }

interface Uniforms {
  /** x: on (1) or off (0), y: how much the hem sways, z: where in its swing it is */
  uHhcd: { value: THREE.Vector3 }
  uHhcdThread: { value: THREE.Vector4 }
}

/** Adds to a material's shader after whatever is there; the answer is what now stands in `onBeforeCompile`, and the way back. */
function patch(mat: THREE.Material, u: Uniforms): { compile: THREE.Material['onBeforeCompile']; undo: () => void } {
  const before = mat.onBeforeCompile
  const key = mat.customProgramCacheKey
  const mine = `${mat.customProgramCacheKey()}${KEY}${mat.name}`
  const compile: THREE.Material['onBeforeCompile'] = (sh, r) => {
    before.call(mat, sh, r)
    Object.assign(sh.uniforms, u)
    sh.vertexShader = VERTEX_PARS + sh.vertexShader.replace('#include <beginnormal_vertex>', VERTEX_NORMAL).replace('#include <begin_vertex>', VERTEX_PLACE)
    sh.fragmentShader = FRAGMENT_PARS + sh.fragmentShader
      .replace('#include <color_fragment>', mat.name === 'coat' ? WEAVE_COLOR : STITCH_COLOR)
      .replace('#include <normal_fragment_maps>', NORMAL)
  }
  const keyed = (): string => mine
  mat.onBeforeCompile = compile
  mat.customProgramCacheKey = keyed
  mat.needsUpdate = true
  return {
    compile,
    undo() {
      // (somebody has added to it since: theirs stays, and ours is switched off by `uHhcd.x`)
      if (mat.onBeforeCompile !== compile || mat.customProgramCacheKey !== keyed) return
      mat.onBeforeCompile = before
      mat.customProgramCacheKey = key
      mat.needsUpdate = true
    },
  }
}
const KEY = '|hhcd-'

interface Sewn {
  mat: THREE.Material
  /** what stood in `onBeforeCompile` when it was last looked at */
  seen: THREE.Material['onBeforeCompile']
  undo: () => void
}

export class Cloth {
  readonly hem: Hem = { amount: 0, phase: 0 }
  private readonly hero: Robed
  private readonly u: Uniforms
  private readonly sewn: Sewn[] = []

  /** `marked`: the shapes that were given the attribute, so that it can be taken off them again. */
  constructor(hero: Robed, marked: Set<THREE.BufferGeometry>) {
    this.hero = hero
    const thread = THREAD[hero.look.faction]
    this.u = { uHhcd: { value: new THREE.Vector3(1, 0, 0) }, uHhcdThread: { value: new THREE.Vector4(...(thread ?? [0, 0, 0]), thread ? 1 : 0) } }
    const parts = hero.captain.lod.parts()
    markCloth(parts, marked)
    for (const mat of new Set(parts.map((p) => p.mesh.material as THREE.MeshStandardMaterial)))
      if (/^(coat|trim)$/.test(mat.name) && mat.map) this.sewn.push({ mat, seen: mat.onBeforeCompile, undo: () => {} })
    for (const s of this.sewn) this.sew(s)
  }

  private sew(s: Sewn): void {
    const { compile, undo } = patch(s.mat, this.u)
    s.seen = compile
    s.undo = undo
  }

  /** Before the hero is posed, each frame. */
  update(dt: number, calm: boolean): void {
    for (const s of this.sewn) {
      if (s.mat.onBeforeCompile === s.seen) continue
      // Others dress this body too. What was added over ours holds it still; what put an older one back has lost it.
      if (s.mat.customProgramCacheKey().includes(KEY)) s.seen = s.mat.onBeforeCompile
      else this.sew(s)
    }
    stepHem(this.hem, dt, this.hero.state.speed, calm)
    this.u.uHhcd.value.set(1, this.hem.amount, this.hem.phase)
  }

  /** The robe as it was. */
  dispose(): void {
    this.u.uHhcd.value.set(0, 0, 0)
    for (const s of this.sewn) s.undo()
  }
}

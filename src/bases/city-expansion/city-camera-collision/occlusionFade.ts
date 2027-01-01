// What still comes between the camera and the walker (eaves, awnings, a tree's crown, banners, a battlement) is looked
// through: a soft-edged, dithered hole the size of the hero. The same idea as the match's (src/game/see-through.ts),
// but that one is a wide tube for big fields; in a narrow stair it would open the wall beside the walker too. This one
// is a slim cone, taller than wide, with uniforms of its own: a city's materials never touch the match's.
import * as THREE from 'three'

export const FADE = {
  /** half the hole's width at the lens and at the walker (m) */
  from: 0.25,
  to: 0.6,
  /** it is this much taller than wide */
  tall: 1.75,
  /** the soft edge, as a share of the width */
  edge: 0.45,
  /** it ends this far before the walker (share of the way): what they lean on stays whole */
  stop: 0.84,
  /** at most this much is taken away: a ghost of it stays */
  most: 0.86,
  /** leaves are gone this near the lens, and whole from `leafTo` (m): an ivy brushed past would fill the picture */
  leafFrom: 0.8,
  leafTo: 1.9,
  /** only what is at least this tall is looked through (m) */
  minHeight: 1.2,
  /** the middle of the walker over the feet (m) */
  middle: 1.05,
  /** how quickly it opens and shuts (share a second) */
  ease: 6,
} as const

/** How much is taken away (0..1) of something at `p`, for a lens at `a` and a walker's middle at `b`: the shader's sum. */
export function fadeAt(a: THREE.Vector3Like, b: THREE.Vector3Like, p: THREE.Vector3Like): number {
  const [x, y, z] = [b.x - a.x, b.y - a.y, b.z - a.z]
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / Math.max(1e-4, x * x + y * y + z * z)))
  const d = Math.hypot(p.x - a.x - x * t, (p.y - a.y - y * t) / FADE.tall, p.z - a.z - z * t)
  const r = FADE.from + (FADE.to - FADE.from) * t
  const smooth = THREE.MathUtils.smoothstep
  return (1 - smooth(d, r * (1 - FADE.edge), r)) * (1 - smooth(t, FADE.stop - 0.08, FADE.stop)) * FADE.most
}

const f = (v: number): string => v.toFixed(3)
const VERTEX = `
{
  vec4 ebP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    ebP = instanceMatrix * ebP;
  #endif
  vEbCity = (modelMatrix * ebP).xyz;
}`
const fragment = (leaves: boolean): string => `
if (uEbOpen > 0.001) {
  vec3 ebWay = uEbTo - uEbFrom;
  float ebT = clamp(dot(vEbCity - uEbFrom, ebWay) / max(dot(ebWay, ebWay), 1e-4), 0.0, 1.0);
  vec3 ebOff = vEbCity - uEbFrom - ebWay * ebT;
  ebOff.y /= ${f(FADE.tall)};
  float ebR = mix(${f(FADE.from)}, ${f(FADE.to)}, ebT);
  float ebCut = (1.0 - smoothstep(ebR * ${f(1 - FADE.edge)}, ebR, length(ebOff))) * (1.0 - smoothstep(${f(FADE.stop - 0.08)}, ${f(FADE.stop)}, ebT)) * ${f(FADE.most)} * uEbOpen;${leaves ? `
  ebCut = max(ebCut, (1.0 - smoothstep(${f(FADE.leafFrom)}, ${f(FADE.leafTo)}, distance(vEbCity, uEbFrom))) * uEbOpen);` : ''}
  if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < ebCut) discard;
}`

type Uniforms = { uEbFrom: { value: THREE.Vector3 }; uEbTo: { value: THREE.Vector3 }; uEbOpen: { value: number } }

export class OcclusionFade {
  private readonly uniforms: Uniforms = { uEbFrom: { value: new THREE.Vector3() }, uEbTo: { value: new THREE.Vector3() }, uEbOpen: { value: 0 } }
  private readonly undo: (() => void)[] = []

  /** Patches what stands under `root`: after the city is built, before the hero is put in and before the shaders are
   *  compiled (nothing compiles later). `floors` stay whole: the ground, water. */
  constructor(root: THREE.Object3D, floors: readonly THREE.Object3D[] = []) {
    const whole = new Set<THREE.Object3D>()
    for (const o of floors) o.traverse((c) => void whole.add(c))
    const done = new Set<THREE.Material>()
    root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh || whole.has(o)) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      const { min, max } = mesh.geometry.boundingBox!
      if (max.y - min.y < FADE.minHeight) return
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (done.has(m) || m.transparent || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue
        done.add(m)
        this.patch(m)
      }
    })
  }

  /** How many materials can be looked through. */
  get materials(): number {
    return this.undo.length
  }

  private patch(m: THREE.Material): void {
    const compile = m.onBeforeCompile
    const cacheKey = m.customProgramCacheKey
    const leaves = m.alphaTest > 0
    const key = `${m.customProgramCacheKey()}|eb-city-fade${leaves ? '-leaf' : ''}`
    m.onBeforeCompile = (s, r) => {
      compile.call(m, s, r)
      Object.assign(s.uniforms, this.uniforms)
      s.vertexShader = `varying vec3 vEbCity;\n${s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX}`)}`
      s.fragmentShader = `varying vec3 vEbCity;\nuniform vec3 uEbFrom;\nuniform vec3 uEbTo;\nuniform float uEbOpen;\n${s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${fragment(leaves)}`)}`
    }
    m.customProgramCacheKey = () => key
    m.needsUpdate = true
    this.undo.push(() => {
      m.onBeforeCompile = compile
      m.customProgramCacheKey = cacheKey
      m.needsUpdate = true
    })
  }

  /** Once a frame, after the camera has moved. `feet` is where the walker stands. */
  update(dt: number, camera: THREE.Camera, feet: THREE.Vector3Like, on = true): void {
    const u = this.uniforms
    u.uEbFrom.value.copy(camera.position)
    u.uEbTo.value.set(feet.x, feet.y + FADE.middle, feet.z)
    u.uEbOpen.value += ((on ? 1 : 0) - u.uEbOpen.value) * (1 - Math.exp(-FADE.ease * Math.max(0, dt)))
  }

  /** Gives the materials back as they were (some are shared and outlive the city). */
  dispose(): void {
    for (const off of this.undo) off()
    this.undo.length = 0
  }
}

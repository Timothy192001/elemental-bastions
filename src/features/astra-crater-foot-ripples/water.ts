// The Trial's crater water (src/game/trial-visuals.ts `craterWater`, the mesh 'trial-water') learns the boots' rings.
// Nothing is added to the scene: the one water material gets a few lines more in its own shader, after the wind's
// cat's-paws have tilted its normal and before the light is worked out, so the rings break up the mirrored sky and the sun's
// glints, and the shoreline foam laid over the same material (faction-surface-shimmer) stays as it is. The rings read the
// water's own depth (`vDeep`) to die out on the bank. Which shader it has is settled when the map is built, before the
// game compiles it; the ring count is a define, so the program is the material's own and never changes mid-match.
import * as THREE from 'three'
import { RIPPLES } from '../../game/ripples.ts'
import { RING } from './rules.ts'

export const WATER_NAME = 'trial-water'
const KEY = 'eb-trial-water'

export interface RingUniforms {
  uCfrNow: THREE.IUniform<number>
  uCfrGain: THREE.IUniform<number>
  uCfrA: THREE.IUniform<THREE.Vector4[]>
  uCfrB: THREE.IUniform<THREE.Vector4[]>
}

export function ringUniforms(slots: number): RingUniforms {
  return {
    uCfrNow: { value: 0 },
    uCfrGain: { value: 1 },
    uCfrA: { value: Array.from({ length: slots }, () => new THREE.Vector4(0, 0, -1e6, 0)) },
    uCfrB: { value: Array.from({ length: slots }, () => new THREE.Vector4(0, 0, 0, 1)) },
  }
}

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v))

/** The lines the water gets (`slots`: its CFR_N). */
export function ringGlsl(): { pars: string; body: string } {
  const pars = /* glsl */ `
uniform float uCfrNow;
uniform float uCfrGain;
uniform vec4 uCfrA[CFR_N];
uniform vec4 uCfrB[CFR_N];`
  const body = /* glsl */ `
  {
    // the boots' rings (astra-crater-foot-ripples): the lagoon's timing, a train of crests behind a sharp leading one,
    // the boot's own dimple while it is young; dying out where the water thins to nothing at the bank
    vec2 cfrS = vec2(0.0);
    for (int i = 0; i < CFR_N; i++) {
      vec4 a = uCfrA[i];
      float age = uCfrNow - a.z;
      if (a.w <= 0.0 || age <= 0.0 || age >= ${f(RIPPLES.life)}) continue;
      vec4 b = uCfrB[i];
      vec2 q = vTrialW.xz - b.xy;
      if (dot(q, q) > b.z * b.z) continue;
      vec2 d = vTrialW.xz - a.xy;
      float L = length(d) + 0.001;
      float dd = L - (${f(RIPPLES.start)} + age * ${f(RIPPLES.speed)});
      float tail = ${f(RING.tail)} + age * ${f(RING.tailGrow)};
      float young = 1.0 - age * ${f(RING.splashFade)};
      if ((dd > 0.14 || dd < -2.4 * tail) && (young <= 0.0 || L > 0.45)) continue;
      float k = a.w * (1.0 - age / ${f(RIPPLES.life)}) * inversesqrt(1.0 + L * ${f(RING.spread)});
      float lam = (${f(RING.crest)} + age * ${f(RING.crestGrow)}) * b.w;
      float env = dd > 0.0 ? exp(-dd * dd * ${f(RING.ahead)}) : exp(-(dd * dd) / (tail * tail));
      float s = sin(dd * 6.2831853 / lam) * env * k;
      if (young > 0.0) s += sin(L * ${f(RING.splashK)}) * exp(-L * L * ${f(RING.splashW)}) * young * a.w * ${f(RING.splash)};
      cfrS += (d / L) * s;
    }
    cfrS *= uCfrGain * ${f(RING.gain)} * smoothstep(0.0, ${f(RING.bank)}, vDeep);
    normal = normalize(normal - (viewMatrix * vec4(cfrS.x, 0.0, cfrS.y, 0.0)).xyz);
  }`
  return { pars, body }
}

/** Whether this mesh is the Trial's crater water. */
export function isCraterWater(o: THREE.Object3D): o is THREE.Mesh {
  if (!(o instanceof THREE.Mesh) || o.name !== WATER_NAME || Array.isArray(o.material)) return false
  const m = o.material
  return m instanceof THREE.MeshStandardMaterial && m.customProgramCacheKey().startsWith(KEY)
}

/** Lays the rings over the crater water of whatever is put in a scene, and takes them off again. */
export class CraterWaters {
  /** what was changed, for checks */
  readonly dressed = new Set<THREE.Material>()
  readonly uniforms: RingUniforms
  readonly slots: number
  /** shaders that took the lines (a material compiled after being dressed) */
  compiled = 0
  private readonly undo = new Map<THREE.Material, () => void>()

  constructor(slots: number, uniforms: RingUniforms) {
    this.slots = slots
    this.uniforms = uniforms
  }

  /** Looks through `root`; the number of materials dressed now. */
  dress(root: THREE.Object3D): number {
    let n = 0
    root.traverse((o) => {
      if (!isCraterWater(o)) return
      const m = o.material as THREE.MeshStandardMaterial
      if (this.dressed.has(m)) return
      this.change(m)
      n++
    })
    return n
  }

  private change(m: THREE.MeshStandardMaterial): void {
    const { uniforms, slots } = this
    const before = m.onBeforeCompile
    const ownBefore = Object.hasOwn(m, 'onBeforeCompile')
    const defines = m.defines
    const glsl = ringGlsl()
    let live = true
    const compile: THREE.Material['onBeforeCompile'] = (s, renderer) => {
      before.call(m, s, renderer)
      if (!live) return
      // (the water's own lines give it its world position and depth; without them there is nothing to lay rings on)
      if (!s.fragmentShader.includes('vTrialW') || !s.fragmentShader.includes('vDeep')) return
      if (!s.fragmentShader.includes('#include <clearcoat_normal_fragment_begin>')) return
      Object.assign(s.uniforms, uniforms)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>${glsl.pars}`)
        .replace('#include <clearcoat_normal_fragment_begin>', `${glsl.body}\n#include <clearcoat_normal_fragment_begin>`)
      this.compiled++
    }
    m.onBeforeCompile = compile
    // a define of its own, so the program is never one compiled for the plain water: the cache key itself stays the
    // water's, which is how others know this material
    m.defines = { ...(defines ?? {}), CFR_N: slots }
    m.needsUpdate = true
    this.dressed.add(m)
    this.undo.set(m, () => {
      live = false
      if (m.onBeforeCompile === compile) {
        if (ownBefore) m.onBeforeCompile = before
        else delete (m as Partial<THREE.Material>).onBeforeCompile
      }
      if (m.defines && 'CFR_N' in m.defines) {
        const rest = { ...m.defines }
        delete rest.CFR_N
        m.defines = rest
      }
      m.needsUpdate = true
    })
  }

  /** What stood in `root` is gone, or about to be freed. */
  forget(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return
      this.dressed.delete(o.material)
      this.undo.delete(o.material)
    })
  }

  dispose(): void {
    for (const off of this.undo.values()) off()
    this.undo.clear()
    this.dressed.clear()
  }
}

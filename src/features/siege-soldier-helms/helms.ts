// The helms of everybody in a base siege: one instanced mesh a helm (four draws, however many soldiers), each on the head that
// the crowd's soldier shows in this very picture. Who is in the picture is noted as the crowd takes them in; the helms are put on
// as the crowd sends its numbers off, so they go by the last word on where a soldier is, how pale they are and how see-through.
//
// Everything lives in arrays made once: numbers handed from function to function leave garbage behind on Node 22 and on phones.
import * as THREE from 'three'
import { DITHER_GLSL } from '../../game/lod.ts'
import type { TroopRole } from '../../bases/army/roster/index.ts'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'
import { pictureOf, readHeads, type Heads } from './heads.ts'
import { HELMS, HELM_OF, type Dress, type Helm } from './rules.ts'
import { shapeOf } from './shapes.ts'

/** Helms of one kind at once (`crowd.ts` holds no more soldiers of one element and distance). */
export const MOST = 320
type Band = Baked['bands'][number]

/** `aLit`: how the soldier pales (rgb), and how much of them is left out, with 2 more on the defenders' side. */
const VERTEX = 'attribute float aStuff;\nattribute vec4 aLit;\nuniform vec3 uDye[2];\nuniform vec3 uMetal[2];\nvarying float vStuff;\nvarying vec4 vLit;\n'
const COLOUR = `vStuff = aStuff;
int ebSide = aLit.w > 1.5 ? 1 : 0;
vLit = vec4(aLit.rgb, aLit.w - 2.0 * float(ebSide));
vColor = color * (aStuff < 0.5 ? uMetal[ebSide] : aStuff < 1.5 ? uDye[ebSide] : vec3(1.0));`
type Uniforms = Record<'uDye' | 'uMetal', { value: THREE.Color[] }>
/** Coloured at the corners by what they are made of; pales and is seen through as its soldier is. */
function surface(uniforms: Uniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.55, side: THREE.DoubleSide })
  m.name = 'siege-soldier-helms'
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = VERTEX + s.vertexShader.replace('#include <color_vertex>', COLOUR)
    s.fragmentShader = `varying float vStuff;\nvarying vec4 vLit;\n${DITHER_GLSL}\n${s.fragmentShader}`
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vLit.w > 0.0 && ebDither() < vLit.w) discard;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vStuff > 0.5) roughnessFactor = 0.8;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (vStuff > 0.5) metalnessFactor = 0.0;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vLit.rgb;')
  }
  m.customProgramCacheKey = () => 'eb-siege-helms'
  return m
}

/** One kind of helm: its mesh, and how each one's soldier is lit and faded. */
interface Kind { mesh: THREE.InstancedMesh; lit: THREE.InstancedBufferAttribute; ranges: { start: number; count: number }[] }

/** The renderer empties a list of update ranges once it has sent them; ours keep their one range for good, so a picture
 *  makes no list (a fresh list of one is 50 bytes, one emptied and filled again 17). */
const keepRanges = (): void => {}
/** Each attribute is given its range once; after that only its length changes. */
function own(a: THREE.InstancedBufferAttribute, r: { start: number; count: number }): void {
  a.updateRanges = [r]
  a.clearUpdateRanges = keepRanges
}
function send(a: THREE.InstancedBufferAttribute, r: { start: number; count: number }, n: number): void {
  r.count = n * a.itemSize
  a.needsUpdate = true
}

export class Helms {
  readonly group = new THREE.Group()
  /** who wears one in this picture */
  worn = 0
  private readonly tones: Uniforms = { uDye: { value: [new THREE.Color(), new THREE.Color()] }, uMetal: { value: [new THREE.Color(), new THREE.Color()] } }
  private readonly mat = surface(this.tones)
  private readonly kinds: Kind[]
  private readonly counts = new Int32Array(HELMS.length)
  private readonly heads = new Map<Baked, Heads | null>()
  /** taken in for this picture: whose body, which of the crowd's lists, which place in it, which helm, whose colours */
  private noted = 0
  private readonly body: Baked[] = []
  private readonly band: Band[] = []
  private readonly spot = new Int32Array(MOST * HELMS.length)
  private readonly helm = new Uint8Array(MOST * HELMS.length)
  private readonly side = new Uint8Array(MOST * HELMS.length)

  constructor() {
    this.group.name = 'siege-soldier-helms'
    this.kinds = HELMS.map((h) => {
      const g = shapeOf(h)
      const mesh = new THREE.InstancedMesh(g, this.mat, MOST)
      mesh.name = `siege-helm-${h}`
      const lit = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4)
      g.setAttribute('aLit', lit)
      for (const a of [mesh.instanceMatrix, lit]) a.setUsage(THREE.DynamicDrawUsage)
      // (left out one by one, with the soldier under it)
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      mesh.count = 0
      this.group.add(mesh)
      const ranges = [{ start: 0, count: 0 }, { start: 0, count: 0 }]
      own(mesh.instanceMatrix, ranges[0])
      own(lit, ranges[1])
      return { mesh, lit, ranges }
    })
  }

  /** The colours of both sides, before the first picture of a siege. */
  colours(attacker: Dress, defender: Dress): void {
    ;[attacker, defender].forEach(({ dye, metal }, i) => {
      this.tones.uDye.value[i].setHex(dye)
      this.tones.uMetal.value[i].setHex(metal)
    })
  }

  begin(): void {
    this.noted = 0
  }

  /** The crowd has just taken in a soldier of this role as number `at` of `band`. */
  note(b: Baked, band: Band, at: number, role: TroopRole, defends: boolean): void {
    const i = this.noted
    if (i >= this.spot.length) return
    this.noted = i + 1
    this.body[i] = b
    this.band[i] = band
    this.spot[i] = at
    this.helm[i] = HELMS.indexOf(HELM_OF[role])
    this.side[i] = defends ? 2 : 0
  }

  /** Puts a helm on everybody noted, and sends the picture's numbers to the card. */
  end(): void {
    const { counts, kinds } = this
    counts.fill(0)
    this.worn = 0
    let b: Baked | null = null
    let heads: Heads | null = null
    for (let i = 0; i < this.noted; i++) {
      if (this.body[i] !== b) heads = this.headsOf((b = this.body[i]))
      if (heads) this.put(i, heads)
    }
    for (let k = 0; k < kinds.length; k++) {
      const { mesh, lit, ranges } = kinds[k]
      const n = counts[k]
      mesh.count = n
      this.worn += n
      if (!n) continue
      send(mesh.instanceMatrix, ranges[0], n)
      send(lit, ranges[1], n)
    }
  }

  /** The head of `b` in each picture; read anew when somebody has put another texture in the place of the old. */
  headsOf(b: Baked): Heads | null {
    const had = this.heads.get(b)
    if (had === null || (had && had.from === pictureOf(b))) return had
    const now = readHeads(b)
    if (!now) console.warn('Soldier helms: no head to put one on')
    this.heads.set(b, now)
    return now
  }

  /** soldier x head x the size of the head; the head as the card blends the two pictures shown, corner for corner. */
  private put(i: number, { at, size }: Heads): void {
    const k = this.helm[i]
    const n = this.counts[k]
    if (n >= MOST) return
    this.counts[k] = n + 1
    const { mesh, lit } = this.kinds[k]
    const { matrix, anim, glow, fade } = this.band[i]
    const s = this.spot[i]
    const m = matrix.array
    const a = anim.array
    const p = a[s * 4] * 12
    const q = a[s * 4 + 1] * 12
    const w = a[s * 4 + 2]
    const o = s * 16
    const out = mesh.instanceMatrix.array
    for (let c = 0; c < 4; c++) {
      const z = c < 3 ? size[c] : 1
      const x0 = (at[p + c * 3] + (at[q + c * 3] - at[p + c * 3]) * w) * z
      const x1 = (at[p + c * 3 + 1] + (at[q + c * 3 + 1] - at[p + c * 3 + 1]) * w) * z
      const x2 = (at[p + c * 3 + 2] + (at[q + c * 3 + 2] - at[p + c * 3 + 2]) * w) * z
      for (let r = 0; r < 3; r++) out[n * 16 + c * 4 + r] = m[o + r] * x0 + m[o + 4 + r] * x1 + m[o + 8 + r] * x2 + (c === 3 ? m[o + 12 + r] : 0)
      out[n * 16 + c * 4 + 3] = c === 3 ? 1 : 0
    }
    for (let c = 0; c < 3; c++) lit.array[n * 4 + c] = glow.array[s * 3 + c]
    lit.array[n * 4 + 3] = fade.array[s] + this.side[i]
  }

  /** The matrix of the last helm of a kind that was put on, for the test. */
  last(h: Helm): THREE.Matrix4 {
    const k = HELMS.indexOf(h)
    return new THREE.Matrix4().fromArray(this.kinds[k].mesh.instanceMatrix.array, (this.counts[k] - 1) * 16)
  }

  count(h: Helm): number {
    return this.counts[HELMS.indexOf(h)]
  }

  /** The siege is over. */
  clear(): void {
    this.noted = this.worn = 0
    this.body.length = this.band.length = 0
    this.counts.fill(0)
    for (const { mesh } of this.kinds) mesh.count = 0
  }

  dispose(): void {
    this.clear()
    this.group.removeFromParent()
    for (const { mesh } of this.kinds) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    this.mat.dispose()
    this.heads.clear()
  }
}

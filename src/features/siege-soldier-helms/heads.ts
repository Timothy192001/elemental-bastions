// Where the head of a crowd soldier is in every picture baked of them. `Crowd.gripAt` has a place for a hat that is kept nearly
// level and always looks where the hips do: good for a loose hat, but a helm has to nod, turn and fall with the face in it. So
// the head is read from the baked skin itself: skull, hair and eyes keep their shape, and one turn and one shift take them from
// how the body was made to each picture.
import { DataUtils, type BufferAttribute, type DataTexture, type InterleavedBufferAttribute, type Material } from 'three'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'

export interface Heads {
  /** the baked places these were read from: another texture, other heads */
  readonly from: DataTexture
  /** 12 numbers a picture: the head's x, y and z axes and the middle of the eyes' level, in the soldier's own space */
  readonly at: Float32Array
  /** what a helm has to go over, from there: half as wide, up to the crown, half as deep (m), a hood included */
  readonly size: readonly [number, number, number]
}

interface Vat { uVatPos: { value: DataTexture }; uVatRows: { value: number } }
const FIRM = /skin|eyes|hair/
/** Of the head and not of the neck: from this far under the eyes (m), and this far aside at most. */
const HEAD = { under: 0.03, aside: 0.17 } as const

/** The texture a baked soldier is drawn from now, or null. */
export const pictureOf = (b: Baked): DataTexture | null => ((b.bands[0]?.meshes[0]?.material as Material | undefined)?.userData.vat as Vat | undefined)?.uVatPos.value ?? null

type Attr = BufferAttribute | InterleavedBufferAttribute

/** Null for a body with no eyes to go by, or whose texture is not `crowd.ts`'s. */
export function readHeads(b: Baked): Heads | null {
  const from = pictureOf(b)
  const vat = (b.bands[0]?.meshes[0]?.material as Material | undefined)?.userData.vat as Vat | undefined
  const data = from?.image.data as unknown
  if (!from || !vat || !(data instanceof Uint16Array)) return null
  const parts = b.bands[0].meshes.map((m) => ({ name: (m.material as Material).name, place: m.geometry.getAttribute('position') as Attr, id: m.geometry.getAttribute('aVid') as Attr | undefined }))
  const eyes = parts.find((p) => /eyes/.test(p.name))
  if (!eyes) return null
  let level = 0
  for (let i = 0; i < eyes.place.count; i++) level += eyes.place.getY(i) / eyes.place.count

  // the skull: which of the baked corners, and how far each is from the middle in the body as it was made
  const id: number[] = []
  const rest: number[] = []
  let wide = 0, crown = 0, ahead = -9, behind = 9
  for (const { name, place, id: own } of parts) for (let i = 0; own && i < place.count; i++) {
    const x = place.getX(i), y = place.getY(i), z = place.getZ(i)
    if (y < level - HEAD.under || Math.abs(x) > HEAD.aside) continue
    wide = Math.max(wide, Math.abs(x))
    crown = Math.max(crown, y - level)
    ahead = Math.max(ahead, z)
    behind = Math.min(behind, z)
    if (!FIRM.test(name)) continue
    id.push(own.getX(i))
    rest.push(x, y, z)
  }
  const n = id.length
  if (n < 12 || !(crown > 0.05)) return null
  const mid = (ahead + behind) / 2
  const mean = [0, 0, 0]
  for (let i = 0; i < n * 3; i++) mean[i % 3] += rest[i] / n
  for (let i = 0; i < n * 3; i++) rest[i] -= mean[i % 3]
  // least squares: the numbers each corner counts with for each axis (the spread of the skull, turned round)
  const s = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s[r * 3 + c] += rest[i * 3 + r] * rest[i * 3 + c]
  const inv = turned(s)
  if (!inv) return null
  const share = new Float64Array(n * 3)
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) share[i * 3 + c] = inv[c] * rest[i * 3] + inv[3 + c] * rest[i * 3 + 1] + inv[6 + c] * rest[i * 3 + 2]

  const { width, height } = from.image
  const row = vat.uVatRows.value * width
  const frames = Math.floor((height * width) / row)
  const at = new Float32Array(frames * 12)
  const half = DataUtils.fromHalfFloat
  const a = new Float64Array(9)
  const p = new Float64Array(3)
  for (let f = 0; f < frames; f++) {
    a.fill(0)
    p.fill(0)
    for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) {
      const v = half(data[(f * row + id[i]) * 4 + r])
      p[r] += v / n
      for (let c = 0; c < 3; c++) a[c * 3 + r] += v * share[i * 3 + c]
    }
    // (a turn and nothing else: up first, then ahead square to it)
    unit(a, 3)
    const d = a[6] * a[3] + a[7] * a[4] + a[8] * a[5]
    for (let r = 0; r < 3; r++) a[6 + r] -= d * a[3 + r]
    unit(a, 6)
    a[0] = a[4] * a[8] - a[5] * a[7]
    a[1] = a[5] * a[6] - a[3] * a[8]
    a[2] = a[3] * a[7] - a[4] * a[6]
    const o = f * 12
    for (let k = 0; k < 9; k++) at[o + k] = a[k]
    for (let r = 0; r < 3; r++) at[o + 9 + r] = p[r] - a[r] * mean[0] + a[3 + r] * (level - mean[1]) + a[6 + r] * (mid - mean[2])
  }
  return { from, at, size: [wide, crown, (ahead - behind) / 2] }
}

function unit(a: Float64Array, i: number): void {
  const l = Math.sqrt(a[i] * a[i] + a[i + 1] * a[i + 1] + a[i + 2] * a[i + 2]) || 1
  a[i] /= l
  a[i + 1] /= l
  a[i + 2] /= l
}

/** The inverse of a 3x3, or null. */
function turned(m: readonly number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g
  const det = a * A + b * B + c * C
  if (!(Math.abs(det) > 1e-12)) return null
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det)
}

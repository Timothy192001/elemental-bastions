import { BufferAttribute, DynamicDrawUsage, type Object3D, type SkinnedMesh } from 'three'
import { ramp } from '../../game/motion-math.ts'

type Range = { start: number; count: number }

// Three clears the ranges after upload. Widen a pending face upload in
// place. Leave a full upload alone so no new range list is needed.
function dirty(a: BufferAttribute, area: Range): void {
  const r = a.updateRanges[0]
  if (r) {
    const end = Math.max(r.start + r.count, area.start + area.count)
    r.start = Math.min(r.start, area.start)
    r.count = end - r.start
  }
  a.needsUpdate = true
}

const stride = 7

/** Sparse offsets in bind space. The fold between the lips is modelled
 * even on the sealed heads. Spread its two sides and shade its recess. */
export class Jaw {
  private readonly rest: Float32Array
  private readonly span: Range
  private readonly tint: Range
  private position?: BufferAttribute
  private color?: BufferAttribute

  private constructor(private readonly skin: SkinnedMesh, private readonly table: Float32Array,
    first: number, last: number, size: number) {
    this.rest = new Float32Array(table.length / stride * 6)
    this.span = { start: first * 3, count: (last - first + 1) * 3 }
    this.tint = { start: first * size, count: (last - first + 1) * size }
  }

  static fit(root: Object3D): Jaw | undefined {
    const skin = root.getObjectByName('Skin') as SkinnedMesh | undefined
    const eyes = root.getObjectByName('Eyes') as SkinnedMesh | undefined
    if (!skin?.isSkinnedMesh || !eyes?.isSkinnedMesh) return
    const g = eyes.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    const eye = (g.boundingBox!.min.y + g.boundingBox!.max.y) * 500
    const p = skin.geometry.attributes.position
    // Millimetres. The deepest point at the centre seam varies by nearly
    // a centimetre across the five sculpts.
    let lip = 0, depth = Infinity
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) > 0.0035) continue
      const y = p.getY(i) * 1000, z = p.getZ(i) * 1000
      if (eye - y > 62 && eye - y < 79 && z > 65 && z < depth) {
        depth = z
        lip = y
      }
    }
    if (!lip) return
    const offsets: number[] = []
    let first = p.count, last = 0
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * 1000, y = p.getY(i) * 1000 - lip, z = p.getZ(i) * 1000
      const a = Math.abs(x)
      if (a >= 68 || y < -58 || y > 63 || z < 20) continue
      const front = ramp(z, 20, 65)
      const chin = ramp(y, -58, -37) * (1 - ramp(a, 19, 60)) * front
      const middle = (1 - ramp(a, 6, 27)) * front
      const lower = 1 - ramp(y, -1.85, 0.5)
      const drop = lower * (chin * ramp(-y, 0, 21) + middle * (1 - ramp(-y, 0, 21)))
      const lift = middle * (1 - lower) * (1 - ramp(y, 3, 14))
      const cavity = middle * (1 - ramp(Math.abs(y + 0.45), 0.85, 2.8))
        * (1 - ramp(z - depth + a * a * 0.018, 1.1, 4.1))
      // The cheek pads bunch up under the eyes independently of the lip corners.
      const dx = (a - 39) / 17, dy = (y - 38) / 14
      const pad = Math.exp(-dx * dx - dy * dy) * front * (1 - ramp(y, 46, 58))
      if (drop + lift + cavity + pad < 0.01) continue
      first = Math.min(first, i)
      last = i
      offsets.push(i, -x * drop * 0.000065, (1.8 * lift - 10.5 * drop) * 0.001,
        -0.003 * drop - 0.0015 * cavity, pad * 0.0023, pad * 0.00165, cavity)
    }
    if (last > first) return new Jaw(skin, Float32Array.from(offsets), first, last, skin.geometry.attributes.color?.itemSize ?? 3)
  }

  // Restore the exact previous input, including its expression, before
  // HeroFace updates. It can skip unchanged channels or an entire frame.
  restore(upload = false): void {
    const p = this.position, c = this.color
    if (!p) return
    const t = this.table, r = this.rest
    for (let i = 0, j = 0; i < t.length; i += stride, j += 6) {
      p.setXYZ(t[i], r[j], r[j + 1], r[j + 2])
      if (c && t[i + 6]) c.setXYZ(t[i], r[j + 3], r[j + 4], r[j + 5])
    }
    if (upload) {
      dirty(p, this.span)
      if (c) dirty(c, this.tint)
    }
    this.position = this.color = undefined
  }

  apply(motion: { open: number; cheek: number }): void {
    const open = motion.open, cheek = motion.cheek
    const a = this.skin.geometry.attributes
    // Only the private attributes fitted by the face writer are dynamic.
    const p = a.position, color = a.color
    if (!(p instanceof BufferAttribute) || p.usage !== DynamicDrawUsage) return
    const c = color instanceof BufferAttribute && color.usage === DynamicDrawUsage ? color : undefined
    this.position = p
    this.color = c
    const t = this.table, r = this.rest
    const shadow = ramp(open, 0, 0.42)
    for (let i = 0, j = 0; i < t.length; i += stride, j += 6) {
      const v = t[i]
      r[j] = p.getX(v)
      r[j + 1] = p.getY(v)
      r[j + 2] = p.getZ(v)
      p.setXYZ(v, r[j] + t[i + 1] * open, r[j + 1] + t[i + 2] * open + t[i + 4] * cheek,
        r[j + 2] + t[i + 3] * open + t[i + 5] * cheek)
      if (c && t[i + 6]) {
        const k = t[i + 6] * shadow
        r[j + 3] = c.getX(v)
        r[j + 4] = c.getY(v)
        r[j + 5] = c.getZ(v)
        c.setXYZ(v, r[j + 3] * (1 - 0.965 * k), r[j + 4] * (1 - 0.996 * k), r[j + 5] * (1 - 0.99 * k))
      }
    }
    dirty(p, this.span)
    if (c) dirty(c, this.tint)
  }
}

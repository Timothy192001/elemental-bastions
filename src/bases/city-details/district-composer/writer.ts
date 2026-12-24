// Writes many small shaped parts straight into one geometry per material, so a whole city is a handful of meshes.
import * as THREE from 'three'
import { SURFACE, type SurfaceId } from './surfaces.ts'

/** The materials a city is made of. `wall` takes the theme's own pattern. */
export type MatId = 'wall' | 'trim' | 'roof' | 'wood' | 'metal' | 'paving' | 'road' | 'cloth' | 'glow' | 'ground'

export type V3 = readonly [number, number, number]

/** Points round a shape, seen from above: from the front (+z) toward +x. */
export type Ring = readonly V3[]

/** A rectangle with cut corners. `lift` turns its corners up (it then has a point halfway along each side). */
export function rectRing(w: number, d: number, y: number, cut = 0, lift = 0): Ring {
  const x = w / 2
  const z = d / 2
  const c = Math.min(cut, x * 0.95, z * 0.95)
  const u = y + lift
  if (lift !== 0) {
    return [
      [0, y, z], [x - c, u, z], [x, u, z - c],
      [x, y, 0], [x, u, -z + c], [x - c, u, -z],
      [0, y, -z], [-x + c, u, -z], [-x, u, -z + c],
      [-x, y, 0], [-x, u, z - c], [-x + c, u, z],
    ]
  }
  if (c === 0) return [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]]
  return [
    [-x + c, y, z], [x - c, y, z], [x, y, z - c], [x, y, -z + c],
    [x - c, y, -z], [-x + c, y, -z], [-x, y, -z + c], [-x, y, z - c],
  ]
}

export function circleRing(r: number, y: number, sides: number, turn = 0): Ring {
  return Array.from({ length: sides }, (_, i): V3 => {
    const a = (i / sides) * Math.PI * 2 + turn
    return [Math.sin(a) * r, y, Math.cos(a) * r]
  })
}

export interface LoftOptions {
  color: number
  /** Round it off (columns, barrels) instead of leaving every face flat. */
  smooth?: boolean
  top?: boolean
  bottom?: boolean
}

interface Bucket {
  position: number[]
  normal: number[]
  uv: number[]
  color: number[]
  index: number[]
}

/** Baked shade where things meet the ground: this dark at the foot, gone `height` metres up. */
const FOOT = { dark: 0.62, height: 1.5 }

export class CityWriter {
  private readonly buckets = new Map<MatId, Bucket>()
  private readonly tiles: Readonly<Record<MatId, number>>
  private frame = new THREE.Matrix4()
  private part = new THREE.Matrix4()
  private readonly tone = new THREE.Color()
  private floor = 0
  private wear = 1
  private readonly fine: number

  /** `fine`: 0, 1 or 2, coarsest first. */
  constructor(surfaces: Readonly<Record<MatId, SurfaceId | null>>, fine = 2) {
    this.fine = fine
    this.tiles = Object.fromEntries(
      Object.entries(surfaces).map(([m, s]) => [m, s ? SURFACE[s].tile : 1]),
    ) as Record<MatId, number>
  }

  /** Where the next parts belong; `wear` tones them all a little darker or lighter. */
  begin(x: number, y: number, z: number, yaw: number, wear = 1): this {
    this.frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z)
    this.part.copy(this.frame)
    this.floor = y
    this.wear = wear
    return this
  }

  /** Where the next part goes within that: turned about x, z, then y. */
  at(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0): this {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z)
    this.part.multiplyMatrices(this.frame, m)
    return this
  }

  private bucket(mat: MatId): Bucket {
    let b = this.buckets.get(mat)
    if (!b) this.buckets.set(mat, (b = { position: [], normal: [], uv: [], color: [], index: [] }))
    return b
  }

  private vertex(b: Bucket, mat: MatId, p: THREE.Vector3, n: THREE.Vector3, u: number, v: number): number {
    const i = b.position.length / 3
    b.position.push(p.x, p.y, p.z)
    b.normal.push(n.x, n.y, n.z)
    const tile = this.tiles[mat]
    b.uv.push(u / tile, v / tile)
    const foot = mat === 'glow' ? 1 : FOOT.dark + (1 - FOOT.dark) * Math.min(1, Math.max(0, (p.y - this.floor) / FOOT.height))
    const k = mat === 'road' || mat === 'paving' || mat === 'ground' ? this.wear : foot * this.wear
    b.color.push(this.tone.r * k, this.tone.g * k, this.tone.b * k)
    return i
  }

  /** A skin drawn over rings that all have the same number of points, lowest first; a single ring is a flat lid. */
  loft(mat: MatId, rings: readonly Ring[], o: LoftOptions): this {
    const b = this.bucket(mat)
    this.tone.set(o.color)
    const at = rings.map((r) => r.map((p) => new THREE.Vector3(...p).applyMatrix4(this.part)))
    const n = rings[0].length
    const big = widest(rings)
    const round = [0]
    for (let i = 0; i < n; i++) {
      const p = big[i]
      const q = big[(i + 1) % n]
      round.push(round[i] + Math.hypot(q[0] - p[0], q[2] - p[2]))
    }
    const e1 = new THREE.Vector3()
    const e2 = new THREE.Vector3()
    const face = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, s: THREE.Vector3): THREE.Vector3 =>
      // Across the diagonals, so a side that runs to a point still has a facing.
      new THREE.Vector3().crossVectors(e1.subVectors(r, p), e2.subVectors(s, q)).normalize()
    let v = 0
    for (let j = 0; j + 1 < at.length; j++) {
      const rise = at[j][0].distanceTo(at[j + 1][0])
      const flat = at[j].map((p, i) => face(p, at[j][(i + 1) % n], at[j + 1][(i + 1) % n], at[j + 1][i]))
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n
        if (flat[i].lengthSq() < 0.5) continue
        const na = o.smooth ? flat[(i + n - 1) % n].clone().add(flat[i]).normalize() : flat[i]
        const nb = o.smooth ? flat[i].clone().add(flat[k]).normalize() : flat[i]
        const a0 = this.vertex(b, mat, at[j][i], na, round[i], v)
        const a1 = this.vertex(b, mat, at[j][k], nb, round[i + 1], v)
        const a2 = this.vertex(b, mat, at[j + 1][k], nb, round[i + 1], v + rise)
        const a3 = this.vertex(b, mat, at[j + 1][i], na, round[i], v + rise)
        // A side that has shrunk to a point is one triangle, not two.
        if (at[j][i].distanceToSquared(at[j][k]) > 1e-10) b.index.push(a0, a1, a2)
        if (at[j + 1][i].distanceToSquared(at[j + 1][k]) > 1e-10) b.index.push(a0, a2, a3)
      }
      v += rise
    }
    if (o.top !== false) this.cap(b, mat, at[at.length - 1], rings[rings.length - 1], false)
    if (o.bottom) this.cap(b, mat, at[0], rings[0], true)
    return this
  }

  private cap(b: Bucket, mat: MatId, at: THREE.Vector3[], ring: Ring, down: boolean): void {
    const n = new THREE.Vector3().setFromMatrixColumn(this.part, 1).normalize()
    if (down) n.negate()
    const first = at.map((p, i) => this.vertex(b, mat, p, n, ring[i][0], ring[i][2]))[0]
    for (let i = 1; i + 1 < at.length; i++) {
      if (down) b.index.push(first, first + i + 1, first + i)
      else b.index.push(first, first + i, first + i + 1)
    }
  }

  /** A block standing at the current place, its top edges bevelled. `taper` narrows it upward. */
  block(mat: MatId, w: number, h: number, d: number, color: number, o: { bevel?: number; taper?: number; bottom?: boolean } = {}): this {
    const e = Math.min(o.bevel ?? 0.05, h * 0.45, w * 0.3, d * 0.3)
    const t = 1 - (o.taper ?? 0)
    // Bevels nobody would see are left out: all of them on the coarsest tier, the upright ones on small blocks.
    if (this.fine === 0) return this.loft(mat, [rectRing(w, d, 0), rectRing(w * t, d * t, h)], { color, bottom: o.bottom })
    if (Math.min(w, d) < 0.62) {
      return this.loft(mat, [rectRing(w, d, 0), rectRing(w * t, d * t, h - e), rectRing(w * t - e * 2, d * t - e * 2, h)], { color, bottom: o.bottom })
    }
    return this.loft(
      mat,
      [rectRing(w, d, 0, e), rectRing(w * t, d * t, h - e, e), rectRing(w * t - e * 2, d * t - e * 2, h, e * 0.5)],
      { color, bottom: o.bottom },
    )
  }

  /** A plain bar with sharp edges, for what is too thin for a bevel to show. */
  bar(mat: MatId, w: number, h: number, d: number, color: number, bottom = true): this {
    return this.loft(mat, [rectRing(w, d, 0), rectRing(w, d, h)], { color, bottom })
  }

  /** Something turned on a lathe: [radius, height] from the foot up. */
  turned(mat: MatId, profile: readonly (readonly [number, number])[], sides: number, color: number, smooth = true): this {
    return this.loft(mat, profile.map(([r, y]) => circleRing(r, y, sides)), { color, smooth, top: profile[profile.length - 1][0] > 0.01 })
  }

  /** A sheet through a grid of points (rows of the same length), seen from both sides if the material is. */
  sheet(mat: MatId, rows: readonly (readonly V3[])[], color: number): this {
    const b = this.bucket(mat)
    this.tone.set(color)
    const at = rows.map((r) => r.map((p) => new THREE.Vector3(...p).applyMatrix4(this.part)))
    const cols = rows[0].length
    const ids = at.map((row, j) =>
      row.map((p, i) => {
        const across = new THREE.Vector3().subVectors(row[Math.min(cols - 1, i + 1)], row[Math.max(0, i - 1)])
        const along = new THREE.Vector3().subVectors(at[Math.min(at.length - 1, j + 1)][i], at[Math.max(0, j - 1)][i])
        const n = across.cross(along).normalize()
        const q = rows[j][i]
        // Laid flat, a sheet is mapped from above; hung up, from the front.
        const lies = mat === 'road' || mat === 'ground' || mat === 'paving'
        return this.vertex(b, mat, p, n, q[0], lies ? -q[2] : q[1])
      }),
    )
    for (let j = 0; j + 1 < ids.length; j++) {
      for (let i = 0; i + 1 < cols; i++) {
        b.index.push(ids[j][i], ids[j][i + 1], ids[j + 1][i + 1], ids[j][i], ids[j + 1][i + 1], ids[j + 1][i])
      }
    }
    return this
  }

  /** One geometry per material written to. */
  finish(): Map<MatId, THREE.BufferGeometry> {
    const out = new Map<MatId, THREE.BufferGeometry>()
    for (const [mat, b] of this.buckets) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.position, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.normal, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.color, 3))
      g.setIndex(b.index)
      g.computeBoundingSphere()
      out.set(mat, g)
    }
    this.buckets.clear()
    return out
  }
}

/** The ring the pattern is measured along: the biggest, so nothing is stretched. */
function widest(rings: readonly Ring[]): Ring {
  let best = rings[0]
  let size = -1
  for (const r of rings) {
    const s = Math.max(...r.map((p) => Math.hypot(p[0], p[2])))
    if (s > size) [best, size] = [r, s]
  }
  return best
}

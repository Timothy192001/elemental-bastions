// Shapes the Tide city is cut from, and the builder that merges them: one mesh per material and part.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Rng } from '../../core/index.ts'
import { SLOT_SURFACE, type TideSlot } from './materials.ts'
import { TILE } from './textures.ts'

export type P3 = readonly [number, number, number]

/** A solid from flat faces (each a convex loop of points), every one turned to look outward. */
export function solid(faces: readonly (readonly P3[])[]): THREE.BufferGeometry {
  const all = faces.flat()
  const mid = [0, 1, 2].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length)
  const pos: number[] = []
  const nrm: number[] = []
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const n = new THREE.Vector3()
  for (const f of faces) {
    n.set(0, 0, 0)
    // Summed over the loop, so a slightly bent or partly collapsed face still has a normal.
    for (let i = 1; i < f.length - 1; i++) {
      a.set(f[i][0] - f[0][0], f[i][1] - f[0][1], f[i][2] - f[0][2])
      b.set(f[i + 1][0] - f[0][0], f[i + 1][1] - f[0][1], f[i + 1][2] - f[0][2])
      n.add(a.cross(b))
    }
    if (n.lengthSq() < 1e-14) continue
    n.normalize()
    const out = (f[0][0] - mid[0]) * n.x + (f[0][1] - mid[1]) * n.y + (f[0][2] - mid[2]) * n.z
    if (out < 0) n.negate()
    for (let i = 1; i < f.length - 1; i++) {
      const tri = out < 0 ? [f[0], f[i + 1], f[i]] : [f[0], f[i], f[i + 1]]
      for (const p of tri) {
        pos.push(p[0], p[1], p[2])
        nrm.push(n.x, n.y, n.z)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  return g
}

/** A six-sided solid from its lower and upper four corners, both going round the same way. */
export function hexa(lower: readonly P3[], upper: readonly P3[]): THREE.BufferGeometry {
  const sides = lower.map((p, i) => {
    const j = (i + 1) % lower.length
    return [p, lower[j], upper[j], upper[i]]
  })
  return solid([lower, upper, ...sides])
}

/** A plain box standing on y = 0. */
export function slab(w: number, h: number, d: number): THREE.BufferGeometry {
  const ring = (y: number): P3[] => [
    [-w / 2, y, -d / 2],
    [w / 2, y, -d / 2],
    [w / 2, y, d / 2],
    [-w / 2, y, d / 2],
  ]
  return hexa(ring(0), ring(h))
}

let fine = true

/** Runs `work` with small edges left square when `worn` is false: a third of the triangles, for phones. */
export function withWornEdges<T>(worn: boolean, work: () => T): T {
  const before = fine
  fine = worn
  try {
    return work()
  } finally {
    fine = before
  }
}

/** A dressed block standing on y = 0: worn edges, and `taper` its top's size against its foot. */
export function block(w: number, h: number, d: number, bevel = 0.05, taper = 1): THREE.BufferGeometry {
  if (!fine && bevel < 0.06 && taper === 1) return slab(w, h, d)
  const half = [w / 2, h / 2, d / 2]
  const b = Math.min(bevel, w / 3, h / 3, d / 3)
  // The corner point belonging to the face across `axis`: full out on that axis, set in on the other two.
  const at = (axis: number, s: readonly number[]): P3 => {
    const p = [0, 1, 2].map((k) => s[k] * (half[k] - (k === axis ? 0 : b)))
    const y = p[1] + h / 2
    const k = 1 + (taper - 1) * (y / h)
    return [p[0] * k, y, p[2] * k]
  }
  const faces: P3[][] = []
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3
    const v = (a + 2) % 3
    const sign = (sa: number, su: number, sv: number): number[] => {
      const s = [0, 0, 0]
      s[a] = sa
      s[u] = su
      s[v] = sv
      return s
    }
    for (const sa of [-1, 1]) {
      faces.push([at(a, sign(sa, -1, -1)), at(a, sign(sa, 1, -1)), at(a, sign(sa, 1, 1)), at(a, sign(sa, -1, 1))])
      for (const su of [-1, 1]) {
        faces.push([at(a, sign(sa, su, -1)), at(a, sign(sa, su, 1)), at(u, sign(sa, su, 1)), at(u, sign(sa, su, -1))])
      }
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) faces.push([0, 1, 2].map((k) => at(k, [x, y, z])))
  return solid(faces)
}

/** A flat-sided drum standing on y = 0. */
export function drum(sides: number, r0: number, r1: number, h: number, turn = Math.PI / sides): THREE.BufferGeometry {
  const ring = (r: number, y: number): P3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = turn + (i / sides) * Math.PI * 2
      return [Math.sin(a) * r, y, Math.cos(a) * r] as const
    })
  return hexa(ring(r0, 0), ring(r1, h))
}

/** Settled snow: a rounded, uneven pillow lying on y = 0. */
export function pillow(w: number, d: number, h: number, rnd: Rng, cell = 0.6): THREE.BufferGeometry {
  const nx = Math.max(3, Math.min(14, Math.round(w / cell)))
  const nz = Math.max(3, Math.min(14, Math.round(d / cell)))
  const g = new THREE.PlaneGeometry(w, d, nx, nz)
  g.rotateX(-Math.PI / 2)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const u = Math.abs(p.getX(i) / (w / 2))
    const v = Math.abs(p.getZ(i) / (d / 2))
    const round = Math.sqrt(Math.max(0, 1 - u ** 4)) * Math.sqrt(Math.max(0, 1 - v ** 4))
    p.setY(i, round * h * (0.75 + rnd() * 0.4))
  }
  g.computeVertexNormals()
  return g
}

/** A roll of snow along a ridge or an eave, from `a` to `b`. */
export function snowRoll(a: P3, b: P3, r: number, rnd: Rng): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a)
  const along = new THREE.Vector3(...b).sub(from)
  const len = along.length()
  along.divideScalar(len)
  const side = new THREE.Vector3(0, 1, 0).cross(along).normalize()
  const up = along.clone().cross(side)
  const n = Math.max(3, Math.round(len / 0.45))
  const arc = 5
  const pos: number[] = []
  const index: number[] = []
  const p = new THREE.Vector3()
  for (let i = 0; i <= n; i++) {
    const end = Math.min(1, (Math.min(i, n - i) / n) * len * 2.5 + 0.25)
    const k = r * end * (0.75 + rnd() * 0.5)
    for (let j = 0; j <= arc; j++) {
      const t = (j / arc) * Math.PI * 1.24 - Math.PI * 0.12
      p.copy(from)
        .addScaledVector(along, (i / n) * len)
        .addScaledVector(side, Math.cos(t) * k * 1.5)
        .addScaledVector(up, Math.sin(t) * k)
      pos.push(p.x, p.y, p.z)
      if (i < n && j < arc) {
        const o = i * (arc + 1) + j
        index.push(o, o + 1, o + arc + 1, o + 1, o + arc + 2, o + arc + 1)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

/** One ice crystal, foot at y = 0, 1 m tall and about 0.36 m across: six uneven sides and an off-centre point. */
export function crystal(rnd: Rng): THREE.BufferGeometry {
  const n = 6
  const turn = rnd() * Math.PI
  const sides = Array.from({ length: n }, (_, i) => ({ a: turn + ((i + (rnd() - 0.5) * 0.5) / n) * Math.PI * 2, r: 0.15 + rnd() * 0.05 }))
  const ring = (y: number, k: number, skew: number): P3[] =>
    sides.map(({ a, r }) => [Math.sin(a) * r * k, y + Math.cos(a - turn) * skew, Math.cos(a) * r * k] as const)
  const foot = ring(0, 0.84, 0)
  const waist = ring(0.36, 1.02, 0)
  const neck = ring(0.66 + rnd() * 0.08, 0.8, 0.07)
  const tip: P3 = [(rnd() - 0.5) * 0.09, 1, (rnd() - 0.5) * 0.09]
  const faces: P3[][] = [foot]
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    faces.push([foot[i], foot[j], waist[j], waist[i]], [waist[i], waist[j], neck[j], neck[i]], [neck[i], neck[j], tip])
  }
  const g = solid(faces)
  // Dense at the foot, clear at the point.
  const p = g.getAttribute('position')
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const k = 0.5 + 0.5 * Math.min(1, p.getY(i) * 1.15)
    col.set([k * 0.94, k * 0.98, Math.min(1, k + 0.06)], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

/** One icicle, 1 m long, hanging from y = 0, 0.1 m across at the root: beaded, not a clean cone. */
export function icicle(light: boolean): THREE.BufferGeometry {
  const prof = light ? [[0.05, 0.02], [0.027, -0.42]] : [[0.052, 0.02], [0.036, -0.24], [0.022, -0.6]]
  const n = light ? 4 : 5
  const pos: number[] = []
  const nrm: number[] = []
  const put = (r: number, y: number, i: number): void => {
    const a = (i / n) * Math.PI * 2
    pos.push(Math.sin(a) * r, y, Math.cos(a) * r)
    nrm.push(Math.sin(a), -0.05, Math.cos(a))
  }
  prof.forEach(([r, y], k) => {
    const [r1, y1] = prof[k + 1] ?? [0, -1]
    for (let i = 0; i < n; i++) {
      put(r, y, i)
      put(r1, y1, i)
      put(r, y, i + 1)
      if (r1 === 0) continue
      put(r, y, i + 1)
      put(r1, y1, i)
      put(r1, y1, i + 1)
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  return g
}

/** Lays the texture at true size on every triangle: courses level, slates down the slope. */
export function metricUvs(g: THREE.BufferGeometry, tile: number, du = 0, dv = 0): void {
  const p = g.getAttribute('position')
  const uv = new Float32Array(p.count * 2)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const n = new THREE.Vector3()
  const across = new THREE.Vector3()
  const up = new THREE.Vector3()
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    c.fromBufferAttribute(p, i + 2)
    n.copy(b).sub(a).cross(up.copy(c).sub(a)).normalize()
    if (Math.abs(n.y) > 0.97) {
      across.set(1, 0, 0)
      up.set(0, 0, 1)
    } else {
      up.set(0, 1, 0).addScaledVector(n, -n.y).normalize()
      across.copy(up).cross(n)
    }
    for (const [k, v] of [a, b, c].entries()) {
      uv[(i + k) * 2] = v.dot(across) / tile + du
      uv[(i + k) * 2 + 1] = v.dot(up) / tile + dv
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

export interface AddOptions {
  /** Multiplies the slot's colour. */
  tint?: number
}

const KEEP = ['position', 'normal', 'uv', 'color']

/** Gathers the pieces of one part of the city. Icicles are only noted: they become one instanced mesh. */
export class Builder {
  private readonly parts = new Map<TideSlot, THREE.BufferGeometry[]>()
  private readonly frames: THREE.Matrix4[] = [new THREE.Matrix4()]
  readonly icicles: THREE.Matrix4[] = []
  private readonly rnd: Rng

  constructor(rnd: Rng) {
    this.rnd = rnd
  }

  /** Runs `work` with everything it adds moved to (x, y, z) and turned by `yaw`. */
  at(x: number, y: number, z: number, yaw: number, work: () => void): void {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z)
    this.frames.push(this.frames[this.frames.length - 1].clone().multiply(m))
    work()
    this.frames.pop()
  }

  add(slot: TideSlot, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, opts: AddOptions = {}): void {
    let g = geo
    if (g.index) {
      g = g.toNonIndexed()
      geo.dispose()
    }
    for (const name of Object.keys(g.attributes)) if (!KEEP.includes(name)) g.deleteAttribute(name)
    g.translate(x, y, z)
    metricUvs(g, TILE[SLOT_SURFACE[slot]], this.rnd(), this.rnd())
    const count = g.getAttribute('position').count
    const tint = new THREE.Color(opts.tint ?? 0xffffff)
    const had = g.getAttribute('color')
    const col = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      col[i * 3] = tint.r * (had ? had.getX(i) : 1)
      col[i * 3 + 1] = tint.g * (had ? had.getY(i) : 1)
      col[i * 3 + 2] = tint.b * (had ? had.getZ(i) : 1)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.applyMatrix4(this.frames[this.frames.length - 1])
    const list = this.parts.get(slot)
    if (list) list.push(g)
    else this.parts.set(slot, [g])
  }

  /** An icicle hanging from here. */
  hang(x: number, y: number, z: number, length: number, thick = 1): void {
    const s = thick * (0.7 + length * 0.7)
    const m = new THREE.Matrix4().makeRotationY(this.rnd() * 6).scale(new THREE.Vector3(s, length, s)).setPosition(x, y, z)
    this.icicles.push(this.frames[this.frames.length - 1].clone().multiply(m))
  }

  /** A row of icicles between two points, `perMetre` of them, bunched and uneven. */
  fringe(a: P3, b: P3, longest: number, perMetre: number): void {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const n = Math.round(len * perMetre)
    for (let i = 0; i < n; i++) {
      const t = (i + this.rnd()) / n
      const swell = 0.35 + 0.65 * Math.abs(Math.sin(t * len * 1.3 + a[0]))
      this.hang(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, longest * swell * (0.3 + 0.7 * this.rnd()))
    }
  }

  /** Crystals sprouting together: the tallest in the middle, the rest leaning away from it. */
  sprout(x: number, y: number, z: number, height: number, count: number, spread: number): void {
    for (let i = 0; i < count; i++) {
      const g = crystal(this.rnd)
      placeCrystal(g, i, count, height, spread, this.rnd)
      this.add('ice', g, x, y, z)
    }
  }

  /** One mesh per material. Empties the builder. */
  meshes(materials: Readonly<Record<TideSlot, THREE.Material>>): THREE.Mesh[] {
    const out: THREE.Mesh[] = []
    for (const [slot, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), materials[slot])
      for (const g of list) g.dispose()
      mesh.name = `tide-${slot}`
      mesh.castShadow = slot !== 'snow' && slot !== 'water' && slot !== 'glass'
      mesh.receiveShadow = true
      out.push(mesh)
    }
    this.parts.clear()
    return out
  }
}

/** Scales, leans and sets out the `i`th crystal of a cluster of `count`. */
export function placeCrystal(g: THREE.BufferGeometry, i: number, count: number, height: number, spread: number, rnd: Rng): void {
  const first = i === 0
  const h = first ? height : height * (0.35 + rnd() * 0.38)
  const wide = height * (first ? 1 : 0.65) * (0.75 + rnd() * 0.3)
  const a = ((i + rnd() * 0.6) / Math.max(1, count - 1)) * Math.PI * 2
  const lean = first ? (rnd() - 0.5) * 0.1 : 0.2 + rnd() * 0.32
  g.scale(wide, h, wide)
  g.rotateX(lean)
  g.rotateY(a)
  if (!first) g.translate(Math.sin(a) * spread, -0.06 * h, Math.cos(a) * spread)
}

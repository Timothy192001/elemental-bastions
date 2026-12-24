// A small mesh builder: parts are added one after another in metres and come out as one geometry whose corners know
// their surface, so any number of materials is still one draw call.
import * as THREE from 'three'
import { SURF, TILE_METRES, type SurfaceId } from './textures.ts'

export type P2 = readonly [number, number]
type V3 = readonly [number, number, number]

const TILE_BY_LAYER = Object.fromEntries((Object.keys(SURF) as SurfaceId[]).map((k) => [SURF[k], TILE_METRES[k]])) as Record<number, number>

export class Shape {
  private pos: number[] = []
  private nor: number[] = []
  private uvs: number[] = []
  private col: number[] = []
  private sur: number[] = []
  private idx: number[] = []
  private m = new THREE.Matrix4()
  private stack: THREE.Matrix4[] = []
  private surf = 0
  private tile = 1
  private c: [number, number, number] = [1, 1, 1]
  private p = new THREE.Vector3()
  /** Shade toward the ground: what stands there is darker at its foot. */
  footShade = true

  use(surface: SurfaceId, tone: number | readonly [number, number, number] = 1): this {
    this.surf = SURF[surface]
    this.tile = TILE_BY_LAYER[this.surf]
    this.c = typeof tone === 'number' ? [tone, tone, tone] : [...tone]
    return this
  }

  /** Runs `draw` with its origin moved to a point and turned. */
  at(x: number, y: number, z: number, yaw: number, draw: () => void, tiltX = 0, tiltZ = 0): this {
    this.stack.push(this.m.clone())
    this.m.multiply(new THREE.Matrix4().makeTranslation(x, y, z))
    this.m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tiltX, yaw, tiltZ, 'YXZ')))
    draw()
    this.m = this.stack.pop()!
    return this
  }

  get triangles(): number {
    return this.idx.length / 3
  }

  private vertex(v: V3, n: V3, u: number, w: number, k = 1): number {
    const i = this.pos.length / 3
    this.p.set(v[0], v[1], v[2]).applyMatrix4(this.m)
    this.pos.push(this.p.x, this.p.y, this.p.z)
    const s = k * (this.footShade ? 0.62 + 0.38 * Math.min(1, Math.max(0, this.p.y) / 1.5) : 1)
    this.p.set(n[0], n[1], n[2]).transformDirection(this.m)
    this.nor.push(this.p.x, this.p.y, this.p.z)
    this.uvs.push(u, w)
    this.col.push(this.c[0] * s, this.c[1] * s, this.c[2] * s)
    this.sur.push(this.surf)
    return i
  }

  /** A flat face, corners counter-clockwise seen from outside. Without `uv` it is tiled by the metre. */
  face(pts: readonly V3[], uv?: readonly P2[], shade?: readonly number[]): void {
    let nx = 0
    let ny = 0
    let nz = 0
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      nx += (a[1] - b[1]) * (a[2] + b[2])
      ny += (a[2] - b[2]) * (a[0] + b[0])
      nz += (a[0] - b[0]) * (a[1] + b[1])
    }
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-7) return
    const n: V3 = [nx / l, ny / l, nz / l]
    const ax = Math.abs(n[0])
    const ay = Math.abs(n[1])
    const az = Math.abs(n[2])
    const first = this.pos.length / 3
    pts.forEach((p, i) => {
      const t: P2 = uv ? uv[i] : ay > ax && ay > az ? [p[0], p[2]] : ax > az ? [p[2], p[1]] : [p[0], p[1]]
      this.vertex(p, n, t[0] / this.tile, t[1] / this.tile, shade?.[i])
    })
    for (let i = 1; i < pts.length - 1; i++) this.idx.push(first, first + i, first + i + 1)
  }

  /** A box standing on `y`, its long edges cut off by `bevel`. Grain of wood runs along its longest side. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0): void {
    const wood = this.surf === SURF.log || this.surf === SURF.plank
    const a = [w / 2, h / 2, d / 2]
    const o = [x, y + h / 2, z]
    const long = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2
    const b = Math.min(bevel, Math.min(...a) * 0.6)
    const pt = (s: number[]): V3 => [o[0] + s[0], o[1] + s[1], o[2] + s[2]]
    const uvOf = (p: V3, n: number): P2 => {
      const u = [0, 1, 2].filter((k) => k !== n)
      if (wood) return n === long ? [p[u[0]], p[u[1]]] : [p[u.find((k) => k !== long)!] + n * 0.37, p[long]]
      return n === 1 ? [p[0], p[2]] : n === 0 ? [p[2], p[1]] : [p[0], p[1]]
    }
    const put = (pts: V3[], n: number): void => {
      this.face(pts, pts.map((p) => uvOf(p, n)))
    }
    for (let n = 0; n < 3; n++) {
      const u = (n + 1) % 3
      const v = (n + 2) % 3
      for (const s of [-1, 1]) {
        const c = (su: number, sv: number): V3 => {
          const q = [0, 0, 0]
          q[n] = s * a[n]
          q[u] = su * (a[u] - b)
          q[v] = sv * (a[v] - b)
          return pt(q)
        }
        const quad = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)]
        put(s > 0 ? quad : quad.reverse(), n)
        if (!b) continue
        // The bevel between this face and the next one round.
        for (const t of [-1, 1]) {
          const e = (onN: boolean, end: number): V3 => {
            const q = [0, 0, 0]
            q[n] = s * (onN ? a[n] : a[n] - b)
            q[u] = t * (onN ? a[u] - b : a[u])
            q[v] = end * (a[v] - b)
            return pt(q)
          }
          const strip = [e(true, -1), e(false, -1), e(false, 1), e(true, 1)]
          put(s * t > 0 ? strip : strip.reverse(), n)
        }
      }
    }
    if (b) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const tri = [
        pt([sx * a[0], sy * (a[1] - b), sz * (a[2] - b)]),
        pt([sx * (a[0] - b), sy * a[1], sz * (a[2] - b)]),
        pt([sx * (a[0] - b), sy * (a[1] - b), sz * a[2]]),
      ]
      put(sx * sy * sz > 0 ? tri : tri.reverse(), 1)
    }
  }

  /**
   * An upright turned shape: `profile` is [distance to a flat side, height] from the bottom up (outward faces) and
   * `sides` flats, the first facing +z. Twelve sides and up are shaded round.
   */
  turned(profile: readonly P2[], sides: number, x = 0, z = 0, opt: { round?: boolean; capTop?: boolean; along?: boolean } = {}): void {
    const round = opt.round ?? sides >= 12
    const k = 1 / Math.cos(Math.PI / sides)
    const most = Math.max(...profile.map((p) => p[0]))
    const turns = Math.max(1, Math.round((2 * Math.PI * most) / this.tile))
    const corner = (i: number): P2 => {
      const a = ((i - 0.5) / sides) * Math.PI * 2
      return [Math.sin(a), Math.cos(a)]
    }
    // Heights along the surface where it slopes (roofs), so tiles keep their size.
    let run = 0
    for (let j = 0; j < profile.length - 1; j++) {
      const [r0, y0] = profile[j]
      const [r1, y1] = profile[j + 1]
      const len = Math.hypot(r1 - r0, y1 - y0)
      if (len < 1e-6) continue
      const v0 = opt.along ? run : Math.abs(y1 - y0) > Math.abs(r1 - r0) ? y0 : run
      const v1 = v0 + len
      run += len
      const nr = (y1 - y0) / len
      const ny = (r0 - r1) / len
      for (let i = 0; i < sides; i++) {
        const a = corner(i)
        const b = corner(i + 1)
        const mid = ((i) / sides) * Math.PI * 2
        const pts: V3[] = [
          [x + a[0] * r0 * k, y0, z + a[1] * r0 * k], [x + b[0] * r0 * k, y0, z + b[1] * r0 * k],
          [x + b[0] * r1 * k, y1, z + b[1] * r1 * k], [x + a[0] * r1 * k, y1, z + a[1] * r1 * k],
        ]
        const flat: V3 = [Math.sin(mid) * nr, ny, Math.cos(mid) * nr]
        const na: V3 = round ? [a[0] * nr, ny, a[1] * nr] : flat
        const nb: V3 = round ? [b[0] * nr, ny, b[1] * nr] : flat
        const ua = (i / sides) * turns
        const ub = ((i + 1) / sides) * turns
        const n = this.pos.length / 3
        this.vertex(pts[0], na, ua, v0 / this.tile)
        this.vertex(pts[1], nb, ub, v0 / this.tile)
        this.vertex(pts[2], nb, ub, v1 / this.tile)
        this.vertex(pts[3], na, ua, v1 / this.tile)
        if (r0 > 1e-6) this.idx.push(n, n + 1, n + 2)
        if (r1 > 1e-6) this.idx.push(n, n + 2, n + 3)
      }
    }
    if (opt.capTop) {
      const [r, y] = profile[profile.length - 1]
      this.face(Array.from({ length: sides }, (_, i): V3 => {
        const c = corner(i)
        return [x + c[0] * r * k, y, z + c[1] * r * k]
      }))
    }
  }

  /** A round pole between two points, `r0` thick at the first and `r1` at the second. */
  pole(a: V3, b: V3, r0: number, r1 = r0, sides = 7, cap = true): void {
    const from = new THREE.Vector3(...a)
    const dir = new THREE.Vector3(...b).sub(from)
    const len = dir.length()
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
    this.stack.push(this.m.clone())
    this.m.multiply(new THREE.Matrix4().compose(from, q, new THREE.Vector3(1, 1, 1)))
    this.turned([[r0, 0], [r1, len]], sides, 0, 0, { round: true, capTop: cap && r1 > 1e-6 })
    this.m = this.stack.pop()!
  }

  /** A slab cut to an outline in x and y (counter-clockwise seen from +z), from `z` back to `z - depth`. */
  slab(outline: readonly P2[], z: number, depth: number, opt: { back?: boolean; sides?: boolean } = {}): void {
    const contour = outline.map(([x, y]) => new THREE.Vector2(x, y))
    for (const [front, on] of [[true, true], [false, opt.back ?? true]] as const) {
      if (!on) continue
      const zz = front ? z : z - depth
      const n = this.pos.length / 3
      for (const [x, y] of outline) this.vertex([x, y, zz], [0, 0, front ? 1 : -1], x / this.tile, y / this.tile)
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
        // The triangulation may come back either way round.
        const area = (outline[b][0] - outline[a][0]) * (outline[c][1] - outline[a][1]) - (outline[c][0] - outline[a][0]) * (outline[b][1] - outline[a][1])
        if (area > 0 === front) this.idx.push(n + a, n + b, n + c)
        else this.idx.push(n + a, n + c, n + b)
      }
    }
    if (opt.sides === false) return
    let run = 0
    for (let i = 0; i < outline.length; i++) {
      const [x0, y0] = outline[i]
      const [x1, y1] = outline[(i + 1) % outline.length]
      const len = Math.hypot(x1 - x0, y1 - y0)
      this.face(
        [[x0, y0, z], [x0, y0, z - depth], [x1, y1, z - depth], [x1, y1, z]],
        [[0, run], [depth, run], [depth, run + len], [0, run + len]],
      )
      run += len
    }
  }

  /** A profile in z and y drawn out along x. Its outside is on the right hand walking along the points. */
  drawn(profile: readonly P2[], x0: number, x1: number, shade?: readonly number[]): void {
    for (let j = 0; j < profile.length - 1; j++) {
      const [z0, y0] = profile[j]
      const [z1, y1] = profile[j + 1]
      const upright = Math.abs(y1 - y0) >= Math.abs(z1 - z0)
      const v0 = upright ? y0 : z0
      const v1 = upright ? y1 : z1
      const s0 = shade?.[j] ?? 1
      const s1 = shade?.[j + 1] ?? 1
      this.face(
        [[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]],
        [[x0, v0], [x1, v0], [x1, v1], [x0, v1]], [s0, s0, s1, s1],
      )
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.sur, 1))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

/** Places things evenly along the flats of a many-sided ring, `half` from its middle; yaw looks outward. */
export function aroundRing(sides: number, half: number, gap: number, put: (x: number, z: number, yaw: number, index: number) => void): void {
  if (sides >= 12) {
    const n = Math.max(6, Math.round((2 * Math.PI * half) / gap))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      put(Math.sin(a) * half, Math.cos(a) * half, a, i)
    }
    return
  }
  const side = 2 * half * Math.tan(Math.PI / sides)
  const n = Math.max(1, Math.round(side / gap))
  for (let s = 0; s < sides; s++) {
    const a = (s / sides) * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n - 0.5) * side
      put(Math.sin(a) * half + Math.cos(a) * t, Math.cos(a) * half - Math.sin(a) * t, a, s * n + i)
    }
  }
}

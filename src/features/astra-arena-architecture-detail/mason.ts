// The stone as triangles: quads, boxes, swept mouldings, walls with an arch through them and turned (lathed) shafts, each
// corner with its shade baked in and what is carved on it. Built once, behind the loading screen; nothing here runs in a frame.
import * as THREE from 'three'

/** What a surface is: told apart in the shader by the attribute `aCarve.x`. */
export const KIND = {
  /** coursed ashlar: the picture's blocks and joints */
  wall: 0,
  /** a carved relief band (`aCarve.y` runs 0..1 across it) */
  relief: 1,
  /** dressed smooth stone: mouldings, voussoirs, shafts */
  dressed: 2,
  /** a fluted face: grooves along its height (`uv.x` across it) */
  fluted: 3,
  /** broken, rough stone */
  rough: 4,
  /** a row of dentils (`aCarve.y` across the band) */
  dentil: 5,
} as const

export type Rgb = readonly [number, number, number]
/** a point in a frame: along, out, up */
type P3 = readonly [number, number, number]

/**
 * A straight frame on the ground: `u` along its line, `w` out from the court, `y` up. World = origin + t u + o w + y.
 */
export class Frame {
  readonly ox: number
  readonly oy: number
  readonly oz: number
  readonly tx: number
  readonly tz: number
  constructor(ox: number, oy: number, oz: number, tx: number, tz: number) {
    this.ox = ox
    this.oy = oy
    this.oz = oz
    this.tx = tx
    this.tz = tz
  }
  /** the outward direction: (-tz, tx), so that with `u` to the left of somebody on the court looking out, a face's corners
   *  given up, along, down run counter-clockwise for them. A run whose angle grows (x = sin a, z = cos a) faces the middle. */
  get wx(): number { return -this.tz }
  get wz(): number { return this.tx }
}

export class Mason {
  readonly at: number[] = []
  readonly normal: number[] = []
  readonly uv: number[] = []
  readonly colour: number[] = []
  readonly carve: number[] = []
  readonly index: number[] = []
  private rnd: () => number

  constructor(seed: () => number) {
    this.rnd = seed
  }

  /** a little lighter or darker, piece by piece */
  tone(k = 0.14): number {
    return 1 - k / 2 + this.rnd() * k
  }

  random(): number {
    return this.rnd()
  }

  get vertices(): number {
    return this.at.length / 3
  }

  get triangles(): number {
    return this.index.length / 3
  }

  /** One corner. */
  private put(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: Rgb, shade: number, kind: number, band: number): void {
    this.at.push(x, y, z)
    this.normal.push(nx, ny, nz)
    this.uv.push(u, v)
    this.colour.push(c[0] * shade, c[1] * shade, c[2] * shade)
    this.carve.push(kind, band)
  }

  /**
   * A quad in a frame: corners counter-clockwise as seen from the side it faces. Its normal is worked out from them, its
   * picture coordinates are in metres (`uvs`), `shade` per corner, `bands` the carving's coordinate per corner.
   */
  quad(f: Frame, p: readonly [P3, P3, P3, P3], uvs: readonly number[], c: Rgb, shade: readonly number[], kind: number, bands: readonly number[] = ZERO4): void {
    // world corners
    const first = this.vertices
    const wx = f.wx
    const wz = f.wz
    const X = [0, 0, 0, 0]
    const Y = [0, 0, 0, 0]
    const Z = [0, 0, 0, 0]
    for (let i = 0; i < 4; i++) {
      const q = p[i]
      X[i] = f.ox + f.tx * q[0] + wx * q[1]
      Y[i] = f.oy + q[2]
      Z[i] = f.oz + f.tz * q[0] + wz * q[1]
    }
    // the normal from the two diagonals (works for a quad that has folded a little)
    const ax = X[2] - X[0], ay = Y[2] - Y[0], az = Z[2] - Z[0]
    const bx = X[3] - X[1], by = Y[3] - Y[1], bz = Z[3] - Z[1]
    let nx = ay * bz - az * by
    let ny = az * bx - ax * bz
    let nz = ax * by - ay * bx
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (l < 1e-9) return
    nx /= l; ny /= l; nz /= l
    // (corners counter-clockwise from the side it faces: the diagonals' cross product points out of that side)
    for (let i = 0; i < 4; i++) this.put(X[i], Y[i], Z[i], nx, ny, nz, uvs[i * 2], uvs[i * 2 + 1], c, shade[i], kind, bands[i])
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }

  /**
   * A box in a frame, `u0..u1` along, `w0..w1` out (w0 the court's side), `y0..y1` up. `faces`: which to leave out
   * ('front' w0, 'back' w1, 'left' u0, 'right' u1, 'top', 'bottom'). `kinds` per face, default `kind`.
   */
  box(f: Frame, u0: number, u1: number, w0: number, w1: number, y0: number, y1: number, c: Rgb, kind: number, opts: BoxOpts = NONE): void {
    const t = this.tone(opts.tone ?? 0.14)
    const foot = opts.foot ?? 0.78
    const skip = opts.skip ?? ''
    const fk = opts.front ?? kind
    const lit = [foot * t, t, t, foot * t]
    const side = [foot * t * 0.92, t * 0.92, t * 0.92, foot * t * 0.92]
    const fb = opts.frontBand ?? ZERO4
    // front (faces the court, -w)
    if (!skip.includes('front')) this.quad(f, [[u0, w0, y0], [u0, w0, y1], [u1, w0, y1], [u1, w0, y0]], [u0, y0, u0, y1, u1, y1, u1, y0], c, lit, fk, fb)
    if (!skip.includes('back')) this.quad(f, [[u1, w1, y0], [u1, w1, y1], [u0, w1, y1], [u0, w1, y0]], [-u1, y0, -u1, y1, -u0, y1, -u0, y0], c, lit, opts.back ?? kind)
    if (!skip.includes('left')) this.quad(f, [[u0, w1, y0], [u0, w1, y1], [u0, w0, y1], [u0, w0, y0]], [w1, y0, w1, y1, w0, y1, w0, y0], c, side, opts.ends ?? kind)
    if (!skip.includes('right')) this.quad(f, [[u1, w0, y0], [u1, w0, y1], [u1, w1, y1], [u1, w1, y0]], [w0, y0, w0, y1, w1, y1, w1, y0], c, side, opts.ends ?? kind)
    if (!skip.includes('top')) {
      const s = t * (opts.top ?? 1.04)
      this.quad(f, [[u0, w0, y1], [u0, w1, y1], [u1, w1, y1], [u1, w0, y1]], [u0, w0, u0, w1, u1, w1, u1, w0], c, [s, s, s, s], opts.topKind ?? kind)
    }
    if (skip.includes('under') || !opts.under) return
    const s = t * 0.5
    this.quad(f, [[u0, w0, y0], [u1, w0, y0], [u1, w1, y0], [u0, w1, y0]], [u0, w0, u1, w0, u1, w1, u0, w1], c, [s, s, s, s], kind)
  }

  /**
   * A moulding: the profile `line` (out, up, shade) swept along `u0..u1`, its face to the court. Its ends are closed by
   * fans back to `back` (the wall's line it stands on) when `ends` is set. `kinds` per segment, else `kind`.
   */
  sweep(f: Frame, u0: number, u1: number, line: readonly (readonly [number, number, number?])[], c: Rgb, kind: number, ends = false, back = 0, kinds?: readonly number[]): void {
    const t = this.tone(0.1)
    let run = 0
    for (let i = 0; i + 1 < line.length; i++) {
      const [w0, y0, s0 = 1] = line[i]
      const [w1, y1, s1 = 1] = line[i + 1]
      const long = Math.sqrt((w1 - w0) * (w1 - w0) + (y1 - y0) * (y1 - y0))
      if (long < 1e-4) continue
      const k = kinds ? kinds[i] : kind
      this.quad(f, [[u0, w0, y0], [u0, w1, y1], [u1, w1, y1], [u1, w0, y0]], [u0, run, u0, run + long, u1, run + long, u1, run], c,
        [s0 * t, s1 * t, s1 * t, s0 * t], k, k === KIND.dentil || k === KIND.relief ? [0, 1, 1, 0] : ZERO4)
      run += long
    }
    if (!ends) return
    for (let i = 0; i + 1 < line.length; i++) {
      const [w0, y0] = line[i]
      const [w1, y1] = line[i + 1]
      if (Math.abs(y1 - y0) < 1e-4) continue
      const s = 0.82 * t
      // left end (faces -u) and right end (faces +u)
      this.quad(f, [[u0, back, y0], [u0, back, y1], [u0, w1, y1], [u0, w0, y0]], [back, y0, back, y1, w1, y1, w0, y0], c, [s, s, s, s], KIND.dressed)
      this.quad(f, [[u1, w0, y0], [u1, w1, y1], [u1, back, y1], [u1, back, y0]], [w0, y0, w1, y1, back, y1, back, y0], c, [s, s, s, s], KIND.dressed)
    }
  }

  /**
   * A stretch of wall `u0..u1` by `w0..w1` from `y0` up to `y1`, with an opening through it of half width `half` round
   * `uc`: from `sill` straight up to `spring`, then a round head. `segs` pieces in the head. The opening's sides and head
   * (its intrados) are shaded dark towards the middle of the wall's depth.
   */
  archWall(f: Frame, u0: number, u1: number, w0: number, w1: number, y0: number, y1: number, uc: number, half: number, sill: number, spring: number, segs: number, c: Rgb, kind: number, back = true): void {
    const t = this.tone(0.12)
    const foot = (y: number): number => t * (0.7 + 0.3 * Math.min(1, Math.max(0, (y - y0) / 2.2)))
    const face = (w: number, ua: number, ub: number, ya: number, yb: number, top: number, front: boolean): void => {
      if (ub - ua < 1e-4) return
      const s = [foot(ya), foot(top), foot(top), foot(yb)]
      if (front) this.quad(f, [[ua, w, ya], [ua, w, top], [ub, w, top], [ub, w, yb]], [ua, ya, ua, top, ub, top, ub, yb], c, s, kind)
      else this.quad(f, [[ub, w, yb], [ub, w, top], [ua, w, top], [ua, w, ya]], [-ub, yb, -ub, top, -ua, top, -ua, ya], c, [s[3], s[2], s[1], s[0]], kind)
    }
    // the rim of the opening, left foot to right foot
    const rim: [number, number][] = [[uc - half, sill]]
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI
      rim.push([uc - Math.cos(a) * half, spring + Math.sin(a) * half])
    }
    rim.push([uc + half, sill])
    for (const [w, front] of back ? [[w0, true], [w1, false]] as const : [[w0, true]] as const) {
      face(w, u0, uc - half, y0, y0, y1, front)
      face(w, uc + half, u1, y0, y0, y1, front)
      if (sill > y0 + 1e-3) face(w, uc - half, uc + half, y0, y0, sill, front)
      for (let i = 0; i + 1 < rim.length; i++) {
        const [ua, ya] = rim[i]
        const [ub, yb] = rim[i + 1]
        if (ub - ua > 1e-4) face(w, ua, ub, ya, yb, y1, front)
      }
    }
    // the intrados: sides and head, in the shade of the wall
    for (let i = 0; i + 1 < rim.length; i++) {
      const [ua, ya] = rim[i]
      const [ub, yb] = rim[i + 1]
      const ao = 0.62 * t
      this.quad(f, [[ua, w1, ya], [ua, w0, ya], [ub, w0, yb], [ub, w1, yb]], [w1, ua + ya, w0, ua + ya, w0, ub + yb, w1, ub + yb], c, [ao * 0.8, ao, ao, ao * 0.8], KIND.dressed)
    }
    // the sill's top
    if (sill > y0 + 1e-3) {
      const s = t * 0.95
      this.quad(f, [[uc - half, w0, sill], [uc - half, w1, sill], [uc + half, w1, sill], [uc + half, w0, sill]], [0, w0, 0, w1, 1, w1, 1, w0], c, [s, s, s, s], KIND.dressed)
    }
  }

  /**
   * A turned shaft round (x, z): `ring` profile points (radius, height, shade) from the foot up, `round` pieces about,
   * with `flutes` grooves cut along it (0 for none) as deep as `depth` of the radius. `kinds` per profile segment.
   */
  lathe(x: number, y: number, z: number, ring: readonly (readonly [number, number, number?])[], round: number, c: Rgb, kind: number, flutes = 0, depth = 0, kinds?: readonly number[], turn = 0): void {
    const t = this.tone(0.1)
    const first = this.vertices
    const w = round + 1
    for (let j = 0; j < ring.length; j++) {
      const [r, h, s = 1] = ring[j]
      // the profile's slope here, for the normal
      const a = ring[Math.max(0, j - 1)]
      const b = ring[Math.min(ring.length - 1, j + 1)]
      let dr = b[0] - a[0]
      let dh = b[1] - a[1]
      const l = Math.sqrt(dr * dr + dh * dh) || 1
      dr /= l
      dh /= l
      const k = kinds ? kinds[Math.min(j, kinds.length - 1)] : kind
      const fl = k === KIND.relief ? 0 : flutes
      for (let i = 0; i <= round; i++) {
        const ang = (i / round) * Math.PI * 2 + turn
        const sn = Math.sin(ang)
        const cs = Math.cos(ang)
        // a flute: a round groove between narrow fillets
        const fs = Math.sin(ang * fl * 0.5)
        const g = fl ? Math.max(0, fs * fs * 1.25 - 0.25) : 0
        const rr = r * (1 - depth * g)
        // radial normal tilted by the profile's slope; a flute's sides lean it round
        const side = fl ? -Math.sin(ang * fl) * depth * fl * 0.35 : 0
        let nx = sn * dh + cs * side
        let ny = -dr
        let nz = cs * dh - sn * side
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
        nx /= nl; ny /= nl; nz /= nl
        const ao = s * t * (fl ? 1 - 0.32 * g : 1)
        this.put(x + sn * rr, y + h, z + cs * rr, nx, ny, nz, (i / round) * Math.PI * 2 * r, h, c, ao, k, k === KIND.relief ? 0.5 : 0)
        // (the band coordinate of a relief collar is set per row below)
      }
    }
    // a relief collar's band: 0 at its first row, 1 at its last
    if (kinds) {
      let j = 0
      while (j < ring.length) {
        if (kinds[Math.min(j, kinds.length - 1)] !== KIND.relief) { j++; continue }
        let e = j
        while (e + 1 < ring.length && kinds[Math.min(e + 1, kinds.length - 1)] === KIND.relief) e++
        const lo = ring[j][1]
        const hi = ring[e + 1 < ring.length ? e + 1 : e][1]
        for (let q = j; q <= Math.min(e + 1, ring.length - 1); q++) for (let i = 0; i <= round; i++) {
          const v = first + q * w + i
          this.carve[v * 2] = KIND.relief
          this.carve[v * 2 + 1] = hi > lo ? (ring[q][1] - lo) / (hi - lo) : 0
        }
        j = e + 1
      }
    }
    for (let j = 0; j + 1 < ring.length; j++) for (let i = 0; i < round; i++) {
      const p = first + j * w + i
      this.index.push(p, p + 1, p + w + 1, p, p + w + 1, p + w)
    }
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3))
    g.setAttribute('aCarve', new THREE.Float32BufferAttribute(this.carve, 2))
    g.setIndex(this.vertices > 65535 ? new THREE.Uint32BufferAttribute(this.index, 1) : new THREE.Uint16BufferAttribute(this.index, 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

const ZERO4 = [0, 0, 0, 0] as const

export interface BoxOpts {
  /** faces to leave out, by name */
  readonly skip?: string
  /** shade at the foot of its sides (0..1) */
  readonly foot?: number
  readonly tone?: number
  /** shade of its top */
  readonly top?: number
  /** kinds of its front, back, ends and top */
  readonly front?: number
  readonly back?: number
  readonly ends?: number
  readonly topKind?: number
  /** the carving's band coordinate on the front's corners */
  readonly frontBand?: readonly number[]
  /** draw its underside too (a projecting block) */
  readonly under?: boolean
}
const NONE: BoxOpts = {}

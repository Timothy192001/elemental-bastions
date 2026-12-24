// Builds a soldier's one skinned mesh out of curved sheets, lofts, tubes and cut plates, each vertex carrying
// its paint, its surface layer and up to two bones.
import { BufferAttribute, BufferGeometry, Color, ShapeUtils, Vector2, Vector3 } from 'three'
import { LAYER, TILE, type LayerId } from './surfaces.ts'

export interface Paint {
  color: number
  layer: LayerId
  metal: number
  /** Added to the surface's own roughness, -0.5..0.5. */
  rough?: number
  /** 1: turns to the faction's elite metal on a veteran. */
  trim?: number
}

export type Skin = readonly [bone: number, other: number, share: number]
export const on = (bone: number): Skin => [bone, bone, 0]

interface GridOptions {
  /** The sheet's u direction closes on itself. */
  closed?: boolean
  paint: Paint
  skin: Skin | ((p: Vector3, u: number, v: number) => Skin)
  shade?: number | ((p: Vector3, u: number, v: number) => number)
  /** Cells left open. */
  skip?: (i: number, j: number) => boolean
  /** Texture runs over the sheet exactly once instead of tiling by the metre. */
  once?: boolean
  flip?: boolean
}

const scratch = new Color()

export class Mesher {
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private paint: number[] = []
  private surf: number[] = []
  private bone: number[] = []
  private index: number[] = []

  get triangles(): number {
    return this.index.length / 3
  }

  private vertex(p: Vector3, n: Vector3, u: number, v: number, paint: Paint, skin: Skin, shade: number): number {
    scratch.set(paint.color).convertLinearToSRGB()
    this.pos.push(p.x, p.y, p.z)
    this.nor.push(n.x, n.y, n.z)
    this.uv.push(u, v)
    this.paint.push(scratch.r, scratch.g, scratch.b, paint.trim ?? 0)
    this.surf.push(LAYER[paint.layer] / 255, paint.metal, 0.5 + (paint.rough ?? 0), shade)
    this.bone.push(skin[0], skin[1], Math.round(skin[2] * 255), 0)
    return this.pos.length / 3 - 1
  }

  /** A curved sheet of nu by nv cells. Faces point to the side u x v does. */
  grid(nu: number, nv: number, at: (u: number, v: number) => Vector3, o: GridOptions): this {
    const pts: Vector3[][] = []
    for (let j = 0; j <= nv; j++) {
      pts.push(Array.from({ length: nu + 1 }, (_, i) => at(o.closed && i === nu ? 0 : i / nu, j / nv)))
    }
    const mid = pts[Math.floor(nv / 2)]
    let round = 0
    for (let i = 0; i < nu; i++) round += mid[i].distanceTo(mid[i + 1])
    const tile = TILE[o.paint.layer]
    const ku = o.once ? 1 : o.closed ? Math.max(1, Math.round(round / tile)) : round / tile
    const long = Array.from({ length: nv + 1 }, () => 0)
    const col = Math.floor(nu / 2)
    for (let j = 1; j <= nv; j++) long[j] = long[j - 1] + pts[j][col].distanceTo(pts[j - 1][col])
    const du = new Vector3()
    const dv = new Vector3()
    const n = new Vector3()
    const ids: number[][] = []
    for (let j = 0; j <= nv; j++) {
      ids.push([])
      for (let i = 0; i <= nu; i++) {
        const i0 = i > 0 ? i - 1 : o.closed ? nu - 1 : 0
        const i1 = i < nu ? i + 1 : o.closed ? 1 : nu
        // At a pole the row is one point: the slope is read a row further in.
        for (const row of [j, Math.min(nv, j + 1), Math.max(0, j - 1)]) {
          du.subVectors(pts[row][i1], pts[row][i0])
          if (du.lengthSq() > 1e-10) break
        }
        dv.subVectors(pts[Math.min(nv, j + 1)][i], pts[Math.max(0, j - 1)][i])
        n.crossVectors(du, dv).normalize()
        if (o.flip) n.negate()
        const p = pts[j][i]
        const u = i / nu
        const v = j / nv
        const skin = typeof o.skin === 'function' ? o.skin(p, u, v) : o.skin
        const shade = typeof o.shade === 'function' ? o.shade(p, u, v) : (o.shade ?? 1)
        ids[j].push(this.vertex(p, n, u * ku, o.once ? v : long[j] / tile, o.paint, skin, shade))
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        if (o.skip?.(i, j)) continue
        const a = ids[j][i]
        const b = ids[j][i + 1]
        const c = ids[j + 1][i]
        const d = ids[j + 1][i + 1]
        const tri = (p: number, q: number, r: number): void => {
          if (this.flat(p, q, r)) return
          if (o.flip) this.index.push(p, r, q)
          else this.index.push(p, q, r)
        }
        tri(a, b, d)
        tri(a, d, c)
      }
    }
    return this
  }

  private flat(a: number, b: number, c: number): boolean {
    const p = this.pos
    const d = (i: number, j: number): number =>
      (p[i * 3] - p[j * 3]) ** 2 + (p[i * 3 + 1] - p[j * 3 + 1]) ** 2 + (p[i * 3 + 2] - p[j * 3 + 2]) ** 2
    return d(a, b) < 1e-10 || d(b, c) < 1e-10 || d(a, c) < 1e-10
  }

  /** Rings up the y axis. A ring is [y, half width, half depth, z of its middle]; `square` above 2 boxes it off. */
  loft(
    nu: number,
    rings: readonly (readonly [number, number, number, number?])[],
    o: Omit<GridOptions, 'closed'> & { x?: number; square?: number; shape?: (angle: number, v: number) => number },
  ): this {
    const last = rings.length - 1
    const e = 2 / (o.square ?? 2)
    return this.grid(nu, last, (u, v) => {
      const r = rings[Math.round(v * last)]
      // Angle 0 is straight ahead; the seam sits at the back.
      const a = u * Math.PI * 2 - Math.PI
      const k = o.shape?.(a, v) ?? 1
      const s = Math.sin(a)
      const c = Math.cos(a)
      return new Vector3(
        (o.x ?? 0) + Math.sign(s) * Math.abs(s) ** e * r[1] * k, r[0], (r[3] ?? 0) + Math.sign(c) * Math.abs(c) ** e * r[2] * k,
      )
    }, { ...o, closed: true })
  }

  /** A closed sheet drawn in to its middle, with its texture laid flat where `uv` is given. */
  disc(nu: number, nv: number, at: (u: number, v: number) => Vector3, uv: ((p: Vector3) => [number, number]) | undefined, o: Omit<GridOptions, 'closed'>): this {
    const from = this.pos.length / 3
    this.grid(nu, nv, at, { ...o, closed: true })
    for (let i = from; uv && i < this.pos.length / 3; i++) {
      const [u, v] = uv(new Vector3(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]))
      this.uv[i * 2] = u
      this.uv[i * 2 + 1] = v
    }
    return this
  }

  /** A round rod along a path. */
  tube(sides: number, path: readonly Vector3[], radius: number | ((t: number) => number), o: Omit<GridOptions, 'closed'>): this {
    const last = path.length - 1
    const up = new Vector3()
    const frames = path.map((_, i) => {
      const dir = path[Math.min(last, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize()
      if (i === 0) up.set(Math.abs(dir.x) > 0.9 ? 0 : 1, Math.abs(dir.x) > 0.9 ? 1 : 0, 0)
      const side = new Vector3().crossVectors(dir, up).normalize()
      up.crossVectors(side, dir).normalize()
      return { side, up: up.clone() }
    })
    return this.grid(sides, last, (u, v) => {
      const i = Math.round(v * last)
      const a = u * Math.PI * 2
      const r = typeof radius === 'number' ? radius : radius(v)
      return path[i].clone().addScaledVector(frames[i].side, Math.cos(a) * r).addScaledVector(frames[i].up, Math.sin(a) * r)
    }, { ...o, closed: true })
  }

  /** A plate cut to an outline (either way round) and `thick` deep; `edge` thins its rim, as on a blade. */
  slab(
    outline: readonly (readonly [number, number])[],
    thick: number,
    place: (a: number, b: number, c: number) => Vector3,
    o: Pick<GridOptions, 'paint' | 'skin' | 'shade'> & { edge?: number; flatSides?: boolean },
  ): this {
    let ring = outline.map(([a, b]) => new Vector2(a, b))
    if (ShapeUtils.isClockWise(ring)) ring = ring.reverse()
    const mid = ring.reduce((s, p) => s.add(p), new Vector2()).divideScalar(ring.length)
    const inset = ring.map((p) => p.clone().lerp(mid, o.edge ?? 0))
    const tris = ShapeUtils.triangulateShape(inset, [])
    const tile = TILE[o.paint.layer]
    const zero = place(0, 0, 0)
    const ax = place(1, 0, 0).sub(zero)
    const by = place(0, 1, 0).sub(zero)
    const out = new Vector3().crossVectors(ax, by).normalize()
    const mirrored = out.dot(place(0, 0, 1).sub(zero)) < 0
    const skin = (p: Vector3): Skin => (typeof o.skin === 'function' ? o.skin(p, 0, 0) : o.skin)
    const shade = typeof o.shade === 'number' ? o.shade : 1
    const push = (a: number, b: number, c: number, turn: boolean): void => {
      if (turn) this.index.push(a, c, b)
      else this.index.push(a, b, c)
    }
    for (const s of [1, -1]) {
      const n = out.clone().multiplyScalar(s * (mirrored ? -1 : 1))
      const ids = inset.map((q) => {
        const p = place(q.x, q.y, (s * thick) / 2)
        return this.vertex(p, n, q.x / tile, q.y / tile, o.paint, skin(p), shade)
      })
      for (const t of tris) push(ids[t[0]], ids[t[1]], ids[t[2]], s < 0 !== mirrored)
    }
    // The rim: with an edge, two bevels meeting on the outline; without, one straight band.
    const bands: [Vector2[], number, Vector2[], number][] = o.edge
      ? [[inset, 0.5, ring, 0], [ring, 0, inset, -0.5]]
      : [[ring, 0.5, ring, -0.5]]
    const n = new Vector3()
    for (const [from, cf, to, ct] of bands) {
      for (let i = 0; i < ring.length; i++) {
        const k = (i + 1) % ring.length
        const p = [place(from[i].x, from[i].y, cf * thick), place(from[k].x, from[k].y, cf * thick), place(to[k].x, to[k].y, ct * thick), place(to[i].x, to[i].y, ct * thick)]
        n.crossVectors(p[3].clone().sub(p[0]), p[1].clone().sub(p[0])).normalize()
        if (mirrored) n.negate()
        const run = p[0].distanceTo(p[1]) / tile
        const ids = p.map((q, c) => this.vertex(q, n, c === 1 || c === 2 ? run : 0, c > 1 ? thick / tile : 0, o.paint, skin(q), shade))
        push(ids[0], ids[3], ids[2], mirrored)
        push(ids[0], ids[2], ids[1], mirrored)
      }
    }
    return this
  }

  build(): BufferGeometry {
    const g = new BufferGeometry()
    const bytes = (a: number[]): Uint8Array => Uint8Array.from(a, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255))
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
    g.setAttribute('aPaint', new BufferAttribute(bytes(this.paint), 4, true))
    g.setAttribute('aSurf', new BufferAttribute(bytes(this.surf), 4, true))
    g.setAttribute('aBone', new BufferAttribute(new Uint8Array(this.bone), 4))
    g.setIndex(this.index)
    return g
  }
}

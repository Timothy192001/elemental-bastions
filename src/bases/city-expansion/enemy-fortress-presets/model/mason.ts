// The shapes the fortress builders do not have: plain faces written straight into a geometry, textured by where they lie
// and darker toward the ground. Metres.
import * as THREE from 'three'
import type { Rng } from '../../../core/index.ts'

export type P3 = readonly [number, number, number]

const C = new THREE.Color()
const TAU = Math.PI * 2

export interface Paint {
  color?: number
  /** How dark the foot is against the top (1: no change). */
  foot?: number
}

/** Collects faces for one material. `tile`: metres one picture covers. */
export class Mason {
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly uv: number[] = []
  private readonly col: number[] = []
  private readonly tile: number

  constructor(tile: number) {
    this.tile = tile
  }

  /** A flat convex face, its corners anticlockwise seen from outside. `shade` per corner. */
  face(corners: readonly P3[], color: number | readonly number[] = 0xffffff, shade: readonly number[] = []): void {
    const [a, b, c] = corners
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
    let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
    let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    const l = Math.hypot(nx, ny, nz)
    if (l < 1e-9) return
    nx /= l
    ny /= l
    nz /= l
    if (typeof color === 'number') C.set(color)
    for (let i = 1; i < corners.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        const p = corners[k]
        const s = shade[k] ?? 1
        if (typeof color !== 'number') C.set(color[k])
        this.pos.push(...p)
        this.nor.push(nx, ny, nz)
        this.col.push(Math.min(1, C.r * s), Math.min(1, C.g * s), Math.min(1, C.b * s))
        if (Math.abs(ny) > 0.75) this.uv.push(p[0] / this.tile, p[2] / this.tile)
        else {
          // along the face, whichever way it looks
          const h = Math.hypot(nx, nz)
          this.uv.push((p[0] * nz - p[2] * nx) / h / this.tile, p[1] / this.tile)
        }
      }
    }
  }

  /** Rings of points one over the other, joined by faces; `lid` closes the top. */
  loft(rings: readonly (readonly P3[])[], o: Paint & { lid?: boolean } = {}): void {
    const low = rings[0][0][1]
    const high = rings.at(-1)![0][1]
    const shade = (y: number): number => {
      const k = high > low ? (y - low) / (high - low) : 1
      return (o.foot ?? 0.72) + (1 - (o.foot ?? 0.72)) * Math.min(1, k * 2)
    }
    for (let i = 0; i + 1 < rings.length; i++) {
      const [a, b] = [rings[i], rings[i + 1]]
      for (let k = 0; k < a.length; k++) {
        const m = (k + 1) % a.length
        this.face([a[k], a[m], b[m], b[k]], o.color, [shade(a[k][1]), shade(a[m][1]), shade(b[m][1]), shade(b[k][1])])
      }
    }
    if (o.lid !== false) this.face(rings.at(-1)!, o.color)
  }

  /** A block standing on `y0`; `lean` metres narrower on every side at the top. */
  box(x: number, y0: number, z: number, w: number, h: number, d: number, o: Paint & { yaw?: number; lean?: number } = {}): void {
    const s = Math.sin(o.yaw ?? 0)
    const c = Math.cos(o.yaw ?? 0)
    const ring = (y: number, inn: number): P3[] =>
      ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([sx, sz]) => {
        const px = sx * (w / 2 - inn)
        const pz = sz * (d / 2 - inn)
        return [x + px * c + pz * s, y, z - px * s + pz * c]
      })
    const lean = o.lean ?? 0
    this.loft([ring(y0, 0), ring(y0 + h, lean)], { foot: 1, ...o })
  }

  /** A many-sided post: `line` is radius and height, going up. */
  post(x: number, y: number, z: number, sides: number, line: readonly (readonly [number, number])[], o: Paint & { yaw?: number; tipX?: number; tipZ?: number } = {}): void {
    const top = line.at(-1)![1] || 1
    const rings = line.map(([r, h]) =>
      Array.from({ length: sides }, (_, k): P3 => {
        const a = (o.yaw ?? 0) + ((k + 0.5) / sides) * TAU
        const lean = h / top
        return [x + Math.sin(a) * r + (o.tipX ?? 0) * lean, y + h, z + Math.cos(a) * r + (o.tipZ ?? 0) * lean]
      }))
    this.loft(rings, o)
  }

  /** A half-round arch of cut stones between two piers; its feet stand `half` either side of the middle. */
  arch(x: number, y: number, z: number, half: number, thick: number, deep: number, o: Paint & { yaw?: number; stones?: number } = {}): void {
    const n = o.stones ?? 13
    const s = Math.sin(o.yaw ?? 0)
    const c = Math.cos(o.yaw ?? 0)
    const at = (a: number, r: number, side: number): P3 => {
      const px = -Math.cos(a) * r
      return [x + px * c + side * deep * 0.5 * s, y + Math.sin(a) * r, z - px * s + side * deep * 0.5 * c]
    }
    const [r0, r1] = [half - thick / 2, half + thick / 2]
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI
      const b = ((i + 1) / n) * Math.PI
      // every other stone stands a little proud
      const out = r1 + (i % 2 ? 0 : 0.07)
      const k = [i % 2 ? 0.94 : 1.03]
      const sh = [k[0], k[0], k[0], k[0]]
      this.face([at(a, r0, 1), at(b, r0, 1), at(b, out, 1), at(a, out, 1)], o.color, sh)
      this.face([at(a, r0, -1), at(b, r0, -1), at(b, out, -1), at(a, out, -1)].reverse(), o.color, sh)
      this.face([at(a, out, 1), at(b, out, 1), at(b, out, -1), at(a, out, -1)], o.color, sh)
      this.face([at(a, r0, 1), at(b, r0, 1), at(b, r0, -1), at(a, r0, -1)].reverse(), o.color, [0.7, 0.7, 0.7, 0.7])
    }
  }

  /** Long crystals leaning out of one spot. */
  crystals(x: number, y: number, z: number, size: number, n: number, rnd: Rng, o: Paint = {}): void {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU
      const lean = i === 0 ? 0.08 : 0.25 + rnd() * 0.5
      const h = size * (i === 0 ? 1 : 0.35 + rnd() * 0.45)
      const r = h * (0.11 + rnd() * 0.06)
      const out = i === 0 ? 0 : size * 0.16 * rnd()
      this.post(x + Math.sin(a) * out, y - 0.1, z + Math.cos(a) * out, 6, [[r * 0.8, 0], [r, h * 0.7], [0.01, h]], {
        foot: 0.7, ...o, yaw: rnd() * 6, tipX: Math.sin(a) * h * lean, tipZ: Math.cos(a) * h * lean,
      })
    }
  }

  /** Broken stone lying about in a box on the ground. */
  rubble(x: number, y: number, z: number, w: number, d: number, n: number, size: number, rnd: Rng, color = 0xffffff): void {
    for (let i = 0; i < n; i++) {
      const s = size * (0.4 + rnd() * 0.8)
      const g = 0.75 + rnd() * 0.3
      C.set(color).multiplyScalar(g)
      this.post(x + (rnd() - 0.5) * w, y - s * 0.15, z + (rnd() - 0.5) * d, 4 + Math.floor(rnd() * 2), [[s * 0.55, 0], [s * 0.62, s * 0.35], [s * 0.4, s * 0.7]], {
        color: C.getHex(), foot: 0.7, yaw: rnd() * 6, tipX: (rnd() - 0.5) * s * 0.4, tipZ: (rnd() - 0.5) * s * 0.4,
      })
    }
  }

  get empty(): boolean {
    return this.pos.length === 0
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    return g
  }
}

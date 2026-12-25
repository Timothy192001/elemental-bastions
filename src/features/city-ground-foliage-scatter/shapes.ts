// The models: all sorts of one faction in one geometry, for the whole scatter is one draw call. `aPart` says which sort a
// corner belongs to (the shader folds the others away) and how far the wind moves it (0 at the ground .. 1 at a tip).
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { LOOKS } from './looks.ts'

type V = readonly [number, number, number]
const TAU = Math.PI * 2

class Pile {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly col: number[] = []
  readonly part: number[] = []
  sort = 0
  private readonly paint = new THREE.Color()
  readonly rnd: () => number

  constructor(seed: number) {
    this.rnd = makeRng(seed)
  }

  between(a: number, b: number): number {
    return a + (b - a) * this.rnd()
  }

  corner(p: V, n: V, hex: number, shade: number, sway = 0): void {
    const l = Math.hypot(...n) || 1
    const c = this.paint.set(hex).multiplyScalar(shade)
    this.pos.push(...p)
    this.nor.push(n[0] / l, n[1] / l, n[2] / l)
    this.col.push(c.r, c.g, c.b)
    this.part.push(this.sort, sway)
  }

  /** A flat face, lit by its own facing (corners counter-clockwise from outside); without area it is left out. */
  face(a: V, b: V, c: V, hex: number, shades: V = [1, 1, 1]): void {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n: V = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    if (Math.hypot(...n) < 1e-7) return
    this.corner(a, n, hex, shades[0])
    this.corner(b, n, hex, shades[1])
    this.corner(c, n, hex, shades[2])
  }

  /** A blade of grass or a stem: lit as the ground is, so a tuft is no jumble of dark and light. */
  blade(x: number, z: number, way: number, lean: number, high: number, wide: number, foot: number, tip: number): V {
    const [dx, dz] = [Math.sin(way), Math.cos(way)]
    const [sx, sz] = [dz * wide * 0.5, -dx * wide * 0.5]
    const n: V = [dx * 0.35, 1, dz * 0.35]
    const mid: V = [x + dx * lean * 0.35, high * 0.6, z + dz * lean * 0.35]
    const end: V = [x + dx * lean, high, z + dz * lean]
    const a: V = [x - sx, -0.01, z - sz]
    const b: V = [x + sx, -0.01, z + sz]
    const c: V = [mid[0] + sx * 0.75, mid[1], mid[2] + sz * 0.75]
    const d: V = [mid[0] - sx * 0.75, mid[1], mid[2] - sz * 0.75]
    const put = (p: V, hex: number, shade: number, s: number): void => this.corner(p, n, hex, shade, s)
    put(a, foot, 0.5, 0); put(b, foot, 0.5, 0); put(c, tip, 0.85, 0.6)
    put(a, foot, 0.5, 0); put(c, tip, 0.85, 0.6); put(d, tip, 0.85, 0.6)
    put(d, tip, 0.85, 0.6); put(c, tip, 0.85, 0.6); put(end, tip, 1.1, 1)
    return end
  }

  /** A broken stone, its foot in the ground; what is under the ground is left out. */
  stone(x: number, z: number, r: number, flat: number, hex: number): void {
    const g = new THREE.IcosahedronGeometry(1, 0)
    const p = g.getAttribute('position')
    const seen = new Map<string, V>()
    const turn = this.rnd() * TAU
    const [w, d] = [this.between(0.8, 1.2), this.between(0.75, 1.1)]
    const at = (i: number): V => {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join()
      let v = seen.get(key)
      if (!v) {
        const k = r * this.between(0.76, 1.12)
        const [lx, ly, lz] = [p.getX(i) * k * w, p.getY(i) * k * flat, p.getZ(i) * k * d]
        v = [x + lx * Math.cos(turn) + lz * Math.sin(turn), ly + r * flat * 0.55, z + lz * Math.cos(turn) - lx * Math.sin(turn)]
        seen.set(key, v)
      }
      return v
    }
    const shade = (v: V): number => 0.55 + 0.5 * Math.min(1, Math.max(0, v[1] / (r * flat * 1.4)))
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)]
      if (Math.max(a[1], b[1], c[1]) > 0.002) this.face(a, b, c, hex, [shade(a), shade(b), shade(c)])
    }
    g.dispose()
  }

  /** A crystal: a leaning column of `n` sides with a point. */
  crystal(x: number, z: number, way: number, lean: number, high: number, r: number, n: number, hex: number, tip: number): void {
    const [dx, dz] = [Math.sin(way) * lean, Math.cos(way) * lean]
    const turn = this.rnd() * TAU
    const ring = (h: number, k: number): V[] => Array.from({ length: n }, (_, i): V => {
      const a = turn + (i / n) * TAU
      return [x + dx * h + Math.sin(a) * r * k, high * h - 0.01, z + dz * h + Math.cos(a) * r * k]
    })
    const [low, up] = [ring(0, 0.85), ring(0.7, 1)]
    const end: V = [x + dx, high, z + dz]
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.face(low[i], low[j], up[j], hex, [0.6, 0.6, 1])
      this.face(low[i], up[j], up[i], hex, [0.6, 1, 1])
      this.face(up[i], up[j], end, tip, [0.95, 0.95, 1.15])
    }
  }

  /** A chip of paving: five uneven corners, thin, one side lifted. */
  slab(x: number, z: number, r: number, thick: number, tilt: number, hex: number): void {
    const turn = this.rnd() * TAU
    const rim = Array.from({ length: 5 }, (_, i) => {
      const a = turn + ((i + this.between(-0.28, 0.28)) / 5) * TAU
      const k = r * this.between(0.7, 1.1)
      return [Math.sin(a) * k, Math.cos(a) * k] as const
    })
    const top = rim.map(([a, b]): V => [x + a, thick + (a / r) * tilt, z + b])
    const foot = rim.map(([a, b]): V => [x + a * 1.05, Math.min(0, (a / r) * tilt) - 0.01, z + b * 1.05])
    const mid: V = [x, thick, z]
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5
      this.face(mid, top[i], top[j], hex, [1, 0.94, 0.94])
      this.face(foot[i], foot[j], top[j], hex, [0.45, 0.45, 0.8])
      this.face(foot[i], top[j], top[i], hex, [0.45, 0.8, 0.8])
    }
  }

  /** Snow or ash blown against a wall: highest at z = 0, out to nothing at `deep`, thin at both ends. */
  drift(half: number, deep: number, high: number, hex: number, rim: number): void {
    const [nx, nz] = [14, 4]
    const bumps = [this.rnd() * TAU, this.rnd() * TAU]
    const y = (u: number, v: number): number => {
      const ends = Math.max(0, 1 - u * u) ** 0.8
      return high * ends * (1 - v) ** 1.6 * (0.82 + 0.18 * Math.sin(u * 5 + bumps[0]) + 0.08 * Math.sin(u * 11 + v * 6 + bumps[1]))
    }
    const at = (i: number, j: number): { p: V; n: V; v: number } => {
      const u = -1 + (2 * i) / nx
      const v = j / nz
      // (the rim is no straight line)
      const d = deep * Math.max(0.12, (1 - u * u) ** 0.6) * (0.85 + 0.15 * Math.sin(u * 7 + bumps[1]))
      const e = 0.02
      const c = Math.min(0.98, Math.max(-0.98, u))
      return {
        p: [u * half, y(u, v) + 0.004 - v * 0.008, v * d], v,
        n: [-(y(c + e, v) - y(c - e, v)) / (2 * e * half), 1, -(y(c, Math.min(1, v + e)) - y(c, Math.max(0, v - e))) / (2 * e * deep)],
      }
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
      for (const t of [[a, d, c], [a, c, b]]) for (const q of t) this.corner(q.p, q.n, q.v > 0.9 ? rim : hex, 1 - q.v * 0.12)
    }
  }

  /** A thin lobed cushion flat on the ground: moss, lichen, ash. */
  cushion(x: number, z: number, r: number, high: number, hex: number, rim: number): void {
    const n = 11
    const turn = this.rnd() * TAU
    const edge = Array.from({ length: n }, (_, i): V => {
      const a = turn + (i / n) * TAU
      const k = r * this.between(0.62, 1.08)
      return [x + Math.sin(a) * k, 0.003, z + Math.cos(a) * k]
    })
    for (let i = 0; i < n; i++) {
      const [a, b] = [edge[i], edge[(i + 1) % n]]
      const out = (p: V): V => [(p[0] - x) * 0.6 / r, 1, (p[2] - z) * 0.6 / r]
      this.corner([x, high, z], [0, 1, 0], hex, 1.08)
      this.corner(a, out(a), rim, 0.8)
      this.corner(b, out(b), rim, 0.8)
    }
  }

  /** A needle or a crack's piece: a sliver flat on the ground. */
  sliver(x: number, z: number, way: number, long: number, wide: number, hex: number, y = 0.006): void {
    const [dx, dz] = [Math.sin(way) * long * 0.5, Math.cos(way) * long * 0.5]
    const [sx, sz] = [Math.cos(way) * wide * 0.5, -Math.sin(way) * wide * 0.5]
    const a: V = [x - dx, y, z - dz]
    const b: V = [x + sx, y + wide * 0.4, z + sz]
    const c: V = [x + dx, y, z + dz]
    const d: V = [x - sx, y + wide * 0.4, z - sz]
    for (const p of [a, b, c, a, c, d]) this.corner(p, [0, 1, 0], hex, 1)
  }

  flower(x: number, z: number, high: number, r: number, stem: number, petal: number, eye: number): void {
    const [ex, , ez] = this.blade(x, z, this.rnd() * TAU, high * 0.22, high, 0.012, stem, stem)
    const turn = this.rnd() * TAU
    for (let i = 0; i < 5; i++) {
      const a = turn + (i / 5) * TAU
      const rim = (k: number, s: number, up: number): V => [ex + Math.sin(a + s) * r * k, high + up, ez + Math.cos(a + s) * r * k]
      const [l, t, m] = [rim(0.75, -0.5, 0.006), rim(1.05, 0, 0.012), rim(0.75, 0.5, 0.006)]
      const n: V = [Math.sin(a) * 0.25, 1, Math.cos(a) * 0.25]
      const c: V = [ex, high - 0.002, ez]
      for (const [p, s] of [[c, 0.7], [l, 0.95], [t, 1.05], [c, 0.7], [t, 1.05], [m, 0.95]] as const) this.corner(p, n, petal, s, 1)
    }
    for (let i = 0; i < 4; i++) {
      const at = (k: number): V => [ex + Math.sin((k / 4) * TAU) * r * 0.26, high + 0.008, ez + Math.cos((k / 4) * TAU) * r * 0.26]
      for (const p of [[ex, high + 0.018, ez] as V, at(i), at(i + 1)]) this.corner(p, [0, 1, 0], eye, 1, 1)
    }
  }

  /** `n` places round the middle, the first ones nearest. */
  *round(n: number, far: number): Generator<{ x: number; z: number; a: number; k: number }> {
    const turn = this.rnd() * TAU
    for (let i = 0; i < n; i++) {
      const a = turn + i * 2.4
      const k = Math.sqrt((i + 0.4) / n)
      yield { x: Math.sin(a) * far * k, z: Math.cos(a) * far * k, a, k }
    }
  }
}

const SORTS: Readonly<Record<string, (p: Pile) => void>> = {
  'basalt-pebbles': (p) => {
    for (const { x, z, k } of p.round(6, 0.19)) p.stone(x, z, p.between(0.04, 0.07) * (1.5 - k * 0.8), p.between(0.6, 0.9), p.rnd() < 0.3 ? 0x4a4243 : 0x2c292c)
  },
  'ash-tuft': (p) => {
    p.cushion(0, 0, 0.13, 0.014, 0x5b5552, 0x3d3836)
    for (const { x, z, a, k } of p.round(15, 0.07)) p.blade(x, z, a + p.between(-0.5, 0.5), 0.05 + k * 0.09, p.between(0.13, 0.27) * (1.15 - k * 0.4), 0.017, 0x1f1b1a, p.rnd() < 0.25 ? 0x8a5a3c : 0x8b827a)
  },
  'ash-heap': (p) => {
    p.drift(0.42, 0.2, 0.06, 0x4a4543, 0x332e2d)
    for (let i = 0; i < 4; i++) p.stone(p.between(-0.3, 0.3), p.between(0.06, 0.2), p.between(0.012, 0.024), 0.8, 0x221f20)
  },
  'frost-crystals': (p) => {
    for (const { x, z, a, k } of p.round(7, 0.1)) p.crystal(x, z, a, 0.03 + k * 0.07, p.between(0.1, 0.17) * (1.55 - k), p.between(0.014, 0.024), 5, 0x8fbcd2, 0xd3ebf4)
  },
  snowdrift: (p) => p.drift(0.75, 0.34, 0.15, 0xdbe7ee, 0xb9cedb),
  'ice-grit': (p) => {
    p.cushion(0.02, 0, 0.15, 0.022, 0xd6e4ec, 0xb4cad8)
    for (const { x, z } of p.round(7, 0.2)) p.stone(x, z, p.between(0.015, 0.036), 0.85, p.rnd() < 0.5 ? 0xa9cbdc : 0xd9e8f0)
  },
  'desert-grass': (p) => {
    for (const { x, z, a, k } of p.round(20, 0.07)) p.blade(x, z, a + p.between(-0.5, 0.5), 0.04 + k * 0.12, p.between(0.18, 0.34) * (1.2 - k * 0.5), 0.015, 0x6b5a32, p.rnd() < 0.35 ? 0x97924f : 0xc0a363)
  },
  'moss-crack': (p) => {
    // a crooked seam with moss swelling out of it
    let [x, z, way] = [-0.26, -0.05, 1.5]
    for (let i = 0; i < 6; i++) {
      const long = p.between(0.08, 0.13)
      const [nx, nz] = [x + Math.sin(way) * long, z + Math.cos(way) * long]
      p.sliver((x + nx) / 2, (z + nz) / 2, way, long * 1.25, 0.018, 0x2f2a20)
      p.cushion(nx, nz + p.between(-0.02, 0.02), p.between(0.028, 0.062), p.between(0.012, 0.024), i % 2 ? 0x8a9a4a : 0x748a3e, 0x5a6c34)
      ;[x, z, way] = [nx, nz, 1.55 + p.between(-0.75, 0.75)]
    }
  },
  'chipped-flagstone': (p) => {
    p.slab(-0.05, 0, 0.13, 0.034, 0.012, 0x9a8b70)
    p.slab(0.14, 0.09, 0.075, 0.028, 0.016, 0x86785f)
    p.slab(0.09, -0.12, 0.055, 0.024, 0.008, 0xa3947a)
    for (let i = 0; i < 4; i++) p.stone(p.between(-0.22, 0.22), p.between(-0.2, 0.2), p.between(0.01, 0.02), 0.8, 0x8c7e65)
  },
  'alpine-flowers': (p) => {
    for (const { x, z, a, k } of p.round(12, 0.09)) p.blade(x, z, a + p.between(-0.6, 0.6), 0.04 + k * 0.08, p.between(0.08, 0.15), 0.014, 0x3c5a2c, 0x7d9a4c)
    const colours = [[0x5c6fc4, 0xf0d35a], [0xf0ece0, 0xe4b63c], [0xb862a0, 0xf4e6a4], [0xe9c545, 0xa06a24], [0x6f80d0, 0xf5edc8]]
    let i = 0
    for (const { x, z } of p.round(5, 0.11)) p.flower(x, z, p.between(0.13, 0.22), p.between(0.024, 0.034), 0x4f7036, colours[i][0], colours[i++][1])
  },
  'cedar-needles': (p) => {
    for (const { x, z } of p.round(34, 0.3)) p.sliver(x, z, p.rnd() * TAU, p.between(0.05, 0.1), 0.007, [0x6e4a2a, 0x8a6236, 0x55632f][Math.floor(p.rnd() * 3)], 0.005 + p.rnd() * 0.006)
    // two small cones
    p.stone(0.06, 0.03, 0.026, 1.1, 0x5e4027)
    p.stone(-0.11, -0.05, 0.021, 1.1, 0x6b4a2d)
  },
  'lichen-patch': (p) => {
    p.cushion(0, 0, 0.13, 0.012, 0xb9c49a, 0x8f9f78)
    p.cushion(0.13, 0.06, 0.075, 0.01, 0xd0b862, 0xa68f45)
    p.cushion(-0.1, 0.12, 0.06, 0.01, 0xa9b8a0, 0x83957c)
    p.cushion(0.02, -0.15, 0.05, 0.009, 0xc7cfae, 0x96a583)
  },
}

/** Everything one faction strews about, as one model. */
export function scatterModel(faction: FactionId): THREE.BufferGeometry {
  const pile = new Pile(4177 + faction.length * 31 + faction.charCodeAt(0))
  LOOKS[faction].forEach((s, i) => {
    pile.sort = i
    SORTS[s.id](pile)
  })
  const g = new THREE.BufferGeometry()
  g.name = `scatter-${faction}`
  g.setAttribute('position', new THREE.Float32BufferAttribute(pile.pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pile.nor, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(pile.col, 3))
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(pile.part, 2))
  return g
}

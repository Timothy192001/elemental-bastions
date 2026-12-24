// The surfaces' shapes as plain numbers: channels, pools and floes, falls, and a sea with a hole for the cliff. Pure.
import { makeRng } from '../../core/index.ts'

export interface SurfacePlace {
  x?: number
  y?: number
  z?: number
  /** 0 flows along +z */
  yaw?: number
}

export type SurfaceShape =
  /** along z, centred. `banks`: which edges are shore ('sides' for a channel that runs on, 'all' for a closed trough) */
  | { shape: 'channel'; width: number; length: number; banks?: 'sides' | 'all' | 'none'; shore?: number }
  /** round. `ragged` 0..1 breaks its edge like a floe's */
  | { shape: 'pool'; radius: number; ragged?: number; seed?: number; shore?: number }
  /** over a sill at z = 0 and down by `drop` */
  | { shape: 'fall'; width: number; drop: number }
  /** a wide ring round a cliff of radius `inner`; `layers` sheets, each `gap` metres under the last */
  | { shape: 'sea'; inner: number; outer: number; layers?: number; gap?: number }

export interface SurfaceArrays {
  position: number[]
  normal: number[]
  flow: number[]
  index: number[]
}

export const SHAPE = {
  /** metres over which a bank is felt, at most */
  shore: 1.1,
  /** metres between a channel's cross rows; `swell` where the surface heaves */
  row: 6,
  swellRow: 1,
  poolSides: 40,
  seaSides: 56,
} as const

const positive = (what: string, ...v: number[]): void => {
  if (v.some((n) => !(n > 0) || !Number.isFinite(n))) throw new Error(`A liquid ${what} needs sizes over 0`)
}

/** Lines across `size`, centred: at the banks, where the bank ends, and every `step` between. */
function lines(size: number, shore: number, step: number): number[] {
  const half = size / 2
  const inner = half - shore
  const out = [-half]
  if (inner < 0.02) out.push(0)
  else {
    const n = Math.max(1, Math.round((inner * 2) / step))
    for (let i = 0; i <= n; i++) out.push(-inner + (i / n) * inner * 2)
  }
  out.push(half)
  return out
}

/** `heaves`: closer rows, so the swell has something to move. */
export function surfaceArrays(s: SurfaceShape, heaves = false): SurfaceArrays {
  const out: SurfaceArrays = { position: [], normal: [], flow: [], index: [] }
  const add = (x: number, y: number, z: number, n: readonly [number, number, number], f: readonly [number, number, number, number]): number => {
    out.position.push(x, y, z)
    out.normal.push(...n)
    out.flow.push(...f)
    return out.position.length / 3 - 1
  }
  const up = [0, 1, 0] as const
  if (s.shape === 'channel') {
    positive('channel', s.width, s.length)
    const banks = s.banks ?? 'sides'
    const step = heaves ? SHAPE.swellRow : SHAPE.row
    const shore = (size: number): number => Math.min(s.shore ?? SHAPE.shore, size / 2)
    const [sx, sz] = [shore(s.width), shore(s.length)]
    const xs = lines(s.width, sx, step)
    const zs = lines(s.length, banks === 'all' ? sz : Math.min(step, s.length / 2), step)
    for (const z of zs) {
      for (const x of xs) {
        const side = 1 - Math.min(1, (s.width / 2 - Math.abs(x)) / sx)
        const end = 1 - Math.min(1, (s.length / 2 - Math.abs(z)) / sz)
        add(x, 0, z, up, [x, z, banks === 'none' ? 0 : banks === 'all' ? Math.max(side, end) : side, 0])
      }
    }
    for (let r = 0; r + 1 < zs.length; r++) {
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = r * xs.length + i
        const b = a + xs.length
        out.index.push(a, b, b + 1, a, b + 1, a + 1)
      }
    }
  } else if (s.shape === 'pool') {
    positive('pool', s.radius)
    const rng = makeRng(s.seed ?? 1)
    const ragged = Math.min(1, Math.max(0, s.ragged ?? 0))
    const n = SHAPE.poolSides
    const phase = [rng() * 7, rng() * 7, rng() * 7]
    const reach = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2
      const wave = Math.sin(a * 2 + phase[0]) * 0.5 + Math.sin(a * 3 + phase[1]) * 0.3 + Math.sin(a * 7 + phase[2]) * 0.12 + (rng() - 0.5) * 0.16
      return s.radius * (1 - ragged * 0.3 * (0.5 + 0.5 * wave))
    })
    const shore = Math.min(s.shore ?? SHAPE.shore, s.radius * 0.7)
    const middle = add(0, 0, 0, up, [0, 0, 0, 0])
    for (const edge of [0, 0.5, 1]) {
      reach.forEach((r, i) => {
        const a = (i / n) * Math.PI * 2
        const at = Math.max(r * 0.2, r - shore * (1 - edge))
        add(Math.sin(a) * at, 0, Math.cos(a) * at, up, [Math.sin(a) * at, Math.cos(a) * at, edge, 0])
      })
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      out.index.push(middle, middle + 1 + i, middle + 1 + j)
      for (let ring = 0; ring < 2; ring++) {
        const a = middle + 1 + ring * n
        out.index.push(a + i, a + n + i, a + n + j, a + i, a + n + j, a + j)
      }
    }
  } else if (s.shape === 'fall') {
    positive('fall', s.width, s.drop)
    const xs = lines(s.width, s.width / 4, s.width)
    const rows = [
      [-0.3, 0.004, 0, 0], [-0.03, -0.005, 0.3, 0.3], [0.05, -s.drop / 2, 1, 0.6], [0.09, -s.drop + 0.006, 0.7, 1], [0.6, -s.drop + 0.004, 0, 0.9],
    ] as const
    for (const [z, y, over, falling] of rows) {
      const k = Math.hypot(1 - over, over)
      for (const x of xs) add(x, y, z, [0, (1 - over) / k, over / k], [x, z - y, Math.abs(x / s.width) * 1.6, falling])
    }
    for (let r = 0; r + 1 < rows.length; r++) {
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = r * xs.length + i
        const b = a + xs.length
        out.index.push(a, b, b + 1, a, b + 1, a + 1)
      }
    }
  } else {
    if (!(s.inner >= 0) || !(s.outer > s.inner)) throw new Error('A liquid sea needs outer > inner >= 0')
    const layers = Math.max(1, Math.round(s.layers ?? 1))
    const n = SHAPE.seaSides
    const rings = 20
    // the lowest first: sheets of one mesh are drawn in this order
    for (let l = layers - 1; l >= 0; l--) {
      const from = out.position.length / 3
      const deep = layers > 1 ? l / (layers - 1) : 0
      for (let r = 0; r <= rings; r++) {
        const k = r / rings
        // closer rings where people look down on it
        const at = s.inner + (s.outer - s.inner) * k ** 1.6
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2
          const [x, z] = [Math.sin(a) * at, Math.cos(a) * at]
          add(x, -l * (s.gap ?? 2), z, up, [x, z, Math.max(0, (k - 0.6) / 0.4), deep])
          if (r > 0 && i > 0) {
            const q = from + r * (n + 1) + i
            const p = q - (n + 1)
            out.index.push(p - 1, q - 1, q, p - 1, q, p)
          }
        }
      }
    }
  }
  return out
}

/** Puts `s` where it belongs and adds it to `all`, so many surfaces are one mesh. */
export function appendSurface(all: SurfaceArrays, s: SurfaceArrays, at: SurfacePlace): void {
  const from = all.position.length / 3
  const yaw = at.yaw ?? 0
  const [c, k] = [Math.cos(yaw), Math.sin(yaw)]
  for (let i = 0; i < s.position.length; i += 3) {
    const [x, y, z] = [s.position[i], s.position[i + 1], s.position[i + 2]]
    all.position.push(c * x + k * z + (at.x ?? 0), y + (at.y ?? 0), c * z - k * x + (at.z ?? 0))
    all.normal.push(c * s.normal[i] + k * s.normal[i + 2], s.normal[i + 1], c * s.normal[i + 2] - k * s.normal[i])
  }
  for (const f of s.flow) all.flow.push(f)
  for (const i of s.index) all.index.push(i + from)
}

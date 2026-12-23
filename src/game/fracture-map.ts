// The broken ground, as numbers (pure: no three.js, so it can be tested). ground-fracture.ts draws it.
//
// Two square pictures side by side: a split running along the picture's height with branches off it (0), and the star
// of an impact, spokes tied together by broken rings (1). Per place:
//   R  how near a crack: 1 on its line, falling to 0 at its edge; thinner cracks start lower, so a falling
//      threshold opens the wide ones first and widest
//   G  when the break gets here: 0 in the middle, 1 at the tips
//   B  the plate of earth this place belongs to (each tips its own way), 0..1
//   A  loose soil thrown out over the ground

import { mulberry } from './bending-world.ts'

export const FRACTURE = {
  /** pixels a side of each of the two pictures */
  size: 256,
  /** half width of the widest crack's slope, in shares of half the picture */
  reach: 0.085,
  spokes: 9,
  rings: [0.36, 0.66] as readonly number[],
} as const

interface Seg { ax: number; ay: number; bx: number; by: number; wa: number; wb: number; ga: number; gb: number }

/** The lines of a break, in -1..1 both ways. */
export function fractureLines(kind: 0 | 1, seed: number): Seg[] {
  const rnd = mulberry(seed)
  const out: Seg[] = []
  const run = (x: number, y: number, a: number, long: number, w: number, from: number, to: number, steps: number, fork: number): [number, number][] => {
    const at: [number, number][] = [[x, y]]
    const a0 = a
    for (let i = 0; i < steps; i++) {
      // it wanders but keeps its heading
      a = a0 + (a - a0) * 0.35 + (rnd() - 0.5) * 1.15
      const l = (long / steps) * (0.75 + rnd() * 0.5)
      const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l
      const u = i / steps, v = (i + 1) / steps
      out.push({ ax: x, ay: y, bx: nx, by: ny, wa: w * (1 - u * 0.8), wb: w * (1 - v * 0.8), ga: from + (to - from) * u, gb: from + (to - from) * v })
      x = nx
      y = ny
      at.push([x, y])
      if (fork > 0 && i > 0 && rnd() < 0.55) run(x, y, a + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.5), long * (0.22 + rnd() * 0.18), w * (1 - v * 0.8) * 0.7, from + (to - from) * v, Math.min(1, to + 0.1), 3, fork - 1)
    }
    return at
  }
  if (kind === 0) {
    for (const s of [1, -1]) run(0, 0, (Math.PI / 2) * s + (rnd() - 0.5) * 0.3, 0.76, 1, 0, 0.95, 8, 2)
    for (const s of [0.1, Math.PI - 0.2]) run(0, 0, s + (rnd() - 0.5) * 0.5, 0.42, 0.62, 0.05, 0.6, 4, 1)
  } else {
    const n = FRACTURE.spokes
    const spokes: [number, number][][] = []
    for (let i = 0; i < n; i++) spokes.push(run(0, 0, ((i + (rnd() - 0.5) * 0.6) / n) * Math.PI * 2, 0.62 + rnd() * 0.3, 0.7 + rnd() * 0.3, 0, 1, 7, 1))
    // the rings between them, some pieces missing
    for (const r of FRACTURE.rings) {
      for (let i = 0; i < n; i++) {
        if (rnd() < 0.24) continue
        const near = (l: [number, number][]): [number, number] => l.reduce((b, p) => (Math.abs(Math.hypot(p[0], p[1]) - r) < Math.abs(Math.hypot(b[0], b[1]) - r) ? p : b))
        const p = near(spokes[i]), q = near(spokes[(i + 1) % n])
        const m: [number, number] = [(p[0] + q[0]) * 0.54 + (rnd() - 0.5) * 0.07, (p[1] + q[1]) * 0.54 + (rnd() - 0.5) * 0.07]
        for (const [u, v] of [[p, m], [m, q]]) out.push({ ax: u[0], ay: u[1], bx: v[0], by: v[1], wa: 0.6, wb: 0.6, ga: r, gb: r })
      }
    }
  }
  return out
}

/** Both pictures, RGBA, `2 * size` wide and `size` tall. */
export function fractureMap(size: number = FRACTURE.size): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(size * 2 * size * 4)
  for (const kind of [0, 1] as const) {
    const near = new Float32Array(size * size)
    const when = new Float32Array(size * size).fill(1)
    for (const s of fractureLines(kind, 61 + kind * 12)) {
      const pad = FRACTURE.reach
      const px = (v: number): number => ((v + 1) / 2) * size
      const x0 = Math.max(0, Math.floor(px(Math.min(s.ax, s.bx) - pad))), x1 = Math.min(size - 1, Math.ceil(px(Math.max(s.ax, s.bx) + pad)))
      const y0 = Math.max(0, Math.floor(px(Math.min(s.ay, s.by) - pad))), y1 = Math.min(size - 1, Math.ceil(px(Math.max(s.ay, s.by) + pad)))
      const dx = s.bx - s.ax, dy = s.by - s.ay
      const l2 = dx * dx + dy * dy || 1e-6
      for (let j = y0; j <= y1; j++) {
        for (let i = x0; i <= x1; i++) {
          const x = ((i + 0.5) / size) * 2 - 1, y = ((j + 0.5) / size) * 2 - 1
          const u = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / l2))
          const d = Math.hypot(x - s.ax - dx * u, y - s.ay - dy * u)
          const w = s.wa + (s.wb - s.wa) * u
          const v = (0.42 + 0.58 * w) * (1 - d / (FRACTURE.reach * (0.45 + 0.55 * w)))
          const q = j * size + i
          if (v > near[q]) {
            near[q] = v
            when[q] = s.ga + (s.gb - s.ga) * u
          }
        }
      }
    }
    const rnd = mulberry(7 + kind)
    // plates: the nearest of scattered points, closer together toward the middle
    const pts = Array.from({ length: 46 }, () => {
      const r = Math.pow(rnd(), 0.7), a = rnd() * Math.PI * 2
      return [Math.cos(a) * r, Math.sin(a) * r, rnd()]
    })
    const blobs = Array.from({ length: 150 }, () => {
      const a = rnd() * Math.PI * 2
      const r = kind ? 0.18 + 0.7 * rnd() ** 1.4 : 0.1 + 0.6 * rnd()
      return [Math.cos(a) * r * (kind ? 1 : 0.6), Math.sin(a) * r, 0.015 + rnd() ** 2 * 0.06, 0.5 + rnd() * 0.5]
    })
    const soil = new Float32Array(size * size)
    for (const [bx, by, br, k] of blobs) {
      const c = ((bx + 1) / 2) * size, d = ((by + 1) / 2) * size, r = (br / 2) * size
      for (let j = Math.max(0, Math.floor(d - r)); j <= Math.min(size - 1, d + r); j++) {
        for (let i = Math.max(0, Math.floor(c - r)); i <= Math.min(size - 1, c + r); i++) {
          const q = 1 - Math.hypot(i + 0.5 - c, j + 0.5 - d) / r
          if (q > 0) soil[j * size + i] = Math.max(soil[j * size + i], Math.min(1, q * 1.8) * k)
        }
      }
    }
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const q = j * size + i
        const x = ((i + 0.5) / size) * 2 - 1, y = ((j + 0.5) / size) * 2 - 1
        let best = 9, plate = 0
        for (const p of pts) {
          const d = (p[0] - x) ** 2 + (p[1] - y) ** 2
          if (d < best) { best = d; plate = p[2] }
        }
        // nothing reaches the picture's own edge
        const rim = Math.max(0, Math.min(1, (1 - Math.max(Math.abs(x), Math.abs(y))) * 14))
        const o = (j * size * 2 + i + kind * size) * 4
        data[o] = Math.round(near[q] * rim * 255)
        data[o + 1] = Math.round(when[q] * 255)
        data[o + 2] = Math.round(plate * 255)
        data[o + 3] = Math.round(soil[q] * rim * 255)
      }
    }
  }
  return data
}

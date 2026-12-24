// The cracks a breach spreads over a wall's face, as triangles (pure). The lines are the game's own broken ground
// (`fracture-map.ts`), stood up on the wall: they start low, where the slams land, and run out and up. They are in the
// order the break reaches them, so drawing more of the list is the crack spreading.
import { makeRng } from '../../../core/index.ts'
import { fractureLines } from '../../../../game/fracture-map.ts'

export const CRACKS = {
  /** The middle of the break, and how far its lines reach up and to each side, as shares of the wall. */
  foot: 0.12,
  up: 1.05,
  side: 0.54,
  /** Metres: the widest crack, the finest, and how far they stand off the wall's face. */
  width: 0.2,
  fine: 0.025,
  off: 0.05,
  /** Each line is broken into this many pieces, thrown off it by up to this share of its length. */
  pieces: 3,
  jag: 0.2,
} as const

export interface CrackPlan {
  count: number
  /** Six per piece: its two ends (along the wall -0.5..0.5, height 0..1), then its half width at each (m). */
  lines: Float32Array
  /** When each piece breaks open, 0-1, never falling. */
  when: Float32Array
}

const STRIDE = 6

/** The break numbered `seed`. */
export function crackPlan(seed: number): CrackPlan {
  const { foot, up, side, width, fine, pieces, jag } = CRACKS
  const rows: { v: number[]; at: number }[] = []
  const rnd = makeRng(seed)
  // half the width at a share of the widest: the main cracks stand out from the fine ones
  const half = (w: number): number => Math.max(fine, w ** 1.6 * width) / 2
  const add = (ax: number, ay: number, bx: number, by: number, wa: number, wb: number, at: number): void => {
    // the wall has no face under the ground or past its top and ends
    let t0 = 0
    let t1 = 1
    const dx = bx - ax
    const dy = by - ay
    for (const [a, d, lo, hi] of [[ax, dx, -0.5, 0.5], [ay, dy, 0, 1]]) {
      if (d === 0) {
        if (a < lo || a > hi) return
        continue
      }
      t0 = Math.max(t0, Math.min((lo - a) / d, (hi - a) / d))
      t1 = Math.min(t1, Math.max((lo - a) / d, (hi - a) / d))
    }
    if (t1 > t0) rows.push({ v: [ax + dx * t0, ay + dy * t0, ax + dx * t1, ay + dy * t1, half(wa), half(wb)], at: Math.min(1, at) })
  }
  for (const s of fractureLines(1, seed)) {
    let [x, y, w] = [s.ax, s.ay, s.wa]
    for (let i = 1; i <= pieces; i++) {
      const u = i / pieces
      const off = i < pieces ? (rnd() - 0.5) * 2 * jag : 0
      const nx = s.ax + (s.bx - s.ax) * u - (s.by - s.ay) * off
      const ny = s.ay + (s.by - s.ay) * u + (s.bx - s.ax) * off
      const nw = s.wa + (s.wb - s.wa) * u
      add(x * side, foot + y * up, nx * side, foot + ny * up, w, nw, s.ga + (s.gb - s.ga) * (u - 1 / pieces))
      ;[x, y, w] = [nx, ny, nw]
    }
  }
  rows.sort((a, b) => a.at - b.at)
  const lines = new Float32Array(rows.length * STRIDE)
  rows.forEach((r, i) => lines.set(r.v, i * STRIDE))
  return { count: rows.length, lines, when: Float32Array.from(rows, (r) => r.at) }
}

/** How many of a plan's pieces are open once the cracks have spread this far (0-1). */
export function piecesOpen(p: CrackPlan, share: number): number {
  if (share <= 0) return 0
  let n = 0
  while (n < p.count && p.when[n] <= share) n++
  return n
}

/** Corners per piece: two triangles on each of the wall's two faces. */
export const PIECE_VERTS = 12

export interface CrackFace {
  box: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>
  /** Not 0 when the wall runs along z. */
  outX: number
  ground: number
  height: number
}

/** Writes a plan's triangles for both faces of a wall, in world metres; gives how many corners were written. */
export function layCracks(p: CrackPlan, w: CrackFace, out: Float32Array): number {
  const { box } = w
  const alongX = w.outX === 0
  const long = alongX ? box.maxX - box.minX : box.maxZ - box.minZ
  const mid = alongX ? (box.minX + box.maxX) / 2 : (box.minZ + box.maxZ) / 2
  const faces = alongX ? [box.minZ - CRACKS.off, box.maxZ + CRACKS.off] : [box.minX - CRACKS.off, box.maxX + CRACKS.off]
  let o = 0
  const put = (a: number, y: number, face: number): void => {
    out[o++] = alongX ? a : face
    out[o++] = y
    out[o++] = alongX ? face : a
  }
  for (let i = 0; i < p.count; i++) {
    const k = i * STRIDE
    const ax = mid + p.lines[k] * long
    const ay = w.ground + p.lines[k + 1] * w.height
    const bx = mid + p.lines[k + 2] * long
    const by = w.ground + p.lines[k + 3] * w.height
    const l = Math.hypot(bx - ax, by - ay) || 1
    const nx = -(by - ay) / l
    const ny = (bx - ax) / l
    const wa = p.lines[k + 4]
    const wb = p.lines[k + 5]
    for (const f of faces) {
      put(ax + nx * wa, ay + ny * wa, f)
      put(ax - nx * wa, ay - ny * wa, f)
      put(bx + nx * wb, by + ny * wb, f)
      put(bx + nx * wb, by + ny * wb, f)
      put(ax - nx * wa, ay - ny * wa, f)
      put(bx - nx * wb, by - ny * wb, f)
    }
  }
  return o / 3
}

// The ground inside the walls: open soil, snow or ash; paving on the streets and squares; terraces with their stairs.
import { distanceToSegment, inPolygon, type Rect } from '../../../layout/index.ts'
import { spaceNoise } from './noise.ts'
import { groundHeight } from '../assemble.ts'
import { WALLS } from '../../../siege/walls/index.ts'
import type { FactionId } from '../../../core/index.ts'
import type { P3 } from './mason.ts'
import { Site, type Model } from './site.ts'

const LOOK: Readonly<Record<FactionId, { soil: number; other: number; paving: number }>> = {
  stone: { soil: 0x6d7445, other: 0x7b6a4a, paving: 0xbdb7a6 },
  flame: { soil: 0x3d3330, other: 0x5a4238, paving: 0x625956 },
  gale: { soil: 0xa69a6b, other: 0xc2b38c, paving: 0xf2ead6 },
  tide: { soil: 0xe6f0f4, other: 0xb9d2de, paving: 0xc4d6dc },
}

/** One colour going over into the other. */
const mix = (a: number, b: number, k: number): number => {
  const c = (at: number): number => Math.round(((a >> at) & 255) * (1 - k) + ((b >> at) & 255) * k) << at
  return c(16) | c(8) | c(0)
}

export function layGround(model: Model): void {
  const { fort } = model
  const look = LOOK[fort.faction]
  const { halfWidth: W, halfDepth: D } = WALLS
  const site = new Site(model, 'ground', 'ground')

  // Squares a metre wide, cut where a terrace, a stair or a channel begins.
  const cuts = (half: number, at: readonly number[]): number[] =>
    [...new Set([...Array.from({ length: half * 2 + 1 }, (_, i) => i - half), ...at.filter((v) => Math.abs(v) < half)])].sort((a, b) => a - b)
  const sunk = fort.blocks.filter((b) => b.look === 'harbor-basin' || b.look === 'lava-channel').map((b) => b.area)
  const edges: Rect[] = [...fort.terraces.map((t) => t.area), ...fort.stairs.map((s) => s.area), ...sunk]
  const xs = cuts(W, edges.flatMap((r) => [r.minX, r.maxX]))
  const zs = cuts(D, edges.flatMap((r) => [r.minZ, r.maxZ]))
  const inside = (r: Rect, x: number, z: number): boolean => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ
  const squares = Object.values(fort.spec.zones)
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let k = 0; k + 1 < zs.length; k++) {
      const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[k], zs[k + 1]]
      const x = (x0 + x1) / 2
      const z = (z0 + z1) / 2
      if (sunk.some((r) => inside(r, x, z)) || fort.stairs.some((s) => inside(s.area, x, z))) continue
      const y = groundHeight(fort, x, z) + 0.02
      const paved = squares.some((q) => inPolygon(q, x, z)) || fort.spec.streets.some((s) => distanceToSegment(s.start, s.end, x, z) < s.width / 2)
      const corners: P3[] = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]
      const n = (p: P3): number => spaceNoise(p[0] * 0.23, y, p[2] * 0.23) * 0.65 + spaceNoise(p[0] * 0.9, 3, p[2] * 0.9) * 0.35
      const blot = corners.map((p) => 0.82 + 0.34 * n(p))
      if (paved && n([x, y, z]) < 0.83) site.on('paving').face(corners, look.paving, blot)
      else site.on('ground').face(corners, corners.map((p) => mix(look.soil, look.other, Math.min(1, Math.max(0, (n(p) - 0.3) * 2.2)))), blot)
    }
  }

  // Terrace edges and the walls beside stairs, from the ground in front of them to their coping.
  for (const s of fort.solids) {
    const a = s.area
    const [x, z] = [(a.minX + a.maxX) / 2, (a.minZ + a.maxZ) / 2]
    const [w, d] = [a.maxX - a.minX, a.maxZ - a.minZ]
    if (s.id.includes('-edge-')) {
      const t = fort.terraces.find((q) => s.id.startsWith(q.id))!
      const side = s.id.includes('-front-') ? 'front' : s.id.includes('-left-') ? 'left' : 'right'
      const foot = side === 'front' ? groundHeight(fort, x, a.maxZ + 0.3) : side === 'left' ? groundHeight(fort, a.minX - 0.3, z) : groundHeight(fort, a.maxX + 0.3, z)
      site.on('masonry').box(x, foot - 0.3, z, w, s.top - foot + 0.18, d, { foot: 0.6 })
      site.on('cap').box(x, s.top - 0.12, z, w + 0.18, 0.16, d + 0.22)
      // piers along it, where the wall is long
      const long = Math.max(w, d)
      const n = Math.floor(long / 5.5)
      for (let i = 0; i <= n; i++) {
        const k = n ? i / n - 0.5 : 0
        const [px, pz] = side === 'front' ? [x + k * (w - 1), a.maxZ + 0.08] : [side === 'left' ? a.minX - 0.08 : a.maxX + 0.08, z + k * (d - 1)]
        site.on('dressed').box(px, foot - 0.2, pz, 0.85, t.y - foot + 0.75, 0.85, { foot: 0.65, lean: 0.06 })
        site.on('cap').box(px, t.y + 0.5, pz, 1, 0.55, 1, { lean: 0.12 })
      }
    }
  }
  for (const s of fort.stairs) {
    const a = s.area
    const rise = s.to - s.from
    const n = Math.max(2, Math.round(rise / 0.2))
    const [x, z] = [(a.minX + a.maxX) / 2, (a.minZ + a.maxZ) / 2]
    const run = s.upZ ? a.maxZ - a.minZ : a.maxX - a.minX
    const wide = s.upZ ? a.maxX - a.minX : a.maxZ - a.minZ
    for (let i = 0; i < n; i++) {
      // each step reaches back under the next
      const from = (i / n) * run
      const deep = run / n + 0.12
      const at = from + deep / 2
      const h = (rise * (i + 1)) / n
      const base = s.from + Math.max(0, h - rise / n - 0.25) - (i ? 0 : 0.1)
      const [px, pz] = s.upZ ? [x, a.maxZ - at] : [s.upX > 0 ? a.minX + at : a.maxX - at, z]
      const [w, d] = s.upZ ? [wide, deep] : [deep, wide]
      site.on('paving').box(px, base, pz, w, s.from + h - base, d, { color: look.paving, foot: i % 2 ? 0.74 : 0.8 })
    }
    // cheeks: blocks that climb with the stair
    for (const side of [-1, 1]) {
      const m = Math.max(2, Math.round(run / 1.3))
      for (let i = 0; i < m; i++) {
        const at = ((i + 0.5) / m) * run
        const h = (rise * (i + 1)) / m + 0.42
        const off = side * (wide / 2 + 0.3)
        const [px, pz] = s.upZ ? [x + off, a.maxZ - at] : [s.upX > 0 ? a.minX + at : a.maxX - at, z + off]
        const [w, d] = s.upZ ? [0.6, run / m] : [run / m, 0.6]
        site.on('masonry').box(px, s.from - 0.2, pz, w, h + 0.2, d, { foot: 0.65 })
        site.on('cap').box(px, s.from + h, pz, w + 0.14, 0.12, d + 0.02)
      }
    }
  }

  // The capture ring: a lit inlay round the square before the keep.
  const { area, y } = fort.capture
  const { x: cx, z: cz } = fort.capture
  for (let i = 0; i < area.length; i++) {
    const p = area[i]
    const q = area[(i + 1) % area.length]
    const inn = (v: { x: number; z: number }, k: number): P3 => [cx + (v.x - cx) * k, y + 0.05, cz + (v.z - cz) * k]
    site.on('glow').face([inn(p, 0.97), inn(p, 0.94), inn(q, 0.94), inn(q, 0.97)])
    site.on('glow').face([inn(p, 0.97), inn(q, 0.97), inn(q, 0.94), inn(p, 0.94)])
  }
  site.done()
}

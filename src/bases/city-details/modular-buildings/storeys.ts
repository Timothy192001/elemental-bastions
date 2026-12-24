// Storeys and what they stand on: framed or masonry walls divided into bays, corner posts, floor bands, plinths.
import type { V3 } from './mesh-kit.ts'
import type { BuildingSpec } from './spec.ts'
import { balcony, doorIn, mix, portal, steps, wallPanel, windowIn, type Hole, type Site, type WindowOptions } from './fittings.ts'
import { roof, type RoofKind } from './roofs.ts'

export type WallKind = 'stone' | 'plaster' | 'boards'

/** `window` one window, `wide` a broad one, `tall` a door onto a balcony, `shop` an open counter, `cross` braces. */
export type Bay = 'blank' | 'window' | 'wide' | 'tall' | 'door' | 'gate' | 'shop' | 'slit' | 'cross'

const SHARE: Partial<Record<Bay, number>> = { shop: 1.2, gate: 1.5 }

/** A box nobody can walk into: the building's own frame, metres, before scaling. */
export interface SolidBox {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  height: number
}

/** A building being drawn, and what the game wants to know about it. */
export interface Works extends Site {
  spec: BuildingSpec
  /** -1 in the mirrored variant: multiply x by it. */
  flip: 1 | -1
  solids: SolidBox[]
  smoke: V3[]
  door: { threshold: V3; foot: V3; width: number; height: number } | null
}

/** Bays in the order seen from in front, turned round in the mirrored variant. */
export const order = (s: Works, bays: readonly Bay[]): Bay[] => (s.flip > 0 ? [...bays] : [...bays].reverse())

export function solid(s: Works, x: number, z: number, w: number, d: number, height: number): void {
  const a = s.k.toBuilding(x - w / 2, 0, z - d / 2)
  const b = s.k.toBuilding(x + w / 2, 0, z + d / 2)
  s.solids.push({ minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[2], b[2]), maxZ: Math.max(a[2], b[2]), height })
}

const wallLook = (s: Site, wall: WallKind): { slot: 'stone' | 'plaster' | 'wood'; tint: number } =>
  wall === 'stone' ? { slot: 'stone', tint: s.t.stone } : wall === 'boards' ? { slot: 'wood', tint: mix(s.t.timber, 0xffffff, 0.22) } : { slot: 'plaster', tint: s.t.plaster }

/** An open shop: a counter, goods, and a lit back room behind them. */
function shop(s: Site, h: Hole): void {
  const { k, t, r } = s
  if (k.far) return k.pane([[-h.w / 2, -h.h / 2], [h.w / 2, -h.h / 2], [h.w / 2, h.h / 2], [-h.w / 2, h.h / 2]], h.x, h.y + h.h / 2, h.w, h.h, 0.03, 2)
  const x0 = h.x - h.w / 2
  const x1 = h.x + h.w / 2
  const y1 = h.y + h.h
  const a = -0.24
  const b = -1.1
  const dim = mix(t.timber, 0, 0.35)
  k.face('wood', [[x0, h.y, a], [x1, h.y, a], [x1, h.y, b], [x0, h.y, b]], [0, 1, 0], dim)
  k.face('wood', [[x0, y1, a], [x1, y1, a], [x1, y1, b], [x0, y1, b]], [0, -1, 0], dim, 0.6)
  k.face('wood', [[x0, h.y, a], [x0, y1, a], [x0, y1, b], [x0, h.y, b]], [1, 0, 0], dim, 0.8)
  k.face('wood', [[x1, h.y, a], [x1, y1, a], [x1, y1, b], [x1, h.y, b]], [-1, 0, 0], dim, 0.8)
  k.pane([[-h.w / 2, -h.h / 2], [h.w / 2, -h.h / 2], [h.w / 2, h.h / 2], [-h.w / 2, h.h / 2]], h.x, h.y + h.h / 2, h.w, h.h, b + 0.01, Math.floor(r() * 2) * 2)
  k.box('wood', h.x, h.y - 0.06, 0.02, h.w + 0.1, 0.09, 0.62, mix(t.timber, 0xffffff, 0.18), { bevel: 0.025, under: true })
  k.box('wood', h.x, h.y + h.h, 0.04, h.w + 0.2, 0.16, 0.2, t.timber, { bevel: 0.03, under: true, flat: true })
  for (const e of [-1, 1]) k.bar('wood', [[h.x + e * (h.w / 2 - 0.12), h.y - 0.5, 0.03], [h.x + e * (h.w / 2 - 0.12), h.y - 0.08, 0.26]], 0.08, 0.08, t.timber)
  // Wares: pots, bolts of cloth and bowls of spice.
  const n = Math.max(3, Math.floor(h.w / 0.34))
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) / n) * h.w
    const pick = r()
    const y = h.y + 0.03
    if (pick < 0.35) k.lathe('stone', x, y, 0.08, [[0.06, 0], [0.11, 0.08], [0.1, 0.18], [0.05, 0.24], [0.07, 0.28]], 8, mix(t.cloth, 0xd08a5a, r()))
    else if (pick < 0.7) {
      for (let q = 0; q < 3; q++) k.bar('cloth', [[x + (q - 1) * 0.1 * (q < 2 ? 1 : 0), y + 0.05 + (q === 2 ? 0.09 : 0), -0.18], [x + (q - 1) * 0.1 * (q < 2 ? 1 : 0), y + 0.05 + (q === 2 ? 0.09 : 0), 0.24]], 0.1, 0.1, [t.cloth, t.clothAlt, t.joinery][q], { bevel: 0.03, ends: true })
    } else {
      k.lathe('wood', x, y, 0.08, [[0.07, 0], [0.14, 0.09], [0.12, 0.09]], 8, t.timber)
      k.lathe('cloth', x, y + 0.07, 0.08, [[0.12, 0], [0.06, 0.07], [0, 0.09]], 8, [0xc8752a, 0xb8a03a, 0x8f3f2a][i % 3])
    }
  }
}

function bayHole(s: Site, bay: Bay, x: number, w: number, h: number): Hole | null {
  const shape = s.t.window
  const high = h - 0.42
  if (bay === 'window') {
    const hh = Math.min(1.45, high - 1.05)
    return { shape, x, y: 0.92, w: Math.min(shape === 'round' ? hh : 1.2, w - 0.62), h: hh }
  }
  if (bay === 'wide') return { shape: shape === 'round' ? 'octagon' : shape, x, y: 0.88, w: w - 0.66, h: Math.min(1.5, high - 1) }
  if (bay === 'tall') return { shape: shape === 'round' || shape === 'octagon' ? 'arch' : shape, x, y: 0.12, w: Math.min(1.25, w - 0.6), h: Math.min(2.2, high - 0.2) }
  if (bay === 'slit') return { shape: 'arch', x, y: 1.05, w: 0.42, h: Math.min(1.25, high - 1.1) }
  if (bay === 'shop') return { shape: 'rect', x, y: 0.92, w: w - 0.5, h: Math.min(1.5, high - 1) }
  if (bay === 'door') return { shape: 'rect', x, y: 0, w: Math.min(1.5, w - 0.7), h: Math.min(2.55, high - 0.12) }
  if (bay === 'gate') return { shape: 'rect', x, y: 0, w: Math.min(2.9, w - 0.8), h: Math.min(2.9, high - 0.1) }
  return null
}

export interface FaceOptions {
  windows?: WindowOptions
  /** Beam ends showing under the storey above. */
  joists?: boolean
}

/** One side of a storey, `w` by `h`, standing on y = 0 of the frame. Returns the middle of each bay. */
export function facade(s: Site, w: number, h: number, wall: WallKind, bays: readonly Bay[], o: FaceOptions = {}): number[] {
  const { k, t } = s
  const { slot, tint } = wallLook(s, wall)
  const total = bays.reduce((n, b) => n + (SHARE[b] ?? 1), 0)
  const middles: number[] = []
  let x = -w / 2
  bays.forEach((bay, i) => {
    const bw = (w * (SHARE[bay] ?? 1)) / total
    const cx = x + bw / 2
    middles.push(cx)
    const hole = bayHole(s, bay, cx, bw, h)
    k.grain = 1
    wallPanel(s, slot, x, x + bw, 0, h, tint, hole ?? undefined)
    k.grain = null
    if (hole) {
      if (bay === 'door' || bay === 'gate') doorIn(s, hole, bay === 'gate')
      else if (bay === 'shop') shop(s, hole)
      else {
        const bare = bay === 'tall' || bay === 'slit'
        windowIn(s, hole, { ...o.windows, ...(bare ? { sill: 'none', shutters: false, hood: false } : {}), shutters: !bare && !!o.windows?.shutters && hole.w * 1.95 + 0.4 < bw })
      }
      if (wall === 'stone' && !k.far && hole.shape !== 'round' && bay !== 'shop' && bay !== 'door' && bay !== 'gate') {
        // A flat arch of three stones over the opening.
        for (const e of [-1, 0, 1]) k.box('stone', cx + e * (hole.w * 0.36 + 0.02), hole.y + hole.h + (hole.shape === 'arch' ? 0.1 : 0.08), 0.02, hole.w * 0.36, e ? 0.24 : 0.32, 0.16, e ? t.stoneDark : mix(t.stoneDark, 0xffffff, 0.2), { bevel: 0.03, under: true, flat: true })
      }
    }
    if (wall !== 'stone' && !k.far) {
      if (i > 0) k.box('wood', x, 0, 0.03, 0.2, h, 0.16, t.timber, { bevel: 0.035, flat: true })
      if (bay === 'cross' || bay === 'blank') {
        const a = x + 0.12
        const b = x + bw - 0.12
        k.bar('wood', [[a, h * 0.42, 0.02], [b, h * 0.42, 0.02]], 0.1, 0.16, t.timber, { bevel: 0.025 })
        if (bay === 'cross') {
          k.bar('wood', [[a, 0.2, 0.01], [b, h * 0.4, 0.01]], 0.08, 0.14, t.timber)
          k.bar('wood', [[a, h * 0.4, 0.015], [b, 0.2, 0.015]], 0.08, 0.14, t.timber)
        }
      } else if (bay === 'window' || bay === 'wide') {
        k.bar('wood', [[x + 0.1, 0.74, 0.02], [x + bw - 0.1, 0.74, 0.02]], 0.1, 0.12, t.timber)
        if (hole) for (const e of [-1, 1]) k.bar('wood', [[cx + e * hole.w * 0.32, 0.2, 0.01], [cx + e * hole.w * 0.32, 0.72, 0.01]], 0.08, 0.1, t.timber)
      }
      if (wall === 'boards') {
        const n = Math.round(bw / 0.36)
        for (let q = 1; q < n; q++) {
          const bx = x + (q / n) * bw
          if (hole && Math.abs(bx - cx) < hole.w / 2 + 0.16) continue
          k.box('wood', bx, 0.2, 0.012, 0.06, h - 0.4, 0.035, mix(t.timber, 0xffffff, 0.08), { flat: true })
        }
      }
    }
    x += bw
  })
  if (wall !== 'stone' && k.far) {
    // The frame as flat strips: what makes these houses out from across the court.
    const strip = (x0: number, x1: number, y0: number, y1: number): void => k.face('wood', [[x0, y0, 0.03], [x1, y0, 0.03], [x1, y1, 0.03], [x0, y1, 0.03]], [0, 0, 1], t.timber)
    strip(-w / 2, w / 2, 0, 0.2)
    let from = -w / 2
    bays.forEach((bay, i) => {
      const bw = (w * (SHARE[bay] ?? 1)) / total
      if (i > 0) strip(from - 0.1, from + 0.1, 0, h)
      if (bay === 'cross' || bay === 'blank') strip(from, from + bw, h * 0.42 - 0.07, h * 0.42 + 0.07)
      from += bw
    })
  }
  const depth = wall === 'stone' ? 0.1 : 0.16
  const trim = wall === 'stone' ? 'stone' : 'wood'
  const trimTint = wall === 'stone' ? t.stoneDark : t.timber
  if (wall !== 'stone' && !k.far) {
    // The sill beam stops at doors.
    let from = -w / 2
    const gaps = bays.flatMap((b, i) => {
      const g = b === 'door' || b === 'gate' ? bayHole(s, b, middles[i], (w * (SHARE[b] ?? 1)) / total, h) : null
      return g ? [[g.x - g.w / 2 - 0.16, g.x + g.w / 2 + 0.16]] : []
    })
    for (const [a, b] of [...gaps, [w / 2, w / 2]]) {
      if (a - from > 0.05) k.box('wood', (from + a) / 2, 0, 0.04, a - from, 0.22, 0.2, t.timber, { bevel: 0.035, flat: true })
      from = b
    }
  }
  k.box(trim, 0, h - 0.24, depth / 2 - 0.02, w, 0.24, depth + 0.06, trimTint, { bevel: 0.035, under: true, flat: true })
  if (o.joists && !k.level) {
    const n = Math.round(w / 0.72)
    for (let i = 0; i < n; i++) k.box('wood', ((i + 0.5) / n - 0.5) * w, h - 0.42, 0.12, 0.14, 0.17, 0.3, mix(t.timber, 0xffffff, 0.1), { under: true, flat: true })
  }
  return middles
}

export interface Storey extends FaceOptions {
  w: number
  d: number
  h: number
  wall: WallKind
  front: readonly Bay[]
  /** For the sides and the back; found from their length when left out. */
  side?: readonly Bay[]
  back?: readonly Bay[]
  /** The lowest storey: damp and dirt at its foot. */
  ground?: boolean
}

/** Plain bays for a wall nobody planned. */
export function usualBays(length: number, middle: Bay = 'window'): Bay[] {
  const n = Math.max(1, Math.round(length / 2.3))
  return Array.from({ length: n }, (_, i): Bay => (n > 2 && (i === 0 || i === n - 1) ? 'cross' : middle))
}

/** Draws a storey round (x, z) with its floor at y. Returns the middles of the front's bays. */
export function storey(s: Works, x: number, z: number, y: number, o: Storey): number[] {
  const { k, t } = s
  const { w, d, h, wall } = o
  k.shade = (py) => {
    const f = Math.min(1, Math.max(0, (py - y) / h))
    const foot = o.ground ? 0.72 + 0.28 * Math.min(1, f * 3.4) : 0.9 + 0.1 * Math.min(1, f * 3)
    return foot * (1 - 0.34 * Math.max(0, f - 0.55) / 0.45)
  }
  const side = o.side ?? usualBays(d)
  const back = o.back ?? usualBays(w)
  let middles: number[] = []
  k.at(x, y, z + d / 2, 0, () => (middles = facade(s, w, h, wall, o.front, o)))
  k.at(x + w / 2, y, z, Math.PI / 2, () => facade(s, d, h, wall, side, o))
  k.at(x - w / 2, y, z, -Math.PI / 2, () => facade(s, d, h, wall, side, o))
  k.at(x, y, z - d / 2, Math.PI, () => facade(s, w, h, wall, back, o))
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      const cx = x + (a * w) / 2
      const cz = z + (b * d) / 2
      if (wall === 'stone') {
        if (k.far) continue
        const n = Math.round(h / 0.42)
        for (let i = 0; i < n; i++) {
          const long = i % 2 ? 0.62 : 0.4
          const deep = i % 2 ? 0.4 : 0.62
          k.box('stone', cx - a * (long / 2 - 0.06), y + (i / n) * h, cz - b * (deep / 2 - 0.06), long, h / n - 0.025, deep, mix(t.stoneDark, 0xffffff, i % 2 ? 0.16 : 0.06), { bevel: 0.03, under: true })
        }
      } else {
        k.box('wood', cx - a * 0.08, y, cz - b * 0.08, 0.34, h, 0.34, t.timber, { bevel: 0.05 })
        if (k.far) continue
        // A stone foot, and a carved bracket under the beam's end.
        if (o.ground) k.box('stone', cx - a * 0.08, y - 0.02, cz - b * 0.08, 0.46, 0.2, 0.46, t.stoneDark, { bevel: 0.04 })
        for (const [dx, dz] of [[a, 0], [0, b]]) {
          k.bar('wood', [[cx + dx * 0.08 - (dx ? 0 : a * 0.08), y + h - 0.72, cz + dz * 0.08 - (dz ? 0 : b * 0.08)], [cx + dx * 0.24 - (dx ? 0 : a * 0.08), y + h - 0.42, cz + dz * 0.24 - (dz ? 0 : b * 0.08)], [cx + dx * 0.56 - (dx ? 0 : a * 0.08), y + h - 0.2, cz + dz * 0.56 - (dz ? 0 : b * 0.08)]], 0.14, 0.17, t.timber, { bevel: 0.03, ends: true })
        }
      }
    }
  }
  k.shade = null
  return middles
}

/** A moulded band between storeys, big enough to close the top of the lower one. */
export function band(s: Site, x: number, z: number, y: number, w: number, d: number, stone: boolean): void {
  const { k, t } = s
  const tint = stone ? t.stone : t.timber
  const slot = stone ? 'stone' : 'wood'
  k.box(slot, x, y - 0.1, z, w + 0.3, 0.2, d + 0.3, tint, { bevel: 0.05, under: true })
  if (!k.far) k.box(slot, x, y - 0.2, z, w + 0.16, 0.1, d + 0.16, mix(tint, 0, 0.15), { bevel: 0.03, under: true })
  if (!stone || k.level) return
  // A cornice: a row of stone blocks carries the band all the way round.
  for (const [yaw, long, out] of [[0, w, d], [Math.PI / 2, d, w], [Math.PI, w, d], [-Math.PI / 2, d, w]]) {
    k.at(x, 0, z, yaw, () => {
      const n = Math.max(3, Math.round(long / 0.46))
      for (let i = 0; i < n; i++) k.box('stone', ((i + 0.5) / n - 0.5) * long, y - 0.4, out / 2 + 0.06, 0.2, 0.22, 0.16, mix(t.stoneDark, 0xffffff, i % 2 ? 0.14 : 0.04), { under: true, flat: true })
    })
  }
}

/** A stepped stone base `top` high under walls `w` by `d`; it goes on down into the ground, for a slope. */
export function plinth(s: Works, x: number, z: number, w: number, d: number, top: number): void {
  const { k, t } = s
  k.shade = (y) => 0.7 + 0.3 * Math.min(1, Math.max(0, y / top))
  const n = k.far ? 1 : 2
  for (let i = 0; i < n; i++) {
    const out = 0.62 - i * 0.24
    const y0 = i ? top * 0.42 : -0.5
    // (set back a little behind the blocks of its lowest course)
    const behind = k.level || i ? 0 : 0.12
    k.box('stone', x, y0, z, w + (out - behind) * 2, (i ? top - 0.16 : k.far ? top - 0.16 : top * 0.42) - y0, d + (out - behind) * 2, i ? t.stone : t.stoneDark, { bevel: 0.05 })
  }
  k.box('stone', x, top - 0.16, z, w + 0.92, 0.16, d + 0.92, mix(t.stone, 0xffffff, 0.12), { bevel: 0.045, under: true })
  if (!k.level) {
    // The lowest course: big rough blocks of uneven length, each its own tone, some standing proud.
    let salt = Math.round((w * 7 + d * 13 + x * 3) * 10)
    const next = (): number => ((salt = Math.imul(salt ^ (salt >>> 13), 0x5bd1e995) + 0x9e37) >>> 8) % 1000 / 1000
    for (const [yaw, long, out] of [[0, w, d], [Math.PI / 2, d, w], [Math.PI, w, d], [-Math.PI / 2, d, w]]) {
      k.at(x, 0, z, yaw, () => {
        const span = long + 1.24
        const n = Math.max(3, Math.round(span / 0.95))
        const cuts = Array.from({ length: n + 1 }, (_, i) => (i === 0 || i === n ? i / n - 0.5 : (i + (next() - 0.5) * 0.5) / n - 0.5) * span)
        for (let i = 0; i < n; i++) {
          const proud = next() * 0.05
          const wide = cuts[i + 1] - cuts[i]
          k.box('stone', (cuts[i] + cuts[i + 1]) / 2, -0.4, out / 2 + 0.62 - 0.14 - proud, wide - 0.025, 0.4 + top * (0.4 + next() * 0.07), 0.28, mix(next() < 0.5 ? t.stoneDark : t.stone, next() < 0.5 ? 0 : 0xffffff, next() * 0.16), { bevel: 0.05, flat: true })
        }
      })
    }
  }
  k.shade = null
  solid(s, x, z, w + 1.24, d + 1.24, top)
}

/** Steps up to a door on the front of a plinth, columns and a cornice round it (`frame`), and its place for the game. */
export function entrance(s: Works, x: number, wallZ: number, edgeZ: number, top: number, width: number, height = 2.4, frame: 'stone' | 'wood' | null = null): void {
  if (frame) s.k.at(0, top, wallZ, 0, () => portal(s, x, width, frame === 'stone'))
  const foot = steps(s, x, edgeZ, width + 0.9, top)
  solid(s, x, (edgeZ + foot) / 2, width + 1.4, foot - edgeZ, top)
  s.door = { threshold: s.k.toBuilding(x, top, wallZ), foot: s.k.toBuilding(x, 0, foot + 0.6), width, height }
}

/** A roof over a block, turned so that its ridge runs the long way. */
export function roofOver(s: Works, kind: RoofKind, x: number, z: number, w: number, d: number, y: number, out?: number): number {
  let top = 0
  if (w >= d) s.k.at(x, 0, z, 0, () => (top = roof(s, kind, w, d, y, out)))
  else s.k.at(x, 0, z, Math.PI / 2, () => (top = roof(s, kind, d, w, y, out)))
  return top
}

export function balconyAt(s: Works, x: number, z: number, y: number, w: number, d: number): void {
  s.k.at(0, 0, z, 0, () => balcony(s, x, y, w, d))
}

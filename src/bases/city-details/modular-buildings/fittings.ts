// The pieces buildings are put together from: windows, doors, balconies, awnings, lanterns, chimneys, wares.
// Each is drawn facing +Z against a wall lying in z = 0 of the current frame.
import type { Rng } from '../../core/index.ts'
import type { BuildingTheme, Emblem, WindowShape } from './themes.ts'
import { MeshKit, type Slot, type V2, type V3 } from './mesh-kit.ts'
import { clipLine, edgeAt, outline, outlineAngles } from './openings.ts'
import { DARK_CELL, LANTERN_CELL, ROOMS } from './surfaces.ts'

/** What every piece is drawn with. */
export interface Site {
  k: MeshKit
  t: BuildingTheme
  r: Rng
}

export const between = (r: Rng, a: number, b: number): number => a + (b - a) * r()

export function mix(a: number, b: number, k: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k)
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

export interface Hole {
  shape: WindowShape
  /** Middle across, and the foot. */
  x: number
  y: number
  w: number
  h: number
}

/** How deep doors and windows sit in the wall. */
export const REVEAL = 0.24

/** A stretch of wall from x0 to x1 and y0 to y1, with a hole cut through its face and the hole's sides built in. */
export function wallPanel(s: Site, slot: Slot, x0: number, x1: number, y0: number, y1: number, tint: number, hole?: Hole): void {
  const { k } = s
  const quad = (a0: number, a1: number, b0: number, b1: number): void => {
    if (a1 - a0 > 1e-3 && b1 - b0 > 1e-3) k.face(slot, [[a0, b0, 0], [a1, b0, 0], [a1, b1, 0], [a0, b1, 0]], [0, 0, 1], tint)
  }
  if (!hole || k.far) return quad(x0, x1, y0, y1)
  const { shape, x, y, w, h } = hole
  quad(x0, x - w / 2, y0, y1)
  quad(x + w / 2, x1, y0, y1)
  quad(x - w / 2, x + w / 2, y0, y)
  quad(x - w / 2, x + w / 2, y + h, y1)
  const cy = y + h / 2
  const angles = outlineAngles(shape, w, h)
  const at = (kind: WindowShape, a: number, z: number): V3 => {
    const r = edgeAt(kind, w, h, a)
    return [x + Math.cos(a) * r, cy + Math.sin(a) * r, z]
  }
  angles.forEach((a, i) => {
    const b = angles[(i + 1) % angles.length]
    if (shape !== 'rect') k.face(slot, [at('rect', a, 0), at('rect', b, 0), at(shape, b, 0), at(shape, a, 0)], [0, 0, 1], tint)
    const m = Math.atan2(Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b))
    k.face(slot, [at(shape, a, 0), at(shape, b, 0), at(shape, b, -REVEAL), at(shape, a, -REVEAL)], [-Math.cos(m), -Math.sin(m), 0], tint, 0.7)
  })
}

/** A moulded frame round an outline: its front, and its sides going in and out. */
function frame(s: Site, slot: Slot, h: Hole, out: number, into: number, front: number, back: number, tint: number): void {
  const { k } = s
  const cy = h.y + h.h / 2
  const angles = outlineAngles(h.shape, h.w, h.h)
  const at = (a: number, grow: number, z: number): V3 => {
    const r = edgeAt(h.shape, h.w + grow * 2, h.h + grow * 2, a)
    return [h.x + Math.cos(a) * r, cy + Math.sin(a) * r, z]
  }
  angles.forEach((a, i) => {
    const b = angles[(i + 1) % angles.length]
    const m = Math.atan2(Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b))
    const o: V3 = [Math.cos(m), Math.sin(m), 0]
    k.face(slot, [at(a, out, front), at(b, out, front), at(b, -into, front), at(a, -into, front)], [0, 0, 1], tint)
    if (!k.level) k.face(slot, [at(a, out, front), at(b, out, front), at(b, out, 0), at(a, out, 0)], o, tint, 0.9)
    k.face(slot, [at(a, -into, front), at(b, -into, front), at(b, -into, back), at(a, -into, back)], [-o[0], -o[1], 0], tint, 0.75)
  })
}

const LINES: Readonly<Record<BuildingTheme['lattice'], (w: number, h: number) => [number, number, number, number][]>> = {
  grid: (w, h) => [[-w / 6, 0, 0, 1], [w / 6, 0, 0, 1], [0, -h / 6, 1, 0], [0, h / 6, 1, 0]],
  diamond: (w, h) => {
    const l: [number, number, number, number][] = []
    for (const o of [-0.5, 0, 0.5]) l.push([o * w, 0, w, h * 0.75], [o * w, 0, w, -h * 0.75])
    return l
  },
  spokes: () => [[0, 0, 1, 0], [0, 0, 0, 1], [0, 0, 1, 1], [0, 0, 1, -1]],
  ladder: (w, h) => [[0, 0, 0, 1], [-w * 0.27, 0, 0, 1], [w * 0.27, 0, 0, 1], [0, h * 0.1, 1, 0], [0, -h * 0.28, 1, 0]],
}

/** A clump of leaves (or petals) of radius `size`: small blades lying round a ball. */
export function leaves(s: Site, x: number, y: number, z: number, size: number, n: number, tint: number): void {
  const { k, r } = s
  const count = k.level ? Math.ceil(n / 2) : n
  const blade = size * Math.min(0.75, 2.3 / Math.sqrt(count))
  for (let i = 0; i < count; i++) {
    const up = 1 - (1.5 * (i + 0.5)) / count
    const a = i * 2.4 + between(r, -0.4, 0.4)
    const flat = Math.sqrt(1 - up * up)
    const n0: V3 = [Math.sin(a) * flat, up, Math.cos(a) * flat]
    const far = size * between(r, 0.72, 1)
    const c: V3 = [x + n0[0] * far, y + n0[1] * far, z + n0[2] * far]
    // Along the ball and drooping, tip outward.
    const side: V3 = [Math.cos(a) * blade * 0.6, 0, -Math.sin(a) * blade * 0.6]
    const down: V3 = [Math.sin(a) * up * blade, -flat * blade, Math.cos(a) * up * blade]
    k.face('cloth', [
      [c[0] - down[0], c[1] - down[1], c[2] - down[2]], [c[0] + side[0], c[1] + side[1], c[2] + side[2]],
      [c[0] + down[0] + n0[0] * blade * 0.5, c[1] + down[1], c[2] + down[2] + n0[2] * blade * 0.5], [c[0] - side[0], c[1] - side[1], c[2] - side[2]],
    ], n0, mix(tint, r() < 0.5 ? 0x26301a : 0xe8e6b0, between(r, 0, 0.25)), 0.72 + 0.28 * (up * 0.5 + 0.5))
  }
}

export interface WindowOptions {
  sill?: 'stone' | 'flowers' | 'none'
  shutters?: boolean
  hood?: boolean
  /** Chance that somebody is home. */
  lit?: number
}

/** The glass, bars and trim of a window (its hole is cut by `wallPanel`). */
export function windowIn(s: Site, h: Hole, o: WindowOptions = {}): void {
  const { k, t, r } = s
  const cy = h.y + h.h / 2
  const cell = r() < (o.lit ?? 0.78) ? Math.floor(r() * ROOMS) : DARK_CELL
  const small = k.far
  // from far off the frame is one dark board behind the light
  if (small) k.face('wood', outline(h.shape, h.w + 0.26, h.h + 0.26).map(([a, b]): V3 => [h.x + a, cy + b, 0.02]), [0, 0, 1], t.joinery)
  k.pane(outline(h.shape, h.w, h.h), h.x, cy, h.w, h.h, small ? 0.045 : -REVEAL + 0.06, cell)
  const flowers = o.sill === 'flowers' && r() < 0.8
  const bloom = r()
  if (small) return
  frame(s, 'wood', h, 0.09, 0.05, 0.06, -REVEAL + 0.06, t.joinery)
  const lines = h.w < 0.6 ? LINES.spokes(h.w, h.h).slice(0, 2) : LINES[t.lattice](h.w, h.h)
  for (const [x, y, dx, dy] of lines) {
    const line = clipLine(h.shape, h.w - 0.08, h.h - 0.08, x, y, dx, dy)
    if (line) k.bar('wood', line.map(([a, b]): V3 => [h.x + a, cy + b, -REVEAL + 0.09]), 0.045, 0.05, t.joinery)
  }
  if (t.lattice === 'spokes' && h.w >= 0.6) {
    const ring = Array.from({ length: 13 }, (_, i): V3 => {
      const a = (i / 12) * Math.PI * 2
      return [h.x + Math.sin(a) * h.w * 0.21, cy + Math.cos(a) * h.h * 0.21, -REVEAL + 0.1]
    })
    k.bar('wood', ring, 0.04, 0.05, t.metal)
  }
  if (o.sill !== 'none') k.box('stone', h.x, h.y - 0.17, 0.06, h.w + 0.34, 0.11, 0.26, t.stone, { bevel: 0.03, under: true, flat: true })
  if (o.hood) {
    const y = h.y + h.h + 0.2
    k.face('roof', [[h.x - h.w / 2 - 0.3, y + 0.3, 0], [h.x + h.w / 2 + 0.3, y + 0.3, 0], [h.x + h.w / 2 + 0.36, y, 0.48], [h.x - h.w / 2 - 0.36, y, 0.48]], [0, 1, 1], t.roof)
    k.bar('wood', [[h.x - h.w / 2 - 0.38, y - 0.03, 0.46], [h.x + h.w / 2 + 0.38, y - 0.03, 0.46]], 0.07, 0.08, t.timber, { ends: true })
    for (const e of [-1, 1]) k.bar('wood', [[h.x + e * (h.w / 2 + 0.2), y - 0.34, 0.03], [h.x + e * (h.w / 2 + 0.2), y - 0.04, 0.42]], 0.06, 0.07, t.timber)
  }
  if (o.shutters) {
    const w = h.w * 0.46
    for (const e of [-1, 1]) {
      const x = h.x + e * (h.w / 2 + 0.12 + w / 2)
      k.box('wood', x, h.y, 0.045, w, h.h, 0.05, t.joinery, { under: true, flat: true })
      for (const y of [0.1, 0.5, 0.9]) k.box('wood', x, h.y + h.h * y - 0.05, 0.085, w - 0.04, 0.09, 0.03, mix(t.joinery, 0xffffff, 0.12), { under: true, flat: true })
      k.box('metal', x - e * (w / 2 - 0.05), h.y + h.h * 0.1 - 0.02, 0.1, 0.13, 0.04, 0.02, t.metal, { flat: true })
      k.box('metal', x - e * (w / 2 - 0.05), h.y + h.h * 0.9 - 0.02, 0.1, 0.13, 0.04, 0.02, t.metal, { flat: true })
    }
  }
  if (flowers) {
    k.box('wood', h.x, h.y - 0.08, 0.24, h.w * 0.94, 0.2, 0.2, t.timber, { bevel: 0.02, under: true })
    const n = Math.max(3, Math.round(h.w / 0.24))
    for (let i = 0; i < n; i++) {
      const x = h.x + ((i + 0.5) / n - 0.5) * h.w * 0.88
      leaves(s, x, h.y + 0.2, 0.25, 0.13, 7, i % 2 ? mix(t.cloth, 0xffffff, 0.2 + bloom * 0.35) : 0x6f8450)
    }
  }
}

/** A pair of plank doors with rails, studs and rings, a lit light above them, in a hole `h`. */
export function doorIn(s: Site, h: Hole, big = false): void {
  const { k, t } = s
  if (k.far) {
    k.box('wood', h.x, h.y, 0, h.w, h.h, 0.06, t.joinery)
    return
  }
  const light = big ? 0 : 0.42
  const z = -REVEAL + 0.04
  const tall = h.h - light
  k.box('wood', h.x, h.y, z - 0.06, h.w, tall, 0.1, mix(t.joinery, 0x000000, 0.25), { flat: true })
  for (const e of [-1, 1]) {
    const w = h.w / 2 - 0.03
    const x = h.x + e * (w / 2 + 0.015)
    const planks = Math.round(w / 0.19)
    for (let i = 0; i < planks; i++) {
      k.box('wood', x + ((i + 0.5) / planks - 0.5) * w, h.y + 0.03, z, w / planks - 0.012, tall - 0.05, 0.06, mix(t.joinery, i % 2 ? 0x000000 : 0xffffff, 0.07), { flat: true })
    }
    for (const y of big ? [0.12, 0.42, 0.72, 0.92] : [0.12, 0.5, 0.88]) {
      k.box('metal', x, h.y + tall * y - 0.05, z + 0.045, w - 0.03, 0.1, 0.03, mix(t.metal, 0x20180f, 0.45), { bevel: 0.01, under: true, flat: true })
      for (let i = 0; i < 4; i++) k.lathe('metal', x + ((i + 0.5) / 4 - 0.5) * w * 0.86, h.y + tall * y - 0.03, z + 0.06, [[0, 0], [0.03, 0.01], [0.03, 0.04], [0, 0.055]], 4, t.metal)
    }
    const ring = Array.from({ length: 9 }, (_, i): V3 => {
      const a = (i / 8) * Math.PI * 2
      return [x - e * w * 0.36 + Math.sin(a) * 0.075, h.y + tall * 0.44 + Math.cos(a) * 0.075, z + 0.075]
    })
    k.bar('metal', ring, 0.022, 0.022, t.metal)
  }
  if (light) {
    k.box('wood', h.x, h.y + tall - 0.03, z + 0.03, h.w, 0.09, 0.14, t.timber, { under: true })
    const l: Hole = { shape: 'rect', x: h.x, y: h.y + tall + 0.06, w: h.w - 0.04, h: light - 0.08 }
    k.pane(outline('rect', l.w, l.h), l.x, l.y + l.h / 2, l.w, l.h, z, 0)
    for (let i = -2; i <= 2; i++) k.bar('wood', [[h.x + (i * l.w) / 6, l.y, z + 0.03], [h.x + (i * l.w) / 6, l.y + l.h, z + 0.03]], 0.035, 0.04, t.joinery)
  }
  // Jambs and a heavy lintel with carved ends.
  for (const e of [-1, 1]) k.box('wood', h.x + e * (h.w / 2 + 0.08), h.y, 0.02, 0.17, h.h, 0.2, t.timber, { bevel: 0.03, flat: true })
  k.box('wood', h.x, h.y + h.h, 0.05, h.w + 0.62, 0.22, 0.28, t.timber, { bevel: 0.05, under: true, flat: true })
  k.box('metal', h.x, h.y + h.h + 0.05, 0.2, 0.3, 0.12, 0.03, t.metal, { bevel: 0.02, flat: true })
}

/** Stone steps from the ground up to a plinth `top` high, with side walls. Their foot is returned (z). */
export function steps(s: Site, x: number, z: number, w: number, top: number): number {
  const { k, t } = s
  const n = Math.max(2, Math.round(top / 0.19))
  const tread = 0.32
  if (k.far) k.box('stone', x, -0.4, z + (n * tread) / 4, w, top * 0.6 + 0.4, (n * tread) / 2, t.stone)
  else {
    for (let i = 0; i < n; i++) {
      const y = (top * (n - i)) / (n + 1)
      const y0 = i === n - 1 ? -0.4 : (top * (n - i - 1)) / (n + 1) - 0.02
      k.box('stone', x, y0, z + (i + 0.5) * tread - 0.02, w - 0.04, y - y0, tread + 0.06, mix(t.stone, 0xffffff, i % 2 ? 0.1 : 0), { bevel: 0.035 })
    }
    for (const e of [-1, 1]) {
      const cx = x + e * (w / 2 + 0.12)
      k.box('stone', cx, -0.4, z + (n * tread) / 2 - 0.08, 0.24, 0.4 + top * 0.55, n * tread, t.stoneDark, { bevel: 0.04 })
      k.box('stone', cx, -0.4, z + n * tread - 0.12, 0.36, 0.4 + top * 0.8, 0.36, t.stone, { bevel: 0.05 })
      k.lathe('stone', cx, top * 0.8, z + n * tread - 0.12, [[0.13, 0], [0.18, 0.05], [0.16, 0.18], [0.06, 0.28], [0, 0.3]], 8, t.stone)
    }
  }
  return z + n * tread
}

/** A paper lantern with a cap and tassel, hanging from (x, y, z). */
export function lantern(s: Site, x: number, y: number, z: number, size = 1): void {
  const { k, t } = s
  const a = 0.17 * size
  const h = 0.4 * size
  const foot = y - 0.12 - h
  k.lathe('glow', x, foot, z, [[a * 0.6, 0], [a, h * 0.28], [a, h * 0.7], [a * 0.6, h]], k.far ? 4 : 8, mix(t.cloth, 0xffffff, 0.72), LANTERN_CELL)
  if (k.level) return
  k.lathe('metal', x, foot + h, z, [[a * 0.75, 0], [a * 0.75, 0.03], [a * 0.2, 0.08], [0.012, 0.09], [0.012, 0.14]], 6, t.metal)
  k.lathe('metal', x, foot - 0.04, z, [[0, 0], [a * 0.7, 0.01], [a * 0.7, 0.05]], 6, t.metal)
  k.lathe('cloth', x, foot - 0.2 * size, z, [[0.035, 0], [0.02, 0.16 * size]], 4, t.cloth)
}

/** Two carved columns on stone feet, a lintel with the faction's mark and a cornice round a door `w` wide in the wall
 *  z = 0; each column carries a lantern. */
export function portal(s: Site, x: number, w: number, stone: boolean): void {
  const { k, t } = s
  if (k.far) return
  const slot = stone ? 'stone' : 'wood'
  const tint = stone ? mix(t.stone, 0xffffff, 0.12) : t.timber
  const out = w / 2 + 0.33
  const y = 2.78
  for (const e of [-1, 1]) {
    k.box('stone', x + e * out, 0, 0.2, 0.42, 0.34, 0.4, t.stoneDark, { bevel: 0.05 })
    if (k.level) k.box(slot, x + e * out, 0.34, 0.2, 0.25, y - 0.34, 0.25, tint, { flat: true })
    else {
      const top = y - 0.34
      k.lathe(slot, x + e * out, 0.34, 0.2, [[0.18, 0], [0.18, 0.05], [0.13, 0.12], [0.145, top * 0.3], [0.115, top - 0.36], [0.15, top - 0.32], [0.12, top - 0.26], [0.2, top - 0.08], [0.2, top]], 10, tint)
      for (const h of [0.62, 1.72]) k.lathe('metal', x + e * out, h, 0.2, [[0.14, 0], [0.165, 0.02], [0.165, 0.08], [0.14, 0.1]], 10, t.metal)
    }
    k.at(0, 0, 0.27, 0, () => bracketLantern(s, x + e * out, 2.36))
  }
  k.box(slot, x, y, 0.19, out * 2 + 0.5, 0.2, 0.42, tint, { bevel: 0.05, under: true, flat: true })
  k.box(slot, x, y + 0.2, 0.22, out * 2 + 0.72, 0.1, 0.52, mix(tint, 0xffffff, 0.12), { bevel: 0.04, under: true, flat: true })
  if (k.level) return
  k.box('stone', x, y - 0.12, 0.24, 0.42, 0.38, 0.42, t.stoneDark, { bevel: 0.05, under: true, flat: true })
  k.at(x, y + 0.07, 0.48, 0, () => k.plate('metal', emblemOutline(t.emblem, 0.13), 0, 0.05, t.metal))
}

/** A wall bracket with a lantern on it. */
export function bracketLantern(s: Site, x: number, y: number): void {
  const { k, t } = s
  if (!k.far) {
    k.box('metal', x, y - 0.12, 0.03, 0.09, 0.3, 0.04, mix(t.metal, 0, 0.3), { under: true, flat: true })
    k.bar('metal', [[x, y, 0.03], [x, y + 0.08, 0.2], [x, y + 0.06, 0.38], [x, y, 0.42]], 0.035, 0.035, mix(t.metal, 0, 0.3), { ends: true })
  }
  lantern(s, x, y, 0.42, 0.85)
}

export function emblemOutline(kind: Emblem, size: number): V2[] {
  const of: Readonly<Record<Emblem, V2[]>> = {
    // A stepped hill.
    peak: [[-1, -0.7], [1, -0.7], [1, -0.3], [0.62, -0.3], [0.62, 0.15], [0.28, 0.15], [0.28, 0.65], [0, 0.95], [-0.28, 0.65], [-0.28, 0.15], [-0.62, 0.15], [-0.62, -0.3], [-1, -0.3]],
    // One bent tongue of fire.
    tongue: [[-0.1, -0.9], [0.42, -0.75], [0.7, -0.3], [0.62, 0.15], [0.3, 0.45], [0.36, 0.95], [-0.08, 0.62], [-0.22, 0.2], [-0.42, 0.38], [-0.68, -0.1], [-0.56, -0.62]],
    // A weather vane's feather.
    vane: [[-1, -0.5], [-0.35, -0.3], [0.15, 0.05], [0.95, 0.75], [0.62, 0.02], [0.9, -0.02], [0.35, -0.42], [0.55, -0.6], [-0.2, -0.72]],
    // A wave about to break.
    crest: [[-1, -0.7], [1, -0.7], [0.62, -0.32], [0.44, 0.02], [0.5, 0.36], [0.76, 0.5], [0.98, 0.34], [0.86, 0.72], [0.4, 0.86], [-0.1, 0.64], [-0.42, 0.18], [-0.66, -0.24]],
  }
  return of[kind].map(([x, y]) => [x * size, y * size])
}

/** A painted board with the faction's mark, hung out from the wall on an iron arm. */
export function hangingSign(s: Site, x: number, y: number): void {
  const { k, t } = s
  k.at(x, y, 0, -Math.PI / 2, () => {
    // Now +x runs out of the wall.
    k.box('wood', 0.72, -0.86, 0, 0.8, 0.72, 0.07, t.joinery, { bevel: 0.02, under: true })
    if (k.level) return
    k.bar('metal', [[0, 0, 0], [1.2, 0, 0]], 0.05, 0.05, mix(t.metal, 0, 0.35), { ends: true })
    k.bar('metal', [[0, -0.5, 0], [0.18, -0.42, 0], [0.42, -0.14, 0], [0.5, 0, 0]], 0.035, 0.035, mix(t.metal, 0, 0.35))
    for (const e of [0.42, 1.02]) k.bar('metal', [[e, -0.15, 0], [e, 0, 0]], 0.02, 0.02, t.metal)
    for (const y0 of [-0.9, -0.17]) k.box('wood', 0.72, y0, 0, 0.88, 0.06, 0.11, t.timber, { bevel: 0.02, under: true })
    k.at(0.72, -0.5, 0, 0, () => k.plate('metal', emblemOutline(t.emblem, 0.25), 0, 0.12, t.metal))
  })
}

/** A tall banner on a cross-bar, top at y. */
export function banner(s: Site, x: number, y: number, w: number, h: number): void {
  const { k, t } = s
  k.bar('wood', [[x - w / 2 - 0.12, y, 0.2], [x + w / 2 + 0.12, y, 0.2]], 0.06, 0.06, t.timber, { ends: true })
  const hang = (u: number, v: number): V3 => {
    const cut = v > 0.999 ? (0.5 - Math.abs(u - 0.5)) * -0.5 * w : 0
    return [x + (u - 0.5) * w, y - v * h - cut, 0.2 + 0.05 * Math.sin(u * 5 + v * 4) * v]
  }
  k.sway = (q) => (y - q[1]) / h
  k.grid('cloth', k.far ? 1 : 6, k.far ? 1 : 6, hang, (_u, _v, p) => [p[0], p[1]], [0, 0, 1], t.cloth)
  if (k.far) {
    k.sway = null
    return
  }
  for (const e of [-1, 1]) k.bar('cloth', Array.from({ length: 5 }, (_, i): V3 => hang(0.5 + e * 0.44, (i / 4) * 0.97)), 0.05, 0.02, t.clothAlt)
  for (const e of [-1, 1]) k.bar('metal', [[x + e * w * 0.4, y, 0], [x + e * w * 0.4, y, 0.22]], 0.04, 0.04, t.metal)
  k.sway = (q) => (h * 0.36 - q[1]) / h
  k.at(x, y - h * 0.36, 0.25, 0, () => k.plate('cloth', emblemOutline(t.emblem, w * 0.3), 0, 0.02, t.clothAlt))
  k.sway = null
}

/** A striped awning `w` wide standing `out` from the wall, its top at y, with a scalloped edge. */
export function awning(s: Site, x: number, y: number, w: number, out: number, drop = 0.62): void {
  const { k, t } = s
  const n = k.far ? 1 : Math.max(4, Math.round(w / 0.42)) | 1
  const sw = w / n
  for (let i = 0; i < n; i++) {
    const x0 = x - w / 2 + i * sw
    const tint = i % 2 ? t.clothAlt : t.cloth
    k.grid('cloth', 1, k.far ? 1 : 4, (u, v) => [x0 + u * sw, y - drop * v - Math.sin(v * Math.PI) * 0.1, out * v], (u, v) => [u * sw, v * out], [0, 1, 0.4], tint)
    if (k.far) continue
    const lip = y - drop
    const edge: V3[] = [[x0, lip, out], [x0, lip - 0.16, out + 0.015], [x0 + sw * 0.25, lip - 0.25, out + 0.02], [x0 + sw * 0.75, lip - 0.25, out + 0.02], [x0 + sw, lip - 0.16, out + 0.015], [x0 + sw, lip, out]]
    k.sway = (q) => (lip - q[1]) * 1.6
    k.face('cloth', edge, [0, 0, 1], tint, 0.94)
    k.sway = null
  }
  if (k.level) return
  k.bar('wood', [[x - w / 2 - 0.05, y - drop + 0.01, out - 0.03], [x + w / 2 + 0.05, y - drop + 0.01, out - 0.03]], 0.06, 0.06, t.timber, { ends: true })
  for (const e of [-1, 1]) k.bar('wood', [[x + e * (w / 2 - 0.05), y - drop - 0.62, 0.04], [x + e * (w / 2 - 0.05), y - drop, out - 0.05]], 0.055, 0.055, t.timber)
}

/** A railing through points on a floor at y = 0 of the frame. */
export function railing(s: Site, pts: readonly V3[], high = 0.95): void {
  const { k, t } = s
  const up = (p: V3, y: number): V3 => [p[0], p[1] + y, p[2]]
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const len = Math.hypot(b[0] - a[0], b[2] - a[2])
    const go = (f: number, y: number): V3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + y, a[2] + (b[2] - a[2]) * f]
    k.bar('wood', [up(a, high), up(b, high)], 0.11, 0.08, t.joinery, { bevel: 0.025, ends: true })
    if (k.far) {
      k.face('wood', [up(a, 0.1), up(b, 0.1), up(b, high * 0.8), up(a, high * 0.8)], [0, 0, 1], t.joinery, 0.8)
      continue
    }
    k.bar('wood', [up(a, 0.12), up(b, 0.12)], 0.07, 0.07, t.joinery)
    const bays = Math.max(1, Math.round(len / 1.3))
    for (let j = i === 1 ? 0 : 1; j <= bays; j++) {
      const p = go(j / bays, 0)
      k.box('wood', p[0], p[1], p[2], 0.12, high + 0.14, 0.12, t.timber, { bevel: 0.025 })
      k.lathe('metal', p[0], p[1] + high + 0.14, p[2], [[0.07, 0], [0.075, 0.03], [0.05, 0.1], [0, 0.13]], 6, t.metal)
    }
    for (let j = 0; j < bays; j++) {
      const f0 = j / bays
      const f1 = (j + 1) / bays
      if (t.lattice === 'grid' || t.lattice === 'ladder') {
        const n = Math.max(3, Math.round(len / bays / 0.2))
        for (let q = 1; q < n; q++) k.bar('wood', [go(f0 + ((f1 - f0) * q) / n, 0.12), go(f0 + ((f1 - f0) * q) / n, high)], 0.045, 0.045, t.joinery)
      } else {
        // Crossed panels.
        k.bar('wood', [go(f0, 0.14), go(f1, high - 0.04)], 0.045, 0.05, t.joinery)
        k.bar('wood', [go(f0, high - 0.04), go(f1, 0.14)], 0.045, 0.05, t.joinery)
        k.bar('wood', [go((f0 + f1) / 2, 0.14), go((f0 + f1) / 2, high)], 0.045, 0.045, t.joinery)
        k.bar('wood', [go(f0, high * 0.56), go(f1, high * 0.56)], 0.04, 0.04, t.joinery)
      }
    }
  }
}

/** A balcony on brackets, its floor at y, `w` wide and `d` deep. */
export function balcony(s: Site, x: number, y: number, w: number, d: number): void {
  const { k, t } = s
  k.at(x, y, 0, 0, () => {
    k.box('wood', 0, -0.14, d / 2, w, 0.14, d, t.timber, { bevel: 0.03, under: true })
    const n = Math.max(2, Math.round(w / 1.4))
    if (!k.far) {
      const boards = Math.round(d / 0.22)
      for (let i = 0; i < boards; i++) k.box('wood', 0, -0.005, ((i + 0.5) / boards) * d, w - 0.06, 0.03, d / boards - 0.015, mix(t.timber, 0xffffff, i % 2 ? 0.14 : 0.05))
      for (let i = 0; i <= n; i++) {
        const bx = (i / n - 0.5) * (w - 0.24)
        k.box('wood', bx, -0.32, (d + 0.12) / 2, 0.14, 0.18, d + 0.12, t.timber, { bevel: 0.03, under: true })
        k.bar('wood', [[bx, -0.95, 0.04], [bx, -0.72, 0.18], [bx, -0.4, d * 0.42], [bx, -0.28, d * 0.72]], 0.11, 0.13, t.timber, { bevel: 0.02 })
      }
    }
    railing(s, [[-w / 2 + 0.08, 0, 0.04], [-w / 2 + 0.08, 0, d - 0.08], [w / 2 - 0.08, 0, d - 0.08], [w / 2 - 0.08, 0, 0.04]])
  })
}

/** A stone stack with a stepped cap and clay pots, from y up by h. The smoke's place comes back in the building's frame. */
export function chimney(s: Site, x: number, y: number, z: number, h: number, w = 0.85): V3 {
  const { k, t } = s
  k.box('stone', x, y, z, w, h, w * 0.8, t.stoneDark, { bevel: 0.04 })
  if (!k.far) {
    k.box('stone', x, y + h - 0.62, z, w + 0.12, 0.12, w * 0.8 + 0.12, t.stone, { bevel: 0.03, under: true })
    k.box('stone', x, y + h - 0.12, z, w + 0.18, 0.14, w * 0.8 + 0.18, t.stone, { bevel: 0.03, under: true })
  }
  k.box('stone', x, y + h, z, w + 0.32, 0.14, w * 0.8 + 0.32, t.stone, { bevel: 0.04, under: true })
  for (const e of [-1, 1]) k.lathe('stone', x + e * w * 0.25, y + h + 0.12, z, [[0.15, 0], [0.12, 0.08], [0.11, 0.36], [0.15, 0.42], [0.15, 0.48], [0.09, 0.48], [0.08, 0.2], [0, 0.2]], k.far ? 4 : 8, 0xa9694a)
  return k.toBuilding(x, y + h + 0.75, z)
}

export function crate(s: Site, x: number, y: number, z: number, size: number, yaw: number): void {
  const { k, t } = s
  k.at(x, y, z, yaw, () => {
    k.box('wood', 0, 0, 0, size, size, size, mix(t.timber, 0xe0c090, 0.5), { bevel: 0.015 })
    if (k.level) return
    for (const e of [-1, 1]) {
      for (const q of [0.04, size - 0.12]) k.box('wood', 0, q, e * (size / 2 + 0.012), size, 0.08, 0.03, mix(t.timber, 0xe0c090, 0.25))
      k.bar('wood', [[-size / 2 + 0.04, 0.1, e * (size / 2 + 0.012)], [size / 2 - 0.04, size - 0.1, e * (size / 2 + 0.012)]], 0.03, 0.08, mix(t.timber, 0xe0c090, 0.25))
      for (const q of [-1, 1]) k.box('wood', e * (size / 2 - 0.03), 0, q * (size / 2 - 0.03), 0.09, size + 0.015, 0.09, mix(t.timber, 0xe0c090, 0.15))
    }
  })
}

export function barrel(s: Site, x: number, y: number, z: number, size = 1): void {
  const { k, t } = s
  const at = (h: number): number => (0.27 + 0.07 * Math.sin((h / 0.86) * Math.PI)) * size
  const cut = [0, 0.22, 0.43, 0.64, 0.86]
  k.lathe('wood', x, y, z, [...cut.map((h): V2 => [at(h), h * size]), [at(0.86) - 0.03, 0.86 * size], [at(0.86) - 0.03, 0.82 * size], [0, 0.82 * size]], k.far ? 5 : 10, mix(t.timber, 0xc89a62, 0.4))
  if (!k.far) for (const h of [0.1, 0.3, 0.56, 0.76]) k.lathe('metal', x, y + (h - 0.03) * size, z, [[at(h) + 0.004, 0], [at(h) + 0.016, 0.005], [at(h) + 0.016, 0.055 * size], [at(h) + 0.004, 0.06 * size]], 10, mix(t.metal, 0x2a2622, 0.6))
}

export function sack(s: Site, x: number, y: number, z: number, size: number): void {
  s.k.lathe('cloth', x, y, z, [[size * 0.8, 0], [size, size * 0.35], [size * 0.82, size * 0.95], [size * 0.28, size * 1.35], [size * 0.42, size * 1.6]], 8, 0xb9a27a)
}

/** A round-topped urn or planter. */
export function urn(s: Site, x: number, y: number, z: number, size: number, tint: number): void {
  s.k.lathe('stone', x, y, z, [[size * 0.5, 0], [size * 0.55, size * 0.1], [size * 0.35, size * 0.2], [size * 0.95, size * 0.75], [size, size * 1.1], [size * 0.8, size * 1.35], [size * 0.92, size * 1.45], [size * 0.7, size * 1.45], [size * 0.66, size * 1.2], [0, size * 1.2]], 10, tint)
}

/** A clipped shrub in a pot. */
export function planter(s: Site, x: number, y: number, z: number, size: number): void {
  const { k, t, r } = s
  urn(s, x, y, z, size, t.stone)
  const q = size * between(r, 1.15, 1.35)
  k.bar('wood', [[x, y + size * 1.1, z], [x, y + size * 2.6, z]], 0.07, 0.07, 0x7a6248)
  leaves(s, x, y + size * 2.7, z, q, 70, 0x6a7f48)
  leaves(s, x, y + size * 2.7, z, q * 0.7, 24, 0x4c5f34)
}

export function bench(s: Site, x: number, y: number, z: number, w: number, yaw = 0): void {
  const { k, t } = s
  k.at(x, y, z, yaw, () => {
    k.box('wood', 0, 0.42, 0, w, 0.07, 0.36, mix(t.timber, 0xffffff, 0.15), { bevel: 0.02, under: true })
    for (const e of [-1, 1]) k.box('wood', e * (w / 2 - 0.2), 0, 0, 0.09, 0.42, 0.3, t.timber)
  })
}

export function table(s: Site, x: number, y: number, z: number): void {
  const { k, t } = s
  k.lathe('wood', x, y, z, [[0.26, 0], [0.2, 0.05], [0.07, 0.12], [0.07, 0.66], [0.2, 0.7], [0.52, 0.71], [0.54, 0.76], [0.5, 0.78], [0, 0.78]], k.far ? 5 : 12, mix(t.timber, 0xffffff, 0.12))
  if (k.level) return
  k.lathe('stone', x + 0.12, y + 0.78, z - 0.05, [[0.05, 0], [0.1, 0.05], [0.09, 0.13], [0.03, 0.17], [0, 0.18]], 8, t.cloth)
  for (const [a, b] of [[-0.2, 0.1], [-0.05, -0.25], [0.25, 0.25]]) k.lathe('stone', x + a, y + 0.78, z + b, [[0.025, 0], [0.045, 0.06], [0.035, 0.06], [0, 0.03]], 6, t.plaster)
}

/** A stone garden lantern with a lit head. */
export function stoneLantern(s: Site, x: number, y: number, z: number, size = 1): void {
  const { k, t } = s
  const q = size
  k.at(x, y, z, 0, () => {
    k.box('stone', 0, -0.2, 0, 0.62 * q, 0.2 + 0.16 * q, 0.62 * q, t.stoneDark, { bevel: 0.04 })
    k.lathe('stone', 0, 0.16 * q, 0, [[0.2 * q, 0], [0.13 * q, 0.1 * q], [0.11 * q, 0.75 * q], [0.24 * q, 0.92 * q], [0.27 * q, 1 * q], [0, 1 * q]], k.far ? 4 : 8, t.stone)
    k.lathe('glow', 0, 1.16 * q, 0, [[0.14 * q, 0], [0.14 * q, 0.28 * q]], 6, 0xffe2b0, LANTERN_CELL)
    if (!k.far) for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box('stone', a * 0.14 * q, 1.16 * q, b * 0.14 * q, 0.07 * q, 0.28 * q, 0.07 * q, t.stone)
    k.lathe('stone', 0, 1.42 * q, 0, [[0.3 * q, 0.02 * q], [0.4 * q, 0], [0.38 * q, 0.07 * q], [0.16 * q, 0.2 * q], [0.07 * q, 0.26 * q], [0.09 * q, 0.34 * q], [0, 0.44 * q]], k.far ? 4 : 8, t.stone)
  })
}

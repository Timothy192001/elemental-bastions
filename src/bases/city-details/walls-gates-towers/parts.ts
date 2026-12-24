// The smaller carved, forged and joined pieces every fortress module is dressed with.
import type { FactionId, Rng } from '../../core/index.ts'
import type { Brush, Kit, Piece, PieceId, V2, V3 } from './kit.ts'
import { EMBLEMS, type FortressTheme } from './themes.ts'
import type { DamageTier, FortressCollider, Walkway } from './types.ts'

/** What every builder needs to hand: where to draw, how, and where to note what is solid. */
export interface Site {
  kit: Kit
  faction: FactionId
  theme: FortressTheme
  rnd: Rng
  tier: DamageTier
  colliders: FortressCollider[]
  walkways: Walkway[]
}

export const STONE: Brush = { slot: 'masonry' }
export const CUT: Brush = { slot: 'dressed' }
export const CAP: Brush = { slot: 'cap' }
export const IRON: Brush = { slot: 'iron' }
const VOID: Brush = { slot: 'dressed', color: 0x14100e }
export const WOOD = (grain: 'x' | 'y' | 'z', color = 0xffffff): Brush => ({ slot: 'timber', grain, color })

/** A grey between dark and light, for tinting repeated pieces apart. */
export function grey(rnd: Rng, low: number, high: number): number {
  const v = Math.round((low + (high - low) * rnd()) * 255)
  return (v << 16) | (v << 8) | v
}

function shaded(hex: number, k: number): number {
  const c = (at: number): number => Math.max(0, Math.min(255, Math.round(((hex >> at) & 255) * k))) << at
  return c(16) | c(8) | c(0)
}

export function solidBox(site: Site, id: string, kind: FortressCollider['kind'], x: V2, y: V2, z: V2, solid = true): FortressCollider {
  const c: FortressCollider = { id, kind, min: { x: x[0], y: y[0], z: z[0] }, max: { x: x[1], y: y[1], z: z[1] }, solid }
  site.colliders.push(c)
  return c
}

// ---------- merlons ----------

export const MERLON = { width: 1.24, height: 1, depth: 0.5 } as const

/** A merlon's crown from left to right, in the unit merlon. */
function crown(kind: FortressTheme['merlon']): V2[] {
  switch (kind) {
    case 'stepped':
      return [[-0.62, 0.68], [-0.38, 0.68], [-0.38, 0.94], [0.38, 0.94], [0.38, 0.68], [0.62, 0.68]]
    case 'horned':
      return [[-0.62, 1.12], [-0.42, 0.82], [-0.16, 0.7], [0.16, 0.7], [0.42, 0.82], [0.62, 1.12]]
    case 'peaked':
      return [[-0.58, 0.66], [-0.3, 0.74], [0, 1.08], [0.3, 0.74], [0.58, 0.66]]
    case 'rounded':
      return Array.from({ length: 9 }, (_, i) => {
        const a = Math.PI * (1 - i / 8)
        return [Math.cos(a) * 0.6, 0.52 + Math.sin(a) * 0.42] as const
      })
  }
}

function merlonBody(kit: Kit, theme: FortressTheme, loophole: boolean): void {
  const top = crown(theme.merlon)
  const foot = theme.merlon === 'horned' ? 0.54 : Math.abs(top[0][0])
  const outline: V2[] = [[-foot, -0.05], [foot, -0.05], ...[...top].reverse()]
  const slit: V2[] = [[-0.055, 0.1], [0.055, 0.1], [0.055, 0.56], [-0.055, 0.56]]
  // the splay of the embrasure is the hole's own wide chamfer
  if (kit.lite && loophole) kit.face({ ...STONE, color: 0x14100e }, slit.map(([x, y]) => [x, y, MERLON.depth / 2 + 0.008] as const), [0, 0, 1])
  kit.slab(STONE, outline, -MERLON.depth / 2, MERLON.depth / 2, loophole ? 0.05 : 0.035, loophole && !kit.lite ? [slit] : [])
}

function merlonCap(kit: Kit, theme: FortressTheme): void {
  const top = crown(theme.merlon)
  const lift = theme.merlon === 'stepped' ? 0.1 : 0.12
  const wide = (p: V2): number => p[0] * 1.07
  const outline: V2[] = [...top.map((p) => [wide(p), p[1] - 0.012] as const), ...[...top].reverse().map((p) => [wide(p), p[1] + lift] as const)]
  kit.slab(CAP, outline, -MERLON.depth / 2 - 0.06, MERLON.depth / 2 + 0.06, 0)
  if (theme.merlon === 'peaked') kit.bar(CAP, [[0, 1.12, 0], [0, 1.24, 0], [0, 1.52, 0]], [0.05, 0.085, 0.004], 5)
}

/** The signal fire: three crossed sheets of painted flame, a metre high at the root of its scale. */
function drawFlame(kit: Kit): void {
  for (let s = 0; s < 3; s++) {
    const w = 0.92 - s * 0.1
    const h = 1.95 - s * 0.22
    const [l, r] = s % 2 ? [1, 0] : [0, 1]
    kit.at(0, 0, 0, (s * Math.PI) / 3, () =>
      kit.face({ slot: 'flame' }, [[-w, -0.05, 0], [w, -0.05, 0], [w, h, 0], [-w, h, 0]], [0, 0, 1], [[l, 0], [r, 0], [r, 1], [l, 1]]),
    )
  }
}

export function pieceBook(theme: FortressTheme): Record<PieceId, Piece> {
  return {
    merlon: { slot: 'masonry', draw: (kit) => merlonBody(kit, theme, false) },
    loophole: { slot: 'masonry', draw: (kit) => merlonBody(kit, theme, true) },
    'merlon-cap': { slot: 'cap', draw: (kit) => merlonCap(kit, theme) },
    // one metre each way, from its middle; scaled to size
    block: { slot: 'dressed', draw: (kit) => kit.block(CUT, 0, -0.5, 0, 1, 1, 1, 0.09) },
    // the same, but bedded in a wall: nothing drawn at its back (-z)
    quoin: { slot: 'dressed', draw: (kit) => kit.slab(CUT, [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], -0.5, 0.5, 0.09, [], false) },
    // sticks out along +z from the wall face at z = 0, its top at y = 0
    corbel: {
      slot: 'dressed',
      draw: (kit) =>
        kit.sweep(CUT, [[-0.05, -0.62], [0.08, -0.58], [0.17, -0.36], [0.31, -0.24], [0.34, 0], [-0.05, 0]], -0.14, 0.14, 9),
    },
    stud: { slot: 'iron', draw: (kit) => kit.drum(IRON, [[0.05, 0], [0.034, 0.026], [0, 0.034]], 6) },
    flame: { slot: 'flame', draw: drawFlame },
  }
}

/** One merlon with its cap, or what a siege left of it. Turned by `yaw` so its depth runs along the wall's normal. */
export function merlon(site: Site, x: number, y: number, z: number, yaw: number, wide: number, loophole: boolean): void {
  const { kit, rnd, tier } = site
  const roll = rnd()
  const tint = grey(rnd, 0.84, 1)
  if (tier === 'scuffed' && roll < 0.12) return
  if (tier === 'scuffed' && roll < 0.36) {
    kit.piece('merlon', x, y, z, yaw, [wide * (0.6 + rnd() * 0.3), 0.3 + rnd() * 0.35, 0.96], grey(rnd, 0.6, 0.85), 0, (rnd() - 0.5) * 0.12)
    return
  }
  kit.piece(loophole ? 'loophole' : 'merlon', x, y, z, yaw, [wide, 1, 1], tint)
  kit.piece('merlon-cap', x, y, z, yaw, [wide, 1, 1], tint)
  if (tier === 'fortified') {
    kit.at(x, y, z, yaw, () => {
      const top = site.theme.merlon === 'horned' ? 0.78 : 1
      kit.bar(IRON, [[0, top, 0], [0, top + 0.2, 0], [0, top + 0.85, 0]], [0.035, 0.05, 0.004], 4)
      if (loophole) return
      kit.block(IRON, 0, 0.3, MERLON.depth / 2 - 0.02, 1.02 * wide, 0.1, 0.05, 0.012)
    })
  }
}

// ---------- openings ----------

/** An arrow loop in the face at z = 0: cut-stone surround, splayed throat, dark within. `y` is its sill. */
export function arrowLoop(kit: Kit, cross: boolean): void {
  const h = 1.5
  kit.face(VOID, [[-0.1, 0.12, 0.012], [0.1, 0.12, 0.012], [0.1, h - 0.12, 0.012], [-0.1, h - 0.12, 0.012]], [0, 0, 1])
  const stone = (x: number, y: number, w: number, tall: number, out: number, bevel: number): void =>
    kit.slab(CUT, [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + tall], [x - w / 2, y + tall]], -0.03, out, bevel, [], false)
  // wide chamfers on the jambs make the throat splay
  for (const s of [-1, 1]) {
    stone(s * 0.2, 0, 0.22, h, 0.095, 0.045)
    if (!kit.lite) stone(s * 0.36, h * 0.32, 0.16, h * 0.34, 0.07, 0.03)
  }
  stone(0, -0.1, 0.66, 0.14, 0.15, 0.04)
  stone(0, h - 0.04, 0.6, 0.18, 0.15, 0.04)
  if (cross) kit.block(VOID, 0, h * 0.46, 0.045, 0.44, 0.09, 0.12, 0)
}

/** A plank door set in an arched stone surround, in the face at z = 0. */
export function smallDoor(kit: Kit, w: number, h: number): void {
  const half = w / 2
  const arch = (r: number, top: number): V2[] =>
    Array.from({ length: 9 }, (_, i) => {
      const a = (Math.PI * i) / 8
      return [Math.cos(a) * r, top + Math.sin(a) * r * 0.8] as const
    })
  const spring = h - half * 0.8
  const outer = half + 0.24
  kit.slab(CUT, [[half, -0.05], [outer, -0.05], ...arch(outer, spring), [-outer, -0.05], [-half, -0.05], ...arch(half, spring).reverse()], -0.02, 0.16, 0.035, [], false)
  const n = Math.max(3, Math.round(w / 0.2))
  for (let i = 0; i < n; i++) {
    const x = -half + ((i + 0.5) * w) / n
    const top = spring + Math.sqrt(Math.max(0, half * half - x * x)) * 0.8
    kit.block(WOOD('y', i % 2 ? 0xffffff : 0xdcd6d0), x, -0.03, 0.03, w / n - 0.012, top, 0.07, 0.014)
  }
  for (const y of [h * 0.22, h * 0.62]) {
    kit.block(IRON, 0, y, 0.075, w * 0.92, 0.075, 0.03, 0.01)
    for (const x of [-0.35, 0, 0.35]) kit.piece('stud', x * w, y + 0.038, 0.088, 0, [0.9, 0.9, 0.9], 0xffffff, Math.PI / 2)
  }
  kit.bar(IRON, [[half * 0.6, h * 0.46, 0.08], [half * 0.6, h * 0.4, 0.13], [half * 0.6, h * 0.34, 0.08]], 0.018, 4)
}

// ---------- signs, light and cloth ----------

/** The faction's sign carved proud of the face at z = 0, `size` from its middle to its edge. Its points are too fine to chamfer. */
export function emblem(kit: Kit, faction: FactionId, brush: Brush, size: number, depth: number): void {
  for (const outline of EMBLEMS[faction]) kit.slab(brush, outline.map(([x, y]) => [x * size, y * size] as const), -0.01, depth, 0, [], false)
}

/** A wall lantern on an iron arm, hung from the face at z = 0. */
export function lantern(kit: Kit): void {
  kit.block(IRON, 0, -0.16, 0.02, 0.12, 0.42, 0.05, 0.015)
  kit.bar(IRON, [[0, 0.12, 0.03], [0, 0.24, 0.2], [0, 0.2, 0.42]], 0.02, 4)
  kit.at(0, -0.3, 0.42, 0, () => {
    kit.drum({ slot: 'glow' }, [[0.08, 0.02], [0.115, 0.1], [0.115, 0.26], [0.08, 0.34]], 6)
    kit.drum(IRON, [[0, 0], [0.15, 0], [0.15, 0.035], [0, 0.035]], 6)
    kit.drum(IRON, [[0, 0.33], [0.19, 0.33], [0.17, 0.37], [0.05, 0.47], [0, 0.5]], 6)
    for (let i = 0; i < 6; i += 2) {
      const a = ((i + 0.5) / 6) * Math.PI * 2
      kit.bar(IRON, [[Math.sin(a) * 0.14, 0.02, Math.cos(a) * 0.14], [Math.sin(a) * 0.14, 0.34, Math.cos(a) * 0.14]], 0.011, 3)
    }
  })
}

/** A great iron fire bowl on a claw-footed stand, about 1.3 m to its rim at `size` 1. */
export function brazier(kit: Kit, size: number): void {
  const s = (v: number): number => v * size
  kit.drum(CUT, [[s(0.62), -0.04], [s(0.62), s(0.12)], [s(0.5), s(0.2)], [0, s(0.2)]], 8)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4 + 0.125) * Math.PI * 2
    const on = (r: number, y: number): V3 => [Math.sin(a) * s(r), s(y), Math.cos(a) * s(r)]
    kit.bar(IRON, [on(0.44, 0.2), on(0.24, 0.42), on(0.2, 0.62), on(0.4, 0.9)], [s(0.05), s(0.04), s(0.04), s(0.05)], 5)
    kit.bar(IRON, [on(0.74, 1.24), on(0.86, 1.36), on(0.84, 1.56)], [s(0.05), s(0.045), s(0.006)], 4)
  }
  kit.drum(IRON, [[0, s(0.66)], [s(0.3), s(0.7)], [s(0.58), s(0.92)], [s(0.74), s(1.2)], [s(0.8), s(1.22)], [s(0.8), s(1.32)], [s(0.72), s(1.32)], [s(0.66), s(1.16)]], 12, 9)
  kit.drum({ slot: 'glow' }, [[s(0.68), s(1.18)], [s(0.4), s(1.27)], [0, s(1.33)]], 10)
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4
    kit.at(Math.sin(a) * s(0.26), s(1.24), Math.cos(a) * s(0.26), a, () => kit.block(WOOD('x', 0x4a3a34), 0, 0, 0, s(0.6), s(0.12), s(0.12), 0.02), 0, 0.25)
  }
  kit.piece('flame', 0, s(1.22), 0, 0.4, [s(1.05), s(1.05), s(1.05)])
}

/** A long banner hung from a pole across the face at z = 0; `y` = 0 is the pole. Its folds are cut into the cloth. */
export function banner(site: Site, w: number, h: number): void {
  const { kit, theme, faction, rnd } = site
  const phase = rnd() * 6
  const wave = (x: number, y: number): number => 0.2 + 0.035 * Math.sin(x * 7 + phase + y * 0.8) * Math.min(1, y) + 0.05 * Math.sin(y * 1.9 + phase) * (y / h)
  const nx = 6
  const ny = Math.max(4, Math.round(h * 2))
  const torn = site.tier === 'scuffed'
  const hem = Array.from({ length: nx + 1 }, (_, i) => h * (torn ? 0.68 + rnd() * 0.25 : 0.86 + 0.14 * (1 - Math.abs((i / nx) * 2 - 1))))
  const on = (i: number, j: number): V3 => {
    const y = (hem[i] * j) / ny
    const x = ((i / nx) * 2 - 1) * (w / 2) * (1 - 0.04 * (j / ny))
    return [x, -y, wave(x, y)]
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const trim = i === 0 || i === nx - 1 || j === ny - 1
      // folds catch the light on one side
      const fold = (on(i + 1, j)[2] - on(i, j)[2]) / (w / nx)
      const color = shaded(trim ? theme.clothTrim : theme.cloth, 0.86 - fold * 0.9 - 0.1 * (j / ny))
      kit.face({ slot: 'cloth', color }, [on(i, j), on(i + 1, j), on(i + 1, j + 1), on(i, j + 1)], [0, 0, 1])
    }
  }
  kit.at(0, -h * 0.4, 0.27, 0, () => emblem(kit, faction, { slot: 'cloth', color: theme.clothTrim }, w * 0.27, 0.012))
  kit.bar(WOOD('x'), [[-w / 2 - 0.16, 0.02, 0.2], [w / 2 + 0.16, 0.02, 0.2]], 0.045, 6)
  for (const s of [-1, 1]) {
    kit.bar(IRON, [[s * w * 0.4, 0.02, -0.02], [s * w * 0.4, 0.02, 0.2]], 0.025, 4)
    kit.bar(CAP, [[s * (w / 2 + 0.14), 0.02, 0.2], [s * (w / 2 + 0.22), 0.02, 0.2], [s * (w / 2 + 0.36), 0.02, 0.2]], [0.05, 0.08, 0.004], 6)
  }
}

// ---------- roofs ----------

/** Half a roof seen from the side, eaves to tip: (radius, height) for a roof `r` wide at the eaves. */
function roofLine(theme: FortressTheme, r: number): V2[] {
  switch (theme.roofShape) {
    case 'tiered':
      return Array.from({ length: 6 }, (_, i) => [r * (1 - (i / 5) * 0.97), r * 0.95 * Math.pow(i / 5, 1.25)] as const)
    case 'swept':
      return Array.from({ length: 8 }, (_, i) => [r * Math.pow(1 - i / 7, 1.55) + 0.05, r * 1.75 * (i / 7)] as const)
    case 'cone':
      return Array.from({ length: 6 }, (_, i) => [r * (1 - (i / 5) * 0.975) * (i === 1 ? 0.95 : 1), r * 1.7 * (i / 5)] as const)
    case 'spire':
      return Array.from({ length: 10 }, (_, i) => {
        const t = i / 9
        return [r * (Math.pow(1 - t, 1.2) * (1 + 0.3 * Math.sin(Math.PI * Math.min(1, t * 1.8)))) + 0.04, r * 1.95 * t] as const
      })
  }
}

/** A tiled roof standing on `y`, `r` from its middle to its eaves. Returns the height of its tip. */
export function towerRoof(site: Site, y: number, r: number, sides: number): number {
  const { kit, theme } = site
  const draw = (at: number, wide: number, line: readonly V2[]): void => {
    kit.drum(WOOD('y', 0x9a8c80), [[wide * 0.5, at + 0.02], [wide - 0.05, at - 0.1]], sides, 9)
    kit.drum(CUT, [[wide - 0.06, at - 0.1], [wide + 0.03, at - 0.09], [wide + 0.04, at + 0.05]], sides, 9)
    kit.drum({ slot: 'roof' }, line.map((p) => [p[0], p[1] + at + 0.05] as const), sides, 9)
    if (sides > 8) return
    // hips: a ridge of capping tiles down every corner, turned up at the eaves on swept roofs
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) / sides) * Math.PI * 2
      const g = 1 / Math.cos(Math.PI / sides)
      const hip = line.map(([q, h]) => [Math.sin(a) * q * g, h + at + 0.08, Math.cos(a) * q * g] as V3)
      const thick = hip.map((_, k) => 0.085 - (k / hip.length) * 0.035)
      if (theme.roofShape === 'swept') {
        const e = wide * g
        hip.unshift([Math.sin(a) * (e + 0.42), at + 0.5, Math.cos(a) * (e + 0.42)], [Math.sin(a) * (e + 0.24), at + 0.2, Math.cos(a) * (e + 0.24)])
        thick.unshift(0.012, 0.07)
      }
      kit.bar(CAP, hip, thick, 5)
    }
  }
  const line = roofLine(theme, r)
  let base = y
  let top = line
  if (theme.roofShape === 'tiered') {
    // a broad skirt, a short lantern drum with vents, and a second roof over it
    const skirt: V2[] = [[r, 0], [r * 0.82, r * 0.13], [r * 0.6, r * 0.36], [r * 0.5, r * 0.52]]
    draw(y, r, skirt)
    const lift = y + r * 0.5
    kit.drum(WOOD('y'), [[r * 0.46, lift], [r * 0.46, lift + 0.75]], sides, 9)
    base = lift + 0.7
    top = roofLine(theme, r * 0.72)
    draw(base, r * 0.72, top)
  } else {
    draw(y, r, line)
  }
  const tip = base + top[top.length - 1][1] + 0.05
  kit.drum(CAP, [[0.2, tip - 0.22], [0.22, tip - 0.08], [0.1, tip + 0.02], [0.17, tip + 0.16], [0.1, tip + 0.3], [0.03, tip + 0.4], [0.02, tip + 1.5], [0, tip + 1.6]], 8, 9)
  if (theme.roofShape === 'spire' || theme.roofShape === 'swept') return tip + 1.6
  // a pennant streaming from the finial
  const flag = (t: number, side: number): V3 => [0.03 + t * 1.5, tip + 1.25 + side * 0.26 * (1 - t) - 0.12 * t * t, Math.sin(t * 5) * 0.12 * t]
  for (let i = 0; i < 6; i++) {
    const color = i % 3 === 2 ? theme.clothTrim : theme.cloth
    kit.face({ slot: 'cloth', color }, [flag(i / 6, -1), flag((i + 1) / 6, -1), flag((i + 1) / 6, 1), flag(i / 6, 1)], [0, 0, 1])
  }
  return tip + 1.6
}

// ---------- what a siege leaves ----------

/** Broken stones lying about the foot of a wall, between x0 and x1, out from z. */
export function rubble(site: Site, x0: number, x1: number, z: number, n: number): void {
  const { kit, rnd } = site
  for (let i = 0; i < n; i++) {
    const s = 0.16 + rnd() * rnd() * 0.5
    const out = rnd() * rnd() * 1.5
    kit.piece('block', x0 + (x1 - x0) * rnd(), s * 0.24, z + 0.15 + out, rnd() * 6.3, [s * 1.3, s * 0.8, s], grey(rnd, 0.55, 0.85), rnd() * 0.6 - 0.3, rnd() * 0.6 - 0.3)
  }
}

/** A crack running up the face at z = 0, a hair proud of it. */
export function crack(site: Site, height: number): void {
  const { kit, rnd } = site
  let x = 0
  let y = 0
  let w = 0.05
  while (y < height) {
    const nx = x + (rnd() - 0.5) * 0.55
    const ny = y + 0.2 + rnd() * 0.35
    const nw = 0.012 + 0.045 * rnd() * (1 - y / height)
    kit.face(VOID, [[x - w, y, 0.012], [x + w, y, 0.012], [nx + nw, ny, 0.012], [nx - nw, ny, 0.012]], [0, 0, 1])
    x = nx
    y = ny
    w = nw
  }
}

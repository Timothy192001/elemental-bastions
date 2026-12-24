// Roofs: hollow slopes with turned-up corners, rafters under the eaves, rolled hips, stacked ridges and end ornaments.
import type { BuildingTheme } from './themes.ts'
import type { V2, V3 } from './mesh-kit.ts'
import { emblemOutline, mix, wallPanel, windowIn, type Hole, type Site } from './fittings.ts'

export type RoofKind = 'hip' | 'gable' | 'hall' | 'spire'

/** How far the tiles lie above the rafters' tops. */
const THICK = 0.15

interface Slopes {
  /** Half sizes at the eave and at the top; the run in is the same on every side. */
  ox: number
  oz: number
  ix: number
  iz: number
  y: number
  h: number
}

const rise = (t: BuildingTheme, f: number): number => Math.pow(Math.max(0, f), 1 + t.sag)

type Side = 0 | 1 | 2 | 3 // front, right, back, left

/** A point of the roof: `u` -1..1 along the side, `f` 0 at the eave to 1 at the top. */
function onSlope(t: BuildingTheme, s: Slopes, side: Side, u: number, f: number, lift = 1): V3 {
  const hx = s.ox + (s.ix - s.ox) * f
  const hz = s.oz + (s.iz - s.oz) * f
  const corner = Math.pow(Math.abs(u), 5) * (1 - f) * (1 - f) * lift
  const y = s.y + s.h * rise(t, f) + t.lift * corner
  const push = t.lift * 0.3 * corner
  const along = side % 2 ? hz : hx
  const a = u * along + Math.sign(u) * push
  const b = (side % 2 ? hx : hz) + push
  return side === 0 ? [a, y, b] : side === 1 ? [b, y, -a] : side === 2 ? [-a, y, -b] : [-b, y, a]
}

const OUT: readonly V3[] = [[0, 1, 0.6], [0.6, 1, 0], [0, 1, -0.6], [-0.6, 1, 0]]

function drop(p: V3, d: number): V3 {
  return [p[0], p[1] - d, p[2]]
}

/** Tiles, eave boards, soffit and rafters for the given sides. `wall`: half sizes of the walls underneath. */
function slopes(s: Site, r: Slopes, sides: readonly Side[], wall: V2): void {
  const { k, t } = s
  const run = r.oz - r.iz
  const slope = Math.hypot(run, r.h)
  for (const side of sides) {
    const eave = side % 2 ? r.oz : r.ox
    const nu = k.far ? 4 : k.level ? 8 : 12
    k.grid('roof', nu, k.far ? 2 : k.level ? 3 : 5, (u, f) => onSlope(t, r, side, u * 2 - 1, f), (_u, f, p) => [side % 2 ? p[2] : p[0], f * slope], OUT[side], t.roof, (u, f) => 0.86 + 0.14 * f + 0.05 * Math.sin(u * 9))
    const inTo = Math.min(1, (r.oz - wall[1]) / run + 0.02)
    // A gable's roof stands out past its end walls, so there it is boarded all the way up.
    const boarded = sides.length === 4 ? inTo : 1
    k.grid('wood', nu, boarded < 1 ? 1 : 4, (u, f) => drop(onSlope(t, r, side, u * 2 - 1, f * boarded), THICK), (_u, f, p) => [side % 2 ? p[2] : p[0], f], [OUT[side][0], -1, OUT[side][2]], mix(t.timber, 0, 0.25), (_u, f) => 0.8 - 0.35 * f)
    k.grid('wood', nu, 1, (u, f) => drop(onSlope(t, r, side, u * 2 - 1, 0), f * THICK), (_u, f, p) => [side % 2 ? p[2] : p[0], f * THICK], [OUT[side][0], 0, OUT[side][2]], t.timber)
    if (k.level) continue
    // Round end-tiles along the eave.
    const caps = Math.round((eave * 2) / 0.325)
    for (let i = 0; i < caps; i++) {
      const u = ((i + 0.5) / caps) * 2 - 1
      const p = onSlope(t, r, side, u, 0)
      k.at(p[0], p[1] - 0.03, p[2], (side * Math.PI) / 2, () => {
        const ring = Array.from({ length: 6 }, (_, q): V3 => [Math.sin((q * Math.PI) / 3) * 0.095, Math.cos((q * Math.PI) / 3) * 0.095, 0.035])
        k.face('plaster', ring, [0, 0, 1], mix(t.ridge, 0, 0.12))
      })
    }
    // Rafters, square to the wall, and one along each corner.
    const half = side % 2 ? wall[1] : wall[0]
    const n = Math.max(3, Math.round((half * 2) / 0.62))
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 2 - 1
      const foot = drop(onSlope(t, r, side, (a * half * 0.97) / (eave + ((side % 2 ? r.iz : r.ix) - eave) * inTo), inTo), THICK + 0.07)
      const tip = drop(onSlope(t, r, side, (a * half * 0.97) / eave, 0.05), THICK + 0.06)
      k.bar('wood', [foot, tip], 0.09, 0.13, t.timber, { ends: true })
    }
    if (sides.length === 4) {
      const line = [inTo, inTo / 2, 0.04].map((f) => drop(onSlope(t, r, side, 1, f), THICK + 0.08))
      k.bar('wood', line, 0.13, 0.17, t.timber, { ends: true, bevel: 0.02 })
    }
  }
  if (sides.length < 4) return
  for (const side of sides) {
    // Rolled tiles down each hip, ending in a turned-up horn.
    const line = (k.far ? [1, 0.4, 0] : [1, 0.8, 0.6, 0.4, 0.2, 0.08, 0]).map((f) => {
      const p = onSlope(t, r, side, 1, f)
      return [p[0], p[1] + 0.05, p[2]] as V3
    })
    if (!k.far) {
      const end = line[line.length - 1]
      const from = line[line.length - 2]
      line.push([end[0] + (end[0] - from[0]) * 0.5, end[1] + 0.1 + t.lift * 0.3, end[2] + (end[2] - from[2]) * 0.5])
    }
    k.bar('roof', line, 0.24, 0.2, t.ridge, { bevel: 0.07, ends: true })
  }
}

/** The ornament on a ridge's end, looking along +x. */
function ridgeEnd(s: Site, size: number): void {
  const { k, t } = s
  k.box('roof', 0, -0.1, 0, 0.36 * size, 0.42 * size, 0.42 * size, t.ridge, { bevel: 0.06, under: true })
  if (k.far) return
  k.at(0, 0.62 * size, 0, 0, () => {
    k.plate('roof', emblemOutline(t.emblem, 0.44 * size), 0, 0.17 * size, t.ridge)
    k.plate('metal', emblemOutline(t.emblem, 0.27 * size), 0, 0.22 * size, t.metal)
  })
  k.at(0.19 * size, 0.1, 0, Math.PI / 2, () => k.lathe('metal', 0, -0.1 * size, 0, [[0, 0], [0.09 * size, 0.04 * size], [0.09 * size, 0.14 * size], [0, 0.18 * size]], 8, t.metal))
}

/** A stacked ridge from -x to x at height y. */
function ridge(s: Site, half: number, y: number): void {
  const { k, t } = s
  const sweep = (h: number): V3[] => (k.far ? [-1, 1] : [-1, -0.8, -0.5, 0, 0.5, 0.8, 1]).map((u) => [u * half, y + h + t.lift * 0.5 * Math.pow(Math.abs(u), 4), 0])
  k.bar('roof', sweep(0.06), 0.42, 0.22, t.ridge, { bevel: 0.05, ends: true })
  if (!k.far) {
    k.bar('roof', sweep(0.23), 0.26, 0.16, mix(t.ridge, 0xffffff, 0.14), { ends: true })
    k.bar('roof', sweep(0.36), 0.34, 0.13, t.ridge, { bevel: 0.05, ends: true })
  }
  for (const e of [-1, 1]) k.at(e * half, y + 0.36 + t.lift * 0.5, 0, e > 0 ? 0 : Math.PI, () => ridgeEnd(s, 1))
}

/** What stands on a pointed roof. */
export function finial(s: Site, x: number, y: number, z: number, size = 1): void {
  const { k, t } = s
  const q = size
  k.lathe('roof', x, y - 0.12 * q, z, [[0.42 * q, 0], [0.38 * q, 0.16 * q], [0.2 * q, 0.26 * q], [0.24 * q, 0.36 * q], [0, 0.4 * q]], k.far ? 4 : 10, t.ridge)
  k.lathe('metal', x, y + 0.24 * q, z, [[0.1 * q, 0], [0.19 * q, 0.14 * q], [0.2 * q, 0.24 * q], [0.07 * q, 0.38 * q], [0.13 * q, 0.48 * q], [0.05 * q, 0.6 * q], [0.03 * q, 0.9 * q], [0, 1.15 * q]], k.far ? 4 : 10, t.metal)
  if (!k.far) k.at(x, y + 1.25 * q, z, 0, () => k.plate('metal', emblemOutline(t.emblem, 0.24 * q), 0, 0.05, t.metal))
}

/** The gable's wall, under a roof `half` deep at the wall with its foot at y. Facing +x. */
function gableEnd(s: Site, x: number, r: Slopes, half: number, foot: number): void {
  const { k, t } = s
  const run = r.oz - r.iz
  const under = (z: number): number => r.y + r.h * rise(t, (r.oz - Math.abs(z)) / run) - THICK
  const n = k.far ? 2 : 6
  for (let i = -n; i < n; i++) {
    const a = (i / n) * half
    const b = ((i + 1) / n) * half
    k.face('plaster', [[x, foot, a], [x, foot, b], [x, under(b), b], [x, under(a), a]], [1, 0, 0], t.plaster, 0.85)
  }
  if (k.far) return
  const top = under(0)
  const h = top - foot
  k.at(x, foot, 0, Math.PI / 2, () => {
    k.box('wood', 0, 0, 0.05, half * 2, 0.22, 0.2, t.timber, { bevel: 0.03, under: true })
    k.bar('wood', [[0, 0.1, 0.05], [0, h, 0.05]], 0.18, 0.14, t.timber, { bevel: 0.03 })
    if (h > 1.3) {
      const y = h * 0.5
      const w = half * 0.46
      k.bar('wood', [[-w, y, 0.05], [w, y, 0.05]], 0.12, 0.16, t.timber, { bevel: 0.03 })
      for (const e of [-1, 1]) {
        k.bar('wood', [[e * half * 0.55, 0.2, 0.04], [e * 0.08, y, 0.04]], 0.1, 0.13, t.timber)
        k.bar('wood', [[e * half * 0.42, 0.15, 0.04], [e * half * 0.42, h * 0.52, 0.04]], 0.1, 0.13, t.timber)
      }
    }
    k.at(0, h * 0.62, 0.17, 0, () => k.plate('metal', emblemOutline(t.emblem, Math.min(0.42, h * 0.18)), 0, 0.06, t.metal))
  })
}

/** Boards up the edge of a gable that stands out to x. Facing +x. */
function bargeBoards(s: Site, r: Slopes, x: number, wall: number): void {
  const { k, t } = s
  for (const e of [-1, 1]) {
    const line = (k.far ? [0, 1] : [0, 0.12, 0.3, 0.5, 0.75, 1]).map((f): V3 => {
      const p = onSlope(t, r, 0, 1, f)
      return [x, p[1] - 0.12, e * p[2]]
    })
    k.bar('wood', line, 0.09, 0.34, t.timber, { ends: true, bevel: 0.02 })
    if (!k.far) k.bar('roof', line.map((p): V3 => [p[0] - 0.02, p[1] + 0.2, p[2]]), 0.22, 0.14, t.ridge, { bevel: 0.05, ends: true })
  }
  // Purlins, carrying the overhang.
  if (!k.level) {
    for (const f of [0.3, 0.62]) {
      const p = onSlope(t, r, 0, 0, f)
      for (const e of [-1, 1]) k.bar('wood', [[wall - 0.05, p[1] - 0.29, e * p[2]], [x - 0.03, p[1] - 0.29, e * p[2]]], 0.16, 0.2, t.timber, { bevel: 0.03 })
    }
  }
  if (!k.far) {
    const p = onSlope(t, r, 0, 0, 1)
    k.at(x + 0.07, p[1] - 0.5, 0, Math.PI / 2, () => k.plate('wood', [[-0.2, 0.34], [0.2, 0.34], [0.26, 0.05], [0.1, -0.12], [0, -0.42], [-0.1, -0.12], [-0.26, 0.05]], 0, 0.07, t.joinery))
  }
}

/**
 * A roof over walls `w` by `d` whose tops are at y, in the current frame. The ridge runs along x and w must not be
 * smaller than d (turn the frame for a gable to the front). Returns the height of its ridge.
 */
export function roof(s: Site, kind: RoofKind, w: number, d: number, y: number, out = s.t.eaves): number {
  const { k, t } = s
  if (w < d - 1e-6) throw new Error('roof: the ridge runs along the longer side')
  const ox = w / 2 + out
  const oz = d / 2 + out
  /** Set down so that the soffit meets the wall's top. */
  const seat = (run: number, h: number): number => y + THICK - h * rise(t, out / run)
  const kept = k.shade
  k.shade = null
  // A boarded ceiling, for those who look up from an open floor.
  if (kind !== 'gable') k.face('wood', [[-w / 2, y, -d / 2], [w / 2, y, -d / 2], [w / 2, y, d / 2], [-w / 2, y, d / 2]], [0, -1, 0], t.timber, 0.6)
  let top: number
  if (kind === 'gable') {
    const h = oz * t.pitch
    const over = w / 2 + out * 0.75
    const r: Slopes = { ox: over, oz, ix: over, iz: 0, y: seat(oz, h), h }
    slopes(s, r, [0, 2], [w / 2, d / 2])
    for (const e of [0, Math.PI]) {
      k.at(0, 0, 0, e, () => {
        gableEnd(s, w / 2, r, d / 2, y - 0.02)
        bargeBoards(s, r, over, w / 2)
      })
    }
    top = r.y + h
    ridge(s, over + 0.04, top)
  } else if (kind === 'hall') {
    // A skirt on all four sides with a small gable standing on it.
    const run = oz * 0.52
    const h = run * t.pitch * 0.92
    const r: Slopes = { ox, oz, ix: ox - run, iz: oz - run, y: seat(run, h), h }
    slopes(s, r, [0, 1, 2, 3], [w / 2, d / 2])
    const iz = oz - run
    const h2 = iz * t.pitch * 1.25
    const over = ox - run + 0.38
    // Its feet go a little under the skirt's top edge, so no gap shows.
    const g: Slopes = { ox: over, oz: iz + 0.05, ix: over, iz: 0, y: r.y + h - 0.04, h: h2 }
    slopes({ ...s, t: { ...t, lift: 0 } }, g, [0, 2], [ox - run, iz])
    for (const e of [0, Math.PI]) {
      k.at(0, 0, 0, e, () => {
        gableEnd(s, ox - run - 0.12, g, iz, r.y + h - 0.3)
        bargeBoards({ ...s, t: { ...t, lift: 0 } }, g, over, ox - run - 0.12)
      })
    }
    top = g.y + h2
    ridge(s, over, top)
  } else {
    const run = kind === 'spire' ? oz : oz * 0.999
    const h = run * t.pitch * (kind === 'spire' ? 1.25 : 1)
    const r: Slopes = { ox, oz, ix: Math.max(0.001, ox - run), iz: oz - run, y: seat(run, h), h }
    slopes(s, r, [0, 1, 2, 3], [w / 2, d / 2])
    top = r.y + h
    if (w - d > 0.8) ridge(s, ox - run + 0.12, top)
    else finial(s, 0, top, 0, Math.min(1.25, 0.55 + w * 0.09))
  }
  k.shade = kept
  return top
}

/** A roof round a storey: over walls `w` by `d`, running in and up to walls set back by `back` metres. */
export function skirtRoof(s: Site, w: number, d: number, y: number, back: number, out = s.t.eaves * 0.85): number {
  const { t, k } = s
  const run = back + out
  const h = run * t.pitch * 0.72
  const kept = k.shade
  k.shade = null
  const r: Slopes = { ox: w / 2 + out, oz: d / 2 + out, ix: w / 2 - back, iz: d / 2 - back, y: y + THICK - h * rise(t, out / run), h }
  slopes(s, r, [0, 1, 2, 3], [w / 2, d / 2])
  // A moulding where it meets the wall above.
  const line: V3[] = [[-r.ix, r.y + h, r.iz], [r.ix, r.y + h, r.iz], [r.ix, r.y + h, -r.iz], [-r.ix, r.y + h, -r.iz], [-r.ix, r.y + h, r.iz]]
  for (let i = 1; i < line.length; i++) k.bar('roof', [line[i - 1], line[i]], 0.2, 0.2, t.ridge, { bevel: 0.05 })
  k.shade = kept
  return r.y + h
}

/** A dormer looking along +z out of a roof whose walls end at y: its own little gable over a lit window, `deep` enough to
 *  run into the slope behind it. */
export function dormer(s: Site, x: number, y: number, z: number, w = 1.5, high = 1.3, deep = 3.4): void {
  const { k, t } = s
  const kept = k.shade
  k.shade = null
  k.at(x, y, z, 0, () => {
    const hw = w / 2
    const peak = hw * (0.55 + t.pitch * 0.5)
    const eave = hw + 0.3
    const drop = (0.3 / hw) * peak
    const hole: Hole = { shape: t.window === 'round' ? 'octagon' : t.window, x: 0, y: 0.36, w: w - 0.62, h: high - 0.42 }
    wallPanel(s, 'plaster', -hw, hw, 0, high, t.plaster, hole)
    windowIn(s, hole, { sill: k.far ? 'none' : 'stone', lit: 0.9 })
    k.face('plaster', [[-hw, high, 0], [hw, high, 0], [0, high + peak, 0]], [0, 0, 1], t.plaster, 0.92)
    for (const e of [-1, 1]) {
      k.face('plaster', [[e * hw, 0, 0], [e * hw, high, 0], [e * hw, high, -deep], [e * hw, 0, -deep]], [e, 0, 0], t.plaster, 0.85)
      const low: V3 = [e * eave, high - drop, 0.32]
      const top: V3 = [0, high + peak, 0.32]
      const long = deep + 0.32
      const run = Math.hypot(eave, peak + drop)
      k.grid('roof', k.far ? 1 : 4, k.far ? 1 : 3, (u, f) => [e * eave * (1 - f), high - drop + (peak + drop) * f + 0.12, 0.32 - u * long], (u, f) => [u * long, f * run], [e, 1, 0], t.roof, (_u, f) => 0.86 + 0.14 * f)
      if (k.far) continue
      k.face('wood', [low, top, [0, top[1], -deep], [e * eave, low[1], -deep]], [-e, -1, 0], t.timber, 0.6)
      k.face('wood', [[low[0], low[1], 0.32], [low[0], low[1] + 0.12, 0.32], [low[0], low[1] + 0.12, -deep], [low[0], low[1], -deep]], [e, 0, 0], t.timber)
      k.bar('wood', [[low[0] + e * 0.04, low[1] - 0.02, 0.33], [0, top[1] + 0.02, 0.33]], 0.08, 0.24, t.timber, { ends: true, bevel: 0.02 })
      k.box('wood', e * (hw - 0.07), 0, 0.04, 0.16, high, 0.12, t.timber, { bevel: 0.03, flat: true })
    }
    k.bar('roof', [[0, high + peak + 0.16, 0.42], [0, high + peak + 0.16, -deep]], 0.26, 0.2, t.ridge, { bevel: 0.06, ends: true })
    if (k.far) return
    k.box('wood', 0, high - 0.08, 0.05, w, 0.16, 0.14, t.timber, { bevel: 0.03, under: true, flat: true })
    if (!k.level) k.at(0, high + peak * 0.42, 0.06, 0, () => k.plate('metal', emblemOutline(t.emblem, 0.15), 0, 0.05, t.metal))
  })
  k.shade = kept
}

/** A lean-to roof against the wall z = 0: `w` wide, `out` deep, its top at y, falling by `h`. Returns the eave's height. */
export function pentRoof(s: Site, x: number, y: number, w: number, out: number, h: number): number {
  const { k, t } = s
  const r: Slopes = { ox: w / 2, oz: out, ix: w / 2, iz: 0, y: y - h, h }
  const kept = k.shade
  k.shade = null
  k.at(x, 0, 0, 0, () => {
    slopes({ ...s, t: { ...t, lift: t.lift * 0.5 } }, r, [0], [w / 2 - 0.15, 0.02])
    k.bar('roof', [[-w / 2, y + 0.04, 0.08], [w / 2, y + 0.04, 0.08]], 0.24, 0.2, t.ridge, { bevel: 0.05, ends: true })
    for (const e of [-1, 1]) {
      const line = [0, 0.33, 0.66, 1].map((f): V3 => {
        const p = onSlope({ ...t, lift: t.lift * 0.5 }, r, 0, e, f)
        return [p[0], p[1] - 0.06, p[2]]
      })
      k.bar('wood', line, 0.08, 0.26, t.timber, { ends: true })
      k.face('wood', [[e * (w / 2 - 0.15), r.y - THICK, 0], [e * (w / 2 - 0.15), y - THICK, 0], [e * (w / 2 - 0.15), r.y - THICK, out * 0.92]], [e, 0, 0], mix(t.timber, 0, 0.2))
    }
  })
  k.shade = kept
  return r.y - THICK
}

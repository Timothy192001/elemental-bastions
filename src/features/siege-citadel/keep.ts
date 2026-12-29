// The keep itself, put together from the city's building kit (`src/bases/city-details/modular-buildings`): a stone base with a
// gate, the place where the Citadel's core hangs over it, turrets on the corners, and the storeys on top. Front at +z, the
// ground at y = 0. Draws nothing to the page: it returns triangles by surface.
import type * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { banner, doorIn, emblemOutline, lantern, mix, wallPanel, type Hole } from '../../bases/city-details/modular-buildings/fittings.ts'
import { MeshKit, type Slot, type V3 } from '../../bases/city-details/modular-buildings/mesh-kit.ts'
import { finial, pentRoof, roof, skirtRoof } from '../../bases/city-details/modular-buildings/roofs.ts'
import { resolveSpec } from '../../bases/city-details/modular-buildings/spec.ts'
import { band, roofOver, storey, type Bay, type Works } from '../../bases/city-details/modular-buildings/storeys.ts'
import type { BuildingTheme } from '../../bases/city-details/modular-buildings/themes.ts'
import { COLOURS, KEEP, STYLES, type Style, type Tier } from './plan.ts'

export type Parts = Map<Slot | 'far', THREE.BufferGeometry>
const SIDES = [-1, 1] as const
const { h: TOP, lean: LEAN, sunk: SUNK } = KEEP.base
/** The upright block in the middle of the front, with the gate in it. */
const BAY = { x: 2.6, h: 8.5 } as const

function works(faction: FactionId, theme: Partial<BuildingTheme>, level: number): Works {
  const spec = resolveSpec('watch-gate-annex', { faction, seed: 5, theme })
  const t = { ...spec.theme }
  if (level === 2) {
    // (the mere shape has no pictures: its stone is as dark as theirs make it, or the keep pales as one walks off)
    const k = t.masonry === 'rubble' ? 0.3 : 0.17
    t.stone = mix(t.stone, 0, k)
    t.stoneDark = mix(t.stoneDark, 0, k)
  }
  return { k: new MeshKit(level), t, r: makeRng(991), spec, flip: 1, solids: [], smoke: [], door: null }
}

/** Half sizes of the base at height y: its walls lean in, the more the lower. */
function halfAt(y: number): [number, number] {
  const f = Math.min(1, Math.max(0, y / TOP))
  const lean = LEAN * (1 - (1 - f) * (1 - f))
  return [KEEP.halfX - lean, KEEP.halfZ - lean]
}

/** The leaning stone base: walls in courses, corner stones, a moulding, slits. */
function base(s: Works): void {
  const { k, t } = s
  k.shade = (y) => 0.66 + 0.34 * Math.min(1, Math.max(0, y / 2.6))
  const n = k.far ? 2 : 5
  const levels = [-SUNK, ...Array.from({ length: n }, (_, i) => ((i + 1) / n) * TOP)]
  for (const side of [0, 1, 2, 3]) k.at(0, 0, 0, (side * Math.PI) / 2, () => {
    for (let i = 1; i < levels.length; i++) {
      const [a, b] = [halfAt(levels[i - 1]), halfAt(levels[i])]
      const [x0, z0, x1, z1] = side % 2 ? [a[1], a[0], b[1], b[0]] : [a[0], a[1], b[0], b[1]]
      k.face('stone', [[-x0, levels[i - 1], z0], [x0, levels[i - 1], z0], [x1, levels[i], z1], [-x1, levels[i], z1]], [0, 0.1, 1], t.stone)
    }
  })
  if (!k.far) for (const a of SIDES) for (const b of SIDES) {
    // corner stones, long and short by turns, up the lean
    const rows = k.level ? 7 : 13
    for (let i = 0; i < rows; i++) {
      const y = (i / rows) * TOP
      const [hx, hz] = halfAt(y)
      const [w, d] = i % 2 ? [1.25, 0.8] : [0.8, 1.25]
      k.box('stone', a * (hx - w / 2 + 0.07), y - (i ? 0 : 0.4), b * (hz - d / 2 + 0.07), w, TOP / rows - 0.03 + (i ? 0 : 0.4), d, mix(t.stoneDark, 0xffffff, i % 2 ? 0.14 : 0.03), { bevel: 0.05, under: true })
    }
  }
  const [mx, mz] = halfAt(TOP * 0.56)
  k.box('stone', 0, TOP * 0.56, 0, mx * 2 + 0.22, 0.26, mz * 2 + 0.22, t.stoneDark, { bevel: 0.07, under: true })
  k.shade = null
  // slits, lit from inside
  const slit = (x: number, y: number, z: number): void => {
    k.box('stone', x, y - 0.12, z - 0.16, 0.74, 1.52, 0.3, t.stoneDark, { bevel: 0.05, under: true })
    k.pane([[-0.15, -0.55], [0.15, -0.55], [0.15, 0.4], [0, 0.6], [-0.15, 0.4]], x, y + 0.62, 0.5, 1.4, z + 0.005, 1)
  }
  for (const side of [1, 2, 3]) k.at(0, 0, 0, (side * Math.PI) / 2, () => {
    const [hx, hz] = halfAt(5.6)
    const [w, z] = side % 2 ? [hz, hx] : [hx, hz]
    for (const x of [-0.36, 0.36]) slit(x * w, 5.1, z)
  })
  const [wx, wz] = halfAt(TOP)
  band(s, 0, 0, TOP + 0.1, wx * 2, wz * 2, true)
  // battlements round the terrace, open where a turret stands
  for (const side of [0, 1, 2, 3]) k.at(0, TOP + 0.2, 0, (side * Math.PI) / 2, () => {
    const [w, z] = side % 2 ? [wz, wx] : [wx, wz]
    const long = 2 * (w - 1.35)
    k.box('stone', 0, 0, z - 0.08, long, 0.42, 0.4, t.stone, { bevel: 0.05 })
    const m = Math.max(3, Math.round(long / 1.15))
    for (let i = 0; i < m; i++) {
      const x = ((i + 0.5) / m - 0.5) * long
      if (side === 0 && BAY.h > TOP && Math.abs(x) < BAY.x) continue
      k.box('stone', x, 0.42, z - 0.08, 0.66, 0.5, 0.4, t.stoneDark, { bevel: 0.06 })
    }
  })
}

/** The gate, and over it the ledge, the ring and the little roof the core hangs under. */
function gate(s: Works): void {
  const { k, t } = s
  const z = KEEP.halfZ + 0.02
  const w = BAY.x
  k.shade = (y) => 0.7 + 0.3 * Math.min(1, Math.max(0, y / 2.6))
  const hole: Hole = { shape: 'rect', x: 0, y: 0.08, w: 2.7, h: 2.85 }
  k.at(0, 0, z, 0, () => {
    wallPanel(s, 'stone', -w, w, -SUNK, BAY.h, t.stone, hole)
    for (const e of SIDES) k.face('stone', [[e * w, -SUNK, 0], [e * w, BAY.h, 0], [e * w, BAY.h, -2.4], [e * w, -SUNK, -2.4]], [e, 0, 0], t.stone, 0.94)
    k.face('stone', [[-w, BAY.h, 0], [w, BAY.h, 0], [w, BAY.h, -2.4], [-w, BAY.h, -2.4]], [0, 1, 0], t.stoneDark)
    doorIn(s, hole, true)
    k.box('stone', 0, -0.35, 0.06, 3.3, 0.42, 0.26, t.stoneDark, { bevel: 0.05 })
    if (k.far) return
    // stones up both edges, and a flat arch over the gate
    const rows = k.level ? 6 : 12
    for (const e of SIDES) for (let i = 0; i < rows; i++) {
      const long = i % 2 ? 0.95 : 0.62
      k.box('stone', e * (w - long / 2 + 0.05), (i / rows) * BAY.h, -0.18, long, BAY.h / rows - 0.03, 0.5, mix(t.stoneDark, 0xffffff, i % 2 ? 0.14 : 0.03), { bevel: 0.05, under: true })
    }
  })
  k.shade = null
  // the ledge on its three corbels
  const { y, z: cz, high, wide, clear, rest: ledge } = KEEP.core
  const out = cz + wide + clear - z
  k.box('stone', 0, ledge - 0.36, z + out / 2, 3.9, 0.36, out, t.stoneDark, { bevel: 0.08, under: true })
  for (const x of [-1.55, 1.55]) k.bar('stone', [[x, ledge - 0.95, z + 0.05], [x, ledge - 0.78, z + out * 0.45], [x, ledge - 0.42, z + out * 0.82]], 0.42, 0.42, t.stone, { bevel: 0.07, ends: true })
  // the ring behind the core, with the faction's mark over it
  const r = 1.72
  const seg = k.far ? 10 : k.level ? 16 : 28
  const ring = (rr: number, zz: number): V3[] => Array.from({ length: seg + 1 }, (_, i): V3 => [Math.sin((i / seg) * Math.PI * 2) * rr, y + Math.cos((i / seg) * Math.PI * 2) * rr, zz])
  k.bar('stone', ring(r, z + 0.1), 0.4, 0.34, mix(t.stone, 0xffffff, 0.16), { bevel: 0.08 })
  k.bar('metal', ring(r - 0.26, z + 0.16), 0.12, 0.1, t.metal)
  if (!k.level) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    k.at(Math.sin(a) * r, y + Math.cos(a) * r, z + 0.24, 0, () => k.lathe('metal', 0, -0.07, 0.02, [[0, 0], [0.08, 0.04], [0.08, 0.1], [0, 0.14]], 6, t.metal))
  }
  // two posts carry the roof over it
  const front = z + out - 0.24
  const eave = y + high + 0.62
  for (const e of SIDES) {
    k.box('stone', e * 1.72, ledge, front, 0.42, 0.3, 0.42, t.stone, { bevel: 0.05 })
    k.box('wood', e * 1.72, ledge + 0.3, front, 0.27, eave - ledge - 0.24, 0.27, t.timber, { bevel: 0.05 })
    k.bar('wood', [[e * 1.72, eave - 0.1, front], [e * 1.72, eave - 0.1, z]], 0.2, 0.22, t.timber, { bevel: 0.03 })
    if (!k.far) k.bar('wood', [[e * 1.6, eave - 0.85, front], [e * 1.02, eave - 0.12, front]], 0.13, 0.15, t.joinery, { bevel: 0.02 })
    lantern(s, e * 2.12, eave - 0.05, front + 0.12, 1.5)
  }
  k.bar('wood', [[-2.3, eave, front], [2.3, eave, front]], 0.24, 0.26, t.timber, { bevel: 0.05, ends: true })
  k.at(0, 0, z, 0, () => pentRoof(s, 0, eave + 0.95, 5, out + 0.55, 0.82))
  if (!k.far) k.at(0, eave + 0.13, front + 0.15, 0, () => k.plate('metal', emblemOutline(t.emblem, 0.34), 0, 0.09, t.metal))
}

/** A turret on every corner of the base, carried out over it. */
function turrets(s: Works, style: Style): void {
  const { k, t } = s
  const [hx, hz] = halfAt(TOP)
  const w = 2
  const top = TOP + (style.turrets === 'open' ? 2.3 : 2.1)
  for (const a of SIDES) for (const b of SIDES) {
    const x = a * (hx - 0.55)
    const z = b * (hz - 0.55)
    // corbelled out under it, step by step
    for (let i = 0; i < (k.far ? 1 : 3); i++) k.box('stone', x, TOP - 1.05 + i * 0.35, z, w - 0.55 + i * 0.2, 0.36, w - 0.55 + i * 0.2, mix(t.stoneDark, 0xffffff, i * 0.06), { bevel: 0.05, under: true })
    storey(s, x, z, TOP, { w, d: w, h: top - TOP, wall: 'stone', front: ['slit'], side: ['slit'], back: ['slit'], windows: { lit: 1 } })
    if (style.turrets === 'open') {
      band(s, x, z, top, w, w, true)
      for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.box('stone', x + dx * 0.83, top + 0.1, z + dz * 0.83, 0.62, 0.62, 0.62, t.stoneDark, { bevel: 0.06 })
      // a bowl of coals between them
      k.lathe('metal', x, top + 0.1, z, [[0.1, 0], [0.12, 0.5], [0.42, 0.72], [0.46, 0.86], [0.36, 0.86]], k.far ? 5 : 10, t.metal)
      k.lathe('glow', x, top + 0.86, z, [[0.36, 0], [0.24, 0.16], [0, 0.26]], k.far ? 5 : 10, 0xffb060, 1)
    } else roofOver(s, 'spire', x, z, w, w, top, 0.42)
  }
}

/** The mast of the standard, stayed to the roof it comes out of, with a gilt head. */
function mast(s: Works, ridge: number): void {
  const { k, t } = s
  const { top, z } = KEEP.mast
  k.lathe('wood', 0, ridge - 2.2, z, [[0.17, 0], [0.15, (top - ridge) * 0.5], [0.1, top - ridge + 2.2]], k.far ? 5 : 10, t.timber)
  k.lathe('metal', 0, top - 0.05, z, [[0.1, 0], [0.2, 0.12], [0.2, 0.26], [0.05, 0.42], [0, 0.85]], k.far ? 4 : 10, t.metal)
  if (k.far) return
  for (const y of [ridge + 0.6, ridge + 1.6]) k.lathe('metal', 0, y, z, [[0.17, 0], [0.2, 0.03], [0.2, 0.13], [0.17, 0.16]], 10, t.metal)
}

const bays = (n: number, wall: Tier['wall'], at: 'low' | 'high'): Bay[] => Array.from({ length: n }, (_, i): Bay => (at === 'low' ? (i === 0 || i === n - 1 ? 'window' : 'wide') : wall === 'boards' ? 'window' : 'wide'))

/** The storeys: each behind the roof of the one below. Returns the height of the ridge. */
function storeys(s: Works, style: Style): number {
  const { k, t } = s
  let y = TOP + 0.18
  const out = Math.min(0.85, t.eaves)
  style.tiers.forEach((q, i) => {
    const last = i === style.tiers.length - 1
    if (q.wall === 'open') {
      // posts, a rail and a bell: the wind goes through
      k.box('wood', 0, y - 0.05, 0, q.w + 0.2, 0.2, q.d + 0.2, t.timber, { bevel: 0.04, under: true })
      for (const a of SIDES) for (const b of SIDES) k.box('wood', a * (q.w / 2 - 0.13), y, b * (q.d / 2 - 0.13), 0.28, q.h, 0.28, t.timber, { bevel: 0.05 })
      for (const [yaw, long, far] of [[0, q.w, q.d], [Math.PI / 2, q.d, q.w], [Math.PI, q.w, q.d], [-Math.PI / 2, q.d, q.w]]) k.at(0, y, 0, yaw, () => {
        for (const h of [0.45, 0.95, q.h - 0.24]) k.bar('wood', [[-long / 2, h, far / 2 - 0.13], [long / 2, h, far / 2 - 0.13]], 0.12, h > 1 ? 0.3 : 0.14, h > 1 ? t.timber : t.joinery, { bevel: 0.03 })
        for (const e of SIDES) lantern(s, e * long * 0.27, q.h - 0.3, far / 2 - 0.1, 1.05)
      })
      k.lathe('metal', 0, y + 1, 0, [[0.5, 0], [0.46, 0.08], [0.36, 0.4], [0.32, 0.76], [0.18, 0.98], [0.05, 1.02], [0.05, 1.5]], k.far ? 6 : 14, t.metal)
    } else {
      const n = Math.max(2, Math.round(q.w / 2.3))
      storey(s, 0, 0, y, { w: q.w, d: q.d, h: q.h, wall: q.wall, front: bays(n, q.wall, i ? 'high' : 'low'), side: bays(Math.max(2, Math.round(q.d / 2.3)), q.wall, 'high'), back: bays(n, q.wall, 'high'), joists: true, windows: { sill: 'none', lit: 0.95 } })
    }
    y += q.h
    if (last) return
    const next = style.tiers[i + 1]
    const back = (q.w - next.w) / 2
    const foot = skirtRoof(s, q.w, q.d, y, back, out)
    if (!i && style.gable) {
      // a gable to the front, over the gate's own roof
      const deep = 2.3
      k.at(0, 0, q.d / 2 - deep / 2 + 0.3, Math.PI / 2, () => roof(s, 'gable', Math.max(deep, style.gable), style.gable, y + 0.1, 0.4))
    }
    if (!k.far) for (const e of SIDES) lantern(s, e * (q.w / 2 + 0.4), y - 0.25, q.d / 2 + 0.4, 1.2)
    if (next.wall !== 'open') k.box('plaster', 0, y - 0.1, 0, next.w, foot - y + 0.14, next.d, t.plaster)
    else k.box('wood', 0, y - 0.1, 0, next.w, foot - y + 0.1, next.d, t.timber)
    y = foot
  })
  const q = style.tiers[style.tiers.length - 1]
  return roofOver(s, style.roof, 0, 0, q.w, q.d, y, out)
}

/** Where a roof runs out into a point its last corners face nowhere. Lit, such a corner is no number at all, and the glow of the
 *  picture spreads it over the whole page, black from edge to edge: they look up. */
function facing(parts: Parts): Parts {
  for (const g of parts.values()) {
    const n = g.getAttribute('normal')
    for (let i = 0; i < n.count; i++) if (n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2 < 0.25) n.setXYZ(i, 0, 1, 0)
  }
  return parts
}

/** The keep of `faction` with every stone (level 0), plainer (1) or as a mere shape (2). */
export function drawKeep(faction: FactionId, theme: Partial<BuildingTheme>, level: 0 | 1 | 2): { parts: Parts; triangles: number; top: number } {
  const s = works(faction, theme, level)
  const style = STYLES[faction]
  base(s)
  gate(s)
  turrets(s, style)
  const top = storeys(s, style)
  mast(s, top)
  if (style.roof === 'hall') for (const e of SIDES) finial(s, e * (style.tiers[style.tiers.length - 1].w * 0.2), top + 0.3, 0, 0.9)
  return { parts: facing(s.k.geometries()), triangles: s.k.triangles, top }
}

/** One great banner, hung from y = 0 down at x = 0: its cloth, and the bar and irons that stay. */
export function drawBanner(faction: FactionId, theme: Partial<BuildingTheme>): { cloth: THREE.BufferGeometry; bar: Parts } {
  const s = works(faction, theme, 0)
  banner(s, 0, 0, COLOURS.w, COLOURS.h)
  const parts = facing(s.k.geometries())
  const cloth = parts.get('cloth')!
  parts.delete('cloth')
  return { cloth, bar: parts }
}

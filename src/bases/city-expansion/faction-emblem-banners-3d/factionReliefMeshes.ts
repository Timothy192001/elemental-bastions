// The carvings: each faction's sign cast or cut in the round, and the tall panels at eye level on the gate's piers.
// The panels are plain functions (metres of relief at a point), so they can be read and tested without a mesh.
// Tide: swells rising to a breaking crest. Stone: stacked ranges over locked blocks. Flame: a crucible and its sparks.
// Gale: feathers let go into turning wind.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { emblemShapes } from '../../city-details/banners-emblems-water/index.ts'
import { mix, smooth, type Carver, type Finish, type SlotId } from './carving.ts'

/** Metres: the panel each pier carries, and the most its carving stands out. */
export const PANEL = { width: 1, height: 2.34, relief: 0.17 } as const

/** The faction's sign, `size` metres from its middle to its edge, standing `depth` out of z = 0. */
export function carveEmblem(c: Carver, slot: SlotId, faction: FactionId, size: number, depth: number, o: Finish = {}): void {
  for (const { outline, holes } of emblemShapes(faction)) {
    const path = (pts: readonly (readonly [number, number])[]): THREE.Vector2[] => pts.map(([x, y]) => new THREE.Vector2(x * size, y * size))
    const shape = new THREE.Shape(path(outline))
    for (const h of holes ?? []) shape.holes.push(new THREE.Path(path(h)))
    const bevel = Math.min(depth * 0.45, size * 0.028)
    c.add(slot, new THREE.ExtrudeGeometry(shape, { depth: depth - bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: c.lite ? 1 : 2, curveSegments: 1 }), o)
  }
}

type Relief = (x: number, y: number) => number

const TAU = Math.PI * 2
/** Raised where `d` (metres, under 0 inside) is inside, with a rounded shoulder `soft` wide. */
const raised = (d: number, h: number, soft = 0.02): number => h * smooth(0, soft, -d)
/** A V-cut line: how deep it is at `d` metres from its middle. */
const cut = (d: number, deep: number, wide: number): number => deep * (1 - smooth(0, wide, Math.abs(d)))
const segment = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
  const ex = bx - ax
  const ey = by - ay
  const t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)))
  return Math.hypot(x - ax - ex * t, y - ay - ey * t)
}

/** A line wound round a point: how far this place is from its nearest turn. */
function turns(x: number, y: number, pitch: number, way: 1 | -1, from = 0): number {
  const r = Math.hypot(x, y)
  const a = (way * Math.atan2(y, x) + from) / TAU
  const f = r / pitch - a
  return (f - Math.round(f)) * pitch
}

const tide: Relief = (x, y) => {
  // rows of swell, the near ones standing out over the far ones
  let h = 0.012
  for (let k = 3; k >= 0; k--) {
    const f = (x * 1.25 + k * 0.43) % 1
    // each swell climbs slowly, tips over and drops
    const top = 0.3 + k * 0.27 + 0.17 * Math.pow(f, 1.6) * (1 - smooth(0.86, 1, f))
    const under = top - y
    if (under > 0) h = mix(h, 0.05 + (3 - k) * 0.022 - Math.min(0.05, under * 0.2) + 0.011 * Math.cos(under * 62), smooth(0, 0.02, under))
  }
  // the breaking crest: a coil with its back drawn out into the swell
  const cx = x - 0.53
  const cy = y - 1.66
  const r = Math.hypot(cx, cy)
  const back = segment(x, y, 0.02, 1.2, 0.2, 1.5) - 0.13
  const coil = r - 0.33
  if (coil < 0.02) h = Math.max(h, raised(coil, 0.13, 0.05) - cut(turns(cx, cy, 0.115, 1, 2.2), 0.075, 0.034) * smooth(0.02, 0.08, r))
  else if (back < 0) h = Math.max(h, raised(back, 0.09, 0.09) + 0.006 * Math.cos(back * 120))
  // spray flung ahead of it
  for (const [px, py, s] of [[0.84, 2.02, 0.05], [0.7, 2.13, 0.036], [0.9, 1.84, 0.03], [0.52, 2.17, 0.028], [0.3, 2.12, 0.022]]) {
    const d = Math.hypot(x - px, (y - py) * 0.8)
    if (d < s) h = Math.max(h, Math.sqrt(s * s - d * d) * 1.4)
  }
  return h
}

const PEAKS: readonly (readonly (readonly [number, number])[])[] = [
  [[-0.1, 1.2], [0.2, 1.52], [0.34, 1.42], [0.56, 1.86], [0.7, 1.64], [0.82, 1.72], [1.1, 1.3]],
  [[-0.1, 1.28], [0.12, 1.42], [0.3, 1.16], [0.48, 1.34], [0.66, 1.1], [0.86, 1.44], [1.1, 1.2]],
  [[-0.1, 0.9], [0.16, 1.02], [0.36, 0.9], [0.6, 1.1], [0.84, 0.92], [1.1, 1]],
]

const stone: Relief = (x, y) => {
  let h = 0.012
  // a six-sided sun, cut in steps
  let hex = -Infinity
  for (let i = 0; i < 3; i++) hex = Math.max(hex, Math.abs((x - 0.5) * Math.cos((i * Math.PI) / 3 + Math.PI / 6) + (y - 2.03) * Math.sin((i * Math.PI) / 3 + Math.PI / 6)))
  h += raised(hex - 0.2, 0.03, 0.01) + raised(hex - 0.14, 0.03, 0.01) + raised(hex - 0.075, 0.03, 0.01)
  PEAKS.forEach((line, k) => {
    const i = Math.max(0, line.findIndex((q) => q[0] > x) - 1)
    const [a, b] = [line[i], line[i + 1]]
    const top = mix(a[1], b[1], (x - a[0]) / (b[0] - a[0]))
    const under = top - y
    if (under <= 0) return
    // each peak is two chiselled slopes falling away from its ridge
    const rising = b[1] > a[1]
    const t = (x - a[0]) / (b[0] - a[0])
    h = mix(h, 0.03 + k * 0.034 + 0.05 * (rising ? t : 1 - t) - Math.min(0.03, under * 0.05), smooth(0, 0.014, under))
  })
  // locked blocks underneath, each course keyed into the next
  const row = Math.floor(y / 0.27)
  if (y < 0.81) {
    const v = y - row * 0.27
    const shift = row % 2 ? 0.25 : 0
    const u = ((x + shift + 1) % 0.5) - 0.25
    const key = Math.abs(u) < 0.085
    const top = 0.27 + (key ? 0.045 : 0)
    const low = Math.abs(((x + (row % 2 ? 0 : 0.25) + 1) % 0.5) - 0.25) < 0.085 ? 0.045 : 0
    const inside = v < low ? low - v : Math.min(v - low, top - v)
    const side = Math.min(0.25 - Math.abs(u), 0.27)
    h = 0.075 + 0.055 * smooth(0, 0.026, Math.min(inside, side)) + ((row * 7 + Math.floor((x + shift) * 2) * 3) % 4) * 0.006
  }
  return h
}

/** A tongue of fire: metres from its edge (under 0 inside), leaning as it climbs. */
function tongue(x: number, y: number, foot: number, base: number, wide: number, tall: number, lean: number): number {
  const t = (y - base) / tall
  if (t < -0.1 || t > 1.05) return 1
  const mid = foot + lean * Math.sin(t * 4.4) * t
  const half = wide * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.8 + 0.2)))), 0.85)
  return Math.abs(x - mid) - half
}

const flame: Relief = (x, y) => {
  let h = 0.012
  const fires: readonly (readonly [number, number, number, number, number, number])[] = [
    [0.17, 0.62, 0.15, 0.95, -0.07, 0.055], [0.84, 0.62, 0.15, 0.86, 0.07, 0.055],
    [0.33, 0.6, 0.16, 1.28, 0.09, 0.09], [0.68, 0.6, 0.16, 1.12, -0.09, 0.09], [0.5, 0.58, 0.19, 1.56, 0.07, 0.135],
  ]
  for (const [foot, base, wide, tall, lean, up] of fires) {
    const d = tongue(x, y, foot, base, wide, tall, lean)
    if (d < 0.012) h = mix(h, up * 0.45 + up * 0.75 * smooth(0, 0.11, -d) - cut(d + 0.045, 0.02, 0.018), smooth(-0.012, 0.012, -d))
  }
  // sparks: cut four-sided stones
  for (const [px, py, s] of [[0.24, 1.98, 0.075], [0.78, 1.88, 0.065], [0.13, 1.7, 0.045], [0.9, 1.6, 0.04], [0.7, 2.14, 0.045], [0.4, 2.2, 0.035]]) {
    const d = Math.abs(x - px) + Math.abs(y - py) * 0.68 - s
    if (d < 0) h = Math.max(h, 0.012 - d * 1.1)
  }
  // the crucible: a deep lip, a banded belly, a foot
  const belly = Math.hypot((x - 0.5) / 0.4, (y - 0.62) / 0.4) - 1
  if (y < 0.62 && belly < 0) h = Math.max(h, 0.03 + 0.12 * Math.sqrt(Math.min(1, -belly * 1.6)) - cut(y - 0.44, 0.02, 0.014) - cut(y - 0.34, 0.02, 0.014))
  if (Math.abs(y - 0.62) < 0.055 && Math.abs(x - 0.5) < 0.45) h = Math.max(h, 0.16 * smooth(0, 0.03, 0.055 - Math.abs(y - 0.62)))
  if (y < 0.24) {
    const w = 0.16 + (0.24 - y) * 1.1
    h = Math.max(h, raised(Math.abs(x - 0.5) - w, 0.11, 0.04) - cut(y - 0.13, 0.02, 0.014))
  }
  return h
}

/** A feather lying along a line from its quill (ax, ay): how high it stands here. */
function feather(x: number, y: number, ax: number, ay: number, angle: number, long: number, wide: number, up: number): number {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const u = ((x - ax) * c + (y - ay) * s) / long
  const v = -(x - ax) * s + (y - ay) * c - 0.05 * long * Math.sin(u * 3)
  if (u < 0 || u > 1) return 0
  const half = u < 0.16 ? 0.012 : wide * Math.pow(Math.sin(Math.PI * Math.pow((u - 0.1) / 0.9, 0.75)), 0.7)
  const d = Math.abs(v) - half
  if (!(d < 0)) return 0
  const barbs = u < 0.16 ? 0 : 0.014 * Math.cos((u * long - Math.abs(v) * 1.1) * 105)
  return raised(d, up, 0.012) + barbs * smooth(0, 0.02, -d) * smooth(0.008, 0.02, Math.abs(v)) + 0.022 * (1 - smooth(0.004, 0.013, Math.abs(v)))
}

const gale: Relief = (x, y) => {
  let h = 0.012
  // three turning winds, each with its tail streaming down and away
  const winds: readonly (readonly [number, number, number, 1 | -1])[] = [[0.62, 1.96, 0.27, 1], [0.32, 1.42, 0.24, -1], [0.72, 1.08, 0.18, 1]]
  for (const [cx, cy, r, way] of winds) {
    const dx = x - cx
    const dy = y - cy
    const d = Math.hypot(dx, dy)
    if (d < r) h = Math.max(h, raised(d - r, 0.085, 0.03) - cut(turns(dx, dy, r * 0.36, way), 0.06, r * 0.11) * smooth(0, 0.05, d))
    // tails: three lines leaving the outside of the turn
    for (let k = 0; k < 3; k++) {
      const t = -way * dx
      if (t < 0) continue
      const line = cy - r + 0.03 + k * 0.05 - t * t * 0.55 - t * 0.05
      h = Math.max(h, raised(Math.abs(y - line) - 0.022, 0.06 * (1 - smooth(0.2, 0.75, t)), 0.014))
    }
  }
  return Math.max(h, feather(x, y, 0.16, 0.06, 1.28, 0.98, 0.1, 0.075), feather(x, y, 0.5, 0.05, 1.02, 0.86, 0.095, 0.1), feather(x, y, 0.42, 0.04, 0.42, 0.6, 0.075, 0.12))
}

const RELIEFS: Readonly<Record<FactionId, Relief>> = { stone, flame, gale, tide }

/** How far the faction's panel stands out at x, y (metres from its lower left corner). */
export function reliefHeight(faction: FactionId, x: number, y: number): number {
  return Math.min(PANEL.relief, Math.max(0, RELIEFS[faction](x, y)))
}

/** The panel, its lower left corner at the origin. */
export function carveReliefPanel(c: Carver, slot: SlotId, faction: FactionId, o: Finish = {}): void {
  c.relief(slot, PANEL.width, PANEL.height, (x, y) => reliefHeight(faction, x, y), o)
}

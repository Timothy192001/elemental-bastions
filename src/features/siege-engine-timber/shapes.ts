// The siege's engines as triangles, put together from the city's building kit (`src/bases/city-details/modular-buildings`):
// hewn beams with their edges taken off, trunks, iron bands and bolts, rope, dyed cloth. No page needed. One geometry a surface.
// Every engine looks along +z, as `siege-ram-catapult` moves them, and keeps the measures its rules strike by.
import type * as THREE from 'three'
import { FACTION_COLORS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { mix } from '../../bases/city-details/modular-buildings/fittings.ts'
import { MeshKit, type Slot, type V2, type V3 } from '../../bases/city-details/modular-buildings/mesh-kit.ts'
import { TREBUCHET } from '../siege-ram-catapult/rules.ts'
import { SLINGS, STUFF, WHEEL, WHEELS, type Stuff } from './rules.ts'

/** Wood (rope and hide too), iron, cloth: only what a part has. */
export interface Made { wood: THREE.BufferGeometry; metal?: THREE.BufferGeometry; cloth?: THREE.BufferGeometry }

const SIDES = [-1, 1] as const
const HEWN = { bevel: 0.035, under: true } as const
const LOG = { bevel: 0.03, ends: true } as const
const done = (k: MeshKit): Made => {
  const g = k.geometries()
  return { wood: g.get('wood')!, metal: g.get('metal'), cloth: g.get('cloth') }
}
const round = (r: number, n: number, x = 0, y = 0, tall = 1): V2[] =>
  Array.from({ length: n }, (_, i) => [x + Math.cos(((i + 0.5) / n) * 2 * Math.PI) * r, y + Math.sin(((i + 0.5) / n) * 2 * Math.PI) * r * tall])

/** A bolt's head on a face that looks along x. */
function bolt(k: MeshKit, x: number, y: number, z: number, out: number, r: number, tint: number): void {
  if (k.level) return
  const foot = round(r, 6)
  const top = round(r * 0.55, 6)
  const h = x + out * r * 0.6
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6
    k.face('metal', [[x, y + foot[i][0], z + foot[i][1]], [x, y + foot[j][0], z + foot[j][1]], [h, y + top[j][0], z + top[j][1]], [h, y + top[i][0], z + top[i][1]]], [out * r, foot[i][0] + foot[j][0], foot[i][1] + foot[j][1]], tint)
  }
  k.face('metal', top.map(([a, b]): V3 => [h, y + a, z + b]), [out, 0, 0], tint)
}

/** Something hewn or forged that lies along z: outlines with as many corners each, one after the other. */
function loft(k: MeshKit, slot: Slot, cuts: readonly (readonly [z: number, outline: readonly V2[]])[], tint: number): void {
  const kept = k.grain
  k.grain = 2
  for (let i = 1; i < cuts.length; i++) {
    const [za, a] = cuts[i - 1]
    const [zb, b] = cuts[i]
    const mid = (o: readonly V2[]): V2 => [o.reduce((n, p) => n + p[0], 0) / o.length, o.reduce((n, p) => n + p[1], 0) / o.length]
    const [ax, ay] = mid(a)
    const [bx, by] = mid(b)
    for (let j = 0; j < a.length; j++) {
      const m = (j + 1) % a.length
      const out: V3 = [a[j][0] + a[m][0] - 2 * ax + b[j][0] + b[m][0] - 2 * bx, a[j][1] + a[m][1] - 2 * ay + b[j][1] + b[m][1] - 2 * by, 0]
      k.face(slot, [[a[j][0], a[j][1], za], [a[m][0], a[m][1], za], [b[m][0], b[m][1], zb], [b[j][0], b[j][1], zb]], out, tint)
    }
  }
  const [z0, first] = cuts[0]
  const [z1, last] = cuts[cuts.length - 1]
  const along = Math.sign(z1 - z0)
  k.face(slot, first.map(([x, y]): V3 => [x, y, z0]), [0, 0, -along], tint, 0.85)
  k.face(slot, last.map(([x, y]): V3 => [x, y, z1]), [0, 0, along], tint, 0.85)
  k.grain = kept
}

/** Rope wound round something that lies along x (`along` 0) or z (2). */
function coil(k: MeshKit, at: V3, r: number, long: number, turns: number, s: Stuff, along: 0 | 2, thick = 0.05): void {
  const steps = k.level ? 6 : 8
  const pts = Array.from({ length: turns * steps + 1 }, (_, i): V3 => {
    const a = (i / steps) * 2 * Math.PI
    const run = -long / 2 + (long * i) / (turns * steps)
    return along ? [at[0] + Math.sin(a) * r, at[1] + Math.cos(a) * r, at[2] + run] : [at[0] + run, at[1] + Math.cos(a) * r, at[2] + Math.sin(a) * r]
  })
  k.bar('wood', pts, along ? thick : (long / turns) * 0.96, along ? (long / turns) * 0.96 : thick, s.hemp)
}

/** An iron collar round an upright post, bolted on both sides. */
function collar(k: MeshKit, x: number, y: number, z: number, w: number, d: number, s: Stuff, tall = 0.13): void {
  k.box('metal', x, y, z, w + 0.045, tall, d + 0.045, s.iron, { bevel: 0.01, under: true })
  for (const out of SIDES) bolt(k, x + out * (w / 2 + 0.022), y + tall / 2, z, out, 0.034, s.worn)
}

/** Cloth from a bar down, its foot cut as a swallow's tail: `x` its middle, facing along z. The side's colour, edged. */
function hanging(k: MeshKit, x: number, top: number, z: number, wide: number, tall: number, faction: FactionId): void {
  const { main, accent } = FACTION_COLORS[faction]
  const n = k.level ? 3 : 6
  const dye = mix(main, 0x2a211a, 0.18)
  const braid = mix(accent, 0x6a5a40, 0.35)
  const strip = (u0: number, u1: number, tint: number, cells: number): void => k.grid('cloth', cells, n, (u, v) => {
    const a = u0 + (u1 - u0) * u
    const notch = 0.22 * tall * (1 - Math.abs(2 * a - 1))
    return [x + (a - 0.5) * wide, top - v * (tall - notch), z + Math.sin(a * 9) * 0.03 * v]
  }, (_u, _v, p) => [p[0], p[1]], [0, 0, 1], tint, (_u, v) => 1 - 0.28 * v * v)
  const kept = k.sway
  k.sway = (q) => Math.max(0, (top - q[1]) / tall) ** 1.4 * 0.7
  strip(0, 0.1, braid, 1)
  strip(0.1, 0.9, dye, k.level ? 2 : 4)
  strip(0.9, 1, braid, 1)
  k.sway = kept
  k.bar('wood', [[x - wide / 2 - 0.1, top + 0.02, z], [x + wide / 2 + 0.1, top + 0.02, z]], 0.07, 0.07, STUFF[faction].dark, { ends: true })
}

// ---- the ram ----

const EAVE: V2 = [1.56, 2.5]
const RIDGE: V2 = [0.05, 3.56]
/** On the roof's right or left slope: `u` from the ridge (0) to the eaves (1), `lift` m off the boards. */
const slope = (a: number, u: number, lift: number): V2 => {
  const dx = EAVE[0] - RIDGE[0]
  const dy = EAVE[1] - RIDGE[1]
  const l = Math.hypot(dx, dy)
  return [a * (RIDGE[0] + dx * u - (dy / l) * lift), RIDGE[1] + dy * u + (dx / l) * lift]
}

/** One board, plate or shingle on a slope. */
function slab(k: MeshKit, slot: Slot, a: number, u0: number, u1: number, z0: number, z1: number, low: number, high: number, tint: number): void {
  const p = (u: number, lift: number, z: number): V3 => [...slope(a, u, lift), z]
  const up: V3 = [a * (RIDGE[1] - EAVE[1]), EAVE[0] - RIDGE[0], 0]
  k.grain = 2
  // (its foot lies on the next one: higher there than at its head)
  k.face(slot, [p(u0, low, z0), p(u0, low, z1), p(u1, high, z1), p(u1, high, z0)], up, tint)
  k.face(slot, [p(u1, high, z0), p(u1, high, z1), p(u1, high - 0.045, z1), p(u1, high - 0.045, z0)], [a, -1, 0], tint, 0.7)
  for (const [z, out] of [[z0, -1], [z1, 1]] as const) k.face(slot, [p(u0, low, z), p(u1, high, z), p(u1, high - 0.045, z), p(u0, low - 0.045, z)], [0, 0, out], tint, 0.8)
  k.grain = null
}

/** Each side keeps fire and stones off its crew with what it has: shingles, wet hides, riveted plates, lashed sailcloth. */
function roof(k: MeshKit, faction: FactionId, s: Stuff, rng: () => number): void {
  const long = 2.5
  for (const a of SIDES) {
    // the boards underneath, seen from below
    const p = (u: number, lift: number, z: number): V3 => [...slope(a, u, lift), z]
    k.grain = 2
    for (const [lift, out] of [[0, 1], [-0.06, -1]] as const) k.face('wood', [p(0, lift, -long), p(0, lift, long), p(1, lift, long), p(1, lift, -long)], [out * a * 0.6, out, 0], s.dark, out > 0 ? 0.8 : 0.6)
    k.grain = null
    for (const z of [-long, long]) k.face('wood', [p(0, 0, z), p(1, 0, z), p(1, -0.06, z), p(0, -0.06, z)], [0, 0, Math.sign(z)], s.dark)
    k.face('wood', [p(1, 0, -long), p(1, 0, long), p(1, -0.06, long), p(1, -0.06, -long)], [a, 0, 0], s.dark)
    if (faction === 'stone' || faction === 'flame') {
      const plates = faction === 'flame'
      const rows = plates ? 3 : 5
      const n = plates ? 4 : k.level ? 5 : 9
      for (let r = 0; r < rows; r++) {
        const step = (long * 2) / n
        const shift = r % 2 ? step / 2 : 0
        for (let i = 0; i <= n; i++) {
          const z0 = Math.max(-long, -long + i * step - shift)
          const z1 = Math.min(long, -long + (i + 1) * step - shift)
          if (z1 - z0 < 0.05) continue
          const u1 = (r + 1) / rows + 0.02 + (plates ? 0 : (rng() - 0.5) * 0.03)
          const tint = plates ? mix(s.iron, s.rust, 0.2 + rng() * 0.55) : mix(s.oak, s.dark, rng())
          slab(k, plates ? 'metal' : 'wood', a, r / rows, Math.min(1.04, u1), z0 + 0.012, z1 - 0.012, 0.03, 0.085, tint)
        }
      }
    } else {
      // hides sewn edge over edge, or cloth in lengths: it sags between the rafters
      const n = 3
      for (let i = 0; i < n; i++) {
        const z0 = -long - 0.04 + (i * (long * 2 + 0.08)) / n
        const z1 = z0 + (long * 2 + 0.08) / n + (i < n - 1 ? 0.1 : 0)
        const lift = 0.05 + (i % 2) * 0.022
        const tint = mix(s.hide, i % 2 ? 0x3a322a : 0xffffff, faction === 'tide' ? 0.08 + rng() * 0.12 : 0.04 + rng() * 0.08)
        k.grid('cloth', k.level ? 4 : 8, k.level ? 3 : 6, (u, v) => {
          const z = z0 + (z1 - z0) * u
          const sag = 0.03 * Math.sin(Math.PI * 2 * u) * Math.sin(Math.PI * v)
          const [x, y] = slope(a, v * 1.09, lift + sag - (v > 0.94 ? 0.05 : 0))
          return [x, y - Math.max(0, v - 0.94) * (0.8 + 0.7 * Math.sin(u * 7 + i * 2)), z]
        }, (u, v) => [u * 1.7, v * 1.9], [a * 0.6, 1, 0], tint, (_u, v) => 1 - 0.25 * v)
      }
      // battens and rope hold it down
      for (const z of [-1.62, 0, 1.62]) k.bar('wood', [[...slope(a, 0.02, 0.11), z], [...slope(a, 1.02, 0.11), z]], 0.07, 0.05, s.oak, { ends: true })
      k.bar('wood', [[...slope(a, 0.62, 0.115), -long], [...slope(a, 0.62, 0.115), long]], 0.045, 0.045, s.hemp, { ends: true })
    }
  }
  // the ridge: a log that stands out of its iron bands (a flat end of iron is a white disc against a low sun)
  loft(k, 'wood', [[-2.7, round(0.14, 8, 0, 3.62)], [2.7, round(0.14, 8, 0, 3.62)]], s.oak)
  for (const z of [-2.5, 2.5]) for (const e of SIDES) loft(k, 'metal', [[z, round(0.17, 8, 0, 3.62)], [z + e * 0.09, round(0.15, 8, 0, 3.62)]], s.iron)
}

/** The roofed carriage: sills on three axles, posts, rafters, bars to push at, and the side's cloth over both ends. */
export function carriage(faction: FactionId, level = 0): Made {
  const k = new MeshKit(level)
  const s = STUFF[faction]
  const rng = makeRng(41)
  const oak = (): number => mix(s.oak, s.dark, rng() * 0.6)
  // (mud from the road as high as the sills)
  k.shade = (y) => 0.6 + 0.4 * Math.min(1, Math.max(0, (y - 0.2) / 0.9))
  for (const a of SIDES) {
    k.box('wood', a * 1.05, 0.65, 0, 0.22, 0.26, 4.8, oak(), HEWN)
    k.box('wood', a * 1.05, 2.56, 0, 0.2, 0.18, 4.8, oak(), HEWN)
    // a bar to push at, worn smooth
    k.bar('wood', [[a * 1.24, 1.24, -2.35], [a * 1.24, 1.24, 2.35]], 0.09, 0.09, mix(s.oak, 0xffffff, 0.12), LOG)
    for (const z of [-2.1, -0.7, 0.7, 2.1]) {
      k.box('wood', a * 1.05, 0.88, z, 0.17, 1.72, 0.17, oak(), HEWN)
      collar(k, a * 1.05, 0.9, z, 0.17, 0.17, s)
      k.bar('metal', [[a * 1.1, 1.24, z], [a * 1.28, 1.24, z]], 0.05, 0.07, s.iron, { ends: true })
      // rafters under the boards
      k.bar('wood', [[...slope(a, 0.04, -0.13), z], [...slope(a, 0.99, -0.13), z]], 0.12, 0.12, oak(), { ends: true })
    }
    for (const e of SIDES) {
      k.bar('wood', [[a * 1.05, 0.98, e * 2.0], [a * 1.05, 2.5, e * 0.8]], 0.1, 0.13, oak(), { bevel: 0.02 })
      bolt(k, a * 1.1, 1.06, e * 1.94, a, 0.04, s.worn)
      k.box('metal', a * 1.05, 0.63, e * 2.33, 0.26, 0.3, 0.14, s.iron, { bevel: 0.015, under: true })
      bolt(k, a * 1.18, 0.78, e * 2.33, a, 0.036, s.worn)
    }
  }
  for (const z of [-2.1, 2.1]) k.box('wood', 0, 2.6, z, 2.3, 0.17, 0.17, oak(), HEWN)
  for (const z of [-2.2, 2.2]) k.box('wood', 0, 0.66, z, 2, 0.2, 0.2, oak(), HEWN)
  // the two beams the trunk hangs from, and the rings its ropes run through
  for (const z of SLINGS.at) {
    k.box('wood', 0, SLINGS.y - 0.14, z, 1.95, 0.2, 0.24, oak(), HEWN)
    for (const a of SIDES) k.box('metal', a * 0.72, SLINGS.y - 0.17, z, 0.12, 0.26, 0.29, s.iron, { bevel: 0.012, under: true })
  }
  // axles, with the pins that keep the wheels on
  for (const z of [-1.55, 0, 1.55]) {
    k.bar('wood', [[-1.2, 0.5, z], [1.2, 0.5, z]], 0.16, 0.16, s.dark, { bevel: 0.03 })
    k.bar('metal', [[-1.46, 0.5, z], [1.46, 0.5, z]], 0.08, 0.08, s.iron, { ends: true })
    for (const a of SIDES) k.box('wood', a * 1.05, 0.38, z, 0.24, 0.28, 0.34, oak(), HEWN)
  }
  k.shade = null
  roof(k, faction, s, rng)
  for (const e of SIDES) {
    // the gable: king post, and the side's cloth
    k.box('wood', 0, 2.77, e * 2.1, 0.14, 0.74, 0.14, oak(), HEWN)
    hanging(k, 0, 2.98, e * 2.52, 0.92, 0.72, faction)
  }
  return done(k)
}

const RAM_Y = 1.4
const box2 = (w: number, h: number, y = 0): V2[] => [[-w / 2, RAM_Y + y - h / 2], [w / 2, RAM_Y + y - h / 2], [w / 2, RAM_Y + y + h / 2], [-w / 2, RAM_Y + y + h / 2]]
const HEAD = 3.7
/** What strikes the gate: a dressed block, a ship's prow, a flanged spike, a beak. Its point is where the rules have it. */
function head(k: MeshKit, faction: FactionId, s: Stuff): void {
  const cast = mix(s.iron, 0x000000, 0.12)
  if (faction === 'stone') {
    const bronze = mix(s.iron, 0x9a6a34, 0.6)
    loft(k, 'metal', [[2.55, box2(0.6, 0.6)], [2.72, box2(0.76, 0.76)], [3.3, box2(0.76, 0.76)], [3.44, box2(0.6, 0.6)]], bronze)
    loft(k, 'metal', [[3.43, box2(0.42, 0.42)], [HEAD, box2(0.16, 0.16)]], mix(bronze, 0xffffff, 0.2))
  } else if (faction === 'tide') {
    // (it rises to its edge, and two wales run into it)
    loft(k, 'metal', [[2.5, box2(0.64, 0.66)], [2.78, box2(0.7, 0.76)], [3.25, box2(0.42, 0.74, 0.05)], [HEAD, box2(0.05, 0.5, 0.17)]], cast)
    for (const y of [-0.12, 0.2]) loft(k, 'metal', [[2.6, box2(0.75, 0.07, y)], [2.8, box2(0.77, 0.07, y)], [3.25, box2(0.49, 0.07, y + 0.05)], [HEAD - 0.02, box2(0.1, 0.06, y * 0.6 + 0.14)]], mix(s.iron, s.worn, 0.35))
  } else if (faction === 'flame') {
    loft(k, 'metal', [[2.5, round(0.38, 8, 0, RAM_Y)], [2.72, round(0.44, 8, 0, RAM_Y)], [2.92, round(0.4, 8, 0, RAM_Y)], [HEAD, round(0.03, 8, 0, RAM_Y)]], cast)
    for (let i = 0; i < 4; i++) {
      const [x, y] = [Math.cos((i * Math.PI) / 2 + 0.785), Math.sin((i * Math.PI) / 2 + 0.785)]
      k.bar('metal', [[x * 0.34, RAM_Y + y * 0.34, 2.62], [x * 0.5, RAM_Y + y * 0.5, 2.95], [x * 0.14, RAM_Y + y * 0.14, 3.42]], 0.07, 0.1, s.worn, { ends: true })
    }
  } else {
    loft(k, 'metal', [[2.5, round(0.38, 8, 0, RAM_Y)], [2.75, round(0.44, 8, 0, RAM_Y + 0.02)], [3.15, round(0.34, 8, 0, RAM_Y, 1.1)], [3.5, round(0.17, 8, 0, RAM_Y - 0.06, 1.3)], [HEAD, round(0.03, 8, 0, RAM_Y - 0.24)]], mix(cast, 0xa88446, 0.45))
    for (const a of SIDES) k.bar('metal', [[a * 0.3, RAM_Y + 0.28, 2.6], [a * 0.36, RAM_Y + 0.34, 2.95], [a * 0.16, RAM_Y + 0.24, 3.3]], 0.08, 0.06, s.worn, { ends: true })
  }
  for (const [x, y, w, h] of [[0.37, 0, 0.05, 0.1], [-0.37, 0, 0.05, 0.1], [0, 0.37, 0.1, 0.05], [0, -0.37, 0.1, 0.05]] as const) k.box('metal', x, RAM_Y + y - h / 2, 2.15, w, h, 0.9, s.iron, { bevel: 0.01, under: true })
}

/** The trunk, hanging still: a whole tree, banded so that it does not split. */
export function trunk(faction: FactionId, level = 0): Made {
  const k = new MeshKit(level)
  const s = STUFF[faction]
  const n = level ? 7 : 11
  const at = (r: number, x = 0): V2[] => round(r, n, x, RAM_Y)
  loft(k, 'wood', [[-2.62, at(0.24)], [-2.55, at(0.3)], [-1.1, at(0.325, 0.015)], [0.6, at(0.34, -0.01)], [2.62, at(0.36)]], mix(s.oak, s.dark, 0.35))
  // stubs where its branches were
  if (!level) for (const [a, z] of [[0.7, -0.75], [2.5, 0.35], [4.4, -2.0], [5.4, 1.0]] as const) {
    const [x, y] = [Math.cos(a), Math.sin(a)]
    k.bar('wood', [[x * 0.28, RAM_Y + y * 0.28, z], [x * 0.39, RAM_Y + y * 0.39, z + 0.03]], 0.12, 0.12, s.dark, { bevel: 0.03, ends: true })
  }
  for (const z of [-2.35, -0.6, 0.75, 1.95]) {
    loft(k, 'metal', [[z - 0.075, at(0.378)], [z + 0.075, at(0.384)]], s.iron)
    for (const a of SIDES) bolt(k, a * 0.38, RAM_Y, z, a, 0.04, s.worn)
  }
  for (const z of SLINGS.at) coil(k, [0, RAM_Y, z], 0.36, 0.3, level ? 2 : 4, s, 2)
  head(k, faction, s)
  return done(k)
}

/** One pair of ropes, from the beam (y 0) round under the trunk. */
export function sling(faction: FactionId, level = 0): THREE.BufferGeometry {
  const k = new MeshKit(level)
  const y = RAM_Y - SLINGS.y
  const under: V3[] = [0.35, 0.6, 0.8, 1, 1.2, 1.4, 1.65].map((a) => [Math.cos(a * Math.PI) * -0.4, y - Math.sin(a * Math.PI) * -0.4, 0])
  k.bar('wood', [[-0.72, 0, 0], ...under.filter((p) => p[1] < y + 0.1).sort((a, b) => a[0] - b[0]), [0.72, 0, 0]], 0.075, 0.075, STUFF[faction].hemp)
  return done(k).wood
}

/** Planks held by two battens, an iron tyre and a hub. Its axle is x, through the origin. */
export function wheel(faction: FactionId, level = 0): Made {
  const k = new MeshKit(level)
  const s = STUFF[faction]
  const n = level ? 10 : 18
  const { r, thick } = WHEEL
  const wood = r - 0.035
  k.at(0, 0, 0, Math.PI / 2, () => {
    // three planks sawn round
    const cuts = [-wood, -0.17, 0.17, wood]
    for (let i = 0; i < 3; i++) {
      const [x0, x1] = [cuts[i] + (i ? 0.008 : 0), cuts[i + 1] - (i < 2 ? 0.008 : 0)]
      const m = level ? 3 : 6
      const edge = (sign: number): V2[] => Array.from({ length: m + 1 }, (_, j) => {
        const x = x0 + ((x1 - x0) * j) / m
        return [x, sign * Math.sqrt(Math.max(0, wood * wood - x * x))] as V2
      })
      const outline = [...edge(-1), ...edge(1).reverse()].filter((p, j, all) => { const q = all[(j + 1) % all.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.004 })
      k.grain = 1
      k.plate('wood', outline, 0, thick - (i === 1 ? 0 : 0.012), mix(s.oak, s.dark, [0.35, 0.05, 0.6][i]))
      k.grain = null
    }
    for (const e of SIDES) {
      for (const y of [-0.25, 0.25]) {
        k.box('wood', 0, y - 0.045, e * (thick / 2 + 0.02), 0.72, 0.09, 0.05, s.dark, { under: true })
      }
      const z = e * thick * 0.56
      // the tyre's side
      const a = round(r, n)
      const b = round(r - 0.055, n)
      for (let i = 0; i < n; i++) k.face('metal', [[...a[i], z], [...a[(i + 1) % n], z], [...b[(i + 1) % n], z], [...b[i], z]], [0, 0, e], s.iron)
    }
    const a = round(r, n)
    for (let i = 0; i < n; i++) {
      const [p, q] = [a[i], a[(i + 1) % n]]
      k.face('metal', [[...p, -thick * 0.56], [...q, -thick * 0.56], [...q, thick * 0.56], [...p, thick * 0.56]], [p[0] + q[0], p[1] + q[1], 0], mix(s.iron, s.worn, 0.35))
    }
    loft(k, 'metal', [[-0.17, round(0.1, 8)], [-0.12, round(0.135, 8)], [0.12, round(0.135, 8)], [0.17, round(0.1, 8)]], s.iron)
    // the pin through the axle: one sees by it that the wheel turns
    for (const e of SIDES) k.box('metal', 0, -0.12, e * 0.19, 0.045, 0.24, 0.035, s.worn, { under: true })
  })
  return done(k)
}

// ---- the trebuchet ----

/** Skids, two trestles, the axle in its bearings, the trough the sling runs in, the winch. */
export function trestle(faction: FactionId, level = 0): Made {
  const k = new MeshKit(level)
  const s = STUFF[faction]
  const rng = makeRng(43)
  const oak = (): number => mix(s.oak, s.dark, rng() * 0.6)
  const { axle } = TREBUCHET
  k.shade = (y) => 0.6 + 0.4 * Math.min(1, Math.max(0, (y - 0.2) / 0.9))
  for (const a of SIDES) {
    const foot = a * 1.15
    const top = a * 0.95
    k.box('wood', foot, 0.48, 0, 0.27, 0.29, 5, oak(), HEWN)
    for (const e of SIDES) {
      k.bar('wood', [[foot, 0.66, e * 1.95], [top, axle + 0.1, e * 0.1]], 0.21, 0.25, oak(), LOG)
      // shoes at the feet, bolted through
      k.box('metal', foot, 0.7, e * 1.87, 0.31, 0.2, 0.42, s.iron, { bevel: 0.02, under: true })
      for (const z of [-0.1, 0.1]) bolt(k, foot + a * 0.155, 0.8, e * 1.87 + z, a, 0.036, s.worn)
      // iron at the skids' ends
      k.box('metal', foot, 0.46, e * 2.42, 0.31, 0.33, 0.14, s.iron, { bevel: 0.015, under: true })
      // a brace from the skid to the king post
      k.bar('wood', [[foot, 0.75, e * 0.95], [a * 1.07, 1.95, e * 0.08]], 0.11, 0.14, oak(), { bevel: 0.02 })
    }
    k.bar('wood', [[foot, 0.72, 0], [top, axle - 0.14, 0]], 0.17, 0.2, oak(), { bevel: 0.03 })
    // the rail between the legs, lashed on
    k.bar('wood', [[a * 1.2, 2.15, -1.2], [a * 1.2, 2.15, 1.2]], 0.13, 0.17, oak(), LOG)
    for (const e of SIDES) {
      k.box('metal', a * 1.13, 2.05, e * 0.99, 0.26, 0.07, 0.36, s.iron, { bevel: 0.01, under: true })
      bolt(k, a * 1.27, 2.15, e * 0.99, a, 0.045, s.worn)
    }
    // the bearing: a block between two cheeks, capped with iron
    k.box('wood', top, axle - 0.24, 0, 0.27, 0.46, 0.5, oak(), HEWN)
    k.box('metal', top, axle + 0.16, 0, 0.3, 0.09, 0.56, s.iron, { bevel: 0.02, under: true })
    k.box('metal', top, axle - 0.32, 0, 0.3, 0.09, 0.56, s.iron, { bevel: 0.02, under: true })
    for (const z of [-0.17, 0.17]) bolt(k, top + a * 0.135, axle, z, a, 0.045, s.worn)
    // outriggers, so that a throw does not tip it over
    k.bar('wood', [[a * 1.72, 0.62, 0], [a * 1.06, 2.05, 0]], 0.13, 0.13, oak(), { bevel: 0.025 })
    // a pennant on each side, clear of the arm
    k.bar('wood', [[a * 1.03, axle + 0.2, 0], [a * 1.03, axle + 1.25, 0]], 0.055, 0.055, s.dark, { ends: true })
    k.bar('metal', [[a * 1.03, axle + 1.24, 0], [a * 1.03, axle + 1.42, 0]], 0.03, 0.03, s.worn, { ends: true })
    pennant(k, a * 1.03, axle + 1.2, faction)
  }
  k.bar('wood', [[-1.8, 0.6, 0], [1.8, 0.6, 0]], 0.22, 0.22, oak(), LOG)
  for (const z of [-2.2, -1, 1, 2.2]) k.box('wood', 0, 0.52, z, 2.1, 0.2, 0.2, oak(), HEWN)
  for (const z of [-1.9, 1.9]) k.bar('metal', [[-1.6, 0.46, z], [1.6, 0.46, z]], 0.08, 0.08, s.iron, { ends: true })
  k.bar('metal', [[-1.16, axle, 0], [1.16, axle, 0]], 0.17, 0.17, s.worn, { bevel: 0.05, ends: true })
  // the trough, its boards polished by the sling
  for (let i = 0; i < 4; i++) k.box('wood', -0.375 + i * 0.25, 0.72, -0.75, 0.235, 0.05, 3.1, mix(s.oak, i % 2 ? s.dark : 0xffffff, i % 2 ? 0.25 : 0.1))
  for (const a of SIDES) k.box('wood', a * 0.54, 0.72, -0.75, 0.07, 0.17, 3.1, oak())
  // the winch: a drum with its rope, two wheels of hand spikes
  for (const a of SIDES) {
    k.box('wood', a * 0.92, 0.75, -1.75, 0.13, 0.52, 0.32, oak(), HEWN)
    k.box('metal', a * 0.92, 1.24, -1.75, 0.15, 0.06, 0.36, s.iron, { bevel: 0.015, under: true })
    for (let i = 0; i < 4; i++) {
      const t = (i * Math.PI) / 2 + 0.4
      k.bar('wood', [[a * 1.34, 1.08, -1.75], [a * 1.34, 1.08 + Math.cos(t) * 0.52, -1.75 + Math.sin(t) * 0.52]], 0.07, 0.07, i % 2 ? s.oak : s.dark, { ends: true })
    }
    k.box('metal', a * 1.34, 0.98, -1.75, 0.13, 0.2, 0.2, s.iron, { bevel: 0.03, under: true })
  }
  k.bar('wood', [[-1.38, 1.08, -1.75], [1.38, 1.08, -1.75]], 0.2, 0.2, s.dark, { bevel: 0.058, ends: true })
  coil(k, [0, 1.08, -1.75], 0.15, 0.9, level ? 5 : 9, s, 0, 0.06)
  // the side's cloth, on a bar before the skids: the weight swings clear of it
  for (const a of SIDES) k.box('wood', a * 0.72, 0.6, 2.38, 0.09, 1.02, 0.09, oak())
  hanging(k, 0, 1.6, 2.44, 1.34, 0.86, faction)
  return done(k)
}

/** A long narrow flag that flies back from its staff. */
function pennant(k: MeshKit, x: number, top: number, faction: FactionId): void {
  const { main, accent } = FACTION_COLORS[faction]
  const kept = k.sway
  k.sway = (q) => Math.min(1, Math.max(0, -q[2]) / 0.9)
  k.grid('cloth', k.level ? 3 : 7, 2, (u, v) => [x + Math.sin(u * 5) * 0.05 * u, top - 0.42 * v * (1 - 0.8 * u) - 0.16 * u, -0.03 - u * 0.9], (u, v) => [u * 0.9, v * 0.4], [1, 0, 0], mix(main, accent, 0.12), (u) => 1 - 0.2 * u)
  k.sway = kept
}

/** The arm, its axle at the origin, the long end along -z: a mast that thins to the cup its shot lies in. */
export function arm(faction: FactionId, level = 0): Made {
  const k = new MeshKit(level)
  const s = STUFF[faction]
  const { arm: long, short } = TREBUCHET
  const n = level ? 6 : 8
  loft(k, 'wood', [[short + 0.12, round(0.21, n)], [0.3, round(0.245, n)], [-0.5, round(0.235, n)], [-2.4, round(0.17, n)], [-long + 0.1, round(0.1, n)]], mix(s.oak, s.dark, 0.2))
  // a second spar scarfed on below, where the strain is greatest
  k.bar('wood', [[0, -0.25, 0.95], [0, -0.265, -0.2], [0, -0.2, -2.2]], 0.24, 0.13, s.dark, { bevel: 0.03, ends: true })
  for (const [z, r] of [[1.1, 0.24], [0.42, 0.27], [-0.42, 0.265]] as const) loft(k, 'metal', [[z - 0.06, round(r, n)], [z + 0.06, round(r, n)]], s.iron)
  for (const [z, r] of [[-1.15, 0.25], [-2.05, 0.225], [-3.2, 0.16]] as const) coil(k, [0, r > 0.2 ? -0.03 : 0, z], r, 0.34, level ? 3 : 6, s, 2, 0.04)
  // where the weight hangs: a fork and its pin
  for (const a of SIDES) k.box('metal', a * 0.27, -0.13, short, 0.06, 0.26, 0.34, s.iron, { bevel: 0.015, under: true })
  k.bar('metal', [[-0.42, 0, short], [0.42, 0, short]], 0.09, 0.09, s.worn, { bevel: 0.02, ends: true })
  cup(k, s, long)
  return done(k)
}

/** The leather cup at the arm's end: wound down, it holds its shot upright. */
function cup(k: MeshKit, s: Stuff, long: number): void {
  // (up, as the arm lies wound down)
  const c = Math.cos(TREBUCHET.cocked)
  const n = -Math.sin(TREBUCHET.cocked)
  const r = 0.52
  const at = (u: number, v: number, grow: number): V3 => {
    const a = u * 2 * Math.PI
    const t = v * 1.25
    const across = Math.sin(t) * (r + grow)
    const up = r - Math.cos(t) * (r + grow) - 0.05
    const x = Math.cos(a) * across
    const f = Math.sin(a) * across
    return [x, up * c - f * n, -long + 0.06 + up * n + f * c]
  }
  const m = k.level ? 8 : 14
  const leather = mix(s.hide, 0x1d1712, 0.25)
  for (const [grow, side] of [[0, 1], [0.035, -1]] as const) k.grid('wood', m, k.level ? 2 : 4, (u, v) => at(u, 0.02 + v * 0.98, grow), (u, v) => [u * 3, v * 0.6], [0, side * c, side * n], leather, () => (side > 0 ? 0.7 : 1))
  // straps under it, and a ring round its mouth
  for (let i = 0; i < 4; i++) k.bar('metal', [0.04, 0.4, 0.75, 1].map((v) => at(i / 4 + 0.125, v, 0.05)), 0.055, 0.03, s.iron)
  k.bar('metal', Array.from({ length: m + 1 }, (_, i) => at(i / m, 1, 0.02)), 0.05, 0.06, s.iron)
}

/** The weight under the short end: a chest of planks full of stones, shut and banded. Its pin is at the origin. */
export function weight(faction: FactionId, level = 0): Made {
  const k = new MeshKit(level)
  const s = STUFF[faction]
  const rng = makeRng(47)
  const [w, d, low, high] = [1.15, 1.05, -1.5, -0.68]
  for (const a of SIDES) {
    k.bar('metal', [[a * 0.36, 0.06, 0], [a * 0.36, -0.2, 0], [a * 0.48, high, 0]], 0.07, 0.1, s.iron, { ends: true })
    for (let i = 0; i < 4; i++) {
      const y = low + ((high - low) * i) / 4
      const h = (high - low) / 4 - 0.012
      k.box('wood', a * (w / 2 - 0.04), y, 0, 0.08, h, d, mix(s.oak, s.dark, rng()), { under: true })
      k.box('wood', 0, y, a * (d / 2 - 0.04), w - 0.16, h, 0.08, mix(s.oak, s.dark, rng()), { under: true })
    }
    for (const e of SIDES) {
      k.box('metal', a * (w / 2 - 0.03), low - 0.02, e * (d / 2 - 0.03), 0.13, high - low + 0.05, 0.13, s.iron, { bevel: 0.015, under: true })
      for (const y of [low + 0.12, high - 0.1]) bolt(k, a * (w / 2 + 0.035), y, e * (d / 2 - 0.03), a, 0.032, s.worn)
    }
    // straps from the irons down round the bottom
    k.box('metal', a * (w / 2 + 0.012), low, 0, 0.035, high - low, 0.14, s.iron, { under: true })
  }
  k.box('wood', 0, low - 0.01, 0, w - 0.05, 0.06, d - 0.05, s.dark, { under: true })
  k.box('metal', 0, low - 0.045, 0, w + 0.06, 0.035, 0.14, s.iron, { under: true })
  for (let i = 0; i < 4; i++) k.box('wood', 0, high, (i - 1.5) * (d / 4), w + 0.05, 0.07, d / 4 - 0.012, mix(s.oak, s.dark, rng()), { under: true })
  return done(k)
}

/** Every part, for the tests' sums. */
export const parts = (f: FactionId, level = 0): { ram: Made[]; trebuchet: Made[] } => ({
  ram: [carriage(f, level), trunk(f, level), ...SLINGS.at.map(() => ({ wood: sling(f, level) })), ...WHEELS.ram.at.map(() => wheel(f, level))],
  trebuchet: [trestle(f, level), arm(f, level), weight(f, level), ...WHEELS.trebuchet.at.map(() => wheel(f, level))],
})

// The shapes on the horizon: pure numbers from an angle and a look. Every function closes on itself after a full turn.
import type { FactionId } from '../../bases/core/types.ts'
import { FACTION_SKIES } from '../../game/faction-sky.ts'
import { valueNoise } from '../../game/terrain.ts'
import { makeRng } from '../../bases/core/util.ts'
import { CONES, INLETS, SADDLE, TOWERS, VISTAS, type Range, type Veil } from './looks.ts'

const TURN = Math.PI * 2
const clamp = (v: number): number => Math.min(1, Math.max(0, v))
const smooth = (from: number, to: number, v: number): number => {
  const t = clamp((v - from) / (to - from))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, k: number): number => a + (b - a) * k

/** From one angle to another the short way round, -PI..PI. */
export function between(from: number, to: number): number {
  const d = (((to - from) % TURN) + TURN) % TURN
  return d > Math.PI ? d - TURN : d
}

/** Noise on a circle, -1..1: `wave` is the circle's radius in noise cells. */
const round = (a: number, wave: number, seed: number): number => valueNoise(Math.sin(a) * wave + seed * 13.7, Math.cos(a) * wave - seed * 5.3)

/** Sharp crests between round valleys, 0..1. */
function crests(a: number, wave: number, seed: number, octaves: number): number {
  let sum = 0
  let all = 0
  for (let i = 0, amp = 1; i < octaves; i++, amp *= 0.5) {
    const v = 1 - Math.abs(round(a, wave * 2.1 ** i, seed + i * 3.1))
    sum += v * v * amp
    all += amp
  }
  return sum / all
}

/** Flat for most of a step, then up in one pull. */
export function stepped(v: number, steps: number, flat: number): number {
  const u = clamp(v) * steps
  const i = Math.floor(u)
  return (i + smooth(flat, 1, u - i)) / steps
}

/** How much of a crest is left in front of the faction's own sun, `SADDLE.keep`..1. */
export function saddle(faction: FactionId, a: number): number {
  const d = between((FACTION_SKIES[faction].sunAzimuth * Math.PI) / 180, a) / SADDLE.half
  return 1 - (1 - SADDLE.keep) * Math.exp(-d * d)
}

/** One fire mountain's outline at `d`, how far out along its slope (0 the middle, 1 its foot), as a share of its height. */
export function coneShape(d: number, ragged: number): number {
  // hollow flanks, cut off where the crater is, whose far lip stands in the gap
  const slope = Math.max(0, 1 - d) ** 1.75 / 0.87 ** 1.75
  const lip = 0.955 + ragged * 0.045 - 0.075 * smooth(0.11, 0.03, d)
  return Math.min(slope, lip)
}

/** How high a range stands at an angle, as a slope over the horizon. */
export function crestAt(faction: FactionId, r: Range, a: number): number {
  const { lo, hi, wave, seed } = r
  const span = hi - lo
  const fine = round(a, wave * 14, seed + 40)
  let h: number
  switch (r.kind) {
    case 'cones': {
      h = lo + span * crests(a, wave, seed, 4)
      for (const c of CONES) h = Math.max(h, c.high * coneShape(Math.abs(between(c.angle, a)) / c.wide, fine))
      break
    }
    case 'fjord': {
      // pointed, and never the same height twice
      h = lo + span * crests(a, wave, seed, 5) ** 1.5 * (0.72 + 0.4 * Math.abs(round(a, wave * 0.6, seed + 9)))
      h += span * 0.1 * crests(a, wave * 9, seed + 5, 2)
      // sheer walls down to the water
      for (const { angle, half } of INLETS) {
        const d = Math.abs(between(angle, a)) + fine * 0.03
        h *= mix(0.05, 1, smooth(half * 0.8, half * 1.2, d) * (0.72 + 0.28 * smooth(half * 1.2, half * 2.6, d)))
      }
      break
    }
    case 'ice':
      // blocks tilted against each other: teeth, with long flat floes between them
      h = lo + span * (smooth(0.45, 0.95, crests(a, wave * 0.3, seed, 2)) * (0.35 + 0.65 * Math.abs(round(a, wave * 2.4, seed + 3))))
      break
    case 'mesa': {
      const v = clamp(0.5 + round(a, wave, seed) * 0.72 + round(a, wave * 2.6, seed + 7) * 0.22)
      h = lo + span * stepped(v, 4, 0.92) + span * 0.018 * fine
      break
    }
    case 'terrace': {
      const v = clamp(crests(a, wave, seed, 3) * 1.12 - 0.08)
      h = lo + span * mix(v, stepped(v, 7, 0.5), 0.75)
      break
    }
    case 'alp':
      h = lo + span * clamp(crests(a, wave, seed, 5) ** 1.35 * (0.8 + 0.35 * round(a, wave * 0.7, seed + 2)) + 0.05 * crests(a, wave * 9, seed, 2))
      break
    default:
      h = lo + span * (crests(a, wave, seed, 4) * 0.9 + 0.1 * Math.abs(fine))
  }
  // (what is low anyway stays: only what would stand before the sun gives way)
  return h * mix(1, saddle(faction, a), smooth(0.05, 0.14, h))
}

export interface VistaData {
  position: Float32Array
  /** red, green, blue as they are lit, and how clear the air before it is: 1 none of the far haze, 0 all of it */
  color: Uint8Array
  /** molten rock, 0..255, and which bands run round the rock (`BANDS`) */
  extra: Uint8Array
  index: Uint32Array
}

/** Drawn point by point, for they are finer than the mesh: a mesa's level beds, a terrace's shelves. */
export const BANDS = { none: 0, beds: 128, shelves: 255 } as const

/** Points round, and rows up each face (a share of its height). `foot`: how far below the horizon it goes on. */
export const MESH = { columns: 640, rows: [0, 0.16, 0.31, 0.45, 0.58, 0.7, 0.81, 0.9, 0.96, 1], foot: -0.14, far: 500 } as const

/** The sheer and the sloping parts of a face: how far back (m) each row lies, for the light on it. */
const FACE: Record<Range['kind'], { back: number; spur: number; spurs: number; lean: number }> = {
  ridge: { back: 60, spur: 40, spurs: 3, lean: 1 },
  cones: { back: 90, spur: 16, spurs: 5, lean: 1.4 },
  fjord: { back: 40, spur: 46, spurs: 3.4, lean: 1 },
  ice: { back: 14, spur: 9, spurs: 1.6, lean: 1 },
  mesa: { back: 26, spur: 26, spurs: 4, lean: 3 },
  terrace: { back: 80, spur: 34, spurs: 2.6, lean: 1 },
  alp: { back: 105, spur: 38, spurs: 3.4, lean: 1 },
}

const rgb = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]

/** Molten rock at a spot on the fire mountains: the crater's lip, and runs down from it. 0..1 */
export function lavaAt(a: number, share: number): number {
  let hot = 0
  for (const c of CONES) {
    if (!c.smoke) continue
    const d = between(c.angle, a) / c.wide
    if (Math.abs(d) > 0.4) continue
    hot = Math.max(hot, smooth(0.9, 1, share) * smooth(0.12, 0.05, Math.abs(d)) * c.smoke)
    for (const [at, end] of [[-0.05, 0.62], [0.075, 0.42]] as const) {
      const run = at * (1 + (1 - share) * 2.2) + 0.018 * Math.sin(share * 19 + c.angle * 5)
      hot = Math.max(hot, smooth(0.026, 0.006, Math.abs(d - run)) * smooth(end, end + 0.2, share) * 0.85 * c.smoke)
    }
  }
  return hot
}

/** The colour of a range at a spot: its rock, and what lies on it. */
export function paint(r: Range, a: number, share: number, slope: number, out: [number, number, number]): void {
  const foot = rgb(r.foot)
  const top = rgb(r.crest)
  const cover = rgb(r.cover)
  const patch = round(a, r.wave * 6, r.seed + share * 2.2 + 20)
  let covered = 0
  const tone = 1 + patch * 0.12
  if (r.kind === 'alp') covered = smooth(0.42, 0.72, share + patch * 0.2) * smooth(r.lo, r.lo + (r.hi - r.lo) * 0.45, slope)
  else if (r.kind === 'fjord') covered = smooth(0.48, 0.8, share + patch * 0.3)
  else if (r.kind === 'ice') covered = smooth(0.55, 0.9, share)
  else if (r.kind === 'cones') covered = smooth(0.1, 0.5, patch) * 0.6
  else if (r.kind === 'mesa') covered = share < 0.25 ? 0.4 : share > 0.98 ? 0.5 : 0
  else if (r.kind === 'terrace') covered = 0.55 + patch * 0.35
  else covered = smooth(0.7, 1, share) * 0.4
  for (let i = 0; i < 3; i++) out[i] = clamp((mix(mix(foot[i], top[i], share), cover[i], covered) * tone) / 255) * 255
}

/** The whole horizon of a faction, all in one mesh, far to near. */
export function layVista(faction: FactionId): VistaData {
  const { ranges } = VISTAS[faction]
  const { columns, rows, far } = MESH
  const position: number[] = []
  const color: number[] = []
  const extra: number[] = []
  const index: number[] = []
  const c: [number, number, number] = [0, 0, 0]
  const point = (a: number, slope: number, r: number, clear: number, hot: number, bands: number): void => {
    position.push(Math.sin(a) * r, slope * r, Math.cos(a) * r)
    color.push(Math.round(c[0]), Math.round(c[1]), Math.round(c[2]), Math.round(clamp(clear) * 255))
    extra.push(Math.round(hot * 255), bands)
  }
  ranges.forEach((r, layer) => {
    const start = position.length / 3
    const face = FACE[r.kind]
    const bands = r.kind === 'mesa' ? BANDS.beds : r.kind === 'terrace' ? BANDS.shelves : BANDS.none
    const crest = Float32Array.from({ length: columns }, (_, i) => crestAt(faction, r, (i / columns) * TURN))
    // a row of its own under the horizon, then up the face
    for (const share of [-1, ...rows]) {
      const up = Math.max(0, share)
      for (let i = 0; i < columns; i++) {
        const a = (i / columns) * TURN
        const slope = share < 0 ? MESH.foot : crest[i] * up
        const spur = crests(a + 0.05 * Math.sin(up * 4 + a * 9), r.wave * face.spurs, r.seed + 60, 3)
        // ribs and hollows of their own at every height
        const rib = valueNoise(Math.sin(a) * r.wave * 11 + up * 5.3, Math.cos(a) * r.wave * 11 - up * 4.1 + r.seed)
        const out = far + face.back * up ** (1 / face.lean) - face.spur * (spur * (1 - up * 0.85) + rib * 0.22)
        paint(r, a, up, slope, c)
        // the air is thickest low down, wherever that is on the face
        const low = smooth(0.16, 0, slope)
        // (and all there is at the horizon itself, where the scene's own ground runs out)
        point(a, slope, out, up === 0 ? 0 : 1 - mix(r.haze[0], r.haze[1], low), r.kind === 'cones' ? lavaAt(a, up) : 0, bands)
      }
    }
    // from the top down, for the lower rows lie nearer
    for (let j = rows.length - 1; j >= 0; j--) for (let i = 0; i < columns; i++) {
      const p = start + j * columns + i
      const q = start + j * columns + ((i + 1) % columns)
      index.push(p, p + columns, q, q, p + columns, q + columns)
    }
    if (faction === 'stone') for (const t of TOWERS) if (t.range === layer) tower(t, r)
  })

  function tower(t: (typeof TOWERS)[number], r: Range): void {
    const on = Math.min(crestAt(faction, r, t.angle - 0.012), crestAt(faction, r, t.angle), crestAt(faction, r, t.angle + 0.012)) - 0.004
    const wide = t.high * 0.2
    const stone = rgb(r.crest)
    const clear = 1 - r.haze[0]
    // [to the side, up] in shares; the shaft leans in, one side of its crown has come down, a bit of curtain wall is left
    const shaft: [number, number][] = [[-1.25, 0], [1.25, 0], [1, 0.72], [-1, 0.72]]
    const crown: [number, number][] = [[-1.35, 0.72], [1.35, 0.72], [1.35, 0.86], [-1.35, 0.86]]
    const teeth: [number, number][][] = [
      [[-1.35, 0.86], [-0.75, 0.86], [-0.75, 1], [-1.35, 0.97]],
      [[-0.3, 0.86], [0.35, 0.86], [0.2, 0.96], [-0.3, 0.99]],
    ]
    const wall: [number, number][] = [[1.1, 0], [4.2, 0], [3.4, 0.16], [1.1, 0.4]]
    const parts: [typeof shaft, number][] = [[wall, 0.72], [shaft, 0.86], [crown, 0.96], ...teeth.map((x): [typeof shaft, number] => [x, 0.96])]
    for (const [quad, tone] of parts) {
      const at = position.length / 3
      for (const [x, y] of quad) {
        for (let i = 0; i < 3; i++) c[i] = stone[i] * tone * (0.82 + 0.18 * y)
        point(t.angle + x * wide * t.fallen, on + y * t.high, far - 4 - Math.abs(x) * 1.5, clear, 0, BANDS.none)
      }
      index.push(at, at + 1, at + 2, at, at + 2, at + 3)
    }
  }

  return { position: Float32Array.from(position), color: Uint8Array.from(color), extra: Uint8Array.from(extra), index: Uint32Array.from(index) }
}

/** The smoke, mist and cloud before it, the same every time. */
export function layVeils(faction: FactionId): Veil[] {
  const { banks } = VISTAS[faction]
  const rng = makeRng(8101 + faction.length * 37 + faction.charCodeAt(0))
  const from = ([a, b]: [number, number]): number => mix(a, b, rng())
  const out: Veil[] = Array.from({ length: banks.count }, (_, i) => ({
    plume: 0,
    angle: ((i + rng() * 0.8) / banks.count) * TURN,
    low: from(banks.low), half: from(banks.half), high: from(banks.high), thick: from(banks.thick),
    drift: banks.drift * (0.6 + rng() * 0.8),
  }))
  if (faction === 'flame') {
    const cones = VISTAS.flame.ranges[1]
    for (const c of CONES) if (c.smoke) {
      out.push({ plume: 1, angle: c.angle, low: crestAt(faction, cones, c.angle) - 0.012, half: 0.2 + c.wide * 0.35, high: 0.22 + c.high * 0.75, thick: c.smoke, drift: 0 })
    }
  }
  return out
}

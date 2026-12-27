// Pure: where each arena's four gates stand, how large, and what they may cost. Metres; an angle is x = sin a, z = cos a.
import type { FactionId } from '../../bases/core/index.ts'
import { arenaPools, arenaProps, meadowSolids, propCircles, toriiPosts } from '../../game/arena-set.ts'
import type { MapDef } from '../../game/map-defs.ts'
import { ruinAt } from '../../game/ruins.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { trialLayout } from '../../game/trial-field.ts'
import { BOWL, LANE } from '../arena-coliseum-v2/plan.ts'
import { SIDES } from '../arena-crowd-atmosphere/rules.ts'

export const MODES = ['duel', 'trial', 'trial2'] as const

/** The gate as it is carved, before an arena makes it larger: its middle at x = 0, its back at z = 0, the court at +z. */
export const GATE = {
  /** half the way through (the coliseum's barred arch behind it is 1.5), and the outer edge of its piers */
  half: 1.75, pier: 3.05,
  /** where the arch leaves the piers, the frieze, the cornice's top, and the highest a crest may reach */
  spring: 3.85, frieze: 7.05, cornice: 7.95, top: 13.6,
  deep: 1.5,
  /** how far everything goes on under the ground */
  under: 1.6,
} as const

/** A landmark: half its foot, and the highest it may reach. */
export const LANDMARK = { half: 0.78, top: 8.2 } as const

/** One arena: gates `out` metres from the middle, turned by `lean` from the axes, `scale` times as large; the landmarks at
 *  (`x`, `z`) before each, left and right. `clear`: nothing of ours stands nearer to the middle than this, for the camera
 *  goes there behind a fighter at the edge. `seek`: open ground, so a gate may move a little for a pool or a tree. */
export interface Arena {
  readonly out: number
  readonly lean: number
  readonly scale: number
  readonly x: number
  readonly z: number
  readonly clear: number
  /** where the fighters' ground ends */
  readonly court: number
  readonly seek: boolean
}

/** How far out a landmark stands at the corners of the coliseum's ways in. */
const CORNER = 31.4

export const ARENAS: Readonly<Record<string, Arena>> = {
  // before the coliseum's own four gates, the landmarks in the court where the stands begin
  'ruined-plain': { out: BOWL.wall - 0.05, lean: 0, scale: 1, x: Math.sin(LANE) * CORNER, z: BOWL.wall - 0.05 - Math.cos(LANE) * CORNER, clear: 30, court: 22, seek: false },
  // beyond the broken precinct wall, where it is open
  'drowned-field': { out: 47, lean: Math.PI / 4, scale: 1.3, x: 6.6, z: 1.4, clear: 40, court: 27, seek: true },
  // past the end of the river bed, which is 60 m from the middle
  'tide-meadow': { out: 73, lean: Math.PI / 4, scale: 1.8, x: 6.6, z: 1.4, clear: 66, court: 60, seek: true },
}

export interface Site {
  readonly faction: FactionId
  readonly a: number
  readonly out: number
  readonly x: number
  /** the ground's height at its middle */
  readonly y: number
  readonly z: number
}

type Circle = { x: number; z: number; r: number }

/** A gate's three footprints in the world, as circles. */
export function footprints(arena: Arena, a: number, out: number): Circle[] {
  const [s, c, k] = [Math.sin(a), Math.cos(a), arena.scale]
  const at = (x: number, z: number, r: number): Circle => ({ x: s * (out - z * k) + c * x * k, z: c * (out - z * k) - s * x * k, r: r * k })
  return [at(-2.4, 0.75, 1.1), at(2.4, 0.75, 1.1), at(-arena.x, arena.z, LANDMARK.half), at(arena.x, arena.z, LANDMARK.half)]
}

/** What has to be free of anything tall for a gate to be seen whole, as circles: the look at it from the court's edge, as
 *  wide as the gate; and a little way behind it, as wide as the way through, so that sky shows in the arch. */
export function sightline(arena: Arena, a: number, out: number): Circle[] {
  const k = arena.scale
  const line: Circle[] = []
  const add = (at: number, r: number): void => void line.push({ x: Math.sin(a) * at, z: Math.cos(a) * at, r })
  for (let at = arena.court; at < out - GATE.deep * k; at += 2) add(at, (GATE.pier - 0.4) * k * (at / out))
  for (let i = 1; i <= 4; i++) add(out + i * 3 * k, GATE.half * k)
  return line
}

/** What already stands on open ground: props, pools, trees, fences, outcrops. */
function taken(def: MapDef): Circle[] {
  return [
    ...arenaProps(def).flatMap(propCircles),
    ...(def.meadow ? meadowSolids() : [...toriiPosts(), ...trialLayout().props.map((p) => ({ x: p.x, z: p.z, r: p.kind === 'fence' ? 1.6 : 0.6 }))]),
    ...arenaPools(def), // (last: `gateSites` tells them from what stands up)
  ]
}

/** the least clear ground round a gate's feet (m), and where a gate on open ground looks for its place */
const ROOM = 0.6
const SEEK = { turn: 0.04, turns: 13, back: [0, 1.5, 3, 4.5] } as const

/** The four gates of an arena, the same every time; none on a map without any. */
export function gateSites(def: MapDef): Site[] {
  const arena = ARENAS[def.id]
  if (!arena) return []
  const things = arena.seek ? taken(def) : []
  // (a pool may lie in the way through: it hides nothing)
  const tall = arena.seek ? things.slice(0, things.length - arenaPools(def).length) : []
  const least = (mine: readonly Circle[], others: readonly Circle[]): number => {
    let room = Infinity
    for (const f of mine) for (const t of others) room = Math.min(room, Math.hypot(f.x - t.x, f.z - t.z) - f.r - t.r)
    return room
  }
  /** how good a spot is: the room round its feet, and in the look at it; -Infinity where it cannot stand */
  const worth = (a: number, out: number): number => {
    const feet = footprints(arena, a, out)
    const free = feet.some((f) => ruinAt(f.x, f.z, f.r)) ? -Infinity : least(feet, things)
    return free < ROOM ? -Infinity : Math.min(free, ROOM + least(sightline(arena, a, out), tall))
  }
  return SIDES.map((faction, i) => {
    let a = arena.lean + (i * Math.PI) / 2
    let { out } = arena
    if (arena.seek) {
      // nearest first: the first spot that is free all round, else the best there is
      let best = -Infinity
      const from = a
      search: for (let i = 0; i <= SEEK.turns; i++) for (const side of i ? [1, -1] : [1]) for (const back of SEEK.back) {
        const good = worth(from + side * i * SEEK.turn, arena.out + back)
        if (good <= best) continue
        best = good
        a = from + side * i * SEEK.turn
        out = arena.out + back
        if (good >= ROOM) break search
      }
    }
    const [x, z] = [Math.sin(a) * out, Math.cos(a) * out]
    return { faction, a, out, x, y: surfaceAt(x, z), z }
  })
}

/** The most an arena's gates may cost: triangles of all four, and draw calls (one a gate, none for a gate out of view). */
export const BUDGET = { triangles: { full: 44000, lite: 18000 }, calls: 4 } as const

export interface Look {
  /** cut stone, its lighter dressed blocks, and what shows in the joints */
  readonly stone: number
  readonly dressed: number
  readonly joint: number
  /** cast bronze, and its polished parts */
  readonly bronze: number
  readonly bright: number
  /** the coloured inlay */
  readonly inlay: number
}

/** Sunlit stone and bronze: four quarries, four alloys. */
export const LOOKS: Readonly<Record<FactionId, Look>> = {
  stone: { stone: 0xc9b88e, dressed: 0xe0d2ac, joint: 0x4b4232, bronze: 0xa9773c, bright: 0xd9a653, inlay: 0x2f6a35 },
  tide: { stone: 0xc4d3da, dressed: 0xdbe6e9, joint: 0x4a5a64, bronze: 0x5f9c92, bright: 0xc9a262, inlay: 0x1c5596 },
  flame: { stone: 0x7b5a4e, dressed: 0xa77a64, joint: 0x2a1c19, bronze: 0xb4632e, bright: 0xd08c38, inlay: 0x8e2016 },
  gale: { stone: 0xcbbd9d, dressed: 0xe0d4b8, joint: 0x6d604a, bronze: 0xc9983f, bright: 0xdfb55c, inlay: 0x2f7d78 },
}

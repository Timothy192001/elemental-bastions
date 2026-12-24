// Where everything of the hub is: the solids, the decks and the stations of a home city, as plain numbers in the world's
// own frame (pure: no DOM, no three.js). `matchCitySite` is the walled city the game already draws for a faction; any
// other city can hand over a `HubSite` of its own.
import { CITY, at, cityLots, gateHouses, hugSpots, landmarks, palaceSpot, wallRuns, wallTowerAngles } from '../../../game/base-plan.ts'
import { type PropKind as CityPropKind, plazaLanterns, propSpots } from '../../../game/city-props.ts'
import { LAYOUTS } from '../../../game/elements.ts'
import { surfaceAt } from '../../../game/footsteps.ts'
import { heightAt } from '../../../game/terrain.ts'
import { type FactionId, toElement } from '../../core/index.ts'
import type { Deck, HubSolid, HubSurface } from './ground.ts'
import type { StationId } from './stations.ts'

export type PropKind =
  | 'sign' | 'guide' | 'stall' | 'forge' | 'anvil' | 'weapon-rack' | 'dummy' | 'arch' | 'war-table' | 'army-banner' | 'spears' | 'crates'

/** Something the hub adds to the city. `yaw` is the way its front faces. */
export interface HubProp {
  kind: PropKind
  x: number
  z: number
  yaw: number
  /** 0, 1, 2 ...: which of several alike (colours, small turns) */
  n: number
  /** whose board a sign carries */
  station?: StationId
}

/** Where a station is walked up to. A station may have several (the stairs have a foot and a head). */
export interface StationSpot {
  /** unique; the station's id where there is only one */
  key: string
  station: StationId
  /** the middle of the light ring; `y` over the city's floor */
  x: number
  y: number
  z: number
  /** its size (m): standing in it opens the panel */
  ring: number
  /** where the prompt floats */
  prompt: { x: number; y: number; z: number }
  /** the way a visitor faces */
  yaw: number
  /** another verb than the station's own */
  verb?: string
  /** instead of a panel: the way it walks you, point by point */
  route?: readonly (readonly [number, number])[]
}

/** A straight flight of stairs between two rails, drawn from its slope. */
export interface HubStairs {
  from: readonly [number, number]
  dir: readonly [number, number]
  run: number
  rise: number
  half: number
  rail: number
}

/** A stretch of the wall's walk: a chord `len` long whose middle is `x, z`; `yaw` points out of the city. */
export interface WallWalk {
  x: number
  z: number
  yaw: number
  len: number
  y: number
  depth: number
}

/** A straight stretch of railing along the walk; `yaw` is across it. */
export interface WalkRail {
  x: number
  z: number
  yaw: number
  len: number
  y: number
}

export interface HubSite {
  faction: FactionId
  /** the world's height of the city's floor */
  floorY: number
  center: { x: number; z: number }
  spawn: { x: number; z: number; yaw: number }
  solids: readonly HubSolid[]
  decks: readonly Deck[]
  spots: readonly StationSpot[]
  props: readonly HubProp[]
  stairs: HubStairs | null
  walks: readonly WallWalk[]
  rails: readonly WalkRail[]
  /** the war gate's doorway, for a door (null: the city has its own) */
  gate: { x: number; z: number; yaw: number } | null
  /** what the floor is made of there (stairs and walls know their own) */
  surfaceAt(x: number, z: number): HubSurface
}

const DEG = Math.PI / 180

/** An upright box turned by `yaw`: `w` across, `d` along the way it faces. */
export function turnedBox(x: number, z: number, yaw: number, w: number, d: number, height?: number, low = false): HubSolid {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const p = (lx: number, lz: number): [number, number] => [x + c * lx + s * lz, z - s * lx + c * lz]
  const [hw, hd] = [w / 2, d / 2]
  return { kind: 'poly', points: [p(-hw, -hd), p(hw, -hd), p(hw, hd), p(-hw, hd)], height, low }
}

export function roundPost(x: number, z: number, r: number, height?: number, sides = 10): HubSolid {
  const R = r / Math.cos(Math.PI / sides)
  return { kind: 'poly', points: Array.from({ length: sides }, (_, i) => [x + Math.sin((i / sides) * 2 * Math.PI) * R, z + Math.cos((i / sides) * 2 * Math.PI) * R] as const), height }
}

/** What each added thing takes up: across, deep, high (m). */
export const PROP_SIZE: Readonly<Record<PropKind, { w: number; d: number; h: number }>> = {
  sign: { w: 0.34, d: 0.34, h: 2.7 },
  guide: { w: 0.4, d: 0.4, h: 3.3 },
  stall: { w: 2.3, d: 1.3, h: 2.7 },
  forge: { w: 1.9, d: 1.4, h: 2.9 },
  anvil: { w: 0.8, d: 0.5, h: 0.95 },
  'weapon-rack': { w: 1.7, d: 0.5, h: 1.7 },
  dummy: { w: 0.5, d: 0.5, h: 1.8 },
  arch: { w: 6.8, d: 0.9, h: 6 },
  'war-table': { w: 2.2, d: 1.3, h: 0.95 },
  'army-banner': { w: 0.4, d: 0.4, h: 5.4 },
  spears: { w: 1.4, d: 0.5, h: 2.3 },
  crates: { w: 1.1, d: 0.9, h: 1.1 },
}
/** half the arch's way through, and how thick its posts are (m) */
export const ARCH = { half: 2.5, post: 0.9 } as const

export function propSolids(p: HubProp): HubSolid[] {
  const s = PROP_SIZE[p.kind]
  if (p.kind !== 'arch') return [{ ...turnedBox(p.x, p.z, p.yaw, s.w, s.d, s.h), thin: s.w < 1.2 }]
  const off = ARCH.half + ARCH.post / 2
  return [-1, 1].map((side) => turnedBox(p.x + Math.cos(p.yaw) * off * side, p.z - Math.sin(p.yaw) * off * side, p.yaw, ARCH.post, ARCH.post, s.h))
}

/** What the match city's own dressing takes up (m across, high). Thin things on lines are walked round, not through. */
const CITY_PROP: Record<CityPropKind, [number, number, number]> = {
  barrel: [0.8, 0.8, 1],
  crate: [0.95, 0.95, 1],
  cart: [1.5, 2.4, 1.4],
  rack: [1.8, 0.6, 1.6],
  stall: [2.4, 1.6, 2.4],
  fence: [2.2, 0.3, 1.1],
  laundry: [2.6, 0.3, 2],
  scaffold: [3.4, 1.5, 5],
}

/** The hub's own numbers in a match city: angles in degrees from the gate (+ = to the right of somebody facing it),
 *  distances in metres from the middle. */
export const PLAN = {
  spawn: 8.4,
  ring: 1.5,
  /** a sign stands beside its ring, the prompt over it */
  promptY: 3.15,
  stairs: { deg: 90, from: 13.3, half: 1.9, rail: 0.3, railH: 0.95 },
  /** the walk on the wall between two towers: inner and outer edge, and how far round it goes either way (degrees) */
  walk: { in: 41.9, out: 45.5, span: 14, pieces: 8, railH: 0.95 },
  /** how high the planks lie over the wall's top: level with the drawn coping (m) */
  over: { earth: 1.15, fire: 0.4, air: 1.95, water: 1.85 },
} as const

/** The walled city the game draws for a faction (`buildWorld`), with the hub's stations in its streets. */
export function matchCitySite(faction: FactionId): HubSite {
  const el = toElement(faction)
  const lay = LAYOUTS[el]
  const { yaw } = lay
  /** `deg` round from the gate, `r` m from the middle */
  const go = (deg: number, r: number): { x: number; z: number; a: number } => {
    const a = yaw + deg * DEG
    const p = at(a, r)
    return { x: lay.x + p.x, z: lay.z + p.z, a }
  }
  const wallH = CITY.wallH[el]
  const top = wallH + PLAN.over[el]
  const solids: HubSolid[] = []
  const decks: Deck[] = []
  const props: HubProp[] = []
  const spots: StationSpot[] = []
  const walks: WallWalk[] = []
  const rails: WalkRail[] = []

  // --- the wall: straight pieces between the towers; where the walk is, its top is a floor ---
  const S = PLAN.stairs
  const W = PLAN.walk
  const mid = yaw + S.deg * DEG
  const off = (a: number): number => Math.abs(Math.atan2(Math.sin(a - mid), Math.cos(a - mid))) / DEG
  const thick = CITY.wallThick + 1.5
  for (const run of wallRuns(yaw)) {
    const n = Math.ceil(((run.a1 - run.a0) * CITY.wallR) / 4.4)
    const da = (run.a1 - run.a0) / n
    for (let i = 0; i < n; i++) {
      const a = run.a0 + da * (i + 0.5)
      if (off(a) < W.span + 1) continue
      const p = at(a, CITY.wallR)
      solids.push(turnedBox(lay.x + p.x, lay.z + p.z, a, 2 * CITY.wallR * Math.sin(da / 2) + 0.4, thick, wallH + 1))
    }
  }
  for (const a of wallTowerAngles(yaw)) {
    const p = at(a, CITY.wallR)
    solids.push(turnedBox(lay.x + p.x, lay.z + p.z, a, CITY.towerSize + 1, CITY.wallThick + 3.2, wallH + 9))
  }
  for (const h of gateHouses(yaw)) solids.push(turnedBox(lay.x + h.x, lay.z + h.z, h.a, CITY.gateHouse + 1, CITY.wallThick + 3.6, wallH + 12))
  const door = go(0, CITY.wallR)
  solids.push(turnedBox(door.x, door.z, yaw, CITY.gateHalf * 2 + 0.4, CITY.wallThick, wallH + 2.6))

  // --- the stairs up to it ---
  const foot = go(S.deg, S.from)
  const dir = [Math.sin(foot.a), Math.cos(foot.a)] as const
  const run = W.in - S.from
  const wide = S.half + S.rail
  const stairs: HubStairs = { from: [foot.x, foot.z], dir, run, rise: top, half: S.half, rail: S.rail }
  const ramp = (r: number): number => (top * (r - S.from)) / run
  const slab = (r0: number, r1: number, lat: number, w: number, height: number): HubSolid => {
    const c = go(S.deg, (r0 + r1) / 2)
    return turnedBox(c.x + Math.cos(foot.a) * lat, c.z - Math.sin(foot.a) * lat, foot.a, w, r1 - r0, height, true)
  }
  // (it runs on a little, level, under the walk's planks: no gap between the two)
  const deckBox = turnedBox(foot.x + dir[0] * (run / 2 + 0.2), foot.z + dir[1] * (run / 2 + 0.2), foot.a, S.half * 2 + 0.2, run + 0.4)
  if (deckBox.kind === 'poly') decks.push({ points: deckBox.points, y0: 0, y1: top, slope: { from: stairs.from, dir, run }, surface: 'stone' })
  const cuts = Math.round(run / 0.7)
  for (let i = 0; i < cuts; i++) {
    const r0 = S.from + (run * i) / cuts
    const r1 = S.from + (run * (i + 1)) / cuts
    // the mass under the steps, seen from the side, and the rails that keep a runner on them
    if (ramp(r0) > 0) solids.push(slab(r0, r1, 0, wide * 2, ramp(r0)))
    for (const side of [-1, 1]) solids.push(slab(r0, r1, side * (S.half + S.rail / 2), S.rail, ramp(r1) + S.railH))
  }

  // --- the walk on the wall ---
  const step = (2 * W.span) / W.pieces
  for (let i = 0; i < W.pieces; i++) {
    const deg = S.deg - W.span + step * (i + 0.5)
    const c = go(deg, (W.in + W.out) / 2)
    const chord = 2 * W.out * Math.sin((step * DEG) / 2) + 0.06
    const depth = W.out - W.in
    const slabTop = turnedBox(c.x, c.z, c.a, chord, depth, top, true)
    if (slabTop.kind === 'poly') decks.push({ points: slabTop.points, y0: top, y1: top, surface: 'wood' })
    solids.push(slabTop)
    const edge = go(deg, W.out + 0.6)
    solids.push(turnedBox(edge.x, edge.z, c.a, chord + 0.3, 1.2, top + 1))
    walks.push({ x: c.x, z: c.z, yaw: c.a, len: chord, y: top, depth })
    const outer = go(deg, W.out - 0.06)
    rails.push({ x: outer.x, z: outer.z, yaw: c.a, len: chord, y: top })
  }
  // the inner rail: whole beside the stairs, open where they come up
  for (const side of [-1, 1]) {
    const from = Math.asin(wide / W.in) / DEG
    const n = 4
    for (let i = 0; i < n; i++) {
      const d = from + ((W.span - from) * (i + 0.5)) / n
      const c = go(S.deg + side * d, W.in + 0.12)
      const len = 2 * W.in * Math.sin((((W.span - from) / n) * DEG) / 2) + 0.05
      solids.push(turnedBox(c.x, c.z, c.a, len, 0.24, top + W.railH, true))
      rails.push({ x: c.x, z: c.z, yaw: c.a, len, y: top })
    }
  }

  // --- the buildings and the street furniture that are drawn already ---
  solids.push(roundPost(lay.x, lay.z, 1.6, 3))
  for (const l of cityLots(el, yaw)) solids.push(turnedBox(lay.x + l.x, lay.z + l.z, l.a, l.w + 0.5, l.d + 0.5, 5.5))
  const palace = palaceSpot(yaw)
  if (el === 'air') solids.push(roundPost(lay.x + palace.x, lay.z + palace.z, CITY.palace.w / 2 + 1, 20, 16))
  else {
    solids.push(turnedBox(lay.x + palace.x, lay.z + palace.z, palace.a, CITY.palace.w + 2, CITY.palace.d + 2, 12))
    if (el !== 'water') {
      const s = go(180, CITY.palace.r - CITY.palace.d / 2 - 2)
      solids.push(turnedBox(s.x, s.z, palace.a, 4.2, 2.6, 3))
    }
    if (el === 'fire') {
      for (const side of [-1, 1]) {
        const r = CITY.palace.r - CITY.palace.d / 2 - 2.8
        const b = at(palace.a, r)
        solids.push(roundPost(lay.x + b.x + Math.cos(palace.a) * 4.2 * side, lay.z + b.z - Math.sin(palace.a) * 4.2 * side, 0.8, 2.8))
      }
    }
  }
  for (const m of landmarks(el, yaw)) for (const c of m.colliders) solids.push(roundPost(lay.x + c.x, lay.z + c.z, c.r, 9))
  for (const l of plazaLanterns(yaw)) solids.push({ ...turnedBox(lay.x + l.x, lay.z + l.z, l.yaw, 0.8, 0.8, 2.4), thin: true })
  for (const p of propSpots(el, yaw)) {
    const [w, d, h] = CITY_PROP[p.kind]
    // (low: some stand where the stairs now rise over them)
    solids.push(turnedBox(lay.x + p.x, lay.z + p.z, p.a, w, d, h, true))
  }
  hugSpots(yaw).forEach((s, i) => {
    if (i % 2 === (el === 'fire' ? 0 : el === 'water' ? 1 : -1)) solids.push(turnedBox(lay.x + s.x, lay.z + s.z, s.a, 0.9, 0.9, 1.8, true))
  })
  /** beside the avenue: `along` from the middle to the gate, `lat` across it */
  const lane = (along: number, lat: number): { x: number; z: number } => ({
    x: lay.x + Math.sin(yaw) * along + Math.cos(yaw) * lat,
    z: lay.z + Math.cos(yaw) * along - Math.sin(yaw) * lat,
  })
  for (const side of [-1, 1]) {
    for (let s = 16; s < CITY.wallR - 8; s += 7.5) {
      const p = lane(s, side * (CITY.avenueHalf - 0.7))
      solids.push({ ...turnedBox(p.x, p.z, yaw, 0.7, 0.7, 2.3), thin: true })
    }
    const pole = lane(12.5, side * 3.2)
    solids.push({ ...turnedBox(pole.x, pole.z, yaw, 0.3, 0.3, 6), thin: true })
  }

  // --- the stations ---
  const put = (kind: PropKind, p: { x: number; z: number }, face: number, n = 0, station?: StationId): void => {
    props.push({ kind, x: p.x, z: p.z, yaw: face, n, station })
  }
  const spot = (station: StationId, p: { x: number; z: number }, face: number, sign: { x: number; z: number }, signYaw: number, more: Partial<StationSpot> = {}): void => {
    put('sign', sign, signYaw, 0, station)
    spots.push({ key: station, station, x: p.x, y: 0, z: p.z, ring: PLAN.ring, prompt: { x: sign.x, y: PLAN.promptY, z: sign.z }, yaw: face, ...more })
  }
  const back = Math.PI

  // the war gate, at the end of the avenue
  spot('war-gate', lane(36.6, 0), yaw, lane(37.6, 2.9), yaw + back)
  for (const side of [-1, 1]) put('spears', lane(39.6, side * 4.1), yaw + back, side > 0 ? 1 : 0)

  // the market, to the right of the avenue's end
  const market = go(38, 9.4)
  spot('marketplace', market, market.a, go(32, 11.9), market.a + back)
  ;[25.5, 38, 50.5].forEach((deg, n) => {
    const p = go(deg, 13.6)
    put('stall', p, p.a + back, n)
  })

  // the forge, to the left
  const smith = go(-40, 9.4)
  spot('blacksmith', smith, smith.a, go(-46.5, 11.6), smith.a + back)
  const hearth = go(-39, 13.7)
  put('forge', hearth, hearth.a + back)
  const anvil = go(-33, 11.8)
  put('anvil', anvil, anvil.a + back + 0.4)
  const rack = go(-51, 13.5)
  put('weapon-rack', rack, rack.a + back)
  put('crates', go(-28, 13.6), hearth.a + back)

  // the training yard, behind on the right
  const yard = go(125, 9.2)
  spot('training', yard, yard.a, go(133.5, 11.4), yard.a + back)
  ;[115.5, 125, 134.5].forEach((deg, n) => {
    const p = go(deg, 13.4)
    put('dummy', p, p.a + back, n)
  })

  // the war room: a table under the army's banner before the citadel's steps
  const war = go(180, 12.4)
  spot('war-room', war, war.a, go(171, 13.6), war.a + back)
  put('war-table', go(190.5, 14.3), war.a + back)
  put('army-banner', go(196.5, 14.9), war.a + back)

  // the arena's arch, over the left cross street
  const arena = go(-90, 10)
  spot('arena', arena, arena.a, go(-77, 11.4), arena.a + back)
  put('arch', go(-90, 13.4), arena.a + back)

  // the rampart stairs, over the right one: a ring at the foot and one on the wall
  const low = go(S.deg, 11)
  const high = go(S.deg, 43.7)
  const way = [low, foot, go(S.deg, W.in - 0.4), high].map((p) => [p.x, p.z] as const)
  const post = go(S.deg - 13.5, 12.6)
  spot('ramparts', low, foot.a, post, foot.a + back, { key: 'ramparts-foot', route: way })
  spots.push({
    key: 'ramparts-top', station: 'ramparts', x: high.x, y: top, z: high.z, ring: 1.2, yaw: foot.a + back,
    prompt: { x: high.x, y: top + 2.5, z: high.z }, verb: 'Walk down to the courtyard', route: [...way].reverse(),
  })

  // a finger post ahead of the spawn, one arm for each station
  put('guide', go(-24, 11.4), yaw + back)

  for (const p of props) solids.push(...propSolids(p))
  const spawn = go(0, PLAN.spawn)
  return {
    faction,
    floorY: heightAt(lay.x, lay.z),
    center: { x: lay.x, z: lay.z },
    spawn: { x: spawn.x, z: spawn.z, yaw },
    solids,
    decks,
    spots,
    props,
    stairs,
    walks,
    rails,
    gate: { x: door.x, z: door.z, yaw },
    surfaceAt(x, z) {
      // Tide's canals run down the cross street under a hand of water
      if (el === 'water') {
        const dx = x - lay.x
        const dz = z - lay.z
        const lat = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw))
        if (lat > 14 && lat < 39.5 && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < 1.2) return 'water'
      }
      return surfaceAt(x, z, () => false)
    },
  }
}

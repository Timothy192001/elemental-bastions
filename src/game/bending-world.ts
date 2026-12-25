// What Trial 2's bending does: every wall, slab, spike, jet and wave on the field, how it moves, what it blocks and
// whom it hits. Pure: no DOM, no three.js.
//
// The rules and the pictures read the same list. Every stone, sheet of ice and body of water is one `BendThing` in
// `w.things` with its own place, size, health and phase; the visuals draw exactly those, and nothing that is only
// drawn (dust, spray, splinters) can hurt anyone. Shapes made of many pieces (a row of rock spikes, a running line of
// ice) come from `rowSpikes` / `lineSpikes`, the same numbers for the drawing and for the hit.
//
// Order within a tick: cover is settled before fighters, so a wall that stands in the way takes the blow and the
// fighter behind it does not.
//
// Places are world metres (x, z); heights (`y`, `high`) are metres above the ground there. A thing faces `yaw`
// (0 = +Z): forward is (sin yaw, cos yaw), its left (cos yaw, -sin yaw).

import { BENDING } from './bending.ts'
import { castFireAir, stepFireAir } from './bending-fireair-world.ts'
import { isFireAir } from './bending-fireair-moves.ts'
import { castSeismicSlam, stepFissure } from './seismic-slam.ts'
import { SLAM } from './seismic-slam-move.ts'
import { SIGNATURES, isSignature } from './bending-signature-moves.ts'
import { castSignature, signCarried, signEnd, signRise, stepSignature } from './bending-signature-world.ts'
import { WALL_MOVES, isWet, type BendMark, type BendMoveId } from './bending-moves.ts'
import { HOLD, SHOCK, chargeElement, type Boost } from './hold-charge.ts'

/** What a blow or a happening comes from: a move, or the dive out of the air. */
export type BendSource = BendMoveId | 'ground-pound'

export type ThingKind =
  | 'wedge' // Splitstone's wedge, held in front (cover)
  | 'half' // ... one half of it, ploughing outward (n -1 = the fighter's right, +1 = left)
  | 'wall' // Stone Wall (cover)
  | 'slab' // Slab Shot's slab: hangs in front, then flies
  | 'shard' // a smaller flying stone (Slab Shot's side stones, a burst wall's pieces)
  | 'gauntlets' // rock round both fists (carried)
  | 'face' // Earth Block's face of stone: held (cover), then driven forward
  | 'spikes' // one row of Mountain Spikes (cover while it stands)
  | 'ride' // the slab under a rider's feet (carried)
  | 'pull' // water being drawn to the hand (carried)
  | 'jet' // Water Jet (carried: from the palm, `len` long)
  | 'whip' // Water Whip: from the hand, `len` long, swinging round (`yaw`: where it points now)
  | 'icewall' // Ice Wall: water while it rises, ice once it is live; Water Wall: water all along (cover)
  | 'iceline' // one running line of Ice Spikes (`len` = how far it has run)
  | 'orb' // Tidal Rush's sphere overhead (carried)
  | 'tide' // ... and the wave it becomes
  | 'spout' // Water Spout: a patch that boils while it rises, a column of water once it is live (`y`: its top)
  | 'prison' // the ice round a frozen fighter (`on`)
  | 'fissure' // Seismic Slam: the ground splits open and runs at them (x, z: its front; seismic-slam.ts)
  | 'sign' // a signature move of any element (told apart by `move`; bending-signature-world.ts)
  // Fire and Air (bending-fireair-world.ts)
  | 'bolt' // a fist of fire, a fireball, a blade of wind: it flies
  | 'stream' // the dragon's breath, a bolt of lightning, a tunnel of wind (carried: from the hands, `len` long)
  | 'firewall' // a wall of flame (cover, but anyone can walk through it, burning)
  | 'whirl' // fire or wind round the caster (carried, cover)
  | 'twister' // a whirlwind that goes after them
  // ... and what is only a blow and a picture, never a thing: a kick, a fan, a ring, a burst, a breath out of the ground
  | 'kick' | 'arc' | 'ringwave' | 'blastwave' | 'updraft'

export type BendEl = 'earth' | 'water' | 'fire' | 'air'

/**
 * `rise`: coming up or being made (a line of ice: its front is running); `live`: at work (a line of ice: the front has
 * stopped and the spikes stand); `end`: breaking up (no longer blocks or hits).
 */
export type ThingPhase = 'rise' | 'live' | 'end'

export interface BendThing {
  id: number
  kind: ThingKind
  move: BendMoveId
  el: BendEl
  /** the fighter who made it */
  by: number
  side: number
  /** the fighter it is round (prison), else -1 */
  on: number
  x: number
  z: number
  y: number
  yaw: number
  vx: number
  vz: number
  /** half its width across, half its depth, and its full height (m) */
  half: number
  deep: number
  high: number
  /** a flying or carried ball's radius */
  r: number
  phase: ThingPhase
  /** seconds in this phase; below 0 = not begun yet (a row still waiting its turn) */
  pt: number
  /** seconds since it was made */
  t: number
  hp: number
  maxHp: number
  /** a jet's length, how far a line of ice or a flying stone has run (m) */
  len: number
  /** which one of a set: row, line or side */
  n: number
  seed: number
  /** 1 = as it was made; a wave that has broken a wall goes on weaker, an Earth Block that took hits goes harder */
  power: number
  /** whom it has already hit (shared by the rows of one wave of Mountain Spikes) */
  hit: number[]
  /** a follow-up's own numbers: how hard a row throws up (m/s), how far a line of ice runs (m) */
  up?: number
  run?: number
  /** how many ice hits a blow of it counts for */
  chill?: number
  /** where it is bound for (a signature move on its way) */
  tx?: number
  tz?: number
  /** made by a charged move (hold-charge.ts): its own size is that much already, its blows are scaled as they land */
  boost?: Boost
}

export interface BendBody {
  id: number
  side: number
  x: number
  z: number
  /** feet above the ground */
  y: number
  r: number
  tall: number
  yaw: number
  alive: boolean
  /** the element of their own (left out = earth): what a Ground Pound is made of */
  el?: BendEl
  /** nothing touches them (Dodge, just burst free) */
  immune: boolean
  frozen: boolean
}

/** A blow for the game to deal out. */
export interface BendHit {
  move: BendSource
  kind: ThingKind
  el: BendEl
  by: number
  to: number
  damage: number
  /** a shove (m/s) along (dirX, dirZ) */
  knock: number
  dirX: number
  dirZ: number
  /** thrown up (m/s) */
  launch: number
  chill: number
  soak: boolean
  /** a blow that broke the ice they were held in */
  shatter: boolean
  /** hard enough to break a move */
  heavy: boolean
  /** where it struck (m; y above the ground) and where it came from */
  x: number
  y: number
  z: number
  fromX: number
  fromZ: number
  /** it came from below or above: Block is no help */
  under?: boolean
}

export type BendFxType =
  | 'gather' // the element is drawn in round the caster
  | 'plant' // a foot comes down
  | 'stomp' // the big stomp: dust ring, cracks
  | 'rise' // a thing breaks out of the ground
  | 'launch' // a thing is sent off
  | 'swing' // a stone fist goes through the air (n 0 = uppercut, 1 = hammer)
  | 'slam' // the hammer or a landing meets the ground
  | 'hit' // a thing struck a fighter
  | 'block' // a thing struck cover that held
  | 'break' // cover or a flying stone broke up
  | 'crumble' // rock lets go quietly (gauntlets off, a wall whose time is up)
  | 'freeze' // water turned to ice
  | 'shatter' // ice broke
  | 'splash' // water fell apart
  | 'spin' // the Dodge
  | 'crack' // the ice round a held fighter cracks
  | 'burst' // ... and flies apart

/** Something that happened, for the looks, the sounds and the camera. */
export interface BendFx {
  type: BendFxType
  kind: ThingKind | null
  move: BendSource
  el: BendEl
  by: number
  x: number
  z: number
  y: number
  yaw: number
  /** how big (1 = a person-sized slab) */
  size: number
  /** camera shake at the spot, 0..1 */
  shake: number
  n: number
  /** of a charged move: how many times as big as usual (`size` has it in already) */
  big?: number
}

export interface BendWorld {
  things: BendThing[]
  nextId: number
  time: number
  rnd: () => number
  /** blows and happenings since the caller last emptied them */
  hits: BendHit[]
  fx: BendFx[]
  /** per fighter: blows their cover has taken since the world was cleared */
  stops: Record<number, number>
  /** many foes on an open field (every mode but Trial 2; bend-open.ts), or null for a duel in the ring */
  open: BendOpen | null
  /** the charge behind what is cast or carried on right now, or null (`make`, `strike`, `ring`, `fx` and `hurtCover` read it) */
  boost: Boost | null
}

export interface BendOpen {
  /** whom the player's moves go for now (a body's id), or -1: straight ahead */
  mark: number
  /** whether something flying of this kind and half width meets a wall or a house at (x, z) */
  solid: (kind: ThingKind, half: number, x: number, z: number) => boolean
  /** the wind's moves are this much wider than their table says (one on one: duel-pace.ts); left out: as it says */
  wide?: number
}

/** Every size, speed and number of a blow. */
export const SHAPE = {
  wedge: { off: 1.3, half: 1.2, deep: 0.55, high: 2.2, rise: 0.13, hp: 60, end: 0.9 },
  half: { side: 0.6, spread: 0.4, speed: 16, stop: 5, half: 0.62, deep: 0.8, high: 2, r: 0.75, damage: 17, knock: 9, launch: 2.5, breaks: 34, guarded: 1.35, end: 1.8 },
  wall: { off: 2.1, half: 2.4, deep: 0.45, high: 2.7, rise: 0.24, live: 8, hp: 130, end: 1.1, most: 2, damage: 10, knock: 9, launch: 5, stomp: { r: 2.3, damage: 5, knock: 6 } },
  slab: { off: 1.15, y: 1.15, half: 0.62, deep: 0.3, high: 1.15, r: 0.64, rise: 0.3, speed: 25, range: 30, damage: 24, knock: 11, launch: 1.5, breaks: 46, end: 0.5 },
  shard: { side: 0.98, r: 0.3, speed: 25, spread: 0.05, damage: 7, knock: 3, breaks: 12, range: 24, end: 0.4 },
  /** a wall burst outward by its own maker */
  burst: { pieces: 6, speed: 18, spread: 0.34, damage: 9, knock: 5, range: 15, reach: 3.6 },
  gauntlets: { rise: 0.12, r: 0.26, end: 0.7 },
  uppercut: { ahead: 1.1, r: 1.2, damage: 17, knock: 2.5, launch: 6.4, breaks: 40, step: 1 },
  hammer: { ahead: 1.4, r: 1.5, damage: 26, knock: 12, launch: 0, breaks: 85, step: 0.7, ring: { r: 3.4, damage: 9, knock: 8 } },
  face: { off: 1.05, half: 1.05, deep: 0.32, high: 2, rise: 0.12, hp: 120, speed: 14, run: 4.8, damage: 16, knock: 13, launch: 2, breaks: 45, stored: 0.5, storedMax: 24, end: 0.8 },
  spikes: {
    /** metres ahead, half width, height of each row; three rows a wave */
    rows: [[2.5, 0.95, 1.7], [3.8, 1.2, 2.1], [5.2, 1.45, 2.5], [6.7, 1.65, 2.9], [8.3, 1.85, 3.3], [10, 2.05, 3.7]] as readonly (readonly [number, number, number])[],
    perWave: 3, gap: 0.075, deep: 0.5, rise: 0.12, live: 1.9, end: 0.7, hp: 46, damage: 21, knock: 5, launch: 6, breaks: 55, count: 5,
  },
  ride: { half: 0.75, deep: 1.05, high: 0.4, lift: 0.4, speed: 10.5, hop: 6.2, ram: 1.35, damage: 16, knock: 13, launch: 3.5, breaks: 40, land: { r: 2.6, damage: 8, knock: 7 }, end: 0.7 },
  pull: { end: 0.2 },
  jet: { y: 1.3, r: 0.16, speed: 62, range: 16, tick: 0.055, damage: 9, knock: 3.4, breaks: 9, end: 0.22 },
  icewall: { off: 2.4, half: 3.5, deep: 0.35, high: 2.6, wet: 26, hp: 88, live: 8, end: 0.9, most: 1 },
  /** Water Wall (an 'icewall' that stays wet): it stands a shorter time, and closes up again (`mend` a second) */
  waterwall: { off: 2, half: 2.7, high: 2.4, hp: 58, live: 5.5, mend: 16 },
  /** a wall sent off at the foe: metres a second, how far, and what it does; it breaks on the first thing it meets */
  shove: {
    'stone-wall': { speed: 13, range: 15, damage: 24, knock: 15, launch: 3, chill: 0, soak: false, breaks: 92 },
    'ice-wall': { speed: 16, range: 15, damage: 24, knock: 10, launch: 0, chill: 2, soak: true, breaks: 60 },
    'water-wall': { speed: 14, range: 14, damage: 21, knock: 18, launch: 2, chill: 0, soak: true, breaks: 42 },
  } as Partial<Record<BendMoveId, { speed: number; range: number; damage: number; knock: number; launch: number; chill: number; soak: boolean; breaks: number }>>,
  /** Water Whip: how far it reaches, the half circle it swings through (radians to either side) and how fast (s); it
   *  pulls them in (`knock`, toward its owner) */
  whip: { range: 5.4, arc: 1.05, swing: 0.17, y: 1.15, damage: 19, knock: 7, breaks: 14, end: 0.16 },
  /** Frost Nova: so many lines all round, so long (m), and three that run on from beyond the wall (their angles) */
  nova: { lines: 8, run: 3.9, on: [0, 0.13, -0.13], far: 9 },
  /** Ice Prison: comes up under the foe, no nearer and no further than this (m) */
  cage: { near: 1.6, far: 8.5, r: 1.35, damage: 14, chill: 3 },
  /** Ground Pound: the middle and the ring round it */
  pound: { r: 2.4, damage: 24, knock: 13, launch: 5.5, ring: { r: 5.2, damage: 11, knock: 10, launch: 2.5 }, high: 0.9, run: 3.2 },
  iceline: { off: 1.4, angles: [-0.075, 0.075, 0], speed: 20, range: 13, gap: 0.8, half: 0.62, high: 1.5, hold: 1.4, end: 0.7, damage: 12, knock: 2.5, breaks: 16 },
  orb: { y: 3, r: 1.15, off: 0.15, grow: 0.8, end: 0.45 },
  tide: { off: 1.1, half: 1.8, deep: 1, high: 2.7, rise: 0.14, speed: 15.5, range: 14, damage: 34, knock: 16, launch: 3, breaks: 72, end: 0.75, step: 3.2 },
  /** Flying Kick */
  kick: { ahead: 1.45, r: 1.2, damage: 32, knock: 13, launch: 2.5, breaks: 60, step: 2.6 },
  /** Water Spout: comes up under the foe, no nearer and no further than this (m); it stands `live` s at most */
  spout: { near: 1.6, far: 9, r: 1.05, high: 3.2, rise: 0.12, live: 0.55, end: 0.36, damage: 18, knock: 2.5, launch: 8.5 },
  prison: { half: 0.7, high: 2.1, end: 0.6, shatter: 1.3, breaksAt: 14 },
  free: { r: 2.6, damage: 10, knock: 10 },
} as const

export function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function newBendWorld(seed = 1): BendWorld {
  return { things: [], nextId: 1, time: 0, rnd: mulberry(seed), hits: [], fx: [], stops: {}, open: null, boost: null }
}

export function clearBendWorld(w: BendWorld): void {
  w.things.length = 0
  w.hits.length = 0
  w.fx.length = 0
  w.stops = {}
  w.boost = null
}

/** How many times as big things are right now: 1, or what the charge makes of it. */
export const bigNow = (w: BendWorld): number => w.boost?.size ?? 1
/** ... and a thing that was made by a charged move. */
export const bigOf = (t: BendThing): number => t.boost?.size ?? 1

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

const COVER = new Set<ThingKind>(['wedge', 'wall', 'face', 'spikes', 'icewall', 'firewall', 'whirl'])
const CARRIED = new Set<ThingKind>(['wedge', 'gauntlets', 'ride', 'pull', 'jet', 'orb', 'stream', 'whirl'])
/** Cover that does not keep a body out: held in the hands, or made of fire and wind. */
const OPEN = new Set<ThingKind>(['wedge', 'face', 'firewall', 'whirl'])
/** Seconds the Fire and Air things take to go. */
const FA_END: Partial<Record<ThingKind, number>> = { bolt: 0.25, stream: 0.25, firewall: 0.7, whirl: 0.35, twister: 0.7 }

/** The element a move is made of. */
export function elOf(id: BendMoveId): BendEl {
  if (isFireAir(id)) return id.startsWith('fire') ? 'fire' : 'air'
  if (isSignature(id)) return SIGNATURES[id].el
  return isWet(id) ? 'water' : 'earth'
}

/** Seconds a thing takes to come up. */
export function riseTime(t: BendThing): number {
  switch (t.kind) {
    case 'wedge': return SHAPE.wedge.rise
    case 'wall': return SHAPE.wall.rise
    case 'slab': case 'shard': return SHAPE.slab.rise
    case 'gauntlets': return SHAPE.gauntlets.rise
    case 'face': return SHAPE.face.rise
    case 'spikes': return SHAPE.spikes.rise
    case 'orb': return SHAPE.orb.grow
    case 'tide': return SHAPE.tide.rise
    case 'icewall': return 0.3
    case 'firewall': return 0.22
    case 'whirl': return 0.18
    case 'whip': return 0.03
    case 'sign': return signRise(t)
    default: return 0.12
  }
}

/** Seconds a thing takes to break up and go. */
export function endTime(t: BendThing): number {
  if (t.kind === 'fissure') return SLAM.wave.end
  if (t.kind === 'sign') return signEnd(t)
  return FA_END[t.kind] ?? (SHAPE[t.kind as keyof typeof SHAPE] as { end: number }).end
}

/**
 * How far up a thing is, 0..1, for its height and for the drawing: a fast start that settles (a stone overshoots a
 * hair and drops back). Stays 1 while it breaks up; the drawing takes it apart with `endShare`.
 */
export function riseShare(t: BendThing): number {
  if (t.pt < 0) return 0
  if (t.phase !== 'rise') return 1
  const u = clamp01(t.pt / riseTime(t))
  return u >= 1 ? 1 : 1 - (1 - u) ** 3
}

/** How far a thing has gone in its breaking up, 0..1. */
export function endShare(t: BendThing): number {
  return t.phase === 'end' ? clamp01(t.pt / endTime(t)) : 0
}

/** Its height now (m). */
export function heightNow(t: BendThing): number {
  return t.phase === 'end' ? 0 : t.high * riseShare(t)
}

/** Whether it blocks shots, blows and walking right now. */
export function isCover(t: BendThing): boolean {
  if (!COVER.has(t.kind) || t.phase === 'end' || t.pt < 0) return false
  if (isFlung(t)) return false // driven forward: a missile now
  return heightNow(t) > 0.5
}

/** Cover on its way to the foe (Earth Block's face, a wall sent off). */
export function isFlung(t: BendThing): boolean {
  return (t.kind === 'face' || t.kind === 'wall' || t.kind === 'icewall' || t.kind === 'firewall') && t.vx * t.vx + t.vz * t.vz > 0
}

/** Whether it is carried along by the fighter who made it. */
export function isCarried(t: BendThing): boolean {
  if (t.phase === 'end') return false
  if (t.kind === 'face' || t.kind === 'slab' || (t.kind === 'shard' && t.move === 'slab-shot')) return t.phase === 'rise' || (t.kind === 'face' && t.vx === 0 && t.vz === 0)
  return CARRIED.has(t.kind) || signCarried(t)
}

// ---- shapes made of pieces ------------------------------------------------------------------------------------

export interface Spike {
  /** place in the thing's own frame: metres to its left, metres forward */
  across: number
  along: number
  high: number
  r: number
  /** leaning, radians: forward, and to its left */
  leanF: number
  leanL: number
  turn: number
  /** seconds after the row (or the running front) reaches it that it is out */
  wait: number
}

/** The spikes of one row of Mountain Spikes: the tallest in the middle, all leaning a little forward. */
export function rowSpikes(t: BendThing): Spike[] {
  const rnd = mulberry(t.seed)
  const n = SHAPE.spikes.count + Math.min(2, Math.floor(t.n / 2))
  const out: Spike[] = []
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? (i / (n - 1)) * 2 - 1 : 0
    const mid = 1 - 0.42 * u * u
    out.push({
      across: u * (t.half - 0.3) + (rnd() - 0.5) * 0.24,
      along: (rnd() - 0.5) * t.deep * 1.1,
      high: t.high * mid * (0.82 + rnd() * 0.18),
      r: 0.3 + t.high * 0.075 + rnd() * 0.1,
      leanF: 0.1 + rnd() * 0.16,
      leanL: u * 0.2 + (rnd() - 0.5) * 0.14,
      turn: rnd() * Math.PI * 2,
      wait: Math.abs(u) * 0.05 + rnd() * 0.02,
    })
  }
  return out
}

/** The spikes of one running line of ice, nearest first; `along` is how far out the front must be to raise it. */
export function lineSpikes(t: BendThing): Spike[] {
  const rnd = mulberry(t.seed)
  const s = SHAPE.iceline
  const k0 = bigOf(t) // (bigger blades stand further apart, so there are no more of them)
  const out: Spike[] = []
  for (let d = 0.35; d < (t.run ?? s.range); d += s.gap * k0) {
    const big = 0.62 + 0.38 * clamp01(d / 6)
    for (let k = 0; k < 2; k++) {
      const lead = k === 0
      out.push({
        across: (lead ? (rnd() - 0.5) * 0.3 : (rnd() < 0.5 ? -1 : 1) * (0.28 + rnd() * 0.3)) * k0,
        along: d + (rnd() - 0.5) * 0.3 + (lead ? 0 : 0.3),
        high: s.high * big * (lead ? 0.85 + rnd() * 0.3 : 0.4 + rnd() * 0.25) * k0,
        r: (lead ? 0.17 + rnd() * 0.07 : 0.1 + rnd() * 0.05) * k0,
        leanF: 0.28 + rnd() * 0.3,
        leanL: (rnd() - 0.5) * 0.7,
        turn: rnd() * Math.PI * 2,
        wait: rnd() * 0.03,
      })
    }
  }
  return out
}

// ---- geometry -------------------------------------------------------------------------------------------------

export function forward(yaw: number): { x: number; z: number } {
  return { x: Math.sin(yaw), z: Math.cos(yaw) }
}

/** A world point in a thing's own frame: metres to its left and metres in front of it. */
export function inFrame(t: { x: number; z: number; yaw: number }, x: number, z: number): { across: number; along: number } {
  const s = Math.sin(t.yaw)
  const c = Math.cos(t.yaw)
  const dx = x - t.x
  const dz = z - t.z
  return { across: dx * c - dz * s, along: dx * s + dz * c }
}

/** A point in a thing's own frame, back in the world. */
export function outOfFrame(t: { x: number; z: number; yaw: number }, across: number, along: number): { x: number; z: number } {
  const s = Math.sin(t.yaw)
  const c = Math.cos(t.yaw)
  return { x: t.x + across * c + along * s, z: t.z - across * s + along * c }
}

/** Where the segment a..b first meets a thing's footprint grown by `r`: 0..1 along it, or -1. */
export function meets(t: BendThing, ax: number, az: number, bx: number, bz: number, r: number): number {
  const a = inFrame(t, ax, az)
  const b = inFrame(t, bx, bz)
  let u0 = 0
  let u1 = 1
  for (const [p, q, h] of [[a.across, b.across, t.half + r], [a.along, b.along, t.deep + r]] as const) {
    const d = q - p
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) return -1
      continue
    }
    let e = (-h - p) / d
    let f = (h - p) / d
    if (e > f) [e, f] = [f, e]
    u0 = Math.max(u0, e)
    u1 = Math.min(u1, f)
    if (u0 > u1) return -1
  }
  return u0
}

/**
 * The first standing cover between two points at height `y`, or null. `skip` leaves one thing out; `mine` leaves
 * out the cover of that fighter.
 */
export function coverBetween(w: BendWorld, ax: number, az: number, bx: number, bz: number, y: number, r = 0, skip = -1, mine = -1): { thing: BendThing; u: number } | null {
  let best: { thing: BendThing; u: number } | null = null
  for (const t of w.things) {
    if (t.id === skip || t.by === mine || !isCover(t) || heightNow(t) < y - r) continue
    const u = meets(t, ax, az, bx, bz, r)
    if (u >= 0 && (!best || u < best.u)) best = { thing: t, u }
  }
  return best
}

/** Keep a walking body (feet at `y`) out of the cover: the nearest free place, or null when it is not in any. */
export function keepOut(w: BendWorld, x: number, z: number, y: number, r: number): { x: number; z: number } | null {
  let moved = false
  for (let pass = 0; pass < 2; pass++) {
    for (const t of w.things) {
      if (!isCover(t) || OPEN.has(t.kind) || y > heightNow(t) - 0.15) continue
      const p = inFrame(t, x, z)
      const hx = t.half + r
      const hz = t.deep + r
      if (Math.abs(p.across) >= hx || Math.abs(p.along) >= hz) continue
      // out through the nearer side; the long faces win a near tie, so nobody slides along the whole wall
      const gx = hx - Math.abs(p.across)
      const gz = hz - Math.abs(p.along)
      const q = gz <= gx * 1.2
        ? outOfFrame(t, p.across, (p.along >= 0 ? 1 : -1) * hz)
        : outOfFrame(t, (p.across >= 0 ? 1 : -1) * hx, p.along)
      x = q.x
      z = q.z
      moved = true
    }
  }
  return moved ? { x, z } : null
}

/** The rider's speed (share of `SHAPE.ride.speed`) and how high the slab floats (m) on a frame of the ride. */
export function rideAt(frame: number, go: number, brake: number, down: number): { speed: number; lift: number } {
  const up = clamp01((frame - (go - 4)) / 6)
  const run = clamp01((frame - go) / 5)
  const stop = clamp01((frame - brake) / Math.max(1, down - brake))
  const s = (u: number): number => u * u * (3 - 2 * u)
  return { speed: run * (1 - s(stop)), lift: SHAPE.ride.lift * s(up) * (1 - s(clamp01((frame - down + 5) / 5))) }
}

// ---- making things --------------------------------------------------------------------------------------------

/** The biggest a happening of a charged move is drawn (bursts of particles grow with it). */
const FX_MOST = 4.5

export function fx(w: BendWorld, type: BendFxType, move: BendSource, el: BendEl, by: number, x: number, z: number, y: number, yaw: number, size: number, shake = 0, kind: ThingKind | null = null, n = 0): void {
  const e: BendFx = { type, kind, move, el, by, x, z, y, yaw, size, shake, n }
  if (w.boost) {
    e.big = w.boost.size
    e.size = Math.min(size * e.big, Math.max(size, FX_MOST))
    e.shake = Math.min(1, shake * (1 + (e.big - 1) * 0.5))
  }
  w.fx.push(e)
}

export function make(w: BendWorld, kind: ThingKind, move: BendMoveId, el: BendEl, b: BendBody, yaw: number, o: Partial<BendThing> = {}): BendThing {
  const t: BendThing = {
    id: w.nextId++, kind, move, el, by: b.id, side: b.side, on: -1, x: b.x, z: b.z, y: 0, yaw, vx: 0, vz: 0,
    half: 0.5, deep: 0.5, high: 1, r: 0, phase: 'rise', pt: 0, t: 0, hp: 1, maxHp: 1, len: 0, n: 0,
    seed: Math.floor(w.rnd() * 1e9), power: 1, hit: [], ...o,
  }
  if (w.boost) grow(t, w.boost)
  w.things.push(t)
  return t
}

/** What leaves the hands starts further out when it is bigger, or it would swallow whoever throws it. */
const THROWN = new Set<ThingKind>(['half', 'slab', 'shard', 'bolt', 'tide', 'twister'])

/** A thing of a charged move: as much bigger all round, and lifted so that it does not hang into the ground. */
function grow(t: BendThing, boost: Boost): void {
  const k = boost.size
  const low = t.y - t.high / 2
  t.boost = boost
  t.half *= k
  t.deep *= k
  t.r *= k
  if (t.kind !== 'fissure') t.high *= k // (a jump still clears the crack in the ground)
  if (THROWN.has(t.kind)) {
    t.x += Math.sin(t.yaw) * t.deep * (1 - 1 / k)
    t.z += Math.cos(t.yaw) * t.deep * (1 - 1 / k)
    if (t.kind === 'bolt') t.y = Math.max(t.y, Math.min(low, 0.15) + t.high / 2)
  } else if (t.kind === 'orb') t.y += t.r * (1 - 1 / k)
}

export function ahead(b: { x: number; z: number }, yaw: number, d: number, left = 0): { x: number; z: number } {
  return outOfFrame({ x: b.x, z: b.z, yaw }, left, d)
}

/** Send a thing into its breaking-up phase. */
export function endThing(t: BendThing): void {
  if (t.phase === 'end') return
  t.phase = 'end'
  t.pt = 0
}

/** Take a thing away at the end of this tick without any breaking up. */
function gone(t: BendThing): void {
  t.phase = 'end'
  t.pt = endTime(t)
}

export const standing = (w: BendWorld, by: number, kind: ThingKind): BendThing[] => w.things.filter((t) => t.by === by && t.kind === kind && t.phase !== 'end')

/** Room for one more of a kind: the oldest of the same maker gives way. */
function makeRoom(w: BendWorld, by: number, kind: ThingKind, most: number): void {
  const have = standing(w, by, kind).sort((a, b) => b.t - a.t)
  while (have.length >= most) {
    const old = have.shift()!
    fx(w, old.el !== 'water' ? 'crumble' : old.move === 'water-wall' ? 'splash' : 'shatter', old.move, old.el, by, old.x, old.z, heightNow(old) * 0.5, old.yaw, old.half, 0, kind)
    endThing(old)
  }
}

/** A blow lands on cover: it cracks, and breaks at 0. Returns true when it broke. */
export function hurtCover(w: BendWorld, t: BendThing, amount: number, shake = 0): boolean {
  if (!isCover(t)) return false
  amount *= w.boost?.damage ?? 1
  w.stops[t.by] = (w.stops[t.by] ?? 0) + 1
  t.hp -= amount
  if (t.kind === 'face' || t.kind === 'whirl') t.power += amount // Earth Block keeps what it takes (see `push`), and so does a whirl of wind
  if (t.hp > 0) {
    fx(w, 'block', t.move, t.el, t.by, t.x, t.z, Math.min(1.2, heightNow(t) * 0.6), t.yaw, clamp01(amount / 50) + 0.3, shake * 0.5, t.kind)
    return false
  }
  t.hp = 0
  fx(w, t.el === 'water' ? (t.phase === 'live' && t.move !== 'water-wall' ? 'shatter' : 'splash') : 'break', t.move, t.el, t.by, t.x, t.z, heightNow(t) * 0.5, t.yaw, t.half, Math.max(shake, 0.35), t.kind)
  endThing(t)
  return true
}

/** A flying thing runs into cover: its maker's own stops it just as well, but takes no harm. */
export function knockCover(w: BendWorld, by: BendThing, t: BendThing, amount: number, shake: number): void {
  if (t.by === by.by) fx(w, 'block', t.move, t.el, t.by, t.x, t.z, 1, t.yaw, 0.3, shake * 0.3, t.kind)
  else hurtCover(w, t, amount, shake)
}

interface Blow {
  damage: number
  knock: number
  launch?: number
  chill?: number
  soak?: boolean
  heavy?: boolean
  /** it comes up under the feet, or down out of the sky: no Block helps */
  under?: boolean
}

/** Write down a blow on a fighter (a frozen one takes more from a hard blow, and it breaks the ice). */
export function strike(w: BendWorld, t: { move: BendSource; kind: ThingKind; el: BendEl; by: number }, to: BendBody, o: Blow, dirX: number, dirZ: number, x: number, y: number, z: number, fromX: number, fromZ: number, shake: number): void {
  const p = SHAPE.prison
  const damage = o.damage * (w.boost?.damage ?? 1)
  const push = w.boost?.push ?? 1
  const shatter = to.frozen && damage >= p.breaksAt
  const len = Math.hypot(dirX, dirZ) || 1
  w.hits.push({
    move: t.move, kind: t.kind, el: t.el, by: t.by, to: to.id,
    damage: damage * (shatter ? p.shatter : 1), knock: o.knock * push, dirX: dirX / len, dirZ: dirZ / len, launch: (o.launch ?? 0) * push,
    chill: o.chill ?? 0, soak: !!o.soak, shatter, heavy: o.heavy ?? damage >= 14, x, y, z, fromX, fromZ, under: o.under,
  })
  fx(w, 'hit', t.move, t.el, t.by, x, z, y, Math.atan2(dirX, dirZ), clamp01(o.damage / 30) + 0.35, shake, t.kind)
  if (shatter) meltPrison(w, to.id, true)
}

export const canHit = (t: { side: number }, b: BendBody): boolean => b.alive && !b.immune && b.side !== t.side

/** Everyone of the other side within `r` of (x, z) takes the blow, unless cover stands between it and them. */
export function ring(w: BendWorld, by: BendBody, move: BendSource, kind: ThingKind, el: BendEl, bodies: readonly BendBody[], x: number, z: number, r: number, reachY: number, o: Blow, shake: number, skip: readonly number[] = []): number[] {
  const got: number[] = []
  r *= bigNow(w)
  for (const b of bodies) {
    if (!canHit(by, b) || skip.includes(b.id) || b.y > reachY) continue
    const d = Math.hypot(b.x - x, b.z - z)
    if (d > r + b.r) continue
    if (coverBetween(w, by.x, by.z, b.x, b.z, 0.9, 0)) continue
    let dx = b.x - x
    let dz = b.z - z
    if (d < 0.3) {
      dx = Math.sin(by.yaw)
      dz = Math.cos(by.yaw)
    }
    strike(w, { move, kind, el, by: by.id }, b, o, dx, dz, b.x, Math.min(1.3, b.y + 1.1), b.z, x, z, shake)
    got.push(b.id)
  }
  return got
}

/** The maker's own stone wall (or cover) within a fist's or a slab's reach straight ahead, or null. */
export function ownWallAhead(w: BendWorld, b: BendBody, yaw: number, reach: number): BendThing | null {
  const e = ahead(b, yaw, reach)
  let best: BendThing | null = null
  let bu = 2
  for (const t of w.things) {
    if (t.kind !== 'wall' || t.by !== b.id || !isCover(t)) continue
    const u = meets(t, b.x, b.z, e.x, e.z, 0.1)
    if (u >= 0 && u < bu) {
      best = t
      bu = u
    }
  }
  return best
}

/** The maker drives their own wall at the foe: it comes apart into stones that fly on in a fan. */
export function burstWall(w: BendWorld, t: BendThing, b: BendBody, yaw: number): void {
  const s = SHAPE.burst
  fx(w, 'break', t.move, 'earth', b.id, t.x, t.z, 1.2, yaw, t.half, 0.7, 'wall')
  endThing(t)
  for (let i = 0; i < s.pieces; i++) {
    const u = s.pieces > 1 ? (i / (s.pieces - 1)) * 2 - 1 : 0
    const p = outOfFrame(t, u * (t.half - 0.5), 0.2)
    const a = yaw - u * s.spread * 0.4 + (w.rnd() - 0.5) * 0.06
    make(w, 'shard', 'stone-wall', 'earth', b, a, {
      x: p.x, z: p.z, y: 0.75 + w.rnd() * 0.9, r: 0.34 + w.rnd() * 0.12, half: 0.35, deep: 0.35, high: 0.7, phase: 'live',
      vx: Math.sin(a) * s.speed, vz: Math.cos(a) * s.speed, n: i,
    })
  }
}

/** The moves whose own wall stands ready to be sent off. */
export function readyWalls(w: BendWorld, by: number): BendMoveId[] {
  const out: BendMoveId[] = []
  for (const t of w.things) if (t.by === by && WALL_MOVES.includes(t.move) && (t.kind === 'wall' || t.kind === 'icewall' || t.kind === 'firewall') && t.phase === 'live' && isCover(t) && !out.includes(t.move)) out.push(t.move)
  return out
}

/** The nearest living foe, or null; on an open field the one the moves go for. */
export function foeOf(b: { x: number; z: number; side: number }, bodies: readonly BendBody[], w?: BendWorld): BendBody | null {
  if (w?.open) return bodies.find((o) => o.id === w.open!.mark && o.alive && o.side !== b.side) ?? null
  let best: BendBody | null = null
  for (const o of bodies) {
    if (o.side === b.side || !o.alive) continue
    if (!best || Math.hypot(o.x - b.x, o.z - b.z) < Math.hypot(best.x - b.x, best.z - b.z)) best = o
  }
  return best
}

/**
 * The second press of a wall's button: the nearest of that kind they have standing goes at the foe, whole. It keeps the
 * way it faces and slides; aimed from where the wall stands. False when there is none any more.
 */
export function launchWall(w: BendWorld, b: BendBody, id: BendMoveId, yaw: number, bodies: readonly BendBody[]): boolean {
  const s = SHAPE.shove[id]
  let t: BendThing | null = null
  for (const o of w.things) {
    if (o.by !== b.id || o.move !== id || (o.kind !== 'wall' && o.kind !== 'icewall') || !isCover(o)) continue
    if (!t || Math.hypot(o.x - b.x, o.z - b.z) < Math.hypot(t.x - b.x, t.z - b.z)) t = o
  }
  if (!t || !s) return false
  const foe = foeOf(b, bodies, w)
  const a = foe && Math.hypot(foe.x - t.x, foe.z - t.z) > 0.6 ? Math.atan2(foe.x - t.x, foe.z - t.z) : yaw
  t.phase = 'live'
  t.pt = 0
  t.len = 0
  t.hit = []
  t.vx = Math.sin(a) * s.speed
  t.vz = Math.cos(a) * s.speed
  fx(w, 'launch', id, t.el, b.id, t.x, t.z, 1, a, t.half * 0.6, 0.5, t.kind)
  return true
}

/** Frost Nova: lines of ice all round, and three that run on at the foe from the far side of their own wall. */
export function frostNova(w: BendWorld, b: BendBody, yaw: number): void {
  const S = SHAPE
  const hit: number[] = []
  fx(w, 'burst', 'frost-nova', 'water', b.id, b.x, b.z, 0.6, yaw, 1.4, 0.45, 'iceline')
  const line = (a: number, off: number, run: number, i: number): void => {
    const p = ahead(b, a, off)
    make(w, 'iceline', 'frost-nova', 'water', b, a, { x: p.x, z: p.z, half: S.iceline.half, deep: 0.3, high: S.iceline.high, n: i % 3, hit, run, chill: 2 })
  }
  for (let i = 1; i < S.nova.lines; i++) line(yaw + (i / S.nova.lines) * Math.PI * 2, 0.7, S.nova.run, i)
  const f = forward(yaw)
  const wall = w.things.some((t) => t.kind === 'icewall' && t.by === b.id && isCover(t) && meets(t, b.x, b.z, b.x + f.x * 4, b.z + f.z * 4, 0.1) >= 0)
  S.nova.on.forEach((a, i) => line(yaw + a, wall ? S.icewall.off + 0.75 : 0.7, S.nova.far, i))
}

/**
 * Out of the air and into the ground (Punch after a double jump): everyone close by is thrown up, and those round them
 * knocked back. Earth cracks open, water bursts outward, fire breaks out all round, the wind throws them further. `ice`:
 * their other stance: water freezes as it goes, fire goes off as lightning, the wind takes them higher.
 */
export function groundPound(w: BendWorld, b: BendBody, bodies: readonly BendBody[], ice = false): void {
  const s = SHAPE.pound
  const el = b.el ?? 'earth'
  if (el === 'fire' || el === 'air') {
    const more = el === 'fire' ? (ice ? { knock: 5, launch: 0 } : {}) : ice ? { launch: 8 } : { knock: 17 }
    const hurt = el === 'fire' ? (ice ? 1.2 : 1.1) : 0.9
    fx(w, 'slam', 'ground-pound', el, b.id, b.x, b.z, 0, b.yaw, 2.2, 0.8, 'ringwave', ice ? 1 : 0)
    const close = ring(w, b, 'ground-pound', 'ringwave', el, bodies, b.x, b.z, s.r, s.high, { damage: s.damage * hurt, knock: s.knock, launch: s.launch, ...more }, 0.4)
    ring(w, b, 'ground-pound', 'ringwave', el, bodies, b.x, b.z, s.ring.r, s.high, { ...s.ring, damage: s.ring.damage * hurt }, 0.25, close)
    return
  }
  const wet = el === 'water'
  const more = wet ? { chill: ice ? 1 : 0, soak: true } : {}
  if (wet) {
    fx(w, 'splash', 'ground-pound', el, b.id, b.x, b.z, 1.3, b.yaw, 1.5, 0.75, 'orb')
    if (ice) for (let i = 0; i < 6; i++) {
      const a = b.yaw + (i / 6) * Math.PI * 2
      const p = ahead(b, a, 0.6)
      make(w, 'iceline', 'frost-nova', el, b, a, { x: p.x, z: p.z, half: SHAPE.iceline.half, deep: 0.3, high: SHAPE.iceline.high, n: i % 3, run: s.run, power: 0, hit: bodies.map((o) => o.id) })
    }
  } else {
    fx(w, 'stomp', 'ground-pound', el, b.id, b.x, b.z, 0, b.yaw, 1.7, 0.8)
    fx(w, 'slam', 'ground-pound', el, b.id, b.x, b.z, 0, b.yaw, 1.7, 0.4, 'ride')
  }
  const kind: ThingKind = wet ? 'tide' : 'ride'
  const got = ring(w, b, 'ground-pound', kind, el, bodies, b.x, b.z, s.r, s.high, { damage: s.damage, knock: s.knock, launch: s.launch, ...more }, 0.4)
  ring(w, b, 'ground-pound', kind, el, bodies, b.x, b.z, s.ring.r, s.high, { ...s.ring, ...more }, 0.25, got)
}

/** A frozen fighter's ice goes: `burst` = blown apart, else it melts away. */
export function meltPrison(w: BendWorld, on: number, burst: boolean): void {
  for (const t of w.things) {
    if (t.kind !== 'prison' || t.on !== on || t.phase === 'end') continue
    fx(w, burst ? 'burst' : 'shatter', t.move, 'water', t.by, t.x, t.z, 1, t.yaw, 1, burst ? 0.55 : 0.15, 'prison')
    endThing(t)
  }
}

/** The ice closes round a fighter. */
export function freezeOn(w: BendWorld, victim: BendBody, by: number, side: number): void {
  meltPrison(w, victim.id, false)
  const p = SHAPE.prison
  make(w, 'prison', 'ice-spikes', 'water', victim, victim.yaw, { by, side, on: victim.id, half: p.half, deep: p.half, high: p.high })
  fx(w, 'freeze', 'ice-spikes', 'water', by, victim.x, victim.z, 1, victim.yaw, 1, 0.25, 'prison')
}

/** What a marked frame does. `b` is the caster now, `yaw` the way the move goes, `serial` the caster's move counter. */
export function castMark(w: BendWorld, b: BendBody, id: BendMoveId, mark: BendMark, yaw: number, bodies: readonly BendBody[]): void {
  if (castFireAir(w, b, id, mark, yaw, bodies, false) || castSeismicSlam(w, b, id, mark, yaw, bodies) || castSignature(w, b, id, mark, yaw, bodies)) return
  const S = SHAPE
  const f = forward(yaw)
  const el = elOf(id)
  const at = (d: number, left = 0): { x: number; z: number } => ahead(b, yaw, d, left)
  switch (mark) {
    case 'gather': {
      fx(w, 'gather', id, el, b.id, b.x, b.z, 0, yaw, 1)
      if (id === 'water-jet') make(w, 'pull', id, el, b, yaw, { y: 1, r: 0.22 })
      if (id === 'tidal-rush') make(w, 'orb', id, el, b, yaw, { y: S.orb.y, r: S.orb.r })
      return
    }
    case 'plant':
    case 'lunge':
      fx(w, 'plant', id, el, b.id, at(0.5).x, at(0.5).z, 0, yaw, mark === 'lunge' ? 0.8 : 0.5, mark === 'lunge' ? 0.12 : 0.06)
      return
    case 'raise': {
      // the defensive stone: Splitstone's wedge, or Earth Block's face
      const s = id === 'splitstone' ? S.wedge : S.face
      const kind: ThingKind = id === 'splitstone' ? 'wedge' : 'face'
      const p = at(s.off)
      make(w, kind, id, el, b, yaw, { x: p.x, z: p.z, half: s.half, deep: s.deep, high: s.high, hp: s.hp, maxHp: s.hp, power: kind === 'face' ? 0 : 1 })
      fx(w, 'rise', id, el, b.id, p.x, p.z, 0, yaw, s.half, 0.28, kind)
      return
    }
    case 'split': {
      const wedge = standing(w, b.id, 'wedge')[0]
      const took = wedge ? wedge.hp < wedge.maxHp : false
      if (wedge) w.things.splice(w.things.indexOf(wedge), 1) // its two halves take over
      const h = S.half
      for (const n of [-1, 1]) {
        const a = yaw + n * h.spread
        const p = at(S.wedge.off, n * h.side)
        make(w, 'half', id, el, b, a, {
          x: p.x, z: p.z, half: h.half, deep: h.deep, high: h.high, r: h.r, phase: 'live', n,
          vx: Math.sin(a) * h.speed, vz: Math.cos(a) * h.speed, power: took ? h.guarded : 1,
        })
      }
      const p = at(S.wedge.off)
      fx(w, 'launch', id, el, b.id, p.x, p.z, 0.9, yaw, 1.3, 0.5, 'half')
      return
    }
    case 'stomp': {
      const big = id === 'stone-wall'
      fx(w, 'stomp', id, el, b.id, at(0.45).x, at(0.45).z, 0, yaw, big ? 1.2 : 0.8, big ? 0.35 : 0.2)
      if (big) ring(w, b, id, 'wall', el, bodies, b.x, b.z, S.wall.stomp.r, 0.6, S.wall.stomp, 0.1)
      return
    }
    case 'rise': {
      if (id === 'slab-shot') {
        const p = at(S.slab.off)
        make(w, 'slab', id, el, b, yaw, { x: p.x, z: p.z, half: S.slab.half, deep: S.slab.deep, high: S.slab.high, r: S.slab.r })
        for (const n of [-1, 1]) {
          const q = at(S.slab.off - 0.15, n * S.shard.side)
          make(w, 'shard', id, el, b, yaw, { x: q.x, z: q.z, half: S.shard.r, deep: S.shard.r, high: S.shard.r * 2, r: S.shard.r, n })
        }
        fx(w, 'rise', id, el, b.id, p.x, p.z, 0, yaw, 0.8, 0.18, 'slab')
        return
      }
      if (id === 'water-wall') {
        const s = S.waterwall
        makeRoom(w, b.id, 'icewall', S.icewall.most)
        const p = at(s.off)
        make(w, 'icewall', id, el, b, yaw, { x: p.x, z: p.z, half: s.half, deep: S.icewall.deep, high: s.high, hp: s.hp, maxHp: s.hp })
        fx(w, 'rise', id, el, b.id, p.x, p.z, 0, yaw, s.half, 0.15, 'icewall')
        return
      }
      const kind: ThingKind = id === 'ice-wall' ? 'icewall' : 'wall'
      const s = S[kind]
      makeRoom(w, b.id, kind, s.most)
      const p = at(s.off)
      const hp = kind === 'icewall' ? S.icewall.wet : S.wall.hp
      const t = make(w, kind, id, el, b, yaw, { x: p.x, z: p.z, half: s.half, deep: s.deep, high: s.high, hp, maxHp: kind === 'icewall' ? S.icewall.hp : S.wall.hp })
      fx(w, 'rise', id, el, b.id, p.x, p.z, 0, yaw, s.half, kind === 'wall' ? 0.42 : 0.15, kind)
      if (kind === 'wall') {
        // standing where the wall comes up: thrown clear of it
        for (const o of bodies) {
          if (!canHit(b, o) || o.y > 0.6) continue
          const q = inFrame(t, o.x, o.z)
          if (Math.abs(q.across) > t.half + o.r || Math.abs(q.along) > t.deep + o.r) continue
          strike(w, t, o, S.wall, f.x, f.z, o.x, 0.9, o.z, b.x, b.z, 0.3)
        }
      }
      return
    }
    case 'launch': {
      const own = ownWallAhead(w, b, yaw, S.burst.reach)
      const loose = [...standing(w, b.id, 'slab'), ...standing(w, b.id, 'shard').filter((t) => t.move === 'slab-shot')].filter((t) => t.phase === 'rise')
      if (own) {
        // into your own wall: the wall is the shot
        for (const t of loose) endThing(t)
        burstWall(w, own, b, yaw)
        return
      }
      for (const t of loose) {
        const main = t.kind === 'slab'
        const speed = main ? S.slab.speed : S.shard.speed
        const a = yaw + (main ? 0 : t.n * S.shard.spread)
        t.phase = 'live'
        t.pt = 0
        t.yaw = a
        t.vx = Math.sin(a) * speed
        t.vz = Math.cos(a) * speed
        t.len = 0
      }
      fx(w, 'launch', id, el, b.id, at(1.2).x, at(1.2).z, S.slab.y, yaw, 1, 0.42, 'slab')
      return
    }
    case 'gauntlets':
      make(w, 'gauntlets', id, el, b, yaw, { y: 1.1, r: S.gauntlets.r })
      fx(w, 'rise', id, el, b.id, b.x, b.z, 1, yaw, 0.5, 0.12, 'gauntlets')
      return
    case 'uppercut':
    case 'hammer': {
      const s = S[mark]
      const heavy = mark === 'hammer'
      const p = at(s.ahead)
      fx(w, 'swing', id, el, b.id, p.x, p.z, heavy ? 0.8 : 1.3, yaw, heavy ? 1.2 : 0.9, heavy ? 0.6 : 0.4, 'gauntlets', heavy ? 1 : 0)
      const own = heavy ? ownWallAhead(w, b, yaw, S.burst.reach) : null
      if (own) burstWall(w, own, b, yaw)
      // cover first: a fist does not reach through a wall
      const c = coverBetween(w, b.x, b.z, at(s.ahead + s.r).x, at(s.ahead + s.r).z, 0.9, 0.2, -1, b.id)
      if (c) hurtCover(w, c.thing, s.breaks, 0.4)
      const r = s.r * bigNow(w)
      const got: number[] = []
      for (const o of bodies) {
        if (!canHit(b, o) || o.y > 1.9 || Math.hypot(o.x - p.x, o.z - p.z) > r + o.r) continue
        if (coverBetween(w, b.x, b.z, o.x, o.z, 0.9, 0)) continue
        strike(w, { move: id, kind: 'gauntlets', el, by: b.id }, o, { damage: s.damage, knock: s.knock, launch: s.launch }, f.x, f.z, o.x, o.y + (heavy ? 1.4 : 1.1), o.z, b.x, b.z, heavy ? 0.6 : 0.45)
        got.push(o.id)
      }
      if (heavy) {
        fx(w, 'slam', id, el, b.id, p.x, p.z, 0, yaw, 1.4, 0.5, 'gauntlets')
        ring(w, b, id, 'gauntlets', el, bodies, p.x, p.z, S.hammer.ring.r, 0.7, S.hammer.ring, 0.2, got)
      }
      return
    }
    case 'drop':
      for (const t of [...standing(w, b.id, 'gauntlets'), ...standing(w, b.id, 'face')]) {
        if (t.kind === 'face' && t.vx * t.vx + t.vz * t.vz > 0) continue // already on its way
        fx(w, 'crumble', id, el, b.id, t.kind === 'face' ? t.x : b.x, t.kind === 'face' ? t.z : b.z, 1, yaw, 0.6, 0, t.kind)
        endThing(t)
      }
      return
    case 'push': {
      if (WALL_MOVES.includes(id)) return void launchWall(w, b, id, yaw, bodies)
      const t = standing(w, b.id, 'face')[0]
      if (!t) return
      t.phase = 'live'
      t.pt = 0
      t.len = 0
      t.yaw = yaw
      t.vx = f.x * S.face.speed
      t.vz = f.z * S.face.speed
      fx(w, 'launch', id, el, b.id, t.x, t.z, 1, yaw, 1.1, 0.45, 'face')
      return
    }
    case 'wave1':
    case 'wave2':
    case 'wave3': {
      const i = mark === 'wave1' ? 0 : mark === 'wave2' ? 1 : 2
      if (id === 'mountain-spikes') {
        const s = S.spikes
        const hit: number[] = [] // one blow a wave, whichever row gets there first
        for (let k = 0; k < s.perWave; k++) {
          const row = i * s.perWave + k
          const [d, half, high] = s.rows[row]
          const p = at(d)
          make(w, 'spikes', id, el, b, yaw, { x: p.x, z: p.z, half, deep: s.deep, high, hp: s.hp, maxHp: s.hp, n: row, pt: -k * s.gap, hit })
        }
        return
      }
      const s = S.iceline
      const a = yaw + s.angles[i]
      const p = at(s.off)
      make(w, 'iceline', id, el, b, a, { x: p.x, z: p.z, half: s.half, deep: 0.3, high: s.high, n: i })
      fx(w, 'launch', id, el, b.id, p.x, p.z, 0, a, 0.8, 0.16, 'iceline', i)
      return
    }
    case 'ride':
      make(w, 'ride', id, el, b, yaw, { half: S.ride.half, deep: S.ride.deep, high: S.ride.high })
      fx(w, 'rise', id, el, b.id, b.x, b.z, 0, yaw, 1, 0.3, 'ride')
      return
    case 'go':
      fx(w, 'launch', id, el, b.id, b.x, b.z, 0, yaw, 0.8, 0.15, 'ride')
      return
    case 'brake':
      return
    case 'down': {
      const t = standing(w, b.id, 'ride')[0]
      if (id === 'stone-kick') fx(w, 'plant', id, el, b.id, b.x, b.z, 0, yaw, 0.8, 0.14)
      if (!t) return
      endThing(t)
      fx(w, 'slam', id, el, b.id, b.x, b.z, 0, yaw, 1.1, 0.35, 'ride')
      ring(w, b, id, 'ride', el, bodies, b.x, b.z, S.ride.land.r, 0.7, S.ride.land, 0.15, t.hit)
      return
    }
    case 'immune':
      if (id === 'stone-kick') fx(w, 'swing', id, el, b.id, b.x, b.z, 1.4, yaw, 0.8, 0, null, 1)
      if (id !== 'dodge') return
      fx(w, 'spin', id, el, b.id, b.x, b.z, 0, yaw, 1)
      return
    case 'apex':
    case 'vulnerable':
      return
    case 'jet': {
      for (const t of standing(w, b.id, 'pull')) endThing(t)
      make(w, 'jet', id, el, b, yaw, { y: S.jet.y, r: S.jet.r, phase: 'live' })
      fx(w, 'launch', id, el, b.id, at(0.9).x, at(0.9).z, S.jet.y, yaw, 0.7, 0.2, 'jet')
      return
    }
    case 'jetoff':
      for (const t of standing(w, b.id, id === 'water-spout' ? 'spout' : 'jet')) endThing(t)
      return
    case 'kick': {
      const s = S.kick
      const p = at(s.ahead)
      const end = at(s.ahead + s.r)
      const c = coverBetween(w, b.x, b.z, end.x, end.z, 0.9, 0.2, -1, b.id)
      if (c) hurtCover(w, c.thing, s.breaks, 0.4)
      for (const o of bodies) {
        if (!canHit(b, o) || o.y > 2.4 || Math.hypot(o.x - p.x, o.z - p.z) > s.r * bigNow(w) + o.r || coverBetween(w, b.x, b.z, o.x, o.z, 0.9, 0)) continue
        strike(w, { move: id, kind: 'gauntlets', el, by: b.id }, o, s, f.x, f.z, o.x, o.y + 1.4, o.z, b.x, b.z, 0.5)
      }
      return
    }
    case 'swirl': {
      // where they stand now; whoever sees the grass boil has until the water comes to be gone
      const s = id === 'ice-prison' ? { ...S.spout, ...S.cage } : S.spout
      const foe = foeOf(b, bodies, w)
      const d = foe ? Math.min(s.far, Math.max(s.near, Math.hypot(foe.x - b.x, foe.z - b.z))) : 4
      const p = at(d)
      make(w, 'spout', id, el, b, yaw, { x: p.x, z: p.z, half: s.r, deep: s.r, high: s.high, r: s.r })
      fx(w, 'gather', id, el, b.id, p.x, p.z, 0, yaw, 1)
      return
    }
    case 'spout': {
      const s = S.spout
      const t = standing(w, b.id, 'spout')[0]
      if (!t) return
      t.phase = 'live'
      t.pt = 0
      fx(w, 'launch', id, el, b.id, t.x, t.z, 0, yaw, 1.3, 0.45, 'spout')
      for (const o of bodies) {
        if (!canHit(b, o) || o.y > t.high || Math.hypot(o.x - t.x, o.z - t.z) > t.r + o.r) continue
        // (the big splash of a wave is what it looks like on them)
        strike(w, { move: id, kind: 'tide', el, by: b.id }, o, { damage: s.damage, knock: s.knock, launch: s.launch, soak: true }, f.x, f.z, o.x, o.y + 0.9, o.z, b.x, b.z, 0.3)
      }
      return
    }
    case 'lash':
      make(w, 'whip', id, el, b, yaw, { y: S.whip.y, r: 0.1, len: S.whip.range, ...(w.boost ? { run: S.whip.range * (1 + (w.boost.size - 1) * 0.6) } : {}) })
      fx(w, 'launch', id, el, b.id, at(0.8).x, at(0.8).z, S.whip.y, yaw, 0.7, 0.1, 'whip')
      return
    case 'freeze': {
      if (id === 'ice-prison') return closeCage(w, b, yaw, bodies)
      const t = standing(w, b.id, 'icewall').filter((o) => o.phase === 'rise')[0]
      if (!t) return
      t.phase = 'live'
      t.pt = 0
      t.hp = Math.min(S.icewall.hp, S.icewall.hp - (S.icewall.wet - t.hp))
      fx(w, 'freeze', id, el, b.id, t.x, t.z, 1.2, t.yaw, t.half, 0.2, 'icewall')
      return
    }
    case 'surge': {
      for (const t of standing(w, b.id, 'orb')) w.things.splice(w.things.indexOf(t), 1) // the sphere becomes the wave
      const s = S.tide
      const p = at(s.off)
      make(w, 'tide', id, el, b, yaw, { x: p.x, z: p.z, half: s.half, deep: s.deep, high: s.high, r: s.half, vx: f.x * s.speed, vz: f.z * s.speed })
      fx(w, 'launch', id, el, b.id, p.x, p.z, 1.4, yaw, 1.7, 0.6, 'tide')
      return
    }
    case 'crack':
      fx(w, 'crack', id, el, b.id, b.x, b.z, 1.1, yaw, 0.8, 0.12, 'prison')
      return
    case 'burst':
      if (id === 'frost-nova') return frostNova(w, b, yaw)
      meltPrison(w, b.id, true)
      fx(w, 'burst', id, el, b.id, b.x, b.z, 1, yaw, 1.3, 0.6, 'prison')
      ring(w, b, id, 'prison', el, bodies, b.x, b.z, S.free.r, 1.4, S.free, 0.3)
      return
  }
}

/**
 * A charged move goes off: the shock of it runs out round the caster as well, thrown up and back by it whoever stands
 * close. Stone smashes the ground open, fire breaks out in a ring, water bursts outward, the wind lets go.
 */
export function chargeShock(w: BendWorld, b: BendBody, id: BendMoveId, level: number, bodies: readonly BendBody[]): void {
  if (level < HOLD.shock) return
  const el = elOf(id)
  const s = SHOCK[chargeElement(el)]
  const was = w.boost
  w.boost = null // (its own numbers say how big it is)
  const r = s.r * (0.5 + 0.5 * level)
  if (el === 'earth') {
    fx(w, 'stomp', 'ground-pound', el, b.id, b.x, b.z, 0, b.yaw, 0.9 + 1.2 * level, 0.35 + 0.5 * level)
    fx(w, 'slam', 'ground-pound', el, b.id, b.x, b.z, 0, b.yaw, 0.8 + 1.1 * level, 0.3, 'ride')
  } else if (el === 'water') fx(w, 'splash', 'ground-pound', el, b.id, b.x, b.z, 1, b.yaw, 0.7 + 0.8 * level, 0.25 + 0.35 * level, 'orb')
  else fx(w, 'slam', 'ground-pound', el, b.id, b.x, b.z, 0, b.yaw, 1 + 1.2 * level, 0.25 + 0.4 * level, 'ringwave')
  ring(w, b, id, el === 'earth' ? 'ride' : el === 'water' ? 'tide' : 'ringwave', el, bodies, b.x, b.z, r, 1.2, { damage: s.damage * level, knock: s.knock * (0.5 + 0.5 * level), launch: s.launch * level, heavy: level > 0.6, soak: el === 'water' }, 0.3)
  w.boost = was
}

/** The frost under them closes: whoever still stands there is held fast. */
function closeCage(w: BendWorld, b: BendBody, yaw: number, bodies: readonly BendBody[]): void {
  const s = SHAPE.cage
  const spot = standing(w, b.id, 'spout')[0]
  if (!spot) return
  w.things.splice(w.things.indexOf(spot), 1)
  // six short lines of ice run in from all round (for the eye: they hurt nobody)
  for (let i = 0; i < 6; i++) {
    const a = yaw + (i / 6) * Math.PI * 2
    const p = ahead(spot, a, -2.1 * bigNow(w))
    make(w, 'iceline', 'ice-prison', 'water', b, a, { x: p.x, z: p.z, half: 0.4, deep: 0.3, high: 1.1, n: i % 3, run: 1.7 * bigNow(w), power: 0, hit: bodies.map((o) => o.id) })
  }
  fx(w, 'launch', 'ice-prison', 'water', b.id, spot.x, spot.z, 0, yaw, 1, 0.3, 'iceline', 2)
  for (const o of bodies) {
    if (!canHit(b, o) || o.y > 1.1 || Math.hypot(o.x - spot.x, o.z - spot.z) > spot.r + o.r) continue
    strike(w, { move: 'ice-prison', kind: 'iceline', el: 'water', by: b.id }, o, { damage: s.damage, knock: 0, chill: s.chill, soak: true, heavy: false }, o.x - b.x, o.z - b.z, o.x, 0.8, o.z, spot.x, spot.z, 0.2)
  }
}

/** A move was broken off or cut short: what it was still holding falls apart. */
export function stopMove(w: BendWorld, by: number, id: BendMoveId): void {
  for (const t of w.things) {
    if (t.by !== by || t.move !== id || t.phase === 'end') continue
    const held = isCarried(t) || ((t.kind === 'icewall' || t.kind === 'spout') && t.phase === 'rise')
    if (!held) continue
    fx(w, t.el === 'water' ? 'splash' : 'crumble', id, t.el, by, t.x, t.z, t.kind === 'orb' ? t.y : heightNow(t) * 0.5, t.yaw, t.kind === 'orb' ? 1.4 : Math.max(0.5, t.half), 0.1, t.kind)
    endThing(t)
  }
}

// ---- one tick -------------------------------------------------------------------------------------------------

/** The spot on the field past which nothing goes on (m from the middle). */
export const FIELD = 60
/** Whether something that flies has left the ring (an open field has no such edge). */
export const outside = (w: BendWorld, t: { x: number; z: number }): boolean => !w.open && Math.hypot(t.x, t.z) > FIELD

export function stepBendWorld(w: BendWorld, dt: number, bodies: readonly BendBody[]): void {
  w.time += dt
  const n = w.things.length // things made in this tick wait for the next
  for (let i = 0; i < n; i++) {
    const t = w.things[i]
    if (!t) break
    t.t += dt
    t.pt += dt
    if (t.phase === 'end') continue
    w.boost = t.boost ?? null
    const own = bodies.find((b) => b.id === t.by)
    if (w.open && t.phase === 'live' && (t.vx || t.vz) && !isCarried(t) && w.open.solid(t.kind, t.half / bigOf(t), t.x + t.vx * dt, t.z + t.vz * dt)) {
      // a house, a trunk or a city's wall is in the way
      fx(w, t.el === 'earth' ? 'break' : t.el === 'water' ? 'splash' : 'block', t.move, t.el, t.by, t.x, t.z, Math.max(t.y, 0.5), t.yaw, Math.min(1.4, 0.5 + (t.half / bigOf(t)) * 0.5), 0.12, t.kind)
      endThing(t)
      continue
    }
    if (isCarried(t)) carry(t, own)
    if (t.phase === 'rise' && t.pt >= riseTime(t) && !waits(t)) {
      t.phase = 'live'
      t.pt = 0
    }
    switch (t.kind) {
      case 'half': stepHalf(w, t, dt, bodies); break
      case 'slab': case 'shard': if (t.phase === 'live') stepStone(w, t, dt, bodies); break
      case 'face': if (t.vx || t.vz) stepFace(w, t, dt, bodies); break
      case 'spikes': stepRow(w, t, bodies); break
      case 'fissure': stepFissure(w, t, dt, bodies); break
      case 'sign': stepSignature(w, t, dt, bodies); break
      case 'ride': if (own) stepRide(w, t, own, bodies); break
      case 'jet': if (own) stepJet(w, t, dt, own, bodies); break
      case 'iceline': stepLine(w, t, dt, bodies); break
      case 'tide': stepTide(w, t, dt, bodies); break
      case 'whip': if (own) stepWhip(w, t, dt, own, bodies); break
      case 'wall': if (isFlung(t)) stepShove(w, t, dt, bodies)
        else if (t.phase === 'live' && t.pt >= SHAPE.wall.live) fade(w, t); break
      case 'icewall': {
        if (isFlung(t)) {
          stepShove(w, t, dt, bodies)
          break
        }
        const wet = t.move === 'water-wall'
        if (wet) t.hp = Math.min(t.maxHp, t.hp + SHAPE.waterwall.mend * dt) // it runs together again
        if (t.phase === 'live' && t.pt >= (wet ? SHAPE.waterwall.live : SHAPE.icewall.live)) fade(w, t)
        break
      }
      case 'spout':
        if (t.phase === 'live' && t.pt >= SHAPE.spout.live) endThing(t)
        // (it goes on boiling until the water comes)
        else if (t.phase === 'rise' && Math.floor(t.pt / 0.1) > Math.floor((t.pt - dt) / 0.1)) fx(w, 'gather', t.move, t.el, t.by, t.x, t.z, 0, t.yaw, 0.6, 0, null, 1)
        break
      case 'prison': {
        const v = bodies.find((b) => b.id === t.on)
        if (v) {
          t.x = v.x
          t.z = v.z
          t.y = v.y
        }
        if (!v || !v.alive) endThing(t)
        break
      }
      case 'bolt': case 'stream': case 'firewall': case 'twister': stepFireAir(w, t, dt, own, bodies); break
    }
  }
  w.boost = null
  for (let i = w.things.length - 1; i >= 0; i--) {
    const t = w.things[i]
    if (t.phase === 'end' && t.pt >= endTime(t)) w.things.splice(i, 1)
  }
}

/** Things that stay in their first phase until the move's own mark (or their own rule) moves them on. */
function waits(t: BendThing): boolean {
  return t.kind === 'slab' || (t.kind === 'icewall' && t.move !== 'water-wall') || t.kind === 'spout' || t.kind === 'orb' || t.kind === 'iceline' || (t.kind === 'shard' && t.move === 'slab-shot')
}

function fade(w: BendWorld, t: BendThing): void {
  fx(w, t.el !== 'water' ? 'crumble' : t.move === 'water-wall' ? 'splash' : 'shatter', t.move, t.el, t.by, t.x, t.z, t.high * 0.4, t.yaw, t.half, 0, t.kind)
  endThing(t)
}

/** How high something held in the air hangs: a bigger one higher, so that it stays clear of the ground. */
const clear = (y: number, t: BendThing): number => (t.boost ? Math.max(y, t.high * 0.54) : y)

function carry(t: BendThing, b: BendBody | undefined): void {
  if (!b || !b.alive) {
    endThing(t)
    return
  }
  const S = SHAPE
  t.yaw = b.yaw
  let d = 0
  let left = 0
  if (t.kind === 'wedge') d = S.wedge.off
  else if (t.kind === 'face') d = S.face.off
  else if (t.kind === 'slab') {
    d = S.slab.off
    t.y = clear(S.slab.y, t) * riseShare(t)
  } else if (t.kind === 'shard') {
    d = S.slab.off - 0.15
    left = t.n * S.shard.side * bigOf(t)
    t.y = clear(S.slab.y + 0.25, t) * riseShare(t)
  } else if (t.kind === 'orb') d = S.orb.off
  else if (t.kind === 'ride') t.y = b.y
  const p = ahead(b, b.yaw, t.boost && d ? d + t.deep * (1 - 1 / t.boost.size) : d, left)
  t.x = p.x
  t.z = p.z
}

/** Whether a fighter's body crosses the height band a thing fills (from its bottom to its top). */
export const within = (b: BendBody, low: number, top: number): boolean => b.y < top && b.y + b.tall > low

/** The first fighter a ball of radius `r` meets on its way from a to b before `limit` (0..1), or null. */
export function firstBody(t: BendThing, bodies: readonly BendBody[], ax: number, az: number, bx: number, bz: number, r: number, low: number, top: number, limit: number): { b: BendBody; u: number } | null {
  let best: { b: BendBody; u: number } | null = null
  const dx = bx - ax
  const dz = bz - az
  const dd = dx * dx + dz * dz
  for (const b of bodies) {
    if (!canHit(t, b) || t.hit.includes(b.id) || !within(b, low, top)) continue
    const u = dd > 1e-9 ? clamp01(((b.x - ax) * dx + (b.z - az) * dz) / dd) : 0
    const near = Math.hypot(ax + dx * u - b.x, az + dz * u - b.z)
    if (near > r + b.r || u > limit) continue
    if (!best || u < best.u) best = { b, u }
  }
  return best
}

function stepStone(w: BendWorld, t: BendThing, dt: number, bodies: readonly BendBody[]): void {
  const main = t.kind === 'slab'
  const s = main ? SHAPE.slab : SHAPE.shard
  const burst = t.move === 'stone-wall'
  const range = burst ? SHAPE.burst.range : s.range
  const ax = t.x
  const az = t.z
  const bx = ax + t.vx * dt
  const bz = az + t.vz * dt
  const c = coverBetween(w, ax, az, bx, bz, t.y, t.r * 0.6)
  const hit = firstBody(t, bodies, ax, az, bx, bz, t.r, t.y - t.high * 0.5, t.y + t.high * 0.5, c ? c.u : 1)
  const dir = Math.hypot(t.vx, t.vz) || 1
  if (hit) {
    const x = ax + (bx - ax) * hit.u
    const z = az + (bz - az) * hit.u
    const blow = burst ? SHAPE.burst : s
    strike(w, t, hit.b, { damage: blow.damage * t.power, knock: blow.knock, launch: main ? SHAPE.slab.launch : 0, heavy: main }, t.vx / dir, t.vz / dir, x, t.y, z, ax, az, main ? 0.5 : 0.12)
    t.x = x
    t.z = z
    fx(w, 'break', t.move, 'earth', t.by, x, z, t.y, t.yaw, main ? 0.9 : 0.35, 0, t.kind)
    endThing(t)
    return
  }
  if (c) {
    t.x = ax + (bx - ax) * c.u
    t.z = az + (bz - az) * c.u
    knockCover(w, t, c.thing, s.breaks * t.power, main ? 0.4 : 0.1)
    fx(w, 'break', t.move, 'earth', t.by, t.x, t.z, t.y, t.yaw, main ? 0.9 : 0.35, 0, t.kind)
    endThing(t)
    return
  }
  t.x = bx
  t.z = bz
  t.len += dir * dt
  // it drops as it tires, and breaks up on the ground
  const tired = clamp01((t.len / range - 0.7) / 0.3)
  t.y = Math.max(t.high * 0.4, t.y - tired * 5 * dt)
  if (t.len >= range || outside(w, t)) {
    fx(w, 'break', t.move, 'earth', t.by, t.x, t.z, 0.2, t.yaw, main ? 0.7 : 0.3, 0.05, t.kind)
    endThing(t)
  }
}

/** Whether a flying stone in the way of the wave is swept up by it (it tires the wave). */
function sweepStones(w: BendWorld, tide: BendThing): void {
  for (const o of w.things) {
    if (o.side === tide.side || o.phase !== 'live' || (o.kind !== 'slab' && o.kind !== 'half')) continue
    const p = inFrame(tide, o.x, o.z)
    if (Math.abs(p.across) > tide.half + o.r || Math.abs(p.along) > tide.deep + o.r) continue
    tide.power -= o.kind === 'slab' ? 0.35 : 0.25
    fx(w, 'splash', o.move, 'water', tide.by, o.x, o.z, 1.2, tide.yaw, 0.9, 0.2, 'tide')
    fx(w, 'break', o.move, 'earth', o.by, o.x, o.z, 1, o.yaw, 0.7, 0, o.kind)
    endThing(o)
  }
}

function stepHalf(w: BendWorld, t: BendThing, dt: number, bodies: readonly BendBody[]): void {
  const s = SHAPE.half
  if (t.phase !== 'live') return
  // it ploughs hard, then digs in: the speed falls off so that it stops after `stop` metres
  const v0 = s.speed
  const left = Math.max(0, 1 - t.len / s.stop)
  const v = v0 * Math.sqrt(Math.max(0.02, left))
  const dx = Math.sin(t.yaw)
  const dz = Math.cos(t.yaw)
  t.vx = dx * v
  t.vz = dz * v
  const bx = t.x + t.vx * dt
  const bz = t.z + t.vz * dt
  const c = coverBetween(w, t.x, t.z, bx, bz, 0.7, 0.3, t.id)
  const hit = firstBody(t, bodies, t.x, t.z, bx, bz, t.r, 0, t.high * 0.85, c ? c.u : 1)
  if (hit) {
    t.hit.push(hit.b.id)
    // thrown aside, away from the other half
    const kx = dx * 0.7 + dz * 0.5 * t.n
    const kz = dz * 0.7 - dx * 0.5 * t.n
    strike(w, t, hit.b, { damage: s.damage * t.power, knock: s.knock, launch: s.launch }, kx, kz, hit.b.x, 1, hit.b.z, t.x, t.z, 0.35)
  }
  if (c) {
    knockCover(w, t, c.thing, s.breaks * t.power, 0.3)
    t.x += (bx - t.x) * c.u
    t.z += (bz - t.z) * c.u
    fx(w, 'break', t.move, 'earth', t.by, t.x, t.z, 0.8, t.yaw, 0.8, 0.1, 'half')
    endThing(t)
    return
  }
  t.x = bx
  t.z = bz
  t.len += v * dt
  if (t.len >= s.stop * 0.985 || t.pt > 1) {
    fx(w, 'crumble', t.move, 'earth', t.by, t.x, t.z, 0.5, t.yaw, 0.7, 0.05, 'half')
    endThing(t)
  }
}

function stepFace(w: BendWorld, t: BendThing, dt: number, bodies: readonly BendBody[]): void {
  const s = SHAPE.face
  const bx = t.x + t.vx * dt
  const bz = t.z + t.vz * dt
  const c = coverBetween(w, t.x, t.z, bx, bz, 0.8, s.deep, t.id)
  const bonus = Math.min(s.storedMax, t.power * s.stored)
  for (const b of bodies) {
    if (!canHit(t, b) || t.hit.includes(b.id) || !within(b, 0, t.high * 0.9)) continue
    const p = inFrame(t, b.x, b.z)
    if (Math.abs(p.across) > t.half + b.r || p.along < -t.deep - b.r || p.along > t.deep + b.r + s.speed * dt) continue
    if (c && coverBetween(w, t.x, t.z, b.x, b.z, 0.8, 0, t.id)) continue
    t.hit.push(b.id)
    strike(w, t, b, { damage: s.damage + bonus, knock: s.knock, launch: s.launch }, t.vx, t.vz, b.x, 1.1, b.z, t.x, t.z, 0.45)
  }
  if (c) knockCover(w, t, c.thing, s.breaks + bonus, 0.35)
  t.x = bx
  t.z = bz
  t.len += Math.hypot(t.vx, t.vz) * dt
  if (c || t.hit.length || t.len >= s.run) {
    fx(w, 'break', t.move, 'earth', t.by, t.x, t.z, 0.9, t.yaw, 1, 0.12, 'face')
    endThing(t)
  }
}

/** A wall on its way: it carries whom it meets off with it and breaks there, or on the first cover in its way. */
function stepShove(w: BendWorld, t: BendThing, dt: number, bodies: readonly BendBody[]): void {
  const s = SHAPE.shove[t.move]!
  const go = Math.hypot(t.vx, t.vz) * dt
  const bx = t.x + t.vx * dt
  const bz = t.z + t.vz * dt
  const c = coverBetween(w, t.x, t.z, bx, bz, 0.8, t.half * 0.4, t.id, t.by)
  for (const b of bodies) {
    if (!canHit(t, b) || t.hit.includes(b.id) || !within(b, 0, t.high * 0.9)) continue
    // (it need not face the way it goes: the body is met anywhere along this tick's way)
    if (meets(t, b.x, b.z, b.x - t.vx * dt, b.z - t.vz * dt, b.r) < 0) continue
    if (c && coverBetween(w, t.x, t.z, b.x, b.z, 0.8, 0, t.id, t.by)) continue
    t.hit.push(b.id)
    strike(w, t, b, s, t.vx, t.vz, b.x, 1.1, b.z, t.x, t.z, 0.5)
  }
  if (c) hurtCover(w, c.thing, s.breaks, 0.45)
  t.x = bx
  t.z = bz
  t.len += go
  if (c || t.hit.length || t.len >= s.range || outside(w, t)) {
    fx(w, t.el === 'earth' ? 'break' : t.move === 'water-wall' ? 'splash' : 'shatter', t.move, t.el, t.by, t.x, t.z, heightNow(t) * 0.5, t.yaw, t.half, 0.35, t.kind)
    endThing(t)
  }
}

/** Where a whip points on its way round, against the way its owner faces (radians): from their right to their left. */
export function whipAngle(t: BendThing): number {
  const u = clamp01(t.t / SHAPE.whip.swing)
  return (u * 2 - 1) * SHAPE.whip.arc * (t.n ? -1 : 1)
}

function stepWhip(w: BendWorld, t: BendThing, dt: number, own: BendBody, bodies: readonly BendBody[]): void {
  const s = SHAPE.whip
  t.x = own.x
  t.z = own.z
  t.y = own.y + s.y
  const was = whipAngle({ ...t, t: Math.max(0, t.t - dt) })
  const now = whipAngle(t)
  const range = t.run ?? s.range
  t.yaw = own.yaw + now
  t.len = range
  const lo = Math.min(was, now) - 0.12
  const hi = Math.max(was, now) + 0.12
  // cover in its way shortens it, and takes the lash (once each)
  const e = ahead(own, t.yaw, range)
  const c = coverBetween(w, own.x, own.z, e.x, e.z, t.y, 0.1, t.id, t.by)
  if (c) {
    t.len = Math.max(0.5, c.u * range)
    if (!t.hit.includes(-c.thing.id)) {
      t.hit.push(-c.thing.id)
      hurtCover(w, c.thing, s.breaks * t.power, 0.15)
    }
  }
  for (const b of bodies) {
    if (!canHit(t, b) || t.hit.includes(b.id) || b.y > 1.5) continue
    const p = inFrame(own, b.x, b.z)
    const d = Math.hypot(p.across, p.along)
    const a = Math.atan2(p.across, p.along)
    const wide = Math.atan2(b.r, Math.max(0.3, d))
    if (d > range + b.r || a < lo - wide || a > hi + wide || coverBetween(w, own.x, own.z, b.x, b.z, 0.9, 0)) continue
    t.hit.push(b.id)
    // toward its owner, but never into them
    const pull = Math.min(s.knock, Math.max(0, d - 1.7) * 3)
    strike(w, t, b, { damage: s.damage * t.power, knock: pull, soak: true, heavy: t.power > 1 }, own.x - b.x, own.z - b.z, b.x, 1.1, b.z, own.x, own.z, 0.25)
  }
  if (t.t >= s.swing) endThing(t)
}

function stepRow(w: BendWorld, t: BendThing, bodies: readonly BendBody[]): void {
  const s = SHAPE.spikes
  if (t.pt < 0) return
  const fresh = t.len === 0
  if (fresh) {
    // it breaks out now (`len` 1 from here on): cover in the way takes the blow and the march ends there
    t.len = 1
    const own = bodies.find((b) => b.id === t.by)
    const c = own ? coverBetween(w, own.x, own.z, t.x, t.z, 0.4, 0, t.id, t.by) : null
    if (c) {
      hurtCover(w, c.thing, s.breaks, 0.35)
      for (const o of w.things) if (o === t || (o.hit === t.hit && o.pt < 0)) gone(o)
      return
    }
    fx(w, 'rise', t.move, 'earth', t.by, t.x, t.z, 0, t.yaw, 0.7 + (t.high / bigOf(t)) * 0.3, 0.2 + (t.high / bigOf(t)) * 0.07, 'spikes', t.n)
  }
  if (fresh || t.phase === 'rise') {
    for (const b of bodies) {
      if (!canHit(t, b) || t.hit.includes(b.id) || b.y > t.high * 0.5) continue
      const p = inFrame(t, b.x, b.z)
      if (Math.abs(p.across) > t.half + b.r * 0.6 || Math.abs(p.along) > t.deep + b.r + 0.25) continue
      t.hit.push(b.id)
      strike(w, t, b, t.up === undefined ? s : { damage: s.damage * t.power, knock: s.knock, launch: t.up }, Math.sin(t.yaw), Math.cos(t.yaw), b.x, 0.9, b.z, t.x - Math.sin(t.yaw), t.z - Math.cos(t.yaw), 0.45)
    }
  }
  if (t.phase === 'live' && t.pt >= s.live) {
    fx(w, 'crumble', t.move, 'earth', t.by, t.x, t.z, 0.3, t.yaw, t.half * 0.7, 0, 'spikes', t.n)
    endThing(t)
  }
}

function stepRide(w: BendWorld, t: BendThing, own: BendBody, bodies: readonly BendBody[]): void {
  const s = SHAPE.ride
  // the slab's own speed, from where the rider has got to
  const p = ahead(own, own.yaw, 0.5)
  const speed = Math.hypot(t.vx, t.vz)
  if (speed < 3) return
  const dx = t.vx / speed
  const dz = t.vz / speed
  for (const b of bodies) {
    if (!canHit(t, b) || t.hit.includes(b.id) || !within(b, own.y - 0.3, own.y + 1.6)) continue
    if (Math.hypot(b.x - p.x, b.z - p.z) > s.ram + b.r) continue
    if (coverBetween(w, own.x, own.z, b.x, b.z, 0.8, 0)) continue
    t.hit.push(b.id)
    strike(w, t, b, s, dx, dz, b.x, own.y + 0.8, b.z, own.x, own.z, 0.45)
  }
  const q = ahead(own, Math.atan2(dx, dz), 1.3)
  const c = coverBetween(w, own.x, own.z, q.x, q.z, own.y + 0.5, 0.2, -1, t.by)
  if (c && !t.hit.includes(-c.thing.id)) {
    t.hit.push(-c.thing.id) // one knock at each wall
    hurtCover(w, c.thing, s.breaks, 0.4)
  }
}

/** Tell the world how fast a rider's slab goes now (m/s): the game steers it. */
export function driveRide(w: BendWorld, by: number, vx: number, vz: number): void {
  for (const t of w.things) {
    if (t.kind !== 'ride' || t.by !== by || t.phase === 'end') continue
    t.vx = vx
    t.vz = vz
  }
}

function stepJet(w: BendWorld, t: BendThing, dt: number, own: BendBody, bodies: readonly BendBody[]): void {
  const s = SHAPE.jet
  const f = forward(own.yaw)
  const from = 0.8
  t.x = own.x + f.x * from
  t.z = own.z + f.z * from
  t.y = own.y + s.y
  const want = Math.min(s.range, t.len + s.speed * dt)
  const ex = t.x + f.x * want
  const ez = t.z + f.z * want
  const c = coverBetween(w, own.x, own.z, ex, ez, t.y, s.r)
  const total = want + from
  let reach = c ? Math.max(0, c.u * total - from) : want
  const probe: BendThing = { ...t, hit: [] } // the jet strikes again on every beat
  const hit = firstBody(probe, bodies, own.x, own.z, own.x + f.x * (reach + from), own.z + f.z * (reach + from), t.r + 0.1, t.y - 0.3, t.y + 0.3, 1)
  if (hit) reach = Math.max(0, hit.u * (reach + from) - from)
  t.len = reach
  const beat = Math.floor(t.pt / s.tick) > Math.floor((t.pt - dt) / s.tick) || t.pt - dt <= 0
  if (!beat) return
  const x = t.x + f.x * reach
  const z = t.z + f.z * reach
  if (hit) strike(w, t, hit.b, { damage: s.damage * t.power, knock: s.knock, soak: true, heavy: false }, f.x, f.z, x, t.y, z, own.x, own.z, 0.1)
  else if (c && reach < want) {
    knockCover(w, t, c.thing, s.breaks, 0.05)
    fx(w, 'splash', t.move, 'water', t.by, x, z, t.y, own.yaw, 0.5, 0, 'jet')
  }
}

function stepLine(w: BendWorld, t: BendThing, dt: number, bodies: readonly BendBody[]): void {
  const s = SHAPE.iceline
  const f = forward(t.yaw)
  if (t.phase === 'live') {
    if (t.pt < s.hold) return
    fx(w, 'shatter', t.move, 'water', t.by, t.x + f.x * t.len * 0.5, t.z + f.z * t.len * 0.5, 0.4, t.yaw, 0.6, 0, 'iceline', t.n)
    endThing(t)
    return
  }
  const a = t.len
  const range = t.run ?? s.range
  let b = Math.min(range, a + s.speed * dt)
  // (it runs along the ground, so it goes under its maker's own wall as the rows of stone do)
  const c = coverBetween(w, t.x, t.z, t.x + f.x * b, t.z + f.z * b, 0.4, 0.1, -1, t.by)
  if (c) b = Math.max(a, c.u * b)
  const hit = firstBody(t, bodies, t.x + f.x * a, t.z + f.z * a, t.x + f.x * b, t.z + f.z * b, t.half, 0, s.high * 0.6 * bigOf(t), 1)
  if (hit) {
    t.hit.push(hit.b.id)
    const last = t.n === s.angles.length - 1
    strike(w, t, hit.b, { damage: s.damage, knock: last ? s.knock * 1.4 : s.knock, chill: t.chill ?? 1, soak: true, heavy: false }, f.x, f.z, hit.b.x, 0.8, hit.b.z, t.x, t.z, 0.2)
  }
  t.len = b
  if (c) knockCover(w, t, c.thing, s.breaks * t.power, 0.15)
  if (c || b >= range) {
    t.phase = 'live'
    t.pt = 0
  }
}

function stepTide(w: BendWorld, t: BendThing, dt: number, bodies: readonly BendBody[]): void {
  const s = SHAPE.tide
  const sp = Math.hypot(t.vx, t.vz) || 1
  const bx = t.x + t.vx * dt
  const bz = t.z + t.vz * dt
  sweepStones(w, t)
  const lead = 0.4 // the crest runs this far ahead of the wave's middle
  const fx0 = t.vx / sp
  const fz0 = t.vz / sp
  const c = coverBetween(w, t.x, t.z, bx + fx0 * (t.deep + lead), bz + fz0 * (t.deep + lead), 0.6, t.half * 0.35, t.id, t.by)
  if (c) {
    const need = c.thing.hp
    const has = s.breaks * t.power * (w.boost?.damage ?? 1)
    const broke = hurtCover(w, c.thing, s.breaks * t.power, 0.5)
    fx(w, 'splash', t.move, 'water', t.by, c.thing.x, c.thing.z, 1.2, t.yaw, 1.4, 0.3, 'tide')
    if (broke) t.power *= clamp01(1 - (need / has) * 0.6)
    else t.power = 0
  }
  if (t.power > 0.15) {
    for (const b of bodies) {
      if (!canHit(t, b) || t.hit.includes(b.id) || b.y > t.high * 0.75) continue
      const p = inFrame(t, b.x, b.z)
      if (Math.abs(p.across) > t.half + b.r * 0.7 || p.along < -t.deep - b.r || p.along > t.deep + lead + b.r + sp * dt) continue
      if (coverBetween(w, t.x - fx0 * 0.5, t.z - fz0 * 0.5, b.x, b.z, 0.6, 0, t.id, t.by)) continue
      t.hit.push(b.id)
      strike(w, t, b, { damage: s.damage * t.power, knock: s.knock * (0.5 + 0.5 * t.power), launch: s.launch, soak: true, heavy: true }, fx0, fz0, b.x, 1.2, b.z, t.x, t.z, 0.5)
    }
  }
  t.x = bx
  t.z = bz
  t.len += sp * dt
  if (t.power <= 0.15 || t.len >= s.range || outside(w, t)) {
    fx(w, 'splash', t.move, 'water', t.by, t.x, t.z, 0.8, t.yaw, 1.5, 0.15, 'tide')
    endThing(t)
  }
}

/** How big the wave stands now (0..1): it climbs, runs, and sinks over its last metres. */
export function tideSwell(t: BendThing): number {
  if (t.phase === 'end') return Math.max(0, 1 - endShare(t) * 1.4) * 0.6
  const tail = clamp01((SHAPE.tide.range - t.len) / 3.5)
  return riseShare(t) * (0.6 + 0.4 * tail) * (0.55 + 0.45 * clamp01(t.power))
}

/** Seconds of ice a freeze lasts, for the prison's drawing. */
export const FREEZE_TIME = BENDING.held.freeze

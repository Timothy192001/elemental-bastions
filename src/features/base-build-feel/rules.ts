// The plugin's numbers and pure rules: how a ghost snaps onto a plot, how a building comes up, where its flags stand and what
// drifts round it. No three.js, no page.
import type { FactionId, Rng } from '../../bases/core/index.ts'
import type { Building, Structure } from '../../bases/integration/city-details/construction.ts'

export type Quality = 'low' | 'medium' | 'high'

/** From 0 to 1 and a little past it on the way: with `past` 0 it only slows down, with 1.7 it goes a tenth too far. */
export function settle(t: number, past: number): number {
  const u = t - 1
  return 1 + u * u * ((past + 1) * u + past)
}

/** When `settle` is at 1 for the first time (0..1): the moment of the click. */
export const arrival = (past: number): number => 1 / (past + 1)

// ---- the ghost

/** Seconds and metres. */
export const SNAP = {
  time: 0.26,
  past: 1.8,
  /** it comes in from the side of the plot that was chosen before, and from above */
  from: 1.5,
  above: 0.55,
  /** another kind on the same plot grows from this share of its height */
  swap: 0.82,
  /** how long the click's flash and its ring on the ground last */
  flash: 0.3,
  ring: 0.55,
  /** refused: how long, how far to each side, how many swings */
  no: 0.46,
  shake: 0.13,
  swings: 3,
  /** how often it is asked whether somebody stands in the way */
  look: 0.2,
  /** from a building that stands to the ghost of its next level */
  rest: 0.7,
  /** seconds in which it comes and goes */
  fade: 0.12,
  /** shapes that are kept once made: every kind, and the next levels of two */
  keep: 8,
} as const

/** The corners drawn round the chosen plot (m): just outside the panel's own frame. They close in from `far` times that. */
export const MARK = {
  wide: 4.2,
  deep: 3.1,
  far: 1.4,
  /** how long a corner's arms are, and how thick */
  arm: 1.15,
  line: 0.055,
  /** how far a ring on the ground runs, and the edge of the sheet it is all drawn on */
  ring: 6.6,
  sheet: 14,
  /** above the yard's floor, which lies at 0 */
  up: 0.05,
} as const

/** Milliseconds the phone shakes (one that can, and only with Vibration on): on, off, on. */
export const BUZZ = { snap: [8], up: [16], no: [24, 50, 24] } as const

/** What a ghost is drawn in: each faction's own light, and none of it near the red of one that cannot stand. */
export const GHOST_HUE: Readonly<Record<FactionId, number>> = { flame: 0xffa52e, tide: 0x5fd6ff, stone: 0xf5c84c, gale: 0x9ff3e0 }
/** Somebody is in the way. */
export const NO_HUE = 0xff3b2a

/** What the ghost is of: the next level of what stands there, the chosen kind on open ground, or nothing more to come. */
export function nextOf(there: Building | null | undefined, kind: Structure): Building | null {
  if (!there) return { kind, level: 1 }
  return there.level === 3 ? null : { kind: there.kind, level: (there.level + 1) as 2 | 3 }
}

// ---- the building that comes up

export const RISE = {
  /** seconds: at least, for each metre it comes up, at most */
  least: 0.5,
  metre: 0.04,
  most: 0.85,
  past: 1.5,
  /** m under the ground as it starts, and how much slimmer it is then */
  under: 0.1,
  slim: 0.06,
  /** what goes past 1 stretches it by this share of itself, a tall one no more than so many metres' worth */
  stretch: 0.6,
  bounce: 2.6,
  /** and draws it in by this share of that */
  squeeze: 0.4,
  /** an upgrade that adds storeys comes up by them, or at least by this (m) */
  push: 0.45,
  /** one that only grows starts no bigger than this share of itself */
  dip: 0.9,
} as const

/** How a building stands on its way up: metres under its place, and its share of its width and height. */
export interface Pose {
  y: number
  wide: number
  tall: number
}

export interface Start {
  /** metres under its place */
  sunk: number
  wide: number
  tall: number
  /** seconds */
  time: number
}

/** These grow as a whole (`architecture.ts`); the others get storeys, steps or barrels. */
export const sizeOf = (kind: Structure, level: number): number => (kind === 'stall' || kind === 'forge' ? 1 + (level - 1) * 0.16 : 1)

/**
 * Where a building starts from. `top`: how tall it will be; `was`: the top that was seen on this plot until now, 0 for open
 * ground; `low`: how far under its place that still was, for one that is replaced on its way up.
 */
export function riseFrom(out: Start, b: Building, top: number, was: number, low = 0): Start {
  out.wide = out.tall = 1
  if (was <= 0) {
    out.sunk = top + RISE.under
    out.wide = 1 - RISE.slim
  } else if (b.kind === 'tower' || b.kind === 'lodge' || b.kind === 'standard') out.sunk = Math.max(RISE.push, top - was)
  else {
    out.wide = out.tall = Math.min(RISE.dip, sizeOf(b.kind, b.level - 1) / sizeOf(b.kind, b.level))
    // (what it still has over the one before it comes out of the ground: its top never jumps)
    out.sunk = Math.max(low, out.tall * top - was)
  }
  out.time = Math.min(RISE.most, RISE.least + out.sunk * RISE.metre)
  return out
}

/** The way up at `t` (0..1) of its time: straight out of the ground, a breath too tall, still. Ends exactly in its place. */
export function risePose(out: Pose, t: number, top: number, from: Readonly<Start>): Pose {
  if (t >= 1) {
    out.y = 0
    out.wide = out.tall = 1
    return out
  }
  const p = settle(Math.max(0, t), RISE.past)
  const q = p > 1 ? 1 : p
  const over = (p - q) * Math.min(RISE.stretch, RISE.bounce / Math.max(0.1, top))
  out.y = (q - 1) * from.sunk
  out.tall = from.tall + (1 - from.tall) * q + over
  out.wide = from.wide + (1 - from.wide) * q - over * RISE.squeeze
  return out
}

// ---- flags

/** One flag: across the plot, up, and towards the building's front (the yard's middle), then its pole's length (m). */
export interface Flag {
  x: number
  y: number
  front: number
  long: number
}

/** Most flags on one building. */
export const FLAGS = 3
/** What a flag's pole is let into the roof (m). */
const FOOT = 0.1
/** Half the slope of a tiled roof (`roof` in architecture.ts). */
const PITCH = Math.tan(0.53)

/** Where the flags of a building stand: on its roof, or on a pole beside it where the roof is cloth. */
export function flagsOf({ kind, level }: Building): Flag[] {
  switch (kind) {
    case 'tower': {
      const h = 5.4 + (level - 1) * 2.3
      return [{ x: 0, y: (level === 1 ? h + 2.57 : h + 2.32 + 2.4 * PITCH) - FOOT, front: 0, long: 2.1 }]
    }
    case 'lodge': {
      const h = 3.1 + (level - 1) * 2.3
      const y = (level === 1 ? h + 0.4 : h + 0.12 + 2.7 * PITCH) - FOOT
      return [-1, 1].map((s) => ({ x: s * (level === 1 ? 3.2 : 2.9), y, front: level === 1 ? 1.9 : 0, long: 1.5 }))
    }
    case 'stall': {
      const k = sizeOf(kind, level)
      return [{ x: 1.3 * k, y: 0, front: -0.98 * k, long: level === 1 ? 3.7 : 4.6 * k }]
    }
    case 'forge': {
      if (level === 1) return [{ x: -0.58, y: 0, front: -0.53, long: 3.8 }]
      // (bracketed to the back of the chimney)
      if (level === 2) return [{ x: 0, y: 3.5, front: -0.33, long: 2 }]
      return [-1, 1].map((s) => ({ x: s * 2.6, y: 3.94 + 1.825 * PITCH - FOOT, front: 0, long: 1.5 }))
    }
    case 'standard':
      return Array.from({ length: level }, (_, n) => {
        const i = 1 - level + n * 2
        return { x: i * 0.68, y: 4.2 + level - Math.abs(i) * 0.55, front: 0, long: 1.5 }
      })
    case 'cannon':
      return [-1, 1].map((s) => ({ x: s * 1.6, y: 0.42 - FOOT, front: -1.6, long: 2.3 }))
  }
}

// ---- what is in the air

/** What a card is; the numbers are the shader's (motes.ts). */
export const CARD = { ember: 0, mist: 1, glint: 2, leaf: 3 } as const
export type Card = keyof typeof CARD
export const CARDS = Object.keys(CARD) as Card[]

/** Linear colour, and how much of it shines by itself (0: lit by the sun and the sky). */
export interface Hue {
  color: readonly [number, number, number]
  glow: number
}

/**
 * Each faction's own air. `idle`: which cards drift round a standing building, in which shares. `dust`: what is thrown up at
 * its foot as it moves. `pop`: what flies as it stands.
 */
export const AIR: Readonly<Record<FactionId, { idle: readonly (readonly [Card, number])[]; dust: Card; pop: Card; hues: Readonly<Record<Card, Hue>> }>> = {
  flame: {
    idle: [['ember', 1]], dust: 'mist', pop: 'ember',
    hues: { ember: { color: [1, 0.16, 0.01], glow: 0.9 }, mist: { color: [0.62, 0.46, 0.38], glow: 0 }, glint: { color: [2.2, 1, 0.3], glow: 0.8 }, leaf: { color: [0.2, 0.15, 0.13], glow: 0 } },
  },
  tide: {
    idle: [['glint', 0.6], ['mist', 0.4]], dust: 'mist', pop: 'glint',
    hues: { ember: { color: [0.5, 1.2, 1.6], glow: 0.6 }, mist: { color: [0.78, 0.9, 1], glow: 0.12 }, glint: { color: [0.75, 1.15, 1.35], glow: 0.55 }, leaf: { color: [0.75, 0.88, 0.95], glow: 0 } },
  },
  stone: {
    idle: [['glint', 0.72], ['leaf', 0.28]], dust: 'mist', pop: 'leaf',
    hues: { ember: { color: [1.2, 0.8, 0.3], glow: 0.5 }, mist: { color: [0.86, 0.7, 0.5], glow: 0 }, glint: { color: [1.15, 0.88, 0.5], glow: 0.35 }, leaf: { color: [0.36, 0.4, 0.13], glow: 0 } },
  },
  gale: {
    idle: [['leaf', 0.64], ['mist', 0.36]], dust: 'mist', pop: 'leaf',
    hues: { ember: { color: [1.3, 1.2, 0.9], glow: 0.5 }, mist: { color: [0.92, 0.96, 0.94], glow: 0.1 }, glint: { color: [1.2, 1.15, 0.95], glow: 0.4 }, leaf: { color: [0.98, 0.86, 0.6], glow: 0 } },
  },
}

/** Cards round one standing building, and in the pool for what is thrown up. All plots' are one draw call, the pool another. */
export const BUDGET: Readonly<Record<Quality, { idle: number; pool: number }>> = {
  low: { idle: 10, pool: 48 },
  medium: { idle: 16, pool: 80 },
  high: { idle: 22, pool: 112 },
}

/** With Reduce Motion: how fast the wind and the drift go, and the share of cards. Nothing slides, bounces or is thrown up. */
export const CALM = { pace: 0.35, share: 0.5 } as const

/** A building's room: its middle, half its width and depth at its foot, its top (m). */
export interface Room {
  x: number
  z: number
  wide: number
  deep: number
  top: number
}

/** Half the width and depth of a building's foot, as `architecture.ts` builds it. */
export function footOf({ kind, level }: Building): { wide: number; deep: number } {
  const k = sizeOf(kind, level)
  switch (kind) {
    case 'tower': return { wide: 1.86, deep: 1.86 }
    case 'lodge': return { wide: 3.46, deep: 2.16 }
    case 'stall': return { wide: 1.3 * k + (level - 1) * 0.65, deep: 0.95 * k }
    case 'forge': return { wide: level === 3 ? 3.1 : 0.95 * k + (level - 1) * 0.8, deep: level === 3 ? 1.35 : 0.6 * k }
    case 'standard': return { wide: 0.75 + level * 0.25, deep: 0.75 + level * 0.25 }
    case 'cannon': return { wide: 1.8, deep: 1.8 }
  }
}

/** One card: where it sets out, its way (m in its whole life), how long it lives (s), what it is and how big (m, half). */
export interface Mote {
  x: number
  y: number
  z: number
  gx: number
  gy: number
  gz: number
  life: number
  card: Card
  size: number
}

/** A place on the outline of a room, `out` metres outside it, and which way is out. */
function rim(room: Room, rnd: Rng, out: number): { x: number; z: number; nx: number; nz: number } {
  const u = rnd() * 2 - 1
  const side = rnd() < 0.5 ? -1 : 1
  return rnd() * (room.wide + room.deep) < room.wide
    ? { x: room.x + u * room.wide, z: room.z + side * (room.deep + out), nx: u * 0.4, nz: side }
    : { x: room.x + side * (room.wide + out), z: room.z + u * room.deep, nx: side, nz: u * 0.4 }
}

/** Which card is the `k`th: every beginning of the row has the faction's own shares. */
export function idleCard(faction: FactionId, k: number): Card {
  let at = (0.31 + k * 0.618034) % 1
  for (const [card, share] of AIR[faction].idle) {
    if (at < share) return card
    at -= share
  }
  return AIR[faction].idle[0][0]
}

/** The `k`th card that drifts round a building. `wind`: which way it blows (unit). */
export function idleMote(faction: FactionId, kind: Structure, room: Room, k: number, rnd: Rng, wind: { x: number; z: number }): Mote {
  const card = idleCard(faction, k)
  switch (card) {
    case 'ember': {
      // off a forge's flue, elsewhere up along the walls
      const flue = kind === 'forge' && k % 3 !== 0
      const at = flue ? { x: room.x + (rnd() - 0.5) * 0.4, z: room.z + (rnd() - 0.5) * 0.4 } : rim(room, rnd, 0.12)
      return { x: at.x, y: flue ? room.top - 0.25 : 0.15 + rnd() * room.top * 0.55, z: at.z, gx: wind.x * 0.7, gy: 1.3 + rnd() * 1.5, gz: wind.z * 0.7, life: 3 + rnd() * 2.6, card, size: 0.048 + rnd() * 0.04 }
    }
    case 'mist': {
      // low banks that creep past its foot with the wind
      const at = rim(room, rnd, 0.35)
      const go = 1.1 + rnd() * 0.9
      return { x: at.x - wind.x * go * 0.5, y: 0.44 + rnd() * 0.3, z: at.z - wind.z * go * 0.5, gx: wind.x * go, gy: 0.12, gz: wind.z * go, life: 7 + rnd() * 4, card, size: 1 + rnd() * 0.7 }
    }
    case 'glint': {
      const at = rim(room, rnd, 0.15 + rnd() * 0.5)
      const y = 0.4 + rnd() * Math.min(5, room.top * 0.7)
      const down = faction === 'tide' ? -0.5 : 0.35
      return { x: at.x, y, z: at.z, gx: wind.x * 0.4, gy: Math.max(0.05 - y, down * (0.5 + rnd())), gz: wind.z * 0.4, life: 4 + rnd() * 3, card, size: 0.045 + rnd() * 0.035 }
    }
    case 'leaf': {
      // from its eaves down to the ground
      const at = rim(room, rnd, 0.2)
      const y = Math.min(6, room.top * (0.55 + rnd() * 0.35))
      const go = faction === 'gale' ? 2.4 + rnd() * 1.6 : 0.5 + rnd() * 0.5
      return { x: at.x, y, z: at.z, gx: wind.x * go, gy: 0.05 - y, gz: wind.z * go, life: 5 + rnd() * 3.5, card, size: 0.034 + rnd() * 0.022 }
    }
  }
}

/** Dust driven out round a building's foot. */
export function dustMote(faction: FactionId, room: Room, rnd: Rng): Mote {
  const at = rim(room, rnd, 0.05)
  const go = 0.8 + rnd() * 1.1
  return { x: at.x, y: 0.3 + rnd() * 0.15, z: at.z, gx: at.nx * go, gy: 0.35 + rnd() * 0.45, gz: at.nz * go, life: 0.75 + rnd() * 0.5, card: AIR[faction].dust, size: 0.55 + rnd() * 0.45 }
}

/** What flies as it stands: up and out from its walls, then down again. */
export function popMote(faction: FactionId, room: Room, rnd: Rng): Mote {
  const at = rim(room, rnd, 0.05)
  const go = 1 + rnd() * 1.3
  const card = AIR[faction].pop
  const small = card === 'leaf' ? 0.036 : 0.055
  return { x: at.x, y: 0.2 + rnd() * Math.min(3, room.top * 0.6), z: at.z, gx: at.nx * go, gy: 1.1 + rnd() * 1.5, gz: at.nz * go, life: 0.8 + rnd() * 0.7, card, size: small + rnd() * 0.025 }
}

/** How many are thrown up: at its foot as it sets out, and as it stands. */
export const thrown = (quality: Quality, room: Room): { dust: number; pop: number } => {
  const k = Math.min(1.25, 0.6 + (room.wide + room.deep) * 0.09)
  const { pool } = BUDGET[quality]
  return { dust: Math.round(pool * 0.2 * k), pop: Math.round(pool * 0.22 * k) }
}

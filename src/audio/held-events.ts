// What is sounding right now, for as long as it is there (pure). The game hands over what stands, flies and is held;
// out comes one loop each (held-sounds.ts), with where it is. held-audio.ts keeps the loudest few going.

import type { BendThing } from '../game/bending-world.ts'
import type { FlightLoop } from '../game/element-sfx.ts'
import type { ElementId } from '../game/elements.ts'
import type { HeldSound } from './held-sounds.ts'

export interface Held {
  /** the same for as long as it is the same thing */
  key: string
  id: HeldSound
  /** loudness, 1 = a jet held by the player */
  level: number
  /** pitch and pace: bigger things go slower */
  rate: number
  /** where (y: metres above the ground); none = the player's own */
  at?: { x: number; y: number; z: number }
}

type Voice = Pick<Held, 'id' | 'level' | 'rate'>
const v = (id: HeldSound, level: number, rate = 1): Voice => ({ id, level, rate })

/** A thing of the bending world, as much as is needed to hear it. */
export type HeldThing = Pick<BendThing, 'id' | 'x' | 'y' | 'z' | 'vx' | 'vz' | 'high' | 'phase' | 'pt'> & { kind: string; move: string; el: ElementId }

/** Fire's moves that are lightning, by name (a new one named so sounds right without a word here). */
const isSpark = (move: string): boolean => /lightning|static|chain|thunder/.test(move)

/** The loop of one thing, or null for what makes no lasting sound. */
export function thingVoice(t: HeldThing): Voice | null {
  if (t.phase === 'end' || t.pt < 0) return null
  const speed = Math.hypot(t.vx, t.vz)
  switch (t.el) {
    case 'earth':
      switch (t.kind) {
        case 'ride': return v('loop-scrape', 1)
        case 'fissure': return t.phase === 'live' ? v('loop-scrape', 1, 0.8) : null
        // thrown stones: the air they push, low and heavy
        case 'slab': case 'shard': return speed > 6 ? v('loop-rush', t.kind === 'slab' ? 0.7 : 0.35, 0.75) : null
        // whatever is driven over the ground; stone that stands is silent
        default: return speed > 1.5 ? v('loop-scrape', 0.85, 0.95) : null
      }
    case 'water':
      switch (t.kind) {
        case 'jet': return v('loop-jet', 1)
        case 'pull': return v('loop-flow', 0.4, 1.15)
        case 'whip': return v('loop-flow', 0.7, 1.2)
        case 'orb': return v('loop-flow', 0.8, 0.95)
        case 'tide': return v('loop-flow', 1.2, 0.75)
        case 'spout': return v('loop-jet', t.phase === 'live' ? 0.9 : 0.35, 0.85)
        case 'icewall':
          if (t.move === 'water-wall') return v('loop-flow', 0.6, 0.9)
          return speed > 1.5 ? v('loop-scrape', 0.6, 1.35) : v('loop-frost', t.phase === 'rise' ? 0.7 : 0.25)
        case 'iceline': return t.phase === 'rise' ? v('loop-frost', 0.7, 1.1) : null
        case 'prison': return v('loop-frost', 0.35)
        default: return t.move.startsWith('ice') || t.move.includes('frost') ? v('loop-frost', 0.6) : v('loop-flow', 0.8)
      }
    case 'fire':
      if (isSpark(t.move)) return v('loop-arc', t.kind === 'stream' ? 1 : 0.6)
      switch (t.kind) {
        case 'bolt': return v('loop-flame', 0.6, 1.2)
        case 'stream': return v('loop-flame', 1.15)
        case 'firewall': return v('loop-flame', 0.75, 0.85)
        default: return v('loop-flame', 0.9)
      }
    case 'air':
      switch (t.kind) {
        case 'bolt': return v('loop-rush', 0.7, 1.45)
        case 'stream': return v('loop-vortex', 1, 1.15)
        case 'twister': return v('loop-vortex', 1.15, 0.85)
        case 'firewall': return v('loop-vortex', 0.6)
        default: return v('loop-vortex', 0.9)
      }
  }
}

/** A standing wall, and a guard held up, by element. Stone makes none. */
const WALL: Record<ElementId, Voice | null> = { earth: null, water: v('loop-flow', 0.55, 0.9), fire: v('loop-flame', 0.7, 0.85), air: v('loop-vortex', 0.55) }
/** A shot in flight, by element. */
const SHOT: Record<ElementId, Voice> = { earth: v('loop-rush', 0.55, 0.75), water: v('loop-flow', 0.5, 1.25), fire: v('loop-flame', 0.6, 1.2), air: v('loop-rush', 0.6, 1.45) }

/** How much quieter a guard is than a wall: it is held often and long. */
const GUARD = 0.5

const FLIGHT: Record<FlightLoop, Voice> = { jet: v('loop-flame', 1), spout: v('loop-jet', 0.75, 0.8), surf: v('loop-scrape', 1), glide: v('loop-rush', 0.8) }

/** The player's own flight. The faster, the louder and higher the air goes by (speed in m/s). */
export function flightVoice(kind: FlightLoop, speed: number): Held {
  const f = FLIGHT[kind]
  const k = Math.min(1, Math.max(0, speed / 16))
  const glide = kind === 'glide'
  return { key: 'flight', id: f.id, level: f.level * (glide ? 0.4 + 0.8 * k : 0.8 + 0.2 * k), rate: f.rate * (glide ? 0.85 + 0.35 * k : 0.95 + 0.1 * k) }
}

export interface HeldScene {
  things?: readonly HeldThing[]
  /** shots in flight (y: above the ground) */
  shots?: Iterable<{ key: number; el: ElementId; x: number; y: number; z: number }>
  walls?: Iterable<{ key: number; el: ElementId; x: number; z: number }>
  twisters?: readonly { x: number; z: number }[]
  /** the element of the guard the player holds up */
  guard?: ElementId | null
}

/** Everything that is sounding. */
export function heldIn(s: HeldScene): Held[] {
  const out: Held[] = []
  for (const t of s.things ?? []) {
    const f = thingVoice(t)
    if (f) out.push({ ...f, key: `thing${t.id}`, at: { x: t.x, y: t.y + Math.min(2, t.high / 2), z: t.z } })
  }
  for (const b of s.shots ?? []) out.push({ ...SHOT[b.el], key: `shot${b.key}`, at: { x: b.x, y: b.y, z: b.z } })
  for (const w of s.walls ?? []) {
    const f = WALL[w.el]
    if (f) out.push({ ...f, key: `wall${w.key}`, at: { x: w.x, y: 1.2, z: w.z } })
  }
  s.twisters?.forEach((t, i) => out.push({ ...v('loop-vortex', 1.15, 0.85), key: `twister${i}`, at: { x: t.x, y: 1.5, z: t.z } }))
  const g = s.guard ? WALL[s.guard] : null
  if (g) out.push({ ...g, level: g.level * GUARD, key: 'guard' })
  return out
}

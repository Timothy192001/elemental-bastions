// The gatehouse portcullis of a War Gate siege: how it falls and is wound up again, what it takes of a blow meant for the
// gate, how it looks for what it has taken, and what its watch wants of it. Pure; every number of the feature is here.

export const IRON = {
  /** Metres it is drawn up, its own height, and how low it hangs before a body no longer fits under it. */
  lift: 4.6,
  tall: 5.2,
  head: 2.1,
  /** It falls on its own weight (m/s²), comes up again by this share of its speed once, and is wound up a tooth at a time. */
  fall: 11,
  bounce: 0.17,
  teeth: 8,
  tooth: 0.5,
  /** Of a tooth's time the chain moves, then the pawl holds. With their own people waiting the crew is this much quicker. */
  pull: 0.62,
  haste: 2,
  /** Its health as a share of the gate's own, and how much of a blow it holds while it is down; the rest shakes the timber. */
  hp: 0.28,
  hold: 0.6,
  /** Health left (shares) under which it is dented, and buckled. */
  dented: 0.7,
  buckled: 0.35,
  /** Drawn up and left in peace it is hammered straight again: a share a second, after this many seconds, no further than. */
  mend: { rate: 0.006, after: 6, to: 0.75 },
  /** What it does to whoever stands under it. */
  crush: { reach: 1.6, damage: 26, knock: 9, most: 4 },
} as const

/**
 * The gate watch: it lowers the iron at `near` metres, winds it up past `far` after `calm` seconds. An order holds `word` s.
 * It opens for their own on their way through this near: the player's hero, a champion, a squad.
 * With foes before the doors the computer's champion steps back out of the gateway, `back` m/s.
 */
export const WATCH = { near: 13, far: 24, calm: 7, word: 15, look: 0.25, hero: 12, champion: 4, squad: 10, back: 9 } as const

/** The squad that holds the gateway: how many attackers bring it there, and how long after the last of them it stays. */
export const HOLD = {
  from: 3,
  near: 8,
  stay: 5,
  /** soldiers it takes; metres behind the wall's outer face where its first rank stands */
  least: 2,
  behind: 4.9,
  pace: 1.35,
  /** a pike: metres past the outer face its point comes, to each side, seconds between two thrusts and until one lands */
  reach: 2.3,
  aside: 1.7,
  every: 1.15,
  lands: 0.16,
  back: 0.6,
  /** a blow against a soldier's own; every so many thrusts, with no iron before them, one is answered through the timber */
  blow: 1.7,
  answer: 4,
  hero: 4,
  /** seconds in which whoever a pike met strikes nothing: held at arm's length */
  balk: 1.5,
  /** share of a blow on the gate that comes to nothing while a squad stands behind the doors and leans on them */
  brace: 0.5,
  /** pikes there are, one a soldier of a squad */
  pikes: 6,
} as const

/** The winch in the yard: where it stands, how near the hero has to be for a blow to be meant for it. */
export const WINCH = { x: 3.75, behind: 6, r: 0.55, tall: 1.5, near: 3, solid: 0.6, pause: 0.9 } as const

export type Phase = 'raised' | 'falling' | 'down' | 'rising' | 'broken'
export type Stage = 0 | 1 | 2 | 3
/** What a step or a blow brought: heard and seen once. */
export type Beat = 'released' | 'slam' | 'tooth' | 'home' | 'clang' | 'buckle' | 'break'

export interface Iron {
  phase: Phase
  /** 0 drawn up .. 1 on the sill */
  down: number
  /** m/s downwards */
  v: number
  hp: number
  max: number
  /** seconds since it was struck, and in this phase */
  calm: number
  t: number
  /** it has touched the sill since it was let go */
  landed: boolean
}

export const makeIron = (max: number): Iron => ({ phase: 'raised', down: 0, v: 0, hp: max, max, calm: 99, t: 99, landed: false })

/** It stands between the attackers and the timber. */
export const shut = (i: Iron): boolean => i.phase === 'down'
/** Nobody walks under it. */
export const low = (i: Iron): boolean => i.phase !== 'broken' && (1 - i.down) * IRON.lift < IRON.head

export function stageOf(i: Iron): Stage {
  if (i.phase === 'broken') return 3
  const k = i.hp / i.max
  return k > IRON.dented ? 0 : k > IRON.buckled ? 1 : 2
}

/** Lets go of the chain. False: it is broken, or down already. */
export function release(i: Iron): boolean {
  if (i.phase !== 'raised' && i.phase !== 'rising') return false
  i.phase = 'falling'
  i.v = i.t = 0
  i.landed = false
  return true
}

/** Sets the crew to the winch. False: it is broken, still falling, or up already. */
export function wind(i: Iron): boolean {
  if (i.phase !== 'down') return false
  i.phase = 'rising'
  i.v = i.t = 0
  return true
}

/** How far a tooth has drawn it `u` (0..1) of its time in: quick, then held by the pawl. */
export const pulled = (u: number): number => {
  const k = Math.min(1, Math.max(0, u / IRON.pull))
  return k * k * (3 - 2 * k)
}

/** A tick. `haste`: their own people wait under it. Returns what is to be heard of it. */
export function stepIron(i: Iron, dt: number, haste = false): Beat | null {
  if (!(dt > 0)) return null
  i.calm += dt
  i.t += dt
  if (i.phase === 'falling' || (i.phase === 'down' && i.v !== 0)) {
    i.v += IRON.fall * dt
    i.down += (i.v * dt) / IRON.lift
    if (i.down < 1) return null
    i.down = 1
    const first = !i.landed
    i.landed = true
    // (it leaps once, a hand's breadth, and lies)
    i.v = first ? -i.v * IRON.bounce : 0
    if (!first) return null
    i.phase = 'down'
    i.t = 0
    return 'slam'
  }
  if (i.phase === 'rising') {
    // (`v` counts the teeth here: whole ones drawn, and how far into this one)
    const was = Math.floor(i.v)
    i.v += (dt / IRON.tooth) * (haste ? IRON.haste : 1)
    const now = Math.floor(i.v)
    const up = Math.min(1, (now + pulled(i.v - now)) / IRON.teeth)
    i.down = Math.min(i.down, 1 - up)
    if (now >= IRON.teeth) {
      i.phase = 'raised'
      i.down = i.v = i.t = 0
      return 'home'
    }
    return now > was ? 'tooth' : null
  }
  if (i.phase === 'raised' && i.calm > IRON.mend.after && i.hp < i.max * IRON.mend.to) i.hp = Math.min(i.max * IRON.mend.to, i.hp + i.max * IRON.mend.rate * dt)
  return null
}

/** What of a blow on the gate still reaches the timber, and what the iron says to it (in `out`, used again). */
export function takeBlow(i: Iron, damage: number, out: { through: number; beat: Beat | null }): typeof out {
  out.beat = null
  out.through = damage
  if (!shut(i) || !(damage > 0)) return out
  const was = stageOf(i)
  const held = Math.min(i.hp, damage * IRON.hold)
  i.hp -= held
  i.calm = 0
  out.through = damage - held
  if (i.hp <= 1e-6) {
    i.hp = 0
    i.phase = 'broken'
    i.v = i.t = 0
    out.beat = 'break'
  } else out.beat = stageOf(i) > was ? 'buckle' : 'clang'
  return out
}

/** What the watch sees. */
export interface Sight {
  /** the defenders have shut themselves in */
  sealed: boolean
  /** some of their own are in the gateway, or on their way through it */
  out: boolean
  /** metres to the nearest attacker */
  foe: number
  /** the player's word, while it holds */
  told: 'down' | 'up' | null
}

/** What the watch wants of it now. Their own people come first, then the player's word, then the enemy. */
export function wish(i: Iron, s: Sight): 'down' | 'up' | null {
  if (i.phase === 'broken') return null
  if (s.out || !s.sealed) return 'up'
  if (s.told) return s.told
  if (s.foe < WATCH.near) return 'down'
  return s.foe > WATCH.far && i.calm > WATCH.calm ? 'up' : null
}

/** How far a pike is thrust, 0..1, `t` seconds after it was begun. */
export const thrust = (t: number): number => {
  if (t < 0 || t >= HOLD.back) return 0
  if (t < HOLD.lands) return (t / HOLD.lands) ** 2
  const k = 1 - (t - HOLD.lands) / (HOLD.back - HOLD.lands)
  return k * k * (3 - 2 * k)
}

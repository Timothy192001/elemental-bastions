// Arena modifiers (pure: no page, no Three): what each one does, by what numbers, and what it pays.
// Everything holds for both fighters alike.

export type ModifierId = 'high-wind' | 'molten-floor' | 'frost-slick' | 'heavy-gravity'

export interface Modifier {
  readonly id: ModifierId
  readonly name: string
  /** on the badge in the match and on the setup's button */
  readonly short: string
  readonly note: string
  readonly color: string
  /** what it adds to the coin multiplier */
  readonly bonus: number
}

export const MODIFIERS: readonly Modifier[] = [
  { id: 'high-wind', name: 'High Wind', short: 'Wind', note: 'Gusts push whoever runs or jumps. Stand still or block to hold your ground.', color: '#a9dfe6', bonus: 0.25 },
  { id: 'molten-floor', name: 'Molten Floor', short: 'Molten', note: 'The ground cracks open under your feet. It glows first: move, or burn.', color: '#ff8a3c', bonus: 0.5 },
  { id: 'frost-slick', name: 'Frost Slick', short: 'Frost', note: 'Ice underfoot: slow to start, slow to stop, wide turns.', color: '#8fc8ff', bonus: 0.25 },
  { id: 'heavy-gravity', name: 'Heavy Gravity', short: 'Heavy', note: 'Low jumps, hard landings, and riding your element comes back slower.', color: '#b9a2ff', bonus: 0.25 },
]

/** Known ids only, each once, in the list's order. */
export function tidy(v: unknown): ModifierId[] {
  return Array.isArray(v) ? MODIFIERS.filter((m) => v.includes(m.id)).map((m) => m.id) : []
}

export const toggled = (on: readonly ModifierId[], id: ModifierId): ModifierId[] => tidy(on.includes(id) ? on.filter((o) => o !== id) : [...on, id])

// ---- coins ----------------------------------------------------------------------------------------------------------

export const PURSE = {
  /** the stake by the rounds it takes to win */
  win: 5,
  /** for playing a lost duel to its end */
  loss: 2,
  /** purses a day: enough to play for, not to farm */
  perDay: 10,
} as const

export const multiplier = (on: readonly ModifierId[]): number => MODIFIERS.reduce((k, m) => (on.includes(m.id) ? k + m.bonus : k), 1)

export const times = (k: number): string => `×${+k.toFixed(2)}`

export interface Payout { stake: number; k: number; coins: number }

/** `earned`: the coins the match itself has already paid (bounties, ranks); they are multiplied too. */
export function payout(on: readonly ModifierId[], won: boolean, rounds: number, earned: number): Payout {
  const k = multiplier(on)
  if (k <= 1) return { stake: 0, k: 1, coins: 0 }
  const stake = won ? PURSE.win * Math.ceil(rounds / 2) : PURSE.loss
  return { stake, k, coins: Math.round(stake * k + Math.max(0, earned) * (k - 1)) }
}

// ---- the feet -------------------------------------------------------------------------------------------------------

/** Factors on `MOVE` (src/game/move.ts). */
const FEET: Partial<Record<ModifierId, Readonly<Record<string, number>>>> = {
  'high-wind': { airAccel: 0.7 },
  // (times of a start, a stop and a turn longer, the least grip lower)
  'frost-slick': { groundAccel: 0.5, runRamp: 1.9, groundDecel: 0.36, stopTime: 2.1, stopMin: 0.4, turnTime: 2, slideDecel: 0.55 },
  // (the flip gets lift of its own to match: it must be round before the ground is there)
  'heavy-gravity': { gravity: 1.4, fallGravity: 1.3, maxFall: 1.2, flipSpeed: 1.38, flipLow: 1.38, airDashDistance: 0.85, flightRegen: 0.6 },
}

/** Changes `move` for these modifiers and returns what puts every number back. */
export function lace(on: readonly ModifierId[], move: Record<string, unknown>): () => void {
  const was = new Map<string, number>()
  for (const id of on) {
    for (const [key, k] of Object.entries(FEET[id] ?? {})) {
      const v = move[key]
      if (typeof v !== 'number') throw new Error(`arena modifiers: MOVE.${key} is no number`)
      if (!was.has(key)) was.set(key, v)
      move[key] = v * k
    }
  }
  return () => {
    for (const [key, v] of was) move[key] = v
    was.clear()
  }
}

// ---- High Wind ------------------------------------------------------------------------------------------------------

export const GUST = {
  /** m/s in the strongest gust: off the ground, and on running feet */
  air: 3.4,
  ground: 1.15,
  /** share of it that always blows */
  least: 0.18,
  /** slower than this (m/s) the feet are planted */
  planted: 1.6,
  /** no push outward from here on (m from the middle; the duel's ring is 22) */
  edge: 19,
} as const

/** How fast the wind carries somebody (m/s). `gust`: 0..1. */
export function windPush(gust: number, airborne: boolean, speed: number): number {
  const k = GUST.least + (1 - GUST.least) * Math.min(1, Math.max(0, gust))
  if (airborne) return GUST.air * k
  return speed > GUST.planted ? GUST.ground * k : 0
}

// ---- Molten Floor ---------------------------------------------------------------------------------------------------

export const MOLTEN = {
  pools: 5,
  /** radius (m), and how far beside the fighter it may open */
  r: [1.7, 2.4],
  beside: 1.6,
  /** seconds: the first one, between two, the warning, molten, going dark */
  first: 2.5,
  every: 2.4,
  warn: 1.5,
  hot: 4.2,
  cool: 1.6,
  /** a burn every so many seconds takes this share of full health; Flame takes half */
  tick: 0.5,
  burn: 0.022,
  /** the foe's come this far apart, each as much bigger: the game counts them as the player's hits, and closer ones
   *  would make combos (and their XP) out of nothing (`COUNT.window` in src/game/combo-count.ts) */
  foeTick: 1.65,
  flame: 0.5,
  /** feet higher than this are clear (m) */
  clear: 0.3,
  /** the floor never takes the last of anybody's health: below this share it stops */
  spare: 0.08,
  /** pools stay this far apart, edge to edge, and inside the ring (m) */
  gap: 0.6,
  within: 20,
} as const

export interface Pool { x: number; z: number; r: number; /** seconds since it began to show; below 0: none */ t: number }

const LASTS = MOLTEN.warn + MOLTEN.hot + MOLTEN.cool

/** How far the warning has come (0..1), and how molten it is (0..1). */
export const warning = (t: number): number => (t < 0 || t >= MOLTEN.warn ? 0 : t / MOLTEN.warn)
export function heat(t: number): number {
  const u = t - MOLTEN.warn
  if (u < 0 || t >= LASTS) return 0
  return u < MOLTEN.hot ? Math.min(1, u / 0.18) : 1 - (u - MOLTEN.hot) / MOLTEN.cool
}
/** It burns only while it is fully molten: never in the warning, never while it goes dark. */
export const burns = (t: number): boolean => t >= MOLTEN.warn && t < MOLTEN.warn + MOLTEN.hot

export interface Spot { x: number; z: number }

/** The cracks of one duel: they open under one fighter, then the other. Seeded; nothing is allocated in `step`. */
export class MoltenFloor {
  readonly pools: Pool[] = Array.from({ length: MOLTEN.pools }, () => ({ x: 0, z: 0, r: 0, t: -1 }))
  opened = 0
  private wait: number = MOLTEN.first
  private turn = 0
  private readonly rnd: () => number
  private readonly dry: (x: number, z: number, r: number) => boolean

  /** `dry`: whether the ground there can crack (no water, nothing standing). */
  constructor(rnd: () => number, dry: (x: number, z: number, r: number) => boolean = () => true) {
    this.rnd = rnd
    this.dry = dry
  }

  /** Between rounds: all of them gone. */
  quiet(): void {
    for (const p of this.pools) p.t = -1
    this.wait = MOLTEN.first
  }

  step(dt: number, a: Spot, b: Spot): void {
    for (const p of this.pools) if (p.t >= 0 && (p.t += dt) >= LASTS) p.t = -1
    if ((this.wait -= dt) > 0) return
    const free = this.pools.find((p) => p.t < 0)
    if (!free) return
    const under = this.turn++ % 2 ? b : a
    for (let i = 0; i < 6; i++) {
      const way = this.rnd() * Math.PI * 2
      const off = this.rnd() * MOLTEN.beside
      const r = MOLTEN.r[0] + (MOLTEN.r[1] - MOLTEN.r[0]) * this.rnd()
      const x = under.x + Math.sin(way) * off
      const z = under.z + Math.cos(way) * off
      if (Math.hypot(x, z) + r > MOLTEN.within || !this.dry(x, z, r) || this.touches(x, z, r)) continue
      free.x = x
      free.z = z
      free.r = r
      free.t = 0
      this.opened++
      this.wait = MOLTEN.every
      return
    }
    this.wait = 0.5
  }

  private touches(x: number, z: number, r: number): boolean {
    for (const p of this.pools) if (p.t >= 0 && Math.hypot(p.x - x, p.z - z) < p.r + r + MOLTEN.gap) return true
    return false
  }

  /** Does the floor burn whoever stands there? */
  under(x: number, z: number, up: number): boolean {
    if (up > MOLTEN.clear) return false
    for (const p of this.pools) if (burns(p.t) && Math.hypot(p.x - x, p.z - z) < p.r * 0.92) return true
    return false
  }
}

/** Health one burn takes, `every` seconds after the last. */
export const burnOf = (hp: number, maxHp: number, flame: boolean, every: number = MOLTEN.tick): number =>
  Math.max(0, Math.min(hp - maxHp * MOLTEN.spare, maxHp * MOLTEN.burn * (every / MOLTEN.tick) * (flame ? MOLTEN.flame : 1)))

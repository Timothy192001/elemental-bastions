// What a squad's morale is, what moves it and what it does (pure). It is the player's own squads' only. This is the feature's
// own number beside the siege's (`SQUADS.morale`, which says when a squad breaks and runs): that one is left alone.
export const MORALE = {
  /** 0-1: where a battle begins, and where it goes back to on its own (seconds to get about two thirds of the way) */
  start: 0.5,
  settle: 45,
  /** m to the nearest of a squad: closer than this it is nearby, outside and in the streets of a base */
  near: 24,
  nearInside: 14,
  /** a squad is high from `high` up until it is under `highEnds`, low from `low` down until it is over `lowEnds` */
  high: 0.68,
  highEnds: 0.6,
  low: 0.32,
  lowEnds: 0.4,
  /** times as fast at the very top and the very bottom; at the start neither */
  fast: 1.08,
  slow: 0.92,
  /** a low squad falters: every so often (s), for so long, at this share of its pace */
  falter: { every: 4.2, time: 0.7, pace: 0.35 },
  /** a high squad keeps its places: this share of a shove reaches it, and its men close up this much faster (raid) */
  shove: 0.7,
  closeUp: 1.35,
  /** at the horn's call nobody who hears it stays under this */
  rallied: 0.5,
  /** m round the hero in which the horn is heard in the raid (in a siege it says itself who answered) */
  horn: 28,
} as const

/** What is felt, by how much at the start's 0.5: less and less the nearer it is to an end. */
export const FELT = {
  horn: 0.28,
  // victories
  foe: 0.06,
  raider: 0.03,
  ram: 0.1,
  foeSquad: 0.1,
  foeChampion: 0.14,
  turret: 0.08,
  wall: 0.2,
  place: 0.1,
  wave: 0.12,
  // losses
  own: -0.07,
  man: -0.05,
  friend: -0.025,
  friendSquad: -0.08,
  hero: -0.14,
} as const

export type Mood = 'high' | 'steady' | 'low'

export class Heart {
  readonly id: string
  readonly name: string
  value: number
  mood: Mood = 'steady'
  /** how many of it stand */
  men = 0
  /** times as fast as it would go, now */
  pace = 1
  /** seconds into its falter's round */
  private t: number

  /** `nth`: squads do not falter together. */
  constructor(id: string, name: string, nth: number, value: number = MORALE.start) {
    this.id = id
    this.name = name
    this.value = value
    this.t = (nth * 1.37) % MORALE.falter.every
    this.judge()
    this.pace = this.usual()
  }

  feel(by: number): void {
    const v = this.value
    this.value = Math.min(1, Math.max(0, v + by * 2 * (by > 0 ? 1 - v : v)))
    this.judge()
  }

  /** The War Horn: nobody who hears it is low. */
  rally(): void {
    this.value = Math.max(MORALE.rallied, this.value)
    this.feel(FELT.horn)
  }

  /** `running`: broken, on its way back; nothing holds it up there. */
  step(dt: number, running = false): void {
    if (!(dt > 0)) return
    const M = MORALE
    this.value += (M.start - this.value) * (1 - Math.exp(-dt / M.settle))
    this.judge()
    this.t = (this.t + dt) % M.falter.every
    this.pace = running ? 1 : this.usual() * (this.faltering ? M.falter.pace : 1)
  }

  get faltering(): boolean {
    return this.mood === 'low' && this.t < MORALE.falter.time
  }

  private usual(): number {
    const u = (this.value - MORALE.start) * 2
    return u > 0 ? 1 + (MORALE.fast - 1) * u : 1 + (1 - MORALE.slow) * u
  }

  private judge(): void {
    const M = MORALE
    const v = this.value
    this.mood = v >= (this.mood === 'high' ? M.highEnds : M.high) ? 'high' : v <= (this.mood === 'low' ? M.lowEnds : M.low) ? 'low' : 'steady'
  }
}

/** One battle, as the drawer's row knows it. */
export interface Army {
  readonly squads: readonly Heart[]
}

/** The army's morale, a man a voice; null: nobody is left. */
export function whole(squads: readonly Heart[]): number | null {
  let men = 0
  let sum = 0
  for (const h of squads) {
    men += h.men
    sum += h.men * h.value
  }
  return men ? sum / men : null
}

export const WORDS: Readonly<Record<Mood, string>> = { high: 'High', steady: 'Steady', low: 'Low' }

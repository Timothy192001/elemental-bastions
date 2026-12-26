// The Arena's rules of skill, pure (no DOM, no three.js): what an attack costs the computer's fighters, how they come to
// one (rest, a wind-up that is shown, the attack, a recovery that leaves them open), what the same move is worth again, the
// player's rhythm of three, the charge let go on the beat, and how the camera settles as a fight begins.
import type { ElementId } from '../../game/elements.ts'

const clamp01 = (v: number): number => (v > 0 ? Math.min(1, v) : 0)

// ---- the same move again ---------------------------------------------------------------------------------------------
export const REPEAT = {
  /** a move is remembered for so long (s) */
  memory: 7,
  /** what it does when it is worn 0, 1, 2 times or more (`Memory.use`) */
  damage: [1, 0.8, 0.62, 0.5],
  /** ... and how much slower the computer's fighters wind up for it, and get over it */
  slow: [1, 1.2, 1.5, 1.8],
} as const

const at = (table: readonly number[], n: number): number => table[Math.min(table.length - 1, Math.max(0, n))]
export const repeatDamage = (n: number): number => at(REPEAT.damage, n)
export const repeatSlow = (n: number): number => at(REPEAT.slow, n)

/** What one fighter has used lately. */
export class Memory {
  private readonly used = new Map<string, { n: number; left: number }>()
  private last = ''
  private dt = 0

  /** `move` is used now. Returns how worn it is: how often it was used of late, one less if another came in between. */
  use(move: string): number {
    const m = this.used.get(move)
    const again = !m ? 0 : move === this.last ? m.n : m.n - 1
    this.last = move
    this.used.set(move, { n: again + 1, left: REPEAT.memory })
    return again
  }

  step(dt: number): void {
    if (!this.used.size) return
    this.dt = dt
    this.used.forEach(this.age)
  }

  private readonly age = (m: { left: number }, k: string): void => {
    if ((m.left -= this.dt) <= 0) this.used.delete(k)
  }

  clear(): void {
    this.used.clear()
    this.last = ''
  }
}

// ---- the computer's fighters -----------------------------------------------------------------------------------------
/** What an attack comes from. `kit`: a wall, a grip, a boon; `tech`: the two great moves of an element. */
export type Family = 'fists' | 'heavy' | 'throw' | 'tech' | 'kit' | 'charge'

export const ENERGY = {
  max: 100,
  /** back per second, once nothing was spent for `delay` s */
  regen: 13,
  delay: 0.7,
  cost: { fists: 5, heavy: 20, throw: 16, tech: 28, kit: 22, charge: 18 } as Readonly<Record<Family, number>>,
  /** spent below this: winded, and no attack at all until it is back at `ready` */
  low: 8,
  ready: 42,
  /** a parried blow costs its maker this much */
  parried: 24,
} as const

export const MIND = {
  /** a team fight: nobody attacks for so long after it begins (s) */
  grace: 1.6,
  /** an element move is shown for so long before it goes (s), by enemy skill */
  tell: { recruit: 0.65, samurai: 0.52, shogun: 0.42, master: 0.36 } as Readonly<Record<string, number>>,
  /** then it has this long to go; if there is no chance, the fighter waits `missed` s */
  window: 0.3,
  missed: 0.7,
  /** seconds in which a fighter does nothing after an element move, a parry, a tell that was broken */
  recover: { throw: 0.7, tech: 1.15, kit: 0.95, charge: 0.8 } as Readonly<Partial<Record<Family, number>>>,
  parried: 0.7,
  broken: 0.6,
  /** from one element move to the next in a team fight (s), by enemy skill, give or take a fifth */
  between: { recruit: 5, samurai: 3.8, shogun: 3.1, master: 2.6 } as Readonly<Record<string, number>>,
  /** a team fight: the first charge across the ring comes this long after the grace at least (s), and from one to the next */
  charge: 2.5,
  charges: 8,
  /** the kind of move used last stays shut for so long (s), so that the next is another one */
  shut: 5.5,
  /** a team fight: once one fighter shows an element move, no other of that side begins to show one for so long (s): the
   *  glint and the move itself. Three at the same moment could not be answered */
  turn: 0.9,
  /** the first blow of a run is drawn back this much longer in a team fight (s) */
  drawn: 0.16,
  /** no element move at anybody further off than this (m) */
  reach: 17,
} as const

/**
 * How hard the computer's fighters hit in a team fight, against the game's own numbers. Measured in fights of three against
 * three, every pairing from both ends (`lab/check.cjs`, SHARE): as they were, Gale took a third of the health it lost.
 */
export const TEAM_POWER: Readonly<Record<ElementId, number>> = { earth: 0.88, water: 0.7, fire: 0.55, air: 2.2 }

export type Phase = 'ready' | 'tell' | 'go' | 'recover'

/** One fighter of the computer's. `paced`: the Duel's own pace says when it attacks (one on one); what an attack costs, what
 *  it is worth again and which kind comes next is decided here for both. */
export class Mind {
  energy: number = ENERGY.max
  winded = false
  phase: Phase = 'ready'
  /** seconds left of the phase */
  left = 0
  /** nothing at all is begun before this has run out */
  grace: number
  /** seconds until the next element move may be shown */
  until: number
  /** what its blows and throws are worth now, and what the moves it has made are */
  power = 1
  cast = 1
  last: Family | null = null
  shut = 0
  readonly memory = new Memory()
  readonly skill: string
  readonly paced: boolean
  private spentT = 9
  private news = false

  constructor(paced: boolean, skill: string, roll: number) {
    this.paced = paced
    this.skill = skill
    this.grace = paced ? 0 : MIND.grace
    this.until = this.grace + 0.8 + 2.4 * roll
  }

  /** An attack has begun. Returns how often the same one was used of late. */
  began(family: Family, move: string, roll: number): number {
    const n = this.memory.use(move)
    // (runs of blows are the bread of every fight: only the third on end wears off)
    const worn = family === 'fists' ? Math.max(0, n - 1) : n
    if (family === 'tech' || family === 'kit' || family === 'charge') this.cast = repeatDamage(worn)
    else this.power = repeatDamage(worn)
    this.spend(ENERGY.cost[family])
    const slow = repeatSlow(worn)
    if (family !== 'fists' && family !== 'heavy') {
      this.last = family
      this.shut = MIND.shut
      this.until = (MIND.between[this.skill] ?? MIND.between.samurai) * (0.8 + 0.4 * roll) * slow
    }
    const rest = MIND.recover[family]
    if (rest !== undefined) this.enter('recover', rest * slow)
    return n
  }

  /** The next blow of a run already begun. */
  blow(): void {
    this.spend(ENERGY.cost.fists)
  }

  parried(): void {
    this.spend(ENERGY.parried)
    this.enter('recover', MIND.parried)
  }

  private spend(cost: number): void {
    this.energy = Math.max(0, this.energy - cost)
    this.spentT = 0
    if (this.energy < ENERGY.low && !this.winded) this.winded = this.news = true
  }

  private enter(phase: Phase, seconds: number): void {
    this.phase = phase
    this.left = seconds
  }

  /** One tick. `free`: on its feet, not struck, no blow under way; `near`: a foe within reach of an element move. */
  step(dt: number, now: { stunned: boolean; free: boolean; near: boolean }): 'tell' | 'winded' | null {
    this.memory.step(dt)
    this.spentT += dt
    this.shut = Math.max(0, this.shut - dt)
    this.grace = Math.max(0, this.grace - dt)
    this.until = Math.max(0, this.until - dt)
    if (this.spentT > ENERGY.delay) this.energy = Math.min(ENERGY.max, this.energy + ENERGY.regen * dt)
    if (this.winded && this.energy >= ENERGY.ready) this.winded = false
    if (this.phase === 'tell' && now.stunned) this.enter('recover', MIND.broken)
    if (this.phase !== 'ready' && (this.left -= dt) <= 0) {
      if (this.phase === 'tell') this.enter('go', MIND.window)
      else {
        if (this.phase === 'go') this.until = MIND.missed
        this.enter('ready', 0)
      }
    }
    if (this.news) {
      this.news = false
      return 'winded'
    }
    if (this.paced || this.phase !== 'ready' || this.grace > 0 || this.winded || this.until > 0 || !now.free || !now.near) return null
    this.enter('tell', MIND.tell[this.skill] ?? MIND.tell.samurai)
    return 'tell'
  }

  /** Has it an element move to show, if it is let? */
  get waits(): boolean {
    return this.phase === 'ready' && this.until <= 0 && this.grace <= 0 && !this.winded
  }

  /** May it strike with hands and feet now? */
  get strikes(): boolean {
    return this.grace <= 0 && !this.winded && this.phase === 'ready'
  }

  /** May an element move go now? (One on one the Duel's pace has shown it already.) */
  get casts(): boolean {
    if (this.grace > 0 || this.winded) return false
    return this.paced ? this.phase === 'ready' : this.phase === 'go'
  }
}

// ---- the player's rhythm ---------------------------------------------------------------------------------------------
export const FLOW = {
  /** the next link lands this long after the last (s): sooner is mashing, later is a new start */
  soon: 0.18,
  late: 2.2,
  /** the element move that closes three links: that much harder */
  bonus: 1.22,
  /** an element move that lands within this long after a parry (s) */
  answer: 2,
  answerBonus: 1.2,
  /** the same element move again counts as new after this (s): its own many blows are one */
  same: 0.9,
} as const

/** Three links in time that end in an element move: blow, blow, move; parry, blow, move; three different moves ... */
export class Rhythm {
  links = 0
  private since = 99
  private last = ''
  private answerT = 0

  step(dt: number): void {
    this.since += dt
    this.answerT = Math.max(0, this.answerT - dt)
    if (this.since > FLOW.late) this.drop()
  }

  /** A blow of hands or feet landed, or one of theirs was parried. */
  blow(): void {
    // (two in one breath are one)
    if (this.links && this.since < FLOW.soon) return
    this.links = Math.min(2, this.links + 1)
    this.since = 0
    this.last = ''
  }

  parried(): void {
    this.answerT = FLOW.answer
    this.blow()
  }

  /** Would `move` close the chain if it landed now? */
  closes(move: string): boolean {
    return this.links === 2 && move !== this.last
  }

  /** Is it the answer to a parry? */
  get answers(): boolean {
    return this.answerT > 0
  }

  /** An element move has landed for the first time. True: it closed the chain. */
  move(move: string): boolean {
    this.answerT = 0
    if (this.closes(move)) {
      this.drop()
      return true
    }
    this.links = move === this.last ? 1 : this.links + 1
    this.since = 0
    this.last = move
    return false
  }

  /** The many blows of one move keep the time. */
  goesOn(): void {
    if (this.links) this.since = 0
  }

  /** A clean hit taken costs a link. */
  struck(): void {
    if (this.links > 1) this.links--
    else this.drop()
  }

  drop(): void {
    this.links = 0
    this.last = ''
  }
}

// ---- the charge on the beat ------------------------------------------------------------------------------------------
export const BEAT = {
  /** let go within this long after the charge is full (s) */
  window: 0.3,
  bonus: 1.14,
  /** the world holds this long as it is let go (s): so short that the blow which follows still gets a hold of its own */
  hold: 0.035,
  /** the move has so long to land (s) */
  lasts: 2.6,
} as const

/** Watches a charge climb; `thrown` says whether it was let go on the beat. */
export class ChargeBeat {
  private full = -1

  /** One tick; true as the charge has just become full. */
  step(dt: number, on: boolean, level: number): boolean {
    if (!on || level < 1) {
      if (on) this.full = -1
      else if (this.full >= 0 && (this.full += dt) > 1) this.full = -1
      return false
    }
    const now = this.full < 0
    this.full = now ? 0 : this.full + dt
    return now
  }

  thrown(level: number): boolean {
    const good = level >= 0.999 && this.full >= 0 && this.full <= BEAT.window
    this.full = -1
    return good
  }
}

// ---- the first picture -----------------------------------------------------------------------------------------------
export const SETTLE = {
  /** the camera takes this long from where the intro left it to its place behind the player (s) */
  time: 1.1,
  /** ... unless it is further off than this (m): then somebody skipped the intro, and it is a cut */
  far: 6,
} as const

export const settleShare = (t: number): number => {
  const k = clamp01(t / SETTLE.time)
  return k * k * k * (k * (k * 6 - 15) + 10)
}

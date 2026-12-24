// The held blessing in the next fight. A match reads what the hero brings from their base in `stage2.edge` (health and
// speed as it starts, damage and recovery all along): that one getter answers with the blessing on top. The raid on the
// walkable city has no such door, so its blows are weighed on their way in, on that one raid and never on the class.
import type { FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FightEnd, HeroEdge } from '../../bases/integration/stage2/index.ts'
import { BLESSINGS, TRIAL2, blend, type Book, type HeroBoon, type WallBoon } from './blessings.ts'

/** What is needed of `stage2`. */
export interface BaseFights {
  started(left: FightEnd): boolean
  readonly edge: HeroEdge | null
}

export interface FightPort {
  /** Asked once, as a match starts: its mode, and whether it is the base's own siege with the player defending. */
  match(): { mode: string; defending: boolean }
  tell(faction: FactionId, line: string): void
}

/** The raid's parts that are used. */
export type RaidParts = { raid: Pick<CityDefense['raid'], 'hurt' | 'wave' | 'over'>; city: Pick<CityDefense['city'], 'hitWall' | 'update'> & { walls: { parts: readonly { hp: number; maxHp: number }[] } } }

/** A duel's mode when its foe is only there to be practised on: that is no duel. */
export const PRACTICE = 'practice'

const DUELS: readonly string[] = ['duel', 'trial', 'trial2']

/** What a blessing gives in this match, or null when it is neither a duel nor a defense. */
export function boonFor(faction: FactionId, m: { mode: string; defending: boolean }): { hero: HeroBoon; line: string } | null {
  if (m.mode === 'trial2') return TRIAL2
  if (!DUELS.includes(m.mode) && !m.defending) return null
  const { hero, heroLine } = BLESSINGS[faction]
  return { hero, line: heroLine }
}

/** Lays `make(what was there)` over one method of one object; the answer takes it off, unless somebody laid theirs over it. */
function overlay<T extends object, K extends keyof T>(o: T, k: K, make: (was: T[K]) => T[K]): () => void {
  const own = Object.hasOwn(o, k)
  const was = o[k]
  const mine = (o[k] = make(was))
  return () => {
    if (o[k] !== mine) return
    if (own) o[k] = was
    else delete (o as Partial<T>)[k]
  }
}

/** The blessing on one raid; the answer takes it off again. */
export function blessRaid({ raid, city }: RaidParts, b: WallBoon): () => void {
  const undo: (() => void)[] = []
  if (b.dealt || b.burn || b.slow || b.knock) undo.push(overlay(raid, 'hurt', (hurt) => (id, blow) => {
    // (a push or a pull that does no damage is no blow)
    if (!(blow.damage > 0)) return hurt.call(raid, id, blow)
    const slow = Math.max(blow.slow ?? 0, b.slow ?? 0)
    hurt.call(raid, id, {
      ...blow, damage: blow.damage * (b.dealt ?? 1), knock: (blow.knock ?? 0) * (b.knock ?? 1), burn: Math.max(blow.burn ?? 0, b.burn ?? 0),
      ...(slow > 0 ? { slow, drag: blow.slow ? blow.drag : b.drag } : {}),
    })
  }))
  const { walls, mend } = b
  if (walls) undo.push(overlay(city, 'hitWall', (hit) => (id, damage, element) => hit.call(city, id, damage * walls, element)))
  if (mend) undo.push(overlay(city, 'update', (update) => (dt) => {
    // (what has fallen stays down: that is for the crews)
    for (const p of city.walls.parts) if (p.hp > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * mend * Math.max(0, dt))
    return update.call(city, dt)
  }))
  return () => undo.forEach((off) => off())
}

interface Engaged { faction: FactionId; hero: HeroBoon; line: string; told: boolean }

export class Fights {
  private readonly book: Book
  private readonly port: FightPort
  private readonly undo: () => void
  /** a match has begun, and nobody has asked for its edge yet */
  private starting = false
  private engaged: Engaged | null = null
  private last: { from: HeroEdge | null; to: HeroEdge } | null = null
  private raid: RaidParts | null = null
  private offRaid: (() => void) | null = null
  private raidBy: FactionId | null = null

  constructor(stage: BaseFights, book: Book, port: FightPort) {
    this.book = book
    this.port = port
    const offStarted = overlay(stage, 'started', (started) => (left) => {
      this.end()
      this.starting = true
      return started.call(stage, left)
    })
    const was = Object.getOwnPropertyDescriptor(stage, 'edge')!
    const read = (): HeroEdge | null => (was.get ? (was.get.call(stage) as HeroEdge | null) : (was.value as HeroEdge | null))
    const get = (): HeroEdge | null => this.edge(read())
    Object.defineProperty(stage, 'edge', { configurable: true, enumerable: true, get })
    this.undo = () => {
      offStarted()
      if (Object.getOwnPropertyDescriptor(stage, 'edge')?.get === get) Object.defineProperty(stage, 'edge', was)
    }
  }

  /** Whose blessing is at work now. */
  get active(): FactionId | null {
    return this.engaged?.faction ?? this.raidBy
  }

  private edge(own: HeroEdge | null): HeroEdge | null {
    if (this.starting) {
      this.starting = false
      const f = this.book.held
      const boon = f && boonFor(f, this.port.match())
      if (f && boon) this.engaged = { faction: f, ...boon, told: false }
    }
    if (!this.engaged) return own
    // (asked for at every blow: worked out once)
    if (!this.last || this.last.from !== own) this.last = { from: own, to: blend(own, this.engaged.hero) }
    return this.last.to
  }

  /** Every frame of a match. It is used up when the fighting starts, so one left before that costs nothing. */
  match(phase: string): void {
    const e = this.engaged
    if (!e || e.told || phase !== 'play') return
    e.told = true
    this.book.spend()
    this.port.tell(e.faction, e.line)
  }

  /** Every frame in the city: the raid that is fought there, or null. Used up when its first wave comes. */
  defense(raid: RaidParts | null): void {
    if (raid !== this.raid) {
      this.leaveRaid()
      this.raid = raid
      const f = this.book.held
      if (raid && f && !raid.raid.over) {
        this.offRaid = blessRaid(raid, BLESSINGS[f].wall)
        this.raidBy = f
      }
    }
    if (!raid || !this.raidBy || raid.raid.wave < 1 || this.book.held !== this.raidBy) return
    this.book.spend()
    this.port.tell(this.raidBy, BLESSINGS[this.raidBy].wallLine)
  }

  private leaveRaid(): void {
    this.offRaid?.()
    this.offRaid = this.raid = this.raidBy = null
  }

  /** The match is over and gone. */
  end(): void {
    this.starting = false
    this.engaged = this.last = null
  }

  dispose(): void {
    this.end()
    this.leaveRaid()
    this.undo()
  }
}

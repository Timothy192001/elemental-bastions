// Mastery at work, and victories seen. A match reads what the hero brings from `stage2.edge`: that getter answers with the
// skills on top. The raid on the walkable city has no such door, so that one raid's own methods are weighed.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FightEnd, HeroEdge } from '../../bases/integration/stage2/index.ts'
import type { FeatureContext } from '../types.ts'
import type { Bonus, Victory } from './rules.ts'

/** What is needed of `stage2`. */
export interface EdgeSource {
  started(left: FightEnd): boolean
  readonly edge: HeroEdge | null
}

/** `own` (null: this fight brings nothing from the base) with the skills on top; `own` itself when they add nothing. */
export function withSkills(own: HeroEdge | null, b: Bonus): HeroEdge | null {
  if (!(b.damage || b.armor || b.health || b.speed || b.recovery)) return own
  const up = (was: number | undefined, percent: number): number => (was ?? 1) * (1 + percent / 100)
  return {
    health: up(own?.health, b.health), dealt: up(own?.dealt, b.damage), taken: up(own?.taken, -b.armor),
    speed: up(own?.speed, b.speed), heal: up(own?.heal, b.recovery), locked: own?.locked ?? [],
  }
}

/** Lays the skills over `stage.edge`. It is asked for at every blow, so it is worked out once a match. The answer takes it
 *  off; if somebody laid theirs over it since, ours only passes on from then. */
export function layEdge(stage: EdgeSource, bonus: () => Bonus): () => void {
  const was = Object.getOwnPropertyDescriptor(stage, 'edge')!
  const read = (): HeroEdge | null => (was.get ? was.get.call(stage) : was.value) as HeroEdge | null
  let on = true
  let last: { from: HeroEdge | null; to: HeroEdge | null } | null = null
  const get = (): HeroEdge | null => {
    const own = read()
    if (!on) return own
    if (!last || last.from !== own) last = { from: own, to: withSkills(own, bonus()) }
    return last.to
  }
  Object.defineProperty(stage, 'edge', { configurable: true, enumerable: true, get })
  const ownStarted = Object.hasOwn(stage, 'started')
  const { started } = stage
  const mine = (stage.started = (left) => {
    last = null
    return started.call(stage, left)
  })
  return () => {
    on = false
    last = null
    if (Object.getOwnPropertyDescriptor(stage, 'edge')?.get === get) Object.defineProperty(stage, 'edge', was)
    if (stage.started !== mine) return
    if (ownStarted) stage.started = started
    else delete (stage as Partial<EdgeSource>).started
  }
}

/** The raid's parts that are used. */
export type RaidParts = { raid: Pick<CityDefense['raid'], 'hurt' | 'over' | 'phase'>; city: Pick<CityDefense['city'], 'hitWall'> }

/** The skills on one raid. It is thrown away when it is over, so nothing has to come off again. */
export function layRaid({ raid, city }: RaidParts, b: Bonus): void {
  if (b.damage || b.push) {
    const hurt = raid.hurt
    raid.hurt = (id, blow) => hurt.call(raid, id, { ...blow, damage: blow.damage * (1 + b.damage / 100), ...(blow.knock ? { knock: blow.knock * (1 + b.push / 100) } : {}) })
  }
  if (b.walls) {
    const hit = city.hitWall
    city.hitWall = (id, damage, element) => hit.call(city, id, damage * (1 - b.walls / 100), element)
  }
}

const DUELS: readonly string[] = ['duel', 'trial', 'trial2']

/** Sees fights won, by looking: a match on its end screen, a raid that is over. Practice and a match that is left pay
 *  nothing; each fight pays once. */
export class VictoryWatch {
  private readonly won: (v: Victory) => void
  private readonly bonus: (f: FactionId) => Bonus
  private paid = false
  private raid: RaidParts | null = null

  constructor(won: (v: Victory) => void, bonus: (f: FactionId) => Bonus) {
    this.won = won
    this.bonus = bonus
  }

  /** Every frame. */
  update(ctx: FeatureContext): void {
    if (ctx.mode === 'city') return this.city(ctx)
    this.raid = null
    if (ctx.phase !== 'ended') {
      this.paid = false
      return
    }
    if (this.paid) return
    this.paid = true
    if (document.getElementById('end')?.dataset.result !== 'win') return
    const { mode, setup } = ctx.hook<{ mode: string; setup: { difficulty?: string; duel?: { dojo: string | null } } }>('snapshot')
    const duel = DUELS.includes(mode)
    if (duel && setup.duel?.dojo) return
    this.won({ kind: duel ? 'duel' : 'match', master: setup.difficulty === 'master' })
  }

  private city(ctx: FeatureContext): void {
    const raid = ctx.hook<RaidParts | null>('cityRaid')
    if (raid !== this.raid) {
      this.raid = raid
      this.paid = false
      if (raid) layRaid(raid, this.bonus(ctx.hook<{ faction: FactionId }>('cityInfo').faction))
    }
    if (!raid || this.paid || !raid.raid.over) return
    this.paid = true
    if (raid.raid.phase === 'held') this.won({ kind: 'raid' })
  }
}

export const factionNow = (ctx: FeatureContext): FactionId => toFaction(ctx.element)

// The loop itself: where a fight was set out for, what it brought, and the way back there. It listens at `stage2`'s own
// calls (the game makes them when a match starts, ends or is left), and at the raid on the walkable city.
import type { FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import type { BaseFight, FightEnd } from '../../bases/integration/stage2/index.ts'
import type { Profile } from '../../bases/integration/stage2/profile.ts'
import { bring, change, changeWords, extraFor, extraWords, holdings, payRaid, type Holdings } from './rules.ts'
import { changeProfile, keepReport } from './save.ts'

/** What is used of `stage2`. */
export interface Stage {
  info(): { fight: { state: string; what: BaseFight } | null }
  load(): Profile
  finish(end: HTMLElement, e: FightEnd): void
  home(left: FightEnd): boolean
  open(place?: string): boolean
  close(): void
}

export interface Ways {
  /** Opens this faction's walkable city; false if it cannot be. */
  toCity(f: FactionId): boolean
}

const RESULT = { win: 'won', loss: 'lost', left: 'left' } as const

export function titleOf(what: BaseFight, outcome: FightEnd['outcome']): string {
  if (what.kind === 'arena') return what.config.mode === 'training' ? 'Training done' : `Arena ${what.config.mode} ${RESULT[outcome === 'draw' ? 'loss' : outcome]}`
  if (outcome === 'left') return 'Siege given up'
  if (what.side === 'attacker') return outcome === 'win' ? 'Attack won' : 'Attack beaten back'
  return outcome === 'win' ? 'Defense held' : 'Defense broken'
}

/** Which mode the player set out from. The base's screens also lie over the city, so only the way there tells. */
export class Whereabouts {
  city = false
  private mode = 'menu'

  moved(mode: string): void {
    if (mode === 'city') this.city = true
    else if (mode === 'base' && this.mode !== 'city') this.city = false
    this.mode = mode
  }
}

export class Loop {
  readonly at = new Whereabouts()
  private readonly paid = new WeakSet<object>()
  private readonly undo: () => void

  private readonly stage: Stage
  private readonly ways: Ways

  constructor(stage: Stage, ways: Ways) {
    this.stage = stage
    this.ways = ways
    const { finish, home } = stage
    const mineFinish: Stage['finish'] = (end, e) => {
      const d = this.settle(e, () => finish.call(stage, end, e))
      const more = d ? extraWords(d) : []
      const line = more.length ? end.querySelector<HTMLElement>('#ebst-end') : null
      if (!line) return
      line.textContent = `${line.hidden ? 'Your base: ' : `${line.textContent}, `}${more.join(', ')}`
      line.hidden = false
    }
    const mineHome: Stage['home'] = (left) => {
      const f = stage.info().fight?.what.faction
      let was = false
      this.settle(left, () => (was = home.call(stage, left)))
      if (!was || !f || !this.at.city) return was
      // the game has opened the base's screen over the menu; whoever set out on foot comes back on foot
      stage.close()
      if (!this.ways.toCity(f)) stage.open('base')
      return was
    }
    stage.finish = mineFinish
    stage.home = mineHome
    this.undo = () => {
      if (stage.finish === mineFinish) stage.finish = finish
      if (stage.home === mineHome) stage.home = home
    }
  }

  /** Runs the game's own settling, and adds ours if a fight was paid by it. */
  private settle(e: FightEnd, own: () => void): Holdings | null {
    const { stage } = this
    const { fight } = stage.info()
    if (fight?.state !== 'running') {
      own()
      return null
    }
    const { what } = fight
    const before = stage.load()
    own()
    return this.report(what.faction, titleOf(what, e.outcome), holdings(before, what.faction), () =>
      void changeProfile((p) => bring(p, extraFor(what, e, before, Date.now()))))
  }

  private report(faction: FactionId, title: string, from: Holdings, pay: () => void): Holdings {
    pay()
    const gained = change(from, holdings(this.stage.load(), faction))
    if (changeWords(gained).length) keepReport({ faction, title, gained })
    return gained
  }

  /** Each frame of the walkable city: a raid that has just ended pays, once. */
  raid(d: CityDefense | null, faction: () => FactionId | null): void {
    if (!d?.raid.over || this.paid.has(d)) return
    this.paid.add(d)
    const f = faction()
    if (!f) return
    const { phase, wave } = d.raid
    const held = phase === 'held'
    const gate = d.city.walls.parts.find((o) => o.kind === 'gate')
    const end = { held, waves: held ? 1 : Math.max(0, wave - 1) / RAID.waves, gate: gate ? gate.hp / gate.maxHp : 0 }
    this.report(f, held ? 'City held' : 'City raided', holdings(this.stage.load(), f), () => void changeProfile((p) => payRaid(p, f, end, Date.now())))
  }

  dispose(): void {
    this.undo()
  }
}

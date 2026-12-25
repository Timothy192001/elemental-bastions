// The outer traps over one raid. `CityDefense` has no door for them and is not changed: `update` of its raid is wrapped on
// that one object, so they go by the raid's own time and stand still whenever it does. `dispose` takes it off again.
import type { CityDefense, DefenseSound } from '../../bases/integration/city-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Cue } from '../../game/element-sfx.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { LaneLooks } from './looks.ts'
import { LaneTraps, type Builder, type LaneTrap, type TrapEvent } from './rules.ts'

/** What is read of the raid's insides; a part that is gone one day is simply not used. */
interface Inside {
  hero?: Builder | null
  o?: { shadows?: boolean; cards?: Plumes; onSound?: (s: DefenseSound, at: { x: number; z: number }) => void }
}

const FIRED: Readonly<Record<FactionId, Cue>> = { flame: 'ignite', tide: 'crack', stone: 'quake', gale: 'thump' }
/** The longest step the looks take. */
const LONGEST = 0.1

export class LaneWorks {
  readonly defense: CityDefense
  readonly lanes: LaneTraps
  readonly looks: LaneLooks
  /** how often one has gone off in this raid */
  fired = 0
  private readonly inside: Inside
  private readonly own: CityDefense['raid']['update']
  private readonly wrapped: CityDefense['raid']['update']
  private gone = false

  constructor(defense: CityDefense) {
    this.defense = defense
    this.inside = defense as unknown as Inside
    const { raid } = defense
    const { faction } = defense.walls
    this.lanes = new LaneTraps(faction, { hurt: (id, blow) => raid.hurt(id, blow), onEvent: (what, t) => this.hear(what, t) })
    this.looks = new LaneLooks(defense.group, faction, this.lanes, this.inside.o?.cards ?? null, !!this.inside.o?.shadows)
    this.own = raid.update
    this.wrapped = (dt) => {
      this.own.call(raid, dt)
      // (somebody's wrapping may have outlived ours)
      if (!this.gone) this.step(Math.min(LONGEST, Math.max(0, dt)))
    }
    raid.update = this.wrapped
  }

  /** Between waves, when there is quiet to build. */
  get quiet(): boolean {
    const { phase } = this.defense.raid
    return phase === 'muster' || phase === 'rest'
  }

  private step(dt: number): void {
    const hero = (this.quiet && this.inside.hero) || null
    this.lanes.update(dt, this.defense.raid.raiders, hero)
    this.looks.update(dt, this.quiet, hero)
  }

  private hear(what: TrapEvent, t: LaneTrap): void {
    this.looks.event(what, t)
    if (what === 'fired') {
      this.fired++
      this.sound({ by: 'element', cue: FIRED[this.defense.walls.faction], size: 1 }, t)
    } else if (what === 'built') this.sound({ by: 'siege', cue: 'creak', size: 0.8 }, t)
    else if (what === 'stepped') this.sound({ by: 'element', cue: 'rustle', size: 0.5 }, t)
  }

  private sound(s: DefenseSound, at: { x: number; z: number }): void {
    this.inside.o?.onSound?.(s, { x: at.x, z: at.z })
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    const { raid } = this.defense
    // (back to the class's own, unless somebody has laid theirs over ours since)
    if (raid.update === this.wrapped) {
      if (this.own === Object.getPrototypeOf(raid).update) delete (raid as { update?: unknown }).update
      else raid.update = this.own
    }
    this.looks.dispose()
  }
}

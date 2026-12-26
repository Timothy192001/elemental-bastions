// The gate traps over one raid. `CityDefense` has no door for them and is not changed: `update` of its raid is wrapped on
// that one object, so they go by the raid's own time and stand still whenever it does. `dispose` takes it off again.
import type { CityDefense, DefenseSound } from '../../bases/integration/city-defense/index.ts'
import type { Cue } from '../../game/element-sfx.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { GateLooks } from './looks.ts'
import { CSS, TrapRow } from './row.ts'
import { GateTraps, KINDS, onRoad, type GateTrap, type TrapEvent, type TrapKind } from './rules.ts'

/** What is read of the raid's insides; a part that is gone one day is simply not used. */
interface Inside {
  o?: { shadows?: boolean; cards?: Plumes; onSound?: (s: DefenseSound, at: { x: number; z: number }) => void }
}

const FIRED: Readonly<Record<TrapKind, Cue>> = { 'frost-snare': 'crack', 'stone-spikes': 'quake', 'oil-trench': 'ignite', 'push-ward': 'thump' }
const KEYS: readonly string[] = ['Digit7', 'Digit8', 'Digit9', 'Digit0']
/** The longest step the looks take. */
const LONGEST = 0.1

export class GateWorks {
  readonly defense: CityDefense
  readonly traps: GateTraps
  readonly looks: GateLooks
  /** null where there is no page (node) */
  readonly row: TrapRow | null = null
  /** how often one has gone off in this raid */
  fired = 0
  private readonly inside: Inside
  private readonly own: CityDefense['raid']['update']
  private readonly wrapped: CityDefense['raid']['update']
  private readonly style: HTMLStyleElement | null = null
  private gone = false

  constructor(defense: CityDefense) {
    this.defense = defense
    this.inside = defense as unknown as Inside
    const { raid } = defense
    this.traps = new GateTraps({ hurt: (id, blow) => raid.hurt(id, blow), onEvent: (what, t) => this.hear(what, t) })
    this.looks = new GateLooks(defense.group, this.inside.o?.cards ?? null, !!this.inside.o?.shadows)
    if (typeof document !== 'undefined') {
      this.style = document.createElement('style')
      this.style.textContent = CSS
      document.head.append(this.style)
      this.row = new TrapRow(this.traps, (kind) => this.lay(kind))
    }
    this.own = raid.update
    this.wrapped = (dt) => {
      this.own.call(raid, dt)
      // (somebody's wrapping may have outlived ours)
      if (this.gone) return
      const step = Math.min(LONGEST, Math.max(0, dt))
      this.traps.update(step, raid.raiders)
      this.looks.update(this.traps, step)
    }
    raid.update = this.wrapped
  }

  /** Before a wave or in the middle of one. False: the raid is over, or this one is not to be had now. */
  lay(kind: TrapKind): boolean {
    const { raid } = this.defense
    return !raid.over && this.traps.lay(kind, raid.raiders)
  }

  /** Keys 7, 8, 9 and 0: 1-5 are the drawer's own, 6 the repair crew's. True: it was for a trap. */
  key(code: string): boolean {
    const kind = KINDS[KEYS.indexOf(code)]
    if (!kind || this.defense.raid.over) return false
    this.lay(kind)
    return true
  }

  private hear(what: TrapEvent, t: GateTrap): void {
    this.looks.event(what, t)
    if (what === 'fired') {
      this.fired++
      this.sound({ by: 'element', cue: FIRED[t.kind], size: 1 }, t)
    } else if (what === 'laid') this.sound({ by: 'siege', cue: 'creak', size: 0.9 }, t)
    else if (what === 'stepped') this.sound({ by: 'element', cue: 'rustle', size: 0.5 }, t)
    // (the ward's first push is heard as it goes off)
    else if (t.kind === 'push-ward' && t.beats > 0) this.sound({ by: 'element', cue: 'thump', size: 0.8 }, t)
  }

  private sound(s: DefenseSound, at: { x: number; z: number }): void {
    this.inside.o?.onSound?.(s, { x: at.x, z: at.z })
  }

  /** For scripts and tests. */
  info() {
    return { fired: this.fired, shown: this.looks.shown, traps: this.traps.traps.map((t) => ({ kind: t.kind, phase: t.phase, x: t.x, z: t.z, road: onRoad(t) })) }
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
    this.row?.dispose()
    this.style?.remove()
    this.looks.dispose()
  }
}

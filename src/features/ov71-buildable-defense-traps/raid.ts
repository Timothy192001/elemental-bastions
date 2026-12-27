// The front of the raid on the walkable city: the road before the War Gate. `CityDefense` has no door for traps and is not
// changed: `update` of its raid is wrapped on that one object, so they go by the raid's own time; `dispose` takes it off.
import type { CityDefense, DefenseSound } from '../../bases/integration/city-defense/index.ts'
import type { Cue } from '../../game/element-sfx.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { GROUND as LANE, SOCKETS } from '../buildable-defense-traps/rules.ts'
import { GROUND as GATE, SITES } from '../gate-defense-traps/rules.ts'
import { PADS, TRAPS as PAD } from '../siege-tower-traps/rules.ts'
import type { Front } from './front.ts'
import { TrapLooks } from './looks.ts'
import { RULES, TrapField, type Trap, type TrapKind } from './rules.ts'

/** What is read of the raid's insides; a part that is gone one day is simply not used. */
interface Inside {
  o?: { shadows?: boolean; cards?: Plumes; onSound?: (s: DefenseSound, at: { x: number; z: number }) => void }
}
interface Box { x: number; z: number; hx: number; hz: number }

/** The road in front of the arch, up to where the garrison's sorties turn back. */
export const ROAD = { half: 8.5, from: 48.5, to: 98 } as const
/** The four that the raid itself has laid (`TRAP_SPOTS` in combat-siege, and its catalogue's sizes): the test keeps them the same. */
export const RAID_OWN: readonly Box[] = [
  { x: 0, z: 62, hx: 2.4, hz: 2.4 },
  { x: -5.5, z: 55, hx: 2.4, hz: 1.1 },
  { x: 2.5, z: 68, hx: 2, hz: 2 },
  { x: 5.5, z: 55, hx: 1.5, hz: 1.5 },
]
/** Every place that another trap has or may be given, whether one lies there yet or not. */
export const TAKEN: readonly Box[] = [
  ...SOCKETS.map((s) => ({ x: s.x, z: s.z, hx: LANE.hx, hz: LANE.hz })),
  ...SITES.map((s) => ({ x: s.x, z: s.z, hx: GATE.hx, hz: GATE.hz })),
  ...PADS.map((s) => ({ x: s.x, z: s.z, hx: Math.max(...Object.values(PAD).map((t) => t.hx)), hz: Math.max(...Object.values(PAD).map((t) => t.hz)) })),
  ...RAID_OWN,
]

export function openRoad(x: number, z: number): boolean {
  if (x < -ROAD.half || x > ROAD.half || z < ROAD.from || z > ROAD.to) return false
  for (let i = 0; i < TAKEN.length; i++) {
    const b = TAKEN[i]
    const dx = Math.max(0, Math.abs(x - b.x) - b.hx)
    const dz = Math.max(0, Math.abs(z - b.z) - b.hz)
    if (dx * dx + dz * dz < RULES.pad * RULES.pad) return false
  }
  return true
}

/** Against a raider's 140-180 health; the rams (1,350) shrug most of the rest off. */
export const RAID_BLOWS: Readonly<Record<TrapKind, { damage: number; knock: number; launch: number; burn: number; slow: number; drag: number; stagger: number }>> = {
  'ember-mine': { damage: 60, knock: 6, launch: 3, burn: 3, slow: 0, drag: 0, stagger: 0.4 },
  'frost-snare': { damage: 18, knock: 0, launch: 0, burn: 0, slow: 4, drag: 0.6, stagger: 1.6 },
  'stone-spikes': { damage: 95, knock: 2, launch: 4, burn: 0, slow: 0, drag: 0, stagger: 0.5 },
}
const FIRED: Readonly<Record<TrapKind, Cue>> = { 'ember-mine': 'boom', 'frost-snare': 'crack', 'stone-spikes': 'quake' }

export class RaidFront implements Front {
  readonly defense: CityDefense
  readonly field: TrapField
  readonly looks: TrapLooks
  readonly drawer = '.ebod-raid'
  readonly place = 'road'
  readonly open = openRoad
  readonly line = { z: ROAD.from + 1, out: 1 } as const
  readonly ground = (x: number, z: number): number => this.defense.walls.space.ground(x, z)
  private readonly inside: Inside
  private readonly own: CityDefense['raid']['update']
  private readonly wrapped: CityDefense['raid']['update']
  private readonly blow = { damage: 0, knock: 0, launch: 0, burn: 0, slow: 0, drag: 0, stagger: 0, dirX: 0, dirZ: 0 }
  private went = 0
  private gone = false

  constructor(defense: CityDefense) {
    this.defense = defense
    this.inside = defense as unknown as Inside
    const { raid } = defense
    this.looks = new TrapLooks(defense.group, {
      ground: this.ground, lift: 0.16, cards: this.inside.o?.cards ?? null, shadows: !!this.inside.o?.shadows,
    })
    this.field = new TrapField({
      hurt: (t, b, dirX, dirZ) => {
        const { blow } = this
        Object.assign(blow, RAID_BLOWS[t.kind])
        blow.dirX = dirX
        // (right on it: back up the road)
        blow.dirZ = dirX || dirZ ? dirZ : 1
        raid.hurt(b.id, blow)
        this.looks.struck(t, b.x, b.z)
      },
      event: (what, t) => this.hear(what, t),
    })
    this.own = raid.update
    this.wrapped = (dt) => {
      this.own.call(raid, dt)
      // (somebody's wrapping may have outlived ours)
      if (this.gone) return
      const step = Math.min(0.1, Math.max(0, dt))
      this.went += step
      this.field.update(step, raid.raiders)
    }
    raid.update = this.wrapped
  }

  get live(): boolean {
    return !this.gone && !this.defense.raid.over
  }

  spent(): number {
    const { went } = this
    this.went = 0
    return went
  }

  private hear(what: 'laid' | 'armed' | 'stepped' | 'fired', t: Trap): void {
    if (what === 'laid') {
      this.looks.laid(t)
      this.sound({ by: 'siege', cue: 'creak', size: 0.8 }, t)
    } else if (what === 'stepped') this.sound({ by: 'element', cue: 'rustle', size: 0.5 }, t)
    else if (what === 'fired') {
      this.looks.fired(t)
      this.sound({ by: 'element', cue: FIRED[t.kind], size: 0.9 }, t)
    }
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

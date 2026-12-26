// Over the raid on the walkable city ("Defend" there). `CityDefense` has no door for them and is not changed: its raid's
// `update` is wrapped on that one object, so they go by the raid's own time and stand still whenever it does.
import type { CityDefense, DefenseSound } from '../../bases/integration/city-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Cue } from '../../game/element-sfx.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { Cauldrons, VATS, covers, type Brew, type Front, type Gate, type VatEvent } from './rules.ts'

/** What is read of the raid's insides; a part that is gone one day is simply not used. */
interface Inside {
  o?: { shadows?: boolean; cards?: Plumes; onSound?: (s: DefenseSound, at: { x: number; z: number }) => void }
}
const LANDS: Readonly<Record<FactionId, Cue>> = { stone: 'splash', flame: 'fireHit', tide: 'splash', gale: 'thump' }

export class RaidFront implements Front {
  readonly defense: CityDefense
  readonly faction: FactionId
  readonly gate: Gate
  readonly vats: Cauldrons
  private readonly inside: Inside
  private readonly own: CityDefense['raid']['update']
  private readonly wrapped: CityDefense['raid']['update']
  private readonly blow = { damage: 0, slow: 0, drag: 0, burn: 0, knock: 0, dirX: 0, dirZ: 1 }
  private gone = false

  constructor(defense: CityDefense) {
    this.defense = defense
    this.inside = defense as unknown as Inside
    const { walls, raid } = defense
    const { gate, height } = walls.space.plan
    this.faction = walls.faction
    this.gate = { x: (gate.minX + gate.maxX) / 2, z: gate.maxZ, out: 1, deck: height }
    this.vats = new Cauldrons(this)
    this.own = raid.update
    this.wrapped = (dt) => {
      this.own.call(raid, dt)
      // (somebody's wrapping may have outlived ours)
      if (!this.gone) this.vats.step(Math.min(0.25, Math.max(0, dt)))
    }
    raid.update = this.wrapped
  }

  get cards(): Plumes | null {
    return this.inside.o?.cards ?? null
  }

  get shadows(): boolean {
    return !!this.inside.o?.shadows
  }

  shut(): string | null {
    return this.defense.raid.over ? 'The raid is over' : null
  }

  crowd(): number {
    let n = 0
    for (const r of this.defense.raid.raiders) if (r.hp > 0 && r.y < VATS.high && covers(this.gate, r.x, r.z, r.r)) n++
    return n
  }

  strike(beat: number, brew: Readonly<Brew>): void {
    const { raid } = this.defense
    const { blow } = this
    blow.damage = beat ? brew.beat : brew.first
    blow.slow = VATS.every * 1.6
    blow.drag = brew.slow
    blow.burn = brew.burn
    blow.knock = beat ? 0 : brew.knock
    for (const r of raid.raiders) if (r.hp > 0 && r.y < (beat ? VATS.low : VATS.high) && covers(this.gate, r.x, r.z, r.r)) raid.hurt(r.id, blow)
  }

  tell(what: VatEvent): void {
    if (what === 'ready') return
    const s: DefenseSound = what === 'tipped' ? { by: 'siege', cue: 'creak', size: 1 } : { by: 'element', cue: what === 'poured' ? 'splash' : LANDS[this.faction], size: what === 'poured' ? 0.7 : 1.3 }
    this.inside.o?.onSound?.(s, { x: this.gate.x, z: this.gate.z })
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    const { raid } = this.defense
    // (back to the class's own, unless somebody has laid theirs over ours since)
    if (raid.update !== this.wrapped) return
    if (this.own === Object.getPrototypeOf(raid).update) delete (raid as { update?: unknown }).update
    else raid.update = this.own
  }
}

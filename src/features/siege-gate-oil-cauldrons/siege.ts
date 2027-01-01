// Over the War Gate of a base siege while the player defends it (pure), told by the siege's own clock (`joinSieges`). Its
// blows go through the match's own door for a hero's, so rams that other features bring are scalded like anybody else.
import type { FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import { Cauldrons, covers, type Brew, type Front, type Gate, type VatEvent } from './rules.ts'

/** A squad's soldier has 100 health, times 1.8 for the walk up under fire: blows count this much of a raider's. */
export const SIEGE_BLOW = 0.7
/** What the siege already sounds, draws and shakes for each element: a trap's burst. */
const LIKE: Readonly<Record<FactionId, string>> = { flame: 'lava-pit', tide: 'frost-snare', stone: 'stone-spikes', gale: 'wind-mine' }

export class SiegeFront implements Front, Followers {
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly faction: FactionId
  readonly gate: Gate = { x: 0, z: FACE, out: -1, deck: LAYOUT.wallHeight }
  readonly vats: Cauldrons
  private readonly part: SiegeMatch['walls']['parts'][number] | undefined
  private readonly under: number[] = []

  constructor(match: SiegeMatch) {
    this.match = match
    this.faction = match.o.defender
    this.part = match.walls.parts.find((p) => p.id === 'war-gate')
    this.vats = new Cauldrons(this)
  }

  /** The span they hang from is still there. */
  get standing(): boolean {
    return !!this.part && this.part.hp > 0
  }

  shut(): string | null {
    if (!this.standing) return 'The gate is down'
    return this.match.stage === 'outer' && !this.match.result ? null : 'Not now'
  }

  crowd(): number {
    let n = 0
    for (const b of this.match.bands.values()) if (b.q.side === 'attack') for (const s of b.q.members) if (covers(this.gate, s.x, s.z, s.radius)) n++
    return n
  }

  strike(beat: number, brew: Readonly<Brew>): void {
    const { match: m, under, gate } = this
    // (whoever is felled leaves the list: so first who, then the blows)
    under.length = 0
    for (const t of m.heroTargets('defender')) if (covers(gate, t.x, t.z, t.r)) under.push(t.id)
    const damage = (beat ? brew.beat : brew.first) * SIEGE_BLOW
    // (the siege's soldiers know no slower step: held for a moment instead)
    for (const id of under) m.strikeAt('defender', id, damage, beat ? 0 : brew.knock * 0.6, gate.x, gate.z - gate.out * 4, beat ? 0 : brew.slow)
  }

  tell(what: VatEvent): void {
    if (what !== 'tipped' && what !== 'landed') return
    const { gate, faction } = this
    this.match.events.push({ from: 'traps', e: { type: what === 'tipped' ? 'triggered' : 'burst', kind: LIKE[faction], x: gate.x, y: 0.6, z: gate.z + gate.out * 2.6 } as never })
  }

  step(dt: number): void {
    this.vats.step(dt)
  }

  info(): Record<string, unknown> {
    const { pours, unasked, since } = this.vats
    return { id: 'siege-gate-oil-cauldrons', pours, unasked, since: since === Infinity ? null : since, crowd: this.crowd() }
  }
}

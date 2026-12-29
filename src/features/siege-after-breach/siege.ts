// One siege's fight behind the wall (pure, on the siege's own clock through `joinSieges`). A detour is only places that
// `siege/inner` lets a squad be sent to anyway, taken before the Plaza; blows, pace and health are untouched.
import type { CommandId } from '../../bases/siege/commands/index.ts'
import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { orderUnit, zoneState, type InnerOrder, type InnerZoneId } from '../../bases/siege/inner/index.ts'
import { SAY, STREETS, detourOf, type DetourId, type Part } from './rules.ts'

export class StreetFight implements Followers {
  readonly figures = []
  readonly match: SiegeMatch
  /** The announcer. */
  say: (text: string) => void = () => {}
  detour: DetourId | null = null
  part: Part = 'detour'
  /** parts begun since the siege began, for whoever shows them */
  turns = 0
  /** the order to everybody that ended the last detour, or null */
  taken: CommandId | null = null
  /** where each squad of ours was last sent */
  private readonly sent = new Map<string, InnerOrder>()
  /** squads the player has given a word of their own since: they are out of it for good */
  private readonly theirs = new Set<string>()
  private wait = 0
  private mine = false

  constructor(m: SiegeMatch) {
    this.match = m
    const { command } = m
    m.command = (r) => {
      const res = command.call(m, r)
      if (res.ok && !this.mine && this.detour) {
        for (const id of res.squads) this.release(id)
        if (!this.sent.size) {
          this.stop()
          this.taken = r.squads ? null : r.command
        }
      }
      return res
    }
  }

  /** Null: it is under way; else why not. */
  give(id: DetourId): string | null {
    const { match: m } = this
    const s = m.inner
    if (m.stage === 'outer') return SAY.before
    if (m.stage !== 'inner' || !s || s.result) return SAY.over
    if (this.detour === id && this.part === 'detour') return SAY.same
    const { places, call } = detourOf(id)
    for (const p of places) if (zoneState(s, p).taken) return SAY.ours[id]
    if (id === 'guns' && !s.turrets.some((t) => t.hp > 0)) return SAY.noGuns
    if (m.timeLeft < STREETS.late) return SAY.late
    let n = 0
    for (const u of s.units) if (u.side === 'attacker' && u.soldiers > 0) n++
    if (!n) return SAY.nobody
    if (n < places.length) return SAY.one
    this.stop()
    // the player's word, like any other: whatever led the squads until now (the War Gate's tactic) lets go of them
    this.mine = true
    try {
      if (!m.command({ command: 'attack-wall' }).ok) return SAY.over
    } finally {
      this.mine = false
    }
    this.detour = id
    this.taken = null
    this.begin('detour')
    this.send()
    this.say(call)
    return null
  }

  stop(): void {
    this.detour = null
    this.sent.clear()
    this.theirs.clear()
  }

  private begin(part: Part): void {
    this.part = part
    this.wait = STREETS.look
    this.turns++
  }

  private release(id: string): void {
    this.sent.delete(id)
    this.theirs.add(id)
  }

  step(dt: number): void {
    const { match: m } = this
    if (!this.detour) return
    if (m.stage !== 'inner' || m.result) return this.stop()
    if ((this.wait -= dt) > 0) return
    this.wait = STREETS.look
    this.muster()
    if (!this.detour || this.part === 'storm') return
    const { places, done } = detourOf(this.detour)
    let left = 0
    for (const p of places) if (!zoneState(m.inner!, p).taken) left++
    const short = m.timeLeft < STREETS.late
    if (left && !short) return this.send()
    this.begin('storm')
    this.send()
    this.say(left ? SAY.short : done)
  }

  /** The fallen are struck off, and whoever goes somewhere else than we said was sent there by the player (Retreat and
   *  Focus Target in here go to the squads themselves). */
  private muster(): void {
    let some = false
    for (const u of this.match.inner!.units) {
      const to = this.sent.get(u.id)
      if (to === undefined) continue
      if (u.soldiers <= 0) this.sent.delete(u.id)
      else if (u.order !== to) this.release(u.id)
      else some = true
    }
    if (some) return
    // (all fell: the reserve that comes next goes on with it)
    if (this.theirs.size) this.stop()
  }

  /** Everybody to their place: two places have a party each, and the party that is done helps the other. */
  private send(): void {
    const s = this.match.inner!
    const { places } = detourOf(this.detour!)
    const storm = this.part === 'storm'
    for (const u of s.units) {
      if (u.side !== 'attacker' || u.soldiers <= 0 || this.theirs.has(u.id)) continue
      const was = this.sent.get(u.id)
      let to: InnerOrder = 'auto'
      if (!storm) {
        const open = (was !== undefined && places.includes(was as InnerZoneId)) && !zoneState(s, was as InnerZoneId).taken
        to = open ? was! : this.thinnest(places)
      }
      if (was === to) continue
      this.sent.set(u.id, to)
      orderUnit(s, u.id, to)
    }
  }

  /** The place still to be taken that the fewest soldiers are on their way to. */
  private thinnest(places: readonly InnerZoneId[]): InnerZoneId {
    const s = this.match.inner!
    let best = places[0]
    let least = Infinity
    for (const p of places) {
      if (zoneState(s, p).taken) continue
      let n = 0
      for (const u of s.units) if (this.sent.get(u.id) === p) n += u.soldiers
      if (n >= least) continue
      best = p
      least = n
    }
    return best
  }

  info(): Record<string, unknown> {
    return { id: 'siege-after-breach', detour: this.detour, part: this.part, turns: this.turns, squads: Object.fromEntries(this.sent), word: this.detour ? detourOf(this.detour).word[this.part] : '' }
  }
}

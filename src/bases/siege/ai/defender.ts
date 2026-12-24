// The computer's defending commander: an AI base's, or a player's own while they are away. Before the siege it picks
// the stance and arms the traps; during it, it moves the guards between lanes and points the turrets.
import { makeRng, type Rng } from '../../core/index.ts'
import type { StanceId } from '../../war-gate/index.ts'
import { WAYS, forecast, sum } from './forecast.ts'
import { aiSkill, type AiSkill } from './skill.ts'
import { CITADEL, YARD, type DefencePlan, type DefendHost, type GuardView, type Post, type SiegeView, type SquadView, type TrapSpot } from './types.ts'

export const DEFENDER = {
  /** It sallies when the guards are at least this strong against the attackers. */
  sallyAt: 0.8,
  /** Guards out before the wall come back in when they are outmatched by more than this. */
  outAt: 0.6,
  /** Guards change lanes only for one that lacks this many times as much as their own. */
  move: 1.25,
  /** Attackers nearer than this have shown which lane they mean (m). */
  shown: 45,
  /** A squad is worth moving the turrets to when it is this much more dangerous than the one they are on. */
  refocus: 1.25,
  /** How much more dangerous a squad is while it channels a breach. */
  breaching: 2.5,
} as const

const strength = (u: { hp: number; dps: number }): number => (u.hp > 0 ? Math.sqrt(u.hp * u.dps) : 0)

export class DefendCommander {
  readonly skill: AiSkill
  stance: StanceId = 'lockdown'
  private readonly host: DefendHost
  private readonly rng: Rng
  private clock = 0
  private next = 0
  private focused: string | null = null
  /** Its lasting misjudgement of each lane. */
  private readonly bias = new Map<string, number>()
  private readonly need = new Map<string, number>()

  constructor(host: DefendHost, options: { trophies: number; seed: number }) {
    this.host = host
    this.skill = aiSkill(options.trophies)
    this.rng = makeRng(options.seed)
  }

  /**
   * Before the siege. `spots` are the free ones and `traps` how many can still be armed. A `stance` the player has
   * chosen is kept.
   */
  prepare(v: SiegeView, spots: readonly TrapSpot[], traps: number, stance?: StanceId): DefencePlan {
    this.stance = stance ?? this.pickStance(v)
    const likely = new Map(v.lanes.map((l) => [l.id, this.likely(v, l.id)]))
    const armed: string[] = []
    const left = [...spots]
    while (armed.length < traps && left.length) {
      let best = 0
      for (let i = 1; i < left.length; i++) if ((likely.get(left[i].lane) ?? -Infinity) > (likely.get(left[best].lane) ?? -Infinity)) best = i
      armed.push(left.splice(best, 1)[0].id)
    }
    return { stance: this.stance, traps: armed }
  }

  private pickStance(v: SiegeView): StanceId {
    const ratio = sum(v.guards, strength) / Math.max(1e-6, sum(v.squads, strength))
    return ratio + (this.rng() * 2 - 1) * this.skill.error >= DEFENDER.sallyAt ? 'sally' : 'lockdown'
  }

  /** How good a lane looks to the attackers, its own guards aside: else each lane would look safe once guarded. */
  private likely(v: SiegeView, id: string): number {
    const lane = v.lanes.find((l) => l.id === id)
    if (!lane) return -1
    let bias = this.bias.get(id)
    if (bias === undefined) this.bias.set(id, (bias = (this.rng() * 2 - 1) * this.skill.error))
    let best = -1
    for (const way of WAYS) best = Math.max(best, forecast(v, lane, way, false))
    return best + bias
  }

  /** Once a tick. It looks at the siege every `skill.think` seconds and does nothing in between. */
  step(dt: number, v: SiegeView): void {
    if (!(dt > 0)) return
    this.clock += dt
    if (this.clock < this.next || v.stage === 'closed') return
    const first = this.next === 0
    this.next = this.clock + this.skill.think
    if (v.stage === 'inner') {
      for (const g of v.guards) if (g.hp > 0) this.send(g, CITADEL, false)
    } else if (first || this.rng() < this.skill.care) this.deploy(v)
    this.aim(v)
  }

  private deploy(v: SiegeView): void {
    const { need } = this
    need.clear()
    let shown = false
    for (const s of v.squads) {
      if (s.hp <= 0 || s.lane === null || s.left > DEFENDER.shown) continue
      shown = true
      need.set(s.lane, (need.get(s.lane) ?? 0) + strength(s))
    }
    if (!shown) {
      // nobody has shown their hand: half of the guards on the likeliest lane, the others ready in the yard
      let lane: string | null = null
      let best = -Infinity
      for (const l of v.lanes) {
        const worth = this.likely(v, l.id)
        if (worth > best) {
          best = worth
          lane = l.id
        }
      }
      const guards = v.guards.filter((g) => g.hp > 0)
      guards.forEach((g, i) => this.send(g, lane !== null && i < guards.length / 2 ? lane : YARD, false))
      return
    }
    const lanes = [...need.keys()]
    const sent = new Map<string, number>()
    const missing = (l: Post): number => (need.get(l) ?? 0) - (sent.get(l) ?? 0)
    for (const g of v.guards) {
      if (g.hp <= 0) continue
      let post = lanes[0]
      for (const l of lanes) if (missing(l) > missing(post)) post = l
      // walking over costs time: it stays unless another lane is much worse off
      if (need.has(g.post) && missing(g.post) * DEFENDER.move >= missing(post)) post = g.post
      sent.set(post, (sent.get(post) ?? 0) + strength(g))
      this.send(g, post, this.stance === 'sally' && this.matches(v, post, need.get(post) ?? 0))
    }
  }

  private matches(v: SiegeView, post: Post, against: number): boolean {
    return sum(v.guards, (g) => (g.post === post ? strength(g) : 0)) >= against * DEFENDER.outAt
  }

  private send(g: GuardView, post: Post, out: boolean): void {
    if (g.post !== post || g.out !== out) this.host.deploy(g.id, post, out)
  }

  private danger(v: SiegeView, s: SquadView): number {
    if (s.hp <= 0) return 0
    const near = 1 / (15 + s.left)
    // a weakened squad is worth finishing, one behind a shield is not worth starting on
    return ((s.siege * (s.breaching ? DEFENDER.breaching : 1)) / Math.sqrt(s.hp)) * near * (s.shielded ? v.rules.marchTaken : 1)
  }

  private aim(v: SiegeView): void {
    let pick: string | null = null
    if (this.rng() < this.skill.care) {
      let best = 0
      for (const s of v.squads) {
        const d = this.danger(v, s) * (s.id === this.focused ? DEFENDER.refocus : 1)
        if (d > best) {
          best = d
          pick = s.id
        }
      }
    } else if (v.squads.some((s) => s.id === this.focused && s.hp > 0)) return
    if (pick === this.focused) return
    this.focused = pick
    this.host.focus(pick)
  }
}

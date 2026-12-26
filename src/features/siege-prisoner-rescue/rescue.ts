// The cage in one Attack siege (pure: look.ts draws it), told by the siege's own clock (`joinSieges`). The match has no rules
// for it, so on this one match `heroTargets` and `strikeAt` are laid over: fists and moves find the cage as they find a
// turret. Whoever is freed becomes a squad of the attackers inside: it takes orders, fights and falls by `siege/inner`'s rules.
import { turned } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { HeroTarget } from '../../bases/integration/stage3/types.ts'
import { INNER, nearestOpen, type InnerUnit } from '../../bases/siege/inner/index.ts'
import { CAGE, CAPTIVE, PLACES, RESCUE, captivesOf, freeWords, rowOf, tellWords } from './rules.ts'

/** Its number among what a hero can strike: past the match's own (`AT` in match.ts) and the other features'. */
export const CAGE_ID = 360_000
/** The captives' keys. Below nothing, as the match has it for heroes: they glow in their element, and nobody in the walk-up
 *  takes them for soldiers on the road. */
const KEY = -970_001
export const SQUAD = 'freed-captives'

type Doors = Pick<SiegeMatch, 'heroTargets' | 'strikeAt'>

export class Rescue implements Followers {
  readonly match: SiegeMatch
  /** those still in the cage; whoever is free is drawn by the match */
  readonly figures: Figure[] = []
  /** the cage's middle in the world, and which way its door looks: to the avenue */
  readonly at = { x: turned(CAGE.x), z: turned(CAGE.z) }
  readonly yaw = -Math.PI / 2
  readonly held: number
  hp: number = CAGE.health
  /** seconds since it was last struck, and since it broke (-1: it stands) */
  hitT = 9
  brokenT = -1
  private readonly free: Figure[] = []
  private readonly say: (text: string) => void
  private readonly target: HeroTarget
  private readonly own: Doors
  private readonly laid: Doors
  private inside = 0
  private told = false
  private joined = false
  private gone = false
  line: { label: string; value: string } | null = null

  constructor(m: SiegeMatch, say: (text: string) => void = () => undefined) {
    this.match = m
    this.say = say
    this.held = captivesOf(m.o.seed)
    const { x, z } = this.at
    for (let i = 0; i < this.held; i++) {
      // (the places are the cage's: turned with it)
      const [px, pz] = PLACES[i]
      this.figures.push({
        key: KEY - i, side: 'attacker', squad: SQUAD, role: 'vanguard', tier: 3, x: x - pz, z: z + px, lift: CAGE.deck, yaw: this.yaw + (i - 1) * 0.5,
        scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null,
      })
    }
    this.target = { id: CAGE_ID, x, z, r: CAGE.solid, tall: CAGE.tall, thing: true }
    this.own = { heroTargets: m.heroTargets, strikeAt: m.strikeAt }
    this.laid = {
      heroTargets: (side) => {
        const list = this.own.heroTargets.call(m, side) as HeroTarget[]
        if (side === 'attacker' && this.open) list.push(this.target)
        return list
      },
      strikeAt: (side, id, damage, ...rest) => {
        if (id !== CAGE_ID) return this.own.strikeAt.call(m, side, id, damage, ...rest)
        return side === 'attacker' && this.hurt(damage)
      },
    }
    m.heroTargets = this.laid.heroTargets
    m.strikeAt = this.laid.strikeAt
    m.solidsKey++
  }

  get stands(): boolean {
    return this.brokenT < 0
  }

  /** It can be struck: the wall is down and the fight goes on inside. */
  get open(): boolean {
    return !this.gone && this.stands && this.match.stage === 'inner' && !this.match.result
  }

  get freed(): number {
    return this.stands ? 0 : this.held
  }

  private hurt(damage: number): boolean {
    if (!this.open || !(damage > 0)) return false
    this.hp = Math.max(0, this.hp - damage)
    this.hitT = 0
    if (this.hp > 0) return true
    this.brokenT = 0
    this.match.solidsKey++
    // (what the siege already plays, bursts and shakes for a sprung trap: Stone's, for splinters and dust)
    this.match.events.push({ from: 'traps', e: { type: 'burst', kind: 'stone-spikes', x: this.at.x, y: 1, z: this.at.z } })
    this.say(freeWords(this.held))
    return true
  }

  /** After the match's own step, the same seconds. */
  step(dt: number): void {
    if (this.gone || !(dt > 0)) return
    const { match: m } = this
    this.hitT += dt
    if (!this.stands) {
      this.brokenT += dt
      for (const f of this.free) if (f.lift > 0) f.lift = Math.max(0, f.lift - CAPTIVE.stepDown * dt)
    }
    if (m.stage !== 'inner' || m.result) return
    this.inside += dt
    if (!this.stands) {
      if (!this.joined) this.join()
      return
    }
    if (!this.told && this.inside >= RESCUE.tell) {
      this.told = true
      this.say(tellWords(this.held))
    }
    this.watch(dt)
  }

  /** They look to a hero who comes for them. */
  private watch(dt: number): void {
    const h = this.match.hero
    if (!h?.up) return
    for (const f of this.figures) {
      const dx = h.x - f.x
      const dz = h.z - f.z
      if (dx * dx + dz * dz > CAPTIVE.notice * CAPTIVE.notice) continue
      const d = Math.atan2(dx, dz) - f.yaw
      f.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, CAPTIVE.turn * dt)
    }
  }

  /** Out of the cage and into the assault, as one squad. */
  private join(): void {
    this.joined = true
    const { match: m, figures, held } = this
    const s = m.inner!
    // (`inner` counts in the layout's own frame; before the door, on the avenue's side)
    const spot = nearestOpen(s.nav, CAGE.x + CAGE.half + 1.2, CAGE.z)
    const each = INNER.soldier.health * CAPTIVE.toughness
    const u: InnerUnit = {
      id: SQUAD, side: 'attacker', faction: m.o.attacker, x: spot.x, y: 0, z: spot.z, vx: 0, vz: 0, yaw: Math.PI,
      radius: 0.5 + 0.3 * Math.sqrt(held), hp: each * held, shield: 0, soldiers: held, entered: held, each,
      damage: INNER.soldier.damage * CAPTIVE.power, speed: INNER.soldier.speed, order: 'auto', post: null, doing: 'hold', target: null, due: 0,
    }
    s.units.push(u)
    // Their bodies are the very ones that stood in the cage. (left to itself the match would take men of the player's reserve
    // for a squad it does not know; as levies they are nobody's loss)
    m['innerBodies'].set(SQUAD, {
      men: figures.map(() => ({ role: 'vanguard', tier: 3, levy: true })),
      bodies: figures.map((fig) => ({ x: fig.x, z: fig.z, yaw: fig.yaw, pace: 0, fig })),
    })
    this.free.push(...figures)
    figures.length = 0
  }

  /** For the player's fighter: it is as solid as the base's houses. */
  solids(out: { x: number; z: number; r: number }[]): void {
    if (!this.gone && this.stands) out.push({ x: this.at.x, z: this.at.z, r: CAGE.solid })
  }

  /** The summary's line, once the siege is decided. `pay` is asked once, and only for a siege that was won: what went into the
   *  purse, or null where nothing is paid (a player without a base). */
  summary(pay: (gold: number) => number | null): { label: string; value: string } | null {
    const r = this.match.result
    if (!r) return null
    return (this.line ??= rowOf(this.freed, this.held, r.winner === 'attacker' && this.freed ? pay(this.freed * RESCUE.gold) : null))
  }

  info(): Record<string, unknown> {
    const u = this.match.inner?.units.find((q) => q.id === SQUAD)
    return { id: 'siege-prisoner-rescue', hp: this.hp, held: this.held, freed: this.freed, open: this.open, at: this.at, squad: u ? { soldiers: u.soldiers, x: turned(u.x), z: turned(u.z), doing: u.doing } : null, line: this.line }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.figures.length = this.free.length = 0
    // (back to the class's own, unless somebody has laid theirs over ours since: then ours only passes on)
    const m = this.match
    if (m.heroTargets === this.laid.heroTargets) m.heroTargets = this.own.heroTargets
    if (m.strikeAt === this.laid.strikeAt) m.strikeAt = this.own.strikeAt
  }
}

// The rules (rules.ts) beside the player's tick: what their moves' runner did in it is read afterwards, and a cast in time
// gets its reward in the runner's own numbers. The larger, harder move is the one the game makes of a held button
// (hold-charge.ts), so cover, guards and the balance between elements hold as ever. Nothing is allocated in a tick.
import type { AudioBus } from '../../game/audio.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { chargeElement, type ChargeElement } from '../../game/hold-charge.ts'
import { inside, type MoveRunner } from '../charged-techniques/seam.ts'
import type { ChainRing } from './ring.ts'
import { CHAIN, CastChain, REWARDS, isAttack } from './rules.ts'

/** The player's fighter: the game's own object. */
export interface Actor {
  readonly x: number
  readonly z: number
  readonly alive: boolean
  readonly stunT: number
}
interface Plan {
  readonly marks: readonly (readonly [string, number])[]
  readonly cancel: number
  readonly rate: number
}
/** What is read and written of the player's hands. */
interface Hands {
  readonly id: string | null
  readonly plan: Plan | null
  readonly follow: boolean
  readonly frame: number
  readonly want: string | null
  readonly frozen: number
  readonly book: Readonly<Record<string, Plan>>
  readonly cd: Record<string, number>
  charge: number
  stamina: number
}
interface Mover {
  readonly state: Hands
  /** the shock of a charge has gone out (or there is none to come) */
  shocked: boolean
}
type Held = { readonly held?: { readonly id: string | null } }

/** clip frames a second, and a full bar */
const FPS = 30
const FULL = 100
/** What a link and a finisher sound of, over the move's own sounds. */
const CUES: Readonly<Record<ChargeElement, readonly [Cue, Cue]>> = { stone: ['grind', 'quake'], flame: ['ignite', 'fireHit'], tide: ['splash', 'wave'], gale: ['blade', 'thump'] }

export class Casts {
  readonly chain = new CastChain()
  /** what happened, for checks */
  readonly made = { opened: 0, links: 0, finishers: 0, lost: 0 }
  on = false
  me: Actor | null = null
  el: ChargeElement = 'stone'
  private readonly ring: ChainRing
  private readonly audio: () => AudioBus | null
  /** the cast the chain waits for, and seconds it still had the body in the last tick */
  private now = ''
  private left = 0
  /** seconds without a tick of the player's */
  private idle = 0

  constructor(ring: ChainRing, audio: () => AudioBus | null) {
    this.ring = ring
    this.audio = audio
  }

  reset(): void {
    this.chain.reset()
    this.me = null
    this.now = ''
    this.left = this.idle = 0
  }

  private lose(): void {
    if (this.chain.count) this.made.lost++
    this.chain.reset()
    this.now = ''
  }

  /** After the runner's tick. `started`: the move that began in it. */
  after(r: MoveRunner, a: Actor, live: boolean, dt: number, started: string | null): void {
    const { chain } = this
    const side = inside(r).sides[0]
    const me = side.f as unknown as Mover
    const s = me.state
    this.idle = 0
    if (this.me !== a) {
      this.reset()
      this.me = a
    }
    if (!live || !a.alive || a.stunT > 0 || s.frozen > 0) return this.lose()

    const { id, plan } = s
    const attack = started !== null && !s.follow && plan !== null && isAttack(started, plan.marks)
    if (chain.count) {
      // (gone before it let go, by more than this tick: a blow or a dodge broke it off)
      const mine = id === this.now && plan !== null && (started === null || s.follow)
      if (!mine && !chain.open && this.left > dt * 1.5) this.lose()
      else if (!attack) {
        this.left = mine ? Math.max(0, (plan.cancel - s.frame) / (FPS * plan.rate)) : 0
        chain.step(dt, this.left, this.pressed(r, s))
      }
    }
    if (!attack) return
    this.el = chargeElement(side.f.body.el ?? 'earth')
    const { first } = chain
    const step = chain.cast(started)
    this.now = started
    this.left = 1
    if (step === 'open') {
      this.made.opened++
      return
    }
    const last = step === 'finish'
    const gift = REWARDS[this.el]
    // (its size and damage only: the shock, techniques and prices of a held button belong to a held button)
    if (!(s.charge > 0)) me.shocked = true
    s.charge = Math.min(1, s.charge + (last ? gift.finisher : gift.second))
    s.stamina = Math.min(FULL, s.stamina + (last ? gift.breath : gift.sip))
    if (last) {
      s.cd[first] *= 1 - gift.cool
      this.made.finishers++
      this.now = ''
    } else this.made.links++
    this.ring.burst(this.el, a.x, a.z, last)
    this.audio()?.element(CUES[this.el][last ? 1 : 0], last ? 0.7 : 0.4)
  }

  /** A button for another attack than the one under way is down, or its press waits for its turn. */
  private pressed(r: MoveRunner, s: Hands): boolean {
    const ask = s.want ?? (r as unknown as Held).held?.id ?? null
    return ask !== null && ask !== this.now && isAttack(ask, s.book[ask].marks)
  }

  /** Every frame. */
  draw(dt: number, calm: boolean): void {
    const { me, chain } = this
    // (the storm and the older buttons have ticks of their own)
    if (me && (this.idle += dt) > 0.25) this.reset()
    const show = this.on && !!me && chain.count > 0 && chain.at >= -CHAIN.lead
    this.ring.update(dt, this.el, me ? me.x : 0, me ? me.z : 0, show, chain, calm)
  }
}

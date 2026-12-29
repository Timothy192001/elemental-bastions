// In a base siege the hero is grazed several times a second, for 1 or 2 points each. Every graze used to get a real blow's full
// show: a red arc, a red edge, a number, a jolt, a buzz. Now grazes are gathered, and real blows stand out. Looks and feel only:
// what a hit takes is not touched. See README.md.
import { CombatText } from '../../game/combat-text.ts'
import { GameFeel } from '../../game/feel.ts'
import { HurtOverlay } from '../../game/hurt-overlay.ts'
import { HURT, arcAlpha, hurtTier } from '../../game/hurt.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { WOUNDS, Wounds, between, isScratch, turn } from './rules.ts'

/** What `HurtOverlay` keeps to itself (tests/siege-small-wounds.vitest.ts fails if it changes). */
interface Inside {
  flashV: number
  arcs: { el: HTMLElement; t: number; k: number }[]
  next: number
}

/** s: an arc is fully in by now (`arcAlpha`); one that is renewed goes on from here, so it does not blink */
const IN = 0.06

/** Puts `make(own)` in a method's place. What it returns puts the method back. */
function instead<T extends object, K extends keyof T>(of: T, name: K, make: (own: T[K]) => T[K]): () => void {
  const own = of[name]
  const mine = make(own)
  of[name] = mine
  // (somebody may have wrapped it again since: theirs stays, and ours only passes on)
  return () => void (of[name] === mine && (of[name] = own))
}

class SmallWounds {
  live = false
  private readonly ctx: FeatureContext
  private readonly wounds = new Wounds()
  /** which way each of the overlay's arcs points, degrees */
  private readonly ways = new Float64Array(HURT.arc.max)
  /** the hit being told right now is a scratch: the overlay hears of it first, the picture's jolt last */
  private scratch = false
  /** where the last scratch was */
  private x = 0
  private y = 0
  private z = 0
  /** the game's own way of putting up a number (ours would gather it again) */
  private readonly show = CombatText.prototype.damage
  private readonly offs: (() => void)[]

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    const self = this
    this.offs = [
      instead(HurtOverlay.prototype, 'hit', (own) => function (this: HurtOverlay, weight, angle, before) {
        self.scratch = false
        const p = self.live ? ctx.player() : null
        const lost = p ? before - p.hp / p.maxHp : 1
        const o = this as unknown as Inside
        if (!p || hurtTier(weight) === 'heavy' || !isScratch(lost, p.hp)) {
          const at = o.next
          own.call(this, weight, angle, before)
          if (angle !== null) self.ways[at] = angle
          return
        }
        self.scratch = true
        const k = self.wounds.add(lost)
        // (the health bar's lost piece as ever; the edge as red as the scratches are many)
        const edge = Math.max(o.flashV, between(WOUNDS.edge, k))
        own.call(this, weight, null, before)
        o.flashV = edge
        if (angle !== null) self.point(o, angle, between(WOUNDS.arc, k))
      }),
      instead(CombatText.prototype, 'damage', (own) => function (this: CombatText, x, y, z, amount, element, opts) {
        const p = self.live && opts?.toPlayer && !opts.heal && !opts.crit ? ctx.player() : null
        if (!p || !isScratch(amount / p.maxHp, p.hp)) {
          // (a real blow's number stands alone: the scratches' next one waits its turn)
          if (p) self.wounds.wait()
          return own.call(this, x, y, z, amount, element, opts)
        }
        self.x = x
        self.y = y
        self.z = z
        self.wounds.tell(amount)
        self.say(this)
      }),
      instead(CombatText.prototype, 'update', (own) => function (this: CombatText, dt) {
        if (self.live) {
          self.wounds.step(dt)
          self.say(this)
        }
        own.call(this, dt)
      }),
      instead(GameFeel.prototype, 'onPlayerHurt', (own) => function (this: GameFeel, tier, right, up) {
        const quiet = self.live && self.scratch && !self.wounds.feels()
        self.scratch = false
        if (!quiet) own.call(this, tier, right, up)
      }),
    ]
  }

  mode(mode: string): void {
    this.live = mode === 'siege'
    this.scratch = false
    this.wounds.clear()
  }

  dispose(): void {
    this.live = false
    for (const off of this.offs.reverse()) off()
  }

  /** The number of the scratches so far, if it is time for one. (Two numbers of one element that come together are added up
   *  by the page, and a real blow's would say too much: so these have the hero's own, which no foe has here. It is red anyway.) */
  private say(text: CombatText): void {
    const n = this.wounds.number()
    if (n > 0) this.show.call(text, this.x, this.y, this.z, n, this.ctx.element, TO_PLAYER)
  }

  /** One arc for all that comes from one side: it stays up while they come, and stronger the more there are. */
  private point(o: Inside, angle: number, k: number): void {
    const { arcs } = o
    let at = -1
    let near: number = WOUNDS.same
    let free = 0
    for (let i = 0; i < arcs.length; i++) {
      const a = arcs[i]
      if (a.t > arcs[free].t) free = i
      if (a.t >= HURT.arc.life) continue
      const off = Math.abs(turn(this.ways[i], angle))
      if (off <= near) {
        near = off
        at = i
      }
    }
    if (at < 0) {
      at = free
      this.ways[at] = angle
      arcs[at].t = 0
    } else {
      const a = arcs[at]
      // (a real blow's arc is left alone while it is the stronger one)
      if (arcAlpha(Math.max(a.t, IN), a.k) >= k) return
      this.ways[at] += turn(this.ways[at], angle) * WOUNDS.follow
      a.t = Math.min(a.t, IN)
    }
    arcs[at].k = k
    arcs[at].el.style.transform = `translate(-50%, -50%) rotate(${this.ways[at].toFixed(1)}deg)`
  }
}

const TO_PLAYER = { toPlayer: true } as const

let wounds: SmallWounds | null = null

const plugin: FeaturePlugin = {
  id: 'siege-small-wounds',
  label: 'Real blows stand out from scratches',

  mount(ctx) {
    const mine = (wounds = new SmallWounds(ctx))
    return () => {
      mine.dispose()
      if (wounds === mine) wounds = null
    }
  },

  onModeChange(_ctx, mode) {
    wounds?.mode(mode)
  },
}

export default plugin

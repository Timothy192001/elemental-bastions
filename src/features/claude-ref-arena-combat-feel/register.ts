// The Arena's fights (1v1, 2v2 and 3v3) made crisp, weighty and easy to read: throws that fly at once, a move that is always
// shown long enough, a breath as something heavy lands, a shove that ends where it should, and nobody held for good by a
// hammered button. For everybody in the ring alike. No buttons, no pictures of its own. See README.md.
import { CombatRunner } from '../../game/combat-run.ts'
import { DUEL_ELEMENT } from '../../game/duel-pace.ts'
import type { ElementId } from '../../game/elements.ts'
import { GameFeel } from '../../game/feel.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { ReactionWords } from '../../game/reaction-words.ts'
import { heightAt } from '../../game/terrain.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Dials } from './dials.ts'
import { PAUSE, POISE, Poise, heels, isHeavy, shove } from './rules.ts'

const ID = 'claude-ref-arena-combat-feel'
/** the one mode of the Arena's three sizes */
const MODE = 'duel'
const WORD = { text: 'STEADY', colour: 0xe8eef7, up: 2.5, near: 14 } as const

/** What is used here of a fighter (`interface Fighter` in game.ts). */
export interface Body {
  id: number
  faction: ElementId
  role: string
  x: number
  z: number
  kx: number
  kz: number
  alive: boolean
  hp: number
  stunT: number
  downT: number
  hitsN: number
  lastWeight: number
  mv: { y: number; grounded: boolean }
}

/** One fighter as it stood when it was last looked at. */
class Seen {
  readonly poise = new Poise()
  /** how it slid (x, z), and its health */
  readonly slide = new Float64Array(3)
  body: Body
  hits: number

  constructor(b: Body) {
    this.body = b
    this.hits = b.hitsN
    this.slide[0] = b.kx
    this.slide[1] = b.kz
    this.slide[2] = b.hp
  }
}

export class ArenaFeel {
  readonly dials = new Dials()
  readonly count = { freed: 0, cut: 0, pauses: 0 }
  private readonly ctx: FeatureContext
  private readonly offs: (() => void)[]
  private readonly seen = new Map<number, Seen>()
  private readonly k = new Float64Array(2)
  private readonly stun = new Float64Array(1)
  private host: { units(): readonly Body[] } | null = null
  private feel: GameFeel | null = null
  private words: ReactionWords | null = null
  /** a blow of the player's went through since */
  private landed = false
  private live = false

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.offs = [
      beside(KitRunner.prototype, 'update', (self) => {
        if (this.live) this.host = (self as unknown as { host?: { units(): readonly Body[] } }).host ?? null
      }),
      // (early in a tick, before anybody moves: what has landed since the last one has not yet carried anybody away)
      beside(CombatRunner.prototype, 'update', (self, dt: number) => {
        if (!this.live) return
        try {
          this.tick(self, dt)
        } catch (e) {
          // this runs inside the game's own step and must never stop it
          console.error(`${ID} is switched off`, e)
          this.dispose()
        }
      }),
      beside(GameFeel.prototype, 'onHit', (self) => {
        this.feel = self
        this.landed = true
      }),
      beside(GameFeel.prototype, 'onPlayerHurt', (self) => void (this.feel = self)),
      beside(ReactionWords.prototype, 'update', (self) => void (this.words = self)),
    ]
  }

  private tick(runner: CombatRunner, dt: number): void {
    const { host, seen, k, stun } = this
    if (!host || !(dt > 0)) return
    const units = host.units()
    for (let i = 0; i < units.length; i++) {
      const b = units[i]
      if (!b.alive) continue
      let s = seen.get(b.id)
      if (!s || s.body !== b) seen.set(b.id, (s = new Seen(b)))
      const struck = b.hitsN !== s.hits
      s.hits = b.hitsN
      const { poise, slide } = s
      const lost = slide[2] - b.hp
      slide[2] = b.hp
      const down = b.downT >= 0
      k[0] = b.kx
      k[1] = b.kz
      const held = down || b.stunT > 0
      // (a gust or a wall shoves without a blow. Whoever is free may be fast on their own account: a charge, a lunge)
      if (struck || (held && k[0] * k[0] + k[1] * k[1] > slide[0] * slide[0] + slide[1] * slide[1])) {
        if (shove(k, slide, poise.firm > 0 ? POISE.shoved : 1)) this.count.cut++
        b.kx = k[0]
        b.kz = k[1]
        if (struck && isHeavy(b.lastWeight, lost, DUEL_ELEMENT[b.faction].health)) this.pause(b)
      } else if (held && b.mv.grounded && heels(k, dt)) {
        b.kx = k[0]
        b.kz = k[1]
      }
      slide[0] = k[0]
      slide[1] = k[1]
      stun[0] = b.stunT
      if (poise.step(dt, stun, down, struck, runner.isBroken(b.id))) this.freed(b)
      if (stun[0] !== b.stunT) b.stunT = stun[0]
    }
    this.landed = false
  }

  /** Something heavy has landed: on the player, or it was theirs. (Others trade blows without the world stopping for it.) */
  private pause(b: Body): void {
    const taken = b.role === 'player'
    if (!this.feel || (!taken && !this.landed)) return
    this.count.pauses++
    this.feel.hitStop(taken ? PAUSE.taken : PAUSE.dealt)
  }

  /** Whoever hammers on at them is told why it no longer holds them. */
  private freed(b: Body): void {
    this.count.freed++
    const p = this.ctx.player()
    if (!p) return
    const dx = b.x - p.x
    const dz = b.z - p.z
    if (dx * dx + dz * dz < WORD.near * WORD.near) this.words?.show(WORD.text, WORD.colour, b.x, heightAt(b.x, b.z) + b.mv.y + WORD.up, b.z)
  }

  /** Once a frame: is there a fight? */
  update(): void {
    const { mode, phase } = this.ctx
    this.turn(mode === MODE && (phase === 'intro' || phase === 'play'))
  }

  private turn(on: boolean): void {
    if (on === this.live) return
    this.live = on
    this.dials.turn(on)
    this.seen.clear()
    this.landed = false
    if (!on) this.host = null
  }

  dispose(): void {
    this.turn(false)
    for (const off of this.offs.reverse()) off()
    this.offs.length = 0
    this.feel = this.words = null
  }
}

let on: ArenaFeel | null = null

const plugin: FeaturePlugin & { info(): unknown } = {
  id: ID,
  label: 'Arena combat feel',
  modes: [MODE],

  mount(ctx) {
    const mine = (on = new ArenaFeel(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update() {
    on?.update()
  },

  /** (a fight that was left: the tables have their own numbers again before anything else reads them) */
  onModeChange() {
    on?.update()
  },

  /** For checks. */
  info: () => on && { ...on.count, dials: on.dials.on ? on.dials.size : 0 },
}

export default plugin

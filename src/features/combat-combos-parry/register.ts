// Three-blow chains, counters after a parry, and what is seen and felt of them, in one-on-one matches and in sieges. It
// listens to the buttons there are; it adds none, and nothing to the page. See README.md.
import * as THREE from 'three'
import { COMBOS } from '../../game/combo.ts'
import type { ElementId } from '../../game/elements.ts'
import { GameFeel } from '../../game/feel.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { Input } from '../../game/input.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { StrikeVisuals, type StrikeBlow } from '../../game/strike-visuals.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ChainDirector, beatOf, type Striker } from './chain.ts'
import { BEATS, COUNTERED, EL_ID, KIND, LOOKS, showBlow, showDeflect } from './looks.ts'
import { POOL, StrokeMesh, type Tier } from './strokes.ts'

/** The Duel (and the Arena's team fights, which run in it), the Trials, and every siege fought in a match. */
export const MODES: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2', 'siege', 'assault'])
/** seconds between two looks at the picture's quality */
const ASK = 1
/** the finisher's and a counter's limb leaves this behind: seconds, metres wide */
const AFTERGLOW = { life: 0.26, width: 0.075, least: 0.02, most: 0.9 } as const

/** The player's fighter as the move kit is handed it: the game's own object. */
type Body = Striker & { readonly x: number; readonly z: number; readonly yaw: number; readonly mv: { readonly y: number } }

export class CombosParry {
  readonly chain = new ChainDirector()
  readonly strokes: StrokeMesh
  private readonly ctx: FeatureContext
  private readonly offs: (() => void)[] = []
  private readonly tip = new THREE.Vector3()
  private on = false
  private broken = false
  private me: Body | null = null
  private heavy = false
  /** in this tick a blow of the player's met a fighter / the world was held so long */
  private met = false
  private held = 0
  /** when the limb was last told of (frames) */
  private told = 9
  private wait = 0
  private calm = false

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    // (in the field from here on, so that its one program is compiled behind the loading screen)
    this.strokes = new StrokeMesh(ctx.scene)
    const read = (): void => void (this.calm = getSettings().reduceMotion)
    read()
    this.offs.push(onSettingsChange(read))
    this.wrap()
  }

  /** No hook hands out the player's chain, so it is met where the game passes it by. Each wrapper calls the game's own
   *  and is put back on leaving, unless somebody has wrapped it again after us (then ours only passes on). */
  private wrap(): void {
    const self = this
    const put = <T extends object, K extends keyof T>(on: T, name: K, make: (own: T[K]) => T[K]): void => {
      const own = on[name]
      const mine = (on[name] = make(own))
      this.offs.push(() => void (on[name] === mine && (on[name] = own)))
    }
    // the buttons of the coming tick
    put(Input.prototype, 'sample', (own) => function (this: Input): void {
      own.call(this)
      self.heavy = this.heavy
    })
    // once a tick, before anybody moves or strikes, with the tick's own length
    put(KitRunner.prototype, 'update', (own) => function (this: KitRunner, dt: number): void {
      own.call(this, dt)
      if (self.on && !self.broken) self.tick(this, dt)
    })
    // how long the world is to be held, and that somebody was struck: both come before `blow`
    put(GameFeel.prototype, 'hitStop', (own) => function (this: GameFeel, s: number): void {
      own.call(this, s)
      self.held = s
      self.feel = this
    })
    put(GameFeel.prototype, 'onHit', (own) => function (this: GameFeel, tier, right, up, k): void {
      own.call(this, tier, right, up, k)
      self.met = true
      self.feel = this
    })
    put(StrikeVisuals.prototype, 'blow', (own) => function (this: StrikeVisuals, o, near): void {
      own.call(this, o, near)
      if (o.mine && self.on && !self.broken) self.blow(o)
    })
    put(StrikeVisuals.prototype, 'trail', (own) => function (this: StrikeVisuals, id, el, kick, base, tip): void {
      own.call(this, id, el, kick, base, tip)
      if (self.on && !self.broken && id === self.me?.id) self.limb(el, tip)
    })
  }

  private feel: GameFeel | null = null

  /** These run inside the game's tick: what goes wrong here must not stop it. */
  private fail(e: unknown): void {
    this.broken = true
    this.strokes.clear()
    console.error('combat-combos-parry is switched off', e)
  }

  private tick(kit: KitRunner, dt: number): void {
    try {
      this.met = false
      this.held = 0
      const me = this.player(kit)
      if (!me) return
      this.chain.before(me, this.heavy, dt)
      if (!this.chain.parried) return
      const el = this.chain.element ?? me.faction
      showDeflect(this.strokes, el, me.x + Math.sin(me.yaw) * 0.7, heightAt(me.x, me.z) + me.mv.y + 1.3, me.z + Math.cos(me.yaw) * 0.7, me.yaw, this.share, this.calm)
    } catch (e) {
      this.fail(e)
    }
  }

  private player(kit: KitRunner): Body | null {
    // (the kit keeps its host to itself)
    const all = (kit as unknown as { host: { units(): readonly unknown[] } }).host.units() as readonly Body[]
    const at = this.me ? all.indexOf(this.me) : -1
    if (at >= 0) return this.me
    this.me = null
    for (const f of all) if (f.role === 'player') this.me = f
    return this.me
  }

  /** A blow of the player's is where it lands. */
  private blow(o: StrikeBlow): void {
    try {
      const { chain, me } = this
      // (the flash of a move that is no blow of the chain comes this way too, as a finisher that met nobody)
      const own = !!me && me.combo.step === o.step
      const landed = this.met || (own && this.held === COMBOS[o.el][o.step].stop)
      if (!own && !landed) return
      chain.element = o.el
      const beat = beatOf(o.step)
      const counter = own && chain.countering
      showBlow(this.strokes, o.el, beat, counter, landed, o.x, o.y, o.z, o.ground, o.yaw, this.share, this.calm)
      const hold = Math.max(BEATS[beat].hold, counter ? COUNTERED.hold : 0)
      if (own && landed && hold) this.feel?.hitStop(hold)
    } catch (e) {
      this.fail(e)
    }
  }

  /** The striking fist or foot, once a frame while it is on its way: the finisher's and a counter's glow after it. */
  private limb(el: ElementId, at: THREE.Vector3): void {
    const c = this.me!.combo
    if (this.chain.countering || beatOf(c.step) === 3) {
      const dx = at.x - this.tip.x
      const dy = at.y - this.tip.y
      const dz = at.z - this.tip.z
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (this.told < 3 && d < AFTERGLOW.least) return void (this.told = 0)
      if (this.told < 3 && d < AFTERGLOW.most) {
        const w = AFTERGLOW.width * (LOOKS[el].width / 0.03) ** 0.5
        this.strokes.put(KIND.trail, el, this.tip.x, this.tip.y, this.tip.z, dx * 1.06, dy * 1.06, dz * 1.06, this.calm ? AFTERGLOW.life / 2 : AFTERGLOW.life, w, 0, 0, 0, 0)
      }
      this.told = 0
    }
    this.tip.copy(at)
  }

  /** fewer while frames run late, with a smaller Particles setting and with Reduce motion */
  private get share(): number {
    return LOAD_SHED.share * (this.calm ? 0.5 : 1)
  }

  update(dt: number): void {
    const { ctx } = this
    const on = !this.broken && MODES.has(ctx.mode) && ctx.phase === 'play'
    if (on !== this.on) this.turn(on)
    this.told++
    if (!ctx.paused) this.strokes.update(dt)
    if (!on || (this.wait -= dt) > 0) return
    this.wait = ASK
    const { tier } = ctx.hook<{ tier: string }>('perfInfo')
    this.strokes.setTier(tier in POOL ? (tier as Tier) : 'medium')
  }

  /** A match begins or is over. (What flies when it ends flies on.) */
  turn(on: boolean): void {
    this.on = on
    this.me = null
    this.wait = 0
    this.chain.reset()
  }

  dispose(): void {
    this.on = false
    for (const off of this.offs.splice(0)) off()
    this.strokes.dispose()
  }

  /** For checks. */
  info() {
    const c = this.me?.combo
    return { on: this.on, broken: this.broken, step: c?.step ?? -1, beat: c && c.step >= 0 ? beatOf(c.step) : 0, open: this.chain.open, countering: this.chain.countering, strokes: this.strokes.made, showing: this.strokes.mesh.visible, elements: Object.keys(EL_ID).length, ...this.chain.made }
  }
}

let now: CombosParry | null = null

const plugin: FeaturePlugin & { readonly now: CombosParry | null } = {
  id: 'combat-combos-parry',
  label: 'Three-blow chains and counters',

  mount(ctx) {
    const mine = (now = new CombosParry(ctx))
    return () => {
      mine.dispose()
      if (now === mine) now = null
    }
  },

  update(_ctx, dt) {
    now?.update(dt)
  },

  onModeChange() {
    now?.strokes.clear()
    now?.turn(false)
  },

  get now() {
    return now
  },
}

export default plugin

// Blow contact: where a blow lands, dust is beaten out of the cloth and a few thin, short slivers of the striker's element fly
// on the way it went, instead of nine fat glowing bars in an even ring. Every match. Looks only: nothing on the page, no light,
// and no damage, hold, shake or sound is touched. README.md.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { GameFeel } from '../../game/feel.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { FxBus } from '../../game/fx.ts'
import { KICK } from '../../game/hit-feel.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import { wayOf } from '../combat-impact-polish/rules.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ContactMesh } from './mesh.ts'
import { ContactPool } from './pool.ts'
import { CONTACT, LOOK, lookOf, weightOf, type Weight } from './rules.ts'

interface SiegeNow { o: { player: 'attacker' | 'defender'; attacker: FactionId; defender: FactionId } }

export class Contact {
  readonly pool = new ContactPool()
  readonly drawn: ContactMesh
  calm = false
  broken = false
  /** the game's own particles: they go by the match's clock (held in a hit-stop, still in a pause), and so do these */
  private bus: FxBus | null = null
  /** a blow on the player whose way is not known yet: the game tells it in the same tick, by how it knocks the picture */
  private readonly due = { on: false, weight: 'full' as Weight, look: 0, x: 0, y: 0, z: 0 }
  private readonly way = { x: 0, z: 0 }
  private readonly ctx: FeatureContext

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.drawn = new ContactMesh(ctx.scene, this.pool)
  }

  /** The colour of whoever the player fights in a base siege: its soldiers are no fighters, and the game gives the player's own. */
  private besieger(): number | null {
    const o = this.ctx.hook<SiegeNow | null>('siegeMatch')?.o
    return o ? LOOK[toElement(o.player === 'defender' ? o.attacker : o.defender)] : null
  }

  /** In place of `FxBus.hit`. */
  hit(bus: FxBus, x: number, y: number, z: number, color: number): void {
    this.bus = bus
    this.flush(0, 0)
    const { ctx, due } = this
    const eye = ctx.camera.position
    if ((eye.x - x) ** 2 + (eye.z - z) ** 2 > CONTACT.far ** 2) return
    const flat = y - heightAt(x, z) < CONTACT.low
    const p = ctx.player()
    const dx = p ? x - p.x : 0
    const dz = p ? z - p.z : 0
    const d = p ? Math.sqrt(dx * dx + dz * dz) : Infinity
    const struck = d < CONTACT.self && !flat
    let look = lookOf(color)
    const weight = weightOf(ctx.mode, struck)
    if (struck) {
      if (ctx.mode === 'siege') look = this.besieger() ?? look
      Object.assign(due, { on: true, weight, look, x, y, z })
      return
    }
    const near = !flat && d < CONTACT.reach
    const ux = near ? dx / d : 0
    const uz = near ? dz / d : 0
    this.pool.burst(weight, look, x - ux * CONTACT.skin, y, z - uz * CONTACT.skin, ux, uz, flat, LOAD_SHED.share, this.calm)
    this.drawn.draw(true)
  }

  /** The picture was knocked: that is the way the blow on the player went. */
  knocked(right: number, up: number): void {
    if (!this.due.on) return
    const e = this.ctx.camera.matrixWorld.elements
    wayOf(Math.atan2(-e[8], -e[10]), right, up, KICK.dip, this.way)
    this.flush(this.way.x, this.way.z)
  }

  private flush(ux: number, uz: number): void {
    const { due } = this
    if (!due.on) return
    due.on = false
    this.pool.burst(due.weight, due.look, due.x - ux * CONTACT.skin, due.y, due.z - uz * CONTACT.skin, ux, uz, false, LOAD_SHED.share, this.calm)
    this.drawn.draw(true)
  }

  /** With the game's own particles, tick by tick. Nothing is made here. */
  step(bus: FxBus, dt: number): void {
    if (bus !== this.bus || dt <= 0) return
    if (this.due.on) this.flush(0, 0)
    if (!this.pool.live) return
    this.pool.step(Math.min(dt, 0.05))
    this.drawn.draw(false)
  }

  /** The game's own hits are back, for good. */
  stop(e: unknown): void {
    this.broken = true
    this.drawn.mesh.visible = false
    console.warn('blow-contact: blows look as they did.', e)
  }
}

let on: Contact | null = null

const plugin: FeaturePlugin & { readonly now: Contact | null } = {
  id: 'blow-contact',
  label: 'Blow contact',

  mount(ctx) {
    const c = (on = new Contact(ctx))
    c.calm = getSettings().reduceMotion
    const offs = [
      onSettingsChange((s) => void (c.calm = s.reduceMotion)),
      around(FxBus.prototype, 'hit', (own, live) => function (this: FxBus, x: number, y: number, z: number, color: number) {
        if (live() && !c.broken) {
          try {
            c.hit(this, x, y, z, color)
            return
          } catch (e) {
            c.stop(e)
          }
        }
        own.call(this, x, y, z, color)
      }),
      around(FxBus.prototype, 'update', (own, live) => function (this: FxBus, dt: number) {
        own.call(this, dt)
        if (live() && !c.broken) c.step(this, dt)
      }),
      around(GameFeel.prototype, 'kick', (own, live) => function (this: GameFeel, right: number, up: number, m: number) {
        own.call(this, right, up, m)
        if (live() && !c.broken) c.knocked(right, up)
      }),
    ]
    return () => {
      for (const off of offs.reverse()) off()
      c.drawn.dispose()
      if (on === c) on = null
    }
  },

  /** For checks. */
  get now() {
    return on
  },
}

export default plugin

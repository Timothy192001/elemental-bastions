// A fighter who cannot be hit for a moment (back on the field, just out of a stun, a dodge out of a broken guard) used to be
// switched off and on, all of them, eight times a second. Now they stay, with a soft light on their edges that goes out as the
// moment ends. Looks only: who can be hit, and for how long, is the game's. README.md.
import type { Object3D, Vector4 } from 'three'
import { ContactShadows } from '../../game/contact-shadow.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { FeaturePlugin } from '../types.ts'
import { LIGHT, Safe } from './rules.ts'

/** What is read of a fighter (`interface Fighter` in game.ts). Whoever stands in for a soldier of the horde has no figure. */
export interface Body {
  readonly alive: boolean
  /** seconds in which nothing hits them */
  readonly guard: number
  readonly figure?: { readonly root: Object3D; readonly anim?: { readonly root: Object3D } | null }
}
interface Host { units(): readonly Body[] }

/** Stands in the place of a figure's `visible`, which the game writes once a picture: after it has set the body's edge light,
 *  before it lays the shadows under the boots. */
class Kept {
  body: Body
  private shown: boolean
  private readonly safe = new Safe()

  constructor(root: Object3D, body: Body, now: { live: boolean; lit: boolean }) {
    this.body = body
    this.shown = root.visible || (body.guard > 0 && body.alive)
    Object.defineProperty(root, 'visible', {
      configurable: true,
      enumerable: true,
      get: () => this.shown,
      set: (on: boolean) => {
        if (now.live) this.write(on, now.lit)
        // (the feature is off: a plain field again)
        else Object.defineProperty(root, 'visible', { configurable: true, enumerable: true, writable: true, value: on })
      },
    })
  }

  private write(on: boolean, lit: boolean): void {
    const { body } = this
    const left = body.alive ? body.guard : 0
    this.shown = on || left > 0
    const k = this.safe.step(left)
    if (k <= 0 || !lit) return
    const rim = (body.figure?.anim?.root.userData.rimU as { value: Vector4 } | undefined)?.value
    // (the white flash of a blow is stronger, and stays)
    if (rim && k * LIGHT.most > rim.w) rim.set(LIGHT.colour[0], LIGHT.colour[1], LIGHT.colour[2], k * LIGHT.most)
  }
}

const plugin: FeaturePlugin = {
  id: 'untouchable-light',
  label: 'Light on who cannot be hit',
  mount(ctx) {
    const now = { live: true, lit: false }
    const kept = new WeakMap<Object3D, Kept>()
    let host: Host | null = null
    const hear = (self: KitRunner): void => void (host = (self as unknown as { host?: Host }).host ?? null)
    const undo = [
      // (a match begins with one, and every tick of it has the other)
      beside(KitRunner.prototype, 'clear', hear),
      beside(KitRunner.prototype, 'update', hear),
      // once a picture, before the game goes through its fighters
      beside(ContactShadows.prototype, 'begin', () => {
        if (!now.live || !host) return
        try {
          now.lit = ctx.phase === 'play'
          const all = host.units()
          for (let i = 0; i < all.length; i++) {
            const body = all[i]
            const root = body.figure?.root
            if (!root) continue
            const k = kept.get(root)
            if (k) k.body = body
            else kept.set(root, new Kept(root, body, now))
          }
        } catch (e) {
          // (this runs inside the game's own picture and must never stop it)
          now.live = false
          console.error('untouchable-light is switched off', e)
        }
      }),
    ]
    return () => {
      now.live = false
      host = null
      for (const off of undo.reverse()) off()
    }
  },
}

export default plugin

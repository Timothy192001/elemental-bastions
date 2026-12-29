// A beaten fighter lies on the ground in their own colours (README.md). Looks only, nothing on the page.
import { ContactShadows } from '../../game/contact-shadow.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { FeaturePlugin } from '../types.ts'
import { Slack, wearOff, type Glare } from './rest.ts'

/** What is read of a fighter (`interface Fighter` in game.ts). Whoever stands in for a soldier of the horde has no figure. */
export interface Fallen extends Glare {
  readonly alive: boolean
  /** seconds since they fell */
  readonly deadT: number
  readonly figure?: object
}
interface Host { units(): readonly Fallen[] }

const plugin: FeaturePlugin = {
  id: 'fallen-fighter-rest',
  label: 'A beaten fighter comes to rest',
  mount() {
    let live = true
    let host: Host | null = null
    let fallen = 0
    /** how long each fighter had been down when last looked at */
    const seen = new WeakMap<Fallen, { t: number }>()
    const slack = new WeakMap<MotionBody, Slack>()
    const proto = MotionBody.prototype
    const { update, write } = proto
    /** the body being posed: its first write is the pose fresh from the graph */
    let body: MotionBody | null = null

    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      body = live ? this : null
      try {
        update.call(this, dt, input, place)
      } finally {
        body = null
      }
    }
    const posed: MotionBody['write'] = function (this: MotionBody, pose, loose) {
      if (body === this && pose === this.graph.pose) {
        body = null
        const { graph } = this
        if (graph.state !== 'die') slack.delete(this)
        else if (graph.shown.clip) {
          let s = slack.get(this)
          if (!s) slack.set(this, (s = new Slack(fallen++ % 2 ? -1 : 1)))
          s.apply(pose, this.rest, graph.shown.t / graph.shown.clip.clip.duration)
        }
      }
      write.call(this, pose, loose)
    }
    proto.update = moved
    proto.write = posed

    const hear = (self: KitRunner): void => void (host = (self as unknown as { host?: Host }).host ?? null)
    const undo = [
      // (a match begins with one, and every tick of it has the other)
      beside(KitRunner.prototype, 'clear', hear),
      beside(KitRunner.prototype, 'update', hear),
      // Once a picture, before the game goes through its fighters, also after the last blow of a match. How long somebody is
      // down is the one clock the game keeps for them, so theirs go by that.
      beside(ContactShadows.prototype, 'begin', () => {
        if (!live || !host) return
        const all = host.units()
        for (let i = 0; i < all.length; i++) {
          const f = all[i]
          if (f.alive || !f.figure) continue
          let was = seen.get(f)
          if (!was) seen.set(f, (was = { t: 0 }))
          // (down once more: from the beginning)
          if (f.deadT < was.t) was.t = 0
          if (f.deadT > was.t) wearOff(f, f.deadT - was.t)
          was.t = f.deadT
        }
      }),
    ]
    return () => {
      live = false
      host = null
      if (proto.update === moved) proto.update = update
      if (proto.write === posed) proto.write = write
      for (const off of undo.reverse()) off()
    }
  },
}

export default plugin

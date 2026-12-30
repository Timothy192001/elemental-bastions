// An opponent who keeps their distance steps along evenly, instead of twitching. The rules move them in nudges there: a few
// centimetres at a run, then nothing, up to twenty times a second. Looks only: where they stand by the rules is untouched,
// and so is your own fighter. No button, nothing on the page. README.md.
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { STEADY, forget, makeSteady, steady, type Steady } from './rules.ts'

/** m: whoever stands nearer to the player's middle may be the player (as in `foe-sprint`) */
const MINE = 0.3
const ASK = 0.25

interface Body {
  readonly at: Steady
  /** 1 = somebody else's, -1 = the player's, 0 = no telling yet */
  whose: -1 | 0 | 1
  /** seconds until that may be asked again */
  ask: number
  /** the drawn body, from where its figure stands (in the figure's own space) */
  x: number
  z: number
}

const plugin: FeaturePlugin = {
  id: 'foe-steady-feet',
  label: "Other fighters' steady feet",
  mount(ctx) {
    let live = true
    const ofDrive = new WeakMap<MotionDrive, Body>()
    const ofBody = new WeakMap<MotionBody, Body>()
    /** the figure's matrix, moved to where the body is drawn */
    const moved = new Float64Array(16)
    const offs = [
      swap(MotionDrive.prototype, 'follow', (own) => function (this: MotionDrive, m, dt) {
        if (!live || !(dt > 0)) return own.call(this, m, dt)
        let b = ofDrive.get(this)
        if (!b) {
          b = { at: makeSteady(), whose: 0, ask: 0, x: 0, z: 0 }
          ofDrive.set(this, b)
          ofBody.set(this.body, b)
        }
        const d = b.at
        // (asked anew each time they leave their place, and now and then until there is an answer: a body may have gone to
        // another fighter)
        const stood = d.v < STEADY.rest
        b.ask -= dt
        if (b.whose === 0 ? b.ask <= 0 : stood && (m[12] !== d.x || m[14] !== d.z)) {
          b.whose = whose(ctx, m)
          b.ask = ASK
        }
        steady(d, m[12], m[14], dt, b.whose > 0 && onFoot(this.body.graph.state))
        if (d.ox === 0 && d.oz === 0 && !d.even) {
          b.x = b.z = 0
          return own.call(this, m, dt)
        }
        for (let i = 0; i < 16; i++) moved[i] = m[i]
        moved[12] += d.ox
        moved[14] += d.oz
        own.call(this, moved, dt)
        b.x = (m[0] * d.ox + m[2] * d.oz) / (m[0] * m[0] + m[1] * m[1] + m[2] * m[2])
        b.z = (m[8] * d.ox + m[10] * d.oz) / (m[8] * m[8] + m[9] * m[9] + m[10] * m[10])
        if (!d.even) return
        // what the legs are told: an even walk, or to stand
        const { place } = this
        const v = Math.sqrt(d.vx * d.vx + d.vz * d.vz)
        const go = d.steps && v > 0 ? 1 / v : 0
        const pace = Math.max(STEADY.walk, v) * go
        place.wishX = d.vx * go * STEADY.wish
        place.wishZ = d.vz * go * STEADY.wish
        place.vx = d.vx * pace
        place.vz = d.vz * pace
      }),
      swap(MotionDrive.prototype, 'reset', (own) => function (this: MotionDrive) {
        const b = ofDrive.get(this)
        if (b) {
          forget(b.at)
          b.whose = 0
          b.ask = 0
          b.x = b.z = 0
        }
        own.call(this)
      }),
      swap(MotionBody.prototype, 'update', (own) => function (this: MotionBody, dt, input, place) {
        own.call(this, dt, input, place)
        const b = live ? ofBody.get(this) : undefined
        if (!b || (b.x === 0 && b.z === 0)) return
        this.root.position.x += b.x
        this.root.position.z += b.z
      }),
    ]
    return () => {
      live = false
      for (const off of offs.reverse()) off()
    }
  },
}

/** Nothing but their own legs carries them. */
const onFoot = (state: string): boolean => state === 'idle' || state === 'loco' || state === 'start' || state === 'stop'

function whose(ctx: FeatureContext, m: ArrayLike<number>): -1 | 0 | 1 {
  const { mode } = ctx
  if (mode === 'menu' || mode === 'visit' || mode === 'base' || mode === 'city') return 0
  const at = ctx.player()
  if (!at) return 0
  return Math.abs(m[12] - at.x) > MINE || Math.abs(m[14] - at.z) > MINE ? 1 : -1
}

export default plugin

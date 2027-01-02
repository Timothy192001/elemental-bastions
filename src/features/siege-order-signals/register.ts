// Arm signals: in a base siege (Attack and Defend at the War Gate) the hero shows the army every order the player gives: an
// arm thrown at the wall, a hand held out down a road, a raised fist, a hand circling overhead. Looks only, no buttons, nothing
// on the page; whatever else the body has to do, a sprint first of all, takes the arm back. README.md.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { clamp, wrap } from '../../game/motion-math.ts'
import { getSettings } from '../../game/settings.ts'
import { HeroHands } from '../hero-hand-detail/hands.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { laySignal } from './lay.ts'
import { Ears, type Call } from './orders.ts'
import { SIGNAL, Signal, armFor, armFree, makeReach, reachAt } from './rules.ts'

/** How near to the hero's place their body stands (m). */
const NEAR = 0.6

export function createOrderSignals(): FeaturePlugin & { readonly signal: Signal; ask(call: Call): void } {
  const signal = new Signal()
  const reach = makeReach()
  let ears: Ears | null = null
  /** the hero's body, found when an order is given */
  let mine: MotionDrive | null = null
  let call: Call | null = null
  let side: 0 | 1 = 1
  let bearing = 0
  const me = { x: 0, z: 0, there: false }
  let broken = false

  const forget = (): void => {
    signal.stop()
    mine = call = null
    ears?.forget()
  }
  const ask = (c: Call): void => {
    call = c
    mine = null
    signal.begin(c.sign)
  }

  const lay = (drive: MotionDrive, dt: number, s: CaptainState): void => {
    if (!call || !signal.id || (mine && mine !== drive)) return
    const m = drive.body.root.parent?.matrixWorld.elements
    if (!m) return
    const { graph, rest } = drive.body
    if (!mine) {
      const dx = m[12] - me.x
      const dz = m[14] - me.z
      if (!me.there || dx * dx + dz * dz > NEAR * NEAR) return
      mine = drive
    }
    const { vx, vz } = drive.place
    const free = s.alive && s.grounded && !s.flying && !s.dodging && !s.blocking && !s.charging && !s.stunned && s.downT < 0 && armFree(graph.state)
    if (signal.t === 0) {
      // which arm, once: the hero may turn on while it is up
      bearing = call.aimed ? wrap(Math.atan2(call.x - m[12], call.z - m[14]) - Math.atan2(m[8], m[10])) : 0
      side = armFor(bearing)
    } else if (call.aimed) {
      bearing = wrap(Math.atan2(call.x - m[12], call.z - m[14]) - Math.atan2(m[8], m[10]))
    }
    // (an arm does not go through the back, nor far across the chest)
    const out = side === 0 ? 1 : -1
    const at = clamp(bearing * out, -0.5, SIGNAL.round) * out
    signal.step(dt, free, Math.sqrt(vx * vx + vz * vz))
    const { id, shown } = signal
    if (!id || shown <= 0.001) return
    reachAt(reach, id, signal.t, side, at, getSettings().reduceMotion)
    laySignal(graph.pose, rest, shown, side, reach, at)
    drive.body.write(graph.pose, graph.loose)
  }

  return {
    id: 'siege-order-signals',
    label: 'Arm signals with the orders of a siege',
    modes: ['siege'],
    signal,
    ask,

    mount(ctx: FeatureContext) {
      let on = true
      if (typeof document !== 'undefined') ears = new Ears(document, () => ctx.hook<SiegeMatch | null>('siegeMatch'))
      const posed = MotionDrive.prototype.update
      const signalled = (MotionDrive.prototype.update = function (this: MotionDrive, dt: number, s: CaptainState): void {
        posed.call(this, dt, s)
        if (!on || broken || !call || !(dt > 0) || ctx.mode !== 'siege') return
        try {
          lay(this, dt, s)
        } catch (e) {
          broken = true
          console.error('siege-order-signals is switched off', e)
        }
      })
      // the raised hand of a hold is a fist: the hero's fingers have an owner, who shuts them as for a block
      const fingers = HeroHands.prototype.update
      const shut = (HeroHands.prototype.update = function (this: HeroHands, dt: number, s: CaptainState): void {
        const was = s.blocking
        if (on && signal.id === 'hold' && signal.shown > 0.2 && mine?.body.root === this.root) s.blocking = true
        try {
          fingers.call(this, dt, s)
        } finally {
          s.blocking = was
        }
      })
      return () => {
        on = false
        if (HeroHands.prototype.update === shut) HeroHands.prototype.update = fingers
        forget()
        ears?.dispose()
        ears = null
        if (MotionDrive.prototype.update === signalled) MotionDrive.prototype.update = posed
      }
    },

    update(ctx, dt) {
      if (ctx.mode !== 'siege' || ctx.phase !== 'play') {
        if (call || ears?.call) forget()
        return
      }
      if (ears) {
        ears.step(dt)
        if (ears.call) {
          ask(ears.call)
          ears.call = null
        }
      }
      if (!call) return
      if (!signal.id) {
        call = mine = null
        return
      }
      const p = ctx.player()
      me.there = !!p
      if (p) {
        me.x = p.x
        me.z = p.z
      }
    },

    onModeChange: forget,
  }
}

export default createOrderSignals()

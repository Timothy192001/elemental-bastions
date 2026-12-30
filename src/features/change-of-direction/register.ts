// A fighter who changes direction with their eyes on a foe steps into the new stride instead of being in it from one frame
// to the next. Looks only, no button, nothing on the page. README.md.
import { MotionBody } from '../../game/motion-body.ts'
import { GAIT, LEG_BONES } from '../../game/motion-legs.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeaturePlugin } from '../types.ts'
import { Shown, ease, type Mix, type Warp } from './rules.ts'

/** The stride of the motion graph, as far as this looks into it (the test fails if any of it is renamed). */
interface Stride extends Mix {
  readonly moving: boolean
  /** the hero of the walkable base, who turns to where they go: not this feature's */
  readonly calm: boolean
  readonly want: Warp & { kind: number }
  weigh(vx: number, vz: number, sprint: number, rest?: boolean): void
  gaitClock(h: number, input: unknown): void
  footing(h: number, input: unknown): void
}
type Layer = NonNullable<typeof MotionBody.strideLayer>
/** thigh, calf and foot lie one after the other */
const LEG = 3
const was = [new Float64Array(LEG * 4), new Float64Array(LEG * 4)]

export function createChangeOfDirection(): FeaturePlugin {
  return {
    id: 'change-of-direction',
    label: 'Feet that step into a new direction',

    mount() {
      const shown = new WeakMap<object, Shown>()
      const offs: (() => void)[] = []
      let on = true
      /** seconds of the tick whose stride is being weighed; 0: the graph only looks for a foot to come in on */
      let step = 0
      const into = (stride: Stride): void => {
        offs.push(
          swap(stride, 'gaitClock', (own) => function (this: Stride, h, input) {
            step = h
            try {
              own.call(this, h, input)
            } finally {
              step = 0
            }
          }),
          swap(stride, 'weigh', (own) => function (this: Stride, vx, vz, sprint, rest) {
            own.call(this, vx, vz, sprint, rest)
            if (!on) return
            let s = shown.get(this)
            if (!s) shown.set(this, (s = new Shown()))
            if (step && this.moving && !this.calm) s.hold(this, step)
            else s.forget()
          }),
          swap(stride, 'footing', (own) => function (this: Stride, h, input) {
            own.call(this, h, input)
            const { want } = this
            if (on && !this.calm && want.kind === GAIT) shown.get(this)?.stretch(want, h)
          }),
        )
      }
      // What is laid over a straight run asks how fast the body goes ahead, not whether its legs do so yet: it is let in as
      // they come round.
      let layer: Layer | undefined
      let due = 1
      const eased: Layer = (body, input, path) => {
        const { rot } = body.graph.pose
        for (let i = 0; i < 2; i++) for (let k = 0; k < LEG * 4; k++) was[i][k] = rot[LEG_BONES[i].thigh * 4 + k]
        layer!(body, input, path)
        for (let i = 0; i < 2; i++) ease(rot, was[i], LEG_BONES[i].thigh, LEG, due)
      }
      const off = swap(MotionBody.prototype, 'update', (own) => function (this: MotionBody, dt, input, place) {
        if (!on) return own.call(this, dt, input, place)
        // (the graph's class is its module's own: the first body that moves shows it)
        if (!offs.length) into(Object.getPrototypeOf(this.graph) as Stride)
        due = shown.get(this.graph)?.due ?? 1
        layer = due < 1 ? MotionBody.strideLayer : undefined
        if (!layer) return own.call(this, dt, input, place)
        MotionBody.strideLayer = eased
        try {
          own.call(this, dt, input, place)
        } finally {
          MotionBody.strideLayer = layer
        }
      })
      return () => {
        on = false
        off()
        for (const undo of offs.splice(0).reverse()) undo()
      }
    },
  }
}

export default createChangeOfDirection()

import type { Captain } from '../../game/captain.ts'
import { breathAt } from '../../game/motion-follow.ts'
import { GRAPH } from '../../game/motion-graph.ts'
import { ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'

type Actor = Parameters<MoveRunner['drive']>[0] & { figure?: { anim?: Captain | null } }

// The pose input is shared. Match the chest clock to its current wearer,
// including after a new round or a change of outfit.
function fatigue(runner: MoveRunner, graph: object): number {
  const sides = runner['sides']
  for (let i = 0; i < sides.length; i++) {
    const side = sides[i]
    if ((side.actor as Actor).figure?.anim?.animator.motion?.body.graph !== graph) continue
    const s = side.f.state
    if (s.id || s.guard >= 0 || s.frozen > 0 || s.open > 0 || s.stamina >= 40) return 0
    return 1 - ramp(s.stamina, 8, 40)
  }
  return 0
}

const plugin: FeaturePlugin = {
  id: 'combat-stamina-expression',
  label: 'Catch breath between attacks at low stamina',
  mount(ctx) {
    let live = true
    let runner: MoveRunner | null = null
    const drive = MoveRunner.prototype.drive
    const watch = MoveRunner.prototype.drive = function (this: MoveRunner, actor, stick, active, dt) {
      if (live) runner = active ? this : null
      return drive.call(this, actor, stick, active, dt)
    }

    const step = Performance.prototype.step
    const breathe = Performance.prototype.step = function (this: Performance, dt, s, mood, w, casting, graph, quiet, fine) {
      const previous = this.open
      step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      if (!runner || !(dt > 0) || quiet || mood !== 'focus' || casting || graph?.breathT === undefined
        || !s.alive || !s.grounded || s.blocking || s.charging || s.cast || s.comboStep >= 0
        || s.stunned || s.staggered || s.downT >= 0 || ctx.phase !== 'play') return

      const depth = fatigue(runner, graph) * (1 - ramp(s.speed ?? 0, 1.6, 3.4))
      if (!(depth > 0)) return
      // Soften the clench as the chest falls. Ease into the opening and
      // let the normal jaw release handle recovery and interruptions.
      const exhale = 0.5 - 0.5 * breathAt(graph.breathT / GRAPH.breath.time)
      const target = depth * (0.12 + 0.25 * exhale)
      const opening = target - Math.max(0, target - previous) * Math.exp(-dt / 0.09)
      this.open = Math.max(this.open, opening)
      this.weights.press *= 1 - 2.4 * opening
      this.weights.jaw *= 1 - 1.9 * opening
      this.weights.inner += 0.35 * opening
    }
    return () => {
      live = false
      runner = null
      if (Performance.prototype.step === breathe) Performance.prototype.step = step
      if (MoveRunner.prototype.drive === watch) MoveRunner.prototype.drive = drive
    }
  },
}

export default plugin

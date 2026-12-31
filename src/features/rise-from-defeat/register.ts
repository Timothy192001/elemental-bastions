// Whoever has lost gets up onto one knee, breathes hard and lifts their head, while the camera comes round to their face:
// with open eyes, and a mouth that breathes with the chest. Looks only. See README.md.
import { swap } from '../arena-combat-balance/listen.ts'
import { Performance as Face } from '../astra-dynamic-facial-expressions/performance.ts'
import { Act } from '../hero-victory-emotes/act.ts'
import type { Performance as Figure } from '../hero-victory-emotes/pose.ts'
import type { FeaturePlugin } from '../types.ts'
import { haste, lookUp } from './rules.ts'

const plugin: FeaturePlugin = {
  id: 'rise-from-defeat',
  label: 'A beaten fighter looks up',
  mount() {
    let live = true
    /** the figure a beaten body gets up in, by the body's motion graph: that is what its face is told of it */
    const rising = new WeakMap<object, Figure>()
    const lay = swap(Act.prototype, 'lay', (own) => function (this: Act, dt, s) {
      const was = this.show?.t ?? 0
      const held = own.call(this, dt, s)
      const { show } = this
      if (!live || !show || this.win) return held
      rising.set(this['body'].graph, show)
      // (its breath has a clock of its own and is not hurried; the raid's hero sinks from the feet, and its card waits)
      if (this.kind === 'rise') show.t += (show.t - was) * haste(show.t, show.figure.seconds)
      return held
    })
    const step = swap(Face.prototype, 'step', (own) => function (this: Face, dt, s, mood, w, casting, graph, quiet, fine) {
      own.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      if (!live || !graph || !(dt > 0)) return
      // (the next round: another fall has its eyes shut again)
      if (s.alive) return void rising.delete(graph)
      const figure = rising.get(graph)
      if (figure) this.open = lookUp(this.weights, figure.t, figure.figure.seconds, figure['breath'], quiet)
    })
    return () => {
      live = false
      step()
      lay()
    }
  },
}

export default plugin

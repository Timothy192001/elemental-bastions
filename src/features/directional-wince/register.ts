import { TIME } from '../../combat/hit-reactions/config.ts'
import type { CaptainState } from '../../game/captain.ts'
import { ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

type Contact = Pick<CaptainState, 'hits' | 'hurt'> &
  Partial<Pick<CaptainState, 'hitSide' | 'hitWeight' | 'guardHits' | 'parries' | 'blocking'>>

class Wince {
  hits = 0
  guards = 0
  hurt = false
  age = Infinity
  duration = 0
  from = 0
  target = 0
  pull = 0

  remember(s: Contact): void {
    this.hits = s.hits
    this.guards = (s.guardHits ?? 0) + (s.parries ?? 0)
    this.hurt = s.hurt
  }

  step(dt: number, s: Contact, face: Performance): void {
    // The body temporarily subtracts light hits from the animation counter.
    // Their hurt pulse still reaches the face, as can a blocked spell.
    const guards = (s.guardHits ?? 0) + (s.parries ?? 0)
    const light = s.hurt && !this.hurt && !s.blocking && guards === this.guards && (s.hitWeight ?? 0) < 1
    if (s.hits > this.hits || light) {
      const side = s.hitSide === 'left' ? 1 : s.hitSide === 'right' ? -1 : 0
      const weight = Math.min(1, Math.max(0, s.hitWeight ?? 0))
      this.from = this.pull
      this.target = side * (0.24 + 0.24 * weight)
      this.duration = TIME.light + (TIME.medium - TIME.light) * weight
      this.age = 0
    }
    this.remember(s)
    if (this.age >= this.duration) return
    this.age += dt
    // Reverse smoothly on a second strike. The lip follows the head snap,
    // reaching its furthest point about 60 ms into the reaction.
    const rise = ramp(this.age, 0, 0.06)
    this.pull = (this.from + (this.target - this.from) * rise) * (1 - ramp(this.age, 0.06, this.duration))

    // The existing corner shapes also move the cheeks. In reverse they draw
    // the struck corner down and in, against the symmetric mouth stretch.
    const w = face.weights
    if (this.pull > 0) w.smileL -= this.pull
    else w.smileR += this.pull
  }
}

const plugin: FeaturePlugin = {
  id: 'directional-wince',
  label: 'Directional facial reaction to side hits',
  mount() {
    const faces = new WeakMap<Performance, Wince>()
    const step = Performance.prototype.step
    let live = true
    const pose = Performance.prototype.step = function (this: Performance, dt, s, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0)) return
      let wince = faces.get(this)
      if (!wince || quiet || !s.alive || mood === 'smirk' || s.hits < wince.hits) {
        if (!wince) faces.set(this, wince = new Wince())
        wince.remember(s)
        wince.age = Infinity
        wince.pull = 0
        return
      }
      wince.step(dt, s, this)
    }
    return () => {
      live = false
      if (Performance.prototype.step === pose) Performance.prototype.step = step
    }
  },
}

export default plugin

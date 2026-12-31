// The faces of a decided fight. Whoever lost gets up onto one knee, and the camera comes to look at them: they open their
// eyes, fight for breath and gather themselves, where they knelt there as if asleep. Whoever won smiles as the salute comes
// to rest, where nobody ever did: the round's shorter stance, which the smile waited for, makes room for that salute.
// Looks only; nothing on the page. README.md.
import type { MotionBody } from '../../game/motion-body.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import type { BodyState, Cue } from '../hero-facial-expressions/mood.ts'
import { Act } from '../hero-victory-emotes/act.ts'
import victory from '../hero-victory-emotes/register.ts'
import type { FeaturePlugin } from '../types.ts'
import { FACES, mouthAt, shutAt, smilesAt, strainAt } from './rules.ts'

/** What the face is told of a fighter who is down on their knee: awake, nobody to watch, nothing to do. The rest it reads
 *  through to the state it was made from. */
const AWAKE = { alive: true, stunned: false, staggered: false, hurt: false, downT: -1, comboStep: -1, blocking: false, charging: false, cast: '', foeDist: Infinity }

/** One body's part in it. Made when its figure begins, not in the frames after. */
class Closing {
  readonly cue: Cue = { won: false, fight: false, blows: 0 }
  private from: BodyState | null = null
  private awake!: BodyState
  constructor(readonly act: Act) {}

  state(s: BodyState): BodyState {
    if (this.from !== s) {
      this.from = s
      this.awake = Object.assign(Object.create(s) as BodyState, AWAKE)
    }
    return this.awake
  }
}

const plugin: FeaturePlugin = {
  id: 'won-and-lost-faces',
  label: 'The faces of a decided fight',
  mount() {
    let live = true
    const closings = new WeakMap<object, Closing>()
    /** whose face is being worked out right now */
    let now: Closing | null = null

    // Each figure is met where it is laid on its body.
    const lay = swap(Act.prototype, 'lay', own => function (this: Act, dt, s) {
      const mine = own.call(this, dt, s)
      if (live && this.show) {
        const { root } = this['body']
        if (closings.get(root)?.act !== this) closings.set(root, new Closing(this))
      }
      return mine
    })
    const closingOf = (root: object): Closing | null => {
      const c = closings.get(root)
      // (the next fight has the same bodies, and none of this)
      return c && victory.now?.owns(c.act['body'] as MotionBody) ? c : null
    }

    const update = swap(HeroFace.prototype, 'update', own => function (this: HeroFace, dt, s, cue, show) {
      const c = live && dt > 0 ? closingOf(this.root) : null
      if (!c) return own.call(this, dt, s, cue, show)
      const { act: { win, show: figure } } = c
      let told = s
      let shown = cue
      if (!win) told = c.state(s)
      else if (s.alive && smilesAt(figure!.t, figure!.figure.seconds)) {
        // (the blows are counted on from where they were, or this would look like one)
        c.cue.won = true
        c.cue.blows = cue?.blows ?? 0
        shown = c.cue
      }
      now = c
      try {
        own.call(this, dt, told, shown, show)
      } finally {
        now = null
      }
    })

    const step = swap(Performance.prototype, 'step', own => function (this: Performance, dt, s, mood, w, casting, graph, quiet, fine) {
      const was = this.open
      own.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      if (!now || now.act.win || !(dt > 0)) return
      const show = now.act.show!
      const { t, figure } = show
      const strain = strainAt(t, figure.seconds)
      const rest = 1 - strain
      const { spent, grave } = FACES
      const f = this.weights
      const open = (1 - f.lid) * (1 - spent.lid * strain) * (1 - shutAt(t))
      f.lid = 1 - open
      f.lower = Math.max(f.lower, spent.lower * strain) * open
      f.knit += spent.knit * strain + grave.knit * rest
      f.inner += spent.inner * strain + grave.inner * rest
      f.stretch += spent.stretch * strain
      f.press = Math.max(f.press * rest, grave.press * rest)
      f.jaw *= rest
      f.smileL = f.smileR = 0
      f.pitch += spent.pitch * strain
      // (like every other breath, not on Low and not with Reduce Motion)
      const mouth = fine && !quiet ? mouthAt(strain, show['breath']) : 0
      this.open = Math.max(this.open, mouth + (was - mouth) * Math.exp(-dt / 0.07))
    })

    return () => {
      live = false
      step()
      update()
      lay()
    }
  },
}

export default plugin

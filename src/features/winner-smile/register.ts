// Whoever has won a duel smiles as their salute comes to rest. The face has a smile for it, but waited for the short stance of
// a round's winner, which that salute calls off, so nobody ever saw it. Looks only; nothing on the page. README.md.
import type { MotionBody } from '../../game/motion-body.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import type { Cue } from '../hero-facial-expressions/mood.ts'
import { Act } from '../hero-victory-emotes/act.ts'
import victory from '../hero-victory-emotes/register.ts'
import type { FeaturePlugin } from '../types.ts'

/** s before the last key of the salute in which the smile begins: its own way in takes about as long. The flourish before
 *  it keeps the set face of the fight. */
export const SMILE = 0.9

const plugin: FeaturePlugin = {
  id: 'winner-smile',
  label: 'The winner smiles',
  mount() {
    let live = true
    const salutes = new WeakMap<object, Act>()
    const won: Cue = { won: true, fight: false, blows: 0 }

    // Each salute is met where it is laid on its body.
    const lay = swap(Act.prototype, 'lay', own => function (this: Act, dt, s) {
      const mine = own.call(this, dt, s)
      if (live && this.win && this.show) {
        const { root } = this['body']
        if (salutes.get(root) !== this) salutes.set(root, this)
      }
      return mine
    })
    const update = swap(HeroFace.prototype, 'update', own => function (this: HeroFace, dt, s, cue, show) {
      const act = live && s.alive ? salutes.get(this.root) : undefined
      const salute = act?.show
      // (the next fight has the same bodies, and no salute)
      if (!salute || salute.t < salute.figure.seconds - SMILE || !victory.now?.owns(act!['body'] as MotionBody)) return own.call(this, dt, s, cue, show)
      // (the blows are counted on from where they were, or this would look like one)
      won.blows = cue?.blows ?? 0
      own.call(this, dt, s, won, show)
    })
    return () => {
      live = false
      update()
      lay()
    }
  },
}

export default plugin

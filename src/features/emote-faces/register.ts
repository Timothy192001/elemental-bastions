// The Base hero's face takes part in their emotes, and the camera comes near enough to see it: they turned to it for a bow or
// a flex six metres off, with the same blank look through all of it. (Meditate shuts its eyes in town-meditation.) Looks
// only; nothing on the page. README.md.
import { BaseWalker } from '../../bases/walker/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import emotes from '../hero-emotes/register.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'
import { layFace } from './faces.ts'
import { NearCamera } from './near.ts'

const plugin: FeaturePlugin = {
  id: 'emote-faces',
  label: 'The face takes part in the Base emotes',
  modes: ['city'],
  mount(ctx) {
    let live = true
    let still = getSettings().reduceMotion
    const off = onSettingsChange((s) => { still = s.reduceMotion })

    const face = swap(FaceClock.prototype, 'step', (own) => function (this: FaceClock, dt, state, cue) {
      const w = own.call(this, dt, state, cue)
      // (a blow, a fight or a held wall has a face of its own)
      if (!live || !(dt > 0) || this.mood !== 'calm' || ctx.mode !== 'city') return w
      const performer = emotes.stage?.performer
      if (!performer || performer.hero.state !== (state as CaptainState)) return w
      // the emote that is on the body, by as much as it is
      const { emote, t, weight } = performer.clock
      if (emote) layFace(w, emote.id, t, weight, this.blink)
      return w
    })

    // (each visit to the base has a walker of its own)
    let of: BaseWalker | null = null
    const near = new NearCamera()
    const move = swap(BaseWalker.prototype, 'update', (own) => function (this: BaseWalker, dt, input) {
      own.call(this, dt, input)
      if (!live) return
      if (of !== this) {
        of = this
        near.reset()
      }
      const emote = still || ctx.mode !== 'city' ? null : emotes.stage?.performer.playing
      near.step(!!emote, emote?.id === 'meditate', dt)
    })
    const view = swap(BaseWalker.prototype, 'cameraSpot', (own) => function (this: BaseWalker) {
      const c = own.call(this)
      if (live && of === this) near.apply(c)
      return c
    })
    return () => {
      live = false
      of = null
      off()
      view()
      move()
      face()
    }
  },
}

export default plugin

// The Seismic Slam and the landing of a Ground Pound: both fists go into the ground, the back stays up, the eyes stay on the foe.
// Every full fighter, in every mode. Looks only; no button, nothing on the page. See README.md.
import { MotionBody } from '../../game/motion-body.ts'
import { editClip, FPS, type PoseClip } from '../../game/motion-clip.ts'
import { footPath } from '../../game/motion-legs.ts'
import type { MotionClip, MotionLibrary } from '../../game/motion-types.ts'
import type { FeaturePlugin } from '../types.ts'
import { layPosture } from './lay.ts'
import { BLOWS } from './rules.ts'

const plugin: FeaturePlugin = {
  id: 'both-fists-down',
  label: 'Blows into the ground with the back up and the eyes on the foe',
  mount() {
    let live = true
    /** which version of a library is done (a pack that arrives late makes the clips anew) */
    const done = new WeakMap<MotionLibrary, number>()
    /** the moves that show another clip now, and the one the game made */
    const kept = new Map<MotionClip, PoseClip>()
    const body = MotionBody.prototype
    const { update } = body

    const learn = (lib: MotionLibrary): void => {
      done.set(lib, lib.version)
      for (const name in BLOWS) {
        const m = lib.named(name)
        // (an exported clip of that name is somebody's own animation)
        if (m?.from !== 'made' || kept.has(m)) continue
        kept.set(m, m.clip)
        // a clip of its own: where its feet stand is measured once for each clip
        const own = { ...m.clip, rot: m.clip.rot.slice(), hips: m.clip.hips.slice() }
        m.clip = editClip(own, (p, _share, frame) => layPosture(p, lib.rest, BLOWS[name], frame / FPS))
        footPath(own, lib.rest)
      }
    }
    // (the clips are changed once for each body's library; after that this is one comparison a tick)
    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      if (live && done.get(this.lib) !== this.lib.version) learn(this.lib)
      update.call(this, dt, input, place)
    }
    body.update = moved
    return () => {
      live = false
      for (const [m, was] of kept) m.clip = was
      kept.clear()
      if (body.update === moved) body.update = update
    }
  },
}

export default plugin

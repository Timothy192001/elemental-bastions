// A parry turns the blow aside: the arm in its way sweeps it off, in the manner of the element, the eyes on the foe. It used to be
// a whole whirl of Gale's (1.6 s) played in 0.4 s by everybody, back to the foe on the way round. Looks only. See README.md.
import type { ElementId } from '../../game/elements.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { copyPose, makePose } from '../../game/motion-pose.ts'
import { guardRole } from '../../game/motion-roles.ts'
import type { MotionClip, MotionEvent, MotionLibrary } from '../../game/motion-types.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeaturePlugin } from '../types.ts'
import { Aside } from './turn.ts'

/** What the graph's own answer to a parry goes by (`catchBlow` in motion-graph.ts). */
interface Inside {
  readonly lib: MotionLibrary
  readonly overKind: 'none' | 'move' | 'guard' | 'play' | 'hit'
  readonly over: { readonly m: MotionClip | null }
  readonly act: { readonly on: boolean }
}

/** It would play the whirl: there is no move under way, and the guard's clip has no answer to a blow in it. */
function whirls(g: Inside, el: ElementId): boolean {
  if (g.overKind === 'move') return false
  const held = g.overKind === 'guard'
  const m = held ? g.over.m! : g.lib.get(guardRole(el))
  return !(m.hold && (held || !g.act.on))
}

const plugin: FeaturePlugin = {
  id: 'parry-turns-aside',
  label: 'A parry turns the blow aside',
  mount() {
    let live = true
    const all = new WeakMap<MotionBody, Aside>()
    const kept = makePose()
    const blocked: Extract<MotionEvent, { kind: 'blocked' }> = { kind: 'blocked', side: 'front', strength: 0, parry: false }

    const event = swap(MotionBody.prototype, 'event', (own) => function (this: MotionBody, e) {
      const aside = live && e.kind === 'blocked' && e.parry ? all.get(this) : undefined
      if (!aside || e.kind !== 'blocked' || !whirls(this.graph as unknown as Inside, aside.element)) return own.call(this, e)
      aside.begin(e.side)
      // (the shudder of a blow on the guard is the graph's, as it was)
      blocked.side = e.side
      blocked.strength = e.strength
      own.call(this, blocked)
    })
    const update = swap(MotionDrive.prototype, 'update', (own) => function (this: MotionDrive, dt, s) {
      if (!live || !(dt > 0)) return own.call(this, dt, s)
      let aside = all.get(this.body)
      if (!aside) all.set(this.body, (aside = new Aside()))
      const { vx, vz } = this.place
      // (`casting` is the last tick's: a move that begins now has the body from the next one on)
      aside.tell(dt, s, this.element, Math.sqrt(vx * vx + vz * vz), this.casting)
      own.call(this, dt, s)
      if (aside.weight > 0.5) this.hand = aside.shape.hand
    })
    const reset = swap(MotionDrive.prototype, 'reset', (own) => function (this: MotionDrive) {
      all.get(this.body)?.clear()
      own.call(this)
    })
    const write = swap(MotionBody.prototype, 'write', (own) => function (this: MotionBody, pose, loose) {
      const aside = live && pose === this.graph.pose ? all.get(this) : undefined
      if (!aside?.on) return own.call(this, pose, loose)
      // (the graph's pose is given back as it was: whoever reads it, or writes it once more, finds nothing of this in it)
      copyPose(kept, pose)
      aside.lay(pose, this.rest)
      own.call(this, pose, loose)
      copyPose(pose, kept)
    })
    return () => {
      live = false
      write()
      reset()
      update()
      event()
    }
  },
}

export default plugin

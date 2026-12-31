// The hero of a siege stands easy while no enemy is near, as their soldiers do, instead of crouching behind their fists on an
// empty field. The stance is the one they have at home; the first enemy, step or blow has them back in the guard. Looks only:
// no button, nothing on the page, and the siege is only read. README.md.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { copyPose, makePose } from '../../game/motion-pose.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Arms } from './arms.ts'
import { REST, Rest, threatened, type Seen } from './rules.ts'

/** How near to the hero's place their body stands (m), and how far it may be from there before it is somebody else's. */
const SAME = [0.5, 4] as const

type Siege = Pick<SiegeMatch, 'result' | 'figures'> & { o: { player?: string } }
/** The library's graph: in how many seconds the body gets to a new pose (private there; the test fails if it is renamed). */
interface Blend { change(seconds: number, mask?: unknown): void }

export function createHeroAtEase(): FeaturePlugin & { readonly rest: Rest } {
  const rest = new Rest()
  const arms = new Arms()
  const kept = makePose()
  const seen: Seen = { busy: false, standing: true, near: false }
  let hero: MotionDrive | null = null
  let siege: Siege | null = null
  let look = 0
  let hits = 0
  /** what the graph was told last, and whether it is letting go of the guard in this very tick */
  let told = false
  let settling = false
  /** seconds since the hero's body was moved */
  let gone = 0

  const forget = (): void => {
    hero = siege = null
    look = gone = 0
    told = false
    rest.reset()
    arms.reset()
  }

  /** Looks round, a few times a second: whose body is the hero's, and is there an enemy near them? */
  const lookRound = (ctx: FeatureContext, drive: MotionDrive): void => {
    const m = drive.body.root.parent?.matrixWorld.elements
    const p = m && ctx.player()
    if (!p) return
    const off = (m[12] - p.x) ** 2 + (m[14] - p.z) ** 2
    if (drive === hero) {
      look = REST.look
      if (off > SAME[1] ** 2) return forget()
    } else if (off > SAME[0] ** 2) return
    const now = ctx.hook<Siege | null>('siegeMatch')
    if (!now?.o.player) return forget()
    if (drive !== hero || now !== siege) {
      forget()
      hero = drive
      siege = now
      look = REST.look
      seen.near = false
    }
    // (once it is decided there is nobody left to fear)
    seen.near = !now.result && threatened(p, now.o.player, now.figures(), seen.near ? REST.clear : REST.alarm)
  }

  const mount = (ctx: FeatureContext): (() => void) => {
    let live = true
    let change: (() => void) | null = null
    // (fists that are not needed any more come down slower than the library goes from stance to stance)
    const ease = (graph: Blend): (() => void) => swap(Object.getPrototypeOf(graph) as Blend, 'change', (own) => function (this: Blend, seconds, mask) {
      own.call(this, settling ? Math.max(seconds, REST.settle) : seconds, mask)
    })
    const update = swap(MotionDrive.prototype, 'update', (own) => function (this: MotionDrive, dt: number, s: CaptainState) {
      if (live && dt > 0 && ctx.mode === 'siege') {
        if (this === hero ? (look -= dt) <= 0 : !hero) lookRound(ctx, this)
        if (this === hero) {
          gone = 0
          const { vx, vz, wishX, wishZ } = this.place
          seen.busy = !s.alive || s.blocking || s.charging || !!s.cast || this.casting || s.comboStep >= 0 || s.dodging || s.dashT >= 0 || s.stunned || s.staggered || s.hurt || s.downT >= 0 || !!s.awakened || s.hits !== hits
          seen.standing = s.grounded && !s.flying && !s.jumped && !s.crouching && vx * vx + vz * vz < REST.stand ** 2 && wishX * wishX + wishZ * wishZ < 0.01
          hits = s.hits
          rest.step(dt, seen)
        }
      }
      own.call(this, dt, s)
    })
    // Only the stance is changed, and only here: whoever asks the hero's state whether they are at home is told no, as before.
    const body = swap(MotionBody.prototype, 'update', (own) => function (this: MotionBody, dt, input, place) {
      if (!live || this !== hero?.body || ctx.mode !== 'siege' || input.calm) return own.call(this, dt, input, place)
      const on = rest.on && !input.move && !input.guard
      const now = input.move || input.guard || !seen.standing
      settling = on && !told
      if (on !== told) arms.begin(on ? REST.settle : now ? REST.act : REST.rouse)
      else if (!on && now) arms.hurry(REST.act)
      arms.step(dt)
      if (settling) change ??= ease(this.graph as unknown as Blend)
      told = on
      input.calm = on
      try {
        own.call(this, dt, input, place)
      } finally {
        input.calm = false
        settling = false
      }
    })
    const write = swap(MotionBody.prototype, 'write', (own) => function (this: MotionBody, pose, loose) {
      if (!live || this !== hero?.body || pose !== this.graph.pose) return own.call(this, pose, loose)
      if (!arms.moving) return own.call(this, pose, arms.lay(pose, loose ?? 0))
      // (the graph's pose is given back as it was: it goes on from it)
      copyPose(kept, pose)
      own.call(this, pose, arms.lay(pose, loose ?? 0))
      copyPose(pose, kept)
    })
    return () => {
      live = false
      write()
      change?.()
      body()
      update()
      forget()
    }
  }

  return {
    id: 'siege-hero-at-ease',
    label: 'Hero at ease in a siege',
    modes: ['siege'],
    rest,
    mount,
    update(ctx, dt) {
      // (a body nobody moves any more was put away: the hero has another)
      if (hero && !ctx.paused && (gone += dt) > 1) forget()
    },
    onModeChange: forget,
  }
}

export default createHeroAtEase()

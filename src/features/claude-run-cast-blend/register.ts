// Run into a cast, and on out of it: the player's body only, in the walkable Base and in every match. No button, nothing on
// the page, nothing drawn, no sound. Nobody hands out the body that is being posed, so it is met where the motion library
// moves it: `MotionDrive.update` is wrapped while this feature is on. See README.md.
import type { CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings } from '../../game/settings.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { HandOver } from './blend.ts'

/** Another fighter never stands this near to the player's middle (m). */
const NEAR = 0.06

/** On the ground, and nobody else's: a dodge, a guard, a blow taken or a fall come and go as they always did. */
const free = (s: CaptainState): boolean =>
  s.alive && s.grounded && !s.flying && !s.dodging && !s.sliding && !s.crouching && !s.blocking && !s.stunned && !s.staggered && s.downT < 0 && s.dashT < 0

export interface RunCastBlend extends FeaturePlugin {
  /** for checks */
  readonly hand: HandOver
}

export function createRunCastBlend(): RunCastBlend {
  const hand = new HandOver()
  let on = false
  let hero: MotionDrive | null = null
  let offs: (() => void)[] | null = null

  const forget = (): void => {
    hero = null
    hand.reset()
  }

  /** Is this the player's own body? At home it goes by its name; in a match everybody is moved the same way, and theirs is
   *  the one that stands where they do. Looked for once: it is the same one until the mode changes or it is taken away. */
  function player(ctx: FeatureContext, drive: MotionDrive): boolean {
    const holder = drive.body.root.parent
    const { mode } = ctx
    if (!holder || mode === 'menu' || mode === 'visit' || mode === 'base') return false
    if (hero === drive) return true
    if (mode === 'city') return holder.name.startsWith('base-hero-')
    const owner = hero?.body.root.parent
    if (owner && (owner.parent === ctx.scene || owner.parent?.parent === ctx.scene)) return false
    if (holder.parent !== ctx.scene && holder.parent?.children[1]?.name !== 'ring') return false
    const at = ctx.player()
    if (!at) return false
    const e = holder.matrixWorld.elements
    return Math.abs(e[12] - at.x) < NEAR && Math.abs(e[14] - at.z) < NEAR
  }

  const stand = (ctx: FeatureContext): (() => void)[] => [
    swap(MotionDrive.prototype, 'update', (own) => function (this: MotionDrive, dt, s) {
      own.call(this, dt, s)
      if (!on) return
      // this runs inside the game's own frame: what goes wrong here must not stop it
      try {
        if (!(dt > 0)) {
          if (hero === this) hand.hold(this.body)
          return
        }
        if (!player(ctx, this)) return
        if (hero !== this) {
          forget()
          hero = this
        }
        const { body, place } = this
        const speed = Math.sqrt(place.vx * place.vx + place.vz * place.vz)
        const { legs } = this as unknown as { legs: number }
        hand.update(dt, body, speed, legs, free(s), !getSettings().reduceMotion)
      } catch (e) {
        on = false
        console.error('claude-run-cast-blend is switched off', e)
      }
    }),
    swap(MotionDrive.prototype, 'reset', (own) => function (this: MotionDrive) {
      if (this === hero) forget()
      own.call(this)
    }),
  ]

  return {
    id: 'claude-run-cast-blend',
    label: 'Run into a cast, blended',
    hand,

    mount() {
      on = true
      return () => {
        on = false
        for (const off of (offs ?? []).reverse()) off()
        offs = null
        forget()
      }
    },

    update(ctx) {
      // (at the first frame, once every other feature has been mounted: what they do to the pose comes first)
      if (on) offs ??= stand(ctx)
    },

    onModeChange: forget,
  }
}

export default createRunCastBlend()

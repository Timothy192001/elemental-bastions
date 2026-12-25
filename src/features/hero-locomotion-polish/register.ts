// The hero's walk and run, finer: in the walkable city and in every match. Nobody hands out the body that is being posed,
// so it is met where the motion library moves it: `MotionDrive.update` is wrapped while this feature is on. See README.md.
import type { CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { LocomotionLayer } from './layer.ts'

/** Another fighter never stands this near to the player's middle (m). */
const NEAR = 0.06
/** ... and is looked at again this often (s) */
const LOOK = 0.5

export interface HeroLocomotionPolish extends FeaturePlugin {
  /** the layer on that body, for checks */
  layerOf(drive: MotionDrive): LocomotionLayer | undefined
}

export function createHeroLocomotionPolish(): HeroLocomotionPolish {
  let layers = new WeakMap<MotionDrive, LocomotionLayer>()
  /** the player's own body in a match, and when it was last looked for */
  let mine: MotionDrive | null = null
  let since = 0

  /** Does this body belong to the player? In a match everybody is moved the same way: theirs is the one where they stand. */
  const isPlayer = (ctx: FeatureContext, drive: MotionDrive, dt: number): boolean => {
    if (drive === mine && (since += dt) < LOOK) return true
    if (drive !== mine && mine && since < LOOK * 2) return false
    const at = ctx.player()
    const e = drive.body.root.parent?.matrixWorld.elements
    const is = !!at && !!e && Math.hypot(e[12] - at.x, e[14] - at.z) < NEAR
    if (is) {
      if (mine !== drive) layers.get(drive)?.reset()
      mine = drive
      since = 0
    } else if (mine === drive) mine = null
    return is
  }

  return {
    id: 'hero-locomotion-polish',
    label: 'Hero locomotion polish',

    mount(ctx) {
      let on = true
      const proto = MotionDrive.prototype
      const { update, reset } = proto
      const moved = (proto.update = function (this: MotionDrive, dt: number, s: CaptainState): void {
        update.call(this, dt, s)
        // (`calm`: the hero of a base, whoever's it is; a match has only one player)
        if (!on || !(dt > 0) || !(s.calm || isPlayer(ctx, this, dt))) return
        let layer = layers.get(this)
        if (!layer) layers.set(this, (layer = new LocomotionLayer()))
        layer.update(dt, this.body, this.place)
      })
      // (put somewhere else, or given to another fighter)
      const cleared = (proto.reset = function (this: MotionDrive): void {
        layers.get(this)?.reset()
        reset.call(this)
      })
      return () => {
        on = false
        mine = null
        layers = new WeakMap()
        // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
        if (proto.update === moved) proto.update = update
        if (proto.reset === cleared) proto.reset = reset
      }
    },

    update(_ctx, dt) {
      since += dt
    },

    onModeChange() {
      mine = null
    },

    layerOf: (drive) => layers.get(drive),
  }
}

export default createHeroLocomotionPolish()

// Breath, weight, glances and late shoulders for the hero, in the walkable city and in a match. No hook hands out the
// hero's body, so it is met where the motion library poses it: `MotionDrive.update` is wrapped while this feature is on.
// See README.md.
import type * as THREE from 'three'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Surroundings } from './city.ts'
import { Layer } from './layer.ts'

/** Screens without a hero of the player's own to move. */
const ELSEWHERE: readonly string[] = ['menu', 'base', 'visit']
/** seconds without a picture of the hero until another body may be theirs */
const GONE = 0.3

/** The hero of the walk: the Wardrobe and other rooms have one of their own, in a scene without a city. */
export function walksInCity(body: THREE.Object3D): boolean {
  const hero = body.parent
  return !!hero?.name.startsWith('base-hero-') && !!hero.parent?.children.some((o) => o.name === 'outpost' || o.name === 'city' || o.name === 'defend')
}

export function createHeroMicroMotion(): FeaturePlugin & { readonly live: Layer | null } {
  let live: Layer | null = null
  let quiet = 0
  let failed = false
  let around: Surroundings | null = null

  const leave = (): void => {
    const was = live
    live = null
    try {
      was?.dispose()
    } catch (e) {
      console.warn('hero micro-motion could not be taken off:', e)
    }
  }

  return {
    id: 'hero-breathing-micro-motion',
    label: 'Living hero',

    mount(ctx: FeatureContext) {
      let on = true
      failed = false
      around = new Surroundings(() => ctx.hook<[string, number, number][]>('cityPoints') ?? [])
      const proto = MotionDrive.prototype
      const { update } = proto

      const mine = (drive: MotionDrive, x: number, z: number): boolean => {
        const { mode } = ctx
        if (ELSEWHERE.includes(mode)) return false
        const ours = live?.drive === drive
        if (mode === 'city') return walksInCity(drive.body.root)
        // (somebody else's body, while the hero's own is posed each frame)
        if (live && !ours && quiet < GONE) return false
        const p = ctx.player()
        // a figure is put where its fighter is before it is posed
        return !!p && Math.hypot(p.x - x, p.z - z) < (ours ? 0.6 : 0.02)
      }

      const posed = (proto.update = function (this: MotionDrive, dt, s): void {
        update.call(this, dt, s)
        if (!on || failed || !(dt > 0)) return
        // (this runs inside the game's own frame: it must never stop it)
        try {
          const { root } = this.body
          const e = (root.parent ?? root).matrixWorld.elements
          if (!mine(this, e[12], e[14])) {
            if (live?.drive === this) leave()
            return
          }
          if (live?.drive !== this) {
            leave()
            live = new Layer(this)
          }
          quiet = 0
          if (ctx.mode === 'city') around?.update(dt, root, e[12], e[13], e[14])
          else around?.clear()
          live.update(dt, s, e[12], e[14], around?.spots ?? [])
        } catch (err) {
          failed = true
          console.error('hero micro-motion', err)
          leave()
        }
      })
      return () => {
        on = false
        leave()
        around = null
        // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
        if (proto.update === posed) proto.update = update
      }
    },

    update(_ctx, dt) {
      quiet += dt
    },

    onModeChange() {
      leave()
      around?.clear()
    },

    /** The hero's layer now, for checks. */
    get live() {
      return live
    },
  }
}

export default createHeroMicroMotion()

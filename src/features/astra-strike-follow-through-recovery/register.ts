import { MotionDrive } from '../../game/motion-drive.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Strike } from './strike.ts'

export function createStrike(): FeaturePlugin {
  const strike = new Strike()
  let hero: MotionDrive | null = null
  let live = false
  let reduced = false
  let low = false
  let off: (() => void) | undefined
  let restoreReset: (() => void) | undefined

  function settings(s: Settings): void {
    reduced = s.reduceMotion
    low = s.quality === 'low'
  }

  function clear(): void {
    hero = null
    strike.reset()
  }

  function player(ctx: FeatureContext, drive: MotionDrive): boolean {
    const holder = drive.body.root.parent
    if (!holder || ctx.mode === 'menu' || ctx.mode === 'visit' || ctx.mode === 'base') return false
    if (ctx.mode === 'city') return holder.name.startsWith('base-hero-')
    if (hero === drive) return true
    const owner = hero?.body.root.parent
    if (owner?.parent === ctx.scene || owner?.parent?.parent === ctx.scene) return false
    if (holder.parent !== ctx.scene && holder.parent?.children[1]?.name !== 'ring') return false
    const at = ctx.player()
    const m = holder.matrixWorld.elements
    return !!at && Math.abs(m[12] - at.x) < 0.06 && Math.abs(m[14] - at.z) < 0.06
  }

  return {
    id: 'astra-strike-follow-through-recovery',
    label: 'Strike follow-through and recovery',
    mount() {
      live = true
      settings(getSettings())
      const stop = onSettingsChange(settings)
      return () => {
        live = false
        off?.()
        restoreReset?.()
        off = restoreReset = undefined
        stop()
        clear()
      }
    },
    onModeChange: clear,
    update(ctx) {
      // The sprint layer joins on the first mode change. Wrap both methods
      // together after it so cleanup can restore both in the same order.
      if (!live || off) return
      restoreReset = swap(MotionDrive.prototype, 'reset', own => function (this: MotionDrive) {
        if (this === hero) clear()
        own.call(this)
      })
      off = swap(MotionDrive.prototype, 'update', own => function (this: MotionDrive, dt, s) {
        own.call(this, dt, s)
        if (!live || !(dt > 0)) return
        try {
          if (!player(ctx, this)) return
          if (this !== hero) {
            strike.reset()
            hero = this
          }
          strike.update(this, s, dt, reduced, low)
        } catch (e) {
          live = false
          console.error('Strike follow-through disabled', e)
        }
      })
    },
  }
}

export default createStrike()

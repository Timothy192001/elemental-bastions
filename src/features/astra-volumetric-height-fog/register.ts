import { LOAD_SHED } from '../../game/frame-budget.ts'
import { currentMap } from '../../game/maps.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { installLayer } from './layer.ts'
import { LOW_AIR } from './rules.ts'

// A remount can reuse programs compiled by the same renderer.
const values = new Float32Array(4)

class LowAir {
  private readonly phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  private settings = getSettings()
  private map = currentMap()
  private floor = heightAt(0, 0)
  private seconds = 0

  mount(): () => void {
    const restore = installLayer(values)
    const stop = onSettingsChange(s => { this.settings = s })
    return () => {
      stop()
      restore()
    }
  }

  frame(ctx: FeatureContext, dt: number): void {
    const mode = ctx.mode
    const city = mode === 'city' || mode === 'visit' || mode === 'base'
    if (!city && (mode === 'menu' || ctx.phase === 'menu')) {
      values[2] = 0
      return
    }
    if (!city && this.map !== currentMap()) {
      this.map = currentMap()
      this.floor = heightAt(0, 0)
    }
    if (!this.settings.reduceMotion && !ctx.paused) this.seconds += dt
    const quality = this.settings.quality
    const simple = this.phone || quality === 'low' || (!city && ctx.renderer.shadowMap?.enabled === false)
    values[0] = this.seconds
    values[1] = simple ? 0 : city ? 1 : Math.max(0, Math.min(1, (LOAD_SHED.share - 0.6) * 3.5))
    values[2] = city ? -LOW_AIR.city : LOW_AIR.field
    values[3] = city ? 0 : this.floor
  }
}

let air: LowAir | null = null

const plugin: FeaturePlugin = {
  id: 'astra-volumetric-height-fog',
  label: 'Rolling ground fog',
  mount() {
    const view = new LowAir()
    const dispose = view.mount()
    air = view
    return () => {
      dispose()
      if (air === view) air = null
    }
  },
  update(ctx, dt) {
    air?.frame(ctx, dt)
  },
}

export default plugin

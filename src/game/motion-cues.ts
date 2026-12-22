/**
 * What the effect cues of the motion library look like (motion-hooks.ts says which name means which): small bursts made
 * of the game's own pooled particles, so a clip can raise dust or throw sparks on a marked frame without any new shader.
 */
import type { AirVisuals } from './air-visuals.ts'
import type { EarthVisuals } from './earth-visuals.ts'
import type { FireVisuals } from './fire-visuals.ts'
import type { FxBus } from './fx.ts'
import type { CueKind } from './motion-hooks.ts'
import type { WaterVisuals } from './water-visuals.ts'

export interface CueKit {
  /** the glowing particles and the smoky ones */
  fx: FxBus
  smoke: FxBus
  fire: FireVisuals
  water: WaterVisuals
  earth: EarthVisuals
  air: AirVisuals
}

const some = (from: number, to: number): number => from + Math.random() * (to - from)

/** Show a cue at a point (world metres; `ground` is the height under it, `yaw` the way the body faces, `size` 0..1). */
export function showCue(k: CueKit, kind: CueKind, x: number, y: number, z: number, ground: number, yaw: number, size: number): void {
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  switch (kind) {
    case 'dust':
      k.earth.dustBurst(x, z, 4 + 12 * size, 0.5 + size, 0.6 + 0.6 * size)
      return
    case 'grit':
      k.earth.grit(x, ground + 0.08, z, Math.round(5 + 14 * size), 1.4 + 1.8 * size)
      return
    case 'crack':
      k.earth.crack(x, z, 0.8 + 1.6 * size, yaw)
      k.earth.dustBurst(x, z, 5 + 9 * size, 0.6 + size)
      return
    case 'flame':
      for (let i = k.fire.count(6 + 14 * size); i > 0; i--) {
        k.fx.flame(x + some(-0.07, 0.07), y + some(-0.05, 0.08), z + some(-0.07, 0.07), fx * some(0.4, 2.4) + some(-0.6, 0.6), some(0.4, 1.6), fz * some(0.4, 2.4) + some(-0.6, 0.6), some(0.18, 0.4), 6 + 10 * size)
      }
      k.fire.flash(x, y, z, 6 + 10 * size, 6)
      return
    case 'spark':
      for (let i = k.fire.count(5 + 13 * size); i > 0; i--) k.fx.spark(x, y, z, fx * 2 + some(-2.4, 2.4), some(0.6, 3.6), fz * 2 + some(-2.4, 2.4), ground)
      return
    case 'splash':
      k.water.splash(x, y, z, 0.35 + 0.6 * size, ground, y - ground < 0.4)
      return
    case 'column': {
      // water shoots up from the ground to the feet it carries, and falls back round them
      const h = Math.max(0.4, y - ground)
      const at = (u: number, use: (px: number, py: number, pz: number, ox: number, oz: number) => void): void => {
        const a = Math.random() * Math.PI * 2
        const r = 0.32 - 0.18 * u
        use(x + Math.cos(a) * r, ground + u * h, z + Math.sin(a) * r, Math.cos(a), Math.sin(a))
      }
      for (let i = k.water.count(24 + 18 * size); i > 0; i--) {
        const u = Math.random()
        at(u, (px, py, pz, ox, oz) => k.fx.spray(px, py, pz, ox * 0.3, some(4, 8) * (1 - 0.45 * u), oz * 0.3, some(0.3, 0.55), some(12, 20)))
      }
      for (let i = k.water.count(5 + 5 * size); i > 0; i--) at(Math.random(), (px, py, pz, ox, oz) => k.smoke.mist(px, py, pz, ox * 0.3, some(0.8, 2.2), oz * 0.3, some(0.5, 0.9), some(16, 26)))
      for (let i = k.water.count(8 + 8 * size); i > 0; i--) at(Math.random(), (px, py, pz, ox, oz) => k.fx.droplet(px, py, pz, ox * some(0.5, 1.6), some(2, 5), oz * some(0.5, 1.6), ground, some(2.4, 4), 0.8))
      k.water.splash(x, ground + 0.05, z, 0.3 + 0.3 * size, ground, true)
      return
    }
    case 'ice':
      k.water.shatter(x, y, z, 0.3 + 0.5 * size, ground)
      return
    case 'mist':
      for (let i = k.water.count(4 + 8 * size); i > 0; i--) k.smoke.mist(x + some(-0.4, 0.4), y + some(-0.5, 0.3), z + some(-0.4, 0.4), some(-0.3, 0.3), some(0, 0.35), some(-0.3, 0.3), some(0.6, 1.2), 18 + 16 * size)
      return
    case 'gust':
      k.air.ripple(x, y, z, 'gust', 0.4 + 0.7 * size)
      k.air.wave(x, z, 0.4 + 0.6 * size)
      return
    case 'leaves':
      for (let i = k.air.count(5 + 9 * size, 'leaves'); i > 0; i--) k.air.leaf(x + some(-0.6, 0.6), y + some(-0.6, 0.4), z + some(-0.6, 0.6), some(-1.6, 1.6), some(0.6, 2.4), some(-1.6, 1.6))
      return
    default: // sounds and the camera: the game's own business
  }
}

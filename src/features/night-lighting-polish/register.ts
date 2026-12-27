// Dusk, moonlight, torches and fireflies: over the base sieges, where there was one fixed sunset, and what the base's own
// night was missing. Nothing on the page. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { RIM } from '../../game/captain.ts'
import { BLADE_GLOW } from '../../game/nature.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { WATER_LIGHT } from '../../game/water-visuals.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { BaseNight } from './base-night.ts'
import type { Shared } from './siege-dusk.ts'
import type { NightMatch, SiegeNight } from './siege-night.ts'

/** Where "Day and night in your city" (Settings, Display) is kept: off means the hours stand still, here too. */
const SWITCH = 'elemental-bases-day-cycle-v1'
/** Seconds between two looks at it. */
const ASK = 1

const shared: Shared = {
  rim: RIM.color.value, fill: RIM.viewFill, blade: BLADE_GLOW,
  follow: [WATER_LIGHT.uSunCol.value, WATER_LIGHT.uSkyCol.value, WATER_LIGHT.uGndCol.value],
}

let base: BaseNight | null = null
let siege: SiegeNight | null = null
/** the match that has its night, or whose night could not be had */
let met: NightMatch | null = null
let parts: typeof import('./siege-night.ts') | null = null
let coming = false
let passing = true
let ask = 0

function hoursPass(): boolean {
  try {
    return localStorage.getItem(SWITCH) !== 'off'
  } catch {
    return true
  }
}

function endBase(): void {
  base?.dispose()
  base = null
}

function endSiege(): void {
  siege?.dispose()
  siege = null
  met = null
}

function onSiege(ctx: FeatureContext, dt: number): void {
  const match = ctx.mode === 'siege' ? ctx.hook<NightMatch | null>('siegeMatch') : null
  if (match !== met) {
    endSiege()
    if (!match) return
    if (!parts) {
      // (fetched behind the loading screen of the first siege)
      if (!coming) {
        coming = true
        void import('./siege-night.ts').then((m) => void (parts = m), (e) => void console.warn('siege night', e))
      }
      return
    }
    met = match
    try {
      siege = new parts.SiegeNight(match, {
        scene: ctx.scene, camera: ctx.camera, renderer: ctx.renderer, shared, ground: surfaceAt,
        low: ctx.hook<{ tier: string }>('perfInfo').tier === 'low', calm: getSettings().reduceMotion,
      })
    } catch (e) {
      // (a siege in its own sunset is better than none)
      console.warn('siege night', e)
    }
  }
  siege?.step(dt, ctx.phase === 'play' && !ctx.paused, passing)
}

const plugin: FeaturePlugin & { readonly base: BaseNight | null; readonly siege: SiegeNight | null } = {
  id: 'night-lighting-polish',
  label: 'Dusk, moonlight, torches and fireflies',
  modes: ['siege', 'city'],

  mount(ctx) {
    // Met as the base has been built, behind its own loading page: the shader is compiled right after that, once.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const lit: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live ? import('./base-night.ts').catch((e) => void console.warn('base night', e)) : undefined
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      // (closed meanwhile: its scene is empty)
      if (whole && made && live && ctx.mode === 'city' && this.scene.children.length) {
        endBase()
        try {
          base = new made.BaseNight(this, { calm: getSettings().reduceMotion })
        } catch (e) {
          console.warn('base night', e)
        }
      }
      return whole
    }
    proto.build = lit
    return () => {
      live = false
      if (proto.build === lit) proto.build = build
      endBase()
      endSiege()
    }
  },

  update(ctx, dt) {
    if ((ask -= dt) <= 0) {
      ask = ASK
      passing = hoursPass()
    }
    base?.step(dt)
    onSiege(ctx, dt)
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') endBase()
    if (mode !== 'siege') endSiege()
  },

  /** What is on now, for checks. */
  get base() {
    return base
  },
  get siege() {
    return siege
  },
}

export default plugin

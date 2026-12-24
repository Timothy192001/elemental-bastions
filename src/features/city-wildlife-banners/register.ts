// City wildlife and banners: waving faction banners on the walls and the plaza, the faction's own drift in the air (embers,
// snow and mist, stone dust, petals and leaves) and birds circling far overhead, in the walkable city and on visits.
import type { FactionId } from '../../bases/core/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityLife, type LifeOptions } from './life.ts'
import type { LifeQuality } from './looks.ts'
import { CitySeeker } from './seek.ts'

type Place = Pick<LifeOptions, 'faction' | 'seed' | 'quality'>

const seeker = new CitySeeker()
let life: CityLife | null = null
let live = false
let particles = 1

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

/** Whose city is on the screen and how finely it is drawn; null while that cannot be told. */
function placeOf(ctx: FeatureContext): Place | null {
  if (ctx.mode === 'visit') {
    const base = ctx.hook<{ tour: { base: { faction: FactionId; seed: number } | null } | null } | null>('visitInfo')?.tour?.base
    const set = getSettings().quality
    return base ? { faction: base.faction, seed: base.seed, quality: phone() ? 'low' : set === 'auto' ? 'medium' : set } : null
  }
  // (the player's own is always laid out from the seed 1: CITY_SEED)
  const c = ctx.hook<{ faction: FactionId; quality: LifeQuality } | null>('cityInfo')
  return c && { faction: c.faction, seed: 1, quality: phone() ? 'low' : c.quality }
}

function end(): void {
  life?.dispose()
  life = null
  seeker.stop()
}

const plugin: FeaturePlugin & { readonly life: CityLife | null; readonly seeking: boolean } = {
  id: 'city-wildlife-banners',
  label: 'City wildlife and banners',

  mount() {
    end()
    live = true
    let gone = false
    let stop: (() => void) | null = null
    // (the drawer's one store; it comes in the drawer's own download)
    import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ PARTICLE_SHARE, baseSettings }) => {
      if (gone) return
      const tell = (): void => {
        particles = PARTICLE_SHARE[baseSettings.get().particles]
        life?.setParticles(particles)
      }
      stop = baseSettings.onChange((_now, changed) => {
        if (changed.includes('particles')) tell()
      })
      tell()
    }).catch((e) => console.error('city wildlife and banners: no settings', e))
    return () => {
      gone = true
      live = false
      stop?.()
      end()
    }
  },

  update(ctx, dt) {
    if (!live || (ctx.mode !== 'city' && ctx.mode !== 'visit')) return
    if (life) {
      if (!life.update(dt)) end()
      return
    }
    if (!seeker.found) return seeker.start()
    const place = placeOf(ctx)
    if (!place) return
    life = new CityLife(seeker.found, { ...place, particles, calm: getSettings().reduceMotion })
    seeker.stop()
  },

  onModeChange() {
    end()
  },

  /** What is shown now, for checks. */
  get life() {
    return life
  },
  get seeking() {
    return seeker.listening
  },
}

export default plugin

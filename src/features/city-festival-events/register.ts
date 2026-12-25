// City festival: after a defense that was held the walkable city celebrates, with lanterns, confetti, a cheering crowd and a
// victory chest on the plaza. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { baseLevel } from '../../bases/integration/stage2/profile.ts'
import { BaseWalker, Interactions } from '../../bases/walker/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Fair } from './fair.ts'
import { Notice } from './notice.ts'
import { Book, type Store } from './rules.ts'
import { DefenseWatch, type SiegeLook } from './watch.ts'

interface Running { fair: Fair; notice: Notice; watch: DefenseWatch }

let on: Running | null = null
let particles = 1

function storage(): Store | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

const cityLayer = (): HTMLElement | null => document.querySelector<HTMLElement>('.ebct-root')

function start(): Running {
  const book = new Book(storage())
  const notice = new Notice()
  const fair = new Fair(book, {
    pay: (gain) => stage2.earn(gain, 'Victory chest'),
    phone: () => matchMedia('(pointer: coarse)').matches,
    calm: () => getSettings().reduceMotion,
    particles: () => particles,
    say(text) {
      const root = cityLayer()
      if (!root || root.querySelector('.ebct-veil:not(.gone)')) return false
      notice.say(root, text)
      return true
    },
  })
  const watch = new DefenseWatch({
    held(faction, won, gate) {
      book.win(faction, won, baseLevel(stage2.load()), gate)
      fair.turn()
    },
    lost(faction) {
      book.lose(faction)
      fair.turn()
    },
  })
  return { fair, notice, watch }
}

const plugin: FeaturePlugin & { readonly fair: Fair | null } = {
  id: 'city-festival-events',
  label: 'City festival',

  mount(ctx: FeatureContext) {
    const mine = (on = start())
    const here = (): boolean => on === mine && ctx.mode === 'city'
    // The city hands out neither itself nor its walker: both are met where they take their steps, as other features do.
    const { update: walk } = BaseWalker.prototype
    const { update: turn } = CityWorld.prototype
    const { tap } = Interactions.prototype
    const walks = (BaseWalker.prototype.update = function (this: BaseWalker, dt, input): void {
      if (here()) mine.fair.walks(this)
      walk.call(this, dt, input)
    })
    const turns = (CityWorld.prototype.update = function (this: CityWorld, dt, player, camera, renderer): void {
      turn.call(this, dt, player, camera, renderer)
      if (here()) mine.fair.step(this, dt, player, camera, renderer)
    })
    const taps = (Interactions.prototype.tap = function (this: Interactions): boolean {
      return (here() && mine.fair.tap(this.prompt?.zoneId)) || tap.call(this)
    })
    // (the settings drawer's own store; it comes in the drawer's download)
    let stop: (() => void) | null = null
    import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ PARTICLE_SHARE, baseSettings }) => {
      if (on !== mine) return
      const tell = (): void => {
        particles = PARTICLE_SHARE[baseSettings.get().particles]
        mine.fair.festival?.setParticles(particles)
      }
      stop = baseSettings.onChange(tell)
      tell()
    }).catch((e) => console.warn('City festival: no particle setting', e))
    return () => {
      if (on === mine) on = null
      stop?.()
      mine.fair.end()
      mine.notice.dispose()
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (BaseWalker.prototype.update === walks) BaseWalker.prototype.update = walk
      if (CityWorld.prototype.update === turns) CityWorld.prototype.update = turn
      if (Interactions.prototype.tap === taps) Interactions.prototype.tap = tap
    }
  },

  update(ctx, dt) {
    if (!on) return
    const { fair, notice, watch } = on
    notice.update(dt)
    const { mode } = ctx
    if (mode === 'city') {
      fair.raid = watch.raid(ctx.hook<CityDefense | null>('cityRaid'), () => ctx.hook<{ faction: Parameters<Book['page']>[0] }>('cityInfo').faction)
    } else if (mode !== 'menu' && mode !== 'base') watch.siege(ctx.phase, () => ctx.hook<SiegeLook | null>('siegeMatch'), () => stage2.info().fight?.what ?? null)
    if (fair.orphaned) fair.end()
  },

  onModeChange(_ctx, mode) {
    // (the base's screens lie over the city, which is still there under them)
    if (!on || mode === 'city' || mode === 'base') return
    on.notice.hush()
    on.watch.away()
    on.fair.end()
  },

  /** What runs now, for checks. */
  get fair() {
    return on?.fair ?? null
  },
}

export default plugin

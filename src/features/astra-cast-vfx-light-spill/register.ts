import type { Scene } from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { CityStand } from '../../bases/integration/city-defense/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import { SeismicSlamVisuals } from '../../game/seismic-slam-visuals.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Effects } from './effects.ts'

let active: Effects | null = null
const home = (mode: string) => mode === 'city' || mode === 'base'
const playing = (ctx: FeatureContext) => ctx.phase === 'play' && !ctx.paused && !home(ctx.mode) && ctx.mode !== 'visit'

// Match visuals see every simulation step, including those between pictures. In the city the
// raid steps the hero first and the throws second, so draw once at the end of the raid step.
function mount(ctx: FeatureContext): () => void {
  const fx = new Effects()
  active = fx
  ctx.scene.add(fx.batch.mesh)
  const settings = (s: Settings) => {
    fx.calm = s.reduceMotion
    fx.low = s.quality === 'low'
  }
  settings(getSettings())
  const off = onSettingsChange(settings)
  let unsubscribe: (() => void) | undefined
  void import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ baseSettings, PARTICLE_SHARE }) => {
    if (active !== fx) return
    const read = () => { fx.density = PARTICLE_SHARE[baseSettings.get().particles] }
    unsubscribe = baseSettings.onChange(read)
    read()
  }).catch(e => console.warn('Cast particle settings unavailable', e))

  const field = SeismicSlamVisuals.prototype, flair = CharacterFlair.prototype
  const city = BaseHero.prototype, raid = CityStand.prototype
  const { event, sync, clear, setTier } = field
  const { frame } = flair, { step } = raid, { update } = city
  let defending = false
  function fail(error: unknown): void {
    dispose()
    console.error('Cast light spill switched off', error)
  }
  const cue = field.event = function (this: SeismicSlamVisuals, e, bodies) {
    event.call(this,e,bodies)
    if (active !== fx || !playing(ctx)) return
    try { fx.event(e) } catch (e) { fail(e) }
  }
  const draw = field.sync = function (this: SeismicSlamVisuals, things, bodies, dt, time) {
    sync.call(this,things,bodies,dt,time)
    if (active !== fx || !playing(ctx)) return
    try { fx.sync(things,bodies,dt) } catch (e) { fail(e) }
  }
  const reset = field.clear = function (this: SeismicSlamVisuals) {
    clear.call(this)
    if (active === fx && !home(ctx.mode)) fx.clear()
  }
  const tier = field.setTier = function (this: SeismicSlamVisuals, t) {
    setTier.call(this,t)
    if (active === fx) fx.tier = t
  }
  const pose = flair.frame = function (this: CharacterFlair, dt, clock, player, foe, camera) {
    frame.call(this,dt,clock,player,foe,camera)
    if (active === fx && playing(ctx)) fx.player = player?.root ?? null
  }
  const walk = city.update = function (this: BaseHero, dt, level) {
    update.call(this,dt,level)
    if (active !== fx || defending || dt <= 0 || !home(ctx.mode) || !(this.root.parent as Scene | null)?.isScene) return
    try { fx.home(this,null,dt) } catch (e) { fail(e) }
  }
  const defend = raid.step = function (this: CityStand, dt, hands, hero, camera, pinned) {
    defending = true
    try { step.call(this,dt,hands,hero,camera,pinned) } finally { defending = false }
    if (active !== fx || !hero || dt <= 0 || !home(ctx.mode)) return
    try { fx.home(hero,this.defense.walls,dt) } catch (e) { fail(e) }
  }

  function dispose(): void {
    if (active !== fx) return
    active = null
    if (field.event === cue) field.event = event
    if (field.sync === draw) field.sync = sync
    if (field.clear === reset) field.clear = clear
    if (field.setTier === tier) field.setTier = setTier
    if (flair.frame === pose) flair.frame = frame
    if (city.update === walk) city.update = update
    if (raid.step === defend) raid.step = step
    unsubscribe?.()
    off()
    fx.clear()
    fx.batch.dispose()
  }
  return dispose
}

const plugin: FeaturePlugin = {
  id: 'astra-cast-vfx-light-spill',
  label: 'Cast light spill',
  mount,
  onModeChange(ctx, mode) {
    if (!active) return
    active.clear()
    const mesh = active.batch.mesh
    if (home(mode) || mode === 'visit') mesh.removeFromParent()
    else if (mesh.parent !== ctx.scene) ctx.scene.add(mesh)
  },
  update(ctx) {
    if (active && !home(ctx.mode) && ctx.phase !== 'play' && active.batch.mesh.visible) active.clear()
  },
}

export default plugin

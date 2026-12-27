import { SeismicSlamVisuals } from '../../game/seismic-slam-visuals.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CastEffects } from './effects.ts'

let active: CastEffects | null = null

// This visual receives the complete move event stream and the posed bodies in every match.
// Follow it once per simulation step, including steps taken between rendered frames.
function mount(ctx: FeatureContext): () => void {
  const fx = new CastEffects(ctx.scene)
  fx.calm = getSettings().reduceMotion
  const off = onSettingsChange(s => { fx.calm = s.reduceMotion })
  const proto = SeismicSlamVisuals.prototype
  const { event, sync, clear, setTier } = proto
  active = fx

  function fail(error: unknown): void {
    dispose()
    console.error('Elemental cast effects switched off', error)
  }
  const hear = proto.event = function(this: SeismicSlamVisuals, e, bodies) {
    event.call(this, e, bodies)
    if (active !== fx || ctx.phase !== 'play' || ctx.paused) return
    try {
      fx.event(e)
    } catch (error) { fail(error) }
  }
  const draw = proto.sync = function(this: SeismicSlamVisuals, things, bodies, dt, time) {
    sync.call(this, things, bodies, dt, time)
    if (active !== fx || ctx.phase !== 'play' || ctx.paused) return
    try {
      fx.sync(things, bodies, dt)
    } catch (error) { fail(error) }
  }
  const reset = proto.clear = function(this: SeismicSlamVisuals) {
    clear.call(this)
    if (active === fx) {
      fx.clear()
      fx.player = -1
    }
  }
  const quality = proto.setTier = function(this: SeismicSlamVisuals, tier) {
    setTier.call(this, tier)
    if (active === fx) fx.tier = tier
  }

  function dispose(): void {
    if (active !== fx) return
    active = null
    if (proto.event === hear) proto.event = event
    if (proto.sync === draw) proto.sync = sync
    if (proto.clear === reset) proto.clear = clear
    if (proto.setTier === quality) proto.setTier = setTier
    off()
    fx.dispose()
  }
  return dispose
}

const plugin: FeaturePlugin = {
  id: 'astra-ref-ability-cast-vfx',
  label: 'Elemental cast effects',
  mount,
  onModeChange() {
    if (!active) return
    active.clear()
    active.player = -1
  },
  update(ctx) {
    if (!active) return
    if (ctx.phase !== 'play') {
      if (active.player !== -1) {
        active.clear()
        active.player = -1
      }
      return
    }
    // The diagnostic snapshot builds a move list. Only read it once on entering play.
    if (active.player === -1) active.player = ctx.hook<{ me?: { id: number } }>('trial2Info').me?.id ?? -2
  },
}

export default plugin

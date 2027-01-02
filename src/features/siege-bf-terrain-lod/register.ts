import { Stage3, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld, type Tier } from '../../bases/integration/stage3/siege-world.ts'
import type { FeaturePlugin } from '../types.ts'
import type { Landscape, Row } from './field.ts'

interface March {
  h: Stage3Host
  world: SiegeWorld
  followers: { works?: { rows: Row[] }[] }[]
}

const plugin: FeaturePlugin = {
  id: 'siege-bf-terrain-lod',
  label: 'Battlefield roads and wooded hills',
  modes: ['siege'],
  mount(ctx) {
    const stage = Stage3.prototype
    const world = SiegeWorld.prototype
    const { init, ready } = stage
    const { dispose, setTier } = world
    const fields = new Map<SiegeWorld, { tier: Tier; pending?: Promise<void>; art?: Landscape }>()
    let active = true
    // By the end of init the approach has moved, the works have joined the
    // march, and the world has built its roads. Finish before shader warm-up.
    const start = stage.init = function (this: Stage3) {
      init.call(this)
      if (!active || this.side !== 'attacker' || ctx.mode !== 'siege') return
      const { world: w, followers, h } = this as unknown as March
      fields.set(w, { tier: h.tier() })
      const entry = fields.get(w)!
      entry.pending = import('./field.ts').then(({ Landscape }) => {
        if (fields.get(w) !== entry || ctx.mode !== 'siege') return
        const rows = followers.flatMap(f => f.works?.flatMap(work => work.rows) ?? [])
        entry.art = new Landscape(w.root, h, this.match, rows, entry.tier)
      }).catch(e => console.warn('Siege landscape unavailable', e))
    }
    const wait = stage.ready = async function (this: Stage3) {
      const w = (this as unknown as March).world
      await Promise.all([ready.call(this), fields.get(w)?.pending])
    }
    const quality = world.setTier = function (this: SiegeWorld, tier: Tier) {
      setTier.call(this, tier)
      const entry = fields.get(this)
      if (entry) {
        entry.tier = tier
        entry.art?.setTier(tier)
      }
    }
    const end = world.dispose = function (this: SiegeWorld) {
      fields.get(this)?.art?.dispose()
      fields.delete(this)
      dispose.call(this)
    }
    return () => {
      active = false
      if (stage.init === start) stage.init = init
      if (stage.ready === wait) stage.ready = ready
      if (world.setTier === quality) world.setTier = setTier
      if (world.dispose === end) world.dispose = dispose
      for (const entry of fields.values()) entry.art?.dispose()
      fields.clear()
    }
  },
}
export default plugin

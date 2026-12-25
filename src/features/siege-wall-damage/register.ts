// Progressive siege wall damage, pooled impact debris/dust, fire embers, and Defend repair visuals.
// Auto-discovered by src/features/registry.ts. Adds zero HUD buttons and lazy-loads 3D visuals on demand.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { SiegeWallDamageVisuals } from './visuals.ts'

type VisualsModule = Pick<typeof import('./visuals.ts'), 'openCityRaidVisuals' | 'openSiegeMatchVisuals'>

export function createSiegeWallDamage(
  load: () => Promise<VisualsModule> = () => import('./visuals.ts'),
): FeaturePlugin {
  let mounted: object | null = null
  let mod: VisualsModule | null = null
  let loading = false
  let retryWait = 0
  let target: CityDefense | SiegeMatch | null = null
  let visuals: SiegeWallDamageVisuals | null = null

  const detach = (): void => {
    const prev = visuals
    visuals = null
    target = null
    prev?.dispose()
  }

  const fetchVisuals = (): void => {
    loading = true
    const token = mounted
    load()
      .then((m) => {
        if (mounted === token) mod = m
      })
      .catch((err) => {
        retryWait = 5
        console.warn('siege-wall-damage visuals could not be loaded; will retry.', err)
      })
      .finally(() => {
        loading = false
      })
  }

  const findActiveTarget = (ctx: FeatureContext): CityDefense | SiegeMatch | null => {
    if (ctx.mode === 'siege') {
      return ctx.phase === 'menu' ? null : ctx.hook<SiegeMatch | null>('siegeMatch')
    }
    if (ctx.mode === 'city' || ctx.mode === 'base') {
      const raid = ctx.hook<CityDefense | null>('cityRaid')
      return raid?.group.parent ? raid : null
    }
    return null
  }

  return {
    id: 'siege-wall-damage',
    label: 'Siege wall damage',

    mount() {
      mounted = {}
      return () => {
        detach()
        mounted = null
        mod = null
      }
    },

    update(ctx, dt) {
      const active = findActiveTarget(ctx)
      if (target && active !== target) detach()
      if (!active) return
      if (!mod) {
        retryWait -= dt
        if (!loading && retryWait <= 0) fetchVisuals()
        return
      }
      if (!visuals) {
        try {
          visuals =
            ctx.mode === 'siege'
              ? mod.openSiegeMatchVisuals(active as SiegeMatch, ctx.scene)
              : mod.openCityRaidVisuals(active as CityDefense)
          target = active
        } catch (err) {
          console.warn('siege-wall-damage disabled for this session:', err)
          target = active
          return
        }
      }
      visuals.update(dt, getSettings().reduceMotion)
    },

    onModeChange(_ctx, mode) {
      if (mode !== 'siege' && mode !== 'city' && mode !== 'base') detach()
    },
  }
}

export default createSiegeWallDamage()

// Combat & Siege: the combat and defence modules of `src/bases/city-expansion/` over one-on-one matches and the raid on the
// walkable city. The host calls `mount` once, `update` every frame with real seconds, and `onModeChange` when it changes
// mode; what `ctx` may hold is `CombatSiegeContext` (host.ts). Until there is a fight this file is all that is loaded.
import { gameOf, isDuel, raidOf } from './host.ts'
import type { CombatSiege } from './runtime.ts'
import type { FeaturePlugin } from './types.ts'

export type { FeaturePlugin } from './types.ts'
export type { CombatSiegeContext } from './host.ts'

let feature: CombatSiege | null = null
let loading: Promise<void> | null = null
let mounted = 0

/** Is there anything for this feature to do? Looked at every frame, so it only looks. */
export function fightOn(ctx: unknown): boolean {
  const game = gameOf(ctx)
  return !!raidOf(ctx)?.group?.parent || (!!game && isDuel(game.mode.id) && (game.phase === 'play' || game.phase === 'intro'))
}

/** The rest of it. Resolves when it can work; a load that failed (no network) is tried again by the next fight. */
export function load(): Promise<void> {
  const mine = mounted
  return (loading ??= import('./runtime.ts').then(({ CombatSiege }) => {
    if (mine === mounted) feature = new CombatSiege()
  }).catch((e) => {
    console.warn('combat-siege could not be loaded:', e)
    loading = null
  }))
}

/** What runs now, for scripts and tests. */
export const running = (): CombatSiege | null => feature

function unmount(): void {
  mounted++
  feature?.end()
  feature = loading = null
}

let live = false

const plugin: FeaturePlugin = {
  id: 'combat-siege',
  label: 'Combat & Siege',

  mount() {
    unmount()
    live = true
    const mine = mounted
    return () => {
      // (an old clean-up must not take down a later mount)
      if (mine !== mounted) return
      live = false
      unmount()
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (feature) feature.update(ctx, dt)
    else if (!loading && fightOn(ctx)) void load()
  },

  // the next frame looks for itself what is being played now
  onModeChange() {
    feature?.end()
  },
}

export default plugin

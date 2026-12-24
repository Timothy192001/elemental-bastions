// Siege commander orders: a command bar for the raid on the walkable city ("Defend"), in place of its Orders button.
// The raid is found through the hook `cityRaid`; a new one (Defend again) gets a new bar. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CommandBar } from './bar.ts'
import { Commander } from './commander.ts'

let on: { raid: CityDefense; commander: Commander; bar: CommandBar } | null = null

function leave(): void {
  const was = on
  on = null
  was?.bar.dispose()
  was?.commander.dispose()
}

function find(ctx: FeatureContext): CityDefense | null {
  const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
  // (one without a page, or already taken down, has no place for a bar)
  return raid?.walls.hud?.root.parentElement ? raid : null
}

/** On the window from the start, so before the city's own: Q and the digits are the bar's while there is one. */
const key = (e: KeyboardEvent): void => {
  if (!on?.bar.key(e)) return
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'siege-commander-orders',
  label: 'Siege commander orders',

  mount() {
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      leave()
    }
  },

  update(ctx, dt) {
    const raid = find(ctx)
    if (raid !== (on?.raid ?? null)) {
      leave()
      if (raid) {
        const commander = new Commander(raid)
        on = { raid, commander, bar: new CommandBar(raid.walls.hud!.root, raid.walls.faction, commander) }
      }
    }
    on?.commander.update()
    on?.bar.update(dt)
  },
}

export default plugin

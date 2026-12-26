// The enemy's banner: in an Attack siege one stands inside the War Gate. The hero holds the ground round it for a few seconds,
// the player's own goes up in its place, and the squads near it are faster and strike harder for a while. How it stands is
// one line in the Orders drawer; no button is added. README.md.
import { joinSieges } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { BannerLook, paintCloths } from './look.ts'
import { BannerRow, CSS } from './row.ts'
import { BannerSiege } from './siege.ts'

interface On {
  siege: BannerSiege
  look: BannerLook
  row: BannerRow
  /** the game has shown it (a siege is told of while it is still being built) */
  seen: boolean
}
let on: On | null = null

function end(): void {
  const was = on
  on = null
  was?.row.dispose()
  was?.look.dispose()
  was?.siege.dispose()
}

const plugin: FeaturePlugin = {
  id: 'faction-banner-capture',
  label: 'Banner capture',

  mount(ctx: FeatureContext) {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    const leave = joinSieges((m) => {
      end()
      if (m.o.player !== 'attacker') return null
      const siege = new BannerSiege(m)
      const look = new BannerLook(m.o.attacker, siege.at, surfaceAt, paintCloths(m.o.defender, m.o.attacker))
      ctx.scene.add(look.group)
      on = { siege, look, row: new BannerRow(), seen: false }
      return siege
    })
    return () => {
      leave()
      end()
      style.remove()
    }
  },

  update(ctx, dt) {
    if (!on) return
    if (ctx.mode !== 'siege' || ctx.hook('siegeMatch') !== on.siege.match) {
      if (on.seen) end()
      return
    }
    on.seen = true
    const { clock, squads } = on.siege
    on.look.draw(clock, ctx.paused ? 0 : dt, getSettings().reduceMotion)
    on.row.update(dt, clock, squads)
  },
}

export default plugin

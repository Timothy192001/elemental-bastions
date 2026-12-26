// Siege champions: in the War Gate's sieges, Attack and Defend, the enemy's champion comes with the third wave: the Tide
// Warden, the Stone Colossus, the Flame Warlord or the Gale Tempest. Its heavy strikes are told on the ground, and its health
// stands in the bar the match already has. Nothing is added to the page. See README.md.
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { ChampionBody } from './body.ts'
import { Encounter } from './encounter.ts'

/**
 * Phones leave the bar across the top out (`phone-hud.ts`: five heroes and a warlord were too much there). While a champion
 * stands it is shown there too, under the announcer's line, clear of the siege's orders, status and map.
 */
const SHOWN = 'eb-siege-champion'
const CSS = `
body.eb-phone.${SHOWN} #ebw-bar:not([hidden]) { display: block !important; top: calc(max(8px, env(safe-area-inset-top)) + 82px); width: min(300px, 40vw); }
@media (max-width: 830px) and (orientation: landscape) {
  body.eb-phone.${SHOWN} #ebw-bar:not([hidden]) { top: calc(max(8px, env(safe-area-inset-top)) + 112px); }
}
@media (orientation: portrait) {
  body.eb-phone.${SHOWN} #ebw-bar:not([hidden]) { top: calc(max(8px, env(safe-area-inset-top)) + 182px); width: min(300px, 76vw); }
  body.eb-phone.${SHOWN} #ebw-bar .ebw-name { font-size: 11px; }
}
`

let now: Encounter | null = null
let body: ChampionBody | null = null
/** the page knows of a champion */
let shown = false

function end(): void {
  now?.dispose()
  body?.dispose()
  now = body = null
  shown = false
  document.body.classList.remove(SHOWN)
}

/** The bar across the top shows whoever `Stage3.foe` names: the champion, while one stands. Returns what takes it back. */
function nameFoe(): () => void {
  const was = Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')!
  const get = function (this: Stage3): Stage3['foe'] {
    return (now?.match === this.match ? now.foe : null) ?? was.get!.call(this)
  }
  Object.defineProperty(Stage3.prototype, 'foe', { ...was, get })
  return () => {
    if (Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')?.get === get) Object.defineProperty(Stage3.prototype, 'foe', was)
  }
}

/** Without its body it does not come, and the siege is as it was. */
function dress(ctx: FeatureContext, mine: Encounter): void {
  import('./body.ts').then(async ({ ChampionBody }) => {
    if (now !== mine) return
    const b = new ChampionBody(ctx.scene, mine.faction)
    await b.ready(ctx.renderer, ctx.camera, ctx.scene).catch((e) => console.warn('siege-champions: compiled when first drawn.', e))
    if (now === mine) body = b
    else b.dispose()
  }).catch((e) => console.warn('siege-champions: no champion in this siege.', e))
}

const plugin: FeaturePlugin = {
  id: 'siege-champions',
  label: 'Siege champions',

  mount(ctx) {
    const leave = joinSieges((m) => {
      end()
      if (!m.o.player) return null
      now = new Encounter(m, m.o.player, (setup) => body?.begin(setup) ?? null, () => (ctx.player()?.y ?? 0) > 0.5)
      dress(ctx, now)
      return now
    })
    const unname = nameFoe()
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    return () => {
      leave()
      unname()
      style.remove()
      end()
    }
  },

  update(ctx) {
    if (now && ctx.hook('siegeMatch') !== now.match) end()
    const stands = !!now?.foe
    if (stands !== shown) document.body.classList.toggle(SHOWN, (shown = stands))
  },
}

export default plugin

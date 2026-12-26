// War Horn: one more tile in the Orders drawer of Attack and Defend. The hero blows the faction's horn, a wave runs out over
// the ground, and the squads it reaches are faster and strike harder for ten seconds under banners with a glowing trim.
// Nothing is on the page while the drawer is shut. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { RallyLook, type Floor } from './look.ts'
import { RaidRally } from './raid.ts'
import type { Rally } from './rules.ts'
import { SiegeRally } from './siege.ts'
import { WarHorn } from './sound.ts'
import { CSS, HornTile } from './tile.ts'

interface Battle {
  /** the raid or the siege it belongs to */
  of: object
  /** the game has shown it (a siege is told of while it is still being built) */
  seen: boolean
  rally: Rally
  look: RallyLook
  tile: HornTile
}
type Kind = 'siege' | 'raid'

const on: Record<Kind, Battle | null> = { siege: null, raid: null }
let horn: WarHorn | null = null
let game: FeatureContext | null = null

function end(kind: Kind): void {
  const was = on[kind]
  on[kind] = null
  was?.tile.dispose()
  was?.look.dispose()
  was?.rally.dispose()
}

function begin(kind: Kind, of: object, faction: FactionId, rally: Rally, floor: Floor): RallyLook {
  end(kind)
  const look = new RallyLook(faction, floor)
  const tile = new HornTile(() => {
    const no = rally.call()
    if (no === null && game) horn?.sound(faction, getSettings(), game.hook<{ muted: boolean }>('audioDebug').muted)
    return no
  })
  on[kind] = { of, seen: kind === 'raid', rally, look, tile }
  return look
}

function raidOf(ctx: FeatureContext): CityDefense | null {
  // (a base screen may lie over the raid for a while: it is still the same one)
  const raid = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

function show(b: Battle, dt: number): void {
  b.look.draw(b.rally, getSettings().reduceMotion)
  b.tile.update(dt, b.rally)
}

/** On the window from the start, so before the battle's own. Only while the drawer is open. */
const key = (e: KeyboardEvent): void => {
  if (e.code !== 'KeyR' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || game?.paused) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  const tile = [on.siege, on.raid].find((b) => b?.tile.open)?.tile
  if (!tile || document.querySelector('[aria-modal=true]:not([hidden])')?.checkVisibility()) return
  tile.press()
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'war-gate-rally-horn',
  label: 'War Horn',

  mount(ctx) {
    game = ctx
    horn = new WarHorn()
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    window.addEventListener('keydown', key, true)
    // asked as a siege is built, behind the loading screen: so wave and banners are compiled with everything else
    const leave = joinSieges((m) => {
      if (!m.o.player) return null
      const rally = new SiegeRally(m)
      ctx.scene.add(begin('siege', m, m.o[m.o.player], rally, surfaceAt).group)
      return rally
    })
    return () => {
      leave()
      end('siege')
      end('raid')
      window.removeEventListener('keydown', key, true)
      style.remove()
      horn?.dispose()
      horn = game = null
    }
  },

  update(ctx, dt) {
    if (on.siege) {
      const m = ctx.mode === 'siege' ? ctx.hook<SiegeMatch | null>('siegeMatch') : null
      if (m === on.siege.of) {
        on.siege.seen = true
        show(on.siege, dt)
      } else if (on.siege.seen) end('siege')
    }
    if (!on.raid && ctx.mode !== 'city') return
    const raid = raidOf(ctx)
    if (on.raid && on.raid.of !== raid) end('raid')
    if (!raid) return
    if (!on.raid) {
      const { space, faction } = raid.walls
      const rally = new RaidRally(raid)
      const { group } = begin('raid', raid, faction, rally, (x, z, y) => space.floorAt(x, z, y))
      group.userData.info = () => rally.info()
      raid.group.add(group)
    }
    show(on.raid!, dt)
  },
}

export default plugin

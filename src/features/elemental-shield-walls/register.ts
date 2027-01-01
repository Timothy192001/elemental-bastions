// Elemental shield walls: whoever defends and is told to hold the line in the Orders drawer raises a wall of their element,
// which stops a few of the shots that come at it and fades. The Hold Line tile says how it stands. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ShieldLook } from './look.ts'
import { RaidShields } from './raid.ts'
import type { Shielded } from './rules.ts'
import { SiegeShields } from './siege.ts'
import { CSS, HoldTile } from './tile.ts'

interface Battle {
  /** the raid or the siege it belongs to */
  of: object
  /** the game has shown it (a siege is told of while it is still being built) */
  seen: boolean
  shields: Shielded
  look: ShieldLook
  tile: HoldTile
}
type Kind = 'siege' | 'raid'

const on: Record<Kind, Battle | null> = { siege: null, raid: null }
let game: FeatureContext | null = null

function end(kind: Kind): void {
  const was = on[kind]
  on[kind] = null
  was?.tile.dispose()
  was?.look.dispose()
  was?.shields.dispose()
}

function begin(kind: Kind, of: object, faction: FactionId, shields: Shielded): ShieldLook {
  end(kind)
  const look = new ShieldLook(faction)
  on[kind] = { of, seen: kind === 'raid', shields, look, tile: new HoldTile(`ebod-${kind}`) }
  return look
}

function raidOf(ctx: FeatureContext): CityDefense | null {
  // (a base screen may lie over the raid for a while: it is still the same one)
  const raid = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

function show(b: Battle, dt: number): void {
  // (a frame after the press: the drawer has passed the order on by then, or it was refused)
  if (b.tile.take()) b.shields.hold()
  b.look.draw(b.shields.walls, getSettings().reduceMotion)
  b.tile.update(dt, b.shields.walls)
}

/** The drawer's own key for Hold Line is only listened to here, never held back: the raid takes it with the drawer shut. */
const key = (e: KeyboardEvent): void => {
  if (e.code !== 'Digit2' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || game?.paused) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  const tile = on.siege?.tile.open ? on.siege.tile : on.raid?.tile.there ? on.raid.tile : null
  if (!tile || document.querySelector('[aria-modal=true]:not([hidden])')?.checkVisibility()) return
  tile.press()
}

const plugin: FeaturePlugin = {
  id: 'elemental-shield-walls',
  label: 'Elemental shield walls',

  mount(ctx) {
    game = ctx
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    window.addEventListener('keydown', key, true)
    // asked as a siege is built, behind the loading screen: so the walls are compiled with everything else
    const leave = joinSieges((m) => {
      if (m.o.player !== 'defender') return null
      const shields = new SiegeShields(m, surfaceAt)
      ctx.scene.add(begin('siege', m, m.o.defender, shields).mesh)
      return shields
    })
    return () => {
      leave()
      end('siege')
      end('raid')
      window.removeEventListener('keydown', key, true)
      style.remove()
      game = null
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
      const shields = new RaidShields(raid)
      const { mesh } = begin('raid', raid, raid.walls.faction, shields)
      mesh.userData.info = () => shields.info()
      raid.group.add(mesh)
    }
    show(on.raid!, dt)
  },
}

export default plugin

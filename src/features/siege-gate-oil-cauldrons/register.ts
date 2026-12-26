// Gate cauldrons: two vats of boiling oil, or of what the faction boils, on cranes over the War Gate while a base is
// defended, in the raid on the walkable city and in a base siege. One more tile in the Orders drawer pours them; a crowd of
// three at the gate is poured on unasked. Nothing is on the page while the drawer is shut. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { plumes } from '../../game/plumes.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CauldronLooks, type LookOptions } from './looks.ts'
import { RaidFront } from './raid.ts'
import type { Cauldrons } from './rules.ts'
import { SiegeFront } from './siege.ts'
import { CSS, CauldronTile } from './tile.ts'

interface Hung<F> {
  front: F
  looks: CauldronLooks
  tile: CauldronTile
  /** the game has shown it (a siege is told of while it is still being built) */
  seen: boolean
}

let siege: Hung<SiegeFront> | null = null
let raid: Hung<RaidFront> | null = null
/** a raid they could not be hung in: left alone, not tried again each frame */
let given: CityDefense | null = null
let game: FeatureContext | null = null

function hang<F extends { vats: Cauldrons }>(front: F, o: LookOptions): Hung<F> {
  return { front, looks: new CauldronLooks(front.vats, o), tile: new CauldronTile(front.vats), seen: false }
}

function endSiege(): void {
  siege?.tile.dispose()
  siege?.looks.dispose()
  siege = null
}

function endRaid(): void {
  raid?.tile.dispose()
  raid?.looks.dispose()
  raid?.front.dispose()
  raid = null
}

function raidOf(ctx: FeatureContext): CityDefense | null {
  // (a base screen may lie over the raid for a while: it is still the same one)
  const found = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return found?.group.parent ? found : null
}

function begin(on: CityDefense): void {
  let front: RaidFront | null = null
  try {
    front = new RaidFront(on)
    const { cards, shadows } = front
    raid = hang(front, { ground: on.walls.space.ground, lift: 0.17, shadows, cards: () => cards })
    raid.looks.group.userData.info = () => ({ pours: front!.vats.pours, unasked: front!.vats.unasked, since: front!.vats.since, crowd: front!.crowd() })
    on.group.add(raid.looks.group)
  } catch (e) {
    front?.dispose()
    given = on
    console.warn('siege-gate-oil-cauldrons: none in this raid.', e)
  }
}

/** On the window from the start, so before the battle's own. Only while the drawer is open. */
const key = (e: KeyboardEvent): void => {
  if (e.code !== 'KeyY' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || game?.paused) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  const tile = siege?.tile.open ? siege.tile : raid?.tile.open ? raid.tile : null
  if (!tile || document.querySelector('[aria-modal=true]:not([hidden])')?.checkVisibility()) return
  tile.press()
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'siege-gate-oil-cauldrons',
  label: 'Gate cauldrons',

  mount(ctx) {
    game = ctx
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    window.addEventListener('keydown', key, true)
    // asked as a siege is built, behind the loading screen: so all of it is compiled with everything else
    const leave = joinSieges((m) => {
      endSiege()
      if (m.o.player !== 'defender') return null
      siege = hang(new SiegeFront(m), { ground: surfaceAt, lift: 0.07, shadows: true, cards: plumes })
      ctx.scene.add(siege.looks.group)
      return siege.front
    })
    return () => {
      leave()
      endSiege()
      endRaid()
      window.removeEventListener('keydown', key, true)
      style.remove()
      game = given = null
    }
  },

  update(ctx, dt) {
    if (siege) {
      if (ctx.mode === 'siege' && ctx.hook<SiegeMatch | null>('siegeMatch') === siege.front.match) {
        siege.seen = true
        siege.looks.draw(siege.front.standing)
        siege.tile.update(dt)
      } else if (siege.seen) endSiege()
    }
    if (!raid && ctx.mode !== 'city') return
    const now = raidOf(ctx)
    if (raid && raid.front.defense !== now) endRaid()
    if (now && !raid && now !== given) begin(now)
    if (!raid) return
    raid.looks.draw(true)
    raid.tile.update(dt)
  },
}

export default plugin

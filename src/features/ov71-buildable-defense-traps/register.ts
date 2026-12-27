// OV-71, buildable defense traps: ember mines, frost snares and stone spikes that a defender lays wherever they like, on the
// road before the walkable city's War Gate (Defend) and on the ground before the wall in a base siege. They are picked in the
// Orders drawer and laid by a tap on the ground; nothing of this is on the screen besides. The rest is loaded with the first
// such fight. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { joinSieges, type Followers, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Front } from './front.ts'
import type { TrapHand } from './hand.ts'
import type { SiegeFront } from './siege.ts'

const load = () => Promise.all([import('./hand.ts'), import('./raid.ts'), import('./siege.ts')])
type Code = Awaited<ReturnType<typeof load>>

let code: Code | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
let mounted: object | null = null
/** the fight there is, the traps in it, and whoever lays them */
let fight: CityDefense | SiegeMatch | null = null
let front: Front | null = null
let hand: TrapHand | null = null
/** the siege that the player defends, from its walk-up on */
let siege: { match: SiegeMatch; front: SiegeFront | null } | null = null

function end(): void {
  hand?.dispose()
  front?.dispose()
  if (siege && siege.front === front) siege.front = null
  hand = front = fight = null
}

function fetchCode(): void {
  loading = true
  const mine = mounted
  load().then((c) => {
    if (mounted === mine) code = c
  }).catch((e) => {
    wait = 5
    console.warn('ov71-buildable-defense-traps could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

/** The raid or the siege to lay traps in now. */
function fightNow(ctx: FeatureContext): CityDefense | SiegeMatch | null {
  if (ctx.mode === 'siege') {
    if (siege && ctx.hook('siegeMatch') !== siege.match) siege = null
    return siege?.match ?? null
  }
  // (a base screen may lie over the raid for a while: it is still the same one)
  const raid = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

function begin(ctx: FeatureContext, on: CityDefense | SiegeMatch, c: Code): void {
  const [{ TrapHand }, { RaidFront }, { SiegeFront }] = c
  fight = on
  try {
    if (siege && on === siege.match) front = siege.front = new SiegeFront(siege.match, ctx.scene, surfaceAt, ctx.renderer.shadowMap.enabled)
    else front = new RaidFront(on as CityDefense)
    hand = new TrapHand(front)
  } catch (e) {
    end()
    // (left alone, not tried again each frame)
    fight = on
    console.warn('ov71-buildable-defense-traps is off for this fight.', e)
  }
}

/** On the window from the start, so before the game's own. */
const key = (e: KeyboardEvent): void => {
  if (!hand || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  if (!hand.key(e.code)) return
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'ov71-buildable-defense-traps',
  label: 'Buildable defense traps',
  modes: ['city', 'base', 'siege'],

  mount() {
    mounted = {}
    const leave = joinSieges((match): Followers | null => {
      if (match.o.player !== 'defender') return null
      const mine = (siege = { match, front: null as SiegeFront | null })
      return { figures: [], step: (dt) => mine.front?.step(dt) }
    })
    window.addEventListener('keydown', key, true)
    return () => {
      leave()
      window.removeEventListener('keydown', key, true)
      end()
      mounted = siege = code = null
    }
  },

  update(ctx, dt) {
    const now = fightNow(ctx)
    if (now !== fight) end()
    if (!now) return
    if (!code) {
      wait -= dt
      if (!loading && wait <= 0) fetchCode()
      return
    }
    if (!fight) begin(ctx, now, code)
    if (!front || !hand) return
    hand.update(ctx.paused ? 0 : dt)
    front.looks.update(front.field, Math.min(0.1, front.spent()), ctx.paused ? 0 : dt)
  },
}

export default plugin

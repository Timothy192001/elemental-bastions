// Upgrades for the wall cannons: bought on the War Room's Cannons page, seen and felt on the walls in the raid on the
// walkable city ("Defend"). Until the city is entered this file is all that is loaded. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { RaidBattery } from './battery.ts'
import type { CannonShop } from './shop.ts'

type Shop = typeof import('./shop.ts')
type Battery = typeof import('./battery.ts')

let mounted: object | null = null
let shopCode: Shop | null = null
let batteryCode: Battery | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
let shop: CannonShop | null = null
let battery: RaidBattery | null = null
/** the raid that has been looked at: it keeps the cannons it began with */
let seen: CityDefense | null = null
let rooms: HTMLCollectionOf<Element> | null = null

function leaveRaid(): void {
  battery?.dispose()
  battery = seen = null
}

function leave(): void {
  leaveRaid()
  shop?.dispose()
  shop = null
}

function fetchCode(): void {
  loading = true
  const mine = mounted
  Promise.all([import('./shop.ts'), import('./battery.ts')]).then(([s, b]) => {
    if (mounted === mine) [shopCode, batteryCode] = [s, b]
  }).catch((e) => {
    wait = 5
    console.warn('wall-cannon-upgrades could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

function enter(raid: CityDefense, code: { shop: Shop; battery: Battery }): void {
  seen = raid
  const arsenal = code.shop.loadArsenal(raid.walls.faction)
  // (nothing bought: the raid is left as it is)
  if (arsenal.cannons.every((c) => c.tier === 1)) return
  try {
    battery = new code.battery.RaidBattery(raid, arsenal)
  } catch (e) {
    console.warn('wall-cannon-upgrades is off for this raid.', e)
  }
}

/** What runs now, for scripts. */
export const running = (): { battery: ReturnType<RaidBattery['info']> | null; page: boolean } => ({ battery: battery?.info() ?? null, page: !!shop?.page?.open })

const plugin: FeaturePlugin = {
  id: 'wall-cannon-upgrades',
  label: 'Wall cannon upgrades',

  mount() {
    mounted = {}
    rooms = document.getElementsByClassName('ebwr-root')
    return () => {
      leave()
      mounted = rooms = shopCode = batteryCode = null
    }
  },

  update(ctx: FeatureContext, dt) {
    if (ctx.mode !== 'city') return
    if (!shopCode || !batteryCode) {
      wait -= dt
      if (!loading && wait <= 0) fetchCode()
      return
    }
    shop ??= new shopCode.CannonShop()
    shop.update((rooms?.[0] as HTMLElement | undefined) ?? null, () => ctx.hook<{ faction: FactionId } | null>('cityInfo')?.faction ?? null)
    const raid = ctx.hook<CityDefense | null>('cityRaid')
    if (raid === seen) return
    leaveRaid()
    if (raid?.group.parent) enter(raid, { shop: shopCode, battery: batteryCode })
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') leave()
  },
}

export default plugin

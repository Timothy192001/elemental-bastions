// What other features add to a raid, read from their own numbers so that the report tells the truth. They are asked for by
// path: a folder that is gone, or no longer has what is read here, leaves its part out and the raid's own numbers stand.
import { waveOrder } from '../../bases/city-expansion/siege-wave-director/waveTemplates.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import type { SoldierOrder } from '../../bases/city-expansion/wall-defense/soldierOrders.ts'
import type { Siblings } from './forecast.ts'

const found: Readonly<Record<string, () => Promise<unknown>>> = import.meta.env
  ? import.meta.glob(['../combat-siege/adapters/waves.ts', '../upper-wall-tactics/assault.ts', '../siege-commander-orders/orders.ts', '../siege-champion-bosses/rules.ts', '../siege-ram-catapult/raid.ts', '../orders-drawer/rules.ts'])
  : {}

interface Waves { WAVES?: { level: number }; muster?: (wave: number, plan: { kind: string }, ease: number) => ReturnType<NonNullable<Siblings['muster']>>['men'] }
interface Assault { ASSAULT?: { waves?: Siblings['climbs'] } }
interface Orders { COMMANDS?: Siblings['orders'] }
/** The one Orders button, whose drawer hides the older bar: its names and keys are the ones that are seen. */
interface Drawer { TILES?: { raid?: readonly { id: string; name: string }[] }; raidOrder?: (id: string, now: null) => SoldierOrder }
interface Champions { rankOf?: (wave: number, waves?: number) => number | null }
interface Train { raidTrebuchets?: Siblings['trebuchets'] }

/** `modules`: the six by path, as `import.meta.glob` gives them (a test hands in its own). */
export async function siblings(modules = found): Promise<Siblings> {
  const get = async <T>(path: string): Promise<T | null> => {
    try {
      return ((await modules[path]?.()) as T | undefined) ?? null
    } catch {
      // (no network: the report goes without)
      return null
    }
  }
  const [waves, assault, orders, champions, train, drawer] = await Promise.all([
    get<Waves>('../combat-siege/adapters/waves.ts'), get<Assault>('../upper-wall-tactics/assault.ts'), get<Orders>('../siege-commander-orders/orders.ts'),
    get<Champions>('../siege-champion-bosses/rules.ts'), get<Train>('../siege-ram-catapult/raid.ts'), get<Drawer>('../orders-drawer/rules.ts'),
  ])
  const out: Siblings = {}
  if (waves?.WAVES && waves.muster) {
    const kinds = waveOrder(waves.WAVES.level)
    const { muster } = waves
    // (its answer to how a wave went is not known yet: each as planned)
    if (kinds.length === RAID.waves) out.muster = (wave) => ({ men: muster(wave, { kind: kinds[wave - 1] }, 1), champion: kinds[wave - 1] === 'champion' })
  }
  // (a shorter raid has another order of waves, and its last one is led all the same)
  const rankOf = champions?.rankOf
  if (waves?.WAVES || rankOf) out.leads = (wave) => (!!waves?.WAVES && wave === RAID.waves) || (rankOf?.(wave) ?? null) !== null
  if (typeof train?.raidTrebuchets === 'function') out.trebuchets = (wave) => train.raidTrebuchets!(wave)
  if (Array.isArray(assault?.ASSAULT?.waves)) out.climbs = assault.ASSAULT.waves
  const raidOrder = drawer?.raidOrder
  if (raidOrder && Array.isArray(drawer?.TILES?.raid)) out.orders = drawer.TILES.raid.map((t) => ({ order: raidOrder(t.id, null), name: t.name }))
  else if (Array.isArray(orders?.COMMANDS)) out.orders = orders.COMMANDS
  return out
}

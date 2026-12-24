// What other features add to a raid, read from their own numbers so that the report tells the truth. They are asked for by
// path: a folder that is gone, or no longer has what is read here, leaves its part out and the raid's own numbers stand.
import { waveOrder } from '../../bases/city-expansion/siege-wave-director/waveTemplates.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import type { Siblings } from './forecast.ts'

const found: Readonly<Record<string, () => Promise<unknown>>> = import.meta.env
  ? import.meta.glob(['../combat-siege/adapters/waves.ts', '../upper-wall-tactics/assault.ts', '../siege-commander-orders/orders.ts'])
  : {}

interface Waves { WAVES?: { level: number }; muster?: (wave: number, plan: { kind: string }, ease: number) => ReturnType<NonNullable<Siblings['muster']>>['men'] }
interface Assault { ASSAULT?: { waves?: Siblings['climbs'] } }
interface Orders { COMMANDS?: Siblings['orders'] }

/** `modules`: the three by path, as `import.meta.glob` gives them (a test hands in its own). */
export async function siblings(modules = found): Promise<Siblings> {
  const get = async <T>(path: string): Promise<T | null> => {
    try {
      return ((await modules[path]?.()) as T | undefined) ?? null
    } catch {
      // (no network: the report goes without)
      return null
    }
  }
  const [waves, assault, orders] = await Promise.all([
    get<Waves>('../combat-siege/adapters/waves.ts'), get<Assault>('../upper-wall-tactics/assault.ts'), get<Orders>('../siege-commander-orders/orders.ts'),
  ])
  const out: Siblings = {}
  if (waves?.WAVES && waves.muster) {
    const kinds = waveOrder(waves.WAVES.level)
    const { muster } = waves
    // (its answer to how a wave went is not known yet: each as planned)
    if (kinds.length === RAID.waves) out.muster = (wave) => ({ men: muster(wave, { kind: kinds[wave - 1] }, 1), champion: kinds[wave - 1] === 'champion' })
  }
  if (Array.isArray(assault?.ASSAULT?.waves)) out.climbs = assault.ASSAULT.waves
  if (Array.isArray(orders?.COMMANDS)) out.orders = orders.COMMANDS
  return out
}

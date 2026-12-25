// Where the champion is found: `combat-siege` leads one into the last wave, and the raid itself only knows a stand-in for
// it. Asked for by path: if that folder is gone, or no longer has what is read here, there is no champion for this feature,
// and whatever bar the champion has of its own stays as it is.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { ChampionNow } from './rules.ts'

interface CombatSiege {
  running?: () => { stage: { arena: { defense?: unknown }; adapters: readonly { id: string; boss?: { fight: ChampionNow } | null }[] } | null } | null
}

const found: Readonly<Record<string, unknown>> = import.meta.env ? import.meta.glob('../combat-siege/register.ts', { eager: true }) : {}

/** `modules`: by path, as `import.meta.glob` gives them (a test hands in its own). Looked at every frame: it only looks. */
export function championOf(raid: CityDefense, modules = found): ChampionNow | null {
  const stage = (modules['../combat-siege/register.ts'] as CombatSiege | undefined)?.running?.()?.stage
  if (!stage || stage.arena.defense !== raid) return null
  for (const a of stage.adapters) if (a.id === 'siege-champion') return a.boss?.fight ?? null
  return null
}

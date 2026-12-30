// What other features of the siege lend this one, asked for by path (as `defense-wave-preview/siblings.ts` does): a folder that
// is gone, or no longer has what is read here, leaves its part out, and the fighters do without.
//
// - `siege-champions`: the third wave's champion, drawn in a champion's size. In the player's attack it does not come (its
//   `Encounter.step` is held back for that one match); the elite elemental fighter leads the defenders instead.
// - `siege-enemy-hero`: the close-up body of a fighter (`HeroBody`), for the fighters nearest the camera.
// - `siege-bf-trench-lines`: the defenders' trench bays, where some of the fighters stand.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { HeroBodyClass } from './bodies.ts'
import type { Bay } from './rules.ts'

const found: Readonly<Record<string, () => Promise<unknown>>> = import.meta.env
  ? import.meta.glob(['../siege-champions/encounter.ts', '../siege-enemy-hero/body.ts', '../siege-bf-trench-lines/register.ts'])
  : {}

/** The champion's encounter, as far as it is held back here. */
export interface EncounterProto { step(this: { match: SiegeMatch }, dt: number): void }

export interface Siblings {
  encounter?: EncounterProto
  HeroBody?: HeroBodyClass
  bays?: (m: SiegeMatch) => readonly Bay[]
}

interface Champions { Encounter?: { prototype?: EncounterProto } }
interface EnemyHero { HeroBody?: HeroBodyClass }
interface Trenches { trenchSegments?: (m: SiegeMatch) => readonly Bay[] }

/** `modules`: by path, as `import.meta.glob` gives them (a test hands in its own). Never rejects. */
export async function siblings(modules: Readonly<Record<string, () => Promise<unknown>>> = found): Promise<Siblings> {
  const get = async <T>(path: string): Promise<T | null> => {
    try {
      return ((await modules[path]?.()) as T | undefined) ?? null
    } catch (e) {
      console.warn(`siege-bf-enemy-elemental-fighters: ${path} is left out.`, e)
      return null
    }
  }
  const [champions, hero, trenches] = await Promise.all([
    get<Champions>('../siege-champions/encounter.ts'), get<EnemyHero>('../siege-enemy-hero/body.ts'), get<Trenches>('../siege-bf-trench-lines/register.ts'),
  ])
  const out: Siblings = {}
  const proto = champions?.Encounter?.prototype
  if (proto && typeof proto.step === 'function') out.encounter = proto
  if (typeof hero?.HeroBody === 'function') out.HeroBody = hero.HeroBody
  const cuts = trenches?.trenchSegments
  if (typeof cuts === 'function') out.bays = (m) => cuts(m)
  return out
}

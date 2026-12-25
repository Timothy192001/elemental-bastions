// The war drums' own level. They play on the Music slider inside the feature `soundscape-wardrums`; here the volumes its
// engine is told are changed on their way in. That folder is asked for by its path: gone, there is no such channel.
import type { MixVolumes } from '../../game/mix.ts'
import { drumVolumes, readDrums, STORE_KEY } from './rules.ts'

interface Engine {
  setLevels(v: MixVolumes, muted: boolean): void
  play(id: string, recipe: unknown, group: 'music' | 'effects'): boolean
}
interface Found {
  DrumEngine?: { prototype: Engine }
  DRUMS?: { great?: unknown }
  RING?: unknown
}

const found: Readonly<Record<string, Found>> = import.meta.env
  ? import.meta.glob<Found>(['../soundscape-wardrums/engine.ts', '../soundscape-wardrums/recipes.ts'], { eager: true })
  : {}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const storage = (): Store | null => {
  try {
    return localStorage
  } catch {
    return null
  }
}

export class WarDrums {
  /** 0..1, or null: they go with the Music slider, as before anybody touched theirs */
  level: number | null = null
  readonly here: boolean
  private readonly store: Store | null
  private readonly recipes: Found
  private engine: Engine | null = null
  private readonly unwrap: () => void = () => undefined

  constructor(store = storage(), modules = found) {
    this.store = store
    try {
      this.level = readDrums(store?.getItem(STORE_KEY) ?? null)
    } catch {
      // (storage that may not be read: for this visit only)
    }
    this.recipes = modules['../soundscape-wardrums/recipes.ts'] ?? {}
    const proto = modules['../soundscape-wardrums/engine.ts']?.DrumEngine?.prototype
    this.here = typeof proto?.setLevels === 'function'
    if (!proto || !this.here) return
    const { setLevels } = proto
    const out = {} as MixVolumes
    const mine = this
    const told = (proto.setLevels = function (this: Engine, v: MixVolumes, muted: boolean): void {
      mine.engine = this
      setLevels.call(this, drumVolumes(v, mine.level, out), muted)
    })
    this.unwrap = () => {
      // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
      this.level = null
      if (proto.setLevels === told) proto.setLevels = setLevels
    }
  }

  set(level: number | null): void {
    this.level = level
    try {
      if (level === null) this.store?.removeItem(STORE_KEY)
      else this.store?.setItem(STORE_KEY, JSON.stringify({ drums: level }))
    } catch {
      // (a full or closed storage: for this visit only)
    }
  }

  /** One stroke, or one parry, at the level just set: neither is to be heard while nobody attacks. */
  sample(what: 'drums' | 'combat'): void {
    const recipe = what === 'drums' ? this.recipes.DRUMS?.great : this.recipes.RING
    if (recipe) this.engine?.play(what === 'drums' ? 'great' : 'parry', recipe, what === 'drums' ? 'music' : 'effects')
  }

  dispose(): void {
    this.unwrap()
    this.engine = null
  }
}

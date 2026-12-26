// Finds every feature by its folder and runs it: `src/features/<name>/register.ts` with a `FeaturePlugin` as its default
// export is all there is to adding one. `game.ts` calls `mount` once and `update` each frame, and is never edited for a
// feature. A feature's own `update` runs only in the modes it is for (`modesOf`). A feature that throws is
// switched off and named in the console; the game and the other features go on.
import type { FeatureContext, FeaturePlugin } from './types.ts'

/** The longest step a feature is told of, seconds (a tab that comes back). */
const LONGEST = 0.1

/** The player's base: on foot (its wall raids are fought there too), its screens over it, and somebody else's. */
const HOME = ['city', 'base', 'visit'] as const
/** The War Gate's sieges, and the raids on the city's walls, which go on under the base's screens. */
const SIEGE = ['siege', 'city', 'base'] as const
/** One against one, and the arena's teams (`isDuelMode` in src/game/modes.ts). */
const DUEL = ['duel', 'trial', 'trial2'] as const

/** Where a feature that names no `modes` of its own gets its `update`, by how its folder's name starts. */
const RULES: readonly (readonly [prefix: string, modes: readonly string[]])[] = [
  ...['arena-', 'duel-'].map((p) => [p, DUEL] as const),
  ...['siege-', 'defend-', 'gate-', 'wall-', 'war-gate-', 'large-attack-', 'army-', 'squad-'].map((p) => [p, SIEGE] as const),
  ...['base-', 'city-', 'marketplace-', 'blacksmith-', 'training-', 'open-starter-'].map((p) => [p, HOME] as const),
]

/** Features whose name says less than they do. null: every mode. */
const EXCEPTIONS: Readonly<Record<string, readonly string[] | null>> = {
  'arena-rematch-flow': [...DUEL, ...HOME], // its way back leads through the city to the Arena doors
  'arena-team-modes': [...DUEL, ...HOME, 'menu'], // the size is picked in the match setup or at the doors
  'arena-tournament-ladder': [...DUEL, ...HOME, 'menu'], // its board stands at the doors
  'duel-arena-modifiers': [...DUEL, 'menu'], // its button stands in the match setup
  'duel-practice-dummy': HOME, // it stands in the city's yard
  'city-festival-events': null, // counts the sieges that were held
  'city-skyline-vistas': null, // also draws the hills round every match's field
  'city-stations': null, // its bounties and missions watch every match
}

/** The modes in which a feature's `update` runs; null: every one. */
export function modesOf(p: Pick<FeaturePlugin, 'id' | 'modes'>): readonly string[] | null {
  if (p.modes) return p.modes
  if (p.id in EXCEPTIONS) return EXCEPTIONS[p.id]
  return RULES.find(([prefix]) => p.id.startsWith(prefix))?.[1] ?? null
}

export class FeatureRegistry {
  private readonly plugins: FeaturePlugin[] = []
  private readonly on = new Set<FeaturePlugin>()
  /** those of `on` that get an `update` in the mode that is on; made anew when it changes, so a frame matches no names */
  private readonly ticking = new Set<FeaturePlugin>()
  private readonly cleanups = new Map<FeaturePlugin, () => void>()
  private ctx: FeatureContext | null = null
  private mode = ''

  /** `found`: the modules by their path, as `import.meta.glob` gives them. */
  constructor(found: Readonly<Record<string, { default?: FeaturePlugin }>>) {
    const ids = new Set<string>()
    for (const path of Object.keys(found).sort()) {
      const plugin = found[path].default
      if (!plugin?.id) console.error(`feature ${path}: no FeaturePlugin as its default export`)
      else if (ids.has(plugin.id)) console.error(`feature ${path}: the id "${plugin.id}" is taken`)
      else {
        ids.add(plugin.id)
        this.plugins.push(plugin)
      }
    }
  }

  /** The ids of the features that run now. */
  get running(): string[] {
    return [...this.on].map((p) => p.id)
  }

  mount(ctx: FeatureContext): void {
    if (this.ctx) return
    this.ctx = ctx
    for (const p of this.plugins) {
      this.on.add(p)
      this.run(p, () => {
        const cleanup = p.mount?.(ctx)
        if (cleanup) this.cleanups.set(p, cleanup)
      })
    }
    this.tellMode(ctx)
  }

  /** Every frame, real seconds since the last one. */
  update(dt: number): void {
    const { ctx } = this
    if (!ctx) return
    const changed = ctx.mode !== this.mode
    if (changed) this.tellMode(ctx)
    const step = Math.min(LONGEST, Math.max(0, dt))
    // (the frame of a change is everybody's: many put a fight away in `update`, on seeing that it is gone)
    for (const p of changed ? this.on : this.ticking) {
      try {
        p.update?.(ctx, step)
      } catch (e) {
        this.fail(p, e)
      }
    }
  }

  /** Every feature gone again; `mount` may follow. */
  dispose(): void {
    for (const p of [...this.on]) this.drop(p)
    this.ctx = null
    this.mode = ''
  }

  private tellMode(ctx: FeatureContext): void {
    const mode = (this.mode = ctx.mode)
    for (const p of this.on) if (p.onModeChange) this.run(p, () => p.onModeChange?.(ctx, mode))
    this.ticking.clear()
    for (const p of this.on) if (p.update && (modesOf(p)?.includes(mode) ?? true)) this.ticking.add(p)
  }

  private run(p: FeaturePlugin, what: () => void): void {
    try {
      what()
    } catch (e) {
      this.fail(p, e)
    }
  }

  private fail(p: FeaturePlugin, e: unknown): void {
    console.error(`feature "${p.id}" is switched off`, e)
    this.drop(p)
  }

  private drop(p: FeaturePlugin): void {
    this.on.delete(p)
    this.ticking.delete(p)
    const cleanup = this.cleanups.get(p)
    this.cleanups.delete(p)
    try {
      cleanup?.()
    } catch (e) {
      console.error(`feature "${p.id}" did not clean up`, e)
    }
  }
}

// (Vite writes the list in here at build time; under plain node there is no glob, and no feature)
export const features = new FeatureRegistry(import.meta.env ? import.meta.glob<{ default?: FeaturePlugin }>('./*/register.ts', { eager: true }) : {})

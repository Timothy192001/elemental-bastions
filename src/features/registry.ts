// Finds every feature by its folder and runs it: `src/features/<name>/register.ts` with a `FeaturePlugin` as its default
// export is all there is to adding one. `game.ts` calls `mount` once and `update` each frame, and is never edited for a
// feature. A feature that throws is switched off and named in the console; the game and the other features go on.
import type { FeatureContext, FeaturePlugin } from './types.ts'

/** The longest step a feature is told of, seconds (a tab that comes back). */
const LONGEST = 0.1

export class FeatureRegistry {
  private readonly plugins: FeaturePlugin[] = []
  private readonly on = new Set<FeaturePlugin>()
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
    if (ctx.mode !== this.mode) this.tellMode(ctx)
    const step = Math.min(LONGEST, Math.max(0, dt))
    for (const p of this.on) if (p.update) this.run(p, () => p.update?.(ctx, step))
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
  }

  private run(p: FeaturePlugin, what: () => void): void {
    try {
      what()
    } catch (e) {
      console.error(`feature "${p.id}" is switched off`, e)
      this.drop(p)
    }
  }

  private drop(p: FeaturePlugin): void {
    this.on.delete(p)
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

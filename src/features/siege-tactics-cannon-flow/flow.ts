// One raid, or one base siege, with all this feature brings to it. Loaded with the first of them (register.ts).
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { ArmyFlow } from './army-flow.ts'
import { RaidProgress, SiegeProgress } from './progress.ts'

export interface Fight {
  update(dt: number): void
  dispose(): void
}

/** Runs one part. One that breaks is left out from then on, and the others go on. */
class Parts implements Fight {
  private list: Fight[] = []

  add(what: string, make: () => Fight): void {
    try {
      const p = make()
      this.list.push(p)
    } catch (e) {
      console.warn(`siege-tactics-cannon-flow: no ${what} in this fight.`, e)
    }
  }

  update(dt: number): void {
    for (const p of this.list) {
      try {
        p.update(dt)
      } catch (e) {
        console.warn('siege-tactics-cannon-flow: a part is left out from here on.', e)
        this.list = this.list.filter((o) => o !== p)
        p.dispose()
      }
    }
  }

  dispose(): void {
    for (const p of this.list) p.dispose()
    this.list = []
  }
}

export function openRaid(d: CityDefense): Fight {
  const city = d.walls.hud?.root.closest<HTMLElement>('.ebct-root') ?? null
  const { waves } = d.report()
  const all = new Parts()
  all.add('quicker orders', () => {
    const flow = new ArmyFlow(d)
    return { update: () => undefined, dispose: () => flow.dispose() }
  })
  const card = city?.querySelector<HTMLElement>('.ebcw-state')
  if (card) all.add('progress', () => new RaidProgress(d, card, waves))
  return all
}

/** Null: its card is not on the page yet. */
export function openSiege(m: SiegeMatch): Fight | null {
  const card = document.querySelector<HTMLElement>('.ebsg-root .ebsg-status')
  if (!card) return null
  const all = new Parts()
  all.add('progress', () => new SiegeProgress(m, card))
  return all
}

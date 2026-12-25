// The people of the walkable base get the hero's own body: face, eyes, hands, robe and armour. Nothing on the page, nothing to
// press. See README.md. The running part comes in by itself.
import type { FeaturePlugin } from '../types.ts'
import type { HeroGrade } from './live.ts'

let live: HeroGrade | null = null

const plugin: FeaturePlugin = {
  id: 'hero-grade-npcs',
  label: 'Hero-grade townsfolk',

  mount() {
    let mounted = true
    import('./live.ts').then((m) => {
      if (mounted) live = m.startHeroGrade()
    }).catch((e) => console.error('Hero-grade townsfolk could not be loaded:', e))
    return () => {
      mounted = false
      live?.dispose()
      live = null
    }
  },
}

export default plugin

/** Who is dressed now, for checks (lab/check.cjs). */
export const heroGradeInfo = (): ReturnType<HeroGrade['info']> | null => live?.info() ?? null

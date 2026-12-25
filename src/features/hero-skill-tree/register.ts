// Elemental mastery: a small skill tree per faction (Offense, Bastion, Mobility), paid with victory points and kept with
// the base in its save slot. Opened from the main menu's foot. See README.md.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import type { ElementId } from '../../game/elements.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { VictoryWatch, factionNow, layEdge } from './fights.ts'
import { bonusOf, pay, pointsLeft } from './rules.ts'
import { SkillSheet, points } from './sheet.ts'
import { changeMastery, loadMastery } from './store.ts'
import { addStyles } from './styles.ts'

/** The faction chosen in the menu, which the game itself hears of only when a match starts. */
function chosen(ctx: FeatureContext): FactionId {
  const el = document.querySelector<HTMLElement>('.ebhub-els [aria-checked="true"]')?.dataset.el
  return el ? toFaction(el as ElementId) : factionNow(ctx)
}

interface Running { watch: VictoryWatch; mode(mode: string): void; stop(): void }

function start(ctx: FeatureContext): Running {
  const unstyle = addStyles()
  const opener = document.createElement('button')
  const left = document.createElement('small')
  opener.type = 'button'
  opener.className = 'ebsk-open'
  opener.dataset.do = 'mastery'
  opener.setAttribute('aria-haspopup', 'dialog')
  opener.append('Mastery', left)
  document.querySelector('.ebhub-foot')?.append(opener)
  const show = (): void => {
    const n = pointsLeft(loadMastery().mastery)
    left.textContent = n ? points(n) : ''
  }
  let sheet: SkillSheet | null = null
  opener.addEventListener('click', () => {
    sheet ??= new SkillSheet({
      load: loadMastery,
      change: changeMastery,
      closed() {
        sheet = null
        show()
      },
    }, chosen(ctx))
  })
  const off = layEdge(stage2, () => bonusOf(loadMastery().mastery, factionNow(ctx)))
  const watch = new VictoryWatch(
    (v) => {
      const problem = changeMastery(loadMastery().slot, (m) => pay(m, v))
      if (problem) console.warn(`mastery: the victory was not kept. ${problem}`)
    },
    (f) => bonusOf(loadMastery().mastery, f),
  )
  show()
  return {
    watch,
    mode(mode) {
      if (mode === 'menu') show()
      else sheet?.close()
    },
    stop() {
      sheet?.close()
      off()
      opener.remove()
      unstyle()
    },
  }
}

let on: Running | null = null

const plugin: FeaturePlugin = {
  id: 'hero-skill-tree',
  label: 'Elemental mastery',

  mount(ctx) {
    const mine = (on = start(ctx))
    return () => {
      mine.stop()
      if (on === mine) on = null
    }
  },

  update(ctx) {
    on?.watch.update(ctx)
  },

  onModeChange(_ctx, mode) {
    on?.mode(mode)
  },
}

export default plugin

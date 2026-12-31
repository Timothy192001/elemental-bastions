// When your hero falls in a base siege, the page says so: "You are down", with the seconds until they are up again, and the
// fight's buttons go dim until they work once more. The game has a line for it (`#hint`), but on a phone that is never shown.
// Looks only. README.md.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getMode } from '../../game/modes.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Line } from './line.ts'
import { Fall } from './rules.ts'
import { CSS } from './styles.ts'

let of: SiegeMatch | null = null
let fall: Fall | null = null
let line: Line | null = null

function leave(): void {
  line?.clear()
  of = fall = null
}

const plugin: FeaturePlugin = {
  id: 'siege-fallen-word',
  label: 'A fallen siege hero sees when they are back',
  modes: ['siege'],

  mount() {
    const style = document.createElement('style')
    style.id = 'siege-fallen-word-css'
    style.textContent = CSS
    document.head.append(style)
    line = new Line()
    return () => {
      leave()
      line = null
      style.remove()
    }
  },

  update(ctx) {
    const m = ctx.mode === 'siege' ? ctx.hook<SiegeMatch | null>('siegeMatch') : null
    if (!m || m.result || ctx.phase !== 'play') {
      if (of) leave()
      return
    }
    if (m !== of) {
      leave()
      of = m
      fall = new Fall(getMode('siege').respawnDelay)
    }
    if (fall!.step(m.t, m.hero?.up ?? true)) line?.show(fall!, getSettings().reduceMotion)
  },
}

export default plugin

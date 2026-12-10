// Dev-only page for the Army Builder (army-builder.ts) before chat A wires it into the match setup (10.6).
// Open http://127.0.0.1:47321/tools/army-lab/ ; tools/shots/army-builder.cjs drives it through window.armyLab.
import { getWarband, openArmyBuilder, warbandLabel } from '../../src/game/army-builder.ts'
import type { Warband } from '../../src/game/warband.ts'

const btn = document.getElementById('open') as HTMLButtonElement
const lab = {
  /** keys that got past the panel to the page (must stay 0 while it is open) */
  leaked: 0,
  done: [] as (Warband | null)[],
  open() {
    openArmyBuilder((w) => {
      lab.done.push(w)
      btn.textContent = warbandLabel()
    })
  },
  get: getWarband,
  label: warbandLabel,
}
document.addEventListener('keydown', () => { lab.leaked++ })
btn.textContent = warbandLabel()
btn.addEventListener('click', () => lab.open())
;(window as unknown as { armyLab: typeof lab }).armyLab = lab

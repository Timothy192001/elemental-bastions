// Dev page (`npm run dev`, then /src/bases/siege/hud/lab/): the siege HUD over the game's real phone controls.
// `?side=defend` for the other side. `window.siegeLab` drives it for check.cjs. Not in the build.
import { createSiegeHud, type HudAction, type SiegeView } from '../index.ts'
import { sampleSiege } from './sample.ts'

const actions: HudAction[] = []
const wheel: boolean[] = []
let view: SiegeView = sampleSiege(new URLSearchParams(location.search).get('side') === 'defend' ? 'defend' : 'attack')
const waits: Record<string, number> = { 'shield-march': 14 }

const hud = createSiegeHud({
  act(a) {
    actions.push(a)
    // enough of a match to see the buttons answer
    if (a.type === 'stance') view.stance = a.stance
    if (a.type === 'trap' && view.trapStock) view.trapStock = { ...view.trapStock, [a.trap]: view.trapStock[a.trap] - 1 }
    if (a.type === 'deploy') for (const s of view.squads) if (s.id === a.squad) s.lane = a.lane
  },
  orderState: (r) => ({ wait: waits[r.command] ?? 0, problem: null }),
  onWheel: (on) => wheel.push(on),
})
const siegeLab = {
  hud, actions, wheel, waits,
  get view() { return view },
  side(side: 'attack' | 'defend') {
    hud.show(false)
    view = sampleSiege(side)
    hud.show(true)
    hud.update(view)
  },
}
;(window as unknown as { siegeLab: typeof siegeLab }).siegeLab = siegeLab
hud.show(true)
const frame = (): void => {
  hud.update(view)
  requestAnimationFrame(frame)
}
frame()

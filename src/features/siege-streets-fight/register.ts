// The army that storms in behind the squads fights in the streets: it squares up to the guards, hacks at the towers and the
// Citadel's core, and stands guard round a squad that holds a place, instead of waiting in a block behind it. Looks only:
// no damage, no order, no number is touched. No button, nothing on the page. README.md.
import { FACE, LargeArmy, TICK } from '../large-attack-armies/army.ts'
import type { FeaturePlugin } from '../types.ts'
import { Streets, type Fighter } from './streets.ts'

/** Enemy elemental fighters, where that feature is there: they are no soldiers of the match. */
const siblings: Record<string, { cadreNow?: () => { readonly match: unknown; readonly fighters: readonly Fighter[] } | null }> = import.meta.env
  ? import.meta.glob(['../siege-bf-enemy-elemental-fighters/register.ts'], { eager: true })
  : {}
const cadre = Object.values(siblings)[0]?.cadreNow

interface Proto { decide(this: LargeArmy, i: number): void; step(this: LargeArmy, dt: number): void; info(this: LargeArmy): Record<string, unknown> }
/** What is read of an army (private there; the test says so if it changes). */
type Read = { readonly m: { readonly stage: string }; readonly pz: Float64Array }

/** From now on every large army does so, until the function that comes back is called. */
export function storm(): () => void {
  const army = LargeArmy.prototype as unknown as Proto
  const { decide, step, info } = army
  const all = new WeakMap<LargeArmy, Streets>()
  let live = true
  const steps = (army.step = function (dt) {
    const { m } = this as unknown as Read
    if (live && dt > 0 && m.stage === 'inner') {
      let s = all.get(this)
      if (!s) all.set(this, (s = new Streets(this, () => {
        const c = cadre?.()
        return c && c.match === m ? c.fighters : null
      })))
      s.step()
    }
    step.call(this, dt)
  })
  const decides = (army.decide = function (i) {
    decide.call(this, i)
    // (up to there they go through the breach one after another, as they did)
    if (live && i < TICK.storm && (this as unknown as Read).pz[i] >= FACE + 6) all.get(this)?.decide(i)
  })
  // (for the checks: `siegeInfo().followers`)
  const tells = (army.info = function () {
    const s = live ? all.get(this) : undefined
    return s ? { ...info.call(this), streets: s.info() } : info.call(this)
  })
  return () => {
    live = false
    // (whoever wrapped them after us keeps an empty shell)
    if (army.step === steps) army.step = step
    if (army.decide === decides) army.decide = decide
    if (army.info === tells) army.info = info
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-streets-fight',
  label: 'The army fights in the streets',
  mount: () => storm(),
}

export default plugin

// The running part. Neither the city nor the raid hands out its soldiers, so both are met where they take their first step,
// which is before their first picture and before the city compiles its shaders behind the veil.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import { GarrisonVisuals } from '../../bases/city-expansion/wall-defense/index.ts'
import { Dresser } from './armoury.ts'

export interface Armoury {
  strength(k: number): void
  info(): { layers: number }
  dispose(): void
}

export function startArmoury(): Armoury {
  const dresser = new Dresser()
  const met = new WeakSet<object>()
  let on = true

  /** Once for each: a soldier who cannot be dressed is left as they are, and the city's frame goes on. */
  const meet = (who: object, dress: () => void): void => {
    if (!on || met.has(who)) return
    met.add(who)
    try {
      dress()
    } catch (e) {
      console.warn('Soldier armour materials:', e)
    }
  }

  const garrison = GarrisonVisuals.prototype
  const { update: march } = garrison
  const marches = (garrison.update = function (this: GarrisonVisuals, soldiers, dt, time): void {
    march.call(this, soldiers, dt, time)
    meet(this, () => dresser.garrison({ body: this['body'], legs: this['legs'], ...this['arms'] }))
  })

  // The crowd's class is not handed out: the city's own people lead to it, and through it every other feature's are met.
  let unwrap: (() => void) | null = null
  const greet = (s: LivingCitizensSystem): void => meet(s, () => dresser.crowd(s.group))
  const wrap = (own: LivingCitizensSystem): void => {
    const people = Object.getPrototypeOf(own) as LivingCitizensSystem
    const { update: step } = people
    const steps = (people.update = function (this: LivingCitizensSystem, dt, player): void {
      step.call(this, dt, player)
      greet(this)
    })
    unwrap = () => {
      if (people.update === steps) people.update = step
    }
  }
  const city = CityWorld.prototype
  const { update: turn } = city
  const turns = (city.update = function (this: CityWorld, dt, player, camera, renderer): void {
    turn.call(this, dt, player, camera, renderer)
    if (!on || unwrap) return
    for (const d of [this['districts'].outpost, this['districts'].city]) for (const s of [d?.citizens, d?.life?.['people']]) {
      if (!s) continue
      if (!unwrap) wrap(s)
      greet(s)
    }
  })

  return {
    strength: (k) => dresser.strength(k),
    info: () => ({ layers: dresser.size }),
    dispose() {
      on = false
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (garrison.update === marches) garrison.update = march
      if (city.update === turns) city.update = turn
      unwrap?.()
      dresser.dispose()
    },
  }
}

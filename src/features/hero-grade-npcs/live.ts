// The running part. The city does not hand out its people, so they are met where they take their first step: before their
// first picture, and before the city compiles its shaders behind the veil.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import { Dresser } from './dresser.ts'

export interface HeroGrade {
  info(): ReturnType<Dresser['info']>
  dispose(): void
}

export function startHeroGrade(): HeroGrade {
  const dresser = new Dresser(), met = new WeakSet<object>(), seen = new WeakSet<object>()
  let on = true
  /** Nobody who cannot be dressed stops the city's frame: they stay as they were. */
  const safely = (f: () => void): void => {
    try {
      f()
    } catch (e) {
      console.warn('Hero-grade townsfolk:', e)
      stop()
    }
  }
  const greet = (s: LivingCitizensSystem): void => {
    if (!on || met.has(s)) return
    met.add(s)
    safely(() => dresser.meet(s))
  }

  // The crowd's class is not handed out either: the city's own people lead to it, and through it every other feature's are met.
  let unwrap: (() => void) | null = null
  const wrap = (own: LivingCitizensSystem): void => {
    const people = Object.getPrototypeOf(own) as LivingCitizensSystem, { update: step } = people
    const steps = (people.update = function (this: LivingCitizensSystem, dt, player): void {
      step.call(this, dt, player)
      greet(this)
    })
    unwrap = () => {
      if (people.update === steps) people.update = step
    }
  }
  const city = CityWorld.prototype, { update: turn } = city
  const turns = (city.update = function (this: CityWorld, dt, player, camera, renderer): void {
    turn.call(this, dt, player, camera, renderer)
    if (!on) return
    for (const d of [this['districts'].outpost, this['districts'].city]) for (const s of [d?.citizens, d?.life?.['people']]) {
      if (!s) continue
      if (!unwrap) wrap(s)
      greet(s)
    }
    // A city's first step is behind its veil: everybody at once. Whoever comes later is measured one trade a frame.
    const first = !seen.has(this)
    seen.add(this)
    safely(() => dresser.work(first ? Infinity : 1))
  })

  function stop(): void {
    if (!on) return
    on = false
    // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
    if (city.update === turns) city.update = turn
    unwrap?.()
    dresser.dispose()
  }
  return { info: () => dresser.info(), dispose: stop }
}

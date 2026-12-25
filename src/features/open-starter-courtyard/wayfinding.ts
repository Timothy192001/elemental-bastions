// Whatever points people at the market in the middle of the yard is told that it stands in its corner: the map, dial and
// signposts, the city's sounds and the guide for new players. (Other features: neighbours.ts.)
// `isOpen` says whether the base that is walked now has the open yard, and shows it.
import { CityAudioEngine, starterPlaces } from '../../bases/city-expansion/city-audio/index.ts'
import { CityNavigation } from '../../bases/city-expansion/city-navigation/index.ts'
import { stage4 } from '../../bases/integration/stage4/index.ts'
import { guidePoints } from '../../bases/onboarding/index.ts'
import { marketInCorner, type IsOpen } from './neighbours.ts'

export function redirect(isOpen: IsOpen): () => void {
  const undo: (() => void)[] = []
  /** Puts `make(old)` in the place of a method, and takes it out again if it is still ours. */
  const wrap = <T extends object, K extends keyof T>(on: T, key: K, make: (old: T[K]) => T[K]): void => {
    const old = on[key]
    const mine = make(old)
    on[key] = mine
    undo.push(() => { if (on[key] === mine) on[key] = old })
  }

  const nav = CityNavigation.prototype
  const met = new WeakSet<CityNavigation>()
  wrap(nav, 'setCity', (old) => function (this: CityNavigation, city, buildings) {
    old.call(this, isOpen() ? marketInCorner(city) : city, buildings)
  })
  // (its first map is handed to its constructor; it is hidden once before anybody reads it)
  wrap(nav, 'setVisible', (old) => function (this: CityNavigation, on) {
    if (!met.has(this) && isOpen()) {
      met.add(this)
      const { map } = this.navigator
      if (marketInCorner(map) !== map) this.setCity(map)
    }
    old.call(this, on)
  })

  const sound = CityAudioEngine.prototype
  const moved = (e: CityAudioEngine, places: Parameters<CityAudioEngine['setPlaces']>[0]): typeof places =>
    places.some((p) => p.cue === 'market' && p.x === 0 && p.z === 0) ? starterPlaces(e.faction, e.seed) : places
  wrap(sound, 'setPlaces', (old) => function (this: CityAudioEngine, places) {
    old.call(this, isOpen() ? moved(this, places) : places)
  })
  wrap(sound, 'setZone', (old) => function (this: CityAudioEngine, zone) {
    if (isOpen()) {
      const now = moved(this, this['places'])
      if (now !== this['places']) this.setPlaces(now)
      if (zone === 'marketplace') zone = 'spawn-plaza'
      else if (zone === null) {
        // (the outpost's own map calls the corner nobody's)
        const ear = this['ear']
        const stalls = now.find((p) => p.cue === 'market')
        if (ear && stalls && Math.hypot(ear.x - stalls.x, ear.z - stalls.z) < 11) zone = 'marketplace'
      }
    }
    old.call(this, zone)
  })

  const walk = stage4.hooks.walk
  if (walk) wrap(walk, 'begin', (old) => function (this: unknown, root, points) {
    let camp: ReturnType<typeof points> | null = null
    old.call(this as typeof walk, root, () => {
      const world = isOpen()
      return world ? (camp ??= guidePoints(world.plan.layout)) : points()
    })
  })
  return () => { for (const off of undo.reverse()) off() }
}

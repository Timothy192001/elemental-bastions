// Dev page (in no build): the game's own walkable city with the tour on it. `begin`, `step`, `used` and `end` below are
// the whole wiring. `?faction=flame`; `window.lab`.
import { FACTION_IDS } from '../../../core/index.ts'
import { city } from '../../../integration/city-details/index.ts'
import { BaseWalker, WALKER, buildShapes, touching, type Shape } from '../../../walker/index.ts'
import { createOnboardingTour, type OnboardingTour, type TourEnd } from '../index.ts'
import { tourSpots } from '../onboardingSteps.ts'
import { CITY_SEED } from '../../../integration/city-details/plan.ts'
import { starterBaseLayout } from '../../../layout/index.ts'

// (the check finds its way about by what stops the walker)
let shapes: Shape[] = []
const { setColliders } = BaseWalker.prototype
BaseWalker.prototype.setColliders = function (c) {
  shapes = buildShapes(c)
  setColliders.call(this, c)
}

/** The way on foot to within `near` m of a place, as points a step apart; null if there is none. */
function route(x: number, z: number, near: number): [number, number][] | null {
  const step = 0.5
  const from = [Math.round(lab.at.x / step), Math.round(lab.at.z / step)]
  const back = new Map<string, string | null>([[from.join(), null]])
  for (const queue = [from]; queue.length > 0; ) {
    const [i, j] = queue.shift()!
    if (Math.hypot(i * step - x, j * step - z) <= near) {
      const way: [number, number][] = []
      for (let k: string | null | undefined = `${i},${j}`; k; k = back.get(k)) way.unshift(k.split(',').map((v) => Number(v) * step) as [number, number])
      return way
    }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const to = [i + a, j + b]
      if (Math.abs(to[0] * step) > 37 || Math.abs(to[1] * step) > 40 || back.has(to.join())) continue
      if (touching(shapes, to[0] * step, to[1] * step, WALKER.radius + 0.15).length > 0) continue
      back.set(to.join(), `${i},${j}`)
      queue.push(to)
    }
  }
  return null
}

const faction = FACTION_IDS.find((f) => location.search.includes(f)) ?? 'stone'
const lab = {
  city,
  tour: null as OnboardingTour | null,
  spots: null as ReturnType<typeof tourSpots> | null,
  ends: [] as TourEnd[],
  at: { x: 0, z: 0 },
  route,
}
;(window as unknown as { lab: typeof lab }).lab = lab

type Host = Parameters<typeof city.init>[0]
city.init({
  // (no exported fighters fetched here: the city makes do without a hero)
  stage: undefined as unknown as Host['stage'],
  reduceMotion: () => false,
  idle: () => true,
  walk: {
    begin(root: HTMLElement) {
      const layout = starterBaseLayout(faction, CITY_SEED)
      lab.spots = tourSpots(layout)
      lab.tour = createOnboardingTour({ layout, parent: root, onEnd: (how) => lab.ends.push(how) })
    },
    step(dt, at) {
      lab.at = { x: at.x, z: at.z }
      lab.tour?.update(dt, at)
    },
    used: (zone) => lab.tour?.used(zone),
    end() {
      lab.tour?.destroy()
      lab.tour = null
    },
  },
})
city.open(faction, { quality: 'low', time: 'midday' })
let last = performance.now()
requestAnimationFrame(function frame(now) {
  city.update((now - last) / 1000)
  last = now
  requestAnimationFrame(frame)
})

// The map and the sounds of the walkable base: every place can be walked to in both views, and no signpost stands on a
// building plot, by a door or where the townsfolk walk.
import assert from 'node:assert/strict'
import { CityNavigator } from '../../city-expansion/city-navigation/index.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { distanceToSegment } from '../../layout/index.ts'
import { propColliders } from '../../city-details/street-props/index.ts'
import { CENTERPIECE } from '../../city-details/banners-emblems-water/index.ts'
import { fixtureCircles } from '../../city-details/lighting-atmosphere/index.ts'
import type { BaseCollider } from '../../walker/index.ts'
import { footprint, plots } from './construction.ts'
import { mapOf, soundPlaces, zoneAt, type View } from './map.ts'
import { lotFootprint, outpostLots, outpostWaypoints, planCityDetails } from './plan.ts'

let checks = 0
const ok = (yes: boolean, what: string): void => { checks++; assert.ok(yes, what) }

for (const faction of FACTION_IDS) for (const view of ['outpost', 'city'] as View[]) {
  const plan = planCityDetails(faction)
  const at = `${faction} ${view}`
  const poly = (a: readonly { x: number; z: number }[]): BaseCollider => ({ kind: 'poly', height: 8, points: a.map((p) => [p.x, p.z] as const) })
  const solids: BaseCollider[] = [
    ...(view === 'city' ? plan.lots : outpostLots(plan)).flatMap(lotFootprint).map(poly),
    ...(view === 'city' ? propColliders(plan.props) : [-3.6, 3.6].flatMap((x) => [-1.4, 1.4].map((z) => footprint({ x, z }, 3, 2.4, 3)))),
    ...(view === 'city' && plan.landmarks.centerpiece ? [footprint(plan.landmarks.centerpiece, CENTERPIECE.reach * 2, CENTERPIECE.reach * 2, 3)] : []),
    ...fixtureCircles(plan.places).map((c) => footprint(c, c.r * 2, c.r * 2, 2)),
  ]
  const nav = new CityNavigator(mapOf(plan, view, solids, 3))
  ok(nav.map.level === 3 && nav.map.name === plan.name, `${at}: its own name and level`)
  ok(nav.places.length === (view === 'city' ? 7 : 6), `${at}: ${nav.places.length} places`)
  for (const p of nav.places) ok(Number.isFinite(nav.distanceTo(p)), `${at}: ${p.name} can be walked to`)
  ok(nav.posts.length >= 3, `${at}: ${nav.posts.length} signposts`)
  const ways = view === 'city' ? plan.waypoints : outpostWaypoints(plan)
  for (const s of nav.posts) {
    ok(Math.abs(s.x) > 3, `${at}: ${s.id} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} leaves the avenue open`)
    if (view === 'outpost') for (const p of plots) ok(Math.abs(s.x - p.x) > 3.9 || Math.abs(s.z - p.z) > 2.9, `${at}: ${s.id} is off the plots`)
    for (const p of plan.points) ok(Math.hypot(s.x - p.x, s.z - p.z) > 1, `${at}: ${s.id} leaves ${p.label} free`)
    for (const w of ways) for (const id of w.links ?? []) {
      const to = ways.find((q) => q.id === id)
      if (to) ok(distanceToSegment(w, to, s.x, s.z) > 0.8, `${at}: ${s.id} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} is ${distanceToSegment(w, to, s.x, s.z).toFixed(2)} from the way ${w.id} - ${id}`)
    }
  }
  const market = soundPlaces(plan, view).find((p) => p.cue === 'market')!
  ok(zoneAt(plan, view, market.x, market.z) === 'marketplace', `${at}: the market sounds where it stands`)
  ok(zoneAt(plan, view, 500, 0) === null, `${at}: no district out there`)
}
console.log(`city map: ${checks} checks passed`)

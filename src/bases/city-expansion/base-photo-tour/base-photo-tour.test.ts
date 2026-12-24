// The photo mode's rules: the tour's flight over every city, the free camera, the pictures' names. The page side is
// checked in a browser by lab/check.cjs.
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { ORBIT, PhotoOrbit } from './photoOrbit.ts'
import { snapshotName } from './snapshotCapture.ts'
import { TOUR, makeShot, planTour, type Shot } from './tourCameraPath.ts'
import { ceilingOf, layoutTourSite, matchCityTourSite, turnedBlock, type TourSite } from './tourSite.ts'

const DT = 1 / 60
const FOV = 58
const ASPECTS = [844 / 390, 390 / 844]
const sites: [string, TourSite][] = FACTION_IDS.flatMap((f): [string, TourSite][] => [
  [`${f} match city`, matchCityTourSite(f)],
  [`${f} match city, gate shut`, matchCityTourSite(f, { gate: 'shut' })],
  ...[0, 1, 2, 3].map((seed): [string, TourSite] => [`${f} base ${seed}`, layoutTourSite(starterBaseLayout(f, seed), { origin: { x: 300, y: 12, z: -80 } })]),
])
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const gap = (a: Shot, b: Shot): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

for (const [name, site] of sites) {
  const ceiling = ceilingOf(site)
  const { gate, landmark } = site
  for (const aspect of ASPECTS) {
    const path = planTour(site, { fov: FOV, aspect })
    const [a, b, c] = [makeShot(), makeShot(), makeShot()]
    assert(path.duration > 25 && path.duration < 45, `${name}: ${path.duration} s`)

    // at rest at both ends, and level
    for (const t of [0, path.duration]) {
      const near = Math.abs(t - 0.05)
      assert(gap(path.at(t, a), path.at(near, b)) < 0.03, `${name}: moves at ${t} s`)
      assert(Math.abs(a.roll) < 1e-6, `${name}: leans at ${t} s`)
    }

    let [speed, jerk, turn, lean] = [0, 0, 0, 0]
    let high = 0
    let crossed = 0
    for (let t = DT; t < path.duration - DT; t += DT) {
      path.at(t - DT, a)
      path.at(t, b)
      path.at(t + DT, c)
      speed = Math.max(speed, gap(a, b) / DT)
      jerk = Math.max(jerk, Math.hypot(a.x + c.x - 2 * b.x, a.y + c.y - 2 * b.y, a.z + c.z - 2 * b.z) / DT / DT)
      turn = Math.max(turn, Math.abs(wrap(Math.atan2(b.tx - b.x, b.tz - b.z) - Math.atan2(a.tx - a.x, a.tz - a.z))) / DT)
      lean = Math.max(lean, Math.abs(b.roll))
      const h = b.y - site.floorY
      high = Math.max(high, h)
      assert(h - ceiling(b.x, b.z, h) > TOUR.clearance - 0.4, `${name}: only ${h - ceiling(b.x, b.z, h)} m clear at ${t} s`)
      // over the gate's line, low: it has to be in the middle of the opening, under the span
      const f = (s: Shot): number => (s.x - gate.x) * Math.sin(gate.yaw) + (s.z - gate.z) * Math.cos(gate.yaw)
      if (h < site.wallTop && f(a) > 0 && f(b) <= 0) {
        crossed++
        assert(Math.abs((b.x - gate.x) * Math.cos(gate.yaw) - (b.z - gate.z) * Math.sin(gate.yaw)) < 1, `${name}: off the gate's middle`)
        assert(h > 2 && h < gate.clear - 1, `${name}: through the gate at ${h} m`)
      }
    }
    assert(crossed === (gate.open ? 1 : 0), `${name}: through the gate ${crossed} times`)
    assert(speed < 22, `${name}: ${speed} m/s`)
    assert(jerk < 24, `${name}: ${jerk} m/s2`)
    assert(turn < 1.15, `${name}: turns ${turn} rad/s`)
    assert(lean <= TOUR.mostBank + 1e-6, `${name}: leans ${lean}`)
    assert(high > site.wallTop + 8, `${name}: never over the walls`)

    // it looks at the market and the forge on the way, and ends on the landmark, all of it in the picture
    for (const place of [site.market, site.forge]) {
      let best = Infinity
      for (let t = 0; t < path.duration * 0.5; t += 0.1) {
        path.at(t, a)
        const off = Math.abs(wrap(Math.atan2(place.x - a.x, place.z - a.z) - Math.atan2(a.tx - a.x, a.tz - a.z)))
        if (Math.hypot(place.x - a.x, place.z - a.z) < 24) best = Math.min(best, off)
      }
      assert(best < 0.2, `${name}: misses a stall by ${best} rad`)
    }
    path.at(path.duration, a)
    const d = Math.hypot(landmark.x - a.x, landmark.z - a.z)
    assert(Math.abs(wrap(Math.atan2(landmark.x - a.x, landmark.z - a.z) - Math.atan2(a.tx - a.x, a.tz - a.z))) < 0.05, `${name}: ends beside the landmark`)
    const half = Math.atan(Math.tan((FOV * Math.PI) / 360) * aspect)
    assert(Math.atan(landmark.radius / d) < half, `${name}: the landmark is cut off`)

    assert(path.stops.length === 5 && path.stops[0].at === 0 && path.stops.every((s, i) => !i || s.at > path.stops[i - 1].at), `${name}: stops`)
    assert(path.stops[4].label === landmark.name)
  }
}

// still views: one after the other, nothing moving, the last one the tour's own end
{
  const site = matchCityTourSite('tide')
  const path = planTour(site, { fov: FOV, aspect: 2, stills: true })
  const [a, b] = [makeShot(), makeShot()]
  assert(path.duration === 5 * TOUR.still)
  for (const s of path.stops) assert.deepEqual({ ...path.at(s.at + 0.1, a) }, { ...path.at(s.at + TOUR.still - 0.1, b) })
  planTour(site, { fov: FOV, aspect: 2 }).at(999, b)
  assert(gap(path.at(path.duration, a), b) < 1e-9)
}

// asked for a length, it keeps to it; the same city gives the same tour
{
  const site = matchCityTourSite('flame')
  const one = planTour(site, { fov: FOV, aspect: 2, seconds: 45 })
  assert(one.duration === 45)
  assert.deepEqual(one.at(20, makeShot()), planTour(matchCityTourSite('flame'), { fov: FOV, aspect: 2, seconds: 45 }).at(20, makeShot()))
}

// a span may be flown under, a roof not
{
  const site = { ...matchCityTourSite('stone'), blocks: [turnedBlock(0, 0, 0.3, 10, 4, 20, 8)], groundAt: undefined }
  const ceiling = ceilingOf(site)
  assert(ceiling(0, 0, 3) === 0)
  assert(ceiling(0, 0, 9) === 20)
  assert(ceiling(0, 9, 9) === 0)
}

// the free camera: takes over without a jump, stays over the ground, by the city and out of roofs, whatever the hand does
for (const [name, site] of sites.slice(0, 6)) {
  const orbit = new PhotoOrbit(site)
  const from = planTour(site, { fov: FOV, aspect: 2 }).at(12, makeShot())
  orbit.startFrom(from)
  const out = makeShot()
  assert(gap(orbit.update(DT, out), from) < 0.1, `${name}: jumps when it takes over`)
  const ceiling = ceilingOf(site, ORBIT.walls)
  let seed = 7
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (let i = 0; i < 4000; i++) {
    if (i % 40 === 0) orbit.zoom(2 ** (rnd() * 3))
    orbit.turn(rnd() * 0.05, rnd() * 0.05)
    orbit.slide(rnd() * 0.05, rnd() * 0.05)
    orbit.update(DT, out)
    assert([out.x, out.y, out.z, out.tx, out.ty, out.tz].every(Number.isFinite))
    const bare = site.groundAt ? site.groundAt(out.x, out.z) : site.floorY
    assert(out.y >= bare + 0.49, `${name}: under the ground`)
    assert(Math.hypot(out.x - site.center.x, out.z - site.center.z) < site.radius * 4, `${name}: gone from the city`)
  }
  // let go, it settles clear of every roof
  for (let i = 0; i < 240; i++) orbit.update(DT, out)
  const h = out.y - site.floorY
  assert(h >= ceiling(out.x, out.z, h) - 0.05, `${name}: rests inside a building`)
  orbit.zoom(0)
  orbit.zoom(Infinity)
  assert(Number.isFinite(orbit.update(DT, out).x))
}

// with their back to a wall: the player's view stays as it is, and a hand on it brings it nearer, not over the wall
{
  const site = matchCityTourSite('stone')
  const { yaw } = site.gate
  const spot = (deg: number, r: number): { x: number; z: number } => ({ x: site.center.x + Math.sin(yaw + deg) * r, z: site.center.z + Math.cos(yaw + deg) * r })
  const [cam, hero] = [spot(1.5, 42.5), spot(1.5, 37)]
  const from: Shot = { x: cam.x, y: site.floorY + 2.6, z: cam.z, tx: hero.x, ty: site.floorY + 1.4, tz: hero.z, roll: 0 }
  const orbit = new PhotoOrbit(site)
  const out = makeShot()
  orbit.startFrom(from)
  for (let i = 0; i < 60; i++) orbit.update(DT, out)
  assert(gap(out, from) < 0.01, `moved by itself: ${gap(out, from)} m`)
  orbit.turn(0.001, 0)
  for (let i = 0; i < 120; i++) orbit.update(DT, out)
  assert(out.y - site.floorY < 3.5 && gap(out, from) < 5 && ceilingOf(site, ORBIT.walls)(out.x, out.z, 2) === 0, 'thrown over the wall')
}

assert.equal(snapshotName('Flame Bastion', new Date(2027, 4, 3, 14, 5, 9)), 'flame-bastion-20270503-140509.png')
assert.equal(snapshotName('  Été / Königs..Burg ', new Date(2027, 0, 1)), 'ete-konigs-burg-20270101-000000.png')
assert.equal(snapshotName('城', new Date(2027, 0, 1)), 'city-20270101-000000.png')

console.log('base-photo-tour: all good')

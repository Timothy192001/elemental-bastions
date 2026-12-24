import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../city-details/walls-gates-towers/index.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { WALKER } from '../../walker/index.ts'
import { TOUR, TOUR_STEPS, nearestPlace, newTour, nextStep, readTour, stepAt, stepsIn, tourSpots, turnTo, visit, type TourStepId } from './onboardingSteps.ts'

const IDS: TourStepId[] = ['blacksmith', 'marketplace', 'training', 'gate']
assert.deepEqual(TOUR_STEPS.map((s) => s.id), IDS)

// ---- places: every starter base has all four, the player starts at none, and each is ticked at its own spots only
for (const f of FACTION_IDS) for (let seed = 0; seed < 20; seed++) {
  const layout = starterBaseLayout(f, seed)
  const spots = tourSpots(layout)
  const steps = stepsIn(spots)
  assert.equal(steps.length, 4, `${f} ${seed}`)
  assert.equal(stepAt(steps, spots, layout.spawn.x, layout.spawn.z), null)
  for (const id of IDS) for (const p of [...spots[id].to, ...spots[id].also]) assert.equal(stepAt(steps, spots, p.x, p.z), id)
  // once round on foot, street by street, at a sprint: inside the first minute
  let at = { x: layout.spawn.x, z: layout.spawn.z }
  let way = 0
  for (const id of IDS) {
    const to = nearestPlace(spots[id].to, at.x, at.z).place!
    way += Math.abs(to.x - at.x) + Math.abs(to.z - at.z)
    at = to
  }
  assert.ok(way / (WALKER.speed * WALKER.sprint) < 50, `${f} ${seed}: ${way} m`)
}

// the rampart stairs are where the city's walls have them
const layout = starterBaseLayout('stone', 1)
const walls = buildCityPerimeter(perimeterFromLayout(layout, { detail: 'lite', textureSize: 64 }))
const feet = walls.walkways.filter((w) => w.kind === 'stair' && w.from.z > 0).map((w) => w.from)
assert.equal(feet.length, 2)
const spots = tourSpots(layout)
for (const p of feet) assert.ok(nearestPlace(spots.gate.also, p.x, p.z).far < 0.05, `stair at ${p.x} ${p.z}`)
walls.dispose()

// a base without a market sends nobody to one
const bare = tourSpots({ ...layout, interactions: layout.interactions.filter((p) => p.zone !== 'marketplace') })
const three = stepsIn(bare)
assert.deepEqual(three.map((s) => s.id), ['blacksmith', 'training', 'gate'])
const small = newTour()
for (const s of three) visit(three, small, s.id)
assert.equal(small.ended, 'done')

// ---- progress: any order, each once, the last one ends it
const steps = stepsIn(spots)
const p = newTour()
assert.equal(nextStep(steps, p)?.id, 'blacksmith')
assert.ok(visit(steps, p, 'training'))
assert.ok(!visit(steps, p, 'training'))
assert.equal(nextStep(steps, p)?.id, 'blacksmith')
assert.ok(visit(steps, p, 'blacksmith') && visit(steps, p, 'gate'))
assert.equal(nextStep(steps, p)?.id, 'marketplace')
assert.equal(p.ended, null)
assert.ok(visit(steps, p, 'marketplace'))
assert.equal(p.ended, 'done')
assert.equal(nextStep(steps, p), null)

// ---- storage
assert.deepEqual(readTour(JSON.stringify(p)).ended, 'done')
assert.deepEqual(readTour('{"done":["gate","x","gate"],"ended":"maybe"}'), { done: ['gate'], ended: null })
assert.deepEqual(readTour('{"done":[],"ended":"skipped"}'), { done: [], ended: 'skipped' })
for (const bad of [null, '', '{', '7', 'null', '[]', '{"done":3}']) assert.deepEqual(readTour(bad), newTour())

// ---- the arrow, against a real camera
const cam = new THREE.PerspectiveCamera()
const look = (x: number, z: number): void => {
  cam.position.set(0, 3, 0)
  cam.lookAt(x, 1, z)
  cam.updateMatrixWorld()
}
const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-6, `${a} is ${b}`)
look(0, 10)
near(turnTo(cam, 0, 5), 0)
// (facing +z, the right hand is towards -x)
near(turnTo(cam, -5, 0), Math.PI / 2)
near(turnTo(cam, 5, 0), -Math.PI / 2)
near(Math.abs(turnTo(cam, 0, -5)), Math.PI)
look(10, 0)
near(turnTo(cam, 0, 5), Math.PI / 2)

// ---- words fit the card
for (const s of TOUR_STEPS) assert.ok(s.title.length <= 28 && s.text.length <= 26, s.id)
assert.ok(TOUR.near > 2.6, 'ticked no later than the prompt shows')

console.log('onboarding tour: ok')

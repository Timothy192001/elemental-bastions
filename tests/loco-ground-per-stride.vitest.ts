// A runner has to get somewhere: how much ground each stride covers, at home and in a match, on the real skeletons and
// clips with every feature on that lies over the pose. After #440 and #441 the feet went round quicker over shorter steps
// and the hero seemed to run in place, though every test passed. Measured by `gauge` in tools/shots/loco-stride.cjs, which
// also draws it beside the last build before that (b00c9e1d): look at its side view before a stride is called good.
import { createRequire } from 'node:module'
import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BaseWalker, WALKER, noInput } from '../src/bases/walker/walker.ts'
import posture from '../src/features/astra-hero-motion-v7/register.ts'
import breathing from '../src/features/hero-breathing-micro-motion/register.ts'
import telegraph from '../src/features/hero-combat-telegraph-poses/register.ts'
import weight from '../src/features/hero-impact-weight/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { ElementId } from '../src/game/elements.ts'

type Joints = Record<string, number[]>
interface Gauge { cadence: number; ground: number; reach: number; lift: number; slip: number; lean: number; knee: number; back: number }
const { JOINTS, gauge } = createRequire(import.meta.url)('../tools/shots/loco-stride.cjs') as {
  JOINTS: readonly string[]
  gauge(frames: readonly Joints[], v: number, ball: number, dt?: number): Gauge
}

const DT = 1 / 60
const [JOG, SPRINT] = [3.9, 5.148]
const BODIES = ['fire', 'water', 'earth', 'air', 'stone'] as const
type Body = (typeof BODIES)[number]
type Place = 'Base' | 'Match'

/** Ground a stride (m) that a case must cover, and what each fighter covered at b00c9e1d. The floors were set on the Flame
 *  fighter; whoever fell short of one even then (shorter legs, or another blend of clips) must not fall below themselves. */
const CASES: readonly { place: Place; gait: string; v: number; floor: number; before: Record<Body, number> }[] = [
  { place: 'Base', gait: 'jog', v: JOG, floor: 2.45, before: { fire: 2.466, water: 2.414, earth: 2.519, air: 2.429, stone: 2.549 } },
  { place: 'Base', gait: 'sprint', v: SPRINT, floor: 3.2, before: { fire: 3.345, water: 3.284, earth: 3.397, air: 3.299, stone: 3.424 } },
  { place: 'Match', gait: 'jog', v: JOG, floor: 2.9, before: { fire: 3.021, water: 3.031, earth: 2.837, air: 3.044, stone: 2.746 } },
  { place: 'Match', gait: 'sprint', v: SPRINT, floor: 3.4, before: { fire: 3.566, water: 3.496, earth: 3.623, air: 3.516, stone: 3.657 } },
]
/** Measured to the centimetre. */
const NEAR = 0.01
const least = (c: (typeof CASES)[number], body: Body): number => Math.min(c.floor, c.before[body] - NEAR)

const got = new Map<string, Gauge>()
const of = (c: (typeof CASES)[number], body: Body): Gauge => got.get(`${c.place} ${c.gait} ${body}`)!

/** Three seconds of a steady run along +Z, once it has settled. */
function run(lib: ReturnType<typeof fighter>, body: Body, place: Place, v: number): Gauge {
  const home = place === 'Base'
  const element: ElementId = body === 'stone' ? 'earth' : body
  const h = new TestHero(lib, home)
  h.drive.element = element
  const scene = new THREE.Scene()
  if (home) {
    h.holder.name = 'base-hero-test'
    const city = new THREE.Group()
    city.name = 'city'
    scene.add(city)
  }
  scene.add(h.holder)
  const camera = new THREE.PerspectiveCamera()
  const ctx = {
    mode: home ? 'city' : 'duel', phase: 'play', scene, camera, element, player: () => (home ? null : h.holder.position), hook: () => [],
  } as unknown as FeatureContext
  const off = [posture, breathing, telegraph, weight, polish].map((f) => f.mount?.(ctx))
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const input = { ...noInput(), moveY: v / (WALKER.speed * WALKER.sprint), sprint: true }
  const frames: Joints[] = []
  for (let i = 0; i < 6 / DT; i++) {
    if (home) {
      walker.update(DT, input)
      h.holder.position.z = walker.state.z
      walker.locomotion(h.state)
    } else {
      h.holder.position.z += v * DT
      h.state.speed = v
      h.drive.wish(0, 1, v > 5)
    }
    camera.position.set(0, 2, h.holder.position.z - 5)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, DT)
    h.drive.update(DT, h.state)
    h.holder.updateMatrixWorld(true)
    if (i >= 3 / DT) frames.push(Object.fromEntries(JOINTS.map((n) => [n, h.at(n).toArray()])))
  }
  for (const f of off.reverse()) f?.()
  expect(Math.abs(h.state.speed - v), `${place} ${body}: goes ${h.state.speed} m/s`).toBeLessThan(0.01)
  return gauge(frames, v, lib.rest.ball, DT)
}

beforeAll(() => {
  for (const body of BODIES) {
    const lib = fighter(body)
    for (const c of CASES) got.set(`${c.place} ${c.gait} ${body}`, run(lib, body, c.place, c.v))
  }
}, 120_000)
afterAll(() => {
  const line = (c: (typeof CASES)[number], b: Body): string => {
    const g = of(c, b)
    return `${c.place} ${c.gait} ${b}: ${g.ground.toFixed(3)} m a stride (at least ${least(c, b).toFixed(2)}, was ${c.before[b].toFixed(3)}), ${g.cadence.toFixed(2)} a second, slip ${g.slip.toFixed(3)}`
  }
  console.log(CASES.flatMap((c) => BODIES.map((b) => line(c, b))).join('\n'))
})

describe('a stride covers ground', () => {
  for (const c of CASES) {
    // EXPECTED TO FAIL: main still takes the short, quick steps of #440 / #441. The day the stride is long again this very
    // line turns red ("Expect test to fail"): make it a plain `it`, and the floor holds from then on.
    it.fails(`${c.place} ${c.gait} at ${c.v} m/s: ${c.floor} m`, () => {
      for (const body of BODIES) expect(of(c, body).ground, `${c.place} ${c.gait}, ${body}: metres a stride`).toBeGreaterThanOrEqual(least(c, body))
    })
  }
})

describe('and the foot that carries it stays where it stands', () => {
  for (const c of CASES)
    it(`${c.place} ${c.gait}`, () => {
      for (const body of BODIES) {
        const { slip, cadence } = of(c, body)
        // (NaN, no foot ever seen to stand, does not pass)
        expect(slip, `${c.place} ${c.gait}, ${body}: mid-stance slip`).toBeLessThanOrEqual(0.05)
        expect(cadence, `${c.place} ${c.gait}, ${body}: strides a second`).toBeGreaterThan(0.8)
      }
    })
})

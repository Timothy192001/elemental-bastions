import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import impact from '../src/features/siege-volley-impact/register.ts'
import lead from '../src/features/siege-volley-lead/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const step = Army.prototype.step
const cleanup: (() => void)[] = []
beforeEach(() => {
  for (const p of [impact, lead]) cleanup.push(p.mount!({} as FeatureContext) as () => void)
})
afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  vi.restoreAllMocks()
  expect(Army.prototype.step).toBe(step)
})

function draw() {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  new Outwatch(m)
  m.begin()
  m.step(0.05)
  const army = new Army(m, 'low')
  const band = m.bands.get('outwatch-scouts')!
  const [first, farther, next] = band.q.members
  const { x, z } = army.figures[3]
  Object.assign(first, { x, z })
  Object.assign(farther, { x: x + 3, z })
  Object.assign(next, { x: x + 2, z })
  // A closer defender in another squad should not pull the volley away.
  Object.assign(m.bands.get('outwatch-wing1')!.q.members[0], { x: x + 0.5, z })
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(first.id)
  const fall = () => {
    expect(m.army.hit(first.id, { damage: 500, knock: 0, fromX: x, fromZ: z - 1 })?.killed).toBe(true)
  }
  return { army, m, band, first, farther, next, fall }
}

function release(army: Army, dt: number) {
  for (let i = 0; i < 1 / dt && army.flight(7) < 0; i++) army.step(dt)
  expect(army.flight(7)).toBeGreaterThanOrEqual(0)
}

it.each([30, 60, 120])('leads the nearest squad mate and commits one volley at %i Hz', hz => {
  const { army, m, first, next, fall } = draw()
  const strike = vi.spyOn(m, 'strikeAt')
  const dt = 1 / hz
  for (let i = 0; i < hz / 3; i++) army.step(dt)
  expect(army.target).toBe(first.id)
  fall()
  Object.assign(next, { vx: 1, vz: 0, pace: 2, tx: next.x + 1, tz: next.z })
  release(army, dt)
  expect(army.target).toBe(next.id)
  expect(army.tx).toBe(next.tx)
  expect(army.tz).toBe(next.z)
  const locked = army.tx
  next.x += 2
  for (let i = 0; i < 3 * hz; i++) army.step(dt)
  expect(army.tx).toBe(locked)
  expect(strike).toHaveBeenCalledTimes(1)
  expect(strike.mock.calls[0].slice(0, 3)).toEqual(['attacker', next.id, 42])
  expect(strike.mock.results[0].value).toBe(true)
  expect(army.fire()).toMatch(/ready/i)
})

it.each(['released', 'routed', 'on wall', 'behind wall', 'stunned', 'distant'])('leaves the aim alone when %s', reason => {
  const { army, m, first, next, farther, band, fall } = draw()
  if (reason === 'released') release(army, 0.05)
  if (reason === 'routed') band.q.broken = true
  if (reason === 'on wall') band.onWall = true
  if (reason === 'behind wall') {
    army.tz = first.z = m.ground.field.wall.faceZ - 0.2
    next.z = first.z + 0.4
  }
  if (reason === 'stunned') next.stunT = 1
  if (reason === 'distant') next.x += 2
  farther.x += 5
  const { tx, tz } = army
  fall()
  army.step(0.05)
  expect([army.target, army.tx, army.tz]).toEqual([first.id, tx, tz])
})

it('still resolves a late casualty inside the locked spread at impact', () => {
  const { army, next, fall } = draw()
  release(army, 0.05)
  const { tx, tz } = army
  fall()
  Object.assign(next, { x: tx + 0.3, z: tz })
  for (let i = 0; i < 50; i++) army.step(0.05)
  expect([army.target, army.tx, army.tz]).toEqual([next.id, tx, tz])
})

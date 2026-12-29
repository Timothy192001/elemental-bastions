// A beaten fighter comes to rest: measured on the exported fighters' skeletons and the real fall, with the plugin on and off.
import { afterEach, expect, it } from 'vitest'
import type { FeatureContext } from '../src/features/types.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/fallen-fighter-rest/register.ts'
import type { Fallen } from '../src/features/fallen-fighter-rest/register.ts'
import { ContactShadows } from '../src/game/contact-shadow.ts'
import { KitRunner } from '../src/game/kit-run.ts'
import { MotionBody } from '../src/game/motion-body.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
const LIMBS = ['lowerarm_l', 'hand_l', 'middle_03_l', 'lowerarm_r', 'hand_r', 'middle_03_r', 'foot_l', 'ball_l', 'foot_r', 'ball_r'] as const
const ALL = ['pelvis', 'spine_03', 'Head', 'calf_l', 'calf_r', ...LIMBS] as const
type Joint = (typeof ALL)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
let off: (() => void) | null = null
const mount = (): void => void (off = plugin.mount!({} as FeatureContext) as () => void)
afterEach(() => {
  off?.()
  off = null
})

function tick(h: TestHero, dt: number): void {
  h.holder.updateMatrixWorld(true)
  h.drive.follow(h.holder.matrixWorld.elements, dt)
  h.drive.update(dt, h.state)
  h.holder.updateMatrixWorld(true)
}
const hero = (body: (typeof BODIES)[number]): TestHero => {
  const h = new TestHero(libs.get(body)!, false)
  h.drive.element = body
  for (let i = 0; i < 60; i++) tick(h, 1 / 60)
  return h
}
/** Every joint's height, frame by frame, from the last blow on. */
function fall(body: (typeof BODIES)[number], hz = 60, seconds = 3): Record<Joint, number>[] {
  const h = hero(body)
  h.state.alive = false
  return Array.from({ length: seconds * hz }, () => {
    tick(h, 1 / hz)
    return Object.fromEntries(ALL.map((j) => [j, h.at(j, true).y])) as Record<Joint, number>
  })
}

it('is one of the features', () => {
  expect(plugin.id).toBe('fallen-fighter-rest')
})

for (const body of BODIES)
  it(`${body}: hands and boots lie on the ground, and the body does not rise again`, () => {
    for (const hz of [60, 30]) {
      const was = fall(body, hz)
      mount()
      const now = fall(body, hz)
      off!()
      off = null
      const end = now[now.length - 1]
      const before = was[was.length - 1]
      // what it is for: the clip leaves them up there
      expect(Math.max(...LIMBS.map((j) => before[j]))).toBeGreaterThan(0.17)
      for (const j of LIMBS) {
        expect(end[j], `${j} at rest`).toBeLessThan(0.135)
        expect(end[j], `${j} at rest`).toBeGreaterThan(0.015)
      }
      const rise = (all: Record<Joint, number>[]): number => {
        let low = Infinity
        let most = 0
        for (const f of all.slice(Math.round(hz * 0.95))) {
          low = Math.min(low, f.pelvis)
          most = Math.max(most, f.pelvis - low)
        }
        return most
      }
      expect(rise(was)).toBeGreaterThan(0.04)
      expect(rise(now)).toBeLessThan(0.002)
      // the fall itself is the clip's
      for (let i = 0; i < hz * 0.85; i++) for (const j of ALL) expect(now[i][j]).toBeCloseTo(was[i][j], 6)
      // nothing goes through the ground on the way, or jumps
      for (let i = Math.round(hz * 0.85); i < now.length; i++) for (const j of ALL) {
        expect(now[i][j], `${j}, frame ${i} at ${hz}`).toBeGreaterThan(0.012)
        const step = Math.abs(now[i][j] - now[i - 1][j]) * hz
        const clip = Math.max(...was.slice(Math.max(1, i - 3), i + 4).map((f, k) => Math.abs(f[j] - was[Math.max(1, i - 3) + k - 1][j]) * hz))
        expect(step, `${j}, frame ${i} at ${hz}: m/s`).toBeLessThan(clip + 1.2)
      }
      // and then they lie still
      const late = now[now.length - Math.round(hz / 2)]
      for (const j of ALL) expect(end[j]).toBeCloseTo(late[j], 4)
    }
  })

it('leaves a knockdown, and whoever gets up again, alone', () => {
  const run = (): number[] => {
    const h = hero('earth')
    const out: number[] = []
    h.state.alive = false
    for (let i = 0; i < 120; i++) tick(h, 1 / 60)
    h.state.alive = true
    for (let i = 0; i < 60; i++) tick(h, 1 / 60)
    out.push(...h.turns())
    for (let i = 0; i < 90; i++) {
      h.state.downT = i / 60
      tick(h, 1 / 60)
      out.push(...h.turns())
    }
    return out
  }
  const was = run()
  mount()
  const now = run()
  expect(now.length).toBe(was.length)
  expect(now.reduce((most, x, i) => Math.max(most, Math.abs(x - was[i])), 0)).toBeLessThan(1e-4)
})

it('begins anew when a body falls twice without getting up in between', () => {
  mount()
  const h = hero('water')
  const down = (): number[] => {
    h.state.alive = false
    h.drive.body.event({ kind: 'die' })
    return Array.from({ length: 150 }, () => {
      tick(h, 1 / 60)
      return h.at('foot_r', true).y
    })
  }
  const first = down()
  const second = down()
  // (once the blow has flowed into the fall, the same fall again)
  for (let i = 30; i < 150; i++) expect(second[i], `frame ${i}`).toBeCloseTo(first[i], 2)
})

const man = (o: Partial<Fallen> = {}): Fallen & { alive: boolean; deadT: number } =>
  ({ alive: false, deadT: 0, figure: {}, hitT: 0, hurt: 0.14, burnT: 2, frostT: 1, heatT: 0, ...o }) as Fallen & { alive: boolean; deadT: number }

it('lets the looks of the last blow wear off, by the time they are down', () => {
  const { begin } = ContactShadows.prototype
  const { clear } = KitRunner.prototype
  ContactShadows.prototype.begin = () => {}
  KitRunner.prototype.clear = () => {}
  try {
    mount()
    const beaten = man()
    const stands = man({ alive: true })
    const horde = man({ figure: undefined })
    KitRunner.prototype.clear.call({ host: { units: () => [beaten, stands, horde] } } as unknown as KitRunner)
    const picture = (): void => ContactShadows.prototype.begin.call({} as ContactShadows, null as never, null as never, 0)
    picture()
    expect(beaten).toMatchObject({ hitT: 0, hurt: 0.14, burnT: 2, frostT: 1, heatT: 0 })
    beaten.deadT = 0.1
    picture()
    // (a second picture of the same moment, as in a pause)
    picture()
    expect(beaten.hitT).toBeCloseTo(0.1)
    expect(beaten.hurt).toBeCloseTo(0.04)
    expect(beaten.heatT).toBeCloseTo(0.1)
    beaten.deadT = 2.5
    picture()
    expect(beaten).toMatchObject({ hurt: 0, burnT: 0, frostT: 0, heatT: -1 })
    expect(beaten.hitT).toBeCloseTo(2.5)
    // up, and beaten once more
    Object.assign(beaten, { deadT: 0.05, hitT: 0, hurt: 0.14 })
    picture()
    expect(beaten.hurt).toBeCloseTo(0.09)
    stands.deadT = horde.deadT = 1
    picture()
    expect([stands.hitT, stands.hurt, horde.hitT, horde.hurt]).toEqual([0, 0.14, 0, 0.14])
    off!()
    off = null
    beaten.deadT = 0.1
    ContactShadows.prototype.begin.call({} as ContactShadows, null as never, null as never, 0)
    expect(beaten.hurt).toBeCloseTo(0.09)
  } finally {
    off?.()
    off = null
    ContactShadows.prototype.begin = begin
    KitRunner.prototype.clear = clear
  }
})

it('adds next to nothing to a tick\'s garbage, and puts everything back', () => {
  const { update, write } = MotionBody.prototype
  const h = hero('fire')
  h.state.alive = false
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 200; i++) tick(h, 1 / 60)
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 200)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 10_000; i++) tick(h, 1 / 60)
  const was = median()
  mount()
  for (let i = 0; i < 10_000; i++) tick(h, 1 / 60)
  const now = median()
  console.log(`a fallen fighter: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
  off!()
  off = null
  expect(MotionBody.prototype.update).toBe(update)
  expect(MotionBody.prototype.write).toBe(write)
}, 60_000)

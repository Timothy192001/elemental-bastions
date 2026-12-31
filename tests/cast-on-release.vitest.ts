// A quick skill leaves the hands as they throw it (src/features/cast-on-release): measured on the exported fighters' skeletons and
// clips with the plugin on and off, beside the feature that does the same for heavies.
import { afterAll, beforeAll, expect, it } from 'vitest'
import blowsOnTime from '../src/features/blows-on-time/register.ts'
import plugin from '../src/features/cast-on-release/register.ts'
import { GOES_OFF, RELEASE, SOONEST, leavesAfter, releaseAt, tooShort } from '../src/features/cast-on-release/rules.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { COMBOS } from '../src/game/combo.ts'
import { KIT } from '../src/game/kit.ts'
import { MotionDrive, type StrikePlan } from '../src/game/motion-drive.ts'
import type { MotionClip } from '../src/game/motion-types.ts'
import { TECH } from '../src/game/techniques.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
let blowsOff = (): void => {}
beforeAll(() => { blowsOff = blowsOnTime.mount!({} as FeatureContext) as () => void })
afterAll(() => blowsOff())

/** What the game tells the body of a skill that is let go at once (s). */
const AT_ONCE = 0.1

/** Every quick skill of a computer's fighter that was thrown late: its kata, what the game says of its time, and when it goes off. */
const SKILLS: readonly { name: string; body: Body; cast: string; lead: number; off: number; clip: string }[] = [
  { name: "Flame's Lightning", body: 'fire', cast: 'Kata_Lightning', lead: TECH.lead.cannon, off: KIT.lightning.windup, clip: 'fire.lightning' },
  { name: "Tide's Water Jet", body: 'water', cast: 'Kata_WaterJet', lead: AT_ONCE, off: 0.1, clip: 'water.jet' },
  { name: "Tide's Ice Spear", body: 'water', cast: 'Kata_AirThrow', lead: AT_ONCE, off: 0.1, clip: 'ice.spikes' },
  { name: "Tide's Ice Prison", body: 'water', cast: 'Kata_IcePrison', lead: 0.1, off: 0.1, clip: 'ice.prison' },
  { name: "Tide's Water Wall", body: 'water', cast: 'Kata_WaterWall', lead: 0.1, off: 0.1, clip: 'ice.wall' },
  { name: "Stone's Pillar", body: 'earth', cast: 'Kata_PillarRise', lead: 0.1, off: 0.1, clip: 'earth.pillar' },
  { name: "Gale's Air Blast", body: 'air', cast: 'Kata_Palm', lead: AT_ONCE, off: 0.1, clip: 'air.push' },
]

interface Inside { own: { kind: string; plan: StrikePlan | null } | null; show: { clip: string; t: number }; clipOf(n: string): MotionClip | null }
interface Tick { t: number; clip: string; at: number; joints: number[][]; turns: number[] }
type What = { cast: string; lead: number } | { blow: number } | null
const JOINTS = ['hand_l', 'hand_r', 'ball_l', 'ball_r', 'pelvis'] as const

/** A second on their feet (or on the run), then `what`, and two seconds of what comes after. */
function play(body: Body, on: boolean, what: What, { hz = 60, speed = 0, calm = false, guard = false } = {}): Tick[] {
  const off = put(on)
  try {
    const h = new TestHero(libs.get(body)!, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = 6
    const inside = h.drive as unknown as Inside
    const dur = what && 'blow' in what ? COMBOS[body][what.blow].dur : 0
    const rows: Tick[] = []
    for (let i = -hz; i < 2 * hz; i++) {
      const t = i / hz
      const striking = i >= 0 && t < dur - 1e-6
      h.holder.position.z += speed / hz
      Object.assign(h.state, {
        speed, blocking: guard, comboStep: striking ? (what as { blow: number }).blow : -1, comboT: striking ? t : 0, comboDur: dur,
        cast: what && 'cast' in what && i === 0 ? what.cast : '', castLead: what && 'cast' in what ? what.lead : 0.1,
      })
      h.drive.wish(0, speed ? 1 : 0, speed > 6.4)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
      h.drive.update(1 / hz, h.state)
      h.holder.updateMatrixWorld(true)
      if (i >= -3) rows.push({ t, clip: inside.own ? inside.show.clip : '', at: inside.show.t, joints: JOINTS.map((n) => h.at(n).toArray()), turns: h.turns() })
    }
    return rows
  } finally {
    off()
  }
}
const same = (a: Tick[], b: Tick[]): boolean => a.length === b.length && a.every((r, i) => r.turns.every((x, k) => x === b[i].turns[k]))
/** when the clip comes to its release (s) */
const comes = (r: Tick[], release: number): number => {
  const i = r.findIndex((x) => x.t >= 0 && x.clip !== '' && x.at >= release - 1e-4)
  return i < 0 ? Infinity : i === 0 || r[i - 1].clip === '' ? r[i].t : r[i - 1].t + ((release - r[i - 1].at) / (r[i].at - r[i - 1].at)) * (r[i].t - r[i - 1].t)
}
/** how far a joint is, at most, from where its own way of the last two ticks would have it (m) */
const jolt = (r: Tick[]): number => {
  let far = 0
  for (let i = 2; i < r.length; i++) for (let j = 0; j < JOINTS.length; j++) far = Math.max(far, Math.hypot(...[0, 1, 2].map((k) => r[i].joints[j][k] - 2 * r[i - 1].joints[j][k] + r[i - 2].joints[j][k])))
  return far
}
const release = (body: Body, clip: string): number => releaseAt(clip, libs.get(body)!.get(clip as never).fx)

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('cast-on-release')
  const drive = MotionDrive.prototype as unknown as { moves: unknown }
  const { moves } = drive
  expect(typeof moves).toBe('function')
  const off = put(true)
  expect(drive.moves).not.toBe(moves)
  off()
  expect(drive.moves).toBe(moves)
})

it('finds in every clip the mark at which it lets go, after the gathering', () => {
  for (const { body, clip } of SKILLS) expect(release(body, clip), clip).toBeGreaterThan(libs.get(body)!.get(clip as never).strike + 0.2)
  expect(new Set(SKILLS.map((s) => s.clip))).toEqual(new Set(Object.keys(RELEASE)))
  expect(releaseAt('fire.jab.l', [{ name: 'fire_jab', t: 0.3 }]), 'a clip that is right as it is').toBe(-1)
  expect(releaseAt('water.jet', [{ name: 'gather', t: 0.2 }]), 'an export without the mark').toBe(-1)
})

it('knows when a skill leaves', () => {
  expect(leavesAfter('Kata_Lightning', 0.4)).toBe(GOES_OFF.Kata_Lightning)
  expect(leavesAfter('Kata_WaterJet', 0.05)).toBe(SOONEST)
  expect(leavesAfter('Kata_WaterJet', 0.3)).toBe(0.3)
  expect(tooShort(0.83, 0.1)).toBe(true)
  expect(tooShort(0.63, 0.36), 'blows-on-time has that one').toBe(false)
})

it('shows every quick skill thrown as it goes off, at 30, 60 and 120 frames a second', () => {
  const told: string[] = []
  for (const { name, body, cast, lead, off, clip } of SKILLS) {
    const at = release(body, clip)
    const late = (on: boolean, hz: number): number => comes(play(body, on, { cast, lead }, { hz }), at) - off
    const was = late(false, 60)
    const now = [30, 60, 120].map((hz) => late(true, hz))
    told.push(`${name}: ${Math.round(was * 1000)} -> ${now.map((x) => Math.round(x * 1000)).join(' / ')} ms after it has left`)
    expect(play(body, true, { cast, lead }).some((r) => r.clip === clip), `${name} is played by ${clip}`).toBe(true)
    expect(was, `${name}: it was late`).toBeGreaterThan(0.12)
    for (const x of now) expect(Math.abs(x), name).toBeLessThan(0.012)
  }
  console.log(told.join('\n'))
}, 60_000)

it('throws without a jerk, from a stand and on the run', () => {
  const told: string[] = []
  const bad: string[] = []
  for (const { name, body, cast, lead } of SKILLS) for (const speed of [0, 4.6]) {
    const [a, b] = [false, true].map((on) => jolt(play(body, on, { cast, lead }, { speed })))
    told.push(`${name} at ${speed} m/s: ${Math.round(a * 100)} -> ${Math.round(b * 100)} cm`)
    if (b >= Math.max(0.3, a * 1.25)) bad.push(told[told.length - 1])
  }
  console.log(told.join('\n'))
  expect(bad).toEqual([])
}, 60_000)

it('leaves all else exactly as it was', () => {
  const casts: Record<Body, [string, number][]> = {
    fire: [['Kata_Punch', 0.1], ['Kata_FireWall', 0.1], ['Kata_Cannon', 0.4], ['Kata_AxeKick', TECH.lead.wheel]],
    water: [['Kata_Palm', 0.22], ['Kata_Heal', 0.1], ['Kata_WaterJet', 0.6]],
    earth: [['Kata_StompPunch', 0.35], ['Kata_EarthWall', 0.1], ['Kata_Armour', 0.1], ['Kata_LiftThrow', TECH.lead.boulder]],
    air: [['Kata_AirWall', 0.1], ['Kata_Chop', 0.1], ['Kata_Updraft', 0.1], ['Kata_Palm', 0.6]],
  }
  for (const body of BODIES) {
    const cases: [string, What, Parameters<typeof play>[3]][] = [
      ['a stand', null, {}], ['a jog', null, { speed: 4.6 }], ['a sprint', null, { speed: 9.74 }], ['a guard on the move', null, { speed: 3, guard: true }],
      ['the walk at home', null, { speed: 1.6, calm: true }], ['the sprint at home', null, { speed: 9.1, calm: true }],
      ...[0, 1, 2, 3, 4].map((blow): [string, What, object] => [`blow ${blow + 1}`, { blow }, {}]),
      ...casts[body].map(([cast, lead]): [string, What, object] => [cast, { cast, lead }, {}]),
    ]
    for (const [name, what, asked] of cases) expect(same(play(body, false, what, asked), play(body, true, what, asked)), `${body}: ${name}`).toBe(true)
  }
}, 60_000)

it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('water')!, false)
  h.drive.element = 'water'
  h.state.foeDist = 6
  let n = 0
  const tick = (): void => {
    h.state.cast = n++ % 90 === 0 ? 'Kata_WaterJet' : ''
    h.state.castLead = 0.1
    h.drive.wish(0, 0, false)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 270; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 270)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 12_000; i++) tick()
  const was = median()
  const off = put(true)
  for (let i = 0; i < 12_000; i++) tick()
  const now = median()
  off()
  console.log(`one skill after another: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)

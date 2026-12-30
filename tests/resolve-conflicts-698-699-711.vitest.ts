// PRs #698 (blow-rubble), #699 (fighting-reversals: the planted cut) and #711 (duel-pursuit), brought onto main in one folder:
// src/features/resolve-conflicts-698-699-711. Each PR's own checks, on the part of this folder that carries it, and that the
// three live side by side: found by the registry, mounted together, and everything they wrap given back.
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DebrisMesh } from '../src/features/combat-hit-sparks-debris/mesh.ts'
import { DebrisPool } from '../src/features/combat-hit-sparks-debris/pool.ts'
import { MINDS, lace } from '../src/features/arena-team-modes/rules.ts'
import footwork from '../src/features/duel-sidestep-footwork/register.ts'
import theirs from '../src/features/fighting-reversals/register.ts'
import { REVERSE, brakes, running, turned } from '../src/features/fighting-reversals/rules.ts'
import type { Stride } from '../src/features/fighting-reversals/stride.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { modesOf } from '../src/features/registry.ts'
import plugin from '../src/features/resolve-conflicts-698-699-711/register.ts'
import { ACROSS } from '../src/features/resolve-conflicts-698-699-711/pursuit.ts'
import { ASIDE, CUT, SPIN, reversals } from '../src/features/resolve-conflicts-698-699-711/reversals.ts'
import { breakUp, rubble } from '../src/features/resolve-conflicts-698-699-711/rubble.ts'
import { FRAGMENT, VERTEX, changed, die } from '../src/features/resolve-conflicts-698-699-711/rubble-shape.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { BRAIN, assess, type BrainUnit } from '../src/game/brain.ts'
import { DUEL } from '../src/game/duel.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { Legs } from '../src/game/motion-legs.ts'
import type { MotionInput } from '../src/game/motion-types.ts'

const found = import.meta.glob<{ default?: FeaturePlugin }>('../src/features/*/register.ts', { eager: true })

/** Everything the folder wraps or changes, so it can be compared before and after. */
const wrapped = (): unknown[] => [
  DebrisMesh.prototype.draw,
  MotionBody.prototype.update,
  Legs.prototype.update,
  (Legs.prototype as unknown as { hold: unknown }).hold,
  BRAIN.engageRange,
  BRAIN.leashRange,
  REVERSE.spin,
]

describe('the folder', () => {
  it('is one feature the registry finds, and the PRs are no folders of their own', () => {
    expect(found['../src/features/resolve-conflicts-698-699-711/register.ts']?.default).toBe(plugin)
    expect(plugin.id).toBe('resolve-conflicts-698-699-711')
    expect(plugin.label.trim().length).toBeGreaterThan(0)
    for (const id of ['blow-rubble', 'duel-pursuit']) expect(found[`../src/features/${id}/register.ts`], id).toBeUndefined()
    // main's own stays where it is, and is put aside while this is on
    expect(found['../src/features/fighting-reversals/register.ts']?.default).toBe(theirs)
    expect(CUT.most).toBeGreaterThan(REVERSE.most)
  })

  it('mounts with main\'s fighting-reversals before or after it, and gives everything back', () => {
    const before = wrapped()
    for (const first of [true, false]) {
      const offs: Array<() => void> = []
      if (first) offs.push(theirs.mount!({} as FeatureContext) as () => void)
      offs.push(plugin.mount!({} as FeatureContext) as () => void)
      if (!first) offs.push(theirs.mount!({} as FeatureContext) as () => void)
      const on = wrapped()
      expect(on[0], 'the debris draw is wrapped').not.toBe(before[0])
      expect(on[1], 'the body is wrapped').not.toBe(before[1])
      expect(on[2], 'the legs are wrapped (the hips sink)').not.toBe(before[2])
      expect(on[3], 'the hold is wrapped').not.toBe(before[3])
      expect(on[6], "main's reversals are put aside").toBe(ASIDE)
      plugin.onModeChange!({ mode: 'duel' } as FeatureContext, 'duel')
      expect([BRAIN.engageRange, BRAIN.leashRange]).toEqual([ACROSS, ACROSS])
      plugin.onModeChange!({ mode: 'base' } as FeatureContext, 'base')
      expect([BRAIN.engageRange, BRAIN.leashRange], 'the Base keeps the game brain').toEqual([before[4], before[5]])
      plugin.onModeChange!({ mode: 'duel' } as FeatureContext, 'duel')
      for (const off of offs.reverse()) off()
      expect(wrapped(), first ? "main's under it" : "main's over it").toEqual(before)
    }
    // the registry takes them off in the order they came (`dispose`): whoever wrapped first may keep an empty shell over the
    // other's, but every number is back, and nothing is put aside any more
    const offs = [theirs.mount!({} as FeatureContext) as () => void, plugin.mount!({} as FeatureContext) as () => void]
    for (const off of offs) off()
    expect(wrapped().slice(4)).toEqual(before.slice(4))
  })

  it('still draws debris with the broken-rock look while everything is on', () => {
    const off = plugin.mount!({} as FeatureContext) as () => void
    try {
      const look = new DebrisMesh(new DebrisPool(16, () => 0, 3), new THREE.Scene())
      look.draw()
      expect(look.mesh.material.vertexShader).toContain('ebBroken(')
      expect(look.mesh.material.fragmentShader).toContain('ebStone(')
    } finally {
      off()
    }
  })

  it('makes nothing in a frame', () => {
    const ctx = { mode: 'duel' } as FeatureContext
    const off = plugin.mount!(ctx) as () => void
    try {
      for (let i = 0; i < 20_000; i++) plugin.update!(ctx, 1 / 60)
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 20_000; i++) plugin.update!(ctx, 1 / 60)
      expect((process.memoryUsage().heapUsed - from) / 20_000).toBeLessThan(8)
    } finally {
      plugin.onModeChange!({ mode: 'menu' } as FeatureContext, 'menu')
      off()
    }
  })
})

const make = () => {
  const pool = new DebrisPool(32, () => 0, 3)
  return { pool, look: new DebrisMesh(pool, new THREE.Scene()) }
}

describe('#698 broken rock', () => {
  it('finds every place it changes in the shader of the pieces, once', () => {
    const { vertexShader, fragmentShader } = make().look.mesh.material
    expect(changed(vertexShader, VERTEX)).toContain('ebBroken(normalize(p), aLook.y)')
    expect(changed(fragmentShader, FRAGMENT)).toContain('ebStone(c, vLook.y)')
  })

  it('changes nothing if the shader is not the one it knows', () => {
    const { mesh } = make().look
    const { geometry } = mesh
    const text = (mesh.material.vertexShader = mesh.material.vertexShader.replace('vec3 p = position;', 'vec3 p = position * 1.0;'))
    expect(breakUp(mesh)).toBe(false)
    expect(mesh.geometry).toBe(geometry)
    expect(mesh.material.vertexShader).toBe(text)
    expect(changed('a a', [['a', 'b']])).toBeNull()
  })

  it('has the die it was in 80 sides, on the same 20 flat faces and wound the same way', () => {
    const old = new THREE.IcosahedronGeometry(1, 0).getAttribute('position')
    const g = die()
    const [one, two] = [g.getAttribute('position'), g.getAttribute('aMate')]
    expect(one.count).toBe(240)
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(one, i).add(new THREE.Vector3().fromBufferAttribute(two, i)).multiplyScalar(0.5)
    const side = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => b.clone().sub(a).cross(c.clone().sub(a))
    for (let f = 0; f < 20; f++) {
      const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(old, f * 3 + i))
      const whole = side(a, b, c)
      const sum = new THREE.Vector3()
      for (let t = 0; t < 4; t++) sum.add(side(at(f * 12 + t * 3), at(f * 12 + t * 3 + 1), at(f * 12 + t * 3 + 2)))
      expect(sum.distanceTo(whole)).toBeLessThan(1e-5)
      for (let i = 0; i < 12; i++) expect(Math.abs(at(f * 12 + i).sub(a).dot(whole))).toBeLessThan(1e-5)
    }
  })

  describe('mounted', () => {
    const { draw } = DebrisMesh.prototype
    let away: void | (() => void)
    beforeEach(() => { away = rubble.mount() })
    afterEach(() => { if (away) away() })

    it('breaks each lot of pieces up once, before anything flies, and moves them as before', () => {
      const { pool, look } = make()
      const old = look.mesh.geometry
      const tint = old.getAttribute('aTint')
      look.draw()
      const { geometry, material } = look.mesh
      expect(geometry).not.toBe(old)
      expect(geometry.getAttribute('aTint')).toBe(tint)
      expect(look.mesh.count).toBe(0)
      const { version } = material
      pool.burst('stone', 0, 1.2, 0, 1, 0, 1)
      for (let i = 0; i < 20; i++) {
        pool.update(1 / 60)
        look.draw()
      }
      expect(look.mesh.geometry).toBe(geometry)
      expect(material.version).toBe(version)
      expect(look.mesh.count).toBe(pool.live)

      if (away) away()
      const plain = make()
      plain.pool.burst('stone', 0, 1.2, 0, 1, 0, 1)
      for (let i = 0; i < 20; i++) plain.pool.update(1 / 60)
      plain.look.draw()
      expect(plain.look.mesh.instanceMatrix.array).toEqual(look.mesh.instanceMatrix.array)
    })

    it('leaves nothing behind', () => {
      expect(DebrisMesh.prototype.draw).not.toBe(draw)
      if (away) away()
      expect(DebrisMesh.prototype.draw).toBe(draw)
      const { look } = make()
      const old = look.mesh.geometry
      look.draw()
      expect(look.mesh.geometry).toBe(old)
    })
  })
})

describe('#711 duel pursuit', () => {
  const at = (mode: string): FeatureContext => ({ mode }) as FeatureContext
  const frame = (mode: string): void => plugin.update!(at(mode), 1 / 60)
  const change = (mode: string): void => plugin.onModeChange!(at(mode), mode)
  const sight = (): number[] => [BRAIN.engageRange, BRAIN.leashRange]
  const body = (id: number, faction: BrainUnit['faction'], z: number): BrainUnit => ({ id, faction, role: 'captain', x: 0, z, hp: 100, maxHp: 100, alive: true })
  /** whom an opponent on one side of the ring goes for when the player is `d` m away */
  const goesFor = (d: number, currentId = -1): number | undefined => {
    const foe = body(2, 'water', d / 2)
    return assess(foe, [body(1, 'fire', -d / 2), foe], { currentId, seed: 3 }).target?.id
  }

  afterEach(() => {
    change('menu')
    expect(sight(), 'the brain is as it was').toEqual([11, 13])
  })

  it('goes after the player from anywhere in the ring', () => {
    expect(goesFor(14, 1), 'what was wrong: at 14 m they are forgotten').toBeUndefined()
    expect(goesFor(11.5)).toBeUndefined()
    for (const mode of ['duel', 'trial']) {
      change(mode)
      for (const d of [2, 9, 14, 25, 2 * DUEL.ring, 2 * DUEL.ring + 4]) expect(goesFor(d), `${mode}, ${d} m`).toBe(1)
      change('menu')
    }
  })

  it('leaves every other mode alone, and Trial 2', () => {
    for (const mode of ['menu', 'city', 'visit', 'base', 'siege', 'stand', 'conquest', 'assault', 'trial2']) {
      change('duel')
      change(mode)
      frame(mode)
      expect(sight(), mode).toEqual([11, 13])
    }
  })

  it('is asked in every duel, and on the first frame of any other mode', () => {
    expect(modesOf(plugin), 'the registry gives this folder every frame of every mode').toBeNull()
    // a frame of a team fight's own number, in the menu: duel-pursuit was not asked then, and neither is this
    change('menu')
    frame('menu')
    const table = BRAIN as unknown as Record<string, number>
    table.engageRange = ACROSS
    frame('menu')
    expect(BRAIN.engageRange).toBe(ACROSS)
    table.engageRange = 11
    // a duel's every frame is
    change('duel')
    table.engageRange = 11
    frame('duel')
    expect(sight()).toEqual([ACROSS, ACROSS])
    // and the first of the menu, after a team fight put back what it found in its own update
    table.engageRange = ACROSS
    frame('menu')
    expect(sight()).toEqual([11, 13])
  })

  it('leaves a team fight its own sight, in whatever order the two come and go', () => {
    const table = BRAIN as unknown as Record<string, number>
    expect(MINDS.engageRange).not.toBe(ACROSS)
    // the teams are on before this looks, as in the game
    let off = lace(table, MINDS)
    change('duel')
    frame('duel')
    expect(sight()).toEqual([46, 46])
    off()
    change('menu')
    frame('menu')
    expect(sight()).toEqual([11, 13])
    // a duel first, then a team fight without leaving the mode
    change('duel')
    off = lace(table, MINDS)
    frame('duel')
    expect(sight()).toEqual([46, 46])
    change('menu') // the news of the menu comes first, then the teams' update, then this one's
    off()
    frame('menu')
    expect(sight()).toEqual([11, 13])
  })

  it('changes nothing else of the brain', () => {
    const was = { ...BRAIN }
    change('duel')
    expect({ ...BRAIN }).toEqual({ ...was, engageRange: ACROSS, leashRange: ACROSS })
  })

  it('puts the old sight back when it is taken away', () => {
    const off = plugin.mount!(at('duel')) as () => void
    change('duel')
    off()
    expect(sight()).toEqual([11, 13])
  })
})

describe('#699 planted cuts', () => {
const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const PACE = { fire: 5.3, water: 5.2, earth: 4.6, air: 6 }
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const WAYS = { left: [1, 0], right: [-1, 0], in: [0, 1], out: [0, -1], leftIn: [0.707, 0.707], rightOut: [-0.707, -0.707] } as const
type Way = keyof typeof WAYS
const ctx = {} as FeatureContext
/** on: the game as it is with this folder (main's `fighting-reversals` under it, put aside); off: before either. */
const put = (on: boolean): (() => void) => {
  const offs = [footwork, ...(on ? [theirs] : [])].map((p) => p.mount!(ctx) as () => void)
  if (on) offs.push(reversals.mount())
  return () => offs.reverse().forEach((off) => off())
}

interface Step { vx: number; vz: number; wish: readonly number[]; h: TestHero; i: number }
/** A body moved as the game moves it: `way(i)` is where the stick points at tick `i`. */
function play(body: Body, ticks: number, way: (i: number) => readonly number[], see: (s: Step) => void, { hz = 60, slow = 1, state = (_i: number): object => ({}) } = {}): void {
  const h = new TestHero(libs.get(body)!, false)
  h.drive.element = body
  const dt = 1 / hz
  let vx = 0
  let vz = 0
  for (let i = 0; i < ticks; i++) {
    const wish = way(i)
    const dx = wish[0] * PACE[body] * slow - vx
    const dz = wish[1] * PACE[body] * slow - vz
    const d = Math.hypot(dx, dz)
    const m = Math.min(1, ((vx * wish[0] + vz * wish[1] < 0 || !(wish[0] || wish[1]) ? 43 : 32) * dt) / (d || 1))
    vx += dx * m
    vz += dz * m
    h.holder.position.x += vx * dt
    h.holder.position.z += vz * dt
    Object.assign(h.state, { speed: Math.hypot(vx, vz) }, state(i))
    h.drive.wish(wish[0], wish[1])
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
    h.holder.updateMatrixWorld(true)
    see({ vx, vz, wish, h, i })
  }
}

const LEADS = [0, 4, 8, 12, 16, 20, 24, 28]
/** Out of `from` into `to`, from eight places of the stride: the sharpest jump of a boot between ticks (worst), how far the
 *  boot that slides least goes over the ground in the 0.37 s of the turn, and the longest a boot stands (means). */
function reverse(body: Body, from: Way, to: Way, on: boolean, hz = 60): { jolt: number; slid: number; stood: number } {
  const off = put(on)
  const k = 60 / hz
  const o = { jolt: 0, slid: 0, stood: 0 }
  try {
    for (const lead of LEADS) {
      const at = Math.round((54 + lead) / k)
      let a: number[] = []
      let b: number[] = []
      let was: number[] = []
      const still = [0, 0]
      let best = 0
      play(body, at + Math.round(30 / k), (i) => WAYS[i < at ? from : to], ({ h, i }) => {
        const own = [...h.at('ball_l', true).toArray(), ...h.at('ball_r', true).toArray()]
        const now = [h.at('ball_l'), h.at('ball_r')].flatMap((v) => [v.x, v.z])
        if (i >= at) for (const s of [0, 3]) o.jolt = Math.max(o.jolt, Math.hypot(...[0, 1, 2].map((n) => own[s + n] - 2 * a[s + n] + b[s + n])))
        if (i >= at && i < at + 22 / k) {
          const go = [0, 2].map((s) => Math.hypot(now[s] - was[s], now[s + 1] - was[s + 1]))
          o.slid += Math.min(...go) / LEADS.length
          go.forEach((g, n) => { still[n] = g < 0.012 * k ? still[n] + k : 0; best = Math.max(best, still[n]) })
        }
        b = a
        a = own
        was = now
      }, { hz })
      o.stood += best / LEADS.length
    }
  } finally {
    off()
  }
  return o
}

// (first of all: once every body and pace has been through here, the same tick makes more, with the plugin or without)
it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  let n = 0
  let vx = 0
  // (from side to side without end, a turn every 0.7 s)
  const tick = (): void => {
    const to = n++ % 84 < 42 ? 1 : -1
    const by = (vx * to < 0 ? 43 : 32) / 60
    vx = to > 0 ? Math.min(5.3, vx + by) : Math.max(-5.3, vx - by)
    h.holder.position.x += vx / 60
    h.state.speed = Math.abs(vx)
    h.drive.wish(to, 0)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 168; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 168)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 15_000; i++) tick()
  const was = median()
  const off = put(true)
  for (let i = 0; i < 15_000; i++) tick()
  const now = median()
  off()
  console.log(`from side to side: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(500)
}, 60_000)

it('reads what is there', () => {
  const h = new TestHero(libs.get('fire')!, false)
  const g = h.drive.body.graph as unknown as Stride
  for (const k of ['phase', 'spin', 'behind', 'duty'] as const) expect(typeof g[k], k).toBe('number')
  for (const k of ['sx', 'sz', 'tx', 'tz', 'hip'] as const) expect(typeof g[k].x, k).toBe('number')
  expect(typeof g.moving).toBe('boolean')
  expect(g.w).toHaveLength(g.gaits.length)
  for (const k of ['weigh', 'change'] as const) expect(typeof g[k], k).toBe('function')
  expect(typeof (Legs.prototype as unknown as { hold: unknown }).hold).toBe('function')
})

it('knows a reversal', () => {
  const i = (vx: number, vz: number, wishX: number, wishZ: number): MotionInput => ({ vx, vz, wishX, wishZ } as MotionInput)
  expect(brakes(i(5, 0, -1, 0))).toBe(true)
  expect(brakes(i(5, 0, 1, 0))).toBe(false)
  expect(brakes(i(5, 0, 0, 1))).toBe(false) // a quarter turn is the library's
  expect(brakes(i(5, 0, 0, 0))).toBe(false) // a stop too
  expect(brakes(i(1, 0, -1, 0))).toBe(false)
  expect(turned(i(-0.4, 0, -1, 0), 2, 0)).toBe(true)
  expect(turned(i(0.4, 0, -1, 0), 2, 0)).toBe(false)
  expect(turned(i(0, 0, -1, 0), 2, 0)).toBe(false)
  expect(['loco', 'guard:loco', 'pivot', 'move:x', 'idle', 'air'].filter(running)).toEqual(['loco', 'guard:loco'])
})

for (const body of BODIES) {
  it(`${body}: from side to side, one boot is planted and nothing jumps`, () => {
    for (const [from, to] of [['left', 'right'], ['right', 'left']] as const) {
      const was = reverse(body, from, to, false)
      const now = reverse(body, from, to, true)
      const said = `${from} to ${to}: ${JSON.stringify({ was, now })}`
      expect(now.jolt, said).toBeLessThan(0.27)
      expect(now.jolt, said).toBeLessThan(was.jolt * 0.95)
      expect(now.slid, said).toBeLessThan(was.slid * 0.6)
      expect(now.stood, said).toBeGreaterThan(9)
      expect(now.stood, said).toBeGreaterThan(was.stood * 1.4)
    }
  }, 60_000)
  it(`${body}: in and out, and slantwise`, () => {
    for (const [from, to] of [['in', 'out'], ['out', 'in'], ['leftIn', 'rightOut'], ['rightOut', 'leftIn']] as const) {
      const was = reverse(body, from, to, false)
      const now = reverse(body, from, to, true)
      const said = `${from} to ${to}: ${JSON.stringify({ was, now })}`
      expect(now.jolt, said).toBeLessThan(0.3)
      expect(now.slid, said).toBeLessThan(was.slid * 1.1)
      expect(now.slid, said).toBeLessThan(was.slid * (from === 'out' ? 0.65 : 0.7))
      expect(now.stood, said).toBeGreaterThan(10)
    }
  }, 60_000)
  it(`${body}: the hips sink over the boot that pushes off, smoothly, and come up again`, () => {
    const hips = (on: boolean, from: Way, to: Way): number[] => {
      const off = put(on)
      const out: number[] = []
      try {
        play(body, 130, (i) => WAYS[i < 60 ? from : to], ({ h }) => out.push(h.at('pelvis').y))
      } finally {
        off()
      }
      return out
    }
    for (const [from, to] of [['out', 'in'], ['in', 'out'], ['left', 'right']] as const) {
      const was = hips(false, from, to)
      const now = hips(true, from, to)
      const down = now.map((y, i) => was[i] - y)
      const step = (y: number[]): number => Math.max(...y.slice(60, 95).map((v, i) => Math.abs(v - y[59 + i])))
      expect(Math.max(...down.slice(60, 85)), `${from} to ${to}`).toBeGreaterThan(0.04)
      expect(Math.max(...down), `${from} to ${to}`).toBeLessThan(0.16)
      expect(step(now), `${from} to ${to}: was ${step(was)}`).toBeLessThan(0.035)
      // (the stride's clock is not where it was, so the bob of a run is all that may be left)
      expect(Math.abs(down.slice(-30).reduce((a, b) => a + b, 0) / 30)).toBeLessThan(0.012)
    }
  }, 60_000)
}

it('holds at 30 frames a second', () => {
  const was = reverse('fire', 'right', 'left', false, 30)
  const now = reverse('fire', 'right', 'left', true, 30)
  expect(now.slid, JSON.stringify({ was, now })).toBeLessThan(was.slid * 0.75)
})

/** Every bone, every tick. */
function film(on: boolean, ticks: number, way: (i: number) => readonly number[], more = {}): number[][] {
  const off = put(on)
  const out: number[][] = []
  try {
    play('fire', ticks, way, ({ h }) => out.push([...h.turns(), h.at('pelvis').y]), more)
  } finally {
    off()
  }
  return out
}

it('leaves every other step as it was, to the last bone', () => {
  const none = [0, 0]
  const ways: [string, (i: number) => readonly number[], object?][] = [
    ['ahead', () => WAYS.in], ['back', () => WAYS.out], ['sideways', () => WAYS.left],
    ['a walk', () => WAYS.in, { slow: 0.3 }],
    ['start and stop', (i) => (i > 20 && i < 70 ? WAYS.right : none)],
    ['a quarter turn', (i) => (i < 60 ? WAYS.in : WAYS.left)],
    ['the hero of the Base', (i) => (i < 60 ? WAYS.in : WAYS.out), { state: () => ({ calm: true }) }],
  ]
  for (const [name, way, more] of ways) expect(film(true, 110, way, more), name).toEqual(film(false, 110, way, more))
})

it('gives way to a jump, a blow taken and a change of mind', () => {
  const worst = (on: boolean, back: number, state: (i: number) => object): number => {
    let most = 0
    let a: number[] = []
    let b: number[] = []
    const off = put(on)
    try {
      play('fire', 110, (i) => WAYS[i < 60 || i > back ? 'left' : 'right'], ({ h, i }) => {
        const own = [...h.at('ball_l', true).toArray(), ...h.at('ball_r', true).toArray()]
        if (i > 60) for (const s of [0, 3]) most = Math.max(most, Math.hypot(...[0, 1, 2].map((n) => own[s + n] - 2 * a[s + n] + b[s + n])))
        b = a
        a = own
      }, { state })
    } finally {
      off()
    }
    return most
  }
  for (const [name, back, state] of [
    ['jump', 999, (i: number) => ({ grounded: i < 64 || i > 95, vy: i < 64 || i > 95 ? 0 : 5 - (i - 64) / 3.2, height: i < 64 || i > 95 ? 0 : ((i - 64) / 60) * (5 - (i - 64) / 6.4), jumped: i === 64 })],
    ['staggered', 999, (i: number) => ({ staggered: i > 64 && i < 85 })],
    ['back again at once', 63, () => ({})],
    ['back again soon', 70, () => ({})],
  ] as const) {
    const was = worst(false, back, state)
    const now = worst(true, back, state)
    console.log(`${name}: ${(was * 100).toFixed(0)} cm, now ${(now * 100).toFixed(0)}`)
    expect(now, `${name}: was ${was}`).toBeLessThan(Math.max(0.27, was * 1.05))
  }
})

it('is taken away again', () => {
  const { update } = MotionBody.prototype
  const { hold } = Legs.prototype as unknown as { hold: unknown }
  const { update: step } = Legs.prototype
  put(true)()
  expect(Legs.prototype.update).toBe(step)
  expect(MotionBody.prototype.update).toBe(update)
  expect((Legs.prototype as unknown as { hold: unknown }).hold).toBe(hold)
  expect(REVERSE.from).toBeGreaterThan(1.6) // the walk of the Base
  expect(REVERSE.spin, "main's number is back").toBe(SPIN)
})

it("puts main's plugin aside: on its own, or with main's under it or over it, it moves every bone the same", () => {
  const with_ = (list: Array<'theirs' | 'ours'>) => (): (() => void) => {
    const offs = [footwork.mount!(ctx) as () => void]
    for (const p of list) offs.push(p === 'ours' ? reversals.mount() : (theirs.mount!(ctx) as () => void))
    return () => offs.reverse().forEach((off) => off())
  }
  const take = (mount: () => () => void, from: Way, to: Way): number[][] => {
    const off = mount()
    const out: number[][] = []
    try {
      play('fire', 110, (i) => WAYS[i < 54 ? from : to], ({ h }) => out.push([...h.turns(), h.at('pelvis').y]))
    } finally {
      off()
    }
    return out
  }
  for (const [from, to] of [['left', 'right'], ['out', 'in']] as const) {
    const alone = take(with_(['ours']), from, to)
    expect(take(with_(['theirs', 'ours']), from, to), `${from} to ${to}, main's first`).toEqual(alone)
    expect(take(with_(['ours', 'theirs']), from, to), `${from} to ${to}, main's last`).toEqual(alone)
    // and main's alone is not this: the PR changes something
    expect(take(with_(['theirs']), from, to), `${from} to ${to}, main's alone`).not.toEqual(alone)
  }
  // mounted twice over (a test over the game's), main's stays aside until the last is off
  const a = reversals.mount()
  const b = reversals.mount()
  a()
  expect(REVERSE.spin).toBe(ASIDE)
  b()
  expect(REVERSE.spin).toBe(SPIN)
  a()
  expect(REVERSE.spin, 'a second call changes nothing').toBe(SPIN)
}, 60_000)
})

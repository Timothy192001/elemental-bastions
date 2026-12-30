// The two features share one lifecycle. Exercise their real mount order alongside
// the existing sprint, sidestep, reversal and siege formation features.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as T from 'three'
import { FACTION_COLORS, FACTION_IDS } from '../src/bases/core/index.ts'
import { Stage3, madeUp, type Figure, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { Crowd, GRIPS } from '../src/game/crowd.ts'
import { Ranks } from '../src/features/siege-bf-crowd-soldiers/ranks.ts'
import { CLOTH } from '../src/features/resolve-conflicts-681-685/cloth.ts'
import { Living, type Stage } from '../src/features/resolve-conflicts-681-685/living.ts'
import { enliven } from '../src/features/resolve-conflicts-681-685/siege.ts'
import { BOUT, GONE, HERO, KEY, LIVING, bout, chance, met, roleOf } from '../src/features/resolve-conflicts-681-685/ranks.ts'
import { SWAP, Shown, ease } from '../src/features/resolve-conflicts-681-685/stride.ts'
import plugin from '../src/features/resolve-conflicts-681-685/register.ts'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import sprintLayer from '../src/features/astra-sprint-biomechanics/register.ts'
import footwork from '../src/features/duel-sidestep-footwork/register.ts'
import reversals from '../src/features/fighting-reversals/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import inLine, { lineOf } from '../src/features/siege-bf-player-in-line/register.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { Legs } from '../src/game/motion-legs.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const PACE = { fire: 5.3, water: 5.2, earth: 4.6, air: 6 }

/** In the order the registry mounts them (folder names). */
const GAME: readonly FeaturePlugin[] = [sprintLayer, footwork, reversals, plugin]
const cleanup: (() => void)[] = []
const undo = (): void => { while (cleanup.length) cleanup.pop()!() }
afterEach(undo)
const put = (ps: readonly FeaturePlugin[]): void => {
  for (const p of ps) cleanup.push(p.mount!({} as FeatureContext) as () => void)
}

interface Tick { i: number; h: TestHero }
/** A fighter locked on to a foe: the stick is `way(i)` (to the side, ahead), speeds as the game has them. */
function play(body: Body, ticks: number, way: (i: number) => readonly number[], see: (t: Tick) => void, { hz = 60, slow = 1, calm = false } = {}): void {
  const h = new TestHero(libs.get(body)!, calm)
  h.drive.element = body
  const dt = 1 / hz
  let vx = 0
  let vz = 0
  for (let i = 0; i < ticks; i++) {
    const wish = way(i)
    const dx = wish[0] * PACE[body] * slow - vx
    const dz = wish[1] * PACE[body] * slow - vz
    const d = Math.sqrt(dx * dx + dz * dz)
    const m = Math.min(1, ((vx * wish[0] + vz * wish[1] < 0 || !(wish[0] || wish[1]) ? 43 : 32) * dt) / (d || 1))
    vx += dx * m
    vz += dz * m
    h.holder.position.x += vx * dt
    h.holder.position.z += vz * dt
    h.state.speed = Math.sqrt(vx * vx + vz * vz)
    h.drive.wish(wish[0], wish[1])
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
    h.holder.updateMatrixWorld(true)
    see({ i, h })
  }
}

const WAYS = { L: [1, 0], R: [-1, 0], F: [0, 1], B: [0, -1], FL: [0.707, 0.707], BR: [-0.707, -0.707], FR: [-0.707, 0.707], BL: [0.707, -0.707] } as const
type Way = keyof typeof WAYS
const LEADS = [0, 6, 12, 18, 24]

/** Out of `from` into `to` from several places of the stride. jump: furthest a joint (to the hips) goes in a tick;
 *  jolt: sharpest second difference of a boot; slid: ground the steadier boot covers in the 0.37 s of the change;
 *  stood: the longest a boot stands still (ticks). */
function change(body: Body, from: Way, to: Way, plugins: readonly FeaturePlugin[]): { jump: number; jolt: number; slid: number; stood: number } {
  put(plugins)
  const o = { jump: 0, jolt: 0, slid: 0, stood: 0 }
  try {
    for (const lead of LEADS) {
      const at = 54 + lead
      let a: number[] = []
      let b: number[] = []
      let was: number[] = []
      let rel: number[][] = []
      const still = [0, 0]
      let best = 0
      play(body, at + 30, (i) => WAYS[i < at ? from : to], ({ h, i }) => {
        const own = [...h.at('ball_l', true).toArray(), ...h.at('ball_r', true).toArray()]
        const hips = h.at('pelvis', true)
        const joints = ['ball_l', 'ball_r', 'calf_l', 'calf_r'].map((j) => h.at(j, true).sub(hips).toArray())
        const now = [h.at('ball_l'), h.at('ball_r')].flatMap((v) => [v.x, v.z])
        if (i >= at) {
          for (const s of [0, 3]) {
            const x = own[s] - 2 * a[s] + b[s]
            const y = own[s + 1] - 2 * a[s + 1] + b[s + 1]
            const z = own[s + 2] - 2 * a[s + 2] + b[s + 2]
            o.jolt = Math.max(o.jolt, Math.sqrt(x * x + y * y + z * z))
          }
          joints.forEach((p, j) => {
            const x = p[0] - rel[j][0]
            const y = p[1] - rel[j][1]
            const z = p[2] - rel[j][2]
            o.jump = Math.max(o.jump, Math.sqrt(x * x + y * y + z * z))
          })
        }
        if (i >= at && i < at + 22) {
          const go = [0, 2].map((s) => Math.sqrt((now[s] - was[s]) * (now[s] - was[s]) + (now[s + 1] - was[s + 1]) * (now[s + 1] - was[s + 1])))
          o.slid += Math.min(go[0], go[1]) / LEADS.length
          go.forEach((g, n) => { still[n] = g < 0.012 ? still[n] + 1 : 0; best = Math.max(best, still[n]) })
        }
        b = a
        a = own
        was = now
        rel = joints
      })
      o.stood += best / LEADS.length
    }
  } finally {
    undo()
  }
  return o
}

const film = (plugins: readonly FeaturePlugin[], body: Body, way: (i: number) => readonly number[], more = {}): number[][] => {
  put(plugins)
  const out: number[][] = []
  try {
    play(body, 110, way, ({ h }) => out.push([...h.turns(), h.at('pelvis').y]), more)
  } finally {
    undo()
  }
  return out
}

describe('change-of-direction (#681) beside fighting-reversals (#683)', () => {
  for (const body of BODIES) {
    it(`${body}: straight back from side to side is still a planted cut, with nothing thrown`, () => {
      for (const [from, to] of [['L', 'R'], ['R', 'L']] as const) {
        const bare = change(body, from, to, [sprintLayer, footwork])
        const alone = change(body, from, to, [sprintLayer, footwork, reversals])
        const both = change(body, from, to, GAME)
        const said = `${body} ${from}->${to}: ${JSON.stringify({ bare, alone, both })}`
        // fighting-reversals' own promises (tests/fighting-reversals.vitest.ts), with change-of-direction mounted too
        expect(both.jolt, said).toBeLessThan(0.27)
        expect(both.slid, said).toBeLessThan(bare.slid * 0.6)
        expect(both.stood, said).toBeGreaterThan(9)
        // and no worse than fighting-reversals on its own
        expect(both.jump, said).toBeLessThan(Math.max(0.35, alone.jump * 1.05))
      }
    }, 60_000)

    it(`${body}: each leads where it says it does, and together they are no worse than the leader alone`, () => {
      // Quarter turns: change-of-direction's (fighting-reversals leaves them to the library).
      for (const [from, to] of [['F', 'L'], ['L', 'B'], ['FL', 'R']] as const) {
        const bare = change(body, from, to, [sprintLayer, footwork])
        const lead = change(body, from, to, [sprintLayer, footwork, plugin])
        const both = change(body, from, to, GAME)
        const said = `${body} ${from}->${to}: ${JSON.stringify({ bare, lead, both })}`
        expect(both.jump, said).toBeLessThan(Math.max(0.3, lead.jump * 1.05))
        expect(both.jump, said).toBeLessThan(Math.max(0.3, bare.jump))
        expect(both.slid, said).toBeLessThan(bare.slid * 1.1 + 0.01)
      }
      // Going back (the stick more than 120 degrees against the way): fighting-reversals' planted cut.
      for (const [from, to] of [['F', 'B'], ['B', 'F'], ['F', 'BR'], ['FL', 'BR'], ['FR', 'BL']] as const) {
        const lead = change(body, from, to, [sprintLayer, footwork, reversals])
        const both = change(body, from, to, GAME)
        const said = `${body} ${from}->${to}: ${JSON.stringify({ lead, both })}`
        expect(both.jump, said).toBeLessThan(0.5)
        expect(both.jump, said).toBeLessThan(Math.max(0.3, lead.jump * 1.05))
        expect(both.slid, said).toBeLessThan(lead.slid * 1.1 + 0.01)
        expect(both.stood, said).toBeGreaterThan(lead.stood * 0.85)
      }
    }, 60_000)
  }

  it('leaves straight runs, a walk and the hero of the Base alone, to the last bone', () => {
    const base = [sprintLayer, footwork]
    for (const [name, way, more] of [
      ['ahead', () => WAYS.F, {}],
      ['sideways', () => WAYS.L, {}],
      ['back', () => WAYS.B, {}],
      ['a walk', () => WAYS.F, { slow: 0.3 }],
      ['the hero of the Base turning back', (i: number) => (i < 60 ? WAYS.F : WAYS.B), { calm: true, slow: 0.3 }],
    ] as const) expect(film(GAME, 'fire', way, more), name).toEqual(film(base, 'fire', way, more))
  })

  it('both give back what they took', () => {
    const { update } = MotionBody.prototype
    const { hold } = Legs.prototype as unknown as { hold: unknown }
    const h = new TestHero(libs.get('fire')!, false)
    const graph = Object.getPrototypeOf(h.drive.body.graph) as Record<string, unknown>
    const own = [graph.weigh, graph.gaitClock, graph.footing]
    put(GAME)
    h.frame(1)
    undo()
    expect(MotionBody.prototype.update).toBe(update)
    expect((Legs.prototype as unknown as { hold: unknown }).hold).toBe(hold)
    expect([graph.weigh, graph.gaitClock, graph.footing]).toEqual(own)
  })

  it('together stay well inside the motion budget', () => {
    const v8 = process.getBuiltinModule('node:v8')
    const vm = process.getBuiltinModule('node:vm')
    v8.setFlagsFromString('--expose-gc')
    const gc = vm.runInNewContext('gc') as () => void
    const cost = (plugins: readonly FeaturePlugin[]): number => {
      put(plugins)
      const h = new TestHero(libs.get('fire')!, false)
      h.drive.element = 'fire'
      let n = 0
      let vx = 0
      const go = (k: number): void => {
        for (let i = 0; i < k; i++) {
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
      }
      go(3000)
      let least = Infinity
      for (let k = 0; k < 5; k++) {
        gc()
        const from = process.memoryUsage().heapUsed
        go(168)
        least = Math.min(least, (process.memoryUsage().heapUsed - from) / 168)
      }
      undo()
      return least
    }
    cost([sprintLayer, footwork])
    const was = cost([sprintLayer, footwork])
    const is = cost(GAME)
    console.log(`side to side, bytes a tick: ${was.toFixed(0)} without the two, ${is.toFixed(0)} with both`)
    expect(is).toBeLessThan(6000)
    expect(is - was).toBeLessThan(900)
  }, 60_000)
})

describe('siege-living-ranks (#685) on this main', () => {
  it('mounts both hooks in one all-mode plugin and restores both on cleanup', () => {
    expect(plugin.id).toBe('resolve-conflicts-681-685')
    expect(plugin.modes).toBeUndefined()
    // No mode-gating rule or exception names it, so the registry mounts it in every mode
    // (read as text: importing the registry under Vite eagerly pulls every feature in).
    const reg = readFileSync(new URL('../src/features/registry.ts', import.meta.url), 'utf8')
    const gated = reg.slice(reg.indexOf('const RULES'), reg.indexOf('export function modesOf'))
    const named = [...gated.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1])
    expect(named.length).toBeGreaterThan(10)
    for (const n of named) expect(plugin.id.startsWith(n)).toBe(false)
    const { draw } = Stage3.prototype
    const { update } = MotionBody.prototype
    put([plugin])
    expect(Stage3.prototype.draw).not.toBe(draw)
    expect(MotionBody.prototype.update).not.toBe(update)
    undo()
    expect(Stage3.prototype.draw).toBe(draw)
    expect(MotionBody.prototype.update).toBe(update)
  })

  it("the ranks it brings to life are left alone by siege-bf-player-in-line's line, which still braces its own soldiers", () => {
    // (main's siege-bf-player-in-line wraps Stage3.figure outside every feature; living ranks are handed to that same figure)
    put([plugin])
    cleanup.push(inLine.mount!({ mode: 'siege' } as never) as () => void)
    const m = new SiegeMatch(madeUp('attacker', 'flame', 'stone').options)
    m.begin()
    followersOf(m)
    const dt = 1 / 30
    m.step(dt)
    type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
    const bands = (side: 'attack' | 'defend'): Band[] => [...m.bands.values()].filter((b) => b.q.side === side && b.q.members.length)
    const place = (b: Band, x: number, z: number): void => {
      b.q.members.forEach((u, i) => {
        u.x = x + (i % 3) * 1.4 - 1.4
        u.z = z - Math.floor(i / 3) * 1.4
        u.vx = u.vz = 0
      })
      m.army.holdAt(b.q, x, z, { yaw: b.q.side === 'attack' ? 0 : Math.PI })
    }
    const d = bands('defend').find((b) => !b.onWall)!
    const x = 0
    const z = FACE - 54
    place(d, x, z + 24)
    const a = bands('attack')
    place(a[0], x - 1, z - 1)
    place(a[1], x + 2, z - 1)
    const line = lineOf(m)!
    for (let t = 0; t < 2.1; t += dt) {
      m.army.holdAt(d.q, x, z + 24, { yaw: Math.PI })
      m.hero = Object.assign(m.hero ?? { x: 0, z: 0, yaw: 0, up: true }, { x, z: t < 0.5 ? z - 0.8 : z })
      m.step(dt)
      line.step(dt)
    }
    expect(line.braced).toBe(true)
    const own = m.figures().filter((f) => f.side === 'attacker' && f.soldier)
    expect(own.filter((f) => line.look(f) === 2).length).toBeGreaterThanOrEqual(3)
    // one of the ranks as siege-living-ranks hands it over (`enlist` in living.ts), standing in the hero's line
    const rank: Figure = {
      key: KEY + 3, side: 'attacker', squad: 'ranks', role: own[0].role, tier: 1, x, z: z - 1, lift: 0, yaw: 0, scale: 1,
      pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null,
    }
    expect(line.look(rank)).toBe(0)
  })
})

describe('Stride transitions in isolation', () => {
  const JOINTS = ['ball_l', 'ball_r', 'calf_l', 'calf_r', 'hand_l', 'hand_r'] as const
  /** ahead, to the left */
  const WAYS = { F: [1, 0], FR: [1, -1], R: [0, -1], BR: [-1, -1], B: [-1, 0], BL: [-1, 1], L: [0, 1], FL: [1, 1] } as const
  type To = keyof typeof WAYS
  const ALL = Object.keys(WAYS) as To[]
  const WAITS = [0, 0.14, 0.28, 0.42]

  interface Tick { t: number; jump: number; turns: number[]; slid: number }
  interface How { wait?: number; hz?: number; seconds?: number; calm?: boolean; top?: number }

  /** They go `a`, and from t = 0 `b`, always facing the same way, as a fighter locked on to a foe does. */
  function run(body: Body, on: boolean, a: To, b: To, { wait = 0, hz = 60, seconds = 0.5, calm = false, top = 5.6 }: How = {}): Tick[] {
    // (the layer every running fighter wears in the game; it has a jump of its own to give away)
    put([sprintLayer])
    if (on) put([plugin])
    const h = new TestHero(libs.get(body)!, calm)
    h.drive.element = body
    const dt = 1 / hz
    let [vx, vz, x, z] = [0, 0, 0, 0]
    let last: number[][] | null = null
    let feet: number[][] | null = null
    const rows: Tick[] = []
    for (let i = -Math.round((0.9 + wait) * hz); i < seconds * hz; i++) {
      const [ahead, left] = WAYS[i < 0 ? a : b]
      const n = Math.sqrt(ahead * ahead + left * left)
      const pace = ahead > 0 ? top : top * 0.75
      const ex = (left / n) * pace - vx
      const ez = (ahead / n) * pace - vz
      const far = Math.sqrt(ex * ex + ez * ez)
      const k = far ? Math.min(1, (45 * dt) / far) : 0
      vx += ex * k
      vz += ez * k
      x += vx * dt
      z += vz * dt
      h.holder.position.set(x, 0, z)
      h.state.speed = Math.sqrt(vx * vx + vz * vz)
      h.drive.wish(left / n, ahead / n, true)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, dt)
      h.drive.update(dt, h.state)
      h.holder.updateMatrixWorld(true)
      const hips = h.at('pelvis', true)
      const now = JOINTS.map((j) => h.at(j, true).sub(hips).toArray())
      const balls = [h.at('ball_l').toArray(), h.at('ball_r').toArray()]
      let jump = 0
      let slid = 0
      if (last) now.forEach((p, j) => { jump = Math.max(jump, Math.hypot(p[0] - last![j][0], p[1] - last![j][1], p[2] - last![j][2])) })
      if (feet) balls.forEach((p, j) => { if (p[1] < 0.06 && feet![j][1] < 0.06) slid += Math.hypot(p[0] - feet![j][0], p[2] - feet![j][2]) })
      last = now
      feet = balls
      rows.push({ t: i * dt, jump, slid, turns: h.turns() })
    }
    undo()
    return rows
  }
  const worst = (rows: Tick[]): number => Math.max(...rows.filter((r) => r.t >= 0).map((r) => r.jump))
  const same = (a: Tick[], b: Tick[]): void => a.forEach((r, i) => r.turns.forEach((x, k) => { if (x !== b[i].turns[k]) throw new Error(`differs at ${r.t}`) }))

  describe.each(BODIES)('%s changes direction', (body) => {
    it('steps into the new stride instead of jumping there, and slides no more than before', () => {
      const was: number[] = []
      const is: number[] = []
      let slidWas = 0
      let slidIs = 0
      for (const a of ALL) for (const b of ALL) for (const wait of WAITS) {
        if (a === b) continue
        const before = run(body, false, a, b, { wait })
        const now = run(body, true, a, b, { wait })
        was.push(worst(before))
        is.push(worst(now))
        for (const r of before) if (r.t >= 0) slidWas += r.slid
        for (const r of now) if (r.t >= 0) slidIs += r.slid
      }
      const over = (all: number[]): number => all.filter((x) => x > 0.35).length
      const cm = (all: number[]): string => (Math.max(...all) * 100).toFixed(0)
      console.log(`${body}: ${is.length} changes; furthest jump of a joint in a tick ${cm(was)} cm before, ${cm(is)} now; over 35 cm ${over(was)} before, ${over(is)} now; boots slide ${((slidWas / was.length) * 100).toFixed(0)} cm before, ${((slidIs / is.length) * 100).toFixed(0)} now`)
      expect(Math.max(...is)).toBeLessThan(0.5)
      expect(Math.max(...is)).toBeLessThan(Math.max(...was) * 0.75)
      expect(over(was)).toBeGreaterThan(8)
      expect(over(is)).toBeLessThan(over(was) * 0.25)
      expect(slidIs).toBeLessThan(slidWas * 1.08)
    }, 30000)

    it('is in the new stride, to the last bone, by the time the next one is due', () => {
      // (whoever goes on the new way long enough ends in the steady stride of that way: no jump, nothing held back)
      const late = run(body, true, 'F', 'B', { seconds: 1.4 }).filter((r) => r.t > 0.7)
      for (const r of late) expect(r.jump).toBeLessThan(0.17)
    })
  })

  describe('leaves alone', () => {
    it.each(ALL)('whoever keeps going %s, from the first step on', (a) => {
      same(run('fire', false, a, a), run('fire', true, a, a))
    })
    it('a run that gets faster, up to a sprint', () => {
      same(run('earth', false, 'F', 'F', { top: 8.6 }), run('earth', true, 'F', 'F', { top: 8.6 }))
    })
    it('the hero of the walkable base', () => {
      same(run('fire', false, 'F', 'L', { calm: true, top: 1.6 }), run('fire', true, 'F', 'L', { calm: true, top: 1.6 }))
    })
  })

  it('works at 30 frames a second too', () => {
    for (const [a, b] of [['F', 'B'], ['BL', 'F'], ['R', 'BL']] as const) expect(worst(run('fire', true, a, b, { hz: 30 }))).toBeLessThan(0.6)
  })

  describe('the rules', () => {
    const mix = (at: number): { w: Float32Array; still: number; ahead: number } => {
      const w = new Float32Array(9)
      w[at] = 1
      return { w, still: 0, ahead: at % 4 === 0 ? 1 : 0 }
    }
    it('let one way give way to another in SWAP.time, and a walk to a jog the same way at once', () => {
      const s = new Shown()
      s.hold(mix(4), 1 / 60)
      const jog = mix(8)
      s.hold(jog, 1 / 60)
      expect(jog.w[8]).toBe(1)
      expect(s.due).toBe(1)
      let n = 0
      for (let m = mix(6); n < 60; n++) {
        m = mix(6)
        s.hold(m, 1 / 60)
        expect(m.w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5)
        if (m.w[6] > 0.999) break
      }
      expect((n + 1) / 60).toBeCloseTo(SWAP.time, 1)
      expect(s.due).toBeLessThan(1)
    })
    it('do not stretch a foot across its own way', () => {
      const s = new Shown()
      const t = { ux: 0, uz: 1, tx: 0, tz: -1 }
      s.stretch(t, 1 / 60)
      expect([t.tx, t.tz]).toEqual([0, 1])
      const ahead = { ux: 0, uz: 1, tx: 0, tz: 1.3 }
      for (let i = 0; i < 20; i++) s.stretch(Object.assign(ahead, { tz: 1.3 }), 1 / 60)
      expect(ahead.tz).toBe(1.3)
    })
    it('blend turns the short way round', () => {
      const rot = new Float32Array([0, 0, 0, -1])
      ease(rot, new Float64Array([0, 0, 0, 1]), 0, 1, 0.5)
      expect(Math.abs(rot[3])).toBeCloseTo(1)
    })
  })

  it('gives back what it took', () => {
    const { update } = MotionBody.prototype
    put([sprintLayer])
    const layer = MotionBody.strideLayer
    const h = new TestHero(libs.get('fire')!, false)
    const graph = Object.getPrototypeOf(h.drive.body.graph) as Record<string, unknown>
    const own = [graph.weigh, graph.gaitClock, graph.footing]
    put([plugin])
    h.frame(1)
    expect(MotionBody.prototype.update).not.toBe(update)
    expect(graph.weigh).not.toBe(own[0])
    cleanup.pop()!()
    expect(MotionBody.prototype.update).toBe(update)
    expect([graph.weigh, graph.gaitClock, graph.footing]).toEqual(own)
    expect(MotionBody.strideLayer).toBe(layer)
  })

  it('makes no garbage of its own to speak of, and stays under 6,000 bytes a tick', () => {
    const v8 = process.getBuiltinModule('node:v8')
    const vm = process.getBuiltinModule('node:vm')
    v8.setFlagsFromString('--expose-gc')
    const gc = vm.runInNewContext('gc') as () => void
    const cost = (on: boolean): number => {
      put([sprintLayer])
      if (on) put([plugin])
      const h = new TestHero(libs.get('fire')!, false)
      let x = 0
      const go = (n: number): void => {
        for (let i = 0; i < n; i++) {
          const s = i % 60 < 30 ? 1 : -1
          x += s * 0.08
          h.holder.position.set(0, 0, x)
          h.state.speed = 4.8
          h.drive.wish(0, s, true)
          h.holder.updateMatrixWorld(true)
          h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
          h.drive.update(1 / 60, h.state)
        }
      }
      go(1500)
      let least = Infinity
      for (let k = 0; k < 5; k++) {
        gc()
        const from = process.memoryUsage().heapUsed
        go(200)
        least = Math.min(least, (process.memoryUsage().heapUsed - from) / 200)
      }
      undo()
      return least
    }
    // (the first round is the compiler's)
    cost(false)
    const was = cost(false)
    const is = cost(true)
    console.log(`bytes a tick: ${was.toFixed(0)} before, ${is.toFixed(0)} now`)
    expect(is).toBeLessThan(6000)
    expect(is - was).toBeLessThan(400)
  })
})

describe('Siege ranks', () => {
  /** A siege with its ranks, and a `figure` that writes down whom it was given. */
  function field() {
    const scene = new T.Scene()
    const crowd = new Crowd(scene)
    const geo = new T.BoxGeometry()
    geo.setAttribute('aVid', new T.BufferAttribute(new Float32Array(24), 1))
    const mat = new T.MeshStandardMaterial()
    mat.userData.vat = {}
    const span = { start: 0, frames: 10, loop: true }
    const baked = {
      bands: [{}, { meshes: [new T.InstancedMesh(geo, mat, 1)] }], grips: new Float32Array(GRIPS * 160),
      spans: { idle: span, punch: span, walk: span }, dur: { idle: 1.5, walk: 1.8 },
    }
    const { els } = crowd as unknown as { els: Map<string, unknown> }
    els.set('earth', baked)
    els.set('fire', baked)
    const host = { scene, crowd, surfaceAt: () => 0, heightAt: () => 0, reduceMotion: () => false, tier: () => 'medium' } as unknown as Stage3Host
    const m = new SiegeMatch(madeUp('attacker', 'flame', 'stone').options)
    m.begin()
    const ranks = new Ranks(m, host, { army: false })
    const camera = new T.PerspectiveCamera(70, 2.16, 0.1, 300)
    const look = (x: number, z: number, ahead = 1) => {
      camera.position.set(x, 2.2, z)
      camera.lookAt(x, 1, z + ahead * 10)
      camera.updateMatrixWorld()
    }
    return { host, crowd, m, ranks, camera, look }
  }
  /** The same with the rules alone. */
  function rig() {
    const f = field()
    const seen: Figure[] = []
    const hero = { x: 999, z: 999, up: true }
    const stage: Stage = { h: { crowd: f.crowd }, match: { hero }, figure: (g) => void seen.push(g) }
    const living = new Living(f.ranks.posts)
    let time = 0
    const step = (dt = 1 / 60, tier: 'low' | 'medium' | 'high' = 'medium', still = false) => {
      seen.length = 0
      if (!still) time += dt
      f.ranks.contact.count = 0
      living.draw(stage, time, dt, f.camera, tier, still)
    }
    return { ...f, seen, hero, stage, living, step }
  }
  const wall = -43

  describe('who is a real soldier', () => {
    it('everybody within reach is, and nobody is drawn twice', () => {
      const r = rig()
      r.look(15, wall - 18)
      for (let i = 0; i < 200; i++) { r.step(); r.living.done(r.ranks.contact) }
      r.step()
      expect(r.seen.length).toBeGreaterThan(15)
      expect(r.seen.length).toBeLessThanOrEqual(LIVING.most.medium + LIVING.over)
      expect(new Set(r.seen.map((f) => f.key)).size).toBe(r.seen.length)
      // the ranks' own drawing leaves out just those
      r.ranks.update(0, r.camera, 'medium', true)
      const { close, middle } = r.ranks.sides[1]
      const dolls = [close!, middle].flatMap((mesh) => Array.from({ length: mesh.count }, (_, i) => `${mesh.instanceMatrix.array[i * 16 + 12].toFixed(2)} ${mesh.instanceMatrix.array[i * 16 + 14].toFixed(2)}`))
      for (const f of r.seen) expect(dolls).not.toContain(`${f.x.toFixed(2)} ${f.z.toFixed(2)}`)
      expect(close!.count).toBe(0)
      // and each of them has a shadow under their boots
      const { contact } = r.ranks
      const others = contact.count
      r.living.done(contact)
      expect(contact.count).toBe(others + r.seen.length)
      const m = contact.instanceMatrix.array
      r.seen.forEach((f, i) => {
        expect(m[(others + i) * 16 + 12]).toBeCloseTo(f.x, 4)
        expect(m[(others + i) * 16 + 14]).toBeCloseTo(f.z, 4)
      })
      r.ranks.dispose()
    })

    it('gives every rank its own number back', () => {
      const r = rig()
      const own = r.ranks.posts.map((p) => p.density)
      for (const z of [wall - 18, wall - 60, wall - 100]) for (const tier of ['low', 'medium', 'high'] as const) {
        r.look(15, z)
        r.step(1 / 60, tier)
        r.living.done(r.ranks.contact)
        expect(r.ranks.posts.map((p) => p.density)).toEqual(own)
      }
      r.ranks.dispose()
    })

    it('brings the reach in where they stand close, and never flickers', () => {
      const r = rig()
      r.look(14, wall - 95)
      let changes = 0
      let was = ''
      for (let i = 0; i < 900; i++) {
        r.step()
        r.living.done(r.ranks.contact)
        const now = r.seen.map((f) => f.key).join()
        if (i > 600 && now !== was) changes++
        was = now
      }
      expect(r.seen.length).toBeLessThanOrEqual(LIVING.most.medium)
      expect(r.living.reach).toBeGreaterThanOrEqual(LIVING.least)
      // (300 pictures of a still camera; ranks that march by may still come and go)
      expect(changes).toBeLessThan(12)
      r.ranks.dispose()
    })

    it('leaves the crowd its own distance', () => {
      const r = rig()
      r.crowd.farFrom = 20
      let during = 0
      const { figure } = r.stage
      r.stage.figure = (f, dt) => { during = r.crowd.farFrom; figure(f, dt) }
      r.look(15, wall - 18)
      r.step()
      expect(during).toBe(LIVING.detail)
      expect(r.crowd.farFrom).toBe(20)
      r.ranks.dispose()
    })
  })

  describe('what they do', () => {
    it('stand by their side, armed, with keys of their own', () => {
      const r = rig()
      r.look(15, wall - 18)
      r.step()
      for (const f of r.seen) {
        expect(f.key).toBeGreaterThanOrEqual(KEY)
        expect(f.yaw).toBeCloseTo(f.side === 'attacker' ? 0 : Math.PI, 5)
        expect(['vanguard', 'shieldbearer', 'ranged', 'breacher']).toContain(f.role)
      }
      r.ranks.dispose()
    })

    it('make room for the hero, and the enemy turns to them', () => {
      const r = rig()
      r.look(15, wall - 18)
      r.step()
      const f = r.seen.find((g) => g.side === 'defender' && !r.ranks.posts[g.key - KEY].fight)!
      Object.assign(r.hero, { x: f.x + 0.2, z: f.z - 0.2 })
      for (let i = 0; i < 90; i++) { r.step(); r.living.done(r.ranks.contact) }
      expect(Math.hypot(f.x - r.hero.x, f.z - r.hero.z)).toBeGreaterThan(HERO.room - 0.05)
      // six metres to the side of them
      Object.assign(r.hero, { x: f.x + 6, z: f.z })
      for (let i = 0; i < 120; i++) { r.step(); r.living.done(r.ranks.contact) }
      const to = Math.atan2(r.hero.x - f.x, r.hero.z - f.z)
      expect(Math.cos(f.yaw - to)).toBeGreaterThan(0.98)
      r.ranks.dispose()
    })

    it('go down to the hero\'s blow and are gone, and never one of the hero\'s own', () => {
      const r = rig()
      r.look(15, wall - 18)
      r.step()
      const f = r.seen.find((g) => g.side === 'defender')!
      // (behind the hero: out of the blow)
      expect(r.living.struck(f.x, f.z - 1, Math.PI, 1.5, 0.5, 1)).toBe(0)
      expect(r.living.struck(f.x, f.z - 1, 0, 1.5, 0.5, 1)).toBe(1)
      r.step()
      const down = r.seen.filter((g) => !g.alive)
      expect(down).toHaveLength(1)
      const { key } = down[0]
      for (let t = 0; t < GONE + 0.1; t += 1 / 30) { r.step(1 / 30); r.living.done(r.ranks.contact) }
      expect(r.seen.some((g) => g.key === key)).toBe(false)
      expect(r.ranks.posts[key - KEY].density).toBeGreaterThan(5)
      r.look(-13, wall - 95)
      r.step()
      for (const own of r.seen.filter((g) => g.side === 'attacker')) r.living.struck(own.x, own.z, 0, 0.1, -1, 99)
      r.step()
      expect(r.seen.filter((g) => !g.alive && g.side === 'attacker')).toHaveLength(0)
      r.ranks.dispose()
    })

    it('stand still with motion reduced', () => {
      const r = rig()
      r.look(15, wall - 30)
      r.step(1 / 60, 'medium', true)
      expect(r.seen.length).toBeGreaterThan(0)
      const near = r.seen[0]
      const start = [near.x, near.z, near.yaw]
      Object.assign(r.hero, { x: near.x + 0.2, z: near.z })
      r.living.done(r.ranks.contact)
      r.step(1 / 60, 'medium', true)
      expect([near.x, near.z, near.yaw]).toEqual(start)
      for (const f of r.seen) expect([f.swing, f.pace]).toEqual([-1, 0])
      r.ranks.dispose()
    })
  })

  describe('the rules', () => {
    it('two who fight never strike at once, and a blow that gets through was struck', () => {
      const a = new Float64Array(4)
      const b = new Float64Array(4)
      let struck = 0
      let through = 0
      for (let p = 0; p < 40; p++) for (let t = 0; t < 60; t += 0.05) {
        const pair = chance(p, 3)
        a[2] = b[2] = t
        a[3] = b[3] = pair
        bout(a, false)
        bout(b, true)
        expect(a[0] >= 0 && b[0] >= 0).toBe(false)
        if (b[1] < BOUT.time - BOUT.meets - 0.01) { through++; expect(a[0]).toBeGreaterThanOrEqual(BOUT.meets - 1e-6) }
        if (a[0] >= 0) struck++
      }
      expect(struck).toBeGreaterThan(5000)
      expect(through).toBeGreaterThan(500)
    })

    it('bows stand behind the breastworks and never in a fight', () => {
      const at = (fight: boolean, trench: boolean) => Array.from({ length: 300 }, (_, i) => roleOf(i, fight, trench))
      expect(at(true, false)).not.toContain('ranged')
      expect(at(false, true).filter((r) => r === 'ranged').length).toBeGreaterThan(100)
      expect(new Set(at(false, false)).size).toBe(4)
    })

    it('a blow meets what is before the hero', () => {
      expect(met(0, 1.2, 0, 1.5, 0.5)).toBe(true)
      expect(met(0, -1.2, 0, 1.5, 0.5)).toBe(false)
      expect(met(0, 3, 0, 1.5, 0.5)).toBe(false)
    })
  })

  describe('in the siege', () => {
    /** Puts `draw` of a siege into its bare bones: its ranks, between the crowd's two calls. */
    function staged() {
      const proto = Stage3.prototype
      const was = { init: proto.init, draw: proto.draw, blow: proto.blow, dispose: proto.dispose }
      const f = field()
      proto.init = () => {}
      proto.dispose = () => {}
      proto.blow = () => 0
      proto.draw = (dt) => f.ranks.update(dt, f.camera, 'medium', false)
      cleanup.push(() => void Object.assign(proto, was))
      const drawn: Figure[] = []
      const siege = Object.assign(Object.create(proto), { h: f.host, match: f.m, side: 'attacker', figure: (g: Figure) => void drawn.push(g) }) as Stage3
      return { ...f, siege, drawn }
    }

    it('takes the near ones over, dresses the far ones, and lets everything go', async () => {
      const s = staged()
      const dyes = s.ranks.sides.map(side => side.dye.clone())
      const update = Ranks.prototype.update
      const { draw } = Stage3.prototype
      const e = enliven()
      s.siege.init()
      await e.ready
      expect(Ranks.prototype.update).not.toBe(update)
      s.look(15, wall - 18)
      s.siege.draw(1 / 60, s.camera, true, () => {})
      expect(s.drawn.length).toBeGreaterThan(15)
      expect(s.ranks.sides[1].close!.count).toBe(0)
      for (const [k, faction] of [[0, 'flame'], [1, 'stone']] as const) {
        const rgb = s.ranks.sides[k].middle.geometry.getAttribute('color')
        const banner = new T.Color(FACTION_COLORS[faction].main)
        const cloth = new T.Color(CLOTH[faction])
        let worn = 0
        for (let i = 0; i < rgb.count; i++) {
          expect(Math.abs(rgb.getX(i) - banner.r) + Math.abs(rgb.getY(i) - banner.g) + Math.abs(rgb.getZ(i) - banner.b)).toBeGreaterThan(1e-4)
          if (Math.abs(rgb.getX(i) - cloth.r) + Math.abs(rgb.getY(i) - cloth.g) < 1e-4) worn++
        }
        expect(worn).toBeGreaterThan(20)
      }
      const f = s.drawn.find((g) => g.side === 'defender')!
      // (the hero's count of blows is the siege's own)
      expect(s.siege.blow(f.x, f.z - 1, 0, 1.5, 0.5, 10, 1, 2)).toBe(0)
      expect(e.living()!.info().down).toBeGreaterThan(0)
      s.siege.dispose()
      expect(e.living()).toBeNull()
      expect(s.ranks.root.userData.living).toBeUndefined()
      expect(s.ranks.sides.map(side => side.dye)).toEqual(dyes)
      e.undo()
      expect(Ranks.prototype.update).toBe(update)
      expect(Stage3.prototype.draw).toBe(draw)
      s.ranks.dispose()
    })

    it('restores crowd distance and visibility if a figure cannot be drawn', async () => {
      const s = staged()
      const before = s.ranks.posts.map(p => p.density)
      const e = enliven()
      cleanup.push(e.undo)
      await e.load()
      s.crowd.farFrom = 20
      Object.assign(s.siege, { figure() { throw new Error('missing figure') } })
      s.look(15, wall - 18)
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        s.siege.draw(1 / 60, s.camera, true, () => {})
        expect(warn).toHaveBeenCalledOnce()
        expect(s.ranks.posts.map(p => p.density)).toEqual(before)
        expect(s.ranks.sides[1].close!.count).toBeGreaterThan(0)
        expect(s.crowd.farFrom).toBe(20)
        expect(e.living()).toBeNull()
      } finally {
        warn.mockRestore()
        s.ranks.dispose()
      }
    })

    it('leaves them as they were until the soldiers are baked', async () => {
      const s = staged()
      const e = enliven()
      cleanup.push(e.undo)
      await e.load()
      ;(s.crowd as unknown as { els: Map<string, unknown> }).els.delete('earth')
      s.look(15, wall - 18)
      s.siege.draw(1 / 60, s.camera, true, () => {})
      expect(s.drawn).toHaveLength(0)
      expect(s.ranks.sides[1].close!.count).toBeGreaterThan(0)
      s.ranks.dispose()
    })

    it('every army has cloth of its own', () => {
      expect(new Set(FACTION_IDS.map((f) => CLOTH[f])).size).toBe(4)
    })
  })

  it('makes next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const r = rig()
    r.stage.figure = () => {}
    r.look(15, wall - 30)
    let time = 0
    const run = (n: number) => { for (let i = 0; i < n; i++) { time += 0.01; r.ranks.contact.count = 0; r.living.draw(r.stage, time, 0.01, r.camera, 'medium', false); r.living.done(r.ranks.contact) } }
    run(4000)
    let least = Infinity
    for (let k = 0; k < 5; k++) {
      gc()
      const before = process.memoryUsage().heapUsed
      run(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - before) / 400)
    }
    console.info(`living ranks: ${least.toFixed(0)} bytes a tick, ${r.living.drawn} soldiers`)
    expect(least).toBeLessThan(1500)
    r.ranks.dispose()
  })
})

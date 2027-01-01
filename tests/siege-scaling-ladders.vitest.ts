// The ladders of an attack (src/features/siege-scaling-ladders): who is sent up, how they get there, whom they reach on the wall,
// how it ends, what it leaves alone, and what a tick leaves for the garbage collector. The tray and the ladders are looked at in
// the built game: src/features/siege-scaling-ladders/lab/check.cjs.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { WallStairs } from '../src/features/siege-wall-stairs/siege.ts'
import { LadderLooks } from '../src/features/siege-scaling-ladders/looks.ts'
import { FOOT_Z, LADDER, LEAN, LONG, SILL, STRETCHES, TOP, WALK, carry, depthOn, heightOn, liftOf, nameOf, stretchAt, tiltOf, wordOf, type Ladder } from '../src/features/siege-scaling-ladders/rules.ts'
import { Escalade } from '../src/features/siege-scaling-ladders/siege.ts'

const DT = 1 / 20
type Role = 'vanguard' | 'ranged'
type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
const men = (id: string, role: Role = 'vanguard') => ({ id, troops: [{ role, tier: 2 as const, count: 6 }] })

function siege(o: Partial<SiegeMatch['o']> = {}) {
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c'].map((i) => men(i)), defenders: ['f', 'g'].map((i) => men(i)),
    wallLevel: 6, turretLevel: 6, player: 'attacker', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
  })
  const e = new Escalade(m)
  const said: string[] = []
  e.say = (t) => void said.push(t)
  m.begin()
  m.step(DT)
  return { m, e, said }
}
const own = (m: SiegeMatch): Band[] => [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length)
const guards = (m: SiegeMatch): Band[] => [...m.bands.values()].filter((b) => b.q.side === 'defend' && b.q.members.length)
function put(b: Band, x: number, off: number): void {
  b.q.members.forEach((s, i) => Object.assign(s, { x: x + (i % 3), z: FACE - off - (i > 2 ? 1.2 : 0) }))
  Object.assign(b.proxy, { x: x + 1, z: FACE - off - 0.6, vx: 0, vz: 0 })
}
const fell = (m: SiegeMatch, b: Band): void => [...b.q.members].forEach((s) => void m.strikeAt('attacker', s.id, 9999, 0, s.x, s.z))
/** A squad at the end of the wall, with so many guards over it and nobody else about. */
function ready(over: number, o: Partial<SiegeMatch['o']> = {}) {
  const { m, e, said } = siege(o)
  const w = new WallStairs(m)
  const step = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      m.step(DT)
      e.step(DT)
      w.step(DT)
      m.events.length = 0
    }
  }
  const [g, ...rest] = guards(m)
  for (let i = 0; i < 500; i++) {
    if (i % 20 === 0) m.send(g.id, 'left', false)
    step()
  }
  rest.forEach((b) => fell(m, b))
  for (const s of g.q.members.slice(over)) m.army.hit(s.id, { damage: 9999, knock: 0, fromX: 0, fromZ: 0, faction: null })
  const [b] = own(m)
  m.command({ command: 'flank-left', squads: [b.id] })
  put(b, 32, 8)
  step()
  const until = (ok: () => boolean, most = 90): boolean => {
    for (let t = 0; t < most && !ok(); t += DT) step()
    return ok()
  }
  return { m, e, said, b, g, step, until }
}
const figure = (m: SiegeMatch, b: Band) => m.figures().filter((f) => f.squad === b.id && f.alive)

describe('rules', () => {
  it('leans on the wall in a gap, past its edge, and reaches the walk', () => {
    expect(heightOn(SILL)).toBeCloseTo(TOP)
    expect(heightOn(LONG)).toBeCloseTo(TOP + LADDER.tip)
    expect(depthOn(0)).toBeLessThan(FOOT_Z)
    expect(depthOn(SILL)).toBeLessThan(FACE)
  })
  it('stands between two merlons and clear of the towers', () => {
    // (as siege-world.ts lays them: five to a part of the wall, each in the middle of its share)
    const { parts } = siege().m.walls
    for (const s of STRETCHES) for (const x of s.gaps) {
      const { box } = parts.find((p) => p.outZ === -1 && x > p.box.minX && x < p.box.maxX)!
      const at = ((x - box.minX) / (box.maxX - box.minX)) * 5
      expect(Math.abs(at - Math.round(at))).toBeLessThan(0.02)
      for (const t of s.towers) expect(Math.abs(x - t)).toBeGreaterThan(3.4)
      expect(x).toBeGreaterThan(s.from)
      expect(x).toBeLessThan(s.to)
    }
    expect([stretchAt(0).id, stretchAt(-14).id, stretchAt(34).id]).toEqual(['near', 'near', 'far'])
  })
  it('is carried foot first, laid out from the wall, and goes up and over without a jump', () => {
    const l: Ladder = { x: 30, atX: 34, atZ: FACE - 16, lies: 0, phase: 'carry', t: 0, shove: 0 }
    let n = 0
    while (!carry(l, DT) && n++ < 400);
    expect(n).toBeLessThan(160)
    expect([l.atX, l.atZ]).toEqual([30, FOOT_Z])
    expect(Math.cos(l.lies)).toBeCloseTo(-1)
    const at = (phase: Ladder['phase'], t: number): [number, number] => [tiltOf({ ...l, phase, t }), liftOf({ ...l, phase, t })]
    expect(at('raise', 0)).toEqual(at('carry', 0))
    expect(at('raise', LADDER.raise)[0]).toBeCloseTo(-LEAN)
    expect(at('set', 0)[0]).toBeCloseTo(at('fall', 0)[0])
    expect(at('fall', LADDER.fall)[0]).toBeCloseTo(Math.PI / 2)
  })
  it('says what is going on in a few words', () => {
    expect([nameOf('ready', 0), wordOf('ready', 0)]).toEqual(['Ladders', 'Clear the wall'])
    expect([nameOf('on', 0), wordOf('on', 3)]).toEqual(['Ladders', '3 on the wall'])
    expect([nameOf('wait', 3.1), wordOf('wait', 0)]).toEqual(['4 s', 'Again in'])
  })
})

describe('the order', () => {
  it('is refused with a word why: far off, archers only, foes in the way, nobody to order', () => {
    const { m, e, said } = siege()
    expect(e.give()).toBe('No squad with blades at the wall.')
    const [b] = own(m)
    put(b, 32, 8)
    const foe = guards(m)[0]
    foe.onWall = false
    put(foe, 32, 15)
    expect(e.give()).toBe('Foes are in the way.')
    for (const a of own(m)) fell(m, a)
    for (const a of own(m)) a.q.members.length = 0
    expect(e.give()).toBe('No squad left to order.')
    expect(said).toEqual([])
    const bows = siege({ attackers: ['a', 'b', 'c'].map((i) => men(i, 'ranged')) })
    put(own(bows.m)[0], 32, 8)
    expect(bows.e.give()).toBe('No squad with blades at the wall.')
  })
  it('two ladders go up and the squad after them: on the ground, on a ladder or on the walk, and never through the wall', () => {
    const { m, e, b, step, until, said } = ready(3)
    expect(e.give()).toBeNull()
    expect(e.give()).toBe('They are on the ladders.')
    expect(said).toEqual(['Ladders to the wall!'])
    const was = new Map<number, [number, number, number]>()
    for (let i = 0; i < 500 && e.up < 4; i++) {
      step()
      for (const f of figure(m, b)) {
        const on = f.lift > 0.01 && f.lift < TOP
        if (f.lift >= TOP) expect(f.z).toBeGreaterThan(FACE - 1)
        else expect(f.z).toBeLessThan(on ? FACE + 1 : FACE - 0.4)
        expect(f.z).toBeLessThan(WALK.back + 0.01)
        const p = was.get(f.key)
        if (p) expect(Math.hypot(f.x - p[0], f.lift - p[1], f.z - p[2])).toBeLessThan(0.45)
        was.set(f.key, [f.x, f.lift, f.z])
      }
    }
    expect(e.up).toBeGreaterThanOrEqual(4)
    expect(e.told.raised).toBe(2)
    // and nobody stands in anybody else
    step(20)
    const top = figure(m, b).filter((f) => f.lift === TOP)
    for (const f of top) for (const o of top) if (f !== o) expect(Math.hypot(f.x - o.x, f.z - o.z)).toBeGreaterThan(0.45)
    expect(until(() => e.state !== 'on')).toBe(true)
    expect(e.told.guards).toBeGreaterThan(0)
    // down again, and the siege's own
    for (const s of b.q.members) expect(b.bodies.get(s.id)!.lift).toBe(0)
    expect(e.give()).toMatch(/^Ready in \d+ s\.$/)
  })
  it('with nobody left up there they take the turret beside them, and the announcer says so', () => {
    const { m, e, until, said } = ready(0)
    const turret = m.turrets.turrets.find((t) => t.x === 24)!
    expect(turret.hp).toBeGreaterThan(0)
    expect(e.give()).toBeNull()
    expect(until(() => e.state !== 'on')).toBe(true)
    expect(turret.hp).toBe(0)
    expect(e.told.turrets).toBe(1)
    expect(said.at(-1)).toBe('The wall top is ours!')
  })
  it('archers stay at the foot', () => {
    const mixed = { id: 'a', troops: [{ role: 'vanguard' as const, tier: 2 as const, count: 4 }, { role: 'ranged' as const, tier: 2 as const, count: 2 }] }
    const { m, e, b, until } = ready(0, { attackers: [mixed, men('b'), men('c')] })
    expect(e.give()).toBeNull()
    expect(until(() => e.up === 4, 30)).toBe(true)
    const low = figure(m, b).filter((f) => f.lift < 1)
    expect(low.map((f) => f.role)).toEqual(['ranged', 'ranged'])
  })
  it('nobody on top: the guards push the ladders over, and who is on one falls and is hurt', () => {
    const { m, e, b, g, step, until } = ready(4)
    e.give()
    until(() => e.ladders.length === 2 && e.ladders.every((l) => l.phase === 'set'), 30)
    // (they are kept from getting over)
    const stop = (): void => b.q.members.forEach((s) => void (s.stunT = figure(m, b).find((f) => f.key === s.id)!.lift > 4 ? 0.2 : s.stunT))
    g.q.members.forEach((s, i) => Object.assign(s, { x: 28.4 + i * 0.8 }))
    const hp = b.q.members.reduce((n, s) => n + s.hp, 0)
    for (let i = 0; i < 400 && !e.told.pushed; i++) {
      stop()
      step()
    }
    expect(e.told.pushed).toBeGreaterThan(0)
    step(60)
    for (const f of figure(m, b)) expect(f.lift).toBeGreaterThanOrEqual(0)
    expect(b.q.members.reduce((n, s) => n + s.hp, 0)).toBeLessThan(hp)
  })
  it('another order calls them down; Attack the Wall does not', () => {
    const { m, e, b, until } = ready(0)
    e.give()
    until(() => e.up > 1, 30)
    m.command({ command: 'attack-wall', squads: [b.id] })
    until(() => false, 1)
    expect(e.up).toBeGreaterThan(1)
    m.command({ command: 'regroup', squads: [b.id] })
    expect(until(() => e.state !== 'on', 15)).toBe(true)
    for (const f of figure(m, b)) expect(f.lift).toBe(0)
  })
  it('the wall falls under them: they come down with it, and go in with the others', () => {
    const { m, e, b, step, until } = ready(0)
    e.give()
    until(() => e.up > 1, 30)
    const part = m.walls.parts.find((p) => p.id === 'front-left-1')!
    part.hp = 0.01
    const target = m.heroTargets('attacker').find((t) => t.thing && Math.abs(t.x - 31) < 3 && t.tall === 7)!
    m.strikeAt('attacker', target.id, 500, 0, 31, FACE - 1)
    expect(until(() => m.stage === 'inner', 20)).toBe(true)
    step(3)
    expect(e.state).not.toBe('on')
    expect(e.ladders.every((l) => l.phase === 'fall')).toBe(true)
    for (const f of figure(m, b)) expect(f.lift).toBe(0)
  })
})

describe('what it leaves alone', () => {
  it('never ordered, the same siege goes the same way with and without it', () => {
    const play = (with_: boolean): string => {
      const m = new SiegeMatch({
        seed: 5, attacker: 'gale', defender: 'tide', attackers: ['a', 'b', 'c'].map((i) => men(i)), defenders: ['f', 'g'].map((i) => men(i)),
        wallLevel: 4, turretLevel: 4, player: 'attacker', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
      })
      const e = with_ ? new Escalade(m) : null
      m.begin()
      m.command({ command: 'attack-wall' })
      const out: string[] = []
      for (let i = 0; i < 2400 && !m.result; i++) {
        m.step(DT)
        e?.step(DT)
        m.events.length = 0
        if (i % 100 === 0) out.push(m.figures().map((f) => `${f.key}:${f.x.toFixed(3)},${f.z.toFixed(3)},${f.lift.toFixed(2)}`).join(' '))
      }
      return `${out.join('\n')} ${m.stage1Time}`
    }
    expect(play(true)).toBe(play(false))
  })
  it('gives back everything it laid over the siege', () => {
    const { m, e } = siege()
    const now = m as unknown as Record<string, unknown>
    for (const k of ['held', 'takePlaces', 'breach', 'shoot', 'wound']) expect(Object.hasOwn(now, k)).toBe(true)
    e.dispose()
    for (const k of ['held', 'takePlaces', 'breach', 'shoot', 'wound', 'figures', 'command']) expect(now[k], k).toBe((SiegeMatch.prototype as unknown as Record<string, unknown>)[k])
  })
  it('is drawn as one thing, empty until there is an order', () => {
    const looks = new LadderLooks(() => 0, true)
    expect([looks.mesh.visible, looks.mesh.count]).toEqual([true, 0])
    looks.show([{ x: 30, atX: 30, atZ: FOOT_Z, lies: Math.PI, phase: 'set', t: 0, shove: 0 }])
    expect(looks.mesh.count).toBe(1)
    // its tip is over the walk, and in the wall's plane or past it
    const e = looks.mesh.instanceMatrix.array
    expect(e[5] * LONG).toBeCloseTo(TOP + LADDER.tip)
    expect(e[14] + e[6] * LONG).toBeCloseTo(FACE)
    expect(Number.isFinite(e[0] + e[2] + e[8] + e[10])).toBe(true)
    looks.dispose()
  })
  it('leaves next to nothing for the garbage collector', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { e, until } = ready(0)
    e.give()
    until(() => e.up > 1, 30)
    // (its own step alone: the siege under it stands still, and so do they)
    const run = (n: number): number => {
      gc()
      const was = process.memoryUsage().heapUsed
      for (let i = 0; i < n; i++) e.step(1e-6)
      return (process.memoryUsage().heapUsed - was) / n
    }
    run(2000)
    const all = [run(2000), run(2000), run(2000)].sort((a, b) => a - b)
    if (process.env.VERBOSE) console.log('bytes a tick', all.map((v) => v.toFixed(0)).join(' '))
    expect(all[1]).toBeLessThan(1500)
  })
})
